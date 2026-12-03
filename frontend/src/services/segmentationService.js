import api from './api';

export const segmentationService = {
  runSegmentation: (datasetId, options) => api.post(`/segmentation/run/${datasetId}`, options),
  getReport: (datasetId) => api.get(`/segmentation/${datasetId}`)
};
