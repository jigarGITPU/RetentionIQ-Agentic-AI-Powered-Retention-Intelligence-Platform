const { evaluatePolicy, POLICY_RULES } = require('../services/policy/policyDecisionEngine');

describe('PolicyDecisionEngine', () => {
  it('should auto-execute low-value discount retention actions', () => {
    const result = evaluatePolicy({
      domain: 'customer',
      discountPercentage: 10,
      campaignSize: 1,
      isAutomated: false
    });

    expect(result.decision).toBe('AUTO_EXECUTE');
    expect(result.approvalRequired).toBe(false);
  });

  it('should require human approval for high-value discounts (>15%)', () => {
    const result = evaluatePolicy({
      domain: 'customer',
      discountPercentage: 20,
      campaignSize: 1
    });

    expect(result.decision).toBe('HUMAN_APPROVAL');
    expect(result.approvalRequired).toBe(true);
    expect(result.policyId).toBe('POL_HIGH_VALUE_DISCOUNT');
  });

  it('should require human approval for bulk campaigns (>50 entities)', () => {
    const result = evaluatePolicy({
      domain: 'customer',
      campaignSize: 75
    });

    expect(result.decision).toBe('HUMAN_APPROVAL');
    expect(result.approvalRequired).toBe(true);
    expect(result.policyId).toBe('POL_BULK_OUTREACH_CAP');
  });

  it('should ALWAYS require mandatory HR approval for employee domain actions', () => {
    const result = evaluatePolicy({
      domain: 'employee',
      actionType: 'stay_interview',
      discountPercentage: 0
    });

    expect(result.decision).toBe('HUMAN_APPROVAL');
    expect(result.approvalRequired).toBe(true);
    expect(result.requiredRole).toBe('hr_admin');
    expect(result.policyId).toBe('POL_EMP_HR_MANDATORY');
  });

  it('should fail closed in emergency mode', () => {
    process.env.EMERGENCY_MODE = 'true';
    const result = evaluatePolicy({
      domain: 'customer',
      discountPercentage: 5
    });

    expect(result.decision).toBe('HUMAN_APPROVAL');
    expect(result.approvalRequired).toBe(true);
    expect(result.policyId).toBe('POL_EMERGENCY_FAIL_CLOSED');
    delete process.env.EMERGENCY_MODE;
  });
});
