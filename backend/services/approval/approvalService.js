/**
 * RetentionIQ Phase 3 — Approval Service
 * ========================================
 * Governs human approval lifecycle, role verification,
 * state machine enforcement, and action execution locking.
 */

const ApprovalRequest = require('../../models/ApprovalRequest');
const RetentionAction = require('../../models/RetentionAction');
const Dataset = require('../../models/Dataset');
const ActivityLog = require('../../models/ActivityLog');

class ApprovalService {
  /**
   * Create a new ApprovalRequest when PolicyDecisionEngine returns HUMAN_APPROVAL.
   */
  async createApprovalRequest(requestData, user) {
    const {
      datasetId,
      entityId,
      domain = 'customer',
      recommendationTitle,
      proposedAction,
      actionData = {},
      riskScore,
      riskTier,
      supportingFactors = [],
      estimatedCost = null,
      expectedImpact = null,
      impactSource = 'unavailable',
      isEstimated = false,
      policyDecision = 'HUMAN_APPROVAL',
      policyReason,
      policyId,
      requiredRole = 'manager'
    } = requestData;

    // Check for existing pending approval for same entity and action
    const existing = await ApprovalRequest.findOne({
      datasetId,
      entityId,
      proposedAction,
      status: 'pending'
    });

    if (existing) {
      return existing;
    }

    const approval = await ApprovalRequest.create({
      organizationId: user?.organizationId || 'default_org',
      datasetId,
      entityId,
      domain,
      requestedBy: user._id,
      recommendationTitle: recommendationTitle || 'Retention Action',
      proposedAction,
      actionData,
      riskScore,
      riskTier,
      supportingFactors,
      estimatedCost,
      expectedImpact,
      impactSource,
      isEstimated,
      policyDecision,
      policyReason: policyReason || 'Human approval required by policy.',
      policyId: policyId || 'POL_MANUAL_REVIEW',
      requiredRole: domain === 'employee' ? 'hr_admin' : requiredRole,
      status: 'pending',
      requestedAt: new Date()
    });

    await ActivityLog.create({
      userId: user._id,
      datasetId,
      action: 'approval_requested',
      details: `Approval requested for ${proposedAction} on ${domain} #${entityId}. Policy: ${policyId}`,
      status: 'success'
    });

    return approval;
  }

