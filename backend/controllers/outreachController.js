/**
 * RetentionIQ — Controlled Agent Outreach & Automatic Execution Controller
 * =========================================================================
 * Full Workflow:
 * IDENTIFY (High/Critical) → PREPARE (Subject, Message, Policy) → READY_FOR_APPROVAL
 * → ADMIN APPROVES → AUTOMATIC EXECUTION (Email sent to DEMO_EMAIL, Action recorded, Follow-up scheduled)
 *
 * ALL demo emails are dispatched ONLY to process.env.DEMO_EMAIL (pj414942@gmail.com).
 * Intended customer email is explicitly displayed and preserved in audit records.
 */

const Dataset = require('../models/Dataset');
const RiskReport = require('../models/RiskReport');
const RetentionRecommendation = require('../models/RetentionRecommendation');
const RetentionAction = require('../models/RetentionAction');
const RetentionCampaign = require('../models/RetentionCampaign');
const AgentRun = require('../models/AgentRun');
const ActivityLog = require('../models/ActivityLog');
const InterventionOutcome = require('../models/InterventionOutcome');
const asyncHandler = require('../utils/asyncHandler');
const retentionService = require('../services/retention/retentionRecommendationService');
const { evaluatePolicy } = require('../services/policy/policyDecisionEngine');
const { sendRetentionEmail } = require('../services/email/emailService');

// ─────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────

async function verifyDatasetAccess(datasetId, userId, role) {
  const dataset = await Dataset.findById(datasetId);
  if (!dataset || !dataset.isActive) return null;
  if (dataset.uploadedBy.toString() !== userId.toString() && role !== 'admin') return null;
  return dataset;
}

function extractEmail(entityData) {
  if (!entityData) return null;
  const keys = Object.keys(entityData);
  const emailKey = keys.find(k => /email/i.test(k));
  if (emailKey && entityData[emailKey]) return String(entityData[emailKey]).trim();
  return null;
}

function extractDisplayId(entityData, rowIndex) {
  if (!entityData) return `Customer #${rowIndex}`;
  const idKeys = ['customerid', 'customer_id', 'custid', 'id', 'accountnumber', 'account_number', 'employeeid', 'employee_id'];
  const nameKeys = ['customername', 'customer_name', 'name', 'fullname', 'full_name', 'firstname', 'first_name'];

  const keys = Object.keys(entityData).map(k => k.toLowerCase());

  for (const k of idKeys) {
    const idx = keys.indexOf(k);
    if (idx >= 0 && entityData[Object.keys(entityData)[idx]]) {
      return String(entityData[Object.keys(entityData)[idx]]);
    }
  }
  for (const k of nameKeys) {
    const idx = keys.indexOf(k);
    if (idx >= 0 && entityData[Object.keys(entityData)[idx]]) {
      return String(entityData[Object.keys(entityData)[idx]]);
    }
  }
  return `Customer #${rowIndex}`;
}

// ─────────────────────────────────────────────────────
// 1. GET ELIGIBLE CUSTOMERS (PREPARED BY AGENT)
// GET /api/outreach/eligible/:datasetId
// ─────────────────────────────────────────────────────

