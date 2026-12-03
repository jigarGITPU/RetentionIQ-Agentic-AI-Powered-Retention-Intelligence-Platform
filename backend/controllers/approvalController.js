/**
 * RetentionIQ Phase 3 — Approval Controller
 * ==========================================
 * Authenticated handlers for human approval management.
 */

const approvalService = require('../services/approval/approvalService');
const asyncHandler = require('../utils/asyncHandler');

// GET /api/approvals/pending
exports.getPendingApprovals = asyncHandler(async (req, res) => {
  const result = await approvalService.getPendingApprovals(req.query, req.user);
  res.status(200).json({
    success: true,
    data: result.approvals,
    pagination: result.pagination
  });
});

// GET /api/approvals/:id
exports.getApprovalById = asyncHandler(async (req, res) => {
  const approval = await approvalService.getApprovalById(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: approval
  });
});

// POST /api/approvals/:id/decision
exports.decideApproval = asyncHandler(async (req, res) => {
  const { decision, notes } = req.body;
  if (!decision) {
    return res.status(400).json({ success: false, message: 'Decision is required (approved or rejected).' });
  }

  const updated = await approvalService.decideApproval(req.params.id, decision, notes, req.user);
  res.status(200).json({
    success: true,
    data: updated,
    message: `Approval request marked as ${decision}.`
  });
});

// POST /api/approvals/:id/cancel
exports.cancelApproval = asyncHandler(async (req, res) => {
  const { notes } = req.body;
  const cancelled = await approvalService.cancelApproval(req.params.id, notes, req.user);
  res.status(200).json({
    success: true,
    data: cancelled,
    message: 'Approval request cancelled successfully.'
  });
});

// POST /api/approvals/:id/execute
exports.executeApprovedAction = asyncHandler(async (req, res) => {
  const result = await approvalService.executeApprovedAction(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: result,
    message: 'Action successfully executed following approval.'
  });
});
