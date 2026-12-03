/**
 * RetentionIQ Phase 3 — Approval Service Tests
 * ============================================
 */

const mongoose = require('mongoose');

describe('Approval Service Governance & State Machine Tests', () => {
  let ApprovalRequest;
  let RetentionAction;
  let approvalService;

  beforeAll(() => {
    ApprovalRequest = require('../models/ApprovalRequest');
    RetentionAction = require('../models/RetentionAction');
    approvalService = require('../services/approval/approvalService');
  });

  test('createApprovalRequest constructs pending approval with tenant and policy metadata', async () => {
    const fakeUser = {
      _id: new mongoose.Types.ObjectId(),
      fullName: 'Retention Manager',
      role: 'manager',
      organizationId: 'org_test_1'
    };

    const reqData = {
      datasetId: new mongoose.Types.ObjectId(),
      entityId: '42',
      domain: 'customer',
      recommendationTitle: '20% Retention Discount',
      proposedAction: 'discount_offered',
      riskScore: 88,
      riskTier: 'critical',
      policyDecision: 'HUMAN_APPROVAL',
      policyReason: 'High value discount threshold exceeded.',
      policyId: 'POL_HIGH_VALUE_DISCOUNT'
    };

    // Spy on create to test unit logic without live DB
    const spy = jest.spyOn(ApprovalRequest, 'create').mockResolvedValueOnce({
      _id: new mongoose.Types.ObjectId(),
      ...reqData,
      requestedBy: fakeUser._id,
      status: 'pending',
      requestedAt: new Date()
    });

    jest.spyOn(ApprovalRequest, 'findOne').mockResolvedValueOnce(null);

    const ActivityLog = require('../models/ActivityLog');
    jest.spyOn(ActivityLog, 'create').mockResolvedValueOnce({});

    const result = await approvalService.createApprovalRequest(reqData, fakeUser);

    expect(result.status).toBe('pending');
    expect(result.proposedAction).toBe('discount_offered');
    expect(result.policyId).toBe('POL_HIGH_VALUE_DISCOUNT');

    spy.mockRestore();
  });

  test('Employee domain approval requires HR admin authorization to decide', async () => {
    const nonHrUser = {
      _id: new mongoose.Types.ObjectId(),
      fullName: 'Commercial Analyst',
      role: 'analyst'
    };

    const mockApproval = {
      _id: new mongoose.Types.ObjectId(),
      domain: 'employee',
      status: 'pending',
      requiredRole: 'hr_admin'
    };

    jest.spyOn(ApprovalRequest, 'findById').mockResolvedValueOnce(mockApproval);

    await expect(
      approvalService.decideApproval(mockApproval._id, 'approved', 'Note', nonHrUser)
    ).rejects.toThrow(/requires hr_admin role/);
  });

  test('Invalid state transitions are blocked (cannot decide already decided approval)', async () => {
    const hrUser = {
      _id: new mongoose.Types.ObjectId(),
      fullName: 'HR Director',
      role: 'hr_admin'
    };

    const alreadyApproved = {
      _id: new mongoose.Types.ObjectId(),
      domain: 'employee',
      status: 'approved', // Already approved!
      requiredRole: 'hr_admin'
    };

    jest.spyOn(ApprovalRequest, 'findById').mockResolvedValueOnce(alreadyApproved);

    await expect(
      approvalService.decideApproval(alreadyApproved._id, 'approved', 'Note', hrUser)
    ).rejects.toThrow(/Must be 'pending'/);
  });

  test('Non-approved action cannot be executed', async () => {
    const hrUser = {
      _id: new mongoose.Types.ObjectId(),
      fullName: 'HR Director',
      role: 'hr_admin'
    };

    const pendingApproval = {
      _id: new mongoose.Types.ObjectId(),
      domain: 'employee',
      status: 'pending' // Pending, not approved!
    };

    jest.spyOn(ApprovalRequest, 'findById').mockResolvedValueOnce(pendingApproval);

    await expect(
      approvalService.executeApprovedAction(pendingApproval._id, hrUser)
    ).rejects.toThrow(/Must be 'approved'/);
  });
});
