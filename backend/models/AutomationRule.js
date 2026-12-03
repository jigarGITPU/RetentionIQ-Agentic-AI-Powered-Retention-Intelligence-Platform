const mongoose = require('mongoose');

/**
 * AutomationRule Schema
 * =====================
 * Defines declarative conditions, triggers, actions, and governance
 * policies for automatic retention orchestration.
 */
const ConditionItemSchema = new mongoose.Schema({
  field: {
    type: String,
    required: true,
    trim: true
  },
  operator: {
    type: String,
    enum: [
      'equals',
      'notEquals',
      'greaterThan',
      'greaterThanOrEqual',
      'lessThan',
      'lessThanOrEqual',
      'contains',
      'in',
      'notIn',
      'exists'
    ],
    required: true
  },
  value: {
    type: mongoose.Schema.Types.Mixed,
    required: false
  },
  logicalOperator: {
    type: String,
    enum: ['AND', 'OR'],
    default: 'AND'
  }
}, { _id: false });

const AutomationRuleSchema = new mongoose.Schema({
  // Multi-Tenancy
  organizationId: {
    type: String,
    required: true,
    index: true,
    default: 'default_org'
  },
  name: {
    type: String,
    required: [true, 'Rule name is required'],
    trim: true
  },
  description: {
    type: String,
    trim: true,
    default: ''
  },
  enabled: {
    type: Boolean,
    default: true,
    index: true
  },
  retentionType: {
    type: String,
    enum: ['customer', 'employee', 'all'],
    default: 'customer',
    index: true
  },
  triggerType: {
    type: String,
    enum: [
      'HIGH_RISK',
      'RISK_THRESHOLD_CROSSED',
      'RENEWAL_APPROACHING',
      'STALE_RISK',
      'DRIFT_DETECTED',
      'PIPELINE_COMPLETED',
      'SCHEDULED_SWEEP'
    ],
    required: true,
    index: true
  },
  conditions: [ConditionItemSchema],
  actionType: {
    type: String,
    enum: [
      'RETENTION_WORKFLOW',
      'SEND_COMMUNICATION',
      'SCHEDULE_CHECKIN',
      'WORKLOAD_REVIEW',
      'STAY_INTERVIEW',
      'DISCOUNT_OFFER',
      'PRIORITY_ESCALATION'
    ],
    default: 'RETENTION_WORKFLOW'
  },
  priority: {
    type: String,
    enum: ['critical', 'high', 'medium', 'low'],
    default: 'medium'
  },
  cooldownDays: {
    type: Number,
    default: 7,
    min: 0
  },
  maxExecutions: {
    type: Number,
    default: null
  },
  requiresAgent: {
    type: Boolean,
    default: false
  },
  requiresXAI: {
    type: Boolean,
    default: true
  },
  policyMode: {
    type: String,
    enum: ['STRICT', 'STANDARD', 'AUTONOMOUS'],
    default: 'STANDARD'
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  lastTriggeredAt: {
    type: Date,
    default: null
  },
  lastExecutedAt: {
    type: Date,
    default: null
  },
  nextEvaluationAt: {
    type: Date,
    default: null
  },
  executionCount: {
    type: Number,
    default: 0
  },
  failureCount: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true
});

AutomationRuleSchema.index({ organizationId: 1, enabled: 1, triggerType: 1 });
AutomationRuleSchema.index({ organizationId: 1, retentionType: 1 });

module.exports = mongoose.model('AutomationRule', AutomationRuleSchema);
