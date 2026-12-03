/**
 * RetentionIQ — Customer Outreach Routes
 * ========================================
 * Controlled Agent Outreach:
 * 1. Automatic Preparation: GET /eligible/:datasetId
 * 2. Admin Approval & Execution: POST /approve
 * 3. Automated Agent Reports: GET /reports/:datasetId
 * 4. Agent Follow-up Tasks: GET /tasks/:datasetId
 */

const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  getEligibleCustomers,
  approveAndExecuteOutreach,
  getAgentReports,
  getAgentTasks,
  generateOutreachEmails,
  sendOutreachEmail
} = require('../controllers/outreachController');

// All routes require authentication
router.use(protect);

// GET eligible customers with Agent-prepared outreach messages & policy evaluation
router.get('/eligible/:datasetId', getEligibleCustomers);

// POST Admin Approval & Automatic Execution (single or bulk batch)
router.post('/approve', approveAndExecuteOutreach);

// GET Automated Agent Reports (Risk Summary, Outreach, Intervention, Outcome/ROI)
router.get('/reports/:datasetId', getAgentReports);

// GET Agent Follow-up & Retention Tasks
router.get('/tasks/:datasetId', getAgentTasks);

// Backwards compatibility routes
router.post('/generate', generateOutreachEmails);
router.post('/send', sendOutreachEmail);

module.exports = router;
