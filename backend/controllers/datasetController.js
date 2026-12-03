const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');
const xlsx = require('xlsx');
const Dataset = require('../models/Dataset');
const asyncHandler = require('../utils/asyncHandler');
const { validationResult } = require('express-validator');

const MAX_PREVIEW_ROWS = 5;

const toComparableString = (value) => {
  if (value === undefined || value === null) return '';
  return String(value).trim();
};

const isMissingValue = (value) => {
  if (value === undefined || value === null) return true;
  return String(value).trim() === '';
};

const isNumericValue = (value) => {
  if (isMissingValue(value)) return false;
  const normalized = String(value).replace(/,/g, '').trim();
  return normalized !== '' && !Number.isNaN(Number(normalized));
};

const isBooleanValue = (value) => {
  if (isMissingValue(value)) return false;
  const normalized = String(value).trim().toLowerCase();
  return ['true', 'false', 'yes', 'no', '0', '1'].includes(normalized);
};

const isDateValue = (value) => {
  if (isMissingValue(value)) return false;
  const parsed = Date.parse(value);
  return !Number.isNaN(parsed);
};

const initializeColumnTrackers = (columnNames) => {
  const missingValues = {};
  const numericTrackers = {};
  const typeTrackers = {};

  columnNames.forEach((column) => {
    missingValues[column] = 0;
    numericTrackers[column] = {
      count: 0,
      min: Infinity,
      max: -Infinity,
      sum: 0
    };
    typeTrackers[column] = {
      numeric: true,
      boolean: true,
      date: true,
      nonNullCount: 0
    };
  });

  return { missingValues, numericTrackers, typeTrackers };
};

const finalizeMetadata = ({ columnNames, rowCount, sampleData, missingValues, numericTrackers, typeTrackers }) => {
  const columnTypes = {};
  const basicStats = {};

  columnNames.forEach((column) => {
    const tracker = typeTrackers[column];
    const numeric = numericTrackers[column];

    if (tracker.nonNullCount === 0) {
      columnTypes[column] = 'empty';
      basicStats[column] = {
        nonNullCount: 0,
        missingCount: missingValues[column]
      };
      return;
    }

    if (tracker.numeric) {
      columnTypes[column] = 'number';
      basicStats[column] = {
        nonNullCount: numeric.count,
        missingCount: missingValues[column],
        min: numeric.count ? Number(numeric.min.toFixed(6)) : null,
        max: numeric.count ? Number(numeric.max.toFixed(6)) : null,
        mean: numeric.count ? Number((numeric.sum / numeric.count).toFixed(6)) : null,
        sum: numeric.count ? Number(numeric.sum.toFixed(6)) : null
      };
      return;
    }

    if (tracker.boolean) {
      columnTypes[column] = 'boolean';
    } else if (tracker.date) {
      columnTypes[column] = 'date';
    } else {
      columnTypes[column] = 'string';
    }

    basicStats[column] = {
      nonNullCount: tracker.nonNullCount,
      missingCount: missingValues[column]
    };
  });

  return {
    rows: rowCount,
    columns: columnNames.length,
    columnNames,
    columnTypes,
    sampleData,
    missingValues,
    basicStats
  };
};

