const mongoose = require('mongoose');

const StageStatusSchema = new mongoose.Schema({
  status: {
    type: String,
    enum: ['pending', 'running', 'completed', 'failed', 'skipped'],
    default: 'pending'
  },
  startedAt: { type: Date },
  completedAt: { type: Date },
  durationMs: { type: Number },
  error: { type: String }
}, { _id: false });

const DatasetSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Please add a dataset name']
  },
  description: {
    type: String
  },
  originalFileName: {
    type: String
  },
  fileName: {
    type: String
  },
  filePath: {
    type: String
  },
  validatedFilePath: {
    type: String
  },
  cleanedFilePath: {
    type: String
  },
  fileSize: {
    type: Number
  },
  fileType: {
    type: String,
    enum: ['csv', 'xlsx', 'xls']
  },
  mimeType: {
    type: String
  },
  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  // Tenant / Organization Foundation
  organizationId: {
    type: String,
    default: 'default_org',
    index: true,
    trim: true
  },
  ownerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    index: true
  },
  status: {
    type: String,
    enum: [
      'uploaded',
      'processing',
      'validated',
      'cleaned',
      'analyzed',
      'ready',
      'needs_improvement',
      'error',
      'schema_mapped',
      'healed',
      'drift_detected',
      'featured',
      'segmented',
      'trained',
      'scored'
    ],
    default: 'uploaded',
    index: true
  },
  version: {
    type: Number,
    default: 1
  },
  parentDataset: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Dataset'
  },
  metadata: {
    rows: Number,
    columns: Number,
    columnNames: [String],
    columnTypes: Object,
    sampleData: Array,
    missingValues: Object,
    basicStats: Object
  },
  tags: [String],
  // === Multi-Domain Retention Fields ===
  retentionType: {
    type: String,
    enum: ['customer', 'employee'],
    default: 'customer',
    index: true
  },
  analysisName: {
    type: String
  },
  analysisDescription: {
    type: String
  },
  analysisStatus: {
    type: String,
    enum: ['created', 'in_progress', 'completed', 'failed'],
    default: 'created'
  },
  currentPhase: {
    type: String,
    enum: [
      'upload', 'ingestion', 'validation', 'cleaning', 'analysis', 'ml', 'prediction', 'complete',
      'schemaMapping', 'missingValues', 'duplicates', 'selfHealing', 'readiness', 'statistics',
      'featureEngineering', 'segmentation', 'modelSelection', 'training', 'riskScoring'
    ],
    default: 'upload'
  },
  // Legacy individual stage indicators (preserved for backward compatibility)
  pipelineStatus: {
    validation: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    cleaning: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    missingValues: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    duplicates: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    statistics: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    readiness: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    schemaMapping: { type: String, enum: ['pending', 'running', 'completed', 'failed', 'skipped'], default: 'pending' },
    selfHealing: { type: String, enum: ['pending', 'running', 'completed', 'failed', 'skipped'], default: 'pending' },
    analytics: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    featureEngineering: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    segmentation: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    training: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    prediction: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    riskScoring: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    explainability: { type: String, enum: ['pending', 'running', 'completed', 'failed', 'skipped'], default: 'pending' }
  },
  // Full Automated Pipeline Tracking (Phase 1 Orchestrator)
  pipeline: {
    overall: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed', 'paused'],
      default: 'pending',
      index: true
    },
    currentStage: {
      type: String,
      default: 'ingestion'
    },
    progress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    jobId: {
      type: String
    },
    startedAt: {
      type: Date
    },
    completedAt: {
      type: Date
    },
    stages: {
      ingestion: { type: StageStatusSchema, default: () => ({}) },
      schemaMapping: { type: StageStatusSchema, default: () => ({}) },
      validation: { type: StageStatusSchema, default: () => ({}) },
      cleaning: { type: StageStatusSchema, default: () => ({}) },
      missingValues: { type: StageStatusSchema, default: () => ({}) },
      duplicates: { type: StageStatusSchema, default: () => ({}) },
      selfHealing: { type: StageStatusSchema, default: () => ({}) },
      readiness: { type: StageStatusSchema, default: () => ({}) },
      statistics: { type: StageStatusSchema, default: () => ({}) },
      featureEngineering: { type: StageStatusSchema, default: () => ({}) },
      analytics: { type: StageStatusSchema, default: () => ({}) },
      segmentation: { type: StageStatusSchema, default: () => ({}) },
      modelSelection: { type: StageStatusSchema, default: () => ({}) },
      training: { type: StageStatusSchema, default: () => ({}) },
      prediction: { type: StageStatusSchema, default: () => ({}) },
      riskScoring: { type: StageStatusSchema, default: () => ({}) }
    }
  },
  schemaMapping: { type: Object },
  healedFilePath: { type: String },
  engineeredFilePath: { type: String },
  analysisCreatedDate: { type: Date, default: Date.now },
  // === End Multi-Domain Fields ===
  isActive: {
    type: Boolean,
    default: true,
    index: true
  },
  processingHistory: [{
    action: String,
    timestamp: { type: Date, default: Date.now },
    details: String,
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }
  }]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

DatasetSchema.virtual('downloadUrl').get(function() {
  return `/api/datasets/${this._id}/download`;
});

DatasetSchema.index({ organizationId: 1, isActive: 1, createdAt: -1 });
DatasetSchema.index({ organizationId: 1, status: 1 });

module.exports = mongoose.model('Dataset', DatasetSchema);
