import api from './api';

export const evaluationService = {
  evaluateModels: (datasetId) => api.post(`/evaluation/run/${datasetId}`),
  getReport: (datasetId) => api.get(`/evaluation/${datasetId}`)
};
