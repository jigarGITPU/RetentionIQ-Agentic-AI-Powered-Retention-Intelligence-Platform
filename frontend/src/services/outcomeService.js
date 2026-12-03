import api from './api';

export const outcomeService = {
  getOutcomes: (params = {}) => api.get('/outcomes', { params }),
  getOutcomeById: (id) => api.get(`/outcomes/${id}`),
  getOutcomesByEntity: (entityId) => api.get(`/outcomes/entity/${entityId}`),
  getOutcomeByAction: (actionId) => api.get(`/outcomes/action/${actionId}`),
  recordObservation: (id, data) => api.post(`/outcomes/${id}/observe`, data),
  calculateROI: (id, data) => api.post(`/outcomes/${id}/calculate-roi`, data),
  getAnalytics: (domain) => api.get('/outcomes/analytics', { params: domain ? { domain } : {} }),
  getCustomerAnalytics: () => api.get('/outcomes/analytics/customer'),
  getEmployeeAnalytics: () => api.get('/outcomes/analytics/employee'),
  getActionEffectiveness: (domain) => api.get('/outcomes/analytics/actions', { params: domain ? { domain } : {} }),
  getRecommendationEffectiveness: (domain) => api.get('/outcomes/analytics/recommendations', { params: domain ? { domain } : {} }),
  getFeedback: (params = {}) => api.get('/outcomes/feedback', { params })
};

export default outcomeService;
