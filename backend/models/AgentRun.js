const mongoose = require('mongoose');

/**
 * AgentRun — Auditable Evidence & Decision Trace Schema
 * ========================================================
 * Captures the execution trace of the controlled Agentic AI workflow.
 *
 * Strictly stores structured, auditable evidence and tool outputs.
 * Never stores raw LLM chain-of-thought or private model prompts.
 */
const ToolCallTraceSchema = new mongoose.Schema({
  toolName: { type: String, required: true },
  input: { type: mongoose.Schema.Types.Mixed },
  outputSummary: { type: mongoose.Schema.Types.Mixed },
  durationMs: { type: Number },
  status: { type: String, enum: ['success', 'error'], default: 'success' },
  error: { type: String },
  timestamp: { type: Date, default: Date.now }
}, { _id: false });

const AgentRunSchema = new mongoose.Schema({
  // Tenant & Context Identifiers
  organizationId: {
    type: String,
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
  domain: {
    type: String,
    enum: ['customer', 'employee'],
    required: true,
    index: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },

  // Trigger Type
  trigger: {
    type: String,
    enum: ['MANUAL_ANALYSIS', 'HIGH_RISK_DETECTED', 'APPROVAL_FOLLOWUP', 'PIPELINE_AUTO_TRIGGER'],
    default: 'MANUAL_ANALYSIS'
  },

  // Execution Lifecycle State
  status: {
    type: String,
    enum: [
      'QUEUED', 'RUNNING', 'INVESTIGATING', 'EVALUATING',
      'POLICY_CHECK', 'AWAITING_APPROVAL', 'COMPLETED',
      'FAILED', 'BLOCKED', 'TIMEOUT'
    ],
    default: 'QUEUED',
    index: true
  },

  // Auditable Evidence & Tool Trace (Strictly Non-LLM Hallucination)
  retrievedEvidence: [{
    category: { type: String },
    summary: { type: String },
    source: { type: String },
    data: { type: mongoose.Schema.Types.Mixed }
  }],

  toolCalls: [ToolCallTraceSchema],

  evaluatedOptions: [{
    option: { type: String },
    reason: { type: String },
    viability: { type: String, enum: ['viable', 'suboptimal', 'blocked'] },
    estimatedImpact: { type: String }
  }],

  policyChecks: [{
    policyId: { type: String },
    decision: { type: String },
    reason: { type: String },
    requiredRole: { type: String }
  }],

  // Selected Recommendation & Action Linkage
  recommendation: {
    type: mongoose.Schema.Types.Mixed
  },
  approvalRequestId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ApprovalRequest',
    default: null
  },
  actionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionAction',
    default: null
  },
  actionState: {
    type: String,
    enum: ['none', 'draft_created', 'approval_requested', 'action_executed', 'blocked_by_policy'],
    default: 'none'
  },

  // Execution Timing & Diagnostics
  startedAt: {
    type: Date,
    default: Date.now
  },
  completedAt: {
    type: Date,
    default: null
  },
  durationMs: {
    type: Number,
    default: 0
  },
  error: {
    type: String,
    default: null
  }
}, { timestamps: true });

// Compound Indexes for fast queries
AgentRunSchema.index({ datasetId: 1, status: 1 });
AgentRunSchema.index({ datasetId: 1, entityId: 1 });
AgentRunSchema.index({ organizationId: 1, createdAt: -1 });

module.exports = mongoose.model('AgentRun', AgentRunSchema);
