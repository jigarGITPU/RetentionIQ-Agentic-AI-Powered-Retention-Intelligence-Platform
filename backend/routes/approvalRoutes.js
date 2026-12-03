/**
 * RetentionIQ Phase 3 — Approval Routes
 * =======================================
 * Authenticated endpoints for Human Approval Governance.
 */

const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  getPendingApprovals,
  getApprovalById,
  decideApproval,
  cancelApproval,
  executeApprovedAction
} = require('../controllers/approvalController');

// All approval routes require JWT authentication
router.use(protect);

// GET /api/approvals/pending
router.get('/pending', getPendingApprovals);

// GET /api/approvals/:id
router.get('/:id', getApprovalById);

// POST /api/approvals/:id/decision
router.post('/:id/decision', decideApproval);

// POST /api/approvals/:id/cancel
router.post('/:id/cancel', cancelApproval);

// POST /api/approvals/:id/execute
router.post('/:id/execute', executeApprovedAction);

module.exports = router;
