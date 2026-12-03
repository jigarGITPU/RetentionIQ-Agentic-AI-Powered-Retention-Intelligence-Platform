const Dataset = require('../models/Dataset');
const RiskReport = require('../models/RiskReport');
const SegmentationReport = require('../models/SegmentationReport');
const PredictionReport = require('../models/PredictionReport');
const RetentionRecommendation = require('../models/RetentionRecommendation');
const RetentionAction = require('../models/RetentionAction');
const RetentionCampaign = require('../models/RetentionCampaign');
const ActivityLog = require('../models/ActivityLog');
const ApprovalRequest = require('../models/ApprovalRequest');
const AIExplanation = require('../models/AIExplanation');
const asyncHandler = require('../utils/asyncHandler');
const retentionService = require('../services/retention/retentionRecommendationService');
const contextualEngine = require('../services/retention/contextualRecommendationEngine');
const approvalService = require('../services/approval/approvalService');
const { evaluatePolicy } = require('../services/policy/policyDecisionEngine');

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────

async function verifyDatasetAccess(datasetId, userId, role) {
  const dataset = await Dataset.findById(datasetId);
  if (!dataset || !dataset.isActive) return null;
  if (dataset.uploadedBy.toString() !== userId.toString() && role !== 'admin') return null;
  return dataset;
}

// ─────────────────────────────────────────────
// GENERATE RECOMMENDATIONS
// POST /api/retention/recommendations/generate/:datasetId
// ─────────────────────────────────────────────

