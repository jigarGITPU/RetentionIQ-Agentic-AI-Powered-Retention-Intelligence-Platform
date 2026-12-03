import api from './api';

export const intelligenceService = {
  // 1. Effectiveness & Strategy
  getEffectivenessByAction: (domain) =>
    api.get('/intelligence/effectiveness/actions', { params: domain ? { domain } : {} }),
  getEffectivenessByRiskBand: (domain) =>
    api.get('/intelligence/effectiveness/risk-bands', { params: domain ? { domain } : {} }),
  getEffectivenessBySegment: (domain) =>
    api.get('/intelligence/effectiveness/segments', { params: domain ? { domain } : {} }),
  getStrategyComparison: (domain) =>
    api.get('/intelligence/strategies/comparison', { params: domain ? { domain } : {} }),
  getStrategyRiskMatrix: (domain) =>
    api.get('/intelligence/strategies/risk-matrix', { params: domain ? { domain } : {} }),

  // 2. Optimization Suggestions
  getSuggestions: (params = {}) =>
    api.get('/intelligence/suggestions', { params }),
  getSuggestionById: (id) =>
    api.get(`/intelligence/suggestions/${id}`),
  triggerOptimizationScan: (domain = null) =>
    api.post('/intelligence/suggestions/scan', { domain }),
  reviewSuggestion: (id, data) =>
    api.patch(`/intelligence/suggestions/${id}/review`, data),

  // 3. Retention Experiments
  getExperiments: (params = {}) =>
    api.get('/intelligence/experiments', { params }),
  getExperimentById: (id) =>
    api.get(`/intelligence/experiments/${id}`),
  createExperiment: (data) =>
    api.post('/intelligence/experiments', data),
  submitExperimentForApproval: (id) =>
    api.post(`/intelligence/experiments/${id}/submit`),
  approveExperiment: (id) =>
    api.post(`/intelligence/experiments/${id}/approve`),
  startExperiment: (id) =>
    api.post(`/intelligence/experiments/${id}/start`),
  pauseExperiment: (id) =>
    api.post(`/intelligence/experiments/${id}/pause`),
  completeExperiment: (id) =>
    api.post(`/intelligence/experiments/${id}/complete`),
  cancelExperiment: (id, reason) =>
    api.post(`/intelligence/experiments/${id}/cancel`, { reason }),
  assignExperimentEntity: (id, entityId) =>
    api.post(`/intelligence/experiments/${id}/assign`, { entityId }),
  refreshExperimentMetrics: (id) =>
    api.post(`/intelligence/experiments/${id}/refresh`),

  // 4. Model Monitoring
  getModelLineage: (datasetId) =>
    api.get('/intelligence/models/lineage', { params: datasetId ? { datasetId } : {} }),
  compareChampionVsCandidate: (datasetId, candidateModelName) =>
    api.get('/intelligence/models/compare', { params: { datasetId, candidateModelName } }),
  getRollbackTargets: (datasetId) =>
    api.get('/intelligence/models/rollback-targets', { params: { datasetId } }),

  // 5. Drift Monitoring
  getDriftOverview: () =>
    api.get('/intelligence/drift/overview'),
  getDatasetDriftDetails: (datasetId) =>
    api.get(`/intelligence/drift/dataset/${datasetId}`),
};

export default intelligenceService;
