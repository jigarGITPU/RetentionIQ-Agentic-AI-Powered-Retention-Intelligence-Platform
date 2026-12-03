const mongoose = require('mongoose');

const ValidationRuleSchema = new mongoose.Schema({
  ruleName: { type: String, required: true },
  status: { type: String, enum: ['pass', 'warning', 'failed'], required: true },
  message: { type: String },
  recommendation: { type: String },
  executionTimeMs: { type: Number }
}, { _id: false });

const ValidationReportSchema = new mongoose.Schema({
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
  sourceFilePath: { type: String },
  validatedFilePath: { type: String },
  status: {
    type: String,
    enum: ['pass', 'warning', 'failed'],
    required: true
  },
  rules: [ValidationRuleSchema],
  passedRules: [{ type: String }],
  warnings: [{ type: String }],
  errors: [{ type: String }],
  recommendations: [{ type: String }],
  summary: {
    totalRules: { type: Number, default: 0 },
    passed: { type: Number, default: 0 },
    warnings: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    totalExecutionTimeMs: { type: Number, default: 0 }
  }
}, {
  timestamps: true,
  suppressReservedKeysWarning: true
});

module.exports = mongoose.model('ValidationReport', ValidationReportSchema);
