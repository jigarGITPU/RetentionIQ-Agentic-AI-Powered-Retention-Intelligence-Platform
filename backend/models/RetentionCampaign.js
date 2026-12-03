const mongoose = require('mongoose');

const RetentionCampaignSchema = new mongoose.Schema({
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
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200
  },
  description: {
    type: String,
    maxlength: 1000
  },
  // Targeting criteria used to select entities
  targetCriteria: {
    riskTiers: [{
      type: String,
      enum: ['low', 'medium', 'high', 'critical']
    }],
    priorityTier: {
      type: String,
      enum: ['critical', 'high', 'medium', 'low', 'all']
    },
    minRiskScore: {
      type: Number,
      min: 0,
      max: 100
    },
    segments: [{ type: String }],
    recommendationType: { type: String }
  },
  status: {
    type: String,
    enum: ['draft', 'active', 'paused', 'completed'],
    default: 'draft'
  },
  // Outreach channel
  channel: {
    type: String,
    enum: ['email', 'sms', 'call', 'in_app', 'manual'],
    default: 'manual'
  },
  offerType: {
    type: String
  },
  // Aggregate performance stats — updated as actions are recorded
  stats: {
    targeted: { type: Number, default: 0 },
    contacted: { type: Number, default: 0 },
    offerSent: { type: Number, default: 0 },
    responded: { type: Number, default: 0 },
    retained: { type: Number, default: 0 },
    churned: { type: Number, default: 0 }
  },
  startDate: {
    type: Date
  },
  endDate: {
    type: Date
  }
}, { timestamps: true });

RetentionCampaignSchema.index({ datasetId: 1, status: 1 });

module.exports = mongoose.model('RetentionCampaign', RetentionCampaignSchema);
