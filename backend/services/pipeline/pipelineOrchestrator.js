/**
 * Pipeline Orchestrator — Phase 1 Foundation
 *
 * Executes the full 16-stage automated data-to-prediction pipeline.
 * Reuses ALL existing services/controllers logic — does NOT duplicate implementations.
 *
 * Stage order:
 *  1.  ingestion         — parse file, extract metadata (already done on upload)
 *  2.  schemaMapping     — intelligent column mapping (callMLService /api/schema/map)
 *  3.  validation        — data quality checks (runValidation service)
 *  4.  cleaning          — data cleaning (runCleaning service)
 *  5.  missingValues     — missing value analysis (callMLService /api/missing-values/analyze)
 *  6.  duplicates        — duplicate detection (callMLService /api/duplicates/detect)
 *  7.  selfHealing       — auto correction (callMLService /api/healing/run)
 *  8.  readiness         — data readiness score (callMLService /api/readiness/analyze)
 *  9.  statistics        — statistical profiling (callMLService /api/statistics/compute)
 *  10. featureEngineering — feature transformations (callMLService /api/features/engineer)
 *  11. analytics         — EDA (callMLService /api/analytics/generate)
 *  12. segmentation      — K-Means clustering (callMLService /api/segmentation/run)
 *  13. modelSelection    — smart model selector (callMLService /api/model-selector/recommend)
 *  14. training          — train RF/XGB/LR models (callMLService /api/prediction/train)
 *  15. prediction        — generate predictions (callMLService /api/prediction/predict)
 *  16. riskScoring       — compute risk scores (callMLService /api/risk/score)
 */

const Dataset = require('../../models/Dataset');
const ActivityLog = require('../../models/ActivityLog');
const { callMLService, checkMLServiceHealth } = require('../ml/mlServiceClient');
const { runValidation } = require('../validation/validationService');
const { runCleaning } = require('../cleaning/cleaningService');

// Report models
const SchemaMappingReport = require('../../models/SchemaMappingReport');
const ValidationReport = require('../../models/ValidationReport');
const CleaningReport = require('../../models/CleaningReport');
const MissingValueReport = require('../../models/MissingValueReport');
const DuplicateReport = require('../../models/DuplicateReport');
const SelfHealingReport = require('../../models/SelfHealingReport');
const ReadinessReport = require('../../models/ReadinessReport');
const DatasetStatistic = require('../../models/DatasetStatistic');
const FeatureReport = require('../../models/FeatureReport');
const AnalyticsReport = require('../../models/AnalyticsReport');
const SegmentationReport = require('../../models/SegmentationReport');
const ModelRecommendation = require('../../models/ModelRecommendation');
const PredictionReport = require('../../models/PredictionReport');
const RiskReport = require('../../models/RiskReport');

// Stage list with display names and progress weights (must sum to 100)
const PIPELINE_STAGES = [
  { key: 'ingestion',          label: 'Dataset Ingestion',       weight: 2  },
  { key: 'schemaMapping',      label: 'Schema Detection',         weight: 6  },
  { key: 'validation',         label: 'Validation',               weight: 6  },
  { key: 'cleaning',           label: 'Cleaning',                 weight: 8  },
  { key: 'missingValues',      label: 'Missing Value Analysis',   weight: 6  },
  { key: 'duplicates',         label: 'Duplicate Detection',      weight: 6  },
  { key: 'selfHealing',        label: 'Self-Healing',             weight: 6  },
  { key: 'readiness',          label: 'Data Readiness',           weight: 6  },
  { key: 'statistics',         label: 'Statistics',               weight: 6  },
  { key: 'featureEngineering', label: 'Feature Engineering',      weight: 8  },
  { key: 'analytics',          label: 'Analytics / EDA',          weight: 8  },
  { key: 'segmentation',       label: 'Segmentation',             weight: 8  },
  { key: 'modelSelection',     label: 'Model Selection',          weight: 6  },
  { key: 'training',           label: 'Model Training',           weight: 10 },
  { key: 'prediction',         label: 'Risk Prediction',          weight: 8  },
  { key: 'riskScoring',        label: 'Risk Scoring',             weight: 6  },
]; // total = 106 — normalize dynamically

const TOTAL_WEIGHT = PIPELINE_STAGES.reduce((s, st) => s + st.weight, 0);

