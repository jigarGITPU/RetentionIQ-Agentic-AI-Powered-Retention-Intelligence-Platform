import api from './api';

export const automationService = {
  // Rules CRUD
  getRules: (params = {}) =>
    api.get('/automation/rules', { params }),

  createRule: (data) =>
    api.post('/automation/rules', data),

  getRuleById: (id) =>
    api.get(`/automation/rules/${id}`),

  updateRule: (id, data) =>
    api.put(`/automation/rules/${id}`, data),

  deleteRule: (id) =>
    api.delete(`/automation/rules/${id}`),

  toggleRule: (id) =>
    api.post(`/automation/rules/${id}/toggle`),

  testRule: (id, data = {}) =>
    api.post(`/automation/test-rule/${id}`, data),

  // Executions History
  getExecutions: (params = {}) =>
    api.get('/automation/executions', { params }),

  getExecutionById: (id) =>
    api.get(`/automation/executions/${id}`),

  triggerSweep: (data = {}) =>
    api.post('/automation/trigger-sweep', data)
};

export default automationService;
