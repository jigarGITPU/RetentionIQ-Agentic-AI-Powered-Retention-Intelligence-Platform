/**
 * RetentionIQ Phase 6 — Outcome Controller
 * =========================================
 * REST endpoints for intervention outcomes, economic ROI, and feedback analytics.
 */

const asyncHandler = require('../utils/asyncHandler');
const InterventionOutcome = require('../models/InterventionOutcome');
const RetentionFeedback = require('../models/RetentionFeedback');
const RetentionAction = require('../models/RetentionAction');
const outcomeService = require('../services/outcome/outcomeService');
const roiService = require('../services/outcome/roiService');

// ─────────────────────────────────────────────
// LIST OUTCOMES
// GET /api/outcomes
// ─────────────────────────────────────────────
exports.getOutcomes = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const {
    status,
    retentionType,
    datasetId,
    entityId,
    page = 1,
    limit = 20
  } = req.query;

  // Filter
  const filter = { organizationId: orgId };
  if (status) filter.status = status;
  if (retentionType) filter.retentionType = retentionType;
  if (datasetId) filter.datasetId = datasetId;
  if (entityId) filter.entityId = entityId;

  // Privacy: restrict employee records for non-HR
  if (retentionType === 'employee' || !retentionType) {
    const isHrAuthorized = ['admin', 'hr_admin', 'hr_specialist'].includes(req.user.role);
    if (!isHrAuthorized) {
      if (retentionType === 'employee') {
        return res.status(403).json({ success: false, message: 'Unauthorized: Employee outcomes require HR role.' });
      }
      filter.retentionType = 'customer'; // Default to customer if not authorized for employee
    }
  }

  const total = await InterventionOutcome.countDocuments(filter);
  const outcomes = await InterventionOutcome.find(filter)
    .sort({ createdAt: -1 })
    .skip((parseInt(page) - 1) * parseInt(limit))
    .limit(parseInt(limit))
    .populate('retentionActionId', 'actionType status recommendation executedAt')
    .populate('recommendationId', 'riskScore riskTier primaryRecommendation')
    .populate('automationExecutionId', 'triggerType policyDecision');

  res.status(200).json({
    success: true,
    data: {
      outcomes,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(total / parseInt(limit))
      }
    }
  });
});

// ─────────────────────────────────────────────
// GET OUTCOME BY ID
// GET /api/outcomes/:id
// ─────────────────────────────────────────────
exports.getOutcomeById = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const outcome = await InterventionOutcome.findOne({
    _id: req.params.id,
    organizationId: orgId
  })
    .populate('retentionActionId')
    .populate('recommendationId')
    .populate('approvalRequestId')
    .populate('automationExecutionId')
    .populate('agentRunId');

  if (!outcome) {
    return res.status(404).json({ success: false, message: 'Intervention outcome not found.' });
  }

  outcomeService.verifyEmployeeAccess(outcome.retentionType, req.user);

  res.status(200).json({
    success: true,
    data: outcome
  });
});

// ─────────────────────────────────────────────
// GET OUTCOMES BY ENTITY
// GET /api/outcomes/entity/:entityId
// ─────────────────────────────────────────────
exports.getOutcomesByEntity = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const outcomes = await InterventionOutcome.find({
    organizationId: orgId,
    entityId: req.params.entityId
  })
    .sort({ createdAt: -1 })
    .populate('retentionActionId', 'actionType status executedAt')
    .populate('recommendationId', 'riskScore primaryRecommendation');

  res.status(200).json({
    success: true,
    data: outcomes
  });
});

// ─────────────────────────────────────────────
// GET OUTCOME BY ACTION ID
// GET /api/outcomes/action/:actionId
// ─────────────────────────────────────────────
exports.getOutcomeByAction = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const outcome = await InterventionOutcome.findOne({
    retentionActionId: req.params.actionId,
    organizationId: orgId
  }).populate('retentionActionId');

  if (!outcome) {
    return res.status(404).json({ success: false, message: 'No outcome recorded for this action.' });
  }

  res.status(200).json({
    success: true,
    data: outcome
  });
});

// ─────────────────────────────────────────────
// RECORD OUTCOME OBSERVATION
// POST /api/outcomes/:id/observe
// ─────────────────────────────────────────────
exports.recordObservation = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const outcome = await InterventionOutcome.findOne({ _id: req.params.id, organizationId: orgId });
  if (!outcome) {
    return res.status(404).json({ success: false, message: 'Intervention outcome not found.' });
  }

  const updatedOutcome = await outcomeService.recordOutcomeObservation(
    outcome._id,
    req.body,
    req.user
  );

  res.status(200).json({
    success: true,
    message: 'Intervention outcome recorded successfully.',
    data: updatedOutcome
  });
});