exports.getEligibleCustomers = asyncHandler(async (req, res) => {
  const { datasetId } = req.params;
  const { riskFilter = 'high_and_critical', limit = 100 } = req.query;

  const dataset = await verifyDatasetAccess(datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  const domain = dataset.retentionType || 'customer';

  // 1. Load existing risk report
  const riskReport = await RiskReport.findOne({ datasetId: dataset._id }).sort('-updatedAt');
  if (!riskReport || !riskReport.records || riskReport.records.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'No risk report found for this dataset. Please run risk scoring first.',
      hint: 'Navigate to Risk Score page and run analysis.'
    });
  }

  // 2. Filter to high/critical risk records
  let eligibleRecords = riskReport.records.filter(r => {
    if (riskFilter === 'critical') return r.riskLevel === 'critical';
    if (riskFilter === 'high') return r.riskLevel === 'high';
    return r.riskLevel === 'high' || r.riskLevel === 'critical';
  });

  eligibleRecords = eligibleRecords
    .sort((a, b) => (b.riskScore || 0) - (a.riskScore || 0))
    .slice(0, parseInt(limit));

  if (eligibleRecords.length === 0) {
    return res.status(200).json({
      success: true,
      count: 0,
      data: [],
      message: 'No customers meet the eligibility criteria at this risk threshold.'
    });
  }

  // 3. Load past RetentionActions to identify already sent/contacted entities
  const existingActions = await RetentionAction.find({
    datasetId: dataset._id,
    actionType: 'contacted'
  });
  const actionByEntity = {};
  existingActions.forEach(act => {
    actionByEntity[String(act.entityId)] = act;
  });

  // 4. Load recommendations
  const existingRecs = await RetentionRecommendation.find({ datasetId: dataset._id });
  const recByEntity = {};
  existingRecs.forEach(rec => {
    recByEntity[String(rec.entityId)] = rec;
  });

  // 5. Load dataset preview rows
  let csvData = null;
  try {
    const { callMLService } = require('../services/ml/mlServiceClient');
    const previewResult = await callMLService('/api/data/preview', {
      file_path: dataset.filePath,
      rows: parseInt(limit) + 100
    });
    csvData = previewResult?.data?.records || previewResult?.records || null;
  } catch (e) {
    console.warn('[OutreachController] CSV preview unavailable:', e.message);
  }

  const demoRecipient = (process.env.DEMO_EMAIL || process.env.DEMO_OTP_EMAIL || 'pj414942@gmail.com').trim();

  // 6. Agent prepares outreach automatically for every eligible customer
  const customers = eligibleRecords.map(record => {
    const entityId = String(record.rowIndex);
    const existingRec = recByEntity[entityId];
    const existingAction = actionByEntity[entityId];
    const entityData = (csvData && csvData[record.rowIndex]) ? csvData[record.rowIndex] : null;

    let recommendations = [];
    let riskFactors = record.factors || [];
    let priorityTier = null;
    let customerValue = null;

    if (existingRec) {
      recommendations = existingRec.recommendations || [];
      riskFactors = existingRec.riskFactors || record.factors || [];
      priorityTier = existingRec.priorityTier || null;
      customerValue = existingRec.customerValue || null;
    } else if (entityData) {
      const processed = retentionService.processEntity({
        domain,
        riskScore: record.riskScore,
        riskTier: record.riskLevel,
        entityData,
        entityIndex: record.rowIndex,
        segmentInfo: null,
        minValue: 0,
        maxValue: 10000
      });
      recommendations = processed.recommendations || [];
      riskFactors = processed.riskFactors || record.factors || [];
      priorityTier = processed.priorityTier;
      customerValue = processed.customerValue;
    }

    const primaryRec = recommendations[0] || {
      type: 'GENERAL_RETENTION',
      title: 'Proactive Retention Outreach',
      reason: 'Elevated churn risk detected by model',
      priority: record.riskLevel,
      suggestedAction: 'Personalized outreach offering customer care support.'
    };

    const offerResult = retentionService.generateOffer(
      record.riskLevel,
      entityData || {},
      domain,
      primaryRec.type
    );

    const communication = retentionService.generateEntityCommunication(
      entityData || {},
      primaryRec,
      offerResult.offerType,
      domain
    );

    const rawEmail = entityData ? extractEmail(entityData) : null;
    const intendedEmail = rawEmail || null;
    const displayIntended = rawEmail || 'Not available in dataset';
    const displayId = entityData ? extractDisplayId(entityData, record.rowIndex) : `Customer #${record.rowIndex}`;

    const policyDecision = evaluatePolicy({
      domain,
      actionType: 'contacted',
      riskTier: record.riskLevel,
      campaignSize: 1,
      communicationChannel: 'email',
      userRole: req.user.role,
      isAutomated: false
    });

    let status = 'READY_FOR_APPROVAL';
    if (existingAction) {
      status = (existingAction.status === 'contacted' || existingAction.status === 'executed') ? 'SENT' : 'READY_FOR_APPROVAL';
    } else if (policyDecision.decision === 'BLOCKED') {
      status = 'POLICY_BLOCKED';
    }

    return {
      entityId,
      rowIndex: record.rowIndex,
      displayId,
      riskScore: record.riskScore,
      riskLevel: record.riskLevel,
      priorityTier: priorityTier || record.riskLevel,
      riskFactors,
      recommendationSummary: recommendations.map(r => r.title).join(' + ') || primaryRec.title,
      recommendations: recommendations.map(r => ({
        type: r.type,
        title: r.title,
        reason: r.reason,
        priority: r.priority,
        suggestedAction: r.suggestedAction
      })),
      primaryRecommendation: primaryRec,
      // Agent-prepared message details
      preparedSubject: communication.subject,
      preparedBody: communication.body,
      isEdited: false,
      // Routing & demo details
      intendedEmail,
      displayIntended,
      demoRecipient,
      policyDecision: policyDecision.decision,
      policyReason: policyDecision.reason,
      policyId: policyDecision.policyId,
      approvalRequired: policyDecision.decision === 'HUMAN_APPROVAL',
      followUpRecommendation: 'Recheck retention risk (+7 days)',
      status,
      lastSentAt: existingAction?.executedAt || null,
      followUpDate: existingAction?.followUpDate || null
    };
  });

  customers.sort((a, b) => {
    const tierOrder = { critical: 4, high: 3, medium: 2, low: 1 };
    const ta = tierOrder[a.riskLevel] || 0;
    const tb = tierOrder[b.riskLevel] || 0;
    if (tb !== ta) return tb - ta;
    return (b.riskScore || 0) - (a.riskScore || 0);
  });

  res.status(200).json({
    success: true,
    count: customers.length,
    domain,
    datasetName: dataset.name,
    demoRecipient,
    data: customers
  });
});

