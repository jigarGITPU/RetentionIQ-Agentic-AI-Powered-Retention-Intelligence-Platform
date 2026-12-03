/**
 * RetentionIQ Phase 6 — Outcome Service
 * =====================================
 * Core engine managing the intervention outcome lifecycle, observation windows,
 * ROI calculations, and feedback generation.
 *
 * Core Principles:
 *   - 100% Real Database Metrics: No mock ROI, no mock revenue, no fabricated outcomes.
 *   - Zero Causal Overclaiming: "Observed outcome following intervention".
 *   - Strict Tenant Isolation & Multi-Tenancy via organizationId.
 *   - Role-Based Privacy: Employee outcomes strictly require HR authorization.
 *   - Resilient & Idempotent: Prevents duplicate records across the lifecycle.
 */

const mongoose = require('mongoose');
const InterventionOutcome = require('../../models/InterventionOutcome');
const RetentionFeedback = require('../../models/RetentionFeedback');
const RetentionAction = require('../../models/RetentionAction');
const RetentionRecommendation = require('../../models/RetentionRecommendation');
const Dataset = require('../../models/Dataset');
const roiService = require('./roiService');

class OutcomeService {
  /**
   * Helper to verify employee privacy authorization.
   */
  verifyEmployeeAccess(domain, user) {
    if (domain === 'employee' && user) {
      const allowedRoles = ['admin', 'hr_admin', 'hr_specialist'];
      if (!allowedRoles.includes(user.role)) {
        const error = new Error('Unauthorized: Employee outcome records require HR authorization.');
        error.statusCode = 403;
        throw error;
      }
    }
  }