// ─────────────────────────────────────────────
// CALCULATE ROI
// POST /api/outcomes/:id/calculate-roi
// ─────────────────────────────────────────────
exports.calculateROI = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const outcome = await InterventionOutcome.findOne({ _id: req.params.id, organizationId: orgId });
  if (!outcome) {
    return res.status(404).json({ success: false, message: 'Intervention outcome not found.' });
  }

  const { cost, realizedValue, annualValue } = req.body;
  if (cost !== undefined) outcome.interventionCost = Number(cost);
  if (realizedValue !== undefined) outcome.realizedValue = Number(realizedValue);
  if (annualValue !== undefined) outcome.annualValue = Number(annualValue);

  // Recalculate
  const costBasis = outcome.interventionCost;
  const valueBasis = outcome.realizedValue !== null ? outcome.realizedValue : outcome.protectedValueEstimate;
  const isRealized = outcome.realizedValue !== null;

  const result = roiService.calculateROI({
    value: valueBasis,
    cost: costBasis,
    isRealized
  });

  outcome.roi = result.roi;
  outcome.roiType = result.roiType;
  outcome.isEstimated = result.isEstimated;
  outcome.valueBasis = result.valueBasis;
  outcome.costBasis = result.costBasis;
  outcome.calculatedAt = result.calculatedAt;
  outcome.roiUnavailableReason = result.unavailableReason;
  await outcome.save();

  res.status(200).json({
    success: true,
    data: outcome
  });
});

// ─────────────────────────────────────────────
// GET OUTCOME ANALYTICS (HIGH-LEVEL)
// GET /api/outcomes/analytics
// ─────────────────────────────────────────────
exports.getAnalytics = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const domain = req.query.domain || null;

  if (domain === 'employee') {
    outcomeService.verifyEmployeeAccess(domain, req.user);
  }

  const analytics = await outcomeService.getOutcomeAnalytics(orgId, domain);
  res.status(200).json({
    success: true,
    data: analytics
  });
});

// ─────────────────────────────────────────────
// GET CUSTOMER OUTCOME ANALYTICS
// GET /api/outcomes/analytics/customer
// ─────────────────────────────────────────────
exports.getCustomerAnalytics = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const analytics = await outcomeService.getOutcomeAnalytics(orgId, 'customer');
  res.status(200).json({
    success: true,
    data: analytics
  });
});

// ─────────────────────────────────────────────
// GET EMPLOYEE OUTCOME ANALYTICS
// GET /api/outcomes/analytics/employee
// ─────────────────────────────────────────────
exports.getEmployeeAnalytics = asyncHandler(async (req, res) => {
  outcomeService.verifyEmployeeAccess('employee', req.user);
  const orgId = req.user.organizationId || 'default_org';
  const analytics = await outcomeService.getOutcomeAnalytics(orgId, 'employee');
  res.status(200).json({
    success: true,
    data: analytics
  });
});

// ─────────────────────────────────────────────
// GET ACTION EFFECTIVENESS ANALYTICS
// GET /api/outcomes/analytics/actions
// ─────────────────────────────────────────────
exports.getActionEffectiveness = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const domain = req.query.domain || null;
  if (domain === 'employee') {
    outcomeService.verifyEmployeeAccess(domain, req.user);
  }

  const stats = await outcomeService.getActionEffectiveness(orgId, domain);
  res.status(200).json({
    success: true,
    data: stats
  });
});

// ─────────────────────────────────────────────
// GET RECOMMENDATION EFFECTIVENESS ANALYTICS
// GET /api/outcomes/analytics/recommendations
// ─────────────────────────────────────────────
exports.getRecommendationEffectiveness = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const domain = req.query.domain || null;
  if (domain === 'employee') {
    outcomeService.verifyEmployeeAccess(domain, req.user);
  }

  const stats = await outcomeService.getRecommendationEffectiveness(orgId, domain);
  res.status(200).json({
    success: true,
    data: stats
  });
});

// ─────────────────────────────────────────────
// GET FEEDBACK LIST
// GET /api/outcomes/feedback
// ─────────────────────────────────────────────
exports.getFeedback = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId || 'default_org';
  const { page = 1, limit = 20 } = req.query;

  const total = await RetentionFeedback.countDocuments({ organizationId: orgId });
  const feedback = await RetentionFeedback.find({ organizationId: orgId })
    .sort({ createdAt: -1 })
    .skip((parseInt(page) - 1) * parseInt(limit))
    .limit(parseInt(limit))
    .populate('retentionActionId', 'actionType status')
    .populate('recommendationId', 'riskScore primaryRecommendation');

  res.status(200).json({
    success: true,
    data: {
      feedback,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(total / parseInt(limit))
      }
    }
  });
});
