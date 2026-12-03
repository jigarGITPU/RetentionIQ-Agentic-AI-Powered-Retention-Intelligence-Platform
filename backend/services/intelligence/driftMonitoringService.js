/**
 * RetentionIQ Phase 7 — Drift Monitoring Service
 * ================================================
 * Interfaces with real DriftReport records and feature drift analytics.
 * Generates human review alerts for significant statistical drift.
 *
 * Strict Architectural Guardrail:
 *   - Autonomous retraining is STRICTLY PROHIBITED.
 *   - Flags drift alerts to the Human Review Center for investigation.
 */

const DriftReport = require('../../models/DriftReport');
const Dataset = require('../../models/Dataset');
const OptimizationSuggestion = require('../../models/OptimizationSuggestion');

class DriftMonitoringService {
  /**
   * Retrieves drift summaries across datasets for an organization.
   */
  async getDriftOverview(organizationId = 'default_org') {
    const datasets = await Dataset.find({ organizationId }).select('_id name retentionType');
    const datasetIds = datasets.map(d => d._id);

    const reports = await DriftReport.find({ datasetId: { $in: datasetIds } })
      .sort('-createdAt')
      .populate('datasetId', 'name retentionType');

    // Group by dataset to find latest report per dataset
    const latestByDataset = {};
    for (const report of reports) {
      const dId = report.datasetId?._id?.toString();
      if (dId && !latestByDataset[dId]) {
        latestByDataset[dId] = report;
      }
    }

    const summaries = Object.values(latestByDataset).map(report => {
      const features = report.featureDrift || [];
      const highDriftFeatures = features.filter(f => f.driftSeverity === 'high');
      const mediumDriftFeatures = features.filter(f => f.driftSeverity === 'medium');

      return {
        datasetId: report.datasetId?._id,
        datasetName: report.datasetId?.name || 'Dataset',
        retentionType: report.datasetId?.retentionType || 'customer',
        reportId: report._id,
        evaluatedAt: report.createdAt,
        totalFeatures: report.summary?.totalFeatures || features.length,
        driftedFeatures: report.summary?.driftedFeatures || (highDriftFeatures.length + mediumDriftFeatures.length),
        overallSeverity: report.summary?.overallSeverity || (highDriftFeatures.length > 0 ? 'high' : mediumDriftFeatures.length > 0 ? 'medium' : 'none'),
        highDriftCount: highDriftFeatures.length,
        mediumDriftCount: mediumDriftFeatures.length,
        highDriftFeatures: highDriftFeatures.map(f => f.feature),
        targetDriftDetected: report.targetDrift?.driftDetected || false,
        requiresHumanReview: highDriftFeatures.length > 0 || (report.targetDrift?.driftDetected || false)
      };
    });

    return summaries;
  }

  /**
   * Retrieves detailed feature drift breakdown for a dataset.
   */
  async getDatasetDriftDetails(datasetId) {
    const report = await DriftReport.findOne({ datasetId }).sort('-createdAt')
      .populate('datasetId', 'name retentionType')
      .populate('referenceDatasetId', 'name');

    if (!report) {
      return {
        datasetId,
        hasReport: false,
        message: 'No drift reports generated for this dataset.'
      };
    }

    return {
      datasetId,
      hasReport: true,
      reportId: report._id,
      evaluatedAt: report.createdAt,
      datasetName: report.datasetId?.name,
      referenceDatasetName: report.referenceDatasetId?.name || 'Baseline',
      summary: report.summary,
      targetDrift: report.targetDrift,
      featureDrift: (report.featureDrift || []).map(f => ({
        feature: f.feature,
        driftDetected: f.driftDetected,
        driftSeverity: f.driftSeverity,
        psi: f.psi != null ? Math.round(f.psi * 1000) / 1000 : null,
        ksStatistic: f.ksStatistic != null ? Math.round(f.ksStatistic * 1000) / 1000 : null,
        ksPValue: f.ksPValue != null ? Math.round(f.ksPValue * 10000) / 10000 : null,
        jsDistance: f.jsDistance != null ? Math.round(f.jsDistance * 1000) / 1000 : null
      })),
      recommendations: report.recommendations || [],
      governanceNotice: 'Autonomous model retraining on drift detection is disabled by policy. Review required by Data Science team.'
    };
  }

  /**
   * Checks for severe drift and automatically creates an advisory OptimizationSuggestion
   * for the Human Review Center if one does not already exist.
   */
  async generateDriftSuggestionIfDetected(datasetId, organizationId = 'default_org') {
    const report = await DriftReport.findOne({ datasetId }).sort('-createdAt')
      .populate('datasetId', 'name retentionType');

    if (!report) return null;

    const highDriftFeatures = (report.featureDrift || []).filter(f => f.driftSeverity === 'high');
    if (highDriftFeatures.length === 0 && !report.targetDrift?.driftDetected) {
      return null;
    }

    // Check if an open suggestion already exists
    const existingSuggestion = await OptimizationSuggestion.findOne({
      organizationId,
      type: 'DRIFT_INVESTIGATION',
      status: { $in: ['NEW', 'UNDER_REVIEW'] },
      'evidence.datasetId': datasetId.toString()
    });

    if (existingSuggestion) {
      return existingSuggestion;
    }

    const featureNames = highDriftFeatures.map(f => f.feature);
    const suggestion = await OptimizationSuggestion.create({
      organizationId,
      type: 'DRIFT_INVESTIGATION',
      domain: report.datasetId?.retentionType || 'customer',
      title: `Statistical Drift Detected in ${report.datasetId?.name || 'Dataset'}`,
      description: `Significant distribution drift detected in ${featureNames.length} feature(s): ${featureNames.join(', ')}. Autonomous retraining is prohibited. Manual model inspection and data validation is recommended.`,
      evidence: {
        datasetId: datasetId.toString(),
        reportId: report._id.toString(),
        highDriftFeatures: featureNames,
        targetDrift: report.targetDrift
      },
      sampleSize: report.summary?.totalFeatures || 0,
      isLimitedSample: false,
      confidence: 0.95,
      risk: 'HIGH',
      status: 'NEW',
      recommendedNextStep: 'Inspect shifted feature distributions in Drift Detector before scheduling controlled offline model training.'
    });

    return suggestion;
  }
}

module.exports = new DriftMonitoringService();
