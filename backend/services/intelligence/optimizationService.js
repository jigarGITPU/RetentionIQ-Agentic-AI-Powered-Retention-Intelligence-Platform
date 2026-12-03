/**
 * RetentionIQ Phase 7 — Optimization Service
 * ============================================
 * Synthesizes evidence across effectiveness, drift, model monitoring,
 * and cost metrics to produce evidence-backed OptimizationSuggestions.
 *
 * Core Principles:
 *   - Human-in-the-Loop Review Center.
 *   - NO autonomous policy modification or production retraining.
 *   - Transparent confidence scores, sample sizes, and traceable evidence.
 */

const OptimizationSuggestion = require('../../models/OptimizationSuggestion');
const ActivityLog = require('../../models/ActivityLog');
const User = require('../../models/User');
const effectivenessService = require('./effectivenessService');
const strategyAnalysisService = require('./strategyAnalysisService');
const driftMonitoringService = require('./driftMonitoringService');
const modelMonitoringService = require('./modelMonitoringService');
const Dataset = require('../../models/Dataset');

const MIN_EFFECTIVENESS_SAMPLE = parseInt(process.env.MIN_EFFECTIVENESS_SAMPLE || '30', 10);

class OptimizationService {
  /**
   * Scans system evidence and generates pending optimization suggestions for Human Review.
   */
  async scanAndGenerateSuggestions(organizationId = 'default_org', domain = null) {
    const generated = [];

    // 1. Scan Strategy & Effectiveness Evidence
    const strategies = await strategyAnalysisService.getStrategyComparison(organizationId, domain);

    for (const strat of strategies) {
      // Rule A: Low observed retention on significant sample
      if (!strat.isLimitedSample && strat.observedRetentionRate !== null && strat.observedRetentionRate < 35) {
        const existing = await OptimizationSuggestion.findOne({
          organizationId,
          type: 'STRATEGY_REVIEW',
          status: { $in: ['NEW', 'UNDER_REVIEW'] },
          'evidence.strategy': strat.strategy
        });

        if (!existing) {
          const sugg = await OptimizationSuggestion.create({
            organizationId,
            type: 'STRATEGY_REVIEW',
            domain: domain || 'customer',
            title: `Review Strategy: "${strat.strategy}" Yielding Low Retention`,
            description: `Intervention strategy "${strat.strategy}" shows an observed retention rate of only ${strat.observedRetentionRate}% across ${strat.sampleSize} recorded interventions. Human review of intervention playbook recommended.`,
            evidence: {
              strategy: strat.strategy,
              sampleSize: strat.sampleSize,
              outcomesObserved: strat.outcomesObserved,
              observedRetentionRate: strat.observedRetentionRate,
              costPerRetainedEntity: strat.costPerRetainedEntity
            },
            sampleSize: strat.sampleSize,
            isLimitedSample: false,
            confidence: 0.88,
            risk: 'MEDIUM',
            status: 'NEW',
            recommendedNextStep: 'Conduct qualitative review of campaign messages or test an alternative candidate strategy in an A/B experiment.'
          });
          generated.push(sugg);
        }
      }

      // Rule B: Limited Sample Size Warning
      if (strat.sampleSize >= 10 && strat.isLimitedSample) {
        const existing = await OptimizationSuggestion.findOne({
          organizationId,
          type: 'SAMPLE_SIZE_WARNING',
          status: { $in: ['NEW', 'UNDER_REVIEW'] },
          'evidence.strategy': strat.strategy
        });

        if (!existing) {
          const sugg = await OptimizationSuggestion.create({
            organizationId,
            type: 'SAMPLE_SIZE_WARNING',
            domain: domain || 'customer',
            title: `Sample Size Caution for "${strat.strategy}"`,
            description: `Strategy "${strat.strategy}" has only ${strat.outcomesObserved} observed outcomes (threshold: ${MIN_EFFECTIVENESS_SAMPLE}). Avoid drawing firm policy conclusions until additional outcomes are recorded.`,
            evidence: {
              strategy: strat.strategy,
              outcomesObserved: strat.outcomesObserved,
              minimumThreshold: MIN_EFFECTIVENESS_SAMPLE
            },
            sampleSize: strat.sampleSize,
            isLimitedSample: true,
            confidence: 0.95,
            risk: 'LOW',
            status: 'NEW',
            recommendedNextStep: 'Allow observation window to progress to accumulate adequate historical sample.'
          });
          generated.push(sugg);
        }
      }

      // Rule C: High cost per retained outcome
      if (!strat.isLimitedSample && strat.costPerRetainedEntity !== null && strat.costPerRetainedEntity > 500) {
        const existing = await OptimizationSuggestion.findOne({
          organizationId,
          type: 'COST_EFFICIENCY',
          status: { $in: ['NEW', 'UNDER_REVIEW'] },
          'evidence.strategy': strat.strategy
        });

        if (!existing) {
          const sugg = await OptimizationSuggestion.create({
            organizationId,
            type: 'COST_EFFICIENCY',
            domain: domain || 'customer',
            title: `High Cost per Retained Outcome: "${strat.strategy}"`,
            description: `Historical cost per retained outcome for "${strat.strategy}" is $${strat.costPerRetainedEntity}. Review intervention incentives to improve budget allocation.`,
            evidence: {
              strategy: strat.strategy,
              costPerRetainedEntity: strat.costPerRetainedEntity,
              totalCost: strat.totalCost,
              retainedCount: strat.retainedCount
            },
            sampleSize: strat.sampleSize,
            isLimitedSample: false,
            confidence: 0.85,
            risk: 'MEDIUM',
            status: 'NEW',
            recommendedNextStep: 'Review incentive tiering or test lower-cost automated touchpoints.'
          });
          generated.push(sugg);
        }
      }
    }

    // 2. Scan Drift Alerts across active datasets
    const datasets = await Dataset.find({ organizationId }).select('_id');
    for (const d of datasets) {
      const driftSugg = await driftMonitoringService.generateDriftSuggestionIfDetected(d._id, organizationId);
      if (driftSugg) generated.push(driftSugg);
    }

    return generated;
  }