const analyzeObjectRows = (rows, columnNames) => {
  const sampleData = [];
  let rowCount = 0;
  const trackers = initializeColumnTrackers(columnNames);

  rows.forEach((rawRow) => {
    rowCount += 1;
    const normalizedRow = {};

    columnNames.forEach((column) => {
      const rawValue = rawRow[column];
      const value = rawValue === undefined ? '' : rawValue;
      normalizedRow[column] = value;

      if (isMissingValue(value)) {
        trackers.missingValues[column] += 1;
        return;
      }

      trackers.typeTrackers[column].nonNullCount += 1;

      if (!isNumericValue(value)) {
        trackers.typeTrackers[column].numeric = false;
      } else {
        const numericValue = Number(String(value).replace(/,/g, '').trim());
        trackers.numericTrackers[column].count += 1;
        trackers.numericTrackers[column].sum += numericValue;
        trackers.numericTrackers[column].min = Math.min(trackers.numericTrackers[column].min, numericValue);
        trackers.numericTrackers[column].max = Math.max(trackers.numericTrackers[column].max, numericValue);
      }

      if (!isBooleanValue(value)) {
        trackers.typeTrackers[column].boolean = false;
      }

      if (!isDateValue(value)) {
        trackers.typeTrackers[column].date = false;
      }
    });

    if (sampleData.length < MAX_PREVIEW_ROWS) {
      sampleData.push(normalizedRow);
    }
  });

  return finalizeMetadata({
    columnNames,
    rowCount,
    sampleData,
    missingValues: trackers.missingValues,
    numericTrackers: trackers.numericTrackers,
    typeTrackers: trackers.typeTrackers
  });
};

const parseCSV = (filePath) => {
  return new Promise((resolve, reject) => {
    const rows = [];
    let headers = [];

    fs.createReadStream(filePath)
      .pipe(csv())
      .on('headers', (headerList) => {
        headers = headerList.map((header) => toComparableString(header));
      })
      .on('data', (row) => {
        rows.push(row);
      })
      .on('end', () => {
        resolve(analyzeObjectRows(rows, headers));
      })
      .on('error', reject);
  });
};

const parseExcel = (filePath) => {
  const workbook = xlsx.readFile(filePath, { cellDates: true });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];

  if (!sheet) {
    return {
      rows: 0,
      columns: 0,
      columnNames: [],
      columnTypes: {},
      sampleData: [],
      missingValues: {},
      basicStats: {}
    };
  }

  const rows = xlsx.utils.sheet_to_json(sheet, { defval: '', raw: false });
  let columnNames = rows.length > 0 ? Object.keys(rows[0]) : [];

  if (columnNames.length === 0) {
    const rawRows = xlsx.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    columnNames = rawRows[0] ? rawRows[0].map((header) => toComparableString(header)) : [];
  }

  return analyzeObjectRows(rows, columnNames);
};

const parseDatasetFile = async (filePath, fileType) => {
  if (fileType === 'csv') {
    return parseCSV(filePath);
  }

  return parseExcel(filePath);
};

const parseTags = (tagsInput) => {
  if (!tagsInput) return [];
  if (Array.isArray(tagsInput)) {
    return tagsInput.map((tag) => String(tag).trim()).filter(Boolean);
  }
  return String(tagsInput)
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
};

const formatDatasetResponse = (dataset) => {
  const json = dataset.toObject ? dataset.toObject({ virtuals: true }) : dataset;
  return {
    ...json,
    author: json.uploadedBy?.fullName || json.uploadedBy?.username || 'Unknown User'
  };
};