// ─── Utility: Update stage status in DB ──────────────────────────────────────
async function updateStageStatus(datasetId, stageKey, status, extras = {}) {
  const update = {
    [`pipeline.stages.${stageKey}.status`]: status,
    [`pipeline.stages.${stageKey}.updatedAt`]: new Date(),
  };
  if (extras.startedAt)   update[`pipeline.stages.${stageKey}.startedAt`] = extras.startedAt;
  if (extras.completedAt) update[`pipeline.stages.${stageKey}.completedAt`] = extras.completedAt;
  if (extras.error)       update[`pipeline.stages.${stageKey}.error`] = extras.error;
  if (extras.durationMs !== undefined) update[`pipeline.stages.${stageKey}.durationMs`] = extras.durationMs;

  await Dataset.findByIdAndUpdate(datasetId, { $set: update }, { new: false });
}

// ─── Utility: Compute progress % from completed stages ────────────────────────
function computeProgress(completedStages) {
  let weight = 0;
  for (const stage of PIPELINE_STAGES) {
    if (completedStages.includes(stage.key)) weight += stage.weight;
  }
  return Math.round((weight / TOTAL_WEIGHT) * 100);
}

// ─── Utility: Update overall pipeline progress ────────────────────────────────
async function updateOverallProgress(datasetId, completedStages, currentStage) {
  const progress = computeProgress(completedStages);
  await Dataset.findByIdAndUpdate(datasetId, {
    $set: {
      'pipeline.overall': 'processing',
      'pipeline.currentStage': currentStage,
      'pipeline.progress': progress,
    }
  });
}

// ─── Log activity helper ──────────────────────────────────────────────────────
async function logActivity(datasetId, userId, action, details, status = 'success', durationMs = 0) {
  try {
    await ActivityLog.create({ userId, datasetId, action, details, executionTimeMs: durationMs, status });
  } catch (_) { /* don't let logging failure break the pipeline */ }
}

// ─── Stage Runner ─────────────────────────────────────────────────────────────
/**
 * Runs a single pipeline stage with full error capture and status tracking.
 */
async function runStage(stageKey, label, fn, ctx) {
  const startedAt = new Date();
  await updateStageStatus(ctx.datasetId, stageKey, 'running', { startedAt });
  console.log(`[Pipeline:${ctx.datasetId}] ▶ ${label}`);

  let result = null;
  try {
    result = await fn(ctx);
    const completedAt = new Date();
    const durationMs = completedAt - startedAt;
    await updateStageStatus(ctx.datasetId, stageKey, 'completed', { completedAt, durationMs });
    ctx.completedStages.push(stageKey);
    await updateOverallProgress(ctx.datasetId, ctx.completedStages, stageKey);
    console.log(`[Pipeline:${ctx.datasetId}] ✓ ${label} (${durationMs}ms)`);
    return { success: true, result };
  } catch (err) {
    const completedAt = new Date();
    const durationMs = completedAt - startedAt;
    const errorMsg = err.message || String(err);
    await updateStageStatus(ctx.datasetId, stageKey, 'failed', { completedAt, durationMs, error: errorMsg });
    console.error(`[Pipeline:${ctx.datasetId}] ✗ ${label}: ${errorMsg}`);
    await logActivity(ctx.datasetId, ctx.userId, `pipeline_${stageKey}_failed`, errorMsg, 'error', durationMs);
    return { success: false, error: errorMsg };
  }
}

// ─── Individual Stage Implementations ────────────────────────────────────────

async function stageIngestion(ctx) {
  // Ingestion is already done at upload time — just verify the file exists
  const fs = require('fs');
  if (!ctx.dataset.filePath || !fs.existsSync(ctx.dataset.filePath)) {
    throw new Error(`Dataset file not found: ${ctx.dataset.filePath}`);
  }
  return { filePath: ctx.dataset.filePath };
}