  /**
   * Automatically creates an InterventionOutcome record when an intervention action is executed.
   * Strictly idempotent: uses existing outcome if already created for this retentionActionId.
   *
   * @param {object} action - RetentionAction document
   * @param {object} [context={}] - Additional context (recommendation, entityData, cost, value)
   * @param {object} [actingUser={}] - User initiating or system actor
   * @returns {Promise<object>} InterventionOutcome document
   */
  async createOutcomeForAction(action, context = {}, actingUser = {}) {
    if (!action || !action._id) {
      throw new Error('Valid RetentionAction is required to initialize an InterventionOutcome.');
    }

    // 1. Idempotency Check
    const existing = await InterventionOutcome.findOne({ retentionActionId: action._id });
    if (existing) {
      return existing;
    }

    const domain = action.domain || context.domain || 'customer';
    const orgId = action.organizationId || context.organizationId || actingUser.organizationId || 'default_org';

    // 2. Observation Window Calculation
    const windowDays = context.observationWindowDays || (domain === 'employee' ? 60 : 30);
    const actionExecutedAt = action.executedAt || action.createdAt || new Date();
    const observationStartAt = new Date(actionExecutedAt);
    const observationEndAt = new Date(observationStartAt.getTime() + windowDays * 24 * 60 * 60 * 1000);

    // 3. Resolve Costs and Value Basis (genuine fields only)
    let interventionCost = null;
    let costSource = 'UNKNOWN';
    if (action.cost !== undefined && action.cost !== null && !isNaN(Number(action.cost))) {
      interventionCost = Number(action.cost);
      costSource = action.costSource || 'ACTUAL';
    } else if (context.cost !== undefined && context.cost !== null && !isNaN(Number(context.cost))) {
      interventionCost = Number(context.cost);
      costSource = context.costSource || 'ACTUAL';
    } else if (context.estimatedCost !== undefined && context.estimatedCost !== null && !isNaN(Number(context.estimatedCost))) {
      interventionCost = Number(context.estimatedCost);
      costSource = 'MODEL_ESTIMATE';
    }

    let annualValue = null;
    if (action.value !== undefined && action.value !== null && !isNaN(Number(action.value))) {
      annualValue = Number(action.value);
    } else if (context.customerValue !== undefined && context.customerValue !== null && !isNaN(Number(context.customerValue))) {
      annualValue = Number(context.customerValue);
    } else if (context.annualValue !== undefined && context.annualValue !== null && !isNaN(Number(context.annualValue))) {
      annualValue = Number(context.annualValue);
    }

    // 4. Calculate Initial Estimated Protected Value & ROI if inputs exist
    let protectedValueEstimate = null;
    let roi = null;
    let roiType = 'UNAVAILABLE';
    let roiUnavailableReason = 'INSUFFICIENT_OUTCOME_DATA';
    let isEstimated = true;
    let calculatedAt = null;

    if (annualValue && context.churnProbability !== undefined && context.postProbability !== undefined) {
      const protectedCalc = roiService.calculateProtectedValue({
        annualValue,
        baselineProbability: 1 - context.churnProbability,
        postInterventionProbability: 1 - context.postProbability
      });
      protectedValueEstimate = protectedCalc.protectedValue;
    }

    if (interventionCost !== null && interventionCost > 0 && protectedValueEstimate !== null) {
      const roiCalc = roiService.calculateROI({
        value: protectedValueEstimate,
        cost: interventionCost,
        isRealized: false
      });
      roi = roiCalc.roi;
      roiType = roiCalc.roiType;
      roiUnavailableReason = roiCalc.unavailableReason;
      calculatedAt = roiCalc.calculatedAt;
    } else if (interventionCost === null || interventionCost <= 0) {
      roiUnavailableReason = 'INSUFFICIENT_COST_DATA';
    } else if (protectedValueEstimate === null) {
      roiUnavailableReason = 'INSUFFICIENT_VALUE_DATA';
    }

    // 5. Create InterventionOutcome
    const outcome = await InterventionOutcome.create({
      organizationId: orgId,
      datasetId: action.datasetId,
      entityId: String(action.entityId),
      retentionType: domain,
      retentionActionId: action._id,
      automationExecutionId: action.automationExecutionId || context.automationExecutionId,
      recommendationId: action.recommendationId || context.recommendationId,
      approvalRequestId: action.approvalRequestId || context.approvalRequestId,
      agentRunId: context.agentRunId,
      riskReportId: context.riskReportId,
      status: 'OBSERVING',
      outcomeType: 'UNKNOWN',
      actionExecutedAt,
      observationWindowDays: windowDays,
      observationStartAt,
      observationEndAt,
      interventionCost,
      costSource,
      annualValue,
      customerValue: annualValue,
      protectedValueEstimate,
      currency: context.currency || 'USD',
      roi,
      roiType,
      isEstimated,
      valueBasis: protectedValueEstimate,
      costBasis: interventionCost,
      calculatedAt,
      roiUnavailableReason,
      outcomeSource: context.outcomeSource || 'SYSTEM_EVENT',
      notes: context.notes || 'Outcome observation initiated post-intervention.',
      createdBy: actingUser._id || action.userId
    });

    // 6. Link back to RetentionAction
    action.interventionOutcomeId = outcome._id;
    if (interventionCost !== null && !action.cost) action.cost = interventionCost;
    if (annualValue !== null && !action.value) action.value = annualValue;
    await action.save();

    return outcome;
  }