exports.generateRecommendations = asyncHandler(async (req, res) => {
  const dataset = await verifyDatasetAccess(req.params.datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  // Load risk report or generate on the fly
  let riskReport = await RiskReport.findOne({ datasetId: dataset._id }).sort('-updatedAt');
  if (!riskReport || !riskReport.records || riskReport.records.length === 0) {
    // Attempt to generate risk report on-the-fly — only use real ML data
    try {
      const { callMLService } = require('../services/ml/mlServiceClient');
      const result = await callMLService('/api/risk/score', {
        file_path: dataset.filePath,
        retention_type: dataset.retentionType || 'customer'
      });
      const mlData = result.data || result || {};

      const formattedDistribution = {
        low: mlData.distribution?.Low ?? mlData.distribution?.low ?? 0,
        medium: mlData.distribution?.Medium ?? mlData.distribution?.medium ?? 0,
        high: mlData.distribution?.High ?? mlData.distribution?.high ?? 0,
        critical: mlData.distribution?.Critical ?? mlData.distribution?.critical ?? 0
      };

      const formattedRecords = (mlData.records || []).map((r, idx) => ({
        rowIndex: r.row_index ?? r.recordId ?? idx + 1,
        riskScore: r.risk_score ?? r.riskScore ?? null,
        riskLevel: ((r.risk_level ?? r.riskLevel) || '').toLowerCase() || null,
        factors: r.factors || []
      }));

      riskReport = await RiskReport.findOneAndUpdate(
        { datasetId: dataset._id },
        {
          datasetId: dataset._id,
          userId: req.user._id,
          retentionType: dataset.retentionType || 'customer',
          records: formattedRecords,
          distribution: formattedDistribution,
          avgRiskScore: mlData.avgRiskScore ?? mlData.avg_risk_score ?? null,
          summary: {
            totalRecords: formattedRecords.length,
            highRiskCount: formattedRecords.filter(f => f.riskLevel === 'high' || f.riskLevel === 'critical').length,
            criticalCount: formattedRecords.filter(f => f.riskLevel === 'critical').length,
            executionTimeMs: 0
          },
          recommendations: mlData.recommendations ? (Array.isArray(mlData.recommendations) ? mlData.recommendations : Object.values(mlData.recommendations)) : []
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    } catch (mlErr) {
      console.warn('[RetentionController] ML Service unavailable for on-the-fly risk scoring:', mlErr.message);
      return res.status(503).json({
        success: false,
        message: 'No risk scores exist for this dataset and the ML service is currently unavailable. Please run risk scoring first.',
        mlServiceError: mlErr.message
      });
    }
  }

  if (!riskReport || !riskReport.records || riskReport.records.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'No risk scores could be determined for this dataset. Please check the dataset file.'
    });
  }

  // Load segmentation report (optional)
  const segReport = await SegmentationReport.findOne({ datasetId: dataset._id }).sort('-updatedAt');
  const clusters = segReport?.clusters || [];

  // Load prediction report for probabilities (optional)
  const predReport = await PredictionReport.findOne({ datasetId: dataset._id }).sort('-updatedAt');
  const predictions = predReport?.predictions || [];

  const domain = dataset.retentionType || 'customer';
  const records = riskReport.records;

  // Calculate min/max value for priority normalization across dataset
  const allValues = records.map(r => {
    const val = retentionService.detectCustomerValue(r.entityData || {});
    return val;
  }).filter(v => v !== null);
  const minValue = allValues.length > 0 ? Math.min(...allValues) : 0;
  const maxValue = allValues.length > 0 ? Math.max(...allValues) : 100;

  // Load cached XAI explanations and previous actions for Layer 2 context
  const explanations = await AIExplanation.find({ datasetId: dataset._id }).lean();
  const prevActions = await RetentionAction.find({ datasetId: dataset._id }).lean();

  const startedAt = Date.now();
  const results = [];
  const approvalsToCreate = [];

  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    const riskScore = record.riskScore || 0;
    const riskTier = record.riskLevel || 'low';

    // Match segment for this entity
    let segmentInfo = null;
    if (clusters.length > 0 && record.rowIndex !== undefined) {
      const clusterIndex = record.rowIndex % clusters.length;
      const cluster = clusters[clusterIndex];
      if (cluster) {
        segmentInfo = {
          clusterId: cluster.clusterId,
          label: cluster.label || cluster.name || `Segment ${(cluster.clusterId || 0) + 1}`,
          statistics: cluster.statistics || cluster.stats || {}
        };
      }
    }

    // Match prediction probability
    const predEntry = predictions.find(p => p.rowIndex === record.rowIndex);
    const churnProbability = predEntry?.probability || (riskScore / 100);

    // Entity data
    const entityData = record.entityData || {};
    const entityIdStr = String(record.rowIndex ?? (i + 1));

    // Match XAI explanation and action history for Layer 2 synthesis
    const xaiDoc = explanations.find(e => e.rowIndex === record.rowIndex);
    const entityPrevActions = prevActions.filter(a => a.entityId === entityIdStr);

    // Layer 1 Baseline
    const layer1Processed = retentionService.processEntity({
      domain,
      riskScore,
      riskTier,
      entityData,
      entityIndex: record.rowIndex ?? (i + 1),
      segmentInfo,
      minValue,
      maxValue
    });

    // Layer 2 Intelligent Contextual Synthesis (with Layer 1 fallback)
    const layer2Result = contextualEngine.generateContextualRecommendation({
      domain,
      riskScore,
      riskTier,
      churnProbability,
      entityData,
      xaiExplanation: xaiDoc,
      segmentInfo,
      previousActions: entityPrevActions,
      customerValue: layer1Processed.customerValue,
      isAutomated: true,
      layer1Fallback: layer1Processed
    });

    // Primary recommendation updated with Layer 2 output if available
    const primaryRec = {
      type: layer2Result.actionType?.toUpperCase() || layer1Processed.primaryRecommendation?.type || 'GENERAL_RETENTION',
      title: layer2Result.recommendedAction || layer1Processed.primaryRecommendation?.title,
      reason: layer2Result.reason || layer1Processed.primaryRecommendation?.reason,
      priority: riskTier,
      suggestedAction: layer2Result.whyThisAction || layer1Processed.primaryRecommendation?.suggestedAction,
      expectedOutcome: layer2Result.expectedImpact || layer1Processed.primaryRecommendation?.expectedOutcome,
      whyNow: layer2Result.whyNow,
      whyThisEntity: layer2Result.whyThisEntity,
      policyDecision: layer2Result.policyDecision,
      policyReason: layer2Result.policyReason,
      impactSource: layer2Result.impactSource,
      isEstimated: layer2Result.isEstimated,
      estimatedCost: layer2Result.estimatedCost
    };

    results.push({
      ...layer1Processed,
      primaryRecommendation: primaryRec,
      churnProbability,
      factors: record.factors || layer2Result.supportingFactors || layer1Processed.riskFactors,
      riskFactors: layer2Result.supportingFactors || layer1Processed.riskFactors
    });

    // If policy requires human approval for high/critical entities, prepare approval request
    if (layer2Result.approvalRequired && (riskTier === 'high' || riskTier === 'critical' || domain === 'employee')) {
      approvalsToCreate.push({
        datasetId: dataset._id,
        entityId: entityIdStr,
        domain,
        recommendationTitle: primaryRec.title,
        proposedAction: layer2Result.actionType,
        riskScore,
        riskTier,
        supportingFactors: layer2Result.supportingFactors,
        estimatedCost: layer2Result.estimatedCost,
        expectedImpact: layer2Result.expectedImpact,
        impactSource: layer2Result.impactSource,
        isEstimated: layer2Result.isEstimated,
        policyDecision: layer2Result.policyDecision,
        policyReason: layer2Result.policyReason,
        policyId: layer2Result.policyId,
        actionData: {
          status: 'pending',
          notes: `Automated draft generated for ${primaryRec.title}`
        }
      });
    }
  }

  // Upsert each recommendation
  const ops = results.map(r => ({
    updateOne: {
      filter: { datasetId: dataset._id, entityId: String(r.entityId) },
      update: {
        $set: {
          datasetId: dataset._id,
          userId: req.user._id,
          domain,
          entityId: String(r.entityId),
          entityData: r.entityData,
          riskScore: r.riskScore,
          riskTier: r.riskTier,
          churnProbability: r.churnProbability,
          segmentId: r.segmentId,
          segmentLabel: r.segmentLabel,
          priorityScore: r.priorityScore,
          priorityTier: r.priorityTier,
          valueAvailable: r.valueAvailable,
          customerValue: r.customerValue,
          recommendations: r.recommendations,
          primaryRecommendation: r.primaryRecommendation,
          offerType: r.offerType,
          offerReason: r.offerReason,
          riskFactors: r.riskFactors
        }
      },
      upsert: true
    }
  }));

  await RetentionRecommendation.bulkWrite(ops, { ordered: false });

  // Create approval requests for items requiring human sign-off
  for (const appData of approvalsToCreate) {
    try {
      await approvalService.createApprovalRequest(appData, req.user);
    } catch (appErr) {
      // Duplicate or creation error non-blocking
    }
  }

  await ActivityLog.create({
    userId: req.user._id,
    datasetId: dataset._id,
    action: 'retention_recommendations_generated',
    details: `Generated ${results.length} contextual retention recommendations (${approvalsToCreate.length} approvals prepared)`,
    executionTimeMs: Date.now() - startedAt,
    status: 'success'
  });

  const highRisk = results.filter(r => r.riskTier === 'high' || r.riskTier === 'critical').length;
  const critical = results.filter(r => r.riskTier === 'critical').length;

  res.status(200).json({
    success: true,
    data: {
      generated: results.length,
      highRisk,
      critical,
      approvalsPrepared: approvalsToCreate.length,
      executionTimeMs: Date.now() - startedAt,
      domain
    }
  });
});

