/**
 * RetentionIQ Phase 7 — Strategy Analysis Service
 * =================================================
 * Comparative analysis of intervention strategies without subjective "best" rankings.
 * All metrics are strictly computed from real observed outcomes.
 *
 * Core Governance:
 *   - No causal overclaiming: "Observed retention rate following intervention".
 *   - Enforces MIN_EFFECTIVENESS_SAMPLE (default 30) for statistical safety.
 *   - Transparent cost-efficiency calculations (cost per retained entity, realized value).
 *   - Strict multi-tenant isolation via organizationId.
 */

const InterventionOutcome = require('../../models/InterventionOutcome');
const RetentionAction = require('../../models/RetentionAction');

const MIN_EFFECTIVENESS_SAMPLE = parseInt(process.env.MIN_EFFECTIVENESS_SAMPLE || '30', 10);

class StrategyAnalysisService {
  /**
   * Comparative analysis across all distinct action types / strategies.
   */
  async getStrategyComparison(organizationId = 'default_org', domain = null) {
    const match = { organizationId };
    if (domain) match.retentionType = domain;

    const pipeline = [
      { $match: match },
      {
        $lookup: {
          from: 'retentionactions',
          localField: 'retentionActionId',
          foreignField: '_id',
          as: 'actionDoc'
        }
      },
      { $unwind: { path: '$actionDoc', preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: { $ifNull: ['$actionDoc.actionType', 'general_intervention'] },
          totalInterventions: { $sum: 1 },
          outcomesObserved: { $sum: { $cond: [{ $ne: ['$status', 'OBSERVING'] }, 1, 0] } },
          retainedCount: { $sum: { $cond: [{ $eq: ['$status', 'SUCCESS'] }, 1, 0] } },
          lostCount: { $sum: { $cond: [{ $in: ['$status', ['CHURNED', 'LEFT']] }, 1, 0] } },
          unknownCount: { $sum: { $cond: [{ $eq: ['$status', 'UNKNOWN'] }, 1, 0] } },
          observingCount: { $sum: { $cond: [{ $eq: ['$status', 'OBSERVING'] }, 1, 0] } },
          totalCost: { $sum: { $ifNull: ['$interventionCost', 0] } },
          costRecordedCount: { $sum: { $cond: [{ $ne: ['$interventionCost', null] }, 1, 0] } },
          totalProtected: { $sum: { $ifNull: ['$protectedValueEstimate', 0] } },
          totalRealized: { $sum: { $ifNull: ['$realizedValue', 0] } }
        }
      },
      { $sort: { totalInterventions: -1 } }
    ];

    const results = await InterventionOutcome.aggregate(pipeline);

    return results.map(row => {
      const isLimitedSample = row.outcomesObserved < MIN_EFFECTIVENESS_SAMPLE;
      const observedTotal = row.retainedCount + row.lostCount;
      const observedRetentionRate = observedTotal > 0
        ? Math.round((row.retainedCount / observedTotal) * 100 * 10) / 10
        : null;

      const avgCost = row.costRecordedCount > 0
        ? Math.round((row.totalCost / row.costRecordedCount) * 100) / 100
        : null;

      const costPerRetainedEntity = (row.retainedCount > 0 && row.totalCost > 0)
        ? Math.round((row.totalCost / row.retainedCount) * 100) / 100
        : null;

      const realizedPerCostRatio = (row.totalCost > 0 && row.totalRealized > 0)
        ? Math.round((row.totalRealized / row.totalCost) * 100) / 100
        : null;

      return {
        strategy: row._id,
        sampleSize: row.totalInterventions,
        outcomesObserved: row.outcomesObserved,
        retainedCount: row.retainedCount,
        lostCount: row.lostCount,
        unknownCount: row.unknownCount,
        observingCount: row.observingCount,
        observedRetentionRate,
        avgCost,
        totalCost: row.totalCost,
        costPerRetainedEntity,
        totalProtectedEstimate: row.totalProtected,
        totalRealizedValue: row.totalRealized,
        realizedPerCostRatio,
        isLimitedSample,
        minimumSampleThreshold: MIN_EFFECTIVENESS_SAMPLE,
        sampleWarning: isLimitedSample ? 'Limited observations — interpret with caution.' : null,
        attributionNote: 'Observed retention rate following historical intervention.'
      };
    });
  }

  /**
   * Comparative strategy breakdown across risk tiers.
   */
  async getStrategyByRiskMatrix(organizationId = 'default_org', domain = null) {
    const match = { organizationId };
    if (domain) match.retentionType = domain;

    const pipeline = [
      { $match: match },
      {
        $lookup: {
          from: 'retentionactions',
          localField: 'retentionActionId',
          foreignField: '_id',
          as: 'actionDoc'
        }
      },
      { $unwind: { path: '$actionDoc', preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: {
            strategy: { $ifNull: ['$actionDoc.actionType', 'general_intervention'] },
            riskTier: { $ifNull: ['$riskTierAtIntervention', 'UNKNOWN'] }
          },
          totalInterventions: { $sum: 1 },
          outcomesObserved: { $sum: { $cond: [{ $ne: ['$status', 'OBSERVING'] }, 1, 0] } },
          retainedCount: { $sum: { $cond: [{ $eq: ['$status', 'SUCCESS'] }, 1, 0] } },
          lostCount: { $sum: { $cond: [{ $in: ['$status', ['CHURNED', 'LEFT']] }, 1, 0] } }
        }
      },
      { $sort: { '_id.strategy': 1, '_id.riskTier': 1 } }
    ];

    const results = await InterventionOutcome.aggregate(pipeline);

    return results.map(row => {
      const observedTotal = row.retainedCount + row.lostCount;
      const observedRetentionRate = observedTotal > 0
        ? Math.round((row.retainedCount / observedTotal) * 100 * 10) / 10
        : null;

      const isLimitedSample = row.outcomesObserved < MIN_EFFECTIVENESS_SAMPLE;

      return {
        strategy: row._id.strategy,
        riskTier: row._id.riskTier,
        sampleSize: row.totalInterventions,
        outcomesObserved: row.outcomesObserved,
        retainedCount: row.retainedCount,
        lostCount: row.lostCount,
        observedRetentionRate,
        isLimitedSample,
        minimumSampleThreshold: MIN_EFFECTIVENESS_SAMPLE,
        attributionNote: 'Observed retention rate following historical intervention.'
      };
    });
  }
}

module.exports = new StrategyAnalysisService();
