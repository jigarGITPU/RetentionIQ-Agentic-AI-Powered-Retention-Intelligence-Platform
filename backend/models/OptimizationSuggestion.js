const mongoose = require('mongoose');

/**
 * OptimizationSuggestion Schema — Phase 7
 * ========================================
 * Stores evidence-based optimization recommendations generated from historical
 * outcome patterns, model monitoring metrics, drift alerts, and segment feedback.
 *
 * Strict Architectural Guardrail:
 *   - Suggestions are advisory and subject to HUMAN REVIEW.
 *   - NEVER automatically modifies production policy thresholds or deploys models.
 */

const OptimizationSuggestionSchema = new mongoose.Schema({
  organizationId: {
    type: String,
    required: true,
    index: true,
    default: 'default_org'
  },
  type: {
    type: String,
    enum: [
      'STRATEGY_REVIEW',
      'THRESHOLD_ADJUSTMENT',
      'DRIFT_INVESTIGATION',
      'CANDIDATE_MODEL_EVALUATION',
      'SAMPLE_SIZE_WARNING',
      'COST_EFFICIENCY'
    ],
    required: true,
    index: true
  },
  domain: {
    type: String,
    enum: ['customer', 'employee', 'all'],
    default: 'customer',
    index: true
  },
  title: {
    type: String,
    required: [true, 'Suggestion title is required'],
    trim: true
  },
  description: {
    type: String,
    required: [true, 'Suggestion description is required']
  },

  // Traceable Evidence
  evidence: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  sampleSize: {
    type: Number,
    default: 0
  },
  isLimitedSample: {
    type: Boolean,
    default: false
  },
  confidence: {
    type: Number,
    min: 0,
    max: 1,
    default: null
  },

  // Scope & Impact
  affectedSegments: [{ type: String }],
  affectedModels: [{ type: String }],
  affectedRules: [{ type: mongoose.Schema.Types.ObjectId, ref: 'AutomationRule' }],

  expectedImpact: {
    description: { type: String, default: '' },
    isEstimated: { type: Boolean, default: true },
    estimatedValue: { type: Number, default: null }
  },
  risk: {
    type: String,
    enum: ['LOW', 'MEDIUM', 'HIGH'],
    default: 'LOW'
  },

  // Human Review Lifecycle
  status: {
    type: String,
    enum: ['NEW', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'IMPLEMENTED', 'EXPIRED'],
    default: 'NEW',
    index: true
  },
  recommendedNextStep: {
    type: String,
    default: ''
  },
  reviewNotes: {
    type: String,
    default: ''
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  reviewedAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: true
});

OptimizationSuggestionSchema.index({ organizationId: 1, status: 1 });
OptimizationSuggestionSchema.index({ organizationId: 1, type: 1 });

module.exports = mongoose.model('OptimizationSuggestion', OptimizationSuggestionSchema);
