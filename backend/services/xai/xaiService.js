/**
 * RetentionIQ Phase 2 — XAI Service
 * ===================================
 * Real SHAP-based explanation service.
 * Replaces Phase 1 stub that threw "Phase 2 unimplemented".
 *
 * - Calls Flask ml-service /api/explain/* endpoints
 * - Caches results in MongoDB AIExplanation collection
 * - Invalidates cache when model or preprocessor version changes
 */

const { callMLService } = require('../ml/mlServiceClient');
const AIExplanation = require('../../models/AIExplanation');
const PredictionReport = require('../../models/PredictionReport');
const Dataset = require('../../models/Dataset');

class XaiService {
  constructor() {
    this.isAvailable = true;
  }

  /**
   * Resolve the best model name and version for a dataset.
   * Reads from the latest PredictionReport.
   */
  async _resolveModelInfo(datasetId) {
    const report = await PredictionReport.findOne({ datasetId })
      .sort({ createdAt: -1 })
      .lean();

    if (!report) {
      throw new Error(
        `No prediction report found for dataset ${datasetId}. Run the pipeline first.`
      );
    }

    const modelName = report.bestModel || 'XGBoost';
    // Extract version from model path if available
    let modelVersion = 1;
    if (report.models && report.models.length > 0) {
      const bestModelEntry = report.models.find(m => m.name === modelName) || report.models[0];
      const pathMatch = bestModelEntry?.modelPath?.match(/_v(\d+)_/);
      if (pathMatch) modelVersion = parseInt(pathMatch[1], 10);
    }

    return { modelName, modelVersion };
  }

  /**
   * Check cache: returns cached explanation if model version matches.
   * Returns null if cache is stale or missing.
   */
  async _getCachedExplanation(datasetId, rowIndex, modelName, modelVersion) {
    const cached = await AIExplanation.findOne({
      datasetId,
      rowIndex,
      modelName,
      modelVersion,
    }).lean();
    return cached || null;
  }

  /**
   * Explain a single entity using SHAP.
   *
   * @param {string} datasetId   - MongoDB Dataset ID
   * @param {number} rowIndex    - Zero-based entity row index
   * @param {object} entityData  - Raw feature values { col: value }
   * @param {string} domain      - "customer" | "employee"
   * @param {string} userId      - Requesting user ID (for auth & caching)
   * @param {boolean} forceFresh - Skip cache and recompute
   * @param {boolean} useLime    - Also compute LIME (slower)
   */
  async explainEntity(datasetId, rowIndex, entityData, domain = 'customer', userId, forceFresh = false, useLime = false) {
    const { modelName, modelVersion } = await this._resolveModelInfo(datasetId);

    // Cache check
    if (!forceFresh) {
      const cached = await this._getCachedExplanation(datasetId, rowIndex, modelName, modelVersion);
      if (cached) {
        return { ...cached, fromCache: true };
      }
    }

    // Call Flask ML service
    const mlResult = await callMLService('/api/explain/entity', {
      dataset_id: datasetId,
      row_index: rowIndex,
      entity_data: entityData,
      model_name: modelName,
      version: modelVersion,
      domain,
      use_lime_fallback: useLime,
    }, 120000); // 2-minute timeout for SHAP computation

    // Persist to cache
    const explanationDoc = await AIExplanation.findOneAndUpdate(
      { datasetId, rowIndex, modelName, modelVersion },
      {
        datasetId,
        userId,
        rowIndex,
        domain,
        modelName,
        modelVersion,
        preprocessorVersion: mlResult.preprocessor_version || '1.0.0',
        explainerType: mlResult.explainer_type,
        baseValue: mlResult.base_value,
        churnProbability: mlResult.churn_probability,
        featureImportances: mlResult.feature_importances || [],
        shapValues: mlResult.shap_values || {},
        businessSummary: mlResult.business_summary,
        counterfactuals: mlResult.counterfactuals || [],
        additivityCheck: mlResult.additivity_check,
        limeExplanation: mlResult.lime_explanation || null,
        modelPath: mlResult.artifacts?.model_path,
        preprocessorPath: mlResult.artifacts?.preprocessor_path,
        elapsedMs: mlResult.elapsed_ms,
      },
      { upsert: true, new: true }
    );

    return { ...explanationDoc.toObject(), fromCache: false };
  }

  /**
   * Compute global SHAP importance across a batch of high-risk entities.
   *
   * @param {string} datasetId    - MongoDB Dataset ID
   * @param {Array}  rowIndices   - Array of row indices
   * @param {Array}  entitiesData - Array of entity feature objects
   * @param {string} domain       - "customer" | "employee"
   */
  async explainBatch(datasetId, rowIndices, entitiesData, domain = 'customer') {
    const { modelName, modelVersion } = await this._resolveModelInfo(datasetId);

    return await callMLService('/api/explain/batch', {
      dataset_id: datasetId,
      row_indices: rowIndices,
      entities_data: entitiesData,
      model_name: modelName,
      version: modelVersion,
      domain,
    }, 300000); // 5-minute timeout for batch
  }

  /**
   * Generate actionable counterfactual recommendations.
   *
   * @param {string} datasetId      - MongoDB Dataset ID
   * @param {number} rowIndex       - Entity row index
   * @param {object} entityData     - Raw feature values
   * @param {string} domain         - "customer" | "employee"
   * @param {number} targetProb     - Desired max churn probability (default 0.3)
   */
  async explainCounterfactual(datasetId, rowIndex, entityData, domain = 'customer', targetProb = 0.3) {
    const { modelName, modelVersion } = await this._resolveModelInfo(datasetId);

    return await callMLService('/api/explain/counterfactual', {
      dataset_id: datasetId,
      row_index: rowIndex,
      entity_data: entityData,
      model_name: modelName,
      version: modelVersion,
      domain,
      target_probability: targetProb,
    }, 120000);
  }

  /**
   * Retrieve cached explanation by rowIndex (no recompute).
   */
  async getCachedExplanation(datasetId, rowIndex) {
    const doc = await AIExplanation.findOne({ datasetId, rowIndex })
      .sort({ createdAt: -1 })
      .lean();
    return doc;
  }

  /**
   * Invalidate all cached explanations for a dataset (e.g. after retraining).
   */
  async invalidateCache(datasetId) {
    const result = await AIExplanation.deleteMany({ datasetId });
    return { deleted: result.deletedCount };
  }
}

module.exports = new XaiService();