exports.uploadDataset = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    return res.status(400).json({ success: false, errors: errors.array() });
  }

  if (!req.file) {
    return res.status(400).json({ success: false, message: 'Please upload a file' });
  }

  const { name, description, retentionType, analysisName, analysisDescription } = req.body;
  const ext = path.extname(req.file.originalname).toLowerCase();
  const fileType = ext === '.csv' ? 'csv' : 'xlsx';
  const tags = parseTags(req.body.tags);
  const rType = (retentionType || req.body.domain || '').toLowerCase().trim();
  const domain = ['customer', 'employee'].includes(rType) ? rType : 'customer';

  let metadata = {
    rows: 0,
    columns: 0,
    columnNames: [],
    columnTypes: {},
    sampleData: [],
    missingValues: {},
    basicStats: {}
  };

  try {
    metadata = await parseDatasetFile(req.file.path, fileType);
  } catch (error) {
    console.error('Error parsing file:', error);
  }

  const dataset = await Dataset.create({
    name,
    description,
    originalFileName: req.file.originalname,
    fileName: req.file.filename,
    filePath: req.file.path,
    fileSize: req.file.size,
    fileType,
    mimeType: req.file.mimetype,
    uploadedBy: req.user.id,
    organizationId: req.user.organizationId || 'default_org',
    ownerId: req.user.id,
    metadata,
    tags,
    retentionType: domain,
    analysisName: analysisName || name,
    analysisDescription: analysisDescription || description || '',
    analysisStatus: 'in_progress',
    currentPhase: 'ingestion',
    analysisCreatedDate: new Date(),
    status: 'processing',
    pipeline: {
      overall: 'processing',
      currentStage: 'ingestion',
      progress: 5,
      startedAt: new Date()
    },
    processingHistory: [{
      action: 'upload',
      details: `${domain === 'employee' ? 'Employee' : 'Customer'} retention dataset uploaded successfully. Background pipeline started.`,
      performedBy: req.user.id
    }]
  });

  // Automatically enqueue the 16-stage pipeline
  const { enqueuePipelineJob } = require('../services/queue/queueService');
  let jobInfo = { jobId: null, mode: 'sync' };
  try {
    jobInfo = await enqueuePipelineJob(dataset._id, { userId: req.user.id });
    if (jobInfo.jobId) {
      await Dataset.findByIdAndUpdate(dataset._id, { 'pipeline.jobId': jobInfo.jobId });
    }
  } catch (queueErr) {
    console.warn(`[Upload] Queue enqueue warning: ${queueErr.message}`);
  }

  const populatedDataset = await Dataset.findById(dataset._id).populate('uploadedBy', 'fullName username email');

  res.status(201).json({
    success: true,
    data: {
      ...formatDatasetResponse(populatedDataset),
      jobInfo
    }
  });
});

exports.getPipelineStatus = asyncHandler(async (req, res) => {
  const dataset = await Dataset.findById(req.params.id);
  if (!dataset || !dataset.isActive) {
    return res.status(404).json({ success: false, message: 'Dataset not found' });
  }

  if (dataset.uploadedBy.toString() !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized' });
  }

  const { PIPELINE_STAGES } = require('../services/pipeline/pipelineOrchestrator');
  const pipeline = dataset.pipeline || {};
  const stages = pipeline.stages || {};

  const stageList = PIPELINE_STAGES.map(s => {
    const stageData = stages[s.key] || {};
    return {
      key: s.key,
      label: s.label,
      weight: s.weight,
      status: stageData.status || 'pending',
      startedAt: stageData.startedAt || null,
      completedAt: stageData.completedAt || null,
      durationMs: stageData.durationMs || null,
      error: stageData.error || null
    };
  });

  res.status(200).json({
    success: true,
    data: {
      datasetId: dataset._id,
      datasetName: dataset.name,
      retentionType: dataset.retentionType,
      status: dataset.status,
      overall: pipeline.overall || (dataset.status === 'scored' ? 'completed' : 'pending'),
      currentStage: pipeline.currentStage || (dataset.status === 'scored' ? 'complete' : 'ingestion'),
      progress: pipeline.progress !== undefined ? pipeline.progress : (dataset.status === 'scored' ? 100 : 0),
      jobId: pipeline.jobId || null,
      startedAt: pipeline.startedAt || null,
      completedAt: pipeline.completedAt || null,
      stages: stageList
    }
  });
});

exports.triggerPipeline = asyncHandler(async (req, res) => {
  const dataset = await Dataset.findById(req.params.id);
  if (!dataset || !dataset.isActive) {
    return res.status(404).json({ success: false, message: 'Dataset not found' });
  }

  if (dataset.uploadedBy.toString() !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized' });
  }

  const { enqueuePipelineJob } = require('../services/queue/queueService');
  const jobInfo = await enqueuePipelineJob(dataset._id, { userId: req.user.id });

  res.status(200).json({
    success: true,
    message: 'Pipeline triggered successfully',
    data: {
      datasetId: dataset._id,
      jobInfo
    }
  });
});

