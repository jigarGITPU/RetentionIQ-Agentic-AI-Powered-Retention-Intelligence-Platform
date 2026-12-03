/**
 * PolicyDecisionEngine — Centralized Policy Decision System
 *
 * Single source of truth for all governance, approval gates, and autonomous execution policies.
 * Evaluates requested actions and outputs a deterministic decision.
 *
 * Decisions:
 *   - AUTO_EXECUTE   : Safe to dispatch/execute automatically according to policy
 *   - AUTO_DRAFT     : Draft action is generated automatically; human reviews before dispatch
 *   - HUMAN_APPROVAL : Mandatory human approval required before execution can occur
 *   - BLOCKED        : Action is strictly forbidden by governance policy
 */

const POLICY_RULES = {
  // Thresholds
  MAX_AUTO_DISCOUNT_PERCENT: 10,
  HIGH_VALUE_DISCOUNT_PERCENT: 15,
  MAX_AUTO_CAMPAIGN_SIZE: 50,
  
  // Emergency Mode Flag (fails closed: stops all autonomous dispatch)
  isEmergencyMode: () => process.env.EMERGENCY_MODE === 'true'
};

/**
 * Evaluate an action context against the centralized policy rules.
 *
 * @param {object} context
 * @param {'customer'|'employee'} context.domain
 * @param {string} [context.actionType]
 * @param {'low'|'medium'|'high'|'critical'} [context.riskTier]
 * @param {number} [context.discountPercentage]
 * @param {number} [context.offerValue]
 * @param {number} [context.campaignSize]
 * @param {string} [context.communicationChannel]
 * @param {string} [context.userRole]
 * @param {boolean} [context.isAutomated]
 * @returns {object} PolicyDecision
 */
function evaluatePolicy(context = {}) {
  const {
    domain = 'customer',
    actionType = 'general_retention',
    riskTier = 'medium',
    discountPercentage = 0,
    offerValue = 0,
    campaignSize = 1,
    communicationChannel = 'email',
    userRole = 'user',
    isAutomated = false
  } = context;

  // 1. EMERGENCY MODE CHECK — Fails closed!
  if (POLICY_RULES.isEmergencyMode()) {
    return {
      decision: 'HUMAN_APPROVAL',
      reason: 'System is in EMERGENCY MODE. All autonomous dispatch is halted; manual sign-off required.',
      policyId: 'POL_EMERGENCY_FAIL_CLOSED',
      approvalRequired: true,
      requiredRole: 'admin',
      isEmergencyOverride: true
    };
  }

  // 2. EMPLOYEE DOMAIN — Sensitive Personnel Actions ALWAYS require HR approval
  if (domain === 'employee') {
    return {
      decision: 'HUMAN_APPROVAL',
      reason: 'Employee retention interventions require mandatory HR/Management sign-off.',
      policyId: 'POL_EMP_HR_MANDATORY',
      approvalRequired: true,
      requiredRole: 'hr_admin'
    };
  }

  // 3. BULK OUTREACH THRESHOLD
  if (campaignSize > POLICY_RULES.MAX_AUTO_CAMPAIGN_SIZE) {
    return {
      decision: 'HUMAN_APPROVAL',
      reason: `Bulk campaign targeting ${campaignSize} entities exceeds the automated limit (${POLICY_RULES.MAX_AUTO_CAMPAIGN_SIZE}). Supervisor approval required.`,
      policyId: 'POL_BULK_OUTREACH_CAP',
      approvalRequired: true,
      requiredRole: 'manager'
    };
  }

  // 4. HIGH-VALUE DISCOUNT THRESHOLD (>15%)
  if (discountPercentage > POLICY_RULES.HIGH_VALUE_DISCOUNT_PERCENT) {
    return {
      decision: 'HUMAN_APPROVAL',
      reason: `Discount of ${discountPercentage}% exceeds high-value threshold (${POLICY_RULES.HIGH_VALUE_DISCOUNT_PERCENT}%). Commercial approval required.`,
      policyId: 'POL_HIGH_VALUE_DISCOUNT',
      approvalRequired: true,
      requiredRole: 'manager'
    };
  }

  // 5. MODERATE DISCOUNT (11% - 15%)
  if (discountPercentage > POLICY_RULES.MAX_AUTO_DISCOUNT_PERCENT) {
    return {
      decision: 'AUTO_DRAFT',
      reason: `Discount of ${discountPercentage}% generated as draft. Review recommended before dispatch.`,
      policyId: 'POL_MODERATE_DISCOUNT_DRAFT',
      approvalRequired: false,
      requiredRole: 'user'
    };
  }

  // 6. LOW-VALUE / STANDARD RETENTION ACTION
  return {
    decision: isAutomated ? 'AUTO_DRAFT' : 'AUTO_EXECUTE',
    reason: 'Standard retention action compliant with automated dispatch policies.',
    policyId: 'POL_STANDARD_RETENTION',
    approvalRequired: false,
    requiredRole: 'user'
  };
}

module.exports = {
  evaluatePolicy,
  POLICY_RULES
};
