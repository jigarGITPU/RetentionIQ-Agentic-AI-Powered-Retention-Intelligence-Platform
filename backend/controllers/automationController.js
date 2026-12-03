const AutomationRule = require('../models/AutomationRule');
const AutomationExecution = require('../models/AutomationExecution');
const Dataset = require('../models/Dataset');
const asyncHandler = require('../utils/asyncHandler');
const ConditionEngine = require('../services/automation/conditionEngine');
const { scheduler } = require('../services/automation/scheduler');
const { automationEngine } = require('../services/automation/automationEngine');
const { evaluatePolicy } = require('../services/policy/policyDecisionEngine');

/**
 * Helper: Resolve Organization ID from user
 */
function getOrgId(req) {
  return req.user?.organizationId || 'default_org';
}

// ─────────────────────────────────────────────
// RULES MANAGEMENT
// ─────────────────────────────────────────────

// @desc    Get all automation rules for user organization
// @route   GET /api/automation/rules
// @access  Private
exports.getRules = asyncHandler(async (req, res) => {
  const orgId = getOrgId(req);
  const { retentionType, triggerType, enabled } = req.query;

  const query = { organizationId: orgId };
  if (retentionType && retentionType !== 'all') {
    query.retentionType = { $in: [retentionType, 'all'] };
  }
  if (triggerType) {
    query.triggerType = triggerType;
  }
  if (enabled !== undefined) {
    query.enabled = enabled === 'true';
  }

  const rules = await AutomationRule.find(query)
    .populate('createdBy', 'name email')
    .sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    count: rules.length,
    data: rules
  });
});

// @desc    Create new automation rule
// @route   POST /api/automation/rules
// @access  Private
exports.createRule = asyncHandler(async (req, res) => {
  const orgId = getOrgId(req);
  const {
    name,
    description,
    retentionType = 'customer',
    triggerType,
    conditions = [],
    actionType = 'RETENTION_WORKFLOW',
    priority = 'medium',
    cooldownDays = 7,
    maxExecutions = null,
    requiresAgent = false,
    requiresXAI = true,
    policyMode = 'STANDARD'
  } = req.body;

  if (!name || !triggerType) {
    return res.status(400).json({ success: false, message: 'Name and triggerType are required.' });
  }

  // Employee retention security check
  if (retentionType === 'employee') {
    const allowedRoles = ['admin', 'hr_admin', 'hr_specialist'];
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Only authorized HR personnel (hr_admin/hr_specialist) can configure employee retention rules.'
      });
    }
  }

  const rule = await AutomationRule.create({
    organizationId: orgId,
    name,
    description,
    retentionType,
    triggerType,
    conditions,
    actionType,
    priority,
    cooldownDays,
    maxExecutions,
    requiresAgent,
    requiresXAI,
    policyMode,
    createdBy: req.user._id,
    enabled: true
  });

  res.status(201).json({
    success: true,
    data: rule
  });
});

// @desc    Get rule by ID
// @route   GET /api/automation/rules/:id
// @access  Private
exports.getRuleById = asyncHandler(async (req, res) => {
  const orgId = getOrgId(req);
  const rule = await AutomationRule.findOne({ _id: req.params.id, organizationId: orgId })
    .populate('createdBy', 'name email');

  if (!rule) {
    return res.status(404).json({ success: false, message: 'Automation rule not found.' });
  }

  res.status(200).json({
    success: true,
    data: rule
  });
});

// @desc    Update automation rule
// @route   PUT /api/automation/rules/:id
// @access  Private
exports.updateRule = asyncHandler(async (req, res) => {
  const orgId = getOrgId(req);
  let rule = await AutomationRule.findOne({ _id: req.params.id, organizationId: orgId });

  if (!rule) {
    return res.status(404).json({ success: false, message: 'Automation rule not found.' });
  }

  // Employee retention authorization check
  if (req.body.retentionType === 'employee' || rule.retentionType === 'employee') {
    const allowedRoles = ['admin', 'hr_admin', 'hr_specialist'];
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Only authorized HR personnel can modify employee retention rules.'
      });
    }
  }

  rule = await AutomationRule.findByIdAndUpdate(
    req.params.id,
    {
      ...req.body,
      updatedBy: req.user._id
    },
    { new: true, runValidators: true }
  );

  res.status(200).json({
    success: true,
    data: rule
  });
});

// @desc    Delete automation rule
// @route   DELETE /api/automation/rules/:id
// @access  Private
exports.deleteRule = asyncHandler(async (req, res) => {
  const orgId = getOrgId(req);
  const rule = await AutomationRule.findOne({ _id: req.params.id, organizationId: orgId });

  if (!rule) {
    return res.status(404).json({ success: false, message: 'Automation rule not found.' });
  }

  await AutomationRule.findByIdAndDelete(req.params.id);

  res.status(200).json({
    success: true,
    message: 'Automation rule deleted successfully.'
  });
});

// @desc    Toggle rule enabled status
// @route   POST /api/automation/rules/:id/toggle
// @access  Private
exports.toggleRule = asyncHandler(async (req, res) => {
  const orgId = getOrgId(req);
  const rule = await AutomationRule.findOne({ _id: req.params.id, organizationId: orgId });

  if (!rule) {
    return res.status(404).json({ success: false, message: 'Automation rule not found.' });
  }

  rule.enabled = !rule.enabled;
  await rule.save();

  res.status(200).json({
    success: true,
    data: {
      id: rule._id,
      enabled: rule.enabled,
      message: `Rule ${rule.enabled ? 'enabled' : 'disabled'} successfully.`
    }
  });
});