exports.getDatasets = asyncHandler(async (req, res) => {
  const reqQuery = { uploadedBy: req.user.id, isActive: true };

  if (req.query.search) {
    reqQuery.$or = [
      { name: { $regex: req.query.search, $options: 'i' } },
      { description: { $regex: req.query.search, $options: 'i' } },
      { tags: { $regex: req.query.search, $options: 'i' } }
    ];
  }

  if (req.query.fileType) {
    reqQuery.fileType = req.query.fileType;
  }

  if (req.query.status) {
    reqQuery.status = req.query.status;
  }

  if (req.query.retentionType) {
    reqQuery.retentionType = req.query.retentionType;
  }

  let query = Dataset.find(reqQuery).populate('uploadedBy', 'fullName username email');

  if (req.query.sort) {
    query = query.sort(req.query.sort.split(',').join(' '));
  } else {
    query = query.sort('-createdAt');
  }

  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 10;
  const startIndex = (page - 1) * limit;
  const total = await Dataset.countDocuments(reqQuery);

  query = query.skip(startIndex).limit(limit);
  const datasets = await query;

  res.status(200).json({
    success: true,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit)
    },
    data: datasets.map(formatDatasetResponse)
  });
});

exports.getDataset = asyncHandler(async (req, res) => {
  const dataset = await Dataset.findById(req.params.id).populate('uploadedBy', 'fullName username email');

  if (!dataset || !dataset.isActive) {
    return res.status(404).json({ success: false, message: 'Dataset not found' });
  }

  if (dataset.uploadedBy._id.toString() !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized to access this dataset' });
  }

  res.status(200).json({
    success: true,
    data: formatDatasetResponse(dataset)
  });
});

exports.deleteDataset = asyncHandler(async (req, res) => {
  const dataset = await Dataset.findById(req.params.id);

  if (!dataset || !dataset.isActive) {
    return res.status(404).json({ success: false, message: 'Dataset not found' });
  }

  if (dataset.uploadedBy.toString() !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized to delete this dataset' });
  }

  dataset.isActive = false;
  dataset.processingHistory.push({
    action: 'delete',
    details: 'Dataset deleted',
    performedBy: req.user.id
  });
  await dataset.save();

  res.status(200).json({
    success: true,
    data: {}
  });
});

exports.downloadDataset = asyncHandler(async (req, res) => {
  const dataset = await Dataset.findById(req.params.id);

  if (!dataset || !dataset.isActive) {
    return res.status(404).json({ success: false, message: 'Dataset not found' });
  }

  if (dataset.uploadedBy.toString() !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized to access this dataset' });
  }

  const filePath = path.resolve(dataset.filePath);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, message: 'File not found on server' });
  }

  dataset.processingHistory.push({
    action: 'download',
    details: 'Dataset downloaded',
    performedBy: req.user.id
  });
  await dataset.save();

  res.download(filePath, dataset.originalFileName);
});

exports.getDatasetHistory = asyncHandler(async (req, res) => {
  const datasets = await Dataset.find({ uploadedBy: req.user.id })
    .sort('-createdAt')
    .populate('processingHistory.performedBy', 'fullName username');

  const history = datasets
    .flatMap((dataset) => (
      dataset.processingHistory.map((entry, index) => ({
        id: `${dataset._id}-${entry._id || index}`,
        action: entry.action || 'update',
        datasetName: dataset.name,
        date: entry.timestamp || dataset.createdAt,
        user: entry.performedBy?.fullName || entry.performedBy?.username || 'System',
        details: entry.details || 'Dataset updated',
        version: dataset.version
      }))
    ))
    .sort((a, b) => new Date(b.date) - new Date(a.date));

  res.status(200).json({
    success: true,
    data: history
  });
});

