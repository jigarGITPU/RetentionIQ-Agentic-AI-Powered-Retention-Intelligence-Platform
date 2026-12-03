const mongoose = require('mongoose');

const AnalyticsReportSchema = new mongoose.Schema({
  datasetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Dataset', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  retentionType: { type: String },
  summaryStats: { type: mongoose.Schema.Types.Mixed },
  correlations: { type: mongoose.Schema.Types.Mixed },
  correlationHighlights: { type: mongoose.Schema.Types.Mixed },
  distributions: { type: mongoose.Schema.Types.Mixed },
  categoricalAnalysis: { type: mongoose.Schema.Types.Mixed },
  numericAnalysis: { type: mongoose.Schema.Types.Mixed },
  outlierAnalysis: { type: mongoose.Schema.Types.Mixed },
  featureRelationships: [{ type: mongoose.Schema.Types.Mixed }],
  businessInsights: [{ type: String }],
  trendAnalysis: { type: mongoose.Schema.Types.Mixed },
  summary: {
    executionTimeMs: { type: Number }
  }
}, { timestamps: true });

module.exports = mongoose.model('AnalyticsReport', AnalyticsReportSchema);
