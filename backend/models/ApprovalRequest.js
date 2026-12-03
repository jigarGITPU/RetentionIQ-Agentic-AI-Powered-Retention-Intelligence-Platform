const mongoose = require('mongoose');

/**
 * ApprovalRequest — Human Approval Governance Schema
 * ====================================================
 * Captures all actions requiring human review & authorization
 * under the PolicyDecisionEngine governance framework.
 *
 * Lifecycle State Machine:
 *   pending -> approved -> executed
 *   pending -> rejected
 *   pending -> cancelled
 */
const ApprovalRequestSchema = new mongoose.Schema({
  // Tenant & Context Identifiers
  organizationId: {
    type: String,
    index: true,
    default: 'default_org'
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
  domain: {
    type: String,
    enum: ['customer', 'employee'],
    required: true,
    index: true
  },

  // Users Involved
  requestedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  approver: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },

  // Proposed Action Details
  recommendationTitle: {
    type: String,
    required: true
  },
  proposedAction: {
    type: String,
    required: true
  },
  actionData: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },

  // Risk & XAI Context Snapshot
  riskScore: {
    type: Number,
    min: 0,
    max: 100
  },
  riskTier: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical']
  },
  supportingFactors: [{
    type: String
  }],

  // Impact & Economics (strictly non-fabricated)
  estimatedCost: {
    type: Number,
    default: null
  },
  expectedImpact: {
    type: String,
    default: null
  },
  impactSource: {
    type: String,
    enum: ['model_simulation', 'shap_ranking', 'rule_baseline', 'unavailable'],
    default: 'unavailable'
  },
  isEstimated: {
    type: Boolean,
    default: false
  },

  // Policy Engine Trigger Details
  policyDecision: {
    type: String,
    enum: ['AUTO_EXECUTE', 'AUTO_DRAFT', 'HUMAN_APPROVAL', 'BLOCKED'],
    default: 'HUMAN_APPROVAL'
  },
  policyReason: {
    type: String,
    default: 'Policy threshold triggered review',
    required: true
  },
  policyId: {
    type: String,
    default: 'POLICY_GOVERNANCE_STANDARD',
    required: true
  },
  requiredRole: {
    type: String,
    enum: ['admin', 'manager', 'hr_admin', 'user'],
    default: 'manager'
  },

  // Lifecycle State Machine
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'cancelled', 'executed'],
    default: 'pending',
    index: true
  },
  approvalNotes: {
    type: String,
    default: ''
  },

  // Executed Action Reference
  actionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionAction',
    default: null
  },

  // Timestamps
  requestedAt: {
    type: Date,
    default: Date.now
  },
  decidedAt: {
    type: Date,
    default: null
  },
  executedAt: {
    type: Date,
    default: null
  }
}, { timestamps: true });

// Compound Indexes for fast queries
ApprovalRequestSchema.index({ datasetId: 1, status: 1 });
ApprovalRequestSchema.index({ domain: 1, status: 1 });
ApprovalRequestSchema.index({ organizationId: 1, status: 1 });
ApprovalRequestSchema.index({ entityId: 1, datasetId: 1, status: 1 });

module.exports = mongoose.model('ApprovalRequest', ApprovalRequestSchema);