exports.getDatasetStats = asyncHandler(async (req, res) => {
  const userId = req.user._id;

  const totalDatasets = await Dataset.countDocuments({ uploadedBy: userId, isActive: true });

  const sizeAggregation = await Dataset.aggregate([
    { $match: { uploadedBy: userId, isActive: true } },
    { $group: { _id: null, totalSize: { $sum: '$fileSize' } } }
  ]);

  const typeAggregation = await Dataset.aggregate([
    { $match: { uploadedBy: userId, isActive: true } },
    { $group: { _id: '$fileType', count: { $sum: 1 } } }
  ]);

  const statusAggregation = await Dataset.aggregate([
    { $match: { uploadedBy: userId, isActive: true } },
    { $group: { _id: '$status', count: { $sum: 1 } } }
  ]);

  const recentUploads = await Dataset.find({ uploadedBy: userId, isActive: true })
    .sort('-createdAt')
    .limit(5)
    .select('name status fileType createdAt fileSize metadata.rows metadata.columns');

  res.status(200).json({
    success: true,
    data: {
      totalDatasets,
      totalSize: sizeAggregation.length > 0 ? sizeAggregation[0].totalSize : 0,
      byFileType: typeAggregation,
      byStatus: statusAggregation,
      recentUploads
    }
  });
});

exports.exportReport = asyncHandler(async (req, res) => {
  const { id: datasetId, module: moduleName } = req.params;
  const format = (req.query.format || 'json').toLowerCase();

  const dataset = await Dataset.findById(datasetId);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found' });
  }

  // Model map for module reports
  const modelMap = {
    validation: require('../models/ValidationReport'),
    cleaning: require('../models/CleaningReport'),
    missing: require('../models/MissingValueReport'),
    duplicates: require('../models/DuplicateReport'),
    readiness: require('../models/ReadinessReport'),
    statistics: require('../models/DatasetStatistic'),
    schema: require('../models/SchemaMappingReport'),
    healing: require('../models/SelfHealingReport'),
    'model-selector': require('../models/ModelRecommendation'),
    drift: require('../models/DriftReport'),
    analytics: require('../models/AnalyticsReport'),
    features: require('../models/FeatureReport'),
    segmentation: require('../models/SegmentationReport'),
    prediction: require('../models/PredictionReport'),
    risk: require('../models/RiskReport'),
    evaluation: require('../models/EvaluationReport')
  };

  const Model = modelMap[moduleName];
  if (!Model) {
    return res.status(400).json({ success: false, message: `Invalid module name '${moduleName}'` });
  }

  const report = await Model.findOne({ datasetId }).sort('-createdAt').lean();
  if (!report) {
    return res.status(404).json({ success: false, message: `No ${moduleName} report found for this dataset` });
  }

  const filename = `${dataset.name.replace(/\s+/g, '_')}_${moduleName}_report`;

  if (format === 'csv' || format === 'xlsx' || format === 'excel') {
    // Flatten report object for tabular export
    const flatData = [
      { key: 'Dataset Name', value: dataset.name },
      { key: 'Retention Domain', value: dataset.retentionType },
      { key: 'Module', value: moduleName },
      { key: 'Report Date', value: report.createdAt || new Date() },
      ...Object.entries(report).map(([k, v]) => ({
        key: k,
        value: typeof v === 'object' ? JSON.stringify(v) : String(v)
      }))
    ];

    const worksheet = xlsx.utils.json_to_sheet(flatData);
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, worksheet, 'Report');

    if (format === 'csv') {
      const csvBuffer = xlsx.write(workbook, { bookType: 'csv', type: 'buffer' });
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
      return res.send(csvBuffer);
    } else {
      const xlsxBuffer = xlsx.write(workbook, { bookType: 'xlsx', type: 'buffer' });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
      return res.send(xlsxBuffer);
    }
  }

  // Default JSON response / export
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.json"`);
  return res.status(200).json({
    success: true,
    data: report
  });
});

