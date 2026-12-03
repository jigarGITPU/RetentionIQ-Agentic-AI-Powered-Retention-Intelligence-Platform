const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  generateRecommendations,
  getRecommendations,
  getHighRiskEntities,
  getEntityDetail,
  generateCommunication,
  sendCommunication,
  createAction,
  getActions,
  updateAction,
  createCampaign,
  getCampaigns,
  getCampaignDetail,
  updateCampaign,
  getRetentionDashboard,
  runWhatIf
} = require('../controllers/retentionController');

// All routes require authentication
router.use(protect);

// ── Recommendations ──────────────────────────
router.post('/recommendations/generate/:datasetId', generateRecommendations);
router.get('/recommendations/:datasetId', getRecommendations);

// ── High-risk entity list (Action Center) ────
router.get('/high-risk/:datasetId', getHighRiskEntities);

// ── Entity retention profile ──────────────────
router.get('/entity/:datasetId/:entityId', getEntityDetail);

// ── Communication generation & delivery ─────────
router.post('/communication/generate', generateCommunication);
router.post('/communication/send', sendCommunication);

// ── Actions ───────────────────────────────────
router.post('/actions', createAction);
router.get('/actions/:datasetId', getActions);
router.patch('/actions/:actionId', updateAction);

// ── Campaigns ─────────────────────────────────
router.post('/campaigns', createCampaign);
router.get('/campaigns/:datasetId', getCampaigns);
router.get('/campaigns/detail/:campaignId', getCampaignDetail);
router.patch('/campaigns/:campaignId', updateCampaign);

// ── Retention Dashboard ───────────────────────
router.get('/dashboard/:datasetId', getRetentionDashboard);

// ── What-If Analysis ──────────────────────────
router.post('/what-if', runWhatIf);

module.exports = router;