// ─────────────────────────────────────────────
// DRY-RUN TESTING
// ─────────────────────────────────────────────

// @desc    Dry-run test a rule against sample/target entity without real execution
// @route   POST /api/automation/test-rule/:id
// @access  Private
exports.testRule = asyncHandler(async (req, res) => {
  const orgId = getOrgId(req);
  const rule = await AutomationRule.findOne({ _id: req.params.id, organizationId: orgId });

  if (!rule) {
    return res.status(404).json({ success: false, message: 'Automation rule not found.' });
  }

  const { datasetId, entityId, sampleEntityData = {} } = req.body;

  let entityContext = { ...sampleEntityData };

  if (datasetId) {
    const dataset = await Dataset.findById(datasetId);
    if (dataset && dataset.metadata?.sampleData) {
      const idx = parseInt(entityId, 10);
      if (!isNaN(idx) && idx > 0 && dataset.metadata.sampleData[idx - 1]) {
        entityContext = { ...dataset.metadata.sampleData[idx - 1], ...entityContext };
      }
    }
  }

  // Evaluate conditions
  const { matched, conditionResults } = ConditionEngine.evaluateConditions(rule.conditions, entityContext);

  // Check hypothetical policy outcome
  const hypotheticalPolicy = evaluatePolicy({
    domain: rule.retentionType === 'all' ? 'customer' : rule.retentionType,
    actionType: rule.actionType,
    riskTier: entityContext.riskScore >= 80 ? 'critical' : 'high',
    userRole: req.user.role,
    isAutomated: true
  });

  res.status(200).json({
    success: true,
    data: {
      ruleId: rule._id,
      ruleName: rule.name,
      testContext: entityContext,
      matched,
      conditionResults,
      hypotheticalOutcome: {
        wouldTrigger: matched,
        policyDecision: hypotheticalPolicy.decision,
        policyReason: hypotheticalPolicy.reason,
        requiresHumanApproval: hypotheticalPolicy.decision === 'HUMAN_APPROVAL',
        requiresAgent: rule.requiresAgent,
        requiresXAI: rule.requiresXAI
      }
    }
  });
});

// ─────────────────────────────────────────────
// EXECUTIONS LEDGER
// ─────────────────────────────────────────────

// @desc    Get automation execution history
// @route   GET /api/automation/executions
// @access  Private
exports.getExecutions = asyncHandler(async (req, res) => {
  const orgId = getOrgId(req);
  const {
    ruleId,
    datasetId,
    entityId,
    status,
    limit = 50,
    page = 1
  } = req.query;

  const query = { organizationId: orgId };
  if (ruleId) query.automationRuleId = ruleId;
  if (datasetId) query.datasetId = datasetId;
  if (entityId) query.entityId = entityId;
  if (status) query.status = status;

  const limitNum = Math.min(parseInt(limit, 10) || 50, 100);
  const skip = ((parseInt(page, 10) || 1) - 1) * limitNum;

  const [executions, total] = await Promise.all([
    AutomationExecution.find(query)
      .populate('automationRuleId', 'name triggerType actionType priority')
      .populate('datasetId', 'name retentionType')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum),
    AutomationExecution.countDocuments(query)
  ]);

  res.status(200).json({
    success: true,
    count: executions.length,
    total,
    page: parseInt(page, 10) || 1,
    pages: Math.ceil(total / limitNum),
    data: executions
  });
});

// @desc    Get execution details by ID
// @route   GET /api/automation/executions/:id
// @access  Private
exports.getExecutionById = asyncHandler(async (req, res) => {
  const orgId = getOrgId(req);
  const execution = await AutomationExecution.findOne({ _id: req.params.id, organizationId: orgId })
    .populate('automationRuleId')
    .populate('datasetId', 'name retentionType metadata')
    .populate('recommendationId')
    .populate('agentRunId')
    .populate('approvalRequestId')
    .populate('actionId');

  if (!execution) {
    return res.status(404).json({ success: false, message: 'Automation execution not found.' });
  }

  res.status(200).json({
    success: true,
    data: execution
  });
});

// @desc    Trigger manual sweep for testing/debugging
// @route   POST /api/automation/trigger-sweep
// @access  Private
exports.triggerManualSweep = asyncHandler(async (req, res) => {
  const { sweepType = 'all', datasetId } = req.body;
  const orgId = getOrgId(req);

  let datasets = [];
  if (datasetId) {
    const ds = await Dataset.findById(datasetId);
    if (ds) datasets.push(ds);
  } else {
    datasets = await Dataset.find({ isActive: true, status: { $in: ['ready', 'analyzed', 'scored'] } });
  }

  let sweepsTriggered = 0;
  for (const ds of datasets) {
    if (sweepType === 'all' || sweepType === 'HIGH_RISK_SWEEP') {
      await scheduler.runHighRiskSweep(ds, orgId);
      sweepsTriggered++;
    }
    if (sweepType === 'all' || sweepType === 'RENEWAL_SWEEP') {
      await scheduler.runRenewalSweep(ds, orgId);
      sweepsTriggered++;
    }
    if (sweepType === 'all' || sweepType === 'DRIFT_SWEEP') {
      await scheduler.runDriftSweep(ds, orgId);
      sweepsTriggered++;
    }
  }

  res.status(200).json({
    success: true,
    message: `Manual sweep triggered successfully (${sweepsTriggered} dataset scans).`
  });
});
