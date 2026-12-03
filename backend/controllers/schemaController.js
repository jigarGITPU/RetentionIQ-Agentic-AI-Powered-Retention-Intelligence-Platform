const Dataset = require('../models/Dataset');
const SchemaMappingReport = require('../models/SchemaMappingReport');
const ActivityLog = require('../models/ActivityLog');
const asyncHandler = require('../utils/asyncHandler');
const { callMLService } = require('../services/ml/mlServiceClient');

// Expected schema columns per retention domain
// These are intentionally duplicated here so the backend has no runtime
// dependency on the frontend source tree (prevents ESM/CJS conflicts).
const EXPECTED_SCHEMAS = {
  customer: ['CustomerID', 'Gender', 'Age', 'Tenure', 'MonthlyCharges', 'Contract', 'Email', 'Phone', 'Churn'],
  employee: ['EmployeeID', 'Department', 'JobRole', 'Education', 'MonthlyIncome', 'YearsAtCompany', 'OverTime', 'PerformanceRating', 'Attrition']
};

const DOMAIN_TARGETS = {
  customer: ['CustomerID', 'Gender', 'Age', 'Tenure', 'MonthlyCharges', 'Contract', 'Email', 'Phone', 'Churn'],
  employee: ['EmployeeID', 'Department', 'JobRole', 'Education', 'MonthlyIncome', 'YearsAtCompany', 'OverTime', 'PerformanceRating', 'Attrition']
};


exports.runSchemaMapping = asyncHandler(async (req, res) => {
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

    let rawMappings = [];
    try {
      const result = await callMLService('/api/schema/map', {
        file_path: dataset.filePath,
        retention_type: dataset.retentionType || 'customer',
        column_names: dataset.metadata?.columnNames || []
      });
      rawMappings = Array.isArray(result) ? result : (result?.mappings || result?.data || []);
    } catch (mlErr) {
      console.warn('ML Service fallback for schema mapping:', mlErr.message);
      // Fallback in-node rapidfuzz-like mapping logic
      const targetCols = DOMAIN_TARGETS[dataset.retentionType || 'customer'];
      const sourceCols = dataset.metadata?.columnNames || [];
      rawMappings = sourceCols.map(col => {
        const exactMatch = targetCols.find(t => t.toLowerCase() === col.toLowerCase());
        if (exactMatch) {
          return { sourceColumn: col, targetColumn: exactMatch, confidence: 100, method: 'exact', status: 'auto' };
        }
        return { sourceColumn: col, targetColumn: null, confidence: 0, method: 'none', status: 'unmapped' };
      });
    }

    const autoMapped = rawMappings.filter(m => m.status === 'auto').length;
    const suggested = rawMappings.filter(m => m.status === 'suggested').length;
    const unmapped = rawMappings.filter(m => m.status === 'unmapped').length;

    const report = await SchemaMappingReport.findOneAndUpdate(
      { datasetId: dataset._id },
      {
        datasetId: dataset._id,
        userId: req.user._id,
        retentionType: dataset.retentionType || 'customer',
        mappings: rawMappings,
        unmappedColumns: rawMappings.filter(m => m.status === 'unmapped').map(m => m.sourceColumn),
        summary: {
          totalColumns: rawMappings.length,
          autoMapped,
          suggested,
          unmapped,
          executionTimeMs: Date.now() - startedAt
        },
        appliedAt: new Date()
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    dataset.status = 'schema_mapped';
    if (!dataset.pipelineStatus) dataset.pipelineStatus = {};
    dataset.pipelineStatus.schemaMapping = 'completed';
    await dataset.save();

    await ActivityLog.create({
      userId: req.user._id,
      datasetId: dataset._id,
      action: 'schema_mapping_run',
      details: 'Schema mapping completed successfully',
      executionTimeMs: Date.now() - startedAt,
      status: 'success'
    });

    const responseData = {
      ...report.toObject(),
      availableTargets: DOMAIN_TARGETS[dataset.retentionType || 'customer']
    };

    res.status(200).json({ success: true, data: responseData });
  } catch (error) {
    dataset.status = 'error';
    if (!dataset.pipelineStatus) dataset.pipelineStatus = {};
    dataset.pipelineStatus.schemaMapping = 'failed';
    await dataset.save();

    res.status(500).json({ success: false, message: `Schema mapping failed: ${error.message}` });
  }
});

exports.getSchemaReport = asyncHandler(async (req, res) => {
  const dataset = await Dataset.findById(req.params.datasetId);

  if (!dataset || !dataset.isActive) {
    return res.status(404).json({ success: false, message: 'Dataset not found' });
  }

  if (dataset.uploadedBy.toString() !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized' });
  }

  const report = await SchemaMappingReport.findOne({ datasetId: req.params.datasetId }).sort('-updatedAt');
  if (!report) {
    return res.status(404).json({ success: false, message: 'No schema mapping report found.' });
  }

  const responseData = {
    ...report.toObject(),
    availableTargets: DOMAIN_TARGETS[dataset.retentionType || 'customer']
  };

  res.status(200).json({ success: true, data: responseData });
});

exports.applySchemaMapping = asyncHandler(async (req, res) => {
  const dataset = await Dataset.findById(req.params.datasetId);

  if (!dataset || !dataset.isActive) {
    return res.status(404).json({ success: false, message: 'Dataset not found' });
  }

  if (dataset.uploadedBy.toString() !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized' });
  }

  dataset.schemaMapping = req.body.mappings;
  if (!dataset.pipelineStatus) dataset.pipelineStatus = {};
  dataset.pipelineStatus.schemaMapping = 'completed';
  
  dataset.processingHistory.push({
    action: 'schema_mapping_applied',
    details: 'User applied schema mappings',
    performedBy: req.user.id
  });
  
  await dataset.save();

  res.status(200).json({ success: true, data: dataset });
});

