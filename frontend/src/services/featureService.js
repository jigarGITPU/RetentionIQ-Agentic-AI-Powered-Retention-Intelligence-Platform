import api from './api';

export const featureService = {
  runFeatureEngineering: (datasetId, options) => api.post(`/features/run/${datasetId}`, { options }),
  getReport: (datasetId) => api.get(`/features/${datasetId}`),
  downloadEngineered: (datasetId) => api.get(`/features/${datasetId}/download`, { responseType: 'blob' })
};