  /**
   * Retrieves suggestions for the Human Review Center.
   */
  async getSuggestions(organizationId = 'default_org', filters = {}) {
    const query = { organizationId };
    if (filters.status) query.status = filters.status;
    if (filters.type) query.type = filters.type;
    if (filters.domain) query.domain = filters.domain;

    const page = parseInt(filters.page, 10) || 1;
    const limit = parseInt(filters.limit, 10) || 50;

    const total = await OptimizationSuggestion.countDocuments(query);
    const suggestions = await OptimizationSuggestion.find(query)
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('reviewedBy', 'fullName email role');

    // Aggregate counts across ALL statuses for this organizationId so KPI cards stay accurate
    const statusCounts = await OptimizationSuggestion.aggregate([
      { $match: { organizationId } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);
    const highRiskTotal = await OptimizationSuggestion.countDocuments({ organizationId, risk: 'HIGH' });

    const stats = {
      new: 0,
      underReview: 0,
      accepted: 0,
      rejected: 0,
      implemented: 0,
      expired: 0,
      highRisk: highRiskTotal,
      totalAll: 0
    };
    statusCounts.forEach(c => {
      if (c._id === 'NEW') stats.new = c.count;
      else if (c._id === 'UNDER_REVIEW') stats.underReview = c.count;
      else if (c._id === 'ACCEPTED') stats.accepted = c.count;
      else if (c._id === 'REJECTED') stats.rejected = c.count;
      else if (c._id === 'IMPLEMENTED') stats.implemented = c.count;
      else if (c._id === 'EXPIRED') stats.expired = c.count;
      stats.totalAll += c.count;
    });

    return {
      suggestions,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      },
      stats
    };
  }

  /**
   * Retrieves a single suggestion by ID.
   */
  async getSuggestionById(suggestionId, organizationId = 'default_org') {
    const suggestion = await OptimizationSuggestion.findOne({ _id: suggestionId, organizationId })
      .populate('reviewedBy', 'fullName email role');

    if (!suggestion) throw new Error('Optimization suggestion not found.');
    return suggestion;
  }

  /**
   * Submits human review decision on an optimization suggestion.
   * Governed: Transition to ACCEPTED logs the decision for operator action;
   * DOES NOT automatically alter code or policies.
   */
  async reviewSuggestion(suggestionId, reviewData, user) {
    const { status, reviewNotes = '' } = reviewData;

    const allowedStatuses = ['UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'IMPLEMENTED', 'EXPIRED'];
    if (!allowedStatuses.includes(status)) {
      throw new Error(`Invalid status transition "${status}". Allowed: ${allowedStatuses.join(', ')}.`);
    }

    const suggestion = await OptimizationSuggestion.findById(suggestionId);
    if (!suggestion) throw new Error('Optimization suggestion not found.');

    suggestion.status = status;
    suggestion.reviewNotes = reviewNotes;
    suggestion.reviewedBy = user._id;
    suggestion.reviewedAt = new Date();
    await suggestion.save();

    await ActivityLog.create({
      userId: user._id,
      action: 'optimization_suggestion_reviewed',
      details: `Marked suggestion "${suggestion.title}" as ${status}. Review notes: ${reviewNotes || 'None'}`,
      status: 'success'
    });

    return suggestion;
  }
}

module.exports = new OptimizationService();