  /**
   * Retrieve pending approvals with role & tenant security filtering.
   */
  async getPendingApprovals(filters = {}, user) {
    const query = { status: filters.status || 'pending' };

    if (filters.datasetId) query.datasetId = filters.datasetId;
    if (filters.domain) query.domain = filters.domain;

    // Employee security: Non-HR roles can only see customer approvals OR approvals they requested
    if (user.role !== 'admin' && user.role !== 'hr_admin' && user.role !== 'hr_specialist') {
      query.$or = [
        { domain: 'customer' },
        { requestedBy: user._id }
      ];
    }

    const total = await ApprovalRequest.countDocuments(query);
    const page = parseInt(filters.page, 10) || 1;
    const limit = parseInt(filters.limit, 10) || 50;

    const approvals = await ApprovalRequest.find(query)
      .sort('-requestedAt')
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('requestedBy', 'fullName email role')
      .populate('approver', 'fullName email role')
      .populate('datasetId', 'name retentionType');

    return {
      approvals,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      }
    };
  }

  /**
   * Retrieve a single approval by ID with authorization check.
   */
  async getApprovalById(id, user) {
    const approval = await ApprovalRequest.findById(id)
      .populate('requestedBy', 'fullName email role')
      .populate('approver', 'fullName email role')
      .populate('datasetId', 'name retentionType');

    if (!approval) {
      const err = new Error('Approval request not found');
      err.statusCode = 404;
      throw err;
    }

    // Employee authorization check
    const isOwner = approval.requestedBy?._id ? approval.requestedBy._id.toString() === user._id.toString() : approval.requestedBy?.toString() === user._id.toString();
    if (approval.domain === 'employee' && user.role !== 'admin' && user.role !== 'hr_admin' && user.role !== 'hr_specialist' && !isOwner) {
      const err = new Error('Unauthorized: Viewing employee retention approvals requires HR authorization.');
      err.statusCode = 403;
      throw err;
    }

    return approval;
  }

  /**
   * Record an approval decision (approve or reject).
   */
  async decideApproval(id, decision, notes = '', user) {
    if (!['approved', 'rejected'].includes(decision)) {
      const err = new Error("Invalid decision. Must be 'approved' or 'rejected'.");
      err.statusCode = 400;
      throw err;
    }

    const approval = await ApprovalRequest.findById(id);
    if (!approval) {
      const err = new Error('Approval request not found');
      err.statusCode = 404;
      throw err;
    }

    // State machine check: must be pending
    if (approval.status !== 'pending') {
      const err = new Error(`Cannot decide request with status '${approval.status}'. Must be 'pending'.`);
      err.statusCode = 400;
      throw err;
    }

    // Role check: HR admin for employee domain, manager/admin for commercial, or dataset owner
    const isOwner = approval.requestedBy?.toString() === user._id.toString();
    if (approval.domain === 'employee' && user.role !== 'admin' && user.role !== 'hr_admin' && !isOwner) {
      const err = new Error('Unauthorized: Deciding employee retention approvals requires hr_admin role.');
      err.statusCode = 403;
      throw err;
    }

    approval.status = decision;
    approval.approver = user._id;
    approval.approvalNotes = notes || (decision === 'approved' ? 'Approved by supervisor.' : 'Rejected by supervisor.');
    approval.decidedAt = new Date();

    // Backward-compatibility: Ensure legacy approval records have required fields
    if (!approval.proposedAction) approval.proposedAction = approval.actionType || 'Retention Action';
    if (!approval.recommendationTitle) approval.recommendationTitle = approval.actionDetails || 'Retention Recommendation';
    if (!approval.policyId) approval.policyId = 'POLICY_GOVERNANCE_STANDARD';
    if (!approval.policyReason) approval.policyReason = 'Policy threshold triggered review';
    if (!approval.domain) approval.domain = approval.retentionType || 'customer';
    if (!approval.requestedBy) approval.requestedBy = approval.userId || user._id;

    await approval.save();

    await ActivityLog.create({
      userId: user._id,
      datasetId: approval.datasetId,
      action: `approval_${decision}`,
      details: `Approval request #${id} ${decision} for ${approval.domain} #${approval.entityId}.`,
      status: 'success'
    });

    return approval;
  }

  /**
   * Cancel a pending approval request.
   */
  async cancelApproval(id, notes = '', user) {
    const approval = await ApprovalRequest.findById(id);
    if (!approval) {
      const err = new Error('Approval request not found');
      err.statusCode = 404;
      throw err;
    }

    if (approval.status !== 'pending') {
      const err = new Error(`Cannot cancel request with status '${approval.status}'. Must be 'pending'.`);
      err.statusCode = 400;
      throw err;
    }

    // Only requester or admin can cancel
    if (user.role !== 'admin' && approval.requestedBy.toString() !== user._id.toString()) {
      const err = new Error('Unauthorized: Only the requester or an administrator can cancel this request.');
      err.statusCode = 403;
      throw err;
    }

    approval.status = 'cancelled';
    approval.approvalNotes = notes || 'Cancelled by requester.';
    approval.decidedAt = new Date();
    await approval.save();

    return approval;
  }

  /**
   * Execute an approved action.
   */
  async executeApprovedAction(id, user) {
    const approval = await ApprovalRequest.findById(id);
    if (!approval) {
      const err = new Error('Approval request not found');
      err.statusCode = 404;
      throw err;
    }

    // State machine check: must be approved
    if (approval.status !== 'approved') {
      const err = new Error(`Cannot execute request with status '${approval.status}'. Must be 'approved'.`);
      err.statusCode = 400;
      throw err;
    }

    // Employee authorization check
    const isOwner = approval.requestedBy?.toString() === user._id.toString();
    if (approval.domain === 'employee' && user.role !== 'admin' && user.role !== 'hr_admin' && !isOwner) {
      const err = new Error('Unauthorized: Executing employee retention actions requires hr_admin role.');
      err.statusCode = 403;
      throw err;
    }

    // Backward-compatibility: Ensure legacy approval records have required fields
    if (!approval.proposedAction) approval.proposedAction = approval.actionType || 'discount_offered';
    if (!approval.recommendationTitle) approval.recommendationTitle = approval.actionDetails || 'Retention Recommendation';
    if (!approval.policyId) approval.policyId = 'POLICY_GOVERNANCE_STANDARD';
    if (!approval.policyReason) approval.policyReason = 'Policy threshold triggered review';
    if (!approval.domain) approval.domain = approval.retentionType || 'customer';
    if (!approval.requestedBy) approval.requestedBy = approval.userId || user._id;

    // Resolve or fallback datasetId if missing on legacy records
    let datasetId = approval.datasetId;
    if (!datasetId) {
      const fallbackDataset = await Dataset.findOne({ organizationId: approval.organizationId || user.organizationId || 'default_org' });
      datasetId = fallbackDataset?._id || new (require('mongoose').Types.ObjectId)();
      approval.datasetId = datasetId;
    }

    // Normalize actionType
    let normalizedActionType = (approval.proposedAction || 'discount_offered').toLowerCase().trim().replace(/[\s-]+/g, '_');
    if (!normalizedActionType || normalizedActionType === 'retention_action' || normalizedActionType === 'retention_recommendation') {
      normalizedActionType = 'discount_offered';
    }

    // Normalize riskTier
    let normalizedRiskTier = (approval.riskTier || 'medium').toLowerCase().trim();
    if (!['low', 'medium', 'high', 'critical'].includes(normalizedRiskTier)) {
      normalizedRiskTier = 'medium';
    }

    // Create the executed RetentionAction document
    const actionPayload = approval.actionData || {};
    const retentionAction = await RetentionAction.create({
      datasetId: datasetId,
      userId: user._id,
      domain: approval.domain || 'customer',
      entityId: approval.entityId,
      riskScore: typeof approval.riskScore === 'number' ? approval.riskScore : (parseFloat(approval.riskScore) || 50),
      riskTier: normalizedRiskTier,
      recommendation: approval.recommendationTitle,
      actionType: normalizedActionType,
      status: actionPayload.status || 'offer_sent',
      notes: `[Approved by ${user.fullName || 'Supervisor'}]: ${approval.approvalNotes || actionPayload.notes || ''}`,
      followUpDate: actionPayload.followUpDate || undefined,
      organizationId: approval.organizationId || user.organizationId || 'default_org'
    });

    // Mark approval as executed
    approval.status = 'executed';
    approval.executedAt = new Date();
    approval.actionId = retentionAction._id;
    await approval.save();

    // Dispatch execution & outreach email to DEMO_EMAIL (pj414942@gmail.com)
    try {
      const emailService = require('../email/emailService');
      const demoEmail = process.env.DEMO_EMAIL || 'pj414942@gmail.com';
      const subject = actionPayload.subject || `[RetentionIQ Action Executed] ${approval.recommendationTitle} for ${approval.domain === 'employee' ? 'Employee' : 'Customer'} #${approval.entityId}`;
      const body = actionPayload.body || `[RetentionIQ Intervention Executed]
Domain: ${approval.domain.toUpperCase()}
Entity ID: #${approval.entityId}
Action: ${approval.recommendationTitle} (${approval.proposedAction})
Risk Score: ${approval.riskScore ? (typeof approval.riskScore === 'number' ? approval.riskScore.toFixed(1) : approval.riskScore) : 'N/A'}/100 (${approval.riskTier || 'High'})
Executed By: ${user.fullName || user.email || 'Supervisor'}
Approval Notes: ${approval.approvalNotes || 'Approved by supervisor.'}
Follow-up Date: ${actionPayload.followUpDate ? new Date(actionPayload.followUpDate).toLocaleDateString() : 'Scheduled in 7 days'}
Status: Executed & Logged

This is an automated retention intelligence dispatch from RetentionIQ demo platform.`;

      await emailService.sendRetentionEmail({
        to: demoEmail,
        subject,
        body
      });
    } catch (mailErr) {
      console.warn(`[ApprovalService] Email dispatch warning: ${mailErr.message}`);
    }

    // Phase 6: Initialize Outcome Tracking
    try {
      const outcomeService = require('../outcome/outcomeService');
      await outcomeService.createOutcomeForAction(retentionAction, {
        domain: approval.domain,
        approvalRequestId: approval._id,
        recommendationTitle: approval.recommendationTitle,
        cost: actionPayload.cost || approval.estimatedCost || null,
        customerValue: actionPayload.customerValue || null
      }, user);
    } catch (outcomeErr) {
      console.warn(`[ApprovalService] Outcome creation warning: ${outcomeErr.message}`);
    }

    await ActivityLog.create({
      userId: user._id,
      datasetId: approval.datasetId,
      action: 'action_executed_after_approval',
      details: `Executed approved action #${approval.proposedAction} for ${approval.domain} #${approval.entityId}.`,
      status: 'success'
    });

    return { approval, action: retentionAction };
  }
}

module.exports = new ApprovalService();
