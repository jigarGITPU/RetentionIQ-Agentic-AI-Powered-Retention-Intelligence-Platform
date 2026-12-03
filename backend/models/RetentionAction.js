const mongoose = require('mongoose');

const RetentionActionSchema = new mongoose.Schema({
  datasetId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Dataset',
    required: false,
    index: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  // customer or employee
  domain: {
    type: String,
    enum: ['customer', 'employee'],
    default: 'customer',
    required: true
  },
  // Row index / entity identifier from dataset
  entityId: {
    type: String,
    required: true
  },
  // Snapshot of risk at time of action
  riskScore: {
    type: Number
  },
  riskTier: {
    type: String,
    default: 'medium'
  },
  // What was recommended
  recommendation: {
    type: String
  },
  // What was actually done
  actionType: {
    type: String,
    default: 'other',
    required: true
  },
  // Linked campaign (optional)
  campaignId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionCampaign'
  },
  // Current status
  status: {
    type: String,
    enum: [
      'pending', 'drafted', 'executing', 'executed', 'contacted', 'offer_sent',
      'follow_up_required', 'successful', 'failed', 'retained', 'churned'
    ],
    default: 'pending'
  },
  // Execution metadata
  executedAt: {
    type: Date
  },
  executedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  organizationId: {
    type: String,
    index: true,
    default: 'default_org'
  },
  // Cost & Value basis
  cost: {
    type: Number,
    default: null
  },
  costSource: {
    type: String,
    enum: ['ACTUAL', 'USER_PROVIDED', 'SYSTEM_RECORDED', 'MODEL_ESTIMATE', 'UNKNOWN'],
    default: 'UNKNOWN'
  },
  value: {
    type: Number,
    default: null
  },
  // Phase 1-6 Traceability Links
  recommendationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionRecommendation'
  },
  automationExecutionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AutomationExecution'
  },
  approvalRequestId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ApprovalRequest'
  },
  interventionOutcomeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'InterventionOutcome'
  },
  details: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  notes: {
    type: String,
    maxlength: 1000
  },
  followUpDate: {
    type: Date
  },
  // Outcome recording
  outcome: {
    type: String,
    enum: ['retained', 'churned', 'pending', 'no_response', 'unknown'],
    default: 'pending'
  },
  outcomeDate: {
    type: Date
  },
  outcomeNotes: {
    type: String,
    maxlength: 500
  }
}, { timestamps: true });

RetentionActionSchema.index({ datasetId: 1, entityId: 1 });
RetentionActionSchema.index({ datasetId: 1, status: 1 });
RetentionActionSchema.index({ organizationId: 1, status: 1 });
RetentionActionSchema.index({ campaignId: 1 });
RetentionActionSchema.index({ interventionOutcomeId: 1 });

module.exports = mongoose.model('RetentionAction', RetentionActionSchema);
