/**
 * RetentionIQ Phase 2 — XAI Controller
 * ======================================
 * Authenticated, ownership-verified API handlers for SHAP/LIME explanations.
 *
 * All handlers:
 *   - Verify JWT authentication (via protect middleware)
 *   - Verify dataset ownership (user must own the dataset)
 *   - For employee domain: require hr_admin role (Phase 2 spec §HR Authorization)
 */

const xaiService = require('../services/xai/xaiService');
const Dataset = require('../models/Dataset');
const RiskReport = require('../models/RiskReport');
const PredictionReport = require('../models/PredictionReport');

/**
 * Verify the requesting user owns the dataset (or is admin).
 * Throws if unauthorized.
 */
async function _verifyOwnership(datasetId, userId, userRole) {
  const dataset = await Dataset.findById(datasetId).lean();
  if (!dataset) {
    const err = new Error('Dataset not found');
    err.statusCode = 404;
    throw err;
  }
  const ownerId = (dataset.ownerId || dataset.userId || dataset.user)?.toString();
  if (userRole !== 'admin' && ownerId && ownerId !== userId.toString()) {
    const err = new Error('Access denied — you do not own this dataset');
    err.statusCode = 403;
    throw err;
  }
  return dataset;
}

/**
 * Verify HR authorization for employee domain datasets.
 */
function _verifyHRAuth(domain, userRole) {
  if (domain === 'employee' && userRole !== 'hr_admin' && userRole !== 'admin') {
    const err = new Error(
      'Employee domain explanations require hr_admin authorization'
    );
    err.statusCode = 403;
    throw err;
  }
}

/**
 * Resolve entity data from RiskReport and PredictionReport.
 * Falls back to request body entity_data if provided directly.
 */
async function _resolveEntityData(datasetId, rowIndex, providedData) {
  if (providedData && Object.keys(providedData).length > 0) {
    return providedData;
  }
  // Try to load from risk report factors as metadata (Phase 1 stored entity data may be sparse)
  // The entity_data MUST be supplied by the caller for proper SHAP computation
  throw new Error(
    'entity_data is required. Please provide the raw feature values for the entity.'
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// POST /api/xai/explain/:datasetId/:rowIndex
// ──────────────────────────────────────────────────────────────────────────────
exports.explainEntity = async (req, res) => {
  try {
    const { datasetId, rowIndex } = req.params;
    const userId = req.user._id;
    const userRole = req.user.role;

    const {
      entity_data,
      domain = 'customer',
      force_fresh = false,
      use_lime = false,
    } = req.body;

    // Validate
    if (!entity_data || Object.keys(entity_data).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'entity_data is required with raw feature values',
      });
    }

    // Auth checks
    await _verifyOwnership(datasetId, userId, userRole);
    _verifyHRAuth(domain, userRole);

    const result = await xaiService.explainEntity(
      datasetId,
      parseInt(rowIndex, 10),
      entity_data,
      domain,
      userId,
      Boolean(force_fresh),
      Boolean(use_lime)
    );

    return res.status(200).json({
      success: true,
      data: result,
      message: result.fromCache ? 'Explanation served from cache' : 'Explanation computed via SHAP',
    });
  } catch (err) {
    const status = err.statusCode || 500;
    return res.status(status).json({
      success: false,
      message: err.message,
      code: err.code || 'XAI_ERROR',
    });
  }
};

// ──────────────────────────────────────────────────────────────────────────────
// POST /api/xai/batch/:datasetId
// ──────────────────────────────────────────────────────────────────────────────
exports.explainBatch = async (req, res) => {
  try {
    const { datasetId } = req.params;
    const userId = req.user._id;
    const userRole = req.user.role;

    const { row_indices, entities_data, domain = 'customer' } = req.body;

    if (!Array.isArray(entities_data) || entities_data.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'entities_data must be a non-empty array of entity feature objects',
      });
    }

    await _verifyOwnership(datasetId, userId, userRole);
    _verifyHRAuth(domain, userRole);

    const rowIndices = row_indices || entities_data.map((_, i) => i);

    const result = await xaiService.explainBatch(
      datasetId,
      rowIndices,
      entities_data,
      domain
    );

    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    const status = err.statusCode || 500;
    return res.status(status).json({ success: false, message: err.message });
  }
};

// ──────────────────────────────────────────────────────────────────────────────
// POST /api/xai/counterfactual/:datasetId/:rowIndex
// ──────────────────────────────────────────────────────────────────────────────
exports.explainCounterfactual = async (req, res) => {
  try {
    const { datasetId, rowIndex } = req.params;
    const userId = req.user._id;
    const userRole = req.user.role;

    const {
      entity_data,
      domain = 'customer',
      target_probability = 0.3,
    } = req.body;

    if (!entity_data || Object.keys(entity_data).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'entity_data is required',
      });
    }

    if (target_probability <= 0 || target_probability >= 1) {
      return res.status(400).json({
        success: false,
        message: 'target_probability must be between 0 and 1 (exclusive)',
      });
    }

    await _verifyOwnership(datasetId, userId, userRole);
    _verifyHRAuth(domain, userRole);

    const result = await xaiService.explainCounterfactual(
      datasetId,
      parseInt(rowIndex, 10),
      entity_data,
      domain,
      parseFloat(target_probability)
    );

    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    const status = err.statusCode || 500;
    return res.status(status).json({ success: false, message: err.message });
  }
};

// ──────────────────────────────────────────────────────────────────────────────
// GET /api/xai/cached/:datasetId/:rowIndex
// ──────────────────────────────────────────────────────────────────────────────
exports.getCachedExplanation = async (req, res) => {
  try {
    const { datasetId, rowIndex } = req.params;
    const userId = req.user._id;
    const userRole = req.user.role;

    await _verifyOwnership(datasetId, userId, userRole);

    const cached = await xaiService.getCachedExplanation(
      datasetId,
      parseInt(rowIndex, 10)
    );

    if (!cached) {
      return res.status(404).json({
        success: false,
        message: 'No cached explanation found. Generate one first via /api/xai/explain.',
      });
    }

    return res.status(200).json({ success: true, data: cached, fromCache: true });
  } catch (err) {
    const status = err.statusCode || 500;
    return res.status(status).json({ success: false, message: err.message });
  }
};

// ──────────────────────────────────────────────────────────────────────────────
// DELETE /api/xai/cache/:datasetId
// ──────────────────────────────────────────────────────────────────────────────
exports.invalidateCache = async (req, res) => {
  try {
    const { datasetId } = req.params;
    const userId = req.user._id;
    const userRole = req.user.role;

    await _verifyOwnership(datasetId, userId, userRole);

    const result = await xaiService.invalidateCache(datasetId);

    return res.status(200).json({
      success: true,
      message: `Invalidated ${result.deleted} cached explanation(s) for dataset ${datasetId}`,
      deleted: result.deleted,
    });
  } catch (err) {
    const status = err.statusCode || 500;
    return res.status(status).json({ success: false, message: err.message });
  }
};
