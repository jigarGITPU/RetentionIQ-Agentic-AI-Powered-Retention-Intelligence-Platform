import api from './api';

export const riskService = {
  generateRiskScores: (datasetId) => api.post(`/risk/run/${datasetId}`),
  getReport: (datasetId) => api.get(`/risk/${datasetId}`)
};
