import api from './api'

const normalizeDataset = (dataset) => ({
  ...dataset,
  id: dataset.id || dataset._id,
  rows: dataset.rows ?? dataset.metadata?.rows ?? 0,
  columns: dataset.columns ?? dataset.metadata?.columns ?? 0,
  columnNames: dataset.columnNames ?? dataset.metadata?.columnNames ?? [],
  columnTypes: dataset.columnTypes ?? dataset.metadata?.columnTypes ?? {},
  sampleData: dataset.sampleData ?? dataset.metadata?.sampleData ?? [],
  missingValues: dataset.missingValues ?? dataset.metadata?.missingValues ?? {},
  basicStats: dataset.basicStats ?? dataset.metadata?.basicStats ?? {},
  author: dataset.author || dataset.uploadedBy?.fullName || dataset.uploadedBy?.username || 'Unknown User',
  uploadedByName: dataset.author || dataset.uploadedBy?.fullName || dataset.uploadedBy?.username || 'Unknown User'
})

export const datasetService = {
  uploadDataset: async (formData, onProgress) => {
    const response = await api.post('/datasets/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (progressEvent) => {
        if (!onProgress || !progressEvent.total) return
        const progress = Math.round((progressEvent.loaded * 100) / progressEvent.total)
        onProgress(progress)
      }
    })

    return {
      ...response,
      data: {
        ...response.data,
        data: normalizeDataset(response.data.data),
        id: response.data.data?._id || response.data.data?.id
      }
    }
  },

  getDatasets: async (params = {}) => {
    const response = await api.get('/datasets', {
      params: { limit: params.limit || 1000, retentionType: params.retentionType, ...params }
    })

    return {
      ...response,
      data: response.data.data.map(normalizeDataset),
      pagination: response.data.pagination
    }
  },

  getDataset: async (id) => {
    const response = await api.get(`/datasets/${id}`)
    return {
      ...response,
      data: normalizeDataset(response.data.data)
    }
  },

  deleteDataset: (id) => api.delete(`/datasets/${id}`),

  downloadDataset: (id) => api.get(`/datasets/${id}/download`, {
    responseType: 'blob'
  }),

  getDatasetHistory: async () => {
    const response = await api.get('/datasets/history/all')
    return {
      ...response,
      data: response.data.data
    }
  },

  getDatasetStats: async () => {
    const response = await api.get('/datasets/stats')
    return {
      ...response,
      data: response.data.data
    }
  },

  getPipelineStatus: async (id) => {
    const response = await api.get(`/datasets/${id}/pipeline-status`)
    return response.data
  },

  triggerPipeline: async (id) => {
    const response = await api.post(`/datasets/${id}/run-pipeline`)
    return response.data
  }
}

