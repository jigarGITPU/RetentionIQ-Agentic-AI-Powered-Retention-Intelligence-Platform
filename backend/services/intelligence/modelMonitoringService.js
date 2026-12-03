/**
 * RetentionIQ Phase 7 — Model Monitoring Service
 * ================================================
 * Governs model lineage tracking, champion vs candidate offline comparison,
 * and rollback target identification.
 *
 * Strict Architectural Guardrail:
 *   - Offline comparison ONLY.
 *   - NEVER autonomous model deployment or retraining.
 *   - All transitions require explicit human operator approval.
 */

const EvaluationReport = require('../../models/EvaluationReport');
const Dataset = require('../../models/Dataset');

class ModelMonitoringService {
  /**
   * Retrieves model lineage across historical evaluations for the organization.
   */
  async getModelLineage(organizationId = 'default_org', datasetId = null) {
    const datasetQuery = { organizationId };
    if (datasetId) datasetQuery._id = datasetId;

    const datasets = await Dataset.find(datasetQuery).select('_id name retentionType rowCount createdAt');
    const datasetIds = datasets.map(d => d._id);

    const reports = await EvaluationReport.find({ datasetId: { $in: datasetIds } })
      .sort('-createdAt')
      .populate('datasetId', 'name retentionType rowCount')
      .populate('userId', 'fullName email');

    return reports.map(report => ({
      evaluationId: report._id,
      datasetId: report.datasetId?._id,
      datasetName: report.datasetId?.name || 'Dataset',
      retentionType: report.retentionType || report.datasetId?.retentionType || 'customer',
      bestModelName: report.bestModel?.name || report.summary?.bestModelName || 'Unknown',
      bestModelReason: report.bestModel?.reason || 'Highest validation score',
      evaluatedAt: report.createdAt,
      evaluatedBy: report.userId?.fullName || 'System',
      modelsEvaluated: (report.models || []).map(m => ({
        name: m.name,
        accuracy: m.accuracy,
        precision: m.precision,
        recall: m.recall,
        f1Score: m.f1Score,
        rocAuc: m.rocAuc,
        trainingTimeMs: m.trainingTimeMs,
        predictionTimeMs: m.predictionTimeMs
      }))
    }));
  }

  /**
   * Performs an offline side-by-side comparison between current champion and a candidate model.
   * STRICT GUARDRAIL: Returns evaluation recommendation only. Does NOT modify production model.
   */
  async compareChampionVsCandidate(datasetId, candidateModelName = null) {
    const report = await EvaluationReport.findOne({ datasetId }).sort('-createdAt');
    if (!report || !report.models || report.models.length === 0) {
      return null;
    }

    const championName = report.bestModel?.name || report.summary?.bestModelName || report.models[0].name;
    const championModel = report.models.find(m => m.name === championName) || report.models[0];

    // Find candidate model
    let candidateModel;
    if (candidateModelName) {
      candidateModel = report.models.find(m => m.name === candidateModelName);
      if (!candidateModel) {
        throw new Error(`Candidate model "${candidateModelName}" not found in evaluation.`);
      }
    } else {
      // Pick next best model by f1Score
      candidateModel = report.models.find(m => m.name !== championModel.name) || championModel;
    }

    // Compute metric deltas
    const delta = {
      accuracy: Math.round(((candidateModel.accuracy || 0) - (championModel.accuracy || 0)) * 1000) / 1000,
      precision: Math.round(((candidateModel.precision || 0) - (championModel.precision || 0)) * 1000) / 1000,
      recall: Math.round(((candidateModel.recall || 0) - (championModel.recall || 0)) * 1000) / 1000,
      f1Score: Math.round(((candidateModel.f1Score || 0) - (championModel.f1Score || 0)) * 1000) / 1000,
      rocAuc: Math.round(((candidateModel.rocAuc || 0) - (championModel.rocAuc || 0)) * 1000) / 1000
    };

    let comparisonVerdict = 'EQUIVALENT';
    if (delta.f1Score > 0.02 || delta.recall > 0.03) {
      comparisonVerdict = 'CANDIDATE_BETTER';
    } else if (delta.f1Score < -0.02 || delta.recall < -0.03) {
      comparisonVerdict = 'CHAMPION_SUPERIOR';
    }

    return {
      datasetId,
      evaluationId: report._id,
      champion: {
        name: championModel.name,
        accuracy: championModel.accuracy,
        precision: championModel.precision,
        recall: championModel.recall,
        f1Score: championModel.f1Score,
        rocAuc: championModel.rocAuc,
        isChampion: true
      },
      candidate: {
        name: candidateModel.name,
        accuracy: candidateModel.accuracy,
        precision: candidateModel.precision,
        recall: candidateModel.recall,
        f1Score: candidateModel.f1Score,
        rocAuc: candidateModel.rocAuc,
        isChampion: false
      },
      delta,
      verdict: comparisonVerdict,
      autonomousDeploymentAllowed: false,
      governanceNotice: 'Autonomous model deployment is strictly prohibited. Any champion replacement requires Human Review Center approval.',
      recommendedAction: comparisonVerdict === 'CANDIDATE_BETTER'
        ? `Submit candidate model "${candidateModel.name}" to the Human Review Center for manual validation and promotion review.`
        : `Maintain current champion "${championModel.name}". Candidate does not demonstrate significant offline improvement.`
    };
  }

  /**
   * Identifies historical models eligible as safe rollback targets.
   */
  async getRollbackTargets(datasetId) {
    const reports = await EvaluationReport.find({ datasetId })
      .sort('-createdAt')
      .limit(10)
      .populate('userId', 'fullName');

    if (!reports.length) return [];

    return reports.map((r, idx) => ({
      evaluationId: r._id,
      evaluatedAt: r.createdAt,
      evaluatedBy: r.userId?.fullName || 'System',
      isCurrentChampion: idx === 0,
      bestModel: r.bestModel?.name || r.summary?.bestModelName || 'Unknown',
      bestF1Score: r.summary?.bestF1Score,
      modelsCount: r.models?.length || 0,
      rollbackSafe: true,
      notes: idx === 0 ? 'Current active champion' : `Historical checkpoint #${idx}`
    }));
  }
}

module.exports = new ModelMonitoringService();
