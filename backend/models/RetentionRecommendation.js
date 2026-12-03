const mongoose = require('mongoose');

const RetentionRecommendationSchema = new mongoose.Schema({
  datasetId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Dataset',
    required: true,
    index: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  domain: {
    type: String,
    enum: ['customer', 'employee'],
    required: true
  },
  // Row index in the dataset
  entityId: {
    type: String,
    required: true
  },
  // Raw data fields from dataset row (schema-mapped columns)
  entityData: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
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
  // Prediction probability (0-1)
  churnProbability: {
    type: Number
  },
  // Segment info
  segmentId: {
    type: Number
  },
  segmentLabel: {
    type: String
  },
  // Priority scoring
  priorityScore: {
    type: Number,
    min: 0,
    max: 1
  },
  priorityTier: {
    type: String,
    enum: ['critical', 'high', 'medium', 'low'],
    default: 'medium'
  },
  // Whether customer value was available for priority calc
  valueAvailable: {
    type: Boolean,
    default: false
  },
  customerValue: {
    type: Number
  },
  // Generated recommendations (array - multiple can apply)
  recommendations: [{
    type: {
      type: String,
      enum: [
        'DISCOUNT', 'RENEWAL_OFFER', 'LOYALTY_REWARD', 'VIP_INTERVENTION',
        'SUPPORT_ESCALATION', 'RE_ENGAGEMENT', 'PLAN_ADJUSTMENT',
        'PRODUCT_EDUCATION', 'WIN_BACK', 'WORKLOAD_REVIEW', 'STAY_INTERVIEW',
        'CAREER_DISCUSSION', 'COMPENSATION_REVIEW', 'TRAINING_PLAN',
        'ENGAGEMENT_INTERVENTION', 'GENERAL_RETENTION'
      ]
    },
    title: { type: String },
    reason: { type: String },
    priority: { type: String, enum: ['critical', 'high', 'medium', 'low'] },
    suggestedAction: { type: String },
    expectedOutcome: { type: String }
  }],
  // Primary recommendation (highest priority)
  primaryRecommendation: {
    type: { type: String },
    title: { type: String },
    reason: { type: String },
    priority: { type: String },
    suggestedAction: { type: String }
  },
  // Offer details
  offerType: {
    type: String,
    enum: [
      '10_percent_discount', '15_percent_discount', '20_percent_discount',
      'renewal_discount', 'loyalty_reward', 'premium_upgrade',
      'lower_cost_plan', 'free_addon', 'free_support_period',
      're_engagement_offer', 'stay_interview', 'compensation_review',
      'career_plan', 'training_plan', 'none'
    ],
    default: 'none'
  },
  offerReason: {
    type: String
  },
  // Risk factors identified
  riskFactors: [{
    type: String
  }]
}, { timestamps: true });

// Compound index for fast entity lookup
RetentionRecommendationSchema.index({ datasetId: 1, entityId: 1 }, { unique: true });
RetentionRecommendationSchema.index({ datasetId: 1, riskTier: 1 });
RetentionRecommendationSchema.index({ datasetId: 1, priorityTier: 1 });

module.exports = mongoose.model('RetentionRecommendation', RetentionRecommendationSchema);