async function stageSchemaMapping(ctx) {
  const { dataset } = ctx;
  const DOMAIN_TARGETS = {
    customer: ['CustomerID', 'Gender', 'Age', 'Tenure', 'MonthlyCharges', 'Contract', 'Churn'],
    employee: ['EmployeeID', 'Department', 'JobRole', 'MonthlyIncome', 'YearsAtCompany', 'OverTime', 'Attrition']
  };

  let rawMappings = [];
  try {
    const result = await callMLService('/api/schema/map', {
      file_path: dataset.filePath,
      retention_type: dataset.retentionType || 'customer',
      column_names: dataset.metadata?.columnNames || []
    });
    rawMappings = Array.isArray(result) ? result : (result?.mappings || result?.data || []);
  } catch (mlErr) {
    console.warn(`[Pipeline:${ctx.datasetId}] Schema ML unavailable, using exact-match fallback:`, mlErr.message);
    const targetCols = DOMAIN_TARGETS[dataset.retentionType || 'customer'];
    const sourceCols = dataset.metadata?.columnNames || [];
    rawMappings = sourceCols.map(col => {
      const exactMatch = targetCols.find(t => t.toLowerCase() === col.toLowerCase());
      return exactMatch
        ? { sourceColumn: col, targetColumn: exactMatch, confidence: 100, method: 'exact', status: 'auto' }
        : { sourceColumn: col, targetColumn: null, confidence: 0, method: 'none', status: 'unmapped' };
    });
  }

  await SchemaMappingReport.findOneAndUpdate(
    { datasetId: dataset._id },
    {
      datasetId: dataset._id,
      userId: ctx.userId,
      retentionType: dataset.retentionType || 'customer',
      mappings: rawMappings,
      unmappedColumns: rawMappings.filter(m => m.status === 'unmapped').map(m => m.sourceColumn),
      summary: { totalColumns: rawMappings.length, autoMapped: rawMappings.filter(m => m.status === 'auto').length },
      appliedAt: new Date()
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, {
    $set: {
      status: 'schema_mapped',
      'pipelineStatus.schemaMapping': 'completed',
      schemaMapping: rawMappings
    }
  });
  return { mapped: rawMappings.length };
}

async function stageValidation(ctx) {
  const { dataset } = ctx;
  const result = await runValidation(dataset);

  await ValidationReport.findOneAndUpdate(
    { datasetId: dataset._id },
    {
      datasetId: dataset._id,
      userId: ctx.userId,
      sourceFilePath: result.sourceFilePath,
      validatedFilePath: result.validatedFilePath,
      status: result.status,
      rules: result.rules,
      passedRules: result.passedRules,
      warnings: result.warnings,
      errors: result.errors,
      recommendations: result.recommendations,
      summary: result.summary
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, {
    $set: {
      validatedFilePath: result.validatedFilePath || dataset.validatedFilePath,
      status: 'validated',
      'pipelineStatus.validation': 'completed',
    }
  });

  // Refresh dataset for subsequent stages
  ctx.dataset = await Dataset.findById(ctx.datasetId);
  return { status: result.status };
}

async function stageCleaning(ctx) {
  const { dataset } = ctx;
  const result = await runCleaning(dataset);

  await CleaningReport.findOneAndUpdate(
    { datasetId: dataset._id },
    {
      datasetId: dataset._id,
      userId: ctx.userId,
      sourceFilePath: result.sourceFilePath,
      cleanedFilePath: result.cleanedFilePath,
      originalRowCount: result.originalRowCount,
      cleanedRowCount: result.cleanedRowCount,
      operations: result.operations,
      summary: result.summary,
      recommendations: result.recommendations
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, {
    $set: {
      cleanedFilePath: result.cleanedFilePath,
      status: 'cleaned',
      'pipelineStatus.cleaning': 'completed'
    }
  });

  ctx.dataset = await Dataset.findById(ctx.datasetId);
  ctx.workingFilePath = result.cleanedFilePath || dataset.filePath;
  return { rowsRemoved: result.summary?.rowsRemoved || 0 };
}

async function stageMissingValues(ctx) {
  const filePath = ctx.workingFilePath || ctx.dataset.filePath;
  let mlData = {};
  try {
    const result = await callMLService('/api/missing-values/analyze', {
      file_path: filePath,
      retention_type: ctx.dataset.retentionType || 'customer'
    });
    mlData = result.data || result || {};
  } catch (mlErr) {
    console.warn(`[Pipeline:${ctx.datasetId}] Missing values ML unavailable:`, mlErr.message);
    mlData = { columns: [], totalMissing: 0, strategy: 'skipped_ml_unavailable' };
  }

  await MissingValueReport.findOneAndUpdate(
    { datasetId: ctx.datasetId },
    {
      datasetId: ctx.datasetId,
      userId: ctx.userId,
      columns: mlData.columns || [],
      totalMissing: mlData.totalMissing || mlData.total_missing || 0,
      strategy: mlData.strategy || 'mean_median_mode',
      summary: { executionTimeMs: 0, totalMissing: mlData.totalMissing || 0 }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, { $set: { 'pipelineStatus.missingValues': 'completed' } });
  return { totalMissing: mlData.totalMissing || 0 };
}

async function stageDuplicates(ctx) {
  const filePath = ctx.workingFilePath || ctx.dataset.filePath;
  let mlData = {};
  try {
    const result = await callMLService('/api/duplicates/detect', {
      file_path: filePath,
      retention_type: ctx.dataset.retentionType || 'customer'
    });
    mlData = result.data || result || {};
  } catch (mlErr) {
    console.warn(`[Pipeline:${ctx.datasetId}] Duplicates ML unavailable:`, mlErr.message);
    mlData = { duplicateCount: 0, duplicateRows: [], summary: 'Duplicate detection skipped — ML unavailable' };
  }

  await DuplicateReport.findOneAndUpdate(
    { datasetId: ctx.datasetId },
    {
      datasetId: ctx.datasetId,
      userId: ctx.userId,
      duplicateCount: mlData.duplicateCount || mlData.duplicate_count || 0,
      duplicateRows: mlData.duplicateRows || mlData.duplicate_rows || [],
      summary: mlData.summary || {},
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, { $set: { 'pipelineStatus.duplicates': 'completed' } });
  return { duplicates: mlData.duplicateCount || 0 };
}

async function stageSelfHealing(ctx) {
  const filePath = ctx.workingFilePath || ctx.dataset.filePath;
  let mlData = {};
  try {
    const result = await callMLService('/api/healing/run', {
      file_path: filePath,
      retention_type: ctx.dataset.retentionType || 'customer',
      schema_mapping: ctx.dataset.schemaMapping || []
    });
    mlData = result.data || result || {};
  } catch (mlErr) {
    console.warn(`[Pipeline:${ctx.datasetId}] Self-healing ML unavailable:`, mlErr.message);
    mlData = { healed_file_path: filePath, repairs: [], summary: 'Self-healing skipped — ML unavailable' };
  }

  const healedFilePath = mlData.healed_file_path || mlData.healedFilePath || filePath;

  await SelfHealingReport.findOneAndUpdate(
    { datasetId: ctx.datasetId },
    {
      datasetId: ctx.datasetId,
      userId: ctx.userId,
      sourceFilePath: filePath,
      healedFilePath,
      repairs: (mlData.repairs || []).map(r => ({
        column: r.column,
        repairType: r.repairType || r.repair_type || 'standardization',
        affectedRows: r.affectedRows || r.affected_rows || 0,
        details: r.details || 'Value formatted'
      })),
      summary: { totalRepairs: (mlData.repairs || []).length }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, {
    $set: {
      healedFilePath,
      status: 'healed',
      'pipelineStatus.selfHealing': 'completed'
    }
  });

  ctx.workingFilePath = healedFilePath;
  ctx.dataset = await Dataset.findById(ctx.datasetId);
  return { repairs: (mlData.repairs || []).length };
}

async function stageReadiness(ctx) {
  const filePath = ctx.workingFilePath || ctx.dataset.filePath;
  let mlData = {};
  try {
    const result = await callMLService('/api/readiness/analyze', {
      file_path: filePath,
      retention_type: ctx.dataset.retentionType || 'customer'
    });
    mlData = result.data || result || {};
  } catch (mlErr) {
    console.warn(`[Pipeline:${ctx.datasetId}] Readiness ML unavailable:`, mlErr.message);
    mlData = { overallScore: null, grade: 'UNKNOWN', status: 'ml_unavailable', dimensions: {} };
  }

  await ReadinessReport.findOneAndUpdate(
    { datasetId: ctx.datasetId },
    {
      datasetId: ctx.datasetId,
      userId: ctx.userId,
      overallScore: mlData.overallScore || mlData.overall_score || null,
      grade: mlData.grade || 'UNKNOWN',
      status: mlData.status || 'analyzed',
      dimensions: mlData.dimensions || {},
      recommendations: mlData.recommendations || []
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, { $set: { 'pipelineStatus.readiness': 'completed' } });
  return { score: mlData.overallScore };
}

async function stageStatistics(ctx) {
  const filePath = ctx.workingFilePath || ctx.dataset.filePath;
  let mlData = {};
  try {
    const result = await callMLService('/api/statistics/compute', {
      file_path: filePath,
      retention_type: ctx.dataset.retentionType || 'customer'
    });
    mlData = result.data || result || {};
  } catch (mlErr) {
    console.warn(`[Pipeline:${ctx.datasetId}] Statistics ML unavailable:`, mlErr.message);
    mlData = { columns: {}, summary: 'Statistics unavailable — ML service offline' };
  }

  await DatasetStatistic.findOneAndUpdate(
    { datasetId: ctx.datasetId },
    {
      datasetId: ctx.datasetId,
      userId: ctx.userId,
      columns: mlData.columns || mlData.statistics || {},
      summary: mlData.summary || {},
      computedAt: new Date()
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, { $set: { 'pipelineStatus.statistics': 'completed' } });
  return { columns: Object.keys(mlData.columns || {}).length };
}

async function stageFeatureEngineering(ctx) {
  const filePath = ctx.workingFilePath || ctx.dataset.filePath;
  let mlData = {};
  try {
    const result = await callMLService('/api/features/engineer', {
      file_path: filePath,
      retention_type: ctx.dataset.retentionType || 'customer'
    });
    mlData = result.data || result || {};
  } catch (mlErr) {
    console.warn(`[Pipeline:${ctx.datasetId}] Feature engineering ML unavailable:`, mlErr.message);
    mlData = { engineered_file_path: filePath, features: [], summary: 'Feature engineering unavailable' };
  }

  const engineeredFilePath = mlData.engineered_file_path || mlData.engineeredFilePath || filePath;

  await FeatureReport.findOneAndUpdate(
    { datasetId: ctx.datasetId },
    {
      datasetId: ctx.datasetId,
      userId: ctx.userId,
      features: mlData.features || [],
      engineeredFilePath,
      summary: mlData.summary || {}
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, {
    $set: {
      engineeredFilePath,
      status: 'featured',
      'pipelineStatus.featureEngineering': 'completed'
    }
  });

  ctx.workingFilePath = engineeredFilePath;
  ctx.dataset = await Dataset.findById(ctx.datasetId);
  return { features: (mlData.features || []).length };
}

async function stageAnalytics(ctx) {
  const filePath = ctx.workingFilePath || ctx.dataset.filePath;
  let mlData = {};
  try {
    const result = await callMLService('/api/analytics/generate', {
      file_path: filePath,
      retention_type: ctx.dataset.retentionType || 'customer'
    });
    mlData = result.data || result || {};
  } catch (mlErr) {
    console.warn(`[Pipeline:${ctx.datasetId}] Analytics ML unavailable:`, mlErr.message);
    mlData = {
      summary_statistics: { total_rows: ctx.dataset.metadata?.rows || 0 },
      correlation_matrix: {}, distributions: {}, categorical_analysis: {},
      numeric_analysis: {}, business_insights: ['Analytics unavailable — ML service offline']
    };
  }

  await AnalyticsReport.findOneAndUpdate(
    { datasetId: ctx.datasetId },
    {
      datasetId: ctx.datasetId,
      userId: ctx.userId,
      retentionType: ctx.dataset.retentionType || 'customer',
      summaryStats: mlData.summary_statistics || {},
      correlations: mlData.correlation_matrix || {},
      correlationHighlights: mlData.correlation_highlights || {},
      distributions: mlData.distributions || {},
      categoricalAnalysis: mlData.categorical_analysis || {},
      numericAnalysis: mlData.numeric_analysis || {},
      outlierAnalysis: mlData.outlier_analysis || {},
      featureRelationships: mlData.feature_relationships || [],
      businessInsights: mlData.business_insights || [],
      summary: { executionTimeMs: 0 }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, {
    $set: { status: 'analyzed', 'pipelineStatus.analytics': 'completed' }
  });
  return { insights: (mlData.business_insights || []).length };
}

async function stageSegmentation(ctx) {
  const filePath = ctx.workingFilePath || ctx.dataset.filePath;
  let mlData = {};
  try {
    const result = await callMLService('/api/segmentation/run', {
      file_path: filePath,
      retention_type: ctx.dataset.retentionType || 'customer'
    });
    mlData = result.data || result || {};
  } catch (mlErr) {
    console.warn(`[Pipeline:${ctx.datasetId}] Segmentation ML unavailable:`, mlErr.message);
    mlData = { algorithm: 'KMeans', nClusters: 0, clusters: [], silhouetteScore: null, mlUnavailable: true };
  }

  await SegmentationReport.findOneAndUpdate(
    { datasetId: ctx.datasetId },
    {
      datasetId: ctx.datasetId,
      userId: ctx.userId,
      retentionType: ctx.dataset.retentionType || 'customer',
      algorithm: mlData.algorithm || 'KMeans',
      nClusters: mlData.nClusters || mlData.n_clusters || 0,
      clusters: mlData.clusters || [],
      elbowData: mlData.elbowData || mlData.elbow_data || [],
      silhouetteScore: mlData.silhouetteScore || mlData.silhouette_score || null,
      summary: { totalClusters: mlData.nClusters || 0 }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, {
    $set: { status: 'segmented', 'pipelineStatus.segmentation': 'completed' }
  });
  return { clusters: mlData.nClusters || 0 };
}

async function stageModelSelection(ctx) {
  const filePath = ctx.workingFilePath || ctx.dataset.filePath;
  let mlData = {};
  try {
    const result = await callMLService('/api/model-selector/recommend', {
      file_path: filePath,
      retention_type: ctx.dataset.retentionType || 'customer'
    });
    mlData = result.data || result || {};
  } catch (mlErr) {
    console.warn(`[Pipeline:${ctx.datasetId}] Model selector ML unavailable:`, mlErr.message);
    mlData = { recommended_model: 'XGBoost', reason: 'Default — ML selector unavailable', alternatives: [] };
  }

  await ModelRecommendation.findOneAndUpdate(
    { datasetId: ctx.datasetId },
    {
      datasetId: ctx.datasetId,
      userId: ctx.userId,
      recommendedModel: mlData.recommended_model || mlData.recommendedModel || 'XGBoost',
      reason: mlData.reason || '',
      alternatives: mlData.alternatives || [],
      datasetCharacteristics: mlData.dataset_characteristics || {}
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  ctx.recommendedModel = mlData.recommended_model || mlData.recommendedModel || 'XGBoost';
  return { model: ctx.recommendedModel };
}

async function stageTraining(ctx) {
  const filePath = ctx.workingFilePath || ctx.dataset.filePath;
  const dataset = ctx.dataset || await Dataset.findById(ctx.datasetId);
  const datasetId = ctx.datasetId || dataset._id;
  const version = dataset.version || 1;

  let mlData = {};
  try {
    const result = await callMLService('/api/prediction/train', {
      file_path: filePath,
      retention_type: dataset.retentionType || 'customer',
      dataset_id: String(datasetId),
      version: version,
    });
    mlData = result.data || result || {};
  } catch (mlErr) {
    // Training failure is CRITICAL — do not fabricate metrics
    throw new Error(`Model training failed — ML service error: ${mlErr.message}`);
  }

  const targetCol = mlData.targetColumn || mlData.target_column ||
    (dataset.retentionType === 'employee' ? 'Attrition' : 'Churn');
  const rawMetrics = mlData.metrics || mlData.models || [];
  const mappedModels = rawMetrics.map(m => ({
    name: m.model || m.name || 'Model',
    accuracy: m.accuracy || 0,
    precision: m.precision || 0,
    recall: m.recall || 0,
    f1Score: m.f1 || m.f1Score || 0,
    rocAuc: m.roc_auc || m.rocAuc || 0,
    trainingTimeSeconds: m.training_time || 0,
    modelPath: m.model_path || m.modelPath || null,
    preprocessorPath: m.preprocessor_path || m.preprocessorPath || null,
    modelVersion: m.model_version || String(version),
  }));

  await PredictionReport.findOneAndUpdate(
    { datasetId: dataset._id },
    {
      datasetId: dataset._id,
      userId: ctx.userId,
      retentionType: dataset.retentionType || 'customer',
      targetColumn: targetCol,
      models: mappedModels,
      bestModel: mlData.best_model || mlData.bestModel || 'XGBoost',
      modelVersion: String(version),
      summary: {
        totalModels: mappedModels.length,
        bestModelName: mlData.best_model || 'XGBoost',
        bestF1Score: mappedModels[0]?.f1Score || 0,
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, {
    $set: { status: 'trained', 'pipelineStatus.training': 'completed' }
  });
  ctx.bestModelName = mlData.best_model || mlData.bestModel || 'XGBoost';
  return { bestModel: ctx.bestModelName, totalModels: mappedModels.length };
}

async function stagePrediction(ctx) {
  const filePath = ctx.workingFilePath || ctx.dataset.filePath;
  const dataset = await Dataset.findById(ctx.datasetId);
  const modelName = ctx.bestModelName || ctx.recommendedModel || 'XGBoost';

  let mlData = {};
  try {
    const result = await callMLService('/api/prediction/predict', {
      file_path: filePath,
      retention_type: dataset.retentionType || 'customer',
      model_name: modelName,
      dataset_id: String(dataset._id),
      version: dataset.version || 1,
    });
    mlData = result.data || result || {};
  } catch (mlErr) {
    throw new Error(`Prediction generation failed — ML service error: ${mlErr.message}`);
  }

  const rawPredictions = Array.isArray(mlData) ? mlData : (mlData.predictions || []);
  const mappedPredictions = rawPredictions.map((p, idx) => ({
    rowIndex: p.row_index !== undefined ? p.row_index : idx,
    prediction: p.prediction !== undefined ? p.prediction : 0,
    probability: p.probability !== undefined ? p.probability : 0,
    confidence: typeof p.confidence === 'number' ? p.confidence : (p.probability || 0),
  }));

  await PredictionReport.findOneAndUpdate(
    { datasetId: ctx.datasetId },
    { $set: { predictions: mappedPredictions, 'summary.totalPredictions': mappedPredictions.length } },
    { new: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, { $set: { 'pipelineStatus.prediction': 'completed' } });
  return { predictions: mappedPredictions.length };
}

async function stageRiskScoring(ctx) {
  const filePath = ctx.workingFilePath || ctx.dataset.filePath;

  let mlData = {};
  try {
    const result = await callMLService('/api/risk/score', {
      file_path: filePath,
      retention_type: ctx.dataset.retentionType || 'customer',
      dataset_id: String(ctx.datasetId),
    });
    mlData = result.data || result || {};
  } catch (mlErr) {
    throw new Error(`Risk scoring failed — ML service error: ${mlErr.message}`);
  }

  const formattedDistribution = mlData.distribution ? {
    low: mlData.distribution.Low || mlData.distribution.low || 0,
    medium: mlData.distribution.Medium || mlData.distribution.medium || 0,
    high: mlData.distribution.High || mlData.distribution.high || 0,
    critical: mlData.distribution.Critical || mlData.distribution.critical || 0,
  } : null;

  const formattedRecords = (mlData.records || []).map((r, idx) => ({
    rowIndex: r.row_index ?? idx,
    riskScore: r.risk_score ?? r.riskScore ?? 0,
    riskLevel: (r.risk_level ?? r.riskLevel ?? 'low').toLowerCase(),
    factors: r.factors || [],
  }));

  await RiskReport.findOneAndUpdate(
    { datasetId: ctx.datasetId },
    {
      datasetId: ctx.datasetId,
      userId: ctx.userId,
      retentionType: ctx.dataset.retentionType || 'customer',
      records: formattedRecords,
      distribution: formattedDistribution,
      avgRiskScore: mlData.avgRiskScore || mlData.avg_risk_score || null,
      summary: { totalAnalyzed: formattedRecords.length }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  await Dataset.findByIdAndUpdate(ctx.datasetId, {
    $set: { status: 'scored', 'pipelineStatus.riskScoring': 'completed' }
  });

  // Auto-generate retention recommendations in background so they are ready immediately
  setImmediate(async () => {
    try {
      const retentionCtrl = require('../../controllers/retentionController');
      const fakeReq = {
        params: { datasetId: String(ctx.datasetId) },
        user: { _id: ctx.userId, role: 'user' }
      };
      const fakeRes = {
        status: () => ({ json: () => {} })
      };
      await retentionCtrl.generateRecommendations(fakeReq, fakeRes, () => {});
    } catch (_) {}
  });

  return { riskRecords: formattedRecords.length };
}

// ─── Stage Map ────────────────────────────────────────────────────────────────
const STAGE_FUNCTIONS = {
  ingestion:          stageIngestion,
  schemaMapping:      stageSchemaMapping,
  validation:         stageValidation,
  cleaning:           stageCleaning,
  missingValues:      stageMissingValues,
  duplicates:         stageDuplicates,
  selfHealing:        stageSelfHealing,
  readiness:          stageReadiness,
  statistics:         stageStatistics,
  featureEngineering: stageFeatureEngineering,
  analytics:          stageAnalytics,
  segmentation:       stageSegmentation,
  modelSelection:     stageModelSelection,
  training:           stageTraining,
  prediction:         stagePrediction,
  riskScoring:        stageRiskScoring,
};

// ─── Main Orchestrator ────────────────────────────────────────────────────────
async function runFullPipeline(datasetId, opts = {}) {
  const { jobId, onProgress, userId: optsUserId } = opts;
  const startedAt = new Date();

  // Load dataset
  const dataset = await Dataset.findById(datasetId);
  if (!dataset) throw new Error(`Dataset ${datasetId} not found`);

  const userId = optsUserId || dataset.uploadedBy;

  // Build initial pipeline state
  const stagesInit = {};
  for (const stage of PIPELINE_STAGES) {
    stagesInit[stage.key] = { status: 'pending', startedAt: null, completedAt: null, durationMs: null, error: null };
  }

  await Dataset.findByIdAndUpdate(datasetId, {
    $set: {
      pipeline: {
        overall: 'processing',
        currentStage: 'ingestion',
        progress: 0,
        jobId: jobId || null,
        startedAt,
        stages: stagesInit,
      },
      status: 'processing',
      analysisStatus: 'in_progress',
    }
  });

  console.log(`[Pipeline:${datasetId}] ═══ Starting full pipeline (${dataset.retentionType}) ═══`);

  // Shared context
  const ctx = {
    datasetId,
    dataset,
    userId,
    workingFilePath: dataset.filePath,
    completedStages: [],
    bestModelName: null,
    recommendedModel: null,
  };

  // Critical stages (failure blocks downstream)
  const criticalStages = new Set(['ingestion', 'validation', 'cleaning', 'training', 'prediction', 'riskScoring']);

  let blockedAfter = null;

  for (const stageDef of PIPELINE_STAGES) {
    const { key, label } = stageDef;

    if (blockedAfter) {
      // Skip stages downstream of a critical failure
      await updateStageStatus(datasetId, key, 'skipped', { startedAt: new Date(), completedAt: new Date(), durationMs: 0 });
      console.log(`[Pipeline:${datasetId}] ⊘ ${label} — SKIPPED (blocked by ${blockedAfter} failure)`);
      continue;
    }

    const fn = STAGE_FUNCTIONS[key];
    if (!fn) {
      console.warn(`[Pipeline:${datasetId}] No implementation for stage: ${key}`);
      continue;
    }

    const { success, error } = await runStage(key, label, fn, ctx);

    if (!success && criticalStages.has(key)) {
      blockedAfter = key;
    }

    if (onProgress && typeof onProgress === 'function') {
      try {
        await Promise.resolve(onProgress(computeProgress(ctx.completedStages)));
      } catch (_) {}
    }

    // Reload dataset to get latest file paths after stages that mutate it
    if (['validation', 'cleaning', 'selfHealing', 'featureEngineering'].includes(key)) {
      ctx.dataset = await Dataset.findById(datasetId);
    }
  }

  const completedAt = new Date();
  const finalStatus = blockedAfter ? 'failed' : 'completed';
  const finalDatasetStatus = blockedAfter ? 'error' : 'scored';
  const finalAnalysisStatus = blockedAfter ? 'failed' : 'completed';

  await Dataset.findByIdAndUpdate(datasetId, {
    $set: {
      'pipeline.overall': finalStatus,
      'pipeline.progress': blockedAfter ? computeProgress(ctx.completedStages) : 100,
      'pipeline.completedAt': completedAt,
      status: finalDatasetStatus,
      analysisStatus: finalAnalysisStatus,
      currentPhase: blockedAfter ? ctx.completedStages.slice(-1)[0] || 'upload' : 'complete',
    }
  });

  await logActivity(
    datasetId, userId,
    blockedAfter ? 'pipeline_failed' : 'pipeline_completed',
    blockedAfter
      ? `Pipeline failed at stage: ${blockedAfter}`
      : `Full pipeline completed. Stages: ${ctx.completedStages.join(', ')}`,
    blockedAfter ? 'error' : 'success',
    completedAt - startedAt
  );

  console.log(`[Pipeline:${datasetId}] ═══ Pipeline ${finalStatus.toUpperCase()} in ${completedAt - startedAt}ms ═══`);

  // Phase 5: Automatic Retention Orchestration on Pipeline Completion
  if (!blockedAfter && finalStatus === 'completed') {
    try {
      const { automationEngine } = require('../automation/automationEngine');
      automationEngine.handleTrigger('PIPELINE_COMPLETED', {
        datasetId,
        organizationId: dataset.organizationId || 'default_org',
        retentionType: dataset.retentionType || 'customer',
        triggerData: {
          pipelineCompletedAt: completedAt,
          durationMs: completedAt - startedAt,
          stages: ctx.completedStages
        }
      }).catch(autoErr => {
        console.warn(`[Pipeline:${datasetId}] Automation engine trigger notification warning:`, autoErr.message);
      });
    } catch (importErr) {
      console.warn(`[Pipeline:${datasetId}] Automation engine hook not initialized:`, importErr.message);
    }
  }

  return { status: finalStatus, completedStages: ctx.completedStages, blockedAt: blockedAfter };
}


module.exports = { runFullPipeline, PIPELINE_STAGES, computeProgress };
