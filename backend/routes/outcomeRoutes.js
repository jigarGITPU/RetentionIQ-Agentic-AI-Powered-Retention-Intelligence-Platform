const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  getOutcomes,
  getOutcomeById,
  getOutcomesByEntity,
  getOutcomeByAction,
  recordObservation,
  calculateROI,
  getAnalytics,
  getCustomerAnalytics,
  getEmployeeAnalytics,
  getActionEffectiveness,
  getRecommendationEffectiveness,
  getFeedback
} = require('../controllers/outcomeController');

// All routes require authentication
router.use(protect);

// ── Analytics (Mounted before parameterized :id) ──────
router.get('/analytics', getAnalytics);
router.get('/analytics/customer', getCustomerAnalytics);
router.get('/analytics/employee', getEmployeeAnalytics);
router.get('/analytics/actions', getActionEffectiveness);
router.get('/analytics/recommendations', getRecommendationEffectiveness);
router.get('/feedback', getFeedback);

// ── By Link Identifiers ──────────────────────────────
router.get('/entity/:entityId', getOutcomesByEntity);
router.get('/action/:actionId', getOutcomeByAction);

// ── Primary Outcome CRUD & Actions ───────────────────
router.get('/', getOutcomes);
router.get('/:id', getOutcomeById);
router.post('/:id/observe', recordObservation);
router.post('/:id/calculate-roi', calculateROI);

module.exports = router;
