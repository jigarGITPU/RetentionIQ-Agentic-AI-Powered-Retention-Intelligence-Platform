const mongoose = require('mongoose');

/**
 * RetentionExperiment Schema — Phase 7
 * =====================================
 * Controlled A/B experimentation framework for retention interventions.
 *
 * Core Governance:
 *   - Strictly separates EXPERIMENTATION from PRODUCTION CHANGE.
 *   - Controlled lifecycle: DRAFT -> PENDING_APPROVAL -> APPROVED -> RUNNING -> COMPLETED.
 *   - Deterministic entity assignment via stable hashing.
 *   - Non-causal observed difference reporting: zero fabricated statistical certainty.
 *   - Mandatory HR approval for employee retention experiments.
 */

const RetentionExperimentSchema = new mongoose.Schema({
  organizationId: {
    type: String,
    required: true,
    index: true,
    default: 'default_org'
  },
  name: {
    type: String,
    required: [true, 'Experiment name is required'],
    trim: true
  },
  description: {
    type: String,
    default: ''
  },
  retentionType: {
    type: String,
    enum: ['customer', 'employee'],
    required: true,
    index: true
  },
  objective: {
    type: String,
    required: true
  },
  hypothesis: {
    type: String,
    default: ''
  },

  // Population & Targeting Constraints
  populationDefinition: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  datasetId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Dataset'
  },

  // Strategies
  controlStrategy: {
    type: { type: String, required: true },
    title: { type: String, required: true },
    parameters: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  candidateStrategy: {
    type: { type: String, required: true },
    title: { type: String, required: true },
    parameters: { type: mongoose.Schema.Types.Mixed, default: {} }
  },

  // Allocation & Sample Size Controls
  allocationPercentage: {
    type: Number,
    min: 1,
    max: 99,
    default: 50
  },
  minimumSampleSize: {
    type: Number,
    default: 30,
    min: 5
  },

  // Timeline & State Machine
  startDate: {
    type: Date,
    default: null
  },
  endDate: {
    type: Date,
    default: null
  },
  status: {
    type: String,
    enum: [
      'DRAFT',
      'PENDING_APPROVAL',
      'APPROVED',
      'RUNNING',
      'PAUSED',
      'COMPLETED',
      'CANCELLED',
      'ANALYZING'
    ],
    default: 'DRAFT',
    index: true
  },

  // Factual Aggregated Metrics (No Mock Data)
  metrics: {
    populationSize: { type: Number, default: 0 },
    assignedControl: { type: Number, default: 0 },
    assignedTreatment: { type: Number, default: 0 },
    controlActionsExecuted: { type: Number, default: 0 },
    treatmentActionsExecuted: { type: Number, default: 0 },
    controlOutcomesObserved: { type: Number, default: 0 },
    treatmentOutcomesObserved: { type: Number, default: 0 },
    controlRetained: { type: Number, default: 0 },
    treatmentRetained: { type: Number, default: 0 },
    controlCost: { type: Number, default: 0 },
    treatmentCost: { type: Number, default: 0 },
    controlRealizedValue: { type: Number, default: 0 },
    treatmentRealizedValue: { type: Number, default: 0 },
    observedDifference: { type: Number, default: null }, // Treatment retention% - Control retention%
    isStatisticallySignificant: { type: Boolean, default: false },
    sampleSizeMet: { type: Boolean, default: false }
  },

  // Governance & Review Audit
  approvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  approvedAt: {
    type: Date,
    default: null
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

RetentionExperimentSchema.index({ organizationId: 1, status: 1 });
RetentionExperimentSchema.index({ organizationId: 1, retentionType: 1 });

module.exports = mongoose.model('RetentionExperiment', RetentionExperimentSchema);
