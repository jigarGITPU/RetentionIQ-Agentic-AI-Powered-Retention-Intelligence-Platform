const mongoose = require('mongoose');

/**
 * RetentionFeedback Schema — Phase 6
 * ==================================
 * Captures outcome signals and supervisor feedback to establish
 * an audit-ready feedback loop into recommendation intelligence.
 *
 * Strict Architectural Guardrail:
 *   - Feedback is stored as evidence for intelligence context.
 *   - NEVER triggers autonomous production model retraining.
 *   - NEVER changes PolicyDecisionEngine thresholds automatically.
 */

const RetentionFeedbackSchema = new mongoose.Schema({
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

  // Traceability Links
  recommendationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionRecommendation',
    index: true
  },
  retentionActionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionAction',
    index: true
  },
  interventionOutcomeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'InterventionOutcome',
    index: true
  },
  automationExecutionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AutomationExecution',
    index: true
  },

  // Feedback Details
  feedbackType: {
    type: String,
    enum: [
      'POSITIVE_OUTCOME',
      'NEGATIVE_OUTCOME',
      'NO_EFFECT',
      'COST_TOO_HIGH',
      'RETAINED',
      'CHURNED',
      'STAYED',
      'LEFT',
      'UNSPECIFIED'
    ],
    required: true,
    index: true
  },
  feedbackValue: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  feedbackSource: {
    type: String,
    enum: ['OUTCOME_OBSERVATION', 'USER_FEEDBACK', 'SUPERVISOR_REVIEW', 'SYSTEM'],
    default: 'OUTCOME_OBSERVATION'
  },
  effectivenessSignal: {
    type: String,
    enum: ['EFFECTIVE', 'INEFFECTIVE', 'INCONCLUSIVE'],
    default: 'INCONCLUSIVE',
    index: true
  },
  notes: {
    type: String,
    maxlength: 1000,
    default: ''
  },

  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

RetentionFeedbackSchema.index({ organizationId: 1, retentionType: 1 });
RetentionFeedbackSchema.index({ datasetId: 1, entityId: 1 });

module.exports = mongoose.model('RetentionFeedback', RetentionFeedbackSchema);
