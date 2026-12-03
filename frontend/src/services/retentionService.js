import api from './api';

export const retentionService = {
  // ── Recommendations ───────────────────────
  generateRecommendations: (datasetId) =>
    api.post(`/retention/recommendations/generate/${datasetId}`),
  getRecommendations: (datasetId, params = {}) =>
    api.get(`/retention/recommendations/${datasetId}`, { params }),

  // ── Action Center (High-risk entities) ────
  getHighRiskEntities: (datasetId, params = {}) =>
    api.get(`/retention/high-risk/${datasetId}`, { params }),

  // ── Entity detail ─────────────────────────
  getEntityDetail: (datasetId, entityId) =>
    api.get(`/retention/entity/${datasetId}/${entityId}`),

  // ── Communication ─────────────────────────
  generateCommunication: (datasetId, entityId) =>
    api.post('/retention/communication/generate', { datasetId, entityId }),
  sendCommunication: (data) =>
    api.post('/retention/communication/send', data),

  // ── Actions ──────────────────────────────
  createAction: (data) =>
    api.post('/retention/actions', data),
  getActions: (datasetId, params = {}) =>
    api.get(`/retention/actions/${datasetId}`, { params }),
  updateAction: (actionId, data) =>
    api.patch(`/retention/actions/${actionId}`, data),

  // ── Campaigns ────────────────────────────
  createCampaign: (data) =>
    api.post('/retention/campaigns', data),
  getCampaigns: (datasetId) =>
    api.get(`/retention/campaigns/${datasetId}`),
  getCampaignDetail: (campaignId) =>
    api.get(`/retention/campaigns/detail/${campaignId}`),
  updateCampaign: (campaignId, data) =>
    api.patch(`/retention/campaigns/${campaignId}`, data),

  // ── Dashboard ────────────────────────────
  getRetentionDashboard: (datasetId) =>
    api.get(`/retention/dashboard/${datasetId}`),

  // ── What-If Analysis ─────────────────────────
  runWhatIf: (data) =>
    api.post('/retention/what-if', data),

  // ── Customer Outreach ─────────────────────────
  getEligibleCustomers: (datasetId, params = {}) =>
    api.get(`/outreach/eligible/${datasetId}`, { params }),
  approveOutreach: (data) =>
    api.post('/outreach/approve', data),
  getAgentReports: (datasetId) =>
    api.get(`/outreach/reports/${datasetId}`),
  getAgentTasks: (datasetId) =>
    api.get(`/outreach/tasks/${datasetId}`),
  generateOutreachEmails: (data) =>
    api.post('/outreach/generate', data),
  sendOutreachEmail: (data) =>
    api.post('/outreach/send', data)
};

// ── XAI Service ──────────────────────────────────────────────────────────────
export const xaiService = {
  // Explain a single entity using SHAP
  explainEntity: (datasetId, rowIndex, entityData, options = {}) =>
    api.post(`/xai/explain/${datasetId}/${rowIndex}`, {
      entity_data: entityData,
      domain: options.domain || 'customer',
      force_fresh: options.forceFresh || false,
      use_lime: options.useLime || false,
    }),

  // Global SHAP importance across a batch
  explainBatch: (datasetId, rowIndices, entitiesData, domain = 'customer') =>
    api.post(`/xai/batch/${datasetId}`, {
      row_indices: rowIndices,
      entities_data: entitiesData,
      domain,
    }),

  // Counterfactual recommendations for an entity
  explainCounterfactual: (datasetId, rowIndex, entityData, options = {}) =>
    api.post(`/xai/counterfactual/${datasetId}/${rowIndex}`, {
      entity_data: entityData,
      domain: options.domain || 'customer',
      target_probability: options.targetProbability || 0.3,
    }),

  // Retrieve cached explanation (no recompute)
  getCachedExplanation: (datasetId, rowIndex) =>
    api.get(`/xai/cached/${datasetId}/${rowIndex}`),

  // Invalidate explanation cache for a dataset (e.g. after retraining)
  invalidateCache: (datasetId) =>
    api.delete(`/xai/cache/${datasetId}`),
};

// ── Approval Service ──────────────────────────────────────────────────────────
export const approvalService = {
  // Get pending / filtered approval requests
  getPendingApprovals: (params = {}) =>
    api.get('/approvals/pending', { params }),

  // Get approval details by ID
  getApprovalById: (id) =>
    api.get(`/approvals/${id}`),

  // Record approval decision (approved or rejected)
  decideApproval: (id, decision, notes = '') =>
    api.post(`/approvals/${id}/decision`, { decision, notes }),

  // Cancel approval request
  cancelApproval: (id, notes = '') =>
    api.post(`/approvals/${id}/cancel`, { notes }),

  // Execute approved action
  executeApprovedAction: (id) =>
    api.post(`/approvals/${id}/execute`),
};

// ── Agent Service ─────────────────────────────────────────────────────────────
export const agentService = {
  // Trigger controlled agent investigation for an entity
  triggerAgent: (data) =>
    api.post('/agent/trigger', data),

  // Get agent runs for a dataset
  getAgentRuns: (datasetId, params = {}) =>
    api.get(`/agent/runs/${datasetId}`, { params }),

  // Get single agent run with full decision trace
  getAgentRunDetail: (runId) =>
    api.get(`/agent/runs/detail/${runId}`),
};