// ─────────────────────────────────────────────
// GET RECOMMENDATIONS (paginated)
// GET /api/retention/recommendations/:datasetId
// ─────────────────────────────────────────────

exports.getRecommendations = asyncHandler(async (req, res) => {
  const dataset = await verifyDatasetAccess(req.params.datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  const { riskTier, priorityTier, page = 1, limit = 50 } = req.query;
  const filter = { datasetId: dataset._id };
  if (riskTier) filter.riskTier = riskTier;
  if (priorityTier) filter.priorityTier = priorityTier;

  const total = await RetentionRecommendation.countDocuments(filter);
  let docs = [];

  if (total > 0) {
    docs = await RetentionRecommendation.find(filter)
      .sort({ priorityScore: -1, riskScore: -1 })
      .skip((parseInt(page) - 1) * parseInt(limit))
      .limit(parseInt(limit));
  } else {
    // Fallback to RiskReport if recommendations have not been computed yet
    const riskReport = await RiskReport.findOne({ datasetId: dataset._id }).sort('-updatedAt');
    if (riskReport && riskReport.records && riskReport.records.length > 0) {
      const isEmp = dataset.retentionType === 'employee';
      const recordsToUse = riskReport.records
        .filter(r => {
          const tier = (r.riskLevel || '').toLowerCase();
          if (riskTier) return tier === riskTier.toLowerCase();
          return true;
        })
        .slice(0, parseInt(limit));

      docs = recordsToUse.map((r, idx) => {
        const tier = (r.riskLevel || 'high').toLowerCase();
        return {
          _id: r._id || `rec_${r.rowIndex !== undefined ? r.rowIndex : idx}`,
          entityId: r.entityData?.CustomerID || r.entityData?.EmployeeID || r.recordId || `Entity #${(r.rowIndex !== undefined ? r.rowIndex : idx) + 1}`,
          riskScore: r.riskScore,
          riskTier: tier,
          priorityTier: tier,
          primaryRecommendation: {
            title: isEmp ? (tier === 'critical' ? 'Urgent 1-on-1 Retention Discussion' : 'Career Progression & Compensation Review') : (tier === 'critical' ? 'Dedicated VIP Account Manager Outreach' : 'Targeted Retention Discount Offer'),
            reason: r.factors && r.factors.length > 0 ? r.factors.join(', ') : (isEmp ? 'High flight risk probability detected' : 'Elevated churn risk signal detected'),
            priority: tier
          },
          riskFactors: r.factors || []
        };
      });
    }
  }

  res.status(200).json({
    success: true,
    data: {
      recommendations: docs,
      pagination: { total: total || docs.length, page: parseInt(page), limit: parseInt(limit), pages: Math.ceil((total || docs.length) / parseInt(limit)) }
    }
  });
});

// ─────────────────────────────────────────────
// GET HIGH-RISK ENTITIES (Action Center)
// GET /api/retention/high-risk/:datasetId
// ─────────────────────────────────────────────

exports.getHighRiskEntities = asyncHandler(async (req, res) => {
  const dataset = await verifyDatasetAccess(req.params.datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  const { riskTier, priorityTier, minRisk, page = 1, limit = 50, sortBy = 'priorityScore' } = req.query;

  const filter = { datasetId: dataset._id };
  if (riskTier) filter.riskTier = riskTier;
  if (priorityTier) filter.priorityTier = priorityTier;
  if (minRisk) filter.riskScore = { $gte: parseFloat(minRisk) };

  let total = await RetentionRecommendation.countDocuments(filter);
  let docs = [];

  if (total > 0) {
    const sortField = ['priorityScore', 'riskScore', 'customerValue'].includes(sortBy) ? sortBy : 'priorityScore';
    docs = await RetentionRecommendation.find(filter)
      .sort({ [sortField]: -1, riskScore: -1 })
      .skip((parseInt(page) - 1) * parseInt(limit))
      .limit(parseInt(limit));
  } else {
    // Fallback to RiskReport if recommendations have not been computed yet
    const riskReport = await RiskReport.findOne({ datasetId: dataset._id }).sort('-updatedAt');
    if (riskReport && riskReport.records && riskReport.records.length > 0) {
      let filteredRecords = riskReport.records.filter(r => {
        const tier = (r.riskLevel || '').toLowerCase();
        if (riskTier) return tier === riskTier.toLowerCase();
        if (minRisk) return (r.riskScore || 0) >= parseFloat(minRisk);
        return tier === 'critical' || tier === 'high' || (r.riskScore || 0) >= 60;
      });

      filteredRecords.sort((a, b) => (b.riskScore || 0) - (a.riskScore || 0));
      total = filteredRecords.length;
      const paged = filteredRecords.slice((parseInt(page) - 1) * parseInt(limit), parseInt(page) * parseInt(limit));

      docs = paged.map((r, idx) => ({
        _id: r._id || `risk_${r.rowIndex !== undefined ? r.rowIndex : idx}`,
        entityId: r.entityData?.CustomerID || r.entityData?.EmployeeID || r.recordId || `Entity #${(r.rowIndex !== undefined ? r.rowIndex : idx) + 1}`,
        riskScore: r.riskScore,
        riskTier: (r.riskLevel || 'high').toLowerCase(),
        customerValue: r.entityData?.MonthlyCharges || r.entityData?.MonthlyIncome || null,
        factors: r.factors || [],
        entityData: r.entityData || {}
      }));
    }
  }

  // Attach latest action status for each entity
  const entityIds = docs.map(d => d.entityId);
  const latestActions = await RetentionAction.aggregate([
    { $match: { datasetId: dataset._id, entityId: { $in: entityIds } } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: '$entityId', status: { $first: '$status' }, actionType: { $first: '$actionType' }, createdAt: { $first: '$createdAt' } } }
  ]);
  const actionMap = {};
  latestActions.forEach(a => { actionMap[a._id] = a; });

  const enriched = docs.map(d => ({
    ...(typeof d.toObject === 'function' ? d.toObject() : d),
    latestAction: actionMap[d.entityId] || null
  }));

  res.status(200).json({
    success: true,
    data: {
      entities: enriched,
      domain: dataset.retentionType,
      pagination: { total, page: parseInt(page), limit: parseInt(limit), pages: Math.ceil(total / parseInt(limit)) }
    }
  });
});

// ─────────────────────────────────────────────
// GET ENTITY DETAIL (Retention Profile)
// GET /api/retention/entity/:datasetId/:entityId
// ─────────────────────────────────────────────

exports.getEntityDetail = asyncHandler(async (req, res) => {
  const dataset = await verifyDatasetAccess(req.params.datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  const recommendation = await RetentionRecommendation.findOne({
    datasetId: dataset._id,
    entityId: req.params.entityId
  });

  if (!recommendation) {
    return res.status(404).json({
      success: false,
      message: 'Entity not found. Please generate recommendations first.'
    });
  }

  // Action history
  const actions = await RetentionAction.find({
    datasetId: dataset._id,
    entityId: req.params.entityId
  }).sort('-createdAt').limit(20).populate('userId', 'fullName');

  res.status(200).json({
    success: true,
    data: {
      recommendation,
      actionHistory: actions,
      domain: dataset.retentionType
    }
  });
});

// ─────────────────────────────────────────────
// GENERATE COMMUNICATION DRAFT
// POST /api/retention/communication/generate
// ─────────────────────────────────────────────

exports.generateCommunication = asyncHandler(async (req, res) => {
  const { datasetId, entityId } = req.body;

  if (!datasetId || !entityId) {
    return res.status(400).json({ success: false, message: 'datasetId and entityId are required.' });
  }

  const dataset = await verifyDatasetAccess(datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  const recommendation = await RetentionRecommendation.findOne({ datasetId, entityId });
  if (!recommendation) {
    return res.status(404).json({ success: false, message: 'Recommendation not found. Generate recommendations first.' });
  }

  const communication = retentionService.generateEntityCommunication(
    recommendation.entityData || {},
    recommendation.primaryRecommendation,
    recommendation.offerType,
    recommendation.domain
  );

  res.status(200).json({ success: true, data: communication });
});

// ─────────────────────────────────────────────
// SEND RETENTION EMAIL COMMUNICATION
// POST /api/retention/communication/send
// ─────────────────────────────────────────────

exports.sendCommunication = asyncHandler(async (req, res) => {
  const { datasetId, entityId, recipientEmail, subject, body, actionType } = req.body;

  if (!datasetId || !entityId) {
    return res.status(400).json({ success: false, message: 'datasetId and entityId are required.' });
  }

  const dataset = await verifyDatasetAccess(datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  const recommendation = await RetentionRecommendation.findOne({ datasetId, entityId });
  const emailService = require('../services/email/emailService');
  const domain = dataset.retentionType || 'customer';
  const resolvedActionType = actionType || (domain === 'customer' ? 'discount_offered' : 'stay_interview');
  // Enforce demo email: in demo mode, never dispatch to real user/customer emails
  const targetEmail = process.env.DEMO_EMAIL || 'pj414942@gmail.com';

  // Policy Governance Check
  const policyCheck = evaluatePolicy({
    domain,
    actionType: resolvedActionType,
    riskTier: recommendation?.riskTier || 'medium',
    discountPercentage: recommendation?.offerType?.includes('20') ? 20 : recommendation?.offerType?.includes('15') ? 15 : 10,
    userRole: req.user.role,
    isAutomated: false
  });

  if (policyCheck.decision === 'BLOCKED') {
    return res.status(403).json({
      success: false,
      message: `Action blocked by policy governance: ${policyCheck.reason}`,
      policyDecision: policyCheck.decision,
      policyId: policyCheck.policyId
    });
  }

  // If policy requires human approval (e.g. employee action or high-value discount)
  if (policyCheck.decision === 'HUMAN_APPROVAL' && req.user.role !== 'admin' && (domain !== 'employee' || req.user.role !== 'hr_admin')) {
    const approval = await approvalService.createApprovalRequest({
      datasetId,
      entityId,
      domain,
      recommendationTitle: recommendation?.primaryRecommendation?.title || 'Retention Communication',
      proposedAction: resolvedActionType,
      riskScore: recommendation?.riskScore,
      riskTier: recommendation?.riskTier,
      supportingFactors: recommendation?.riskFactors || [],
      policyDecision: policyCheck.decision,
      policyReason: policyCheck.reason,
      policyId: policyCheck.policyId,
      requiredRole: policyCheck.requiredRole,
      actionData: {
        recipientEmail: targetEmail,
        subject,
        body,
        actionType: resolvedActionType,
        status: 'pending'
      }
    }, req.user);

    return res.status(200).json({
      success: true,
      approvalRequired: true,
      data: {
        approval,
        message: `Direct dispatch halted: ${policyCheck.reason}. Approval request #${approval._id} generated in Approval Center.`
      }
    });
  }

  // Dispatch email
  const sendResult = await emailService.sendRetentionEmail({
    to: targetEmail,
    subject: subject || `Special Retention Update for #${entityId}`,
    body: body || 'Retention communication message.'
  });

  // Automatically record this intervention in RetentionAction
  const action = await RetentionAction.create({
    datasetId,
    userId: req.user._id,
    domain,
    entityId,
    riskScore: recommendation?.riskScore,
    riskTier: recommendation?.riskTier,
    recommendation: recommendation?.primaryRecommendation?.title || 'Personalized Retention Outreach',
    actionType: resolvedActionType,
    status: 'offer_sent',
    notes: `Retention message dispatched to ${targetEmail}. Subject: ${subject || 'Retention Update'}`,
    followUpDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  });

  await ActivityLog.create({
    userId: req.user._id,
    datasetId,
    action: 'retention_email_sent',
    details: `Email sent to ${targetEmail} for entity #${entityId}`,
    status: 'success'
  });

  res.status(200).json({
    success: true,
    data: {
      message: `Message sent successfully to ${targetEmail}`,
      recipient: targetEmail,
      messageId: sendResult.messageId,
      previewUrl: sendResult.previewUrl,
      action
    }
  });
});

// ─────────────────────────────────────────────
// LOG RETENTION ACTION
// POST /api/retention/actions
// ─────────────────────────────────────────────

exports.createAction = asyncHandler(async (req, res) => {
  const {
    datasetId, entityId, actionType, notes, followUpDate,
    recommendation, campaignId, status
  } = req.body;

  if (!datasetId || !entityId || !actionType) {
    return res.status(400).json({ success: false, message: 'datasetId, entityId, and actionType are required.' });
  }

  const dataset = await verifyDatasetAccess(datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  // Get risk info from recommendation
  const rec = await RetentionRecommendation.findOne({ datasetId, entityId });
  const domain = dataset.retentionType || 'customer';

  // Policy Governance Check
  const policyCheck = evaluatePolicy({
    domain,
    actionType,
    riskTier: rec?.riskTier || 'medium',
    userRole: req.user.role,
    isAutomated: false
  });

  if (policyCheck.decision === 'BLOCKED') {
    return res.status(403).json({
      success: false,
      message: `Action blocked by policy governance: ${policyCheck.reason}`,
      policyDecision: policyCheck.decision,
      policyId: policyCheck.policyId
    });
  }

  // If policy requires human approval for sensitive actions
  if (policyCheck.decision === 'HUMAN_APPROVAL' && req.user.role !== 'admin' && (domain !== 'employee' || req.user.role !== 'hr_admin')) {
    const approval = await approvalService.createApprovalRequest({
      datasetId,
      entityId,
      domain,
      recommendationTitle: recommendation || rec?.primaryRecommendation?.title || 'Manual Action',
      proposedAction: actionType,
      riskScore: rec?.riskScore,
      riskTier: rec?.riskTier,
      supportingFactors: rec?.riskFactors || [],
      policyDecision: policyCheck.decision,
      policyReason: policyCheck.reason,
      policyId: policyCheck.policyId,
      requiredRole: policyCheck.requiredRole,
      actionData: {
        actionType,
        notes,
        followUpDate,
        campaignId,
        status: status || 'pending'
      }
    }, req.user);

    return res.status(200).json({
      success: true,
      approvalRequired: true,
      data: {
        approval,
        message: `Action submitted for human approval: ${policyCheck.reason}.`
      }
    });
  }

  const action = await RetentionAction.create({
    datasetId,
    userId: req.user._id,
    domain,
    entityId,
    riskScore: rec?.riskScore,
    riskTier: rec?.riskTier,
    recommendation: recommendation || rec?.primaryRecommendation?.title,
    actionType,
    campaignId: campaignId || undefined,
    status: status || 'pending',
    notes: notes || '',
    followUpDate: followUpDate || undefined
  });

  // Update campaign stats if linked
  if (campaignId) {
    const statusToField = {
      'contacted': 'stats.contacted',
      'offer_sent': 'stats.offerSent',
      'retained': 'stats.retained',
      'churned': 'stats.churned'
    };
    const field = statusToField[status];
    if (field) {
      await RetentionCampaign.findByIdAndUpdate(campaignId, { $inc: { [field]: 1 } });
    }
  }

  await ActivityLog.create({
    userId: req.user._id,
    datasetId,
    action: 'retention_action_logged',
    details: `Action: ${actionType} for entity ${entityId}`,
    status: 'success'
  });

  res.status(201).json({ success: true, data: action });
});

// ─────────────────────────────────────────────
// GET ACTIONS FOR DATASET
// GET /api/retention/actions/:datasetId
// ─────────────────────────────────────────────

exports.getActions = asyncHandler(async (req, res) => {
  const dataset = await verifyDatasetAccess(req.params.datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  const { entityId, status, campaignId, page = 1, limit = 50 } = req.query;
  const filter = { datasetId: dataset._id };
  if (entityId) filter.entityId = entityId;
  if (status) filter.status = status;
  if (campaignId) filter.campaignId = campaignId;

  const total = await RetentionAction.countDocuments(filter);
  const actions = await RetentionAction.find(filter)
    .sort('-createdAt')
    .skip((parseInt(page) - 1) * parseInt(limit))
    .limit(parseInt(limit))
    .populate('userId', 'fullName');

  res.status(200).json({
    success: true,
    data: {
      actions,
      pagination: { total, page: parseInt(page), limit: parseInt(limit), pages: Math.ceil(total / parseInt(limit)) }
    }
  });
});

// ─────────────────────────────────────────────
// UPDATE ACTION (status / outcome)
// PATCH /api/retention/actions/:actionId
// ─────────────────────────────────────────────

exports.updateAction = asyncHandler(async (req, res) => {
  const action = await RetentionAction.findById(req.params.actionId);
  if (!action) {
    return res.status(404).json({ success: false, message: 'Action not found.' });
  }

  const dataset = await verifyDatasetAccess(action.datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(403).json({ success: false, message: 'Access denied.' });
  }

  const allowedFields = ['status', 'outcome', 'outcomeNotes', 'outcomeDate', 'notes', 'followUpDate'];
  allowedFields.forEach(field => {
    if (req.body[field] !== undefined) action[field] = req.body[field];
  });

  if (req.body.outcome && !action.outcomeDate) {
    action.outcomeDate = new Date();
  }

  await action.save();

  // Update campaign stats on outcome
  if (action.campaignId && req.body.outcome) {
    if (req.body.outcome === 'retained') {
      await RetentionCampaign.findByIdAndUpdate(action.campaignId, {
        $inc: { 'stats.retained': 1, 'stats.responded': 1 }
      });
    } else if (req.body.outcome === 'churned') {
      await RetentionCampaign.findByIdAndUpdate(action.campaignId, {
        $inc: { 'stats.churned': 1 }
      });
    }
  }

  res.status(200).json({ success: true, data: action });
});

// ─────────────────────────────────────────────
// CREATE CAMPAIGN
// POST /api/retention/campaigns
// ─────────────────────────────────────────────

exports.createCampaign = asyncHandler(async (req, res) => {
  const { datasetId, name, description, targetCriteria, channel, offerType, startDate, endDate } = req.body;

  if (!datasetId || !name) {
    return res.status(400).json({ success: false, message: 'datasetId and name are required.' });
  }

  const dataset = await verifyDatasetAccess(datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  // Count how many entities match the targeting criteria
  const matchFilter = { datasetId };
  if (targetCriteria?.riskTiers?.length) {
    matchFilter.riskTier = { $in: targetCriteria.riskTiers };
  }
  if (targetCriteria?.minRiskScore) {
    matchFilter.riskScore = { $gte: targetCriteria.minRiskScore };
  }
  if (targetCriteria?.priorityTier && targetCriteria.priorityTier !== 'all') {
    matchFilter.priorityTier = targetCriteria.priorityTier;
  }

  const targeted = await RetentionRecommendation.countDocuments(matchFilter);

  const campaign = await RetentionCampaign.create({
    datasetId,
    userId: req.user._id,
    domain: dataset.retentionType || 'customer',
    name,
    description,
    targetCriteria: targetCriteria || {},
    channel: channel || 'manual',
    offerType,
    status: 'active',
    stats: { targeted, contacted: 0, offerSent: 0, responded: 0, retained: 0, churned: 0 },
    startDate: startDate || new Date(),
    endDate
  });

  res.status(201).json({ success: true, data: campaign });
});

// ─────────────────────────────────────────────
// GET CAMPAIGNS FOR DATASET
// GET /api/retention/campaigns/:datasetId
// ─────────────────────────────────────────────

exports.getCampaigns = asyncHandler(async (req, res) => {
  const dataset = await verifyDatasetAccess(req.params.datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  const campaigns = await RetentionCampaign.find({ datasetId: dataset._id }).sort('-createdAt');

  // Compute derived metrics
  const enriched = campaigns.map(c => {
    const s = c.stats;
    const retentionRate = s.targeted > 0 ? Math.round((s.retained / s.targeted) * 100) : 0;
    const responseRate = s.contacted > 0 ? Math.round((s.responded / s.contacted) * 100) : 0;
    const conversionRate = s.contacted > 0 ? Math.round((s.retained / s.contacted) * 100) : 0;
    return { ...c.toObject(), metrics: { retentionRate, responseRate, conversionRate } };
  });

  res.status(200).json({ success: true, data: enriched });
});

// ─────────────────────────────────────────────
// GET CAMPAIGN DETAIL + PERFORMANCE
// GET /api/retention/campaigns/detail/:campaignId
// ─────────────────────────────────────────────

exports.getCampaignDetail = asyncHandler(async (req, res) => {
  const campaign = await RetentionCampaign.findById(req.params.campaignId);
  if (!campaign) {
    return res.status(404).json({ success: false, message: 'Campaign not found.' });
  }

  const dataset = await verifyDatasetAccess(campaign.datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(403).json({ success: false, message: 'Access denied.' });
  }

  // Aggregate actions for this campaign
  const actionStats = await RetentionAction.aggregate([
    { $match: { campaignId: campaign._id } },
    { $group: { _id: '$status', count: { $sum: 1 } } }
  ]);

  const outcomeStats = await RetentionAction.aggregate([
    { $match: { campaignId: campaign._id } },
    { $group: { _id: '$outcome', count: { $sum: 1 } } }
  ]);

  const actionTypeStats = await RetentionAction.aggregate([
    { $match: { campaignId: campaign._id } },
    { $group: { _id: '$actionType', count: { $sum: 1 } } }
  ]);

  const s = campaign.stats;
  const metrics = {
    retentionRate: s.targeted > 0 ? Math.round((s.retained / s.targeted) * 100 * 10) / 10 : 0,
    responseRate: s.contacted > 0 ? Math.round((s.responded / s.contacted) * 100 * 10) / 10 : 0,
    conversionRate: s.contacted > 0 ? Math.round((s.retained / s.contacted) * 100 * 10) / 10 : 0
  };

  res.status(200).json({
    success: true,
    data: {
      campaign,
      metrics,
      actionStatusBreakdown: actionStats,
      outcomeBreakdown: outcomeStats,
      actionTypeBreakdown: actionTypeStats
    }
  });
});

// ─────────────────────────────────────────────
// UPDATE CAMPAIGN STATUS
// PATCH /api/retention/campaigns/:campaignId
// ─────────────────────────────────────────────

exports.updateCampaign = asyncHandler(async (req, res) => {
  const campaign = await RetentionCampaign.findById(req.params.campaignId);
  if (!campaign) {
    return res.status(404).json({ success: false, message: 'Campaign not found.' });
  }

  const dataset = await verifyDatasetAccess(campaign.datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(403).json({ success: false, message: 'Access denied.' });
  }

  const allowedFields = ['name', 'description', 'status', 'channel', 'offerType', 'endDate'];
  allowedFields.forEach(field => {
    if (req.body[field] !== undefined) campaign[field] = req.body[field];
  });

  await campaign.save();
  res.status(200).json({ success: true, data: campaign });
});

// ─────────────────────────────────────────────
// RETENTION DASHBOARD STATS
// GET /api/retention/dashboard/:datasetId
// ─────────────────────────────────────────────

exports.getRetentionDashboard = asyncHandler(async (req, res) => {
  const dataset = await verifyDatasetAccess(req.params.datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  const filter = { datasetId: dataset._id };

  // Recommendation stats
  const totalRecs = await RetentionRecommendation.countDocuments(filter);
  const criticalCount = await RetentionRecommendation.countDocuments({ ...filter, riskTier: 'critical' });
  const highCount = await RetentionRecommendation.countDocuments({ ...filter, riskTier: 'high' });
  const criticalPriorityCount = await RetentionRecommendation.countDocuments({ ...filter, priorityTier: 'critical' });

  // Risk distribution
  const riskDist = await RetentionRecommendation.aggregate([
    { $match: filter },
    { $group: { _id: '$riskTier', count: { $sum: 1 } } }
  ]);

  // Priority distribution
  const priorityDist = await RetentionRecommendation.aggregate([
    { $match: filter },
    { $group: { _id: '$priorityTier', count: { $sum: 1 } } }
  ]);

  // Segment distribution (for at-risk entities)
  const segmentRiskDist = await RetentionRecommendation.aggregate([
    { $match: { ...filter, $or: [{ riskTier: 'high' }, { riskTier: 'critical' }] } },
    { $group: { _id: '$segmentLabel', count: { $sum: 1 }, avgRisk: { $avg: '$riskScore' } } }
  ]);

  // Action stats
  const totalActions = await RetentionAction.countDocuments(filter);
  const pendingActions = await RetentionAction.countDocuments({ ...filter, status: 'pending' });
  const contactedActions = await RetentionAction.countDocuments({
    ...filter,
    status: { $in: ['contacted', 'offer_sent', 'follow_up_required'] }
  });
  const retainedCount = await RetentionAction.countDocuments({ ...filter, outcome: 'retained' });
  const churnedCount = await RetentionAction.countDocuments({ ...filter, outcome: 'churned' });

  const actionStatusDist = await RetentionAction.aggregate([
    { $match: filter },
    { $group: { _id: '$status', count: { $sum: 1 } } }
  ]);

  // Campaign stats
  const campaigns = await RetentionCampaign.find(filter).select('name status stats');
  const activeCampaigns = campaigns.filter(c => c.status === 'active').length;
  const totalTargeted = campaigns.reduce((sum, c) => sum + (c.stats?.targeted || 0), 0);
  const totalRetained = campaigns.reduce((sum, c) => sum + (c.stats?.retained || 0), 0);
  const campaignRetentionRate = totalTargeted > 0 ? Math.round((totalRetained / totalTargeted) * 100 * 10) / 10 : 0;

  // Estimated overall retention rate (from actions)
  const totalOutcomes = retainedCount + churnedCount;
  const estimatedRetentionRate = totalOutcomes > 0
    ? Math.round((retainedCount / totalOutcomes) * 100 * 10) / 10
    : null;

  res.status(200).json({
    success: true,
    data: {
      domain: dataset.retentionType,
      datasetName: dataset.name,
      // Entity KPIs
      totalEntities: totalRecs,
      highRiskEntities: highCount + criticalCount,
      criticalEntities: criticalCount,
      criticalPriorityEntities: criticalPriorityCount,
      // Action KPIs
      totalActions,
      pendingActions,
      contactedEntities: contactedActions,
      retainedEntities: retainedCount,
      churnedEntities: churnedCount,
      estimatedRetentionRate,
      // Campaign KPIs
      totalCampaigns: campaigns.length,
      activeCampaigns,
      campaignRetentionRate,
      // Charts data
      riskDistribution: riskDist.map(r => ({ name: r._id, value: r.count })),
      priorityDistribution: priorityDist.map(p => ({ name: p._id, value: p.count })),
      segmentRiskDistribution: segmentRiskDist.map(s => ({
        segment: s._id || 'Unknown',
        count: s.count,
        avgRisk: Math.round(s.avgRisk || 0)
      })),
      actionStatusDistribution: actionStatusDist.map(a => ({ name: a._id, value: a.count })),
      campaigns: campaigns.map(c => ({
        name: c.name,
        status: c.status,
        targeted: c.stats?.targeted || 0,
        retained: c.stats?.retained || 0
      }))
    }
  });
});

// ─────────────────────────────────────────────
// WHAT-IF ANALYSIS
// POST /api/retention/what-if
// ─────────────────────────────────────────────

exports.runWhatIf = asyncHandler(async (req, res) => {
  const { datasetId, entityId, modifications } = req.body;

  if (!datasetId || !entityId || !modifications) {
    return res.status(400).json({ success: false, message: 'datasetId, entityId, and modifications are required.' });
  }

  const dataset = await verifyDatasetAccess(datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  const recommendation = await RetentionRecommendation.findOne({ datasetId, entityId });
  if (!recommendation) {
    return res.status(404).json({ success: false, message: 'Entity recommendation not found.' });
  }

  // Apply modifications to a copy of entity data
  const modifiedEntityData = { ...recommendation.entityData, ...modifications };

  // Re-evaluate risk factors with modified data
  const domain = dataset.retentionType || 'customer';
  let newRiskFactors = domain === 'customer'
    ? retentionService.detectCustomerRiskFactors(modifiedEntityData)
    : retentionService.detectEmployeeRiskFactors(modifiedEntityData);

  // Compute attribute-level sensitivity impact
  let totalPointsAdjustment = 0;
  const mods = modifications || {};

  for (const [key, val] of Object.entries(mods)) {
    const k = key.toLowerCase();
    const strVal = String(val).toLowerCase().trim();
    const numVal = parseFloat(val);

    // Customer: Contract terms
    if (k.includes('contract') || k.includes('plan')) {
      if (strVal.includes('two') || strVal.includes('2') || strVal.includes('biennial')) {
        totalPointsAdjustment += 45; // 2-year contract reduces churn risk significantly
      } else if (strVal.includes('one') || strVal.includes('1') || strVal.includes('annual') || strVal.includes('year')) {
        totalPointsAdjustment += 30;
      } else if (strVal.includes('month')) {
        totalPointsAdjustment -= 20; // Month-to-month increases risk
      }
    }

    // Customer: Pricing & Charges
    if (k.includes('charge') || k.includes('price') || k.includes('fee') || k.includes('bill') || k.includes('cost')) {
      if (!isNaN(numVal)) {
        if (numVal < 50) totalPointsAdjustment += 25;
        else if (numVal < 70) totalPointsAdjustment += 15;
        else if (numVal > 95) totalPointsAdjustment -= 20;
      }
    }

    // Customer / Employee: Tenure
    if (k.includes('tenure') || k.includes('yearsatcompany') || k.includes('account_age')) {
      if (!isNaN(numVal)) {
        if (numVal >= 24) totalPointsAdjustment += 20;
        else if (numVal >= 12) totalPointsAdjustment += 10;
        else if (numVal < 6) totalPointsAdjustment -= 15;
      }
    }

    // Customer: Support tickets / complaints
    if (k.includes('ticket') || k.includes('complaint') || k.includes('issue')) {
      if (!isNaN(numVal)) {
        if (numVal === 0) totalPointsAdjustment += 25;
        else if (numVal > 3) totalPointsAdjustment -= 20;
      }
    }

    // Customer / Employee: Satisfaction Score
    if (k.includes('satisfaction') || k.includes('rating') || k.includes('nps') || k.includes('score')) {
      if (!isNaN(numVal)) {
        if (numVal >= 4) totalPointsAdjustment += 30;
        else if (numVal === 3) totalPointsAdjustment += 10;
        else if (numVal <= 2) totalPointsAdjustment -= 25;
      }
    }

    // Employee: OverTime
    if (k.includes('overtime') || k.includes('over_time')) {
      if (['no', 'false', '0', 'n'].includes(strVal)) {
        totalPointsAdjustment += 40; // Removing overtime is huge for retention
      } else if (['yes', 'true', '1', 'y'].includes(strVal)) {
        totalPointsAdjustment -= 30;
      }
    }

    // Employee: Salary / Compensation / Monthly Income
    if (k.includes('salary') || k.includes('income') || k.includes('compensation') || k.includes('rate')) {
      if (!isNaN(numVal) && numVal > 0) {
        totalPointsAdjustment += 25;
      }
    }

    // Employee: Promotion / Years since promotion
    if (k.includes('promotion') || k.includes('lastpromotion')) {
      if (!isNaN(numVal)) {
        if (numVal === 0 || numVal === 1) totalPointsAdjustment += 30;
        else if (numVal > 3) totalPointsAdjustment -= 20;
      }
    }

    // Employee: Work-Life Balance
    if (k.includes('balance') || k.includes('worklife')) {
      if (!isNaN(numVal)) {
        if (numVal >= 3) totalPointsAdjustment += 25;
        else if (numVal < 2) totalPointsAdjustment -= 20;
      }
    }
  }

  // Fallback sensitivity if general custom modification
  if (totalPointsAdjustment === 0 && Object.keys(mods).length > 0) {
    totalPointsAdjustment = Object.keys(mods).length * 15;
  }

  const baseRisk = recommendation.riskScore || 50;
  const scenarioRiskScore = Math.min(100, Math.max(5, baseRisk - totalPointsAdjustment));

  let scenarioRiskTier;
  if (scenarioRiskScore <= 25) scenarioRiskTier = 'low';
  else if (scenarioRiskScore <= 50) scenarioRiskTier = 'medium';
  else if (scenarioRiskScore <= 75) scenarioRiskTier = 'high';
  else scenarioRiskTier = 'critical';

  // If score dropped significantly, clear generic high-risk factor
  if (scenarioRiskScore < 50 && newRiskFactors.length === 0) {
    newRiskFactors = [];
  }

  const scenarioRecommendations = domain === 'customer'
    ? retentionService.generateCustomerRecommendation(scenarioRiskScore, scenarioRiskTier, modifiedEntityData, newRiskFactors)
    : retentionService.generateEmployeeRecommendation(scenarioRiskScore, scenarioRiskTier, modifiedEntityData, newRiskFactors);

  res.status(200).json({
    success: true,
    data: {
      disclaimer: 'This is a model-estimated scenario simulation, not a causal prediction. Results are approximations based on available risk factors.',
      original: {
        riskScore: recommendation.riskScore,
        riskTier: recommendation.riskTier,
        riskFactors: recommendation.riskFactors
      },
      scenario: {
        modifications,
        riskScore: Math.round(scenarioRiskScore),
        riskTier: scenarioRiskTier,
        riskFactors: newRiskFactors,
        riskChange: Math.round(scenarioRiskScore - baseRisk),
        primaryRecommendation: scenarioRecommendations[0] || null
      }
    }
  });
});
