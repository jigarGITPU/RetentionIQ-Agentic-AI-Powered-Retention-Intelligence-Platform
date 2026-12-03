const mongoose = require('mongoose');

/**
 * AIExplanation — Cached SHAP/LIME explanations per entity.
 *
 * Cache invalidation: if modelVersion or preprocessorVersion changes, the
 * cached explanation is stale and must be regenerated.
 */
const FeatureImportanceSchema = new mongoose.Schema({
  feature: { type: String },
  label: { type: String },
  shap_value: { type: Number },
  direction: { type: String, enum: ['increases_risk', 'decreases_risk'] },
  raw_value: { type: mongoose.Schema.Types.Mixed },
  actionable: { type: Boolean },
}, { _id: false });

const CounterfactualSchema = new mongoose.Schema({
  feature: { type: String },
  label: { type: String },
  current_value: { type: mongoose.Schema.Types.Mixed },
  shap_contribution: { type: Number },
  intervention: { type: String },
  estimated_probability_reduction: { type: Number, default: null },
  impact_source: { type: String },
}, { _id: false });

const AdditivityCheckSchema = new mongoose.Schema({
  base_value: { type: Number },
  shap_sum: { type: Number },
  reconstructed: { type: Number },
  model_output: { type: Number },
  delta: { type: Number },
  tolerance: { type: Number },
  passes: { type: Boolean },
  note: { type: String },
}, { _id: false });

const AIExplanationSchema = new mongoose.Schema({
  // Identity
  datasetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Dataset', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  rowIndex: { type: Number, required: true, index: true },
  domain: { type: String, enum: ['customer', 'employee'], default: 'customer' },

  // Version keys — used to invalidate stale cache
  modelName: { type: String, required: true },
  modelVersion: { type: Number, required: true },
  preprocessorVersion: { type: String, default: '1.0.0' },

  // SHAP results
  explainerType: { type: String },
  baseValue: { type: Number },
  churnProbability: { type: Number },
  featureImportances: [FeatureImportanceSchema],
  shapValues: { type: mongoose.Schema.Types.Mixed }, // { featureName: shapValue }

  // Interpretability outputs
  businessSummary: { type: String },
  counterfactuals: [CounterfactualSchema],

  // Validation
  additivityCheck: { type: AdditivityCheckSchema },

  // LIME (optional fallback)
  limeExplanation: { type: mongoose.Schema.Types.Mixed, default: null },

  // Artifacts
  modelPath: { type: String },
  preprocessorPath: { type: String },

  // Performance
  elapsedMs: { type: Number },
}, { timestamps: true });

// Compound index for fast lookup + cache key
AIExplanationSchema.index(
  { datasetId: 1, rowIndex: 1, modelName: 1, modelVersion: 1 },
  { name: 'explanation_cache_key' }
);

module.exports = mongoose.model('AIExplanation', AIExplanationSchema);