  /**
   * Records an observed outcome for an entity intervention with real data.
   *
   * @param {string} outcomeId
   * @param {object} observationData
   * @param {object} actingUser
   * @returns {Promise<object>} Updated InterventionOutcome
   */
  async recordOutcomeObservation(outcomeId, observationData = {}, actingUser = {}) {
    const outcome = await InterventionOutcome.findById(outcomeId);
    if (!outcome) {
      const err = new Error(`InterventionOutcome #${outcomeId} not found.`);
      err.statusCode = 404;
      throw err;
    }

    this.verifyEmployeeAccess(outcome.retentionType, actingUser);

    const {
      retained,
      churned,
      renewalCompleted,
      renewalCancelled,
      stayed,
      left,
      realizedRevenue,
      realizedValue,
      outcomeSource = 'MANUAL',
      sourceReference = '',
      notes = '',
      confidence = null
    } = observationData;

    // Apply Domain State
    if (outcome.retentionType === 'customer') {
      if (retained !== undefined) outcome.retained = Boolean(retained);
      if (churned !== undefined) outcome.churned = Boolean(churned);
      if (renewalCompleted !== undefined) outcome.renewalCompleted = Boolean(renewalCompleted);
      if (renewalCancelled !== undefined) outcome.renewalCancelled = Boolean(renewalCancelled);

      if (outcome.retained || outcome.renewalCompleted) {
        outcome.status = 'SUCCESS';
        outcome.outcomeType = outcome.renewalCompleted ? 'RENEWAL_COMPLETED' : 'ACTIVE_RETAINED';
        outcome.retentionObservedAt = new Date();
      } else if (outcome.churned || outcome.renewalCancelled) {
        outcome.status = 'CHURNED';
        outcome.outcomeType = outcome.renewalCancelled ? 'RENEWAL_CANCELLED' : 'CHURNED';
        outcome.churnObservedAt = new Date();
      } else {
        outcome.status = 'PARTIAL';
        outcome.outcomeType = 'NO_CHANGE';
      }
    } else if (outcome.retentionType === 'employee') {
      if (stayed !== undefined) outcome.stayed = Boolean(stayed);
      if (left !== undefined) outcome.left = Boolean(left);

      if (outcome.stayed) {
        outcome.status = 'SUCCESS';
        outcome.retentionObservedAt = new Date();
      } else if (outcome.left) {
        outcome.status = 'LEFT';
        outcome.attritionObservedAt = new Date();
      } else {
        outcome.status = 'PARTIAL';
      }
    }

    outcome.outcomeObservedAt = new Date();
    outcome.outcomeSource = outcomeSource;
    if (sourceReference) outcome.sourceReference = sourceReference;
    if (notes) outcome.notes = `${outcome.notes}\n[Observation]: ${notes}`.trim();
    if (confidence !== null && !isNaN(Number(confidence))) {
      outcome.confidence = Math.max(0, Math.min(1, Number(confidence)));
    }
    outcome.updatedBy = actingUser._id;

    // Realized Revenue / Value
    if (realizedRevenue !== undefined && realizedRevenue !== null && !isNaN(Number(realizedRevenue))) {
      outcome.realizedRevenue = Number(realizedRevenue);
      outcome.realizedValue = Number(realizedRevenue);
    } else if (realizedValue !== undefined && realizedValue !== null && !isNaN(Number(realizedValue))) {
      outcome.realizedValue = Number(realizedValue);
      outcome.realizedRevenue = Number(realizedValue);
    }

    // Recalculate ROI: if realizedValue is available and cost exists, compute REALIZED_ROI
    const cost = outcome.interventionCost;
    if (outcome.realizedValue !== null && cost !== null && cost > 0) {
      const roiCalc = roiService.calculateROI({
        value: outcome.realizedValue,
        cost,
        isRealized: true
      });
      outcome.roi = roiCalc.roi;
      outcome.roiType = roiCalc.roiType;
      outcome.isEstimated = false;
      outcome.valueBasis = outcome.realizedValue;
      outcome.costBasis = cost;
      outcome.calculatedAt = roiCalc.calculatedAt;
      outcome.roiUnavailableReason = roiCalc.unavailableReason;
    }

    await outcome.save();

    // Synchronize linked RetentionAction
    const action = await RetentionAction.findById(outcome.retentionActionId);
    if (action) {
      if (outcome.status === 'SUCCESS') {
        action.status = 'retained';
        action.outcome = 'retained';
      } else if (outcome.status === 'CHURNED' || outcome.status === 'LEFT') {
        action.status = 'churned';
        action.outcome = 'churned';
      }
      action.outcomeDate = outcome.outcomeObservedAt;
      action.outcomeNotes = notes || `Outcome observed: ${outcome.status}`;
      await action.save();
    }

    // Generate RetentionFeedback
    await this.generateFeedbackFromOutcome(outcome);

    return outcome;
  }

