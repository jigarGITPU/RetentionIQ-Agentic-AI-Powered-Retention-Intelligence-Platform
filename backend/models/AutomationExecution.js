const mongoose = require('mongoose');

/**
 * AutomationExecution Schema
 * ==========================
 * Auditable execution ledger capturing trigger context, matched conditions,
 * risk scores, synthesized recommendations, policy checks, agent runs,
 * approval requests, and final action state.
 */
const AutomationExecutionSchema = new mongoose.Schema({
  organizationId: {
    type: String,
    required: true,
    index: true,
    default: 'default_org'
  },
  automationRuleId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AutomationRule',
    required: true,
    index: true
  },
  datasetId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Dataset',
    required: true,
    index: true
  },
  entityId: {
    type: String,
    required: true,
    index: true
  },
  retentionType: {
    type: String,
    enum: ['customer', 'employee'],
    required: true
  },
  triggerType: {
    type: String,
    required: true
  },
  triggerData: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  matchedConditions: [{
    field: String,
    operator: String,
    expectedValue: mongoose.Schema.Types.Mixed,
    actualValue: mongoose.Schema.Types.Mixed,
    passed: Boolean
  }],
  status: {
    type: String,
    enum: [
      'QUEUED',
      'EVALUATING',
      'MATCHED',
      'NO_MATCH',
      'RUNNING_WORKFLOW',
      'RECOMMENDATION_GENERATED',
      'POLICY_CHECKED',
      'AWAITING_APPROVAL',
      'EXECUTING',
      'EXECUTED',
      'DRAFTED',
      'BLOCKED',
      'FAILED',
      'COOLDOWN',
      'SKIPPED'
    ],
    default: 'QUEUED',
    index: true
  },
  riskScore: {
    type: Number,
    min: 0,
    max: 100
  },
  riskTier: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical']
  },
  recommendationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionRecommendation'
  },
  agentRunId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AgentRun'
  },
  policyDecision: {
    type: String,
    enum: ['AUTO_EXECUTE', 'AUTO_DRAFT', 'HUMAN_APPROVAL', 'BLOCKED']
  },
  policyReason: {
    type: String
  },
  approvalRequestId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ApprovalRequest'
  },
  actionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionAction'
  },
  actionState: {
    type: String
  },
  interventionOutcomeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'InterventionOutcome'
  },
  idempotencyKey: {
    type: String,
    unique: true,
    sparse: true,
    index: true
  },
  startedAt: {
    type: Date,
    default: Date.now
  },
  completedAt: {
    type: Date
  },
  durationMs: {
    type: Number
  },
  error: {
    type: String
  },
  skipReason: {
    type: String
  }
}, {
  timestamps: true
});

AutomationExecutionSchema.index({ organizationId: 1, automationRuleId: 1, createdAt: -1 });
AutomationExecutionSchema.index({ organizationId: 1, entityId: 1, createdAt: -1 });
AutomationExecutionSchema.index({ organizationId: 1, status: 1 });

module.exports = mongoose.model('AutomationExecution', AutomationExecutionSchema);
