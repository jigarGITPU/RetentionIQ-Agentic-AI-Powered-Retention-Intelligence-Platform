/**
 * RetentionIQ Phase 7 — Intervention Effectiveness Service
 * ==========================================================
 * Computes factual, non-causal historical effectiveness analytics using real
 * Phase 6 InterventionOutcome, RetentionAction, and RetentionRecommendation data.
 *
 * Core Principles:
 *   - Zero Causal Overclaiming: "Observed retention rate following intervention".
 *   - Sample Size Safety: Enforces MIN_EFFECTIVENESS_SAMPLE = 30.
 *   - Marks analyses below threshold as LIMITED_SAMPLE with cautionary warnings.
 *   - Strict Tenant Isolation via organizationId.
 */

const InterventionOutcome = require('../../models/InterventionOutcome');
const RetentionAction = require('../../models/RetentionAction');
const RetentionRecommendation = require('../../models/RetentionRecommendation');

const MIN_EFFECTIVENESS_SAMPLE = parseInt(process.env.MIN_EFFECTIVENESS_SAMPLE || '30', 10);

class EffectivenessService {
  /**
   * Evaluates effectiveness by Action Type with sample size safety.
   */
  async getEffectivenessByAction(organizationId = 'default_org', domain = null) {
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

      return {
        actionType: row._id,
        sampleSize: row.totalInterventions,
        outcomesObserved: row.outcomesObserved,
        retainedCount: row.retainedCount,
        lostCount: row.lostCount,
        unknownCount: row.unknownCount,
        observingCount: row.observingCount,
        observedRetentionRate,
        avgCost,
        totalCost: row.totalCost,
        totalProtectedEstimate: row.totalProtected,
        totalRealizedValue: row.totalRealized,
        isLimitedSample,
        minimumSampleThreshold: MIN_EFFECTIVENESS_SAMPLE,
        sampleWarning: isLimitedSample ? 'Limited observations — interpret with caution.' : null,
        attributionNote: 'Observed retention rate following historical intervention.'
      };
    });
  }

  /**
   * Evaluates effectiveness by Risk Band (low, medium, high, critical).
   */
  async getEffectivenessByRiskBand(organizationId = 'default_org', domain = null) {
    const match = { organizationId };
    if (domain) match.retentionType = domain;

    const pipeline = [
      { $match: match },
      {
        $lookup: {
          from: 'retentionrecommendations',
          localField: 'recommendationId',
          foreignField: '_id',
          as: 'recDoc'
        }
      },
      { $unwind: { path: '$recDoc', preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: { $ifNull: ['$recDoc.riskTier', 'medium'] },
          totalInterventions: { $sum: 1 },
          outcomesObserved: { $sum: { $cond: [{ $ne: ['$status', 'OBSERVING'] }, 1, 0] } },
          retainedCount: { $sum: { $cond: [{ $eq: ['$status', 'SUCCESS'] }, 1, 0] } },
          lostCount: { $sum: { $cond: [{ $in: ['$status', ['CHURNED', 'LEFT']] }, 1, 0] } },
          totalCost: { $sum: { $ifNull: ['$interventionCost', 0] } },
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

      return {
        riskBand: row._id,
        sampleSize: row.totalInterventions,
        outcomesObserved: row.outcomesObserved,
        retainedCount: row.retainedCount,
        lostCount: row.lostCount,
        observedRetentionRate,
        totalCost: row.totalCost,
        totalProtectedEstimate: row.totalProtected,
        totalRealizedValue: row.totalRealized,
        isLimitedSample,
        minimumSampleThreshold: MIN_EFFECTIVENESS_SAMPLE,
        sampleWarning: isLimitedSample ? 'Limited observations — interpret with caution.' : null
      };
    });
  }

  /**
   * Evaluates effectiveness by Customer or Employee Segment.
   */
  async getEffectivenessBySegment(organizationId = 'default_org', domain = null) {
    const match = { organizationId };
    if (domain) match.retentionType = domain;

    const pipeline = [
      { $match: match },
      {
        $lookup: {
          from: 'retentionrecommendations',
          localField: 'recommendationId',
          foreignField: '_id',
          as: 'recDoc'
        }
      },
      { $unwind: { path: '$recDoc', preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: {
            segmentId: { $ifNull: ['$recDoc.segmentId', 0] },
            segmentLabel: { $ifNull: ['$recDoc.segmentLabel', 'General Segment'] }
          },
          totalInterventions: { $sum: 1 },
          outcomesObserved: { $sum: { $cond: [{ $ne: ['$status', 'OBSERVING'] }, 1, 0] } },
          retainedCount: { $sum: { $cond: [{ $eq: ['$status', 'SUCCESS'] }, 1, 0] } },
          lostCount: { $sum: { $cond: [{ $in: ['$status', ['CHURNED', 'LEFT']] }, 1, 0] } },
          totalCost: { $sum: { $ifNull: ['$interventionCost', 0] } },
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

      return {
        segmentId: row._id.segmentId,
        segmentLabel: row._id.segmentLabel,
        sampleSize: row.totalInterventions,
        outcomesObserved: row.outcomesObserved,
        retainedCount: row.retainedCount,
        lostCount: row.lostCount,
        observedRetentionRate,
        totalCost: row.totalCost,
        totalProtectedEstimate: row.totalProtected,
        totalRealizedValue: row.totalRealized,
        isLimitedSample,
        minimumSampleThreshold: MIN_EFFECTIVENESS_SAMPLE,
        sampleWarning: isLimitedSample ? 'Limited observations — interpret with caution.' : null
      };
    });
  }
}

module.exports = new EffectivenessService();