  /**
   * Generates a persistent feedback record reflecting observed outcome signals.
   *
   * @param {object} outcome - InterventionOutcome document
   * @returns {Promise<object>} RetentionFeedback document
   */
  async generateFeedbackFromOutcome(outcome) {
    if (!outcome || !outcome._id) return null;

    let feedbackType = 'UNSPECIFIED';
    let effectivenessSignal = 'INCONCLUSIVE';

    if (outcome.status === 'SUCCESS') {
      feedbackType = outcome.retentionType === 'employee' ? 'STAYED' : 'RETAINED';
      effectivenessSignal = 'EFFECTIVE';
    } else if (outcome.status === 'CHURNED') {
      feedbackType = 'CHURNED';
      effectivenessSignal = 'INEFFECTIVE';
    } else if (outcome.status === 'LEFT') {
      feedbackType = 'LEFT';
      effectivenessSignal = 'INEFFECTIVE';
    } else if (outcome.status === 'NO_EFFECT') {
      feedbackType = 'NO_EFFECT';
      effectivenessSignal = 'INEFFECTIVE';
    }

    let feedback = await RetentionFeedback.findOne({ interventionOutcomeId: outcome._id });
    if (!feedback) {
      feedback = new RetentionFeedback({
        organizationId: outcome.organizationId,
        datasetId: outcome.datasetId,
        entityId: outcome.entityId,
        retentionType: outcome.retentionType,
        recommendationId: outcome.recommendationId,
        retentionActionId: outcome.retentionActionId,
        interventionOutcomeId: outcome._id,
        automationExecutionId: outcome.automationExecutionId,
        feedbackType,
        feedbackValue: outcome.roi !== null ? { roi: outcome.roi, roiType: outcome.roiType } : null,
        feedbackSource: 'OUTCOME_OBSERVATION',
        effectivenessSignal,
        notes: `Signal generated from outcome status: ${outcome.status}`
      });
    } else {
      feedback.feedbackType = feedbackType;
      feedback.effectivenessSignal = effectivenessSignal;
      feedback.feedbackValue = outcome.roi !== null ? { roi: outcome.roi, roiType: outcome.roiType } : null;
    }

    await feedback.save();
    return feedback;
  }

