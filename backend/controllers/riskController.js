const Dataset = require('../models/Dataset');
const RiskReport = require('../models/RiskReport');
const ActivityLog = require('../models/ActivityLog');
const asyncHandler = require('../utils/asyncHandler');
const { callMLService } = require('../services/ml/mlServiceClient');

exports.runRiskScoring = asyncHandler(async (req, res) => {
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

    let mlData;
    try {
      const result = await callMLService('/api/risk/score', {
        file_path: dataset.filePath,
        retention_type: dataset.retentionType || 'customer'
      });
      mlData = result.data || result || {};
    } catch (mlErr) {
      console.warn('[RiskController] ML Service unavailable for risk scoring:', mlErr.message);
      // DO NOT return fabricated data — surface the unavailability to the caller
      dataset.status = 'error';
      await dataset.save();
      return res.status(503).json({
        success: false,
        message: 'ML Service unavailable for risk scoring. Please ensure the ML service is running and try again.',
        mlServiceError: mlErr.message
      });
    }

    const formattedDistribution = {
      low: mlData.distribution?.Low ?? mlData.distribution?.low ?? 0,
      medium: mlData.distribution?.Medium ?? mlData.distribution?.medium ?? 0,
      high: mlData.distribution?.High ?? mlData.distribution?.high ?? 0,
      critical: mlData.distribution?.Critical ?? mlData.distribution?.critical ?? 0
    };

    const formattedRecords = (mlData.records || []).map((r, idx) => ({
      rowIndex: r.row_index ?? r.recordId ?? idx + 1,
      riskScore: r.risk_score ?? r.riskScore ?? null,
      riskLevel: ((r.risk_level ?? r.riskLevel) || '').toLowerCase() || null,
      factors: r.factors || []
    }));

    const avgScore = mlData.avgRiskScore ?? mlData.avg_risk_score ?? null;

    const report = await RiskReport.findOneAndUpdate(
      { datasetId: dataset._id },
      {
        datasetId: dataset._id,
        userId: req.user._id,
        retentionType: dataset.retentionType || 'customer',
        records: formattedRecords,
        distribution: formattedDistribution,
        avgRiskScore: avgScore,
        summary: {
          totalAnalyzed: dataset.metadata?.rows || formattedRecords.length,
          highRiskCount: formattedRecords.filter(r => r.riskLevel === 'high' || r.riskLevel === 'critical').length,
          executionTimeMs: Date.now() - startedAt
        },
        recommendations: (mlData.recommendations && typeof mlData.recommendations === 'object' && !Array.isArray(mlData.recommendations))
          ? Object.values(mlData.recommendations)
          : (mlData.recommendations || [])
      },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    );

    dataset.status = 'scored';
    if (!dataset.pipelineStatus) dataset.pipelineStatus = {};
    dataset.pipelineStatus.riskScoring = 'completed';
    await dataset.save();

    await ActivityLog.create({
      userId: req.user._id,
      datasetId: dataset._id,
      action: 'risk_scoring_run',
      details: 'Risk scoring completed successfully',
      executionTimeMs: Date.now() - startedAt,
      status: 'success'
    });

    const dist = report.distribution || {};
    const chartDist = [
      { name: 'Low', value: dist.low ?? 0 },
      { name: 'Medium', value: dist.medium ?? 0 },
      { name: 'High', value: dist.high ?? 0 },
      { name: 'Critical', value: dist.critical ?? 0 }
    ];

    const mappedRecords = (mlData.records || []).map((r, idx) => ({
      rowIndex: r.row_index ?? r.recordId ?? idx + 1,
      score: r.risk_score ?? r.riskScore ?? null,
      level: r.risk_level ?? r.riskLevel ?? null
    }));

    const responseData = {
      ...report.toObject(),
      averageRisk: report.avgRiskScore ?? null,
      highRiskCount: formattedRecords.filter(r => r.riskLevel === 'high' || r.riskLevel === 'critical').length,
      criticalCount: formattedRecords.filter(r => r.riskLevel === 'critical').length,
      distribution: chartDist,
      records: mappedRecords
    };

    res.status(200).json({ success: true, data: responseData });
  } catch (error) {
    dataset.status = 'error';
    if (!dataset.pipelineStatus) dataset.pipelineStatus = {};
    dataset.pipelineStatus.riskScoring = 'failed';
    await dataset.save();

    res.status(500).json({ success: false, message: `Risk scoring failed: ${error.message}` });
  }
});


exports.getRiskReport = asyncHandler(async (req, res) => {
  const dataset = await Dataset.findById(req.params.datasetId);

  if (!dataset || !dataset.isActive) {
    return res.status(404).json({ success: false, message: 'Dataset not found' });
  }

  if (dataset.uploadedBy.toString() !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized' });
  }

  const report = await RiskReport.findOne({ datasetId: req.params.datasetId }).sort('-updatedAt');
  if (!report) {
    return res.status(404).json({ success: false, message: 'No risk report found.' });
  }

  const dist = report.distribution || {};
  const chartDist = [
    { name: 'Low', value: dist.low ?? dist.Low ?? 0 },
    { name: 'Medium', value: dist.medium ?? dist.Medium ?? 0 },
    { name: 'High', value: dist.high ?? dist.High ?? 0 },
    { name: 'Critical', value: dist.critical ?? dist.Critical ?? 0 }
  ];

  const mappedRecords = (report.records || []).map((r, idx) => ({
    rowIndex: r.rowIndex ?? idx + 1,
    score: r.riskScore ?? null,
    level: r.riskLevel ?? null
  }));

  const highRiskCount = mappedRecords.filter(r => r.level === 'high' || r.level === 'critical').length;
  const criticalCount = mappedRecords.filter(r => r.level === 'critical').length;

  const responseData = {
    ...report.toObject(),
    averageRisk: report.avgRiskScore ?? null,
    highRiskCount,
    criticalCount,
    distribution: chartDist,
    records: mappedRecords
  };

  res.status(200).json({ success: true, data: responseData });
});