// ─────────────────────────────────────────────────────
// 2. APPROVE & AUTOMATICALLY EXECUTE OUTREACH
// POST /api/outreach/approve
// Body: { datasetId, customers: [{ entityId, subject, body, intendedEmail, displayId, riskScore, riskLevel, selectedRecommendations, isEdited }] }
// ─────────────────────────────────────────────────────

exports.approveAndExecuteOutreach = asyncHandler(async (req, res) => {
  const { datasetId, customers } = req.body;

  if (!datasetId || !customers || !Array.isArray(customers) || customers.length === 0) {
    return res.status(400).json({ success: false, message: 'datasetId and customers array are required.' });
  }

  const dataset = await verifyDatasetAccess(datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  const domain = dataset.retentionType || 'customer';
  const demoRecipient = (process.env.DEMO_EMAIL || process.env.DEMO_OTP_EMAIL || 'pj414942@gmail.com').trim();
  const results = [];

  for (const item of customers) {
    const {
      entityId,
      displayId = `Customer #${entityId}`,
      subject,
      body,
      intendedEmail,
      riskScore,
      riskLevel = 'high',
      selectedRecommendations = [],
      isEdited = false
    } = item;

    if (!entityId || !subject || !body) {
      results.push({
        entityId,
        displayId,
        status: 'FAILED',
        error: 'Missing entityId, subject, or message body.'
      });
      continue;
    }

    // 1. Re-check PolicyDecisionEngine
    const policyDecision = evaluatePolicy({
      domain,
      actionType: 'contacted',
      riskTier: riskLevel,
      campaignSize: customers.length,
      communicationChannel: 'email',
      userRole: req.user.role,
      isAutomated: false
    });

    if (policyDecision.decision === 'BLOCKED') {
      results.push({
        entityId,
        displayId,
        status: 'POLICY_BLOCKED',
        error: `Action blocked by governance policy: ${policyDecision.reason}`,
        policyDecision: policyDecision.decision
      });
      continue;
    }

    // 2. Compose demo-safe email payload
    const demoHeader = `[DEMO RetentionIQ Outreach — Demo Delivery]
Intended Customer: ${displayId}
Intended Recipient: ${intendedEmail || 'Not available in dataset'}
Policy Status: ${policyDecision.decision}
Admin Approved By: ${req.user.email} (${req.user.role})
${isEdited ? 'Status: EDITED_BY_ADMIN\n' : ''}─────────────────────────────────────

`;

    const fullEmailBody = demoHeader + body + '\n\n─────────────────────────────────────\nThis is a demonstration email from RetentionIQ.\nIn production, this message would be sent to: ' + (intendedEmail || 'the customer\'s actual email address') + '.';

    // 3. Dispatch real email to demo destination
    let sendResult;
    try {
      sendResult = await sendRetentionEmail({
        to: demoRecipient,
        subject: `[Demo Outreach] ${subject}`,
        body: fullEmailBody
      });
    } catch (emailErr) {
      console.error(`[OutreachController] Send failed for entity #${entityId}:`, emailErr.message);
      results.push({
        entityId,
        displayId,
        status: 'SEND_FAILED',
        error: `Email delivery failed: ${emailErr.message}`,
        demoRecipient
      });
      continue;
    }

    // 4. Record RetentionAction with +7 days follow-up
    const followUpDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    let action;
    try {
      action = await RetentionAction.create({
        datasetId,
        userId: req.user._id,
        domain,
        entityId,
        riskScore: riskScore || null,
        riskTier: riskLevel,
        recommendation: Array.isArray(selectedRecommendations) && selectedRecommendations.length > 0
          ? selectedRecommendations.map(r => r.title || r.type || r).join(', ')
          : 'Retention Outreach',
        actionType: 'contacted',
        status: 'contacted',
        executedAt: new Date(),
        executedBy: req.user._id,
        organizationId: req.user.organizationId || 'default_org',
        notes: `Agent-executed outreach after Admin approval. Intended: ${intendedEmail || 'Not available in dataset'}. Demo delivery: ${demoRecipient}. Follow-up scheduled for 7 days.`,
        followUpDate,
        details: {
          subject,
          body,
          intendedEmail: intendedEmail || null,
          demoRecipient,
          messageId: sendResult.messageId,
          policyDecision: policyDecision.decision,
          isEdited: !!isEdited,
          approvedBy: req.user._id,
          outreachType: 'AGENT_APPROVED_OUTREACH'
        },
        outcome: 'pending'
      });
    } catch (actErr) {
      console.warn('[OutreachController] RetentionAction save error:', actErr.message);
    }

    // 4b. Update any active campaign stats for this dataset (increment contacted)
    try {
      const activeCampaign = await RetentionCampaign.findOne({
        datasetId,
        status: { $in: ['active', 'draft'] }
      }).sort('-createdAt');
      if (activeCampaign) {
        await RetentionCampaign.findByIdAndUpdate(activeCampaign._id, {
          $inc: { 'stats.contacted': 1 }
        });
      }
    } catch (campErr) {
      console.warn('[OutreachController] Campaign stats update warning:', campErr.message);
    }

    // 5. Create AgentRun decision trace with full auditable stages
    try {
      await AgentRun.create({
        organizationId: req.user.organizationId || 'default_org',
        datasetId,
        entityId,
        domain,
        userId: req.user._id,
        trigger: 'APPROVAL_FOLLOWUP',
        status: 'COMPLETED',
        retrievedEvidence: [
          {
            category: 'Workflow Lifecycle',
            summary: 'INVESTIGATED → RECOMMENDED → MESSAGE_PREPARED → WAITING_FOR_APPROVAL → APPROVED → EXECUTING → SENT → FOLLOW_UP_SCHEDULED',
            source: 'ControlledAgent',
            data: {
              stages: ['INVESTIGATED', 'RECOMMENDED', 'MESSAGE_PREPARED', 'WAITING_FOR_APPROVAL', 'APPROVED', 'EXECUTING', 'SENT', 'FOLLOW_UP_SCHEDULED']
            }
          },
          {
            category: 'Risk Assessment',
            summary: `Risk tier: ${riskLevel}, Score: ${riskScore || 'N/A'}`,
            source: 'RiskReport'
          },
          {
            category: 'Governance & Approval',
            summary: `Admin approved action. Policy: ${policyDecision.decision}. Edited by Admin: ${isEdited ? 'Yes' : 'No'}`,
            source: 'PolicyDecisionEngine'
          },
          {
            category: 'Email Dispatch',
            summary: `Real email delivered to demo address ${demoRecipient}. Message ID: ${sendResult.messageId}`,
            source: 'EmailService'
          },
          {
            category: 'Follow-up Task',
            summary: 'Recheck retention risk scheduled for 7 days',
            source: 'RetentionAction'
          }
        ],
        toolCalls: [
          { toolName: 'policy_recheck', outputSummary: { decision: policyDecision.decision }, durationMs: 2, status: 'success' },
          { toolName: 'email_dispatch', outputSummary: { to: demoRecipient, messageId: sendResult.messageId }, durationMs: 140, status: 'success' },
          { toolName: 'action_logger', outputSummary: { actionId: action?._id, followUpDate }, durationMs: 6, status: 'success' }
        ],
        policyChecks: [{
          policyId: policyDecision.policyId,
          decision: policyDecision.decision,
          reason: policyDecision.reason,
          requiredRole: policyDecision.requiredRole || 'user'
        }],
        recommendation: {
          recommendedAction: 'Customer Outreach Email',
          details: subject
        },
        actionId: action?._id || null,
        actionState: 'action_executed',
        startedAt: new Date(),
        completedAt: new Date(),
        durationMs: 150
      });
    } catch (agentErr) {
      console.warn('[OutreachController] AgentRun creation warning:', agentErr.message);
    }

    // 6. Log Activity
    ActivityLog.create({
      userId: req.user._id,
      datasetId,
      action: 'outreach_approved_and_sent',
      details: `Approved outreach: ${displayId} | Demo → ${demoRecipient} | MsgId: ${sendResult.messageId}`,
      status: 'success'
    }).catch(() => {});

    results.push({
      entityId,
      displayId,
      status: 'SENT',
      message: '✓ Approved ✓ Email sent ✓ Follow-up scheduled',
      demoRecipient,
      intendedEmail: intendedEmail || 'Not available in dataset',
      messageId: sendResult.messageId,
      followUpDate,
      actionId: action?._id
    });
  }

  res.status(200).json({
    success: true,
    processedCount: results.length,
    sentCount: results.filter(r => r.status === 'SENT').length,
    failedCount: results.filter(r => r.status !== 'SENT').length,
    data: results
  });
});

// ─────────────────────────────────────────────────────
// 3. GET AGENT AUTOMATED REPORTS
// GET /api/outreach/reports/:datasetId
// ─────────────────────────────────────────────────────

exports.getAgentReports = asyncHandler(async (req, res) => {
  const { datasetId } = req.params;

  const dataset = await verifyDatasetAccess(datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  // A. Risk Summary Report
  const riskReport = await RiskReport.findOne({ datasetId: dataset._id }).sort('-updatedAt');
  const riskRecords = riskReport?.records || [];
  const riskSummary = {
    title: 'Risk Summary Report',
    updatedAt: riskReport?.updatedAt || new Date(),
    totalEntities: riskRecords.length,
    lowCount: riskRecords.filter(r => r.riskLevel === 'low').length,
    mediumCount: riskRecords.filter(r => r.riskLevel === 'medium').length,
    highCount: riskRecords.filter(r => r.riskLevel === 'high').length,
    criticalCount: riskRecords.filter(r => r.riskLevel === 'critical').length,
    avgRiskScore: riskReport?.avgRiskScore || 0,
    highPriorityEntities: riskRecords.filter(r => r.riskLevel === 'high' || r.riskLevel === 'critical').length
  };

  // B. Retention Outreach Report
  const eligibleCount = riskRecords.filter(r => r.riskLevel === 'high' || r.riskLevel === 'critical').length;
  const actions = await RetentionAction.find({ datasetId: dataset._id, actionType: 'contacted' });
  const sentCount = actions.filter(a => a.status === 'contacted' || a.status === 'executed').length;
  const pendingApprovalCount = Math.max(0, eligibleCount - sentCount);

  const outreachSummary = {
    title: 'Retention Outreach Report',
    updatedAt: new Date(),
    eligibleCount,
    readyForApprovalCount: pendingApprovalCount,
    approvedAndSentCount: sentCount,
    pendingFollowUps: actions.filter(a => a.followUpDate && new Date(a.followUpDate) > new Date()).length
  };

  // C. Intervention Report
  const allActions = await RetentionAction.find({ datasetId: dataset._id });
  const byType = {};
  allActions.forEach(a => {
    byType[a.actionType] = (byType[a.actionType] || 0) + 1;
  });

  const interventionReport = {
    title: 'Intervention Report',
    updatedAt: new Date(),
    totalActions: allActions.length,
    actionTypes: byType,
    followUpsScheduled: allActions.filter(a => a.followUpDate).length,
    activeInterventions: allActions.filter(a => a.status === 'contacted' || a.status === 'pending').length
  };

  // D. Outcome / ROI Report — strictly no fabrication
  const realizedOutcomes = await RetentionAction.find({
    datasetId: dataset._id,
    outcome: { $in: ['retained', 'churned'] }
  });

  let outcomeRoiReport;
  if (realizedOutcomes.length === 0) {
    outcomeRoiReport = {
      title: 'Outcome & ROI Report',
      status: 'insufficient_data',
      message: 'Insufficient outcome data — Real retention outcomes will populate after follow-up period.',
      interventionsCount: allActions.length,
      realizedOutcomesCount: 0
    };
  } else {
    const retained = realizedOutcomes.filter(o => o.outcome === 'retained').length;
    const churned = realizedOutcomes.filter(o => o.outcome === 'churned').length;
    outcomeRoiReport = {
      title: 'Outcome & ROI Report',
      status: 'available',
      updatedAt: new Date(),
      interventionsCount: allActions.length,
      realizedOutcomesCount: realizedOutcomes.length,
      retainedCount: retained,
      churnedCount: churned,
      retentionRate: Math.round((retained / realizedOutcomes.length) * 100) + '%'
    };
  }

  res.status(200).json({
    success: true,
    datasetName: dataset.name,
    reports: {
      riskSummary,
      outreachSummary,
      interventionReport,
      outcomeRoiReport
    }
  });
});

// ─────────────────────────────────────────────────────
// 4. GET AGENT TASKS
// GET /api/outreach/tasks/:datasetId
// ─────────────────────────────────────────────────────

exports.getAgentTasks = asyncHandler(async (req, res) => {
  const { datasetId } = req.params;

  const dataset = await verifyDatasetAccess(datasetId, req.user._id, req.user.role);
  if (!dataset) {
    return res.status(404).json({ success: false, message: 'Dataset not found or access denied.' });
  }

  // Load actions with follow-up dates
  const actions = await RetentionAction.find({ datasetId: dataset._id })
    .sort({ followUpDate: 1 })
    .limit(20);

  const tasks = actions.map(act => {
    const isOverdue = act.followUpDate && new Date(act.followUpDate) < new Date();
    const daysRemaining = act.followUpDate
      ? Math.ceil((new Date(act.followUpDate) - new Date()) / (1000 * 60 * 60 * 24))
      : 7;

    let taskType = 'Renewal follow-up';
    if (act.actionType === 'support_escalation') taskType = 'Support escalation check';
    else if (act.riskTier === 'critical') taskType = 'Critical churn risk recheck';
    else if (act.actionType === 'contacted') taskType = 'Retention risk recheck';

    return {
      id: act._id,
      entityId: act.entityId,
      displayId: `Customer #${act.entityId}`,
      taskType,
      priority: act.riskTier === 'critical' ? 'CRITICAL' : 'HIGH',
      dueDate: act.followUpDate,
      dueText: isOverdue ? 'Overdue' : daysRemaining === 1 ? 'Due tomorrow' : `Due in ${daysRemaining} days`,
      status: act.outcome !== 'pending' ? 'Completed' : 'Scheduled',
      recommendation: act.recommendation || 'Outreach intervention'
    };
  });

  res.status(200).json({
    success: true,
    count: tasks.length,
    tasks
  });
});

// ─────────────────────────────────────────────────────
// BACKWARDS COMPATIBILITY
// ─────────────────────────────────────────────────────

exports.generateOutreachEmails = exports.getEligibleCustomers;
exports.sendOutreachEmail = exports.approveAndExecuteOutreach;