  /**
   * Aggregates high-level outcome analytics for the organization/tenant.
   * Zero fabricated numbers: derived strictly from database counts and sums.
   */
  async getOutcomeAnalytics(organizationId = 'default_org', domain = null) {
    const filter = { organizationId };
    if (domain) filter.retentionType = domain;

    const totalInterventions = await InterventionOutcome.countDocuments(filter);
    const observingCount = await InterventionOutcome.countDocuments({ ...filter, status: 'OBSERVING' });
    const successCount = await InterventionOutcome.countDocuments({ ...filter, status: 'SUCCESS' });
    const churnedCount = await InterventionOutcome.countDocuments({ ...filter, status: 'CHURNED' });
    const leftCount = await InterventionOutcome.countDocuments({ ...filter, status: 'LEFT' });
    const unknownCount = await InterventionOutcome.countDocuments({ ...filter, status: 'UNKNOWN' });
    const partialCount = await InterventionOutcome.countDocuments({ ...filter, status: 'PARTIAL' });

    const observedCount = totalInterventions - observingCount;
    const totalRetained = successCount; // includes customer retained + employee stayed
    const totalLost = churnedCount + leftCount;

    // Factual retention rate among observed entities (prevent division by zero)
    const retentionRate = observedCount > 0 ? Math.round((totalRetained / observedCount) * 100) : null;

    // Aggregate Economic Impact
    const economicAgg = await InterventionOutcome.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          totalCost: { $sum: { $ifNull: ['$interventionCost', 0] } },
          costCount: { $sum: { $cond: [{ $ne: ['$interventionCost', null] }, 1, 0] } },
          totalProtectedEstimate: { $sum: { $ifNull: ['$protectedValueEstimate', 0] } },
          protectedCount: { $sum: { $cond: [{ $ne: ['$protectedValueEstimate', null] }, 1, 0] } },
          totalRealizedValue: { $sum: { $ifNull: ['$realizedValue', 0] } },
          realizedCount: { $sum: { $cond: [{ $ne: ['$realizedValue', null] }, 1, 0] } }
        }
      }
    ]);

    const econ = economicAgg[0] || {
      totalCost: 0,
      costCount: 0,
      totalProtectedEstimate: 0,
      protectedCount: 0,
      totalRealizedValue: 0,
      realizedCount: 0
    };

    const avgInterventionCost = econ.costCount > 0 ? Math.round((econ.totalCost / econ.costCount) * 100) / 100 : null;

    // Overall Estimated ROI
    let overallEstimatedRoi = null;
    if (econ.totalCost > 0 && econ.protectedCount > 0) {
      overallEstimatedRoi = Math.round(((econ.totalProtectedEstimate - econ.totalCost) / econ.totalCost) * 100 * 100) / 100;
    }

    // Overall Realized ROI
    let overallRealizedRoi = null;
    if (econ.totalCost > 0 && econ.realizedCount > 0) {
      overallRealizedRoi = Math.round(((econ.totalRealizedValue - econ.totalCost) / econ.totalCost) * 100 * 100) / 100;
    }

    return {
      totalInterventions,
      observingCount,
      observedCount,
      successCount,
      churnedCount,
      leftCount,
      unknownCount,
      partialCount,
      totalRetained,
      totalLost,
      retentionRate,
      economicImpact: {
        totalCost: econ.totalCost,
        costRecordedCount: econ.costCount,
        avgInterventionCost,
        totalProtectedEstimate: econ.totalProtectedEstimate,
        protectedRecordedCount: econ.protectedCount,
        totalRealizedValue: econ.totalRealizedValue,
        realizedRecordedCount: econ.realizedCount,
        overallEstimatedRoi,
        overallRealizedRoi,
        estimatedRoiAvailable: overallEstimatedRoi !== null,
        realizedRoiAvailable: overallRealizedRoi !== null
      }
    };
  }

  /**
   * Computes factual observed effectiveness per intervention action type.
   */
  async getActionEffectiveness(organizationId = 'default_org', domain = null) {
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
          _id: { $ifNull: ['$actionDoc.actionType', 'unknown_action'] },
          total: { $sum: 1 },
          success: { $sum: { $cond: [{ $eq: ['$status', 'SUCCESS'] }, 1, 0] } },
          churned: { $sum: { $cond: [{ $in: ['$status', ['CHURNED', 'LEFT']] }, 1, 0] } },
          observing: { $sum: { $cond: [{ $eq: ['$status', 'OBSERVING'] }, 1, 0] } },
          totalCost: { $sum: { $ifNull: ['$interventionCost', 0] } },
          costCount: { $sum: { $cond: [{ $ne: ['$interventionCost', null] }, 1, 0] } },
          totalProtected: { $sum: { $ifNull: ['$protectedValueEstimate', 0] } },
          totalRealized: { $sum: { $ifNull: ['$realizedValue', 0] } }
        }
      },
      {
        $project: {
          actionType: '$_id',
          total: 1,
          success: 1,
          churned: 1,
          observing: 1,
          avgCost: {
            $cond: [{ $gt: ['$costCount', 0] }, { $round: [{ $divide: ['$totalCost', '$costCount'] }, 2] }, null]
          },
          totalProtected: 1,
          totalRealized: 1,
          retentionRate: {
            $cond: [
              { $gt: [{ $add: ['$success', '$churned'] }, 0] },
              { $round: [{ $multiply: [{ $divide: ['$success', { $add: ['$success', '$churned'] }] }, 100] }, 1] },
              null
            ]
          }
        }
      },
      { $sort: { total: -1 } }
    ];

    return InterventionOutcome.aggregate(pipeline);
  }

  /**
   * Computes factual observed statistics grouped by recommendation type.
   */
  async getRecommendationEffectiveness(organizationId = 'default_org', domain = null) {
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
          _id: { $ifNull: ['$recDoc.primaryRecommendation.type', 'GENERAL_RETENTION'] },
          totalGenerated: { $sum: 1 },
          success: { $sum: { $cond: [{ $eq: ['$status', 'SUCCESS'] }, 1, 0] } },
          churned: { $sum: { $cond: [{ $in: ['$status', ['CHURNED', 'LEFT']] }, 1, 0] } },
          observing: { $sum: { $cond: [{ $eq: ['$status', 'OBSERVING'] }, 1, 0] } },
          totalProtected: { $sum: { $ifNull: ['$protectedValueEstimate', 0] } },
          totalRealized: { $sum: { $ifNull: ['$realizedValue', 0] } }
        }
      },
      {
        $project: {
          recommendationType: '$_id',
          totalGenerated: 1,
          success: 1,
          churned: 1,
          observing: 1,
          totalProtected: 1,
          totalRealized: 1,
          retentionRate: {
            $cond: [
              { $gt: [{ $add: ['$success', '$churned'] }, 0] },
              { $round: [{ $multiply: [{ $divide: ['$success', { $add: ['$success', '$churned'] }] }, 100] }, 1] },
              null
            ]
          }
        }
      },
      { $sort: { totalGenerated: -1 } }
    ];

    return InterventionOutcome.aggregate(pipeline);
  }
}

module.exports = new OutcomeService();
