const express = require('express');
const {
  uploadDataset,
  getDatasets,
  getDataset,
  deleteDataset,
  downloadDataset,
  getDatasetHistory,
  getDatasetStats,
  exportReport,
  getPipelineStatus,
  triggerPipeline
} = require('../controllers/datasetController');

const { protect } = require('../middleware/auth');
const { uploadDataset: fileUploadMiddleware } = require('../middleware/upload');
const { datasetUploadValidation } = require('../utils/validators');

const router = express.Router();

// All dataset routes require authentication
router.use(protect);

router.post('/upload', fileUploadMiddleware.single('file'), datasetUploadValidation, uploadDataset);
router.get('/', getDatasets);
router.get('/history/all', getDatasetHistory);
router.get('/stats', getDatasetStats);
router.get('/:id', getDataset);
router.delete('/:id', deleteDataset);
router.get('/:id/download', downloadDataset);
router.get('/:id/pipeline-status', getPipelineStatus);
router.post('/:id/run-pipeline', triggerPipeline);
router.get('/:id/export/:module', exportReport);

module.exports = router;

