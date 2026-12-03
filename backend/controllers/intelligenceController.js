/**
 * RetentionIQ Phase 7 — Intelligence Controller
 * ===============================================
 * Authenticated endpoints for:
 *   - Factual Effectiveness & Strategy Analytics
 *   - Human Review Center & Optimization Suggestions
 *   - Controlled Retention Experiments
 *   - Model Monitoring & Champion vs Candidate Evaluation
 *   - Drift Monitoring & Alerts
 */

const effectivenessService = require('../services/intelligence/effectivenessService');
const strategyAnalysisService = require('../services/intelligence/strategyAnalysisService');
const experimentService = require('../services/intelligence/experimentService');
const modelMonitoringService = require('../services/intelligence/modelMonitoringService');
const driftMonitoringService = require('../services/intelligence/driftMonitoringService');
const optimizationService = require('../services/intelligence/optimizationService');
const { enqueueOptimizationJob } = require('../services/intelligence/optimizationWorker');
const asyncHandler = require('../utils/asyncHandler');

// -------------------------------------------------------------
// 1. Effectiveness & Strategy Endpoints
// -------------------------------------------------------------

exports.getEffectivenessByAction = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const { domain } = req.query;
  const data = await effectivenessService.getEffectivenessByAction(orgId, domain);
  res.status(200).json({ success: true, count: data.length, data });
});

exports.getEffectivenessByRiskBand = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const { domain } = req.query;
  const data = await effectivenessService.getEffectivenessByRiskBand(orgId, domain);
  res.status(200).json({ success: true, count: data.length, data });
});

exports.getEffectivenessBySegment = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const { domain } = req.query;
  const data = await effectivenessService.getEffectivenessBySegment(orgId, domain);
  res.status(200).json({ success: true, count: data.length, data });
});

exports.getStrategyComparison = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const { domain } = req.query;
  const data = await strategyAnalysisService.getStrategyComparison(orgId, domain);
  res.status(200).json({ success: true, count: data.length, data });
});

exports.getStrategyRiskMatrix = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const { domain } = req.query;
  const data = await strategyAnalysisService.getStrategyByRiskMatrix(orgId, domain);
  res.status(200).json({ success: true, count: data.length, data });
});

// -------------------------------------------------------------
// 2. Optimization Suggestions (Human Review Center)
// -------------------------------------------------------------

exports.getSuggestions = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const result = await optimizationService.getSuggestions(orgId, req.query);
  res.status(200).json({
    success: true,
    data: result.suggestions,
    pagination: result.pagination,
    stats: result.stats
  });
});

exports.getSuggestionById = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const suggestion = await optimizationService.getSuggestionById(req.params.id, orgId);
  res.status(200).json({ success: true, data: suggestion });
});

exports.triggerOptimizationScan = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const { domain } = req.body;
  const result = await enqueueOptimizationJob('scan-optimization', { organizationId: orgId, domain });
  res.status(202).json({
    success: true,
    message: 'Optimization scan enqueued for background processing.',
    job: result
  });
});

exports.reviewSuggestion = asyncHandler(async (req, res) => {
  const { status, reviewNotes } = req.body;
  if (!status) {
    return res.status(400).json({ success: false, message: 'Status is required for review.' });
  }
  const updated = await optimizationService.reviewSuggestion(req.params.id, { status, reviewNotes }, req.user);
  res.status(200).json({
    success: true,
    data: updated,
    message: `Suggestion marked as ${status}.`
  });
});

// -------------------------------------------------------------
// 3. Retention Experiments (A/B Framework)
// -------------------------------------------------------------

exports.getExperiments = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const experiments = await experimentService.getExperiments(orgId, req.query);
  res.status(200).json({ success: true, count: experiments.length, data: experiments });
});

exports.getExperimentById = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const experiment = await experimentService.getExperimentById(req.params.id, orgId);
  res.status(200).json({ success: true, data: experiment });
});

exports.createExperiment = asyncHandler(async (req, res) => {
  const experiment = await experimentService.createExperiment(req.body, req.user);
  res.status(201).json({
    success: true,
    data: experiment,
    message: 'Experiment created in DRAFT state.'
  });
});

exports.submitExperimentForApproval = asyncHandler(async (req, res) => {
  const experiment = await experimentService.submitForApproval(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: experiment,
    message: 'Experiment submitted for approval.'
  });
});

exports.approveExperiment = asyncHandler(async (req, res) => {
  const experiment = await experimentService.approveExperiment(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: experiment,
    message: 'Experiment approved.'
  });
});

exports.startExperiment = asyncHandler(async (req, res) => {
  const experiment = await experimentService.startExperiment(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: experiment,
    message: 'Experiment started and currently RUNNING.'
  });
});

exports.pauseExperiment = asyncHandler(async (req, res) => {
  const experiment = await experimentService.pauseExperiment(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: experiment,
    message: 'Experiment PAUSED.'
  });
});

exports.completeExperiment = asyncHandler(async (req, res) => {
  const experiment = await experimentService.completeExperiment(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: experiment,
    message: 'Experiment COMPLETED and final metrics calculated.'
  });
});

exports.cancelExperiment = asyncHandler(async (req, res) => {
  const { reason } = req.body;
  const experiment = await experimentService.cancelExperiment(req.params.id, req.user, reason);
  res.status(200).json({
    success: true,
    data: experiment,
    message: 'Experiment CANCELLED.'
  });
});

exports.assignExperimentEntity = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const { entityId } = req.body;
  if (!entityId) {
    return res.status(400).json({ success: false, message: 'entityId is required for assignment.' });
  }
  const assignment = await experimentService.assignEntity(req.params.id, entityId, orgId);
  res.status(200).json({ success: true, data: assignment });
});

exports.refreshExperimentMetrics = asyncHandler(async (req, res) => {
  const experiment = await experimentService.refreshExperimentMetrics(req.params.id);
  res.status(200).json({
    success: true,
    data: experiment,
    message: 'Experiment metrics recomputed successfully.'
  });
});

// -------------------------------------------------------------
// 4. Model Monitoring & Comparison
// -------------------------------------------------------------

exports.getModelLineage = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const { datasetId } = req.query;
  const lineage = await modelMonitoringService.getModelLineage(orgId, datasetId);
  res.status(200).json({ success: true, count: lineage.length, data: lineage });
});

exports.compareChampionVsCandidate = asyncHandler(async (req, res) => {
  const { datasetId, candidateModelName } = req.query;
  if (!datasetId) {
    return res.status(400).json({ success: false, message: 'datasetId query parameter is required.' });
  }
  const comparison = await modelMonitoringService.compareChampionVsCandidate(datasetId, candidateModelName);
  res.status(200).json({ success: true, data: comparison });
});

exports.getRollbackTargets = asyncHandler(async (req, res) => {
  const { datasetId } = req.query;
  if (!datasetId) {
    return res.status(400).json({ success: false, message: 'datasetId query parameter is required.' });
  }
  const targets = await modelMonitoringService.getRollbackTargets(datasetId);
  res.status(200).json({ success: true, count: targets.length, data: targets });
});

// -------------------------------------------------------------
// 5. Drift Monitoring
// -------------------------------------------------------------

exports.getDriftOverview = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const overview = await driftMonitoringService.getDriftOverview(orgId);
  res.status(200).json({ success: true, count: overview.length, data: overview });
});

exports.getDatasetDriftDetails = asyncHandler(async (req, res) => {
  const { datasetId } = req.params;
  const details = await driftMonitoringService.getDatasetDriftDetails(datasetId);
  res.status(200).json({ success: true, data: details });
});
