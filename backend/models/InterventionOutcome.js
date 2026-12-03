const mongoose = require('mongoose');

/**
 * InterventionOutcome Schema — Phase 6
 * =====================================
 * Tracks the observed outcome, business impact, and economic returns
 * following a retention intervention.
 *
 * Core Principles:
 *   - Clear distinction between RECOMMENDATION, ACTION, OUTCOME, and BUSINESS IMPACT.
 *   - No fabricated metrics: if a value is unknown, store null / UNAVAILABLE.
 *   - Distinguish between ESTIMATED protected value vs REALIZED revenue.
 *   - No causal overclaiming: records factual observed status post-intervention.
 */

const InterventionOutcomeSchema = new mongoose.Schema({
  // Multi-Tenancy
  organizationId: {
    type: String,
    required: true,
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
  retentionType: {
    type: String,
    enum: ['customer', 'employee'],
    required: true,
    index: true
  },

  // Traceability Links (Phase 1–5 Integration)
  retentionActionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionAction',
    required: true,
    unique: true, // 1:1 outcome per action to ensure strict idempotency
    index: true
  },
  automationExecutionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AutomationExecution',
    index: true
  },
  recommendationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionRecommendation',
    index: true
  },
  approvalRequestId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ApprovalRequest',
    index: true
  },
  agentRunId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AgentRun',
    index: true
  },
  riskReportId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RiskReport'
  },

  // Outcome Lifecycle
  status: {
    type: String,
    enum: [
      'PENDING',
      'OBSERVING',
      'SUCCESS',
      'PARTIAL',
      'NO_EFFECT',
      'CHURNED',
      'LEFT',
      'UNKNOWN',
      'CANCELLED'
    ],
    default: 'OBSERVING',
    index: true
  },

  // Domain-Specific Observed State
  // Customer Domain
  outcomeType: {
    type: String,
    enum: ['RENEWAL_COMPLETED', 'RENEWAL_CANCELLED', 'ACTIVE_RETAINED', 'CHURNED', 'NO_CHANGE', 'UNKNOWN'],
    default: 'UNKNOWN'
  },
  retained: {
    type: Boolean,
    default: null
  },
  churned: {
    type: Boolean,
    default: null
  },
  renewalCompleted: {
    type: Boolean,
    default: null
  },
  renewalCancelled: {
    type: Boolean,
    default: null
  },
  retentionObservedAt: {
    type: Date,
    default: null
  },
  churnObservedAt: {
    type: Date,
    default: null
  },
  renewalDate: {
    type: Date,
    default: null
  },

  // Employee Domain
  stayed: {
    type: Boolean,
    default: null
  },
  left: {
    type: Boolean,
    default: null
  },
  attritionObservedAt: {
    type: Date,
    default: null
  },

  // Observation Timing & Window
  actionExecutedAt: {
    type: Date,
    default: Date.now
  },
  observationWindowDays: {
    type: Number,
    default: 30,
    min: 1
  },
  observationStartAt: {
    type: Date,
    default: Date.now
  },
  observationEndAt: {
    type: Date,
    required: true,
    index: true
  },
  outcomeObservedAt: {
    type: Date,
    default: null,
    index: true
  },

  // Economic & Business Values
  interventionCost: {
    type: Number,
    default: null
  },
  costSource: {
    type: String,
    enum: ['ACTUAL', 'USER_PROVIDED', 'SYSTEM_RECORDED', 'MODEL_ESTIMATE', 'UNKNOWN'],
    default: 'UNKNOWN'
  },
  annualValue: {
    type: Number,
    default: null
  },
  customerValue: {
    type: Number,
    default: null
  },
  protectedValueEstimate: {
    type: Number,
    default: null
  },
  realizedRevenue: {
    type: Number,
    default: null
  },
  realizedValue: {
    type: Number,
    default: null
  },
  currency: {
    type: String,
    default: 'USD'
  },

  // ROI Engine Outputs
  roi: {
    type: Number,
    default: null
  },
  roiType: {
    type: String,
    enum: ['ESTIMATED_ROI', 'REALIZED_ROI', 'UNAVAILABLE'],
    default: 'UNAVAILABLE'
  },
  isEstimated: {
    type: Boolean,
    default: true
  },
  valueBasis: {
    type: String,
    default: null
  },
  costBasis: {
    type: String,
    default: null
  },
  calculatedAt: {
    type: Date,
    default: null
  },
  roiUnavailableReason: {
    type: String,
    enum: [
      'INSUFFICIENT_COST_DATA',
      'INSUFFICIENT_VALUE_DATA',
      'INVALID_DENOMINATOR',
      'INSUFFICIENT_OUTCOME_DATA',
      'NONE'
    ],
    default: 'INSUFFICIENT_OUTCOME_DATA'
  },

  // Attribution & Source
  outcomeSource: {
    type: String,
    enum: [
      'MANUAL',
      'DATASET',
      'PIPELINE',
      'EMAIL_EVENT',
      'RENEWAL_EVENT',
      'SYSTEM_EVENT',
      'UNKNOWN'
    ],
    default: 'UNKNOWN'
  },
  sourceReference: {
    type: String,
    default: ''
  },
  notes: {
    type: String,
    maxlength: 2000,
    default: ''
  },
  confidence: {
    type: Number,
    min: 0,
    max: 1,
    default: null
  },

  // User Audit
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

// Compound Indexes for fast queries
InterventionOutcomeSchema.index({ organizationId: 1, status: 1 });
InterventionOutcomeSchema.index({ organizationId: 1, retentionType: 1 });
InterventionOutcomeSchema.index({ datasetId: 1, entityId: 1 });
InterventionOutcomeSchema.index({ observationEndAt: 1, status: 1 });

module.exports = mongoose.model('InterventionOutcome', InterventionOutcomeSchema);
