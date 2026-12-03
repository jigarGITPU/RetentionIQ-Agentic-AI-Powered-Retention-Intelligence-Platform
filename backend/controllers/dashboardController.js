const Dataset = require('../models/Dataset');
const ValidationReport = require('../models/ValidationReport');
const CleaningReport = require('../models/CleaningReport');
const DatasetStatistic = require('../models/DatasetStatistic');
const ReadinessReport = require('../models/ReadinessReport');
const MissingValueReport = require('../models/MissingValueReport');
const DuplicateReport = require('../models/DuplicateReport');
const RiskReport = require('../models/RiskReport');
const RetentionRecommendation = require('../models/RetentionRecommendation');
const RetentionAction = require('../models/RetentionAction');
const ApprovalRequest = require('../models/ApprovalRequest');
const AgentRun = require('../models/AgentRun');
const AutomationRule = require('../models/AutomationRule');
const AutomationExecution = require('../models/AutomationExecution');
const InterventionOutcome = require('../models/InterventionOutcome');
const ActivityLog = require('../models/ActivityLog');
const asyncHandler = require('../utils/asyncHandler');


exports.getDashboardStats = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const { retentionType } = req.query;

  // Base filter for all queries
  const datasetFilter = { uploadedBy: userId, isActive: true };
  if (retentionType && ['customer', 'employee'].includes(retentionType)) {
    datasetFilter.retentionType = retentionType;
  }

  const totalDatasets = await Dataset.countDocuments(datasetFilter);

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const datasetsToday = await Dataset.countDocuments({
    ...datasetFilter,
    createdAt: { $gte: todayStart }
  });

  const recordsAgg = await Dataset.aggregate([
    { $match: datasetFilter },
    { $group: { _id: null, totalRecords: { $sum: '$metadata.rows' } } }
  ]);
  const totalRecords = recordsAgg[0]?.totalRecords || 0;

  // Get dataset IDs for this filter to scope report queries
  const datasetIds = await Dataset.find(datasetFilter).select('_id').lean();
  const datasetIdList = datasetIds.map(d => d._id);
  const reportFilter = datasetIdList.length > 0 ? { datasetId: { $in: datasetIdList } } : { _id: null };

  // ─── RETENTION INTELLIGENCE METRICS (Phases 1-4) ──────────────────────────
  
  // Real Risk Distribution from RetentionRecommendation or RiskReport
  const riskTierAgg = await RetentionRecommendation.aggregate([
    { $match: reportFilter },
    { $group: { _id: '$riskTier', count: { $sum: 1 } } }
  ]);
  
  const riskDistribution = {
    critical: riskTierAgg.find(r => r._id === 'critical')?.count || 0,
    high: riskTierAgg.find(r => r._id === 'high')?.count || 0,
    medium: riskTierAgg.find(r => r._id === 'medium')?.count || 0,
    low: riskTierAgg.find(r => r._id === 'low')?.count || 0
  };
  
  // Fallback to RiskReport distribution if recommendations haven't been computed yet
  const totalEntitiesScored = riskDistribution.critical + riskDistribution.high + riskDistribution.medium + riskDistribution.low;
  if (totalEntitiesScored === 0) {
    const riskReportAgg = await RiskReport.aggregate([
      { $match: reportFilter },
      {
        $group: {
          _id: null,
          critical: { $sum: '$distribution.critical' },
          high: { $sum: '$distribution.high' },
          medium: { $sum: '$distribution.medium' },
          low: { $sum: '$distribution.low' }
        }
      }
    ]);
    if (riskReportAgg[0]) {
      riskDistribution.critical = riskReportAgg[0].critical || 0;
      riskDistribution.high = riskReportAgg[0].high || 0;
      riskDistribution.medium = riskReportAgg[0].medium || 0;
      riskDistribution.low = riskReportAgg[0].low || 0;
    }
  }

  const totalHighRisk = riskDistribution.critical + riskDistribution.high;
  const totalRecommendations = await RetentionRecommendation.countDocuments(reportFilter);
  
  // Real Governance & Approval Metrics (Phase 3)
  const pendingApprovalsCount = await ApprovalRequest.countDocuments({
    ...reportFilter,
    status: 'pending'
  });
  const approvedApprovalsCount = await ApprovalRequest.countDocuments({
    ...reportFilter,
    status: 'approved'
  });
  const totalApprovalsCount = await ApprovalRequest.countDocuments(reportFilter);

  // Real Agentic AI Run Metrics (Phase 4)
  const agentRunsAgg = await AgentRun.aggregate([
    { $match: reportFilter },
    { $group: { _id: '$status', count: { $sum: 1 } } }
  ]);
  const agentRunMetrics = {
    total: agentRunsAgg.reduce((acc, r) => acc + r.count, 0),
    completed: agentRunsAgg.find(r => r._id === 'COMPLETED')?.count || 0,
    running: agentRunsAgg.find(r => ['RUNNING', 'INVESTIGATING', 'EVALUATING', 'POLICY_CHECK'].includes(r._id))?.count || 0,
    awaitingApproval: agentRunsAgg.find(r => r._id === 'AWAITING_APPROVAL')?.count || 0,
    blocked: agentRunsAgg.find(r => r._id === 'BLOCKED')?.count || 0,
    failed: agentRunsAgg.find(r => ['FAILED', 'TIMEOUT'].includes(r._id))?.count || 0
  };

  // Real Actions Logged (Phase 3/5)
  const totalActionsCount = await RetentionAction.countDocuments(reportFilter);
  const executedActionsCount = await RetentionAction.countDocuments({
    ...reportFilter,
    status: { $in: ['offer_sent', 'contacted', 'retained', 'churned'] }
  });

  // ─── PHASE 5 AUTOMATION METRICS ─────────────────────────────────────────
  const orgId = req.user.organizationId || 'default_org';
  const activeRulesCount = await AutomationRule.countDocuments({ organizationId: orgId, enabled: true });

  const automationTodayStart = new Date();
  automationTodayStart.setHours(0, 0, 0, 0);

  const triggeredTodayCount = await AutomationExecution.countDocuments({
    organizationId: orgId,
    createdAt: { $gte: automationTodayStart }
  });

  const automationStatusAgg = await AutomationExecution.aggregate([
    { $match: { organizationId: orgId } },
    { $group: { _id: '$status', count: { $sum: 1 } } }
  ]);

  const automationMetrics = {
    activeRules: activeRulesCount,
    triggeredToday: triggeredTodayCount,
    totalExecutions: automationStatusAgg.reduce((acc, a) => acc + a.count, 0),
    running: automationStatusAgg.find(a => ['QUEUED', 'EVALUATING', 'RUNNING_WORKFLOW', 'EXECUTING'].includes(a._id))?.count || 0,
    awaitingApproval: automationStatusAgg.find(a => a._id === 'AWAITING_APPROVAL')?.count || 0,
    executed: automationStatusAgg.find(a => a._id === 'EXECUTED')?.count || 0,
    drafted: automationStatusAgg.find(a => a._id === 'DRAFTED')?.count || 0,
    blocked: automationStatusAgg.find(a => a._id === 'BLOCKED')?.count || 0,
    failed: automationStatusAgg.find(a => a._id === 'FAILED')?.count || 0
  };

  // ─── PHASE 6 OUTCOMES & BUSINESS IMPACT METRICS ─────────────────────────
  const outcomeFilter = { organizationId: orgId };
  if (retentionType && ['customer', 'employee'].includes(retentionType)) {
    outcomeFilter.retentionType = retentionType;
  }

  const totalInterventions = await InterventionOutcome.countDocuments(outcomeFilter);
  const observingOutcomesCount = await InterventionOutcome.countDocuments({ ...outcomeFilter, status: 'OBSERVING' });
  const successOutcomesCount = await InterventionOutcome.countDocuments({ ...outcomeFilter, status: 'SUCCESS' });
  const churnedOutcomesCount = await InterventionOutcome.countDocuments({ ...outcomeFilter, status: 'CHURNED' });
  const leftOutcomesCount = await InterventionOutcome.countDocuments({ ...outcomeFilter, status: 'LEFT' });
  const observedCount = totalInterventions - observingOutcomesCount;

  const outcomeEconAgg = await InterventionOutcome.aggregate([
    { $match: outcomeFilter },
    {
      $group: {
        _id: null,
        totalCost: { $sum: { $ifNull: ['$interventionCost', 0] } },
        costCount: { $sum: { $cond: [{ $ne: ['$interventionCost', null] }, 1, 0] } },
        totalProtected: { $sum: { $ifNull: ['$protectedValueEstimate', 0] } },
        protectedCount: { $sum: { $cond: [{ $ne: ['$protectedValueEstimate', null] }, 1, 0] } },
        totalRealized: { $sum: { $ifNull: ['$realizedValue', 0] } },
        realizedCount: { $sum: { $cond: [{ $ne: ['$realizedValue', null] }, 1, 0] } }
      }
    }
  ]);

  const econData = outcomeEconAgg[0] || {
    totalCost: 0,
    costCount: 0,
    totalProtected: 0,
    protectedCount: 0,
    totalRealized: 0,
    realizedCount: 0
  };

  const estimatedRoi = (econData.totalCost > 0 && econData.protectedCount > 0)
    ? Math.round(((econData.totalProtected - econData.totalCost) / econData.totalCost) * 100 * 100) / 100
    : null;

  const realizedRoi = (econData.totalCost > 0 && econData.realizedCount > 0)
    ? Math.round(((econData.totalRealized - econData.totalCost) / econData.totalCost) * 100 * 100) / 100
    : null;

  const outcomeMetrics = {
    totalInterventions,
    observingCount: observingOutcomesCount,
    observedCount,
    retainedCount: successOutcomesCount,
    lostCount: churnedOutcomesCount + leftOutcomesCount,
    customerChurned: churnedOutcomesCount,
    employeeLeft: leftOutcomesCount,
    retentionRate: observedCount > 0 ? Math.round((successOutcomesCount / observedCount) * 100) : null,
    totalCost: econData.totalCost,
    totalProtectedEstimate: econData.totalProtected,
    totalRealizedValue: econData.totalRealized,
    estimatedRoi,
    realizedRoi,
    hasCostData: econData.costCount > 0,
    hasProtectedData: econData.protectedCount > 0,
    hasRealizedData: econData.realizedCount > 0
  };

  // ─── TECHNICAL & DATA ENGINEERING METRICS (Phase 1 Baseline) ─────────────

  const readinessAgg = await ReadinessReport.aggregate([
    { $match: reportFilter },
    { $group: { _id: null, avgScore: { $avg: '$overallScore' } } }
  ]);
  const avgReadinessScore = Math.round((readinessAgg[0]?.avgScore || 0) * 100) / 100;

  const totalValidationReports = await ValidationReport.countDocuments(reportFilter);
  const cleaningJobsCompleted = await CleaningReport.countDocuments(reportFilter);

  const missingAgg = await MissingValueReport.aggregate([
    { $match: reportFilter },
    { $group: { _id: null, totalMissing: { $sum: '$summary.missingCells' } } }
  ]);
  const totalMissingValues = missingAgg[0]?.totalMissing || 0;

  const duplicateAgg = await DuplicateReport.aggregate([
    { $match: reportFilter },
    { $group: { _id: null, totalDuplicates: { $sum: '$summary.duplicateRows' } } }
  ]);
  const totalDuplicateRecords = duplicateAgg[0]?.totalDuplicates || 0;

  // Domain-specific KPIs
  let domainKPIs = {};
  if (retentionType === 'customer') {
    const customerDatasets = await Dataset.find({ ...datasetFilter, retentionType: 'customer' }).select('metadata').lean();
    let totalCustomers = 0;
    customerDatasets.forEach(ds => {
      totalCustomers += ds.metadata?.rows || 0;
    });
    
    const churnRate = totalCustomers > 0 ? (totalHighRisk / totalCustomers) * 100 : 0;
    
    domainKPIs = {
      type: 'customer',
      totalCustomers,
      churnRate: Math.round(churnRate * 10) / 10,
      highRiskCustomers: totalHighRisk,
      recommendationsCount: totalRecommendations,
      approvalsPending: pendingApprovalsCount,
      agentRunsCount: agentRunMetrics.total,
      retentionScore: avgReadinessScore
    };
  } else if (retentionType === 'employee') {
    const employeeDatasets = await Dataset.find({ ...datasetFilter, retentionType: 'employee' }).select('metadata').lean();
    let totalEmployees = 0;
    employeeDatasets.forEach(ds => {
      totalEmployees += ds.metadata?.rows || 0;
    });
    
    const attritionRate = totalEmployees > 0 ? (totalHighRisk / totalEmployees) * 100 : 0;

    domainKPIs = {
      type: 'employee',
      totalEmployees,
      attritionRate: Math.round(attritionRate * 10) / 10,
      highRiskEmployees: totalHighRisk,
      recommendationsCount: totalRecommendations,
      approvalsPending: pendingApprovalsCount,
      agentRunsCount: agentRunMetrics.total,
      retentionScore: avgReadinessScore
    };
  }

  // Domain distribution
  const domainDistribution = await Dataset.aggregate([
    { $match: { uploadedBy: userId, isActive: true } },
    { $group: { _id: '$retentionType', count: { $sum: 1 } } }
  ]);

  // Analysis status distribution
  const analysisStatusDist = await Dataset.aggregate([
    { $match: datasetFilter },
    { $group: { _id: '$analysisStatus', count: { $sum: 1 } } }
  ]);

  const recentActivities = await ActivityLog.find({ userId })
    .sort('-createdAt')
    .limit(10)
    .populate('datasetId', 'name');

  const validationDistribution = await ValidationReport.aggregate([
    { $match: reportFilter },
    { $group: { _id: '$status', count: { $sum: 1 } } }
  ]);

  const readinessTrend = await ReadinessReport.find(reportFilter)
    .sort('-createdAt')
    .limit(10)
    .select('overallScore grade createdAt')
    .populate('datasetId', 'name');

  const fourWeeksAgo = new Date();
  fourWeeksAgo.setDate(fourWeeksAgo.getDate() - 28);
  const uploadTrend = await Dataset.aggregate([
    { $match: { ...datasetFilter, createdAt: { $gte: fourWeeksAgo } } },
    {
      $group: {
        _id: { $week: '$createdAt' },
        uploads: { $sum: 1 },
        totalSize: { $sum: '$fileSize' }
      }
    },
    { $sort: { _id: 1 } }
  ]);

  const recentUploads = await Dataset.find(datasetFilter)
    .sort('-createdAt')
    .limit(5)
    .select('name status fileType createdAt fileSize metadata.rows metadata.columns retentionType analysisName analysisStatus');

  res.status(200).json({
    success: true,
    data: {
      // ── Core Dataset Metrics ──────────────────────────────────
      totalDatasets,
      datasetsToday,
      totalRecords,

      // ── RETENTION INTELLIGENCE (Phases 1-4) ──────────────────
      riskDistribution,
      totalHighRisk,
      totalRecommendations,
      pendingApprovalsCount,
      approvedApprovalsCount,
      totalApprovalsCount,
      agentRunMetrics,
      totalActionsCount,
      executedActionsCount,

      // ── BACKGROUND AUTOMATION (Phase 5) ──────────────────────
      automationMetrics,

      // ── OUTCOMES & BUSINESS IMPACT (Phase 6) ──────────────────
      outcomeMetrics,


      // ── Data Quality / Technical Metrics (Phase 1) ───────────
      avgReadinessScore,
      totalValidationReports,
      totalMissingValues,
      totalDuplicateRecords,
      cleaningJobsCompleted,

      // ── Domain-Level KPIs & Distributions ────────────────────
      domainKPIs,
      domainDistribution: domainDistribution.map(entry => ({ domain: entry._id || 'customer', count: entry.count })),
      analysisStatusDistribution: analysisStatusDist.map(entry => ({ status: entry._id || 'created', count: entry.count })),
      recentActivities: recentActivities.map((activity) => ({
        id: activity._id,
        action: activity.action,
        datasetName: activity.datasetId?.name || 'Unknown',
        details: activity.details,
        status: activity.status,
        executionTimeMs: activity.executionTimeMs,
        createdAt: activity.createdAt
      })),
      validationDistribution: validationDistribution.map((entry) => ({ status: entry._id, count: entry.count })),
      readinessTrend: readinessTrend.map((entry) => ({
        datasetName: entry.datasetId?.name || 'Unknown',
        score: entry.overallScore,
        grade: entry.grade,
        date: entry.createdAt
      })),
      uploadTrend: uploadTrend.map((entry, index) => ({
        week: `W${index + 1}`,
        uploads: entry.uploads,
        totalSize: entry.totalSize
      })),
      recentUploads: recentUploads.map((dataset) => ({
        id: dataset._id,
        name: dataset.name,
        status: dataset.status,
        fileType: dataset.fileType,
        date: dataset.createdAt,
        size: dataset.fileSize,
        rows: dataset.metadata?.rows || 0,
        columns: dataset.metadata?.columns || 0,
        retentionType: dataset.retentionType || 'customer',
        analysisName: dataset.analysisName,
        analysisStatus: dataset.analysisStatus
      }))
    }
  });
});
