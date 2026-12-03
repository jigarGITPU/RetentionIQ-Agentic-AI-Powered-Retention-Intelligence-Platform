/**
 * RetentionIQ Phase 4 — Agent Controller
 * ========================================
 * Authenticated endpoints for triggering controlled Agentic AI investigations
 * and retrieving auditable Evidence & Decision Traces.
 */

const EventEmitter = require('events');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const agentService = require('../services/agent/agentService');
const asyncHandler = require('../utils/asyncHandler');

// POST /api/agent/trigger
exports.triggerAgentRun = asyncHandler(async (req, res) => {
  const { datasetId, entityId, domain, trigger } = req.body;

  if (!datasetId || !entityId) {
    return res.status(400).json({
      success: false,
      message: 'datasetId and entityId are required to trigger an agent investigation.'
    });
  }

  const runResult = await agentService.executeAgentRun(
    { datasetId, entityId, domain, trigger },
    req.user
  );

  res.status(200).json({
    success: true,
    data: runResult,
    message: `Agent investigation completed with status: ${runResult.status}`
  });
});

// GET /api/agent/stream — Server-Sent Events live streaming endpoint
// Auth via ?token=JWT because EventSource cannot set Authorization header
exports.streamAgentRun = async (req, res) => {
  const { datasetId, entityId, trigger = 'MANUAL_ANALYSIS', token } = req.query;

  // --- Auth via query token (required for EventSource) ---
  if (!token) {
    res.writeHead(401, { 'Content-Type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ type: 'error', message: 'No auth token provided' })}\n\n`);
    return res.end();
  }

  let user;
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    user = await User.findById(decoded.id);
    if (!user || !user.isActive) throw new Error('User not found');
  } catch (authErr) {
    res.writeHead(401, { 'Content-Type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ type: 'error', message: 'Invalid token' })}\n\n`);
    return res.end();
  }

  if (!datasetId || !entityId) {
    res.writeHead(400, { 'Content-Type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ type: 'error', message: 'datasetId and entityId are required' })}\n\n`);
    return res.end();
  }

  // --- SSE headers ---
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
    'Access-Control-Allow-Origin': req.headers.origin || '*',
    'Access-Control-Allow-Credentials': 'true'
  });

  const sendEvent = (data) => {
    try {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
      // Force flush for proxies
      if (typeof res.flush === 'function') res.flush();
    } catch (_) { /* client disconnected */ }
  };

  sendEvent({ type: 'connected', message: 'SSE stream opened — agent investigation starting' });

  // EventEmitter bridges agent service events → SSE writes
  const emitter = new EventEmitter();
  emitter.on('agent_event', sendEvent);

  // Clean up if client disconnects early
  req.on('close', () => {
    emitter.removeAllListeners();
  });

  try {
    await agentService.executeAgentRun(
      { datasetId, entityId, trigger },
      user,
      emitter
    );
  } catch (err) {
    sendEvent({ type: 'error', message: err.message });
  } finally {
    emitter.removeAllListeners();
    res.end();
  }
};

// GET /api/agent/runs/:datasetId
exports.getAgentRuns = asyncHandler(async (req, res) => {
  const result = await agentService.getAgentRuns(
    req.params.datasetId,
    req.query,
    req.user
  );

  res.status(200).json({
    success: true,
    data: result.runs,
    pagination: result.pagination
  });
});


// GET /api/agent/runs/detail/:id
exports.getAgentRunDetail = asyncHandler(async (req, res) => {
  const run = await agentService.getAgentRunById(req.params.id, req.user);

  res.status(200).json({
    success: true,
    data: run
  });
});
