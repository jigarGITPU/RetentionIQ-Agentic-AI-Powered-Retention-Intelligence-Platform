const express = require('express');
const router = express.Router();
const {
  getRules,
  createRule,
  getRuleById,
  updateRule,
  deleteRule,
  toggleRule,
  testRule,
  getExecutions,
  getExecutionById,
  triggerManualSweep
} = require('../controllers/automationController');
const { protect } = require('../middleware/auth');

// All automation endpoints require authentication
router.use(protect);

// Rules Endpoints
router.route('/rules')
  .get(getRules)
  .post(createRule);

router.route('/rules/:id')
  .get(getRuleById)
  .put(updateRule)
  .delete(deleteRule);

router.post('/rules/:id/toggle', toggleRule);
router.post('/test-rule/:id', testRule);

// Execution History & Sweep Endpoints
router.get('/executions', getExecutions);
router.get('/executions/:id', getExecutionById);
router.post('/trigger-sweep', triggerManualSweep);

module.exports = router;
