/**
 * RetentionIQ Phase 4 — Agent Routes
 * ====================================
 * Authenticated endpoints for Controlled Agentic AI execution.
 */

const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  triggerAgentRun,
  streamAgentRun,
  getAgentRuns,
  getAgentRunDetail
} = require('../controllers/agentController');

// All standard agent endpoints require authentication
router.use(protect);

// POST /api/agent/trigger
router.post('/trigger', triggerAgentRun);

// GET /api/agent/runs/:datasetId
router.get('/runs/:datasetId', getAgentRuns);

// GET /api/agent/runs/detail/:id
router.get('/runs/detail/:id', getAgentRunDetail);

// GET /api/agent/stream — SSE live streaming (auth via ?token= query param, bypasses protect middleware)
// EventSource API cannot set custom headers, so JWT is passed as query param
router.get('/stream', streamAgentRun);

module.exports = router;
