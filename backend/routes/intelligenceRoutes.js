/**
 * RetentionIQ Phase 7 — Intelligence Routes
 * ===========================================
 * API routes mounted at /api/intelligence.
 */

const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const intelligenceController = require('../controllers/intelligenceController');

// All intelligence endpoints require authentication
router.use(protect);

// 1. Effectiveness & Strategy
router.get('/effectiveness/actions', intelligenceController.getEffectivenessByAction);
router.get('/effectiveness/risk-bands', intelligenceController.getEffectivenessByRiskBand);
router.get('/effectiveness/segments', intelligenceController.getEffectivenessBySegment);
router.get('/strategies/comparison', intelligenceController.getStrategyComparison);
router.get('/strategies/risk-matrix', intelligenceController.getStrategyRiskMatrix);

// 2. Optimization Suggestions (Human Review Center)
router.get('/suggestions', intelligenceController.getSuggestions);
router.get('/suggestions/:id', intelligenceController.getSuggestionById);
router.post('/suggestions/scan', intelligenceController.triggerOptimizationScan);
router.patch('/suggestions/:id/review', intelligenceController.reviewSuggestion);

// 3. Retention Experiments (A/B Framework)
router.get('/experiments', intelligenceController.getExperiments);
router.get('/experiments/:id', intelligenceController.getExperimentById);
router.post('/experiments', intelligenceController.createExperiment);
router.post('/experiments/:id/submit', intelligenceController.submitExperimentForApproval);
router.post('/experiments/:id/approve', intelligenceController.approveExperiment);
router.post('/experiments/:id/start', intelligenceController.startExperiment);
router.post('/experiments/:id/pause', intelligenceController.pauseExperiment);
router.post('/experiments/:id/complete', intelligenceController.completeExperiment);
router.post('/experiments/:id/cancel', intelligenceController.cancelExperiment);
router.post('/experiments/:id/assign', intelligenceController.assignExperimentEntity);
router.post('/experiments/:id/refresh', intelligenceController.refreshExperimentMetrics);

// 4. Model Monitoring & Comparison
router.get('/models/lineage', intelligenceController.getModelLineage);
router.get('/models/compare', intelligenceController.compareChampionVsCandidate);
router.get('/models/rollback-targets', intelligenceController.getRollbackTargets);

// 5. Drift Monitoring
router.get('/drift/overview', intelligenceController.getDriftOverview);
router.get('/drift/dataset/:datasetId', intelligenceController.getDatasetDriftDetails);

module.exports = router;
