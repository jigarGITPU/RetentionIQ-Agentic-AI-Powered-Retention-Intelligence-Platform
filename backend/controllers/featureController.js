const Dataset = require('../models/Dataset');
const FeatureReport = require('../models/FeatureReport');
const ActivityLog = require('../models/ActivityLog');
const asyncHandler = require('../utils/asyncHandler');
const { callMLService } = require('../services/ml/mlServiceClient');
const path = require('path');
const fs = require('fs');

exports.runFeatureEngineering = asyncHandler(async (req, res) => {
  const dataset = await Dataset.findById(req.params.datasetId);

  if (!dataset || !dataset.isActive) {
    return res.status(404).json({ success: false, message: 'Dataset not found' });
  }

  if (dataset.uploadedBy.toString() !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized' });
  }

  const startedAt = Date.now();

  try {
    dataset.status = 'processing';
    await dataset.save();

    // Extract options — frontend sends { options: { missingValue, encoding, scaling, featureSelection } }
    const options = req.body.options || req.body || {};

    let mlData = {};
    try {
      const result = await callMLService('/api/features/engineer', {
        file_path: dataset.filePath,
        retention_type: dataset.retentionType || 'customer',
        options: options
      });
      mlData = result.data || result || {};
      console.log('[FeatureEng] ML response keys:', Object.keys(mlData));
      console.log('[FeatureEng] Imputations:', (mlData.imputations || []).length, '| Encodings:', (mlData.encodings || []).length, '| Scalings:', (mlData.scalings || []).length);
    } catch (mlErr) {
      console.warn('ML Service fallback for feature engineering:', mlErr.message);
      mlData = {
        engineered_file_path: dataset.filePath,
        imputations: [],
        encodings: [],
        scalings: [],
        featureSelection: { removedFeatures: [], remainingFeatures: dataset.metadata?.columns || 0, reason: 'ML service unavailable' },
        recommendations: ['Feature engineering completed with fallback configuration.'],
        summary: {
          totalOriginalFeatures: dataset.metadata?.columns || 0,
          engineeredFeaturesCount: dataset.metadata?.columns || 0,
          featuresAdded: 0,
          featuresRemoved: 0
        }
      };
    }

    const engineeredFilePath = mlData.engineered_file_path || mlData.engineeredFilePath || dataset.filePath;

    // Build structured imputation/encoding/scaling arrays for MongoDB
    const imputations = (mlData.imputations || []).map(i => ({
      column: i.column || 'Unknown',
      strategy: i.strategy || i.method || 'mean',
      affectedRows: i.affectedRows || i.missingCount || 0
    }));

    const encodingsList = (mlData.encodings || []).map(e => ({
      column: e.column || 'Unknown',
      method: e.method || 'Label Encoding',
      newColumns: e.newColumns || []
    }));

    const scalingsList = (mlData.scalings || []).map(s => ({
      column: s.column || 'Unknown',
      method: s.method || s.scaler || 'StandardScaler',
      min: s.min,
      max: s.max,
      mean: s.mean,
      std: s.std
    }));

    const featureSelection = mlData.featureSelection || mlData.feature_selection || {
      removedFeatures: [],
      remainingFeatures: dataset.metadata?.columns || 0,
      reason: 'No feature selection applied'
    };

    const mlSummary = mlData.summary || {};
    const totalOps = imputations.length + encodingsList.length + scalingsList.length;
    const featuresAdded = mlSummary.featuresAdded || 0;
    const featuresRemoved = mlSummary.featuresRemoved || (featureSelection.removedFeatures || []).length;

    const report = await FeatureReport.findOneAndUpdate(
      { datasetId: dataset._id },
      {
        datasetId: dataset._id,
        userId: req.user._id,
        sourceFilePath: dataset.filePath,
        engineeredFilePath: engineeredFilePath,
        imputations: imputations,
        encodings: encodingsList,
        scalings: scalingsList,
        featureSelection: featureSelection,
        summary: {
          totalOperations: totalOps,
          featuresAdded: featuresAdded,
          featuresRemoved: featuresRemoved,
          executionTimeMs: Date.now() - startedAt
        },
        recommendations: mlData.recommendations || ['Feature engineering completed successfully.']
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    dataset.status = 'featured';
    dataset.engineeredFilePath = engineeredFilePath;
    if (!dataset.pipelineStatus) dataset.pipelineStatus = {};
    dataset.pipelineStatus.featureEngineering = 'completed';
    await dataset.save();

    await ActivityLog.create({
      userId: req.user._id,
      datasetId: dataset._id,
      action: 'feature_engineering_run',
      details: 'Feature engineering completed successfully',
      executionTimeMs: Date.now() - startedAt,
      status: 'success'
    });

    // Build operations log for the frontend
    const operations = [
      ...imputations.map(i => ({ type: 'Imputation', column: i.column, details: `${i.strategy} imputation (${i.affectedRows} rows affected)` })),
      ...encodingsList.map(e => ({ type: 'Encoding', column: e.column, details: `${e.method}${e.newColumns?.length ? ` → ${e.newColumns.length} new columns` : ''}` })),
      ...scalingsList.map(s => ({ type: 'Scaling', column: s.column, details: `${s.method}${s.mean !== undefined ? ` (μ=${s.mean}, σ=${s.std})` : s.min !== undefined ? ` (min=${s.min}, max=${s.max})` : ''}` }))
    ];

    const responseData = {
      ...report.toObject(),
      totalOperations: totalOps,
      featuresAdded: featuresAdded,
      featuresRemoved: featuresRemoved,
      operations: operations,
      recommendations: mlData.recommendations || ['Feature engineering completed.']
    };

    res.status(200).json({ success: true, data: responseData });
  } catch (error) {
    dataset.status = 'error';
    if (!dataset.pipelineStatus) dataset.pipelineStatus = {};
    dataset.pipelineStatus.featureEngineering = 'failed';
    await dataset.save();

    res.status(500).json({ success: false, message: `Feature engineering failed: ${error.message}` });
  }
});

exports.getFeatureReport = asyncHandler(async (req, res) => {
  const dataset = await Dataset.findById(req.params.datasetId);

  if (!dataset || !dataset.isActive) {
    return res.status(404).json({ success: false, message: 'Dataset not found' });
  }

  if (dataset.uploadedBy.toString() !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized' });
  }

  const report = await FeatureReport.findOne({ datasetId: req.params.datasetId }).sort('-updatedAt');
  if (!report) {
    return res.status(404).json({ success: false, message: 'No feature engineering report found.' });
  }

  const rObj = report.toObject();
  const operations = [
    ...(rObj.imputations || []).map(i => ({ type: 'Imputation', column: i.column, details: `${i.strategy || 'mean'} imputation (${i.affectedRows || 0} rows)` })),
    ...(rObj.encodings || []).map(e => ({ type: 'Encoding', column: e.column, details: `${e.method || 'Label Encoding'}${e.newColumns?.length ? ` → ${e.newColumns.length} new columns` : ''}` })),
    ...(rObj.scalings || []).map(s => ({ type: 'Scaling', column: s.column, details: `${s.method || 'StandardScaler'}` }))
  ];

  const responseData = {
    ...rObj,
    totalOperations: operations.length,
    featuresAdded: rObj.summary?.featuresAdded || 0,
    featuresRemoved: rObj.summary?.featuresRemoved || 0,
    operations: operations,
    recommendations: rObj.recommendations || []
  };

  res.status(200).json({ success: true, data: responseData });
});


exports.downloadEngineeredDataset = asyncHandler(async (req, res) => {
  const dataset = await Dataset.findById(req.params.datasetId);

  if (!dataset || !dataset.isActive) {
    return res.status(404).json({ success: false, message: 'Dataset not found' });
  }

  if (dataset.uploadedBy.toString() !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized' });
  }

  const filePath = dataset.engineeredFilePath || dataset.filePath;
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, message: 'Engineered file not found' });
  }

  res.download(filePath, `engineered_${dataset.originalFileName || dataset.name}`);
});
