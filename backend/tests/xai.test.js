/**
 * RetentionIQ Phase 2 — XAI Service & Controller Tests
 * ====================================================
 */

describe('Phase 2 XAI Service & Governance Tests', () => {
  let xaiService;

  beforeEach(() => {
    // Fresh require to isolate
    jest.resetModules();
    xaiService = require('../services/xai/xaiService');
  });

  test('xaiService is marked as available in Phase 2', () => {
    expect(xaiService.isAvailable).toBe(true);
  });

  test('xaiService exports required interface methods', () => {
    expect(typeof xaiService.explainEntity).toBe('function');
    expect(typeof xaiService.explainBatch).toBe('function');
    expect(typeof xaiService.explainCounterfactual).toBe('function');
    expect(typeof xaiService.getCachedExplanation).toBe('function');
    expect(typeof xaiService.invalidateCache).toBe('function');
  });

  test('Policy Decision Engine correctly enforces HR authorization for employee domain', () => {
    const { evaluatePolicy } = require('../services/policy/policyDecisionEngine');

    // HR action by non-HR admin must require human approval / fail closed
    const employeeAction = evaluatePolicy({
      actionType: 'compensation_review',
      domain: 'employee',
      offerValue: 5000,
      userRole: 'analyst',
      isAutomated: true
    });

    expect(employeeAction.decision).toBe('HUMAN_APPROVAL');
    expect(employeeAction.requiredRole).toBe('hr_admin');
  });

  test('Policy Decision Engine permits automated execution for low-risk customer discount', () => {
    const { evaluatePolicy } = require('../services/policy/policyDecisionEngine');

    const customerAction = evaluatePolicy({
      actionType: 'discount_offered',
      domain: 'customer',
      discountPercentage: 10, // <= 10% discount
      campaignSize: 1,
      isAutomated: false
    });

    expect(customerAction.decision).toBe('AUTO_EXECUTE');
  });
});
