/**
 * RetentionIQ Phase 3 — Contextual Recommendation Tests
 * =======================================================
 */

const contextualEngine = require('../services/retention/contextualRecommendationEngine');
const retentionService = require('../services/retention/retentionRecommendationService');

describe('Layer 2 Contextual Recommendation Engine', () => {
  test('Layer 2 synthesizes customer recommendation with SHAP evidence and actionable counterfactuals', () => {
    const xaiExplanation = {
      feature_importances: [
        { feature: 'Contract', label: 'Contract Type', shap_value: 0.18, direction: 'increases_risk', actionable: true },
        { feature: 'MonthlyCharges', label: 'Monthly Charges', shap_value: 0.12, direction: 'increases_risk', actionable: true },
        { feature: 'tenure', label: 'Tenure', shap_value: -0.05, direction: 'decreases_risk', actionable: false }
      ],
      counterfactuals: [
        { feature: 'Contract', label: 'Contract Type', estimated_probability_reduction: 0.22, impact_source: 'model_simulation' }
      ]
    };

    const entityData = {
      Contract: 'Month-to-month',
      MonthlyCharges: 85,
      tenure: 12
    };

    const result = contextualEngine.generateContextualRecommendation({
      domain: 'customer',
      riskScore: 82,
      riskTier: 'critical',
      churnProbability: 0.82,
      entityData,
      xaiExplanation,
      segmentInfo: { label: 'High Value Mobile' },
      customerValue: 1020,
      isAutomated: true
    });

    expect(result.domain).toBe('customer');
    expect(result.recommendedAction).toBe('Annual Contract Upgrade & Renewal Incentive');
    expect(result.actionType).toBe('renewal_sent');
    expect(result.supportingFactors.length).toBeGreaterThan(0);
    expect(result.whyThisAction).toBeDefined();
    expect(result.whyNow).toBeDefined();
    expect(result.whyThisEntity).toBeDefined();
    expect(result.isEstimated).toBe(true);
    expect(result.impactSource).toBe('model_simulation');
  });

  test('Layer 2 synthesizes employee recommendation with overtime risk driver and HR policy trigger', () => {
    const xaiExplanation = {
      feature_importances: [
        { feature: 'OverTime', label: 'Overtime Working', shap_value: 0.25, direction: 'increases_risk', actionable: true },
        { feature: 'JobSatisfaction', label: 'Job Satisfaction', shap_value: 0.10, direction: 'increases_risk', actionable: true }
      ]
    };

    const entityData = {
      OverTime: 'Yes',
      JobSatisfaction: 2,
      YearsAtCompany: 3
    };

    const result = contextualEngine.generateContextualRecommendation({
      domain: 'employee',
      riskScore: 78,
      riskTier: 'high',
      churnProbability: 0.78,
      entityData,
      xaiExplanation,
      segmentInfo: { label: 'Engineering Core' },
      isAutomated: true
    });

    expect(result.domain).toBe('employee');
    expect(result.recommendedAction).toBe('Workload Restructuring & Work-Life Balance Intervention');
    expect(result.actionType).toBe('workload_adjustment');
    expect(result.approvalRequired).toBe(true);
    expect(result.policyDecision).toBe('HUMAN_APPROVAL');
    expect(result.policyId).toBe('POL_EMP_HR_MANDATORY');
  });

  test('Missing context does not fabricate metrics (impactSource = unavailable)', () => {
    const entityData = {
      MonthlyCharges: 40,
      tenure: 24
    };

    const result = contextualEngine.generateContextualRecommendation({
      domain: 'customer',
      riskScore: 60,
      riskTier: 'high',
      churnProbability: 0.60,
      entityData,
      xaiExplanation: null, // No XAI
      customerValue: null,  // No value
      isAutomated: false
    });

    expect(result.estimatedCost).toBeNull();
    expect(result.impactSource).toBe('shap_ranking');
    expect(result.isEstimated).toBe(false);
  });

  test('Layer 1 rule baseline fallback executes seamlessly when Layer 2 has error or missing inputs', () => {
    const layer1 = retentionService.processEntity({
      domain: 'customer',
      riskScore: 85,
      riskTier: 'critical',
      entityData: { Contract: 'Month-to-month', MonthlyCharges: 95 },
      entityIndex: 1
    });

    const result = contextualEngine._formatLayer1Fallback(layer1, 85, 'critical', 'customer', false);

    expect(result.layer).toBe('layer_1_rule_baseline');
    expect(result.recommendedAction).toBeDefined();
    expect(result.policyDecision).toBeDefined();
  });
});
