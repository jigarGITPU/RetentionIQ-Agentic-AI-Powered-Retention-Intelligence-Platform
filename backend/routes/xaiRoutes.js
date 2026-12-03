/**
 * RetentionIQ Phase 2 — XAI Routes
 * ===================================
 * Exposes authenticated XAI (Explainable AI) endpoints.
 *
 * All routes require JWT authentication via `protect` middleware.
 */

const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const xaiController = require('../controllers/xaiController');

// POST /api/xai/explain/:datasetId/:rowIndex
// Generate SHAP explanation for a single entity
router.post('/explain/:datasetId/:rowIndex', protect, xaiController.explainEntity);

// POST /api/xai/batch/:datasetId
// Compute global SHAP feature importance across a batch of entities
router.post('/batch/:datasetId', protect, xaiController.explainBatch);

// POST /api/xai/counterfactual/:datasetId/:rowIndex
// Generate actionable counterfactual recommendations
router.post('/counterfactual/:datasetId/:rowIndex', protect, xaiController.explainCounterfactual);

// GET /api/xai/cached/:datasetId/:rowIndex
// Retrieve a previously cached explanation (no recompute)
router.get('/cached/:datasetId/:rowIndex', protect, xaiController.getCachedExplanation);

// DELETE /api/xai/cache/:datasetId
// Invalidate all cached explanations for a dataset (after retraining)
router.delete('/cache/:datasetId', protect, xaiController.invalidateCache);

module.exports = router;
