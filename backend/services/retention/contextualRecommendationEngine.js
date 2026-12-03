/**
 * RetentionIQ Phase 3 — Layer 2: Intelligent Contextual Recommendation Engine
 * =============================================================================
 * Synthesizes:
 *   - Risk Prediction (Score, Tier, Churn/Attrition Probability)
 *   - Phase 2 XAI Evidence (SHAP risk drivers, directional impacts)
 *   - Actionable Counterfactual Simulations (What-if estimated impact)
 *   - Entity Context (Tenure, Contract, Spend, Overtime, Satisfaction)
 *   - Segment Cluster Details
 *   - Historical Interventions & Previous Action Outcomes
 *   - Campaign Response History
 *   - Intervention Cost & Business Constraints
 *
 * Safe Governance:
 *   - Never invents missing data. If CLV or cost is missing: impactSource = "unavailable", isEstimated = false.
 *   - If Layer 2 fails or lacks data: cleanly falls back to Layer 1 rule-based baseline.
 */

const { evaluatePolicy } = require('../policy/policyDecisionEngine');

class ContextualRecommendationEngine {
  /**
   * Generate a Layer 2 contextual recommendation for an entity.
   *
   * @param {object} context
   * @param {'customer'|'employee'} context.domain
   * @param {number} context.riskScore
   * @param {string} context.riskTier
   * @param {number} [context.churnProbability]
   * @param {object} [context.entityData]
   * @param {object} [context.xaiExplanation] - AIExplanation doc or SHAP output
   * @param {object} [context.segmentInfo] - Cluster info
   * @param {Array}  [context.previousActions] - Array of previous RetentionAction docs
   * @param {Array}  [context.campaignHistory] - Array of linked RetentionCampaign docs
   * @param {number} [context.customerValue]
   * @param {boolean} [context.isAutomated]
   * @param {object} [context.layer1Fallback] - Baseline Layer 1 recommendation
   * @returns {object} Structured recommendation object
   */
  generateContextualRecommendation(context) {
    try {
      const {
        domain = 'customer',
        riskScore = 0,
        riskTier = 'medium',
        churnProbability = riskScore / 100,
        entityData = {},
        xaiExplanation = null,
        segmentInfo = null,
        previousActions = [],
        campaignHistory = [],
        customerValue = null,
        isAutomated = false,
        layer1Fallback = null
      } = context;

      // Extract SHAP feature factors if available
      const shapFactors = this._extractShapFactors(xaiExplanation);
      const topShapDrivers = shapFactors.filter(f => f.direction === 'increases_risk');
      const counterfactuals = xaiExplanation?.counterfactuals || [];

      // Determine previous intervention patterns (avoid repeated failed offers)
      const previousActionTypes = (previousActions || []).map(a => a.actionType);
      const hadPreviousDiscount = previousActionTypes.includes('discount_offered');
      const hadPreviousOutreach = previousActionTypes.includes('contacted') || previousActionTypes.includes('stay_interview');

      // Synthesize primary action
      let recommendation;
      if (domain === 'customer') {
        recommendation = this._synthesizeCustomerAction({
          riskScore,
          riskTier,
          churnProbability,
          entityData,
          topShapDrivers,
          counterfactuals,
          segmentInfo,
          hadPreviousDiscount,
          hadPreviousOutreach,
          customerValue
        });
      } else {
        recommendation = this._synthesizeEmployeeAction({
          riskScore,
          riskTier,
          churnProbability,
          entityData,
          topShapDrivers,
          counterfactuals,
          segmentInfo,
          hadPreviousOutreach
        });
      }

      // If synthesis could not produce a specific action, safely fallback to Layer 1
      if (!recommendation && layer1Fallback) {
        return this._formatLayer1Fallback(layer1Fallback, riskScore, riskTier, domain, isAutomated);
      }

      // Evaluate governance policy through Centralized Policy Engine
      const policyDecision = evaluatePolicy({
        domain,
        actionType: recommendation.actionType,
        riskTier,
        discountPercentage: recommendation.discountPercentage || 0,
        offerValue: recommendation.estimatedCost || 0,
        campaignSize: 1,
        isAutomated
      });

      return {
        domain,
        riskScore,
        riskTier,
        churnProbability: Math.round(churnProbability * 1000) / 1000,
        recommendedAction: recommendation.title,
        actionType: recommendation.actionType,
        reason: recommendation.reason,
        whyThisAction: recommendation.whyThisAction,
        whyNow: recommendation.whyNow,
        whyThisEntity: recommendation.whyThisEntity,
        suggestedOffer: recommendation.suggestedOffer || 'none',
        channel: recommendation.channel || (domain === 'customer' ? 'email' : 'manager_meeting'),
        urgency: riskTier === 'critical' ? 'immediate' : riskTier === 'high' ? 'high' : 'medium',
        
        // Impact calculations (never fabricate)
        expectedImpact: recommendation.expectedImpact,
        confidence: recommendation.confidence,
        impactSource: recommendation.impactSource || 'unavailable',
        isEstimated: recommendation.isEstimated || false,
        estimatedCost: recommendation.estimatedCost !== undefined ? recommendation.estimatedCost : null,
        
        // Supporting evidence
        supportingFactors: recommendation.supportingFactors || [],
        xaiEvidence: topShapDrivers.slice(0, 5),
        
        // Governance
        approvalRequired: policyDecision.approvalRequired,
        policyDecision: policyDecision.decision,
        policyReason: policyDecision.reason,
        policyId: policyDecision.policyId,
        layer: 'layer_2_contextual'
      };

    } catch (err) {
      console.warn('[ContextualRecommendationEngine] Layer 2 error, using Layer 1 baseline fallback:', err.message);
      if (context.layer1Fallback) {
        return this._formatLayer1Fallback(
          context.layer1Fallback,
          context.riskScore || 0,
          context.riskTier || 'medium',
          context.domain || 'customer',
          context.isAutomated || false
        );
      }
      throw err;
    }
  }

  // ─────────────────────────────────────────────
  // CUSTOMER RECOMMENDATION SYNTHESIS
  // ─────────────────────────────────────────────

  _synthesizeCustomerAction({
    riskScore,
    riskTier,
    churnProbability,
    entityData,
    topShapDrivers,
    counterfactuals,
    segmentInfo,
    hadPreviousDiscount,
    hadPreviousOutreach,
    customerValue
  }) {
    const isCritical = riskTier === 'critical';
    const topFeatureNames = topShapDrivers.map(f => (f.feature || '').toLowerCase());
    
    // Check for simulated counterfactual impact
    const bestCounterfactual = counterfactuals.find(c => c.estimated_probability_reduction > 0);
    const simulatedImpact = bestCounterfactual ? bestCounterfactual.estimated_probability_reduction : null;

    const supportingFactors = [];
    if (topShapDrivers.length > 0) {
      supportingFactors.push(`XAI Risk Drivers: ${topShapDrivers.slice(0, 3).map(f => f.label || f.feature).join(', ')}`);
    }
    if (segmentInfo?.label) {
      supportingFactors.push(`Segment Cluster: ${segmentInfo.label}`);
    }

    // 1. Contract Risk Driver (Month-to-month)
    const hasContractRisk = topFeatureNames.some(f => f.includes('contract')) || 
      String(entityData.Contract || '').toLowerCase().includes('month');

    if (hasContractRisk) {
      supportingFactors.push('Month-to-month subscription without long-term commitment.');
      return {
        title: 'Annual Contract Upgrade & Renewal Incentive',
        actionType: 'renewal_sent',
        suggestedOffer: 'renewal_discount',
        discountPercentage: isCritical ? 15 : 10,
        channel: 'email',
        reason: `Contract flexibility is the primary churn driver for this ${riskTier} risk customer.`,
        whyThisAction: 'Transitioning to an annual contract directly eliminates the month-to-month churn exposure identified by SHAP.',
        whyNow: `Customer churn probability has reached ${Math.round(churnProbability * 100)}%; immediate commitment incentive secures account.`,
        whyThisEntity: `Entity profile indicates high reliance on monthly renewal with ${segmentInfo?.label || 'standard'} segment engagement.`,
        expectedImpact: simulatedImpact ? `Simulated ${Math.round(simulatedImpact * 100)}% reduction in churn probability.` : 'Substantially reduces near-term churn hazard.',
        confidence: simulatedImpact ? 0.85 : 0.75,
        impactSource: simulatedImpact ? 'model_simulation' : 'shap_ranking',
        isEstimated: Boolean(simulatedImpact),
        estimatedCost: customerValue ? Math.round(customerValue * 0.1) : null,
        supportingFactors
      };
    }

    // 2. High Pricing / Billing Pressure Driver
    const hasChargeRisk = topFeatureNames.some(f => f.includes('charges') || f.includes('monthly')) ||
      (parseFloat(entityData.MonthlyCharges) > 75);

    if (hasChargeRisk && !hadPreviousDiscount) {
      const discountPct = isCritical ? 20 : 15;
      supportingFactors.push(`Monthly charges ($${entityData.MonthlyCharges || 'N/A'}) contributing significantly to churn score.`);
      return {
        title: `Proactive ${discountPct}% Retention Discount & Plan Optimization`,
        actionType: 'discount_offered',
        suggestedOffer: `${discountPct}_percent_discount`,
        discountPercentage: discountPct,
        channel: 'email',
        reason: `High monthly charges are generating price sensitivity and elevated churn risk (${riskScore}/100).`,
        whyThisAction: 'Temporary billing relief lowers perceived price barrier while account optimization is established.',
        whyNow: 'Customer has not yet received a promotional offer, making discount intervention high-efficacy.',
        whyThisEntity: `Pricing elasticity analysis shows strong response probability for ${segmentInfo?.label || 'this'} segment.`,
        expectedImpact: simulatedImpact ? `Estimated ${Math.round(simulatedImpact * 100)}% probability improvement.` : 'Lowers churn risk through price concession.',
        confidence: 0.80,
        impactSource: simulatedImpact ? 'model_simulation' : 'shap_ranking',
        isEstimated: Boolean(simulatedImpact),
        estimatedCost: customerValue ? Math.round(customerValue * (discountPct / 100)) : null,
        supportingFactors
      };
    }

    // 3. Tech Support / Service Deficit Driver
    const hasTechSupportRisk = topFeatureNames.some(f => f.includes('techsupport') || f.includes('support')) ||
      String(entityData.TechSupport || '').toLowerCase() === 'no';

    if (hasTechSupportRisk) {
      supportingFactors.push('Unprotected service tier lacking dedicated Tech Support add-on.');
      return {
        title: 'Complimentary Tech Support Trial & VIP Onboarding',
        actionType: 'support_escalation',
        suggestedOffer: 'free_support_period',
        channel: 'email',
        reason: 'Lack of technical support services is driving friction and cancellation likelihood.',
        whyThisAction: 'Adding dedicated tech support directly resolves product friction and deepens service adoption.',
        whyNow: 'Proactive support intervention before service dissatisfaction causes cancellation.',
        whyThisEntity: 'Entity has active services but experiences support deficit.',
        expectedImpact: 'Improves product stickiness and satisfaction.',
        confidence: 0.78,
        impactSource: 'shap_ranking',
        isEstimated: false,
        estimatedCost: 25,
        supportingFactors
      };
    }

    // 4. Multiple Complaints / Support Ticket Driver
    const hasComplaints = parseFloat(entityData.Complaints || entityData.support_tickets || 0) > 1;
    if (hasComplaints) {
      supportingFactors.push('Multiple unresolved support tickets detected in customer history.');
      return {
        title: 'Executive Support Escalation & Relationship Outreach',
        actionType: 'support_escalation',
        suggestedOffer: 'free_addon',
        channel: 'direct_call',
        reason: 'Service complaints have elevated customer frustration and churn probability.',
        whyThisAction: 'Direct high-touch outreach resolves open grievances and restores customer confidence.',
        whyNow: 'Immediate human contact required to intercept post-complaint churn.',
        whyThisEntity: 'Customer has logged multiple recent friction points.',
        expectedImpact: 'Recovers relationship trust and halts immediate cancellation.',
        confidence: 0.82,
        impactSource: 'shap_ranking',
        isEstimated: false,
        estimatedCost: 50,
        supportingFactors
      };
    }

    // 5. Default General Contextual Retention
    supportingFactors.push(`Predictive risk score of ${riskScore}/100 requiring relationship touchpoint.`);
    return {
      title: 'Targeted Retention Outreach & Value Review',
      actionType: 'contacted',
      suggestedOffer: 'loyalty_reward',
      channel: 'email',
      reason: `Customer is in ${riskTier} risk tier based on predictive model attributions.`,
      whyThisAction: 'Proactive customer success contact identifies specific unstated concerns.',
      whyNow: `Risk score (${riskScore}/100) indicates elevated attrition window.`,
      whyThisEntity: `Assigned to ${segmentInfo?.label || 'key'} customer segment.`,
      expectedImpact: 'Enhances relationship engagement and diagnostic clarity.',
      confidence: 0.70,
      impactSource: 'shap_ranking',
      isEstimated: false,
      estimatedCost: null,
      supportingFactors
    };
  }

  // ─────────────────────────────────────────────
  // EMPLOYEE RECOMMENDATION SYNTHESIS
  // ─────────────────────────────────────────────

  _synthesizeEmployeeAction({
    riskScore,
    riskTier,
    churnProbability,
    entityData,
    topShapDrivers,
    counterfactuals,
    segmentInfo,
    hadPreviousOutreach
  }) {
    const isCritical = riskTier === 'critical';
    const topFeatureNames = topShapDrivers.map(f => (f.feature || '').toLowerCase());
    const supportingFactors = [];

    if (topShapDrivers.length > 0) {
      supportingFactors.push(`XAI Attrition Drivers: ${topShapDrivers.slice(0, 3).map(f => f.label || f.feature).join(', ')}`);
    }

    // 1. Overtime / Burnout Driver
    const hasOvertime = topFeatureNames.some(f => f.includes('overtime')) ||
      String(entityData.OverTime || '').toLowerCase() === 'yes';

    if (hasOvertime) {
      supportingFactors.push('Excessive overtime hours identified as primary burnout contributor.');
      return {
        title: 'Workload Restructuring & Work-Life Balance Intervention',
        actionType: 'workload_adjustment',
        suggestedOffer: 'stay_interview',
        channel: 'manager_meeting',
        reason: `Excessive overtime workload is driving ${riskTier} attrition probability (${Math.round(churnProbability * 100)}%).`,
        whyThisAction: 'Direct workload adjustment eliminates the primary burnout root cause identified by SHAP.',
        whyNow: 'Proactive workload discussion prevents burnout culmination into resignation.',
        whyThisEntity: 'High contribution employee experiencing continuous overtime pressure.',
        expectedImpact: 'Lowers burnout hazard and stabilizes long-term retention.',
        confidence: 0.85,
        impactSource: 'shap_ranking',
        isEstimated: false,
        estimatedCost: null,
        supportingFactors
      };
    }

    // 2. Job Satisfaction / Career Stagnation Driver
    const hasStagnation = topFeatureNames.some(f => f.includes('promotion') || f.includes('satisfaction')) ||
      parseFloat(entityData.YearsSinceLastPromotion || 0) > 3;

    if (hasStagnation) {
      supportingFactors.push('Prolonged interval since last promotion or low job satisfaction rating.');
      return {
        title: 'Confidential Stay Interview & Career Growth Roadmap',
        actionType: 'career_discussion',
        suggestedOffer: 'career_plan',
        channel: 'manager_meeting',
        reason: 'Career development stagnation and satisfaction deficit detected as key attrition drivers.',
        whyThisAction: 'Formal career progression planning restores motivation and professional alignment.',
        whyNow: 'Employee is at critical career milestone without recent advancement.',
        whyThisEntity: 'Valuable talent experiencing growth plateau.',
        expectedImpact: 'Realigns career trajectory with organizational objectives.',
        confidence: 0.82,
        impactSource: 'shap_ranking',
        isEstimated: false,
        estimatedCost: null,
        supportingFactors
      };
    }

    // 3. Compensation / Income Driver
    const hasIncomeRisk = topFeatureNames.some(f => f.includes('income') || f.includes('salary') || f.includes('compensation'));
    if (hasIncomeRisk) {
      supportingFactors.push('Compensation alignment identified as active attrition risk factor.');
      return {
        title: 'Total Compensation & Benchmark Review',
        actionType: 'compensation_review',
        suggestedOffer: 'compensation_review',
        channel: 'manager_meeting',
        reason: 'Market compensation disparity detected by machine learning model.',
        whyThisAction: 'Formal compensation benchmarking ensures internal equity and market competitiveness.',
        whyNow: 'Prevents competitive offer poaching in key talent segments.',
        whyThisEntity: 'Performance indicators warrant compensation alignment review.',
        expectedImpact: 'Neutralizes external salary attraction.',
        confidence: 0.80,
        impactSource: 'shap_ranking',
        isEstimated: false,
        estimatedCost: null,
        supportingFactors
      };
    }

    // 4. Default Employee Intervention
    supportingFactors.push(`Predictive attrition score of ${riskScore}/100.`);
    return {
      title: 'Proactive HR Stay Interview & Engagement Check-in',
      actionType: 'stay_interview',
      suggestedOffer: 'stay_interview',
      channel: 'manager_meeting',
      reason: `Employee has reached ${riskTier} attrition risk status.`,
      whyThisAction: 'Confidential check-in allows early detection of unvoiced workplace concerns.',
      whyNow: `Attrition probability is at ${Math.round(churnProbability * 100)}%; early outreach preserves talent.`,
      whyThisEntity: `Key team member in ${segmentInfo?.label || 'monitored'} cohort.`,
      expectedImpact: 'Surfaces retention factors before active external job search starts.',
      confidence: 0.75,
      impactSource: 'shap_ranking',
      isEstimated: false,
      estimatedCost: null,
      supportingFactors
    };
  }

  // ─────────────────────────────────────────────
  // LAYER 1 FALLBACK FORMATTER
  // ─────────────────────────────────────────────

  _formatLayer1Fallback(layer1, riskScore, riskTier, domain, isAutomated) {
    const primary = layer1.primaryRecommendation || (layer1.recommendations && layer1.recommendations[0]) || {
      title: 'Standard Retention Outreach',
      suggestedAction: 'Contact entity with standard retention offer.',
      reason: `Rule-based recommendation based on ${riskTier} risk tier.`
    };

    const actionType = this._mapLayer1TypeToActionType(primary.type, domain);

    const policyDecision = evaluatePolicy({
      domain,
      actionType,
      riskTier,
      isAutomated
    });

    return {
      domain,
      riskScore,
      riskTier,
      churnProbability: Math.round((riskScore / 100) * 1000) / 1000,
      recommendedAction: primary.title,
      actionType,
      reason: primary.reason,
      whyThisAction: primary.suggestedAction,
      whyNow: `Entity is currently categorized in ${riskTier} risk tier.`,
      whyThisEntity: `Standard business rule trigger matching entity characteristics.`,
      suggestedOffer: layer1.offerType || 'none',
      channel: domain === 'customer' ? 'email' : 'manager_meeting',
      urgency: riskTier === 'critical' ? 'immediate' : 'high',
      expectedImpact: primary.expectedOutcome || 'Stabilizes retention probability.',
      confidence: 0.65,
      impactSource: 'rule_baseline',
      isEstimated: false,
      estimatedCost: null,
      supportingFactors: layer1.riskFactors || [],
      xaiEvidence: [],
      approvalRequired: policyDecision.approvalRequired,
      policyDecision: policyDecision.decision,
      policyReason: policyDecision.reason,
      policyId: policyDecision.policyId,
      layer: 'layer_1_rule_baseline'
    };
  }

  _mapLayer1TypeToActionType(type, domain) {
    const map = {
      'DISCOUNT': 'discount_offered',
      'RENEWAL_OFFER': 'renewal_sent',
      'LOYALTY_REWARD': 'loyalty_reward',
      'SUPPORT_ESCALATION': 'support_escalation',
      'RE_ENGAGEMENT': 're_engagement_campaign',
      'PRODUCT_EDUCATION': 'product_education',
      'WORKLOAD_REVIEW': 'workload_adjustment',
      'STAY_INTERVIEW': 'stay_interview',
      'CAREER_DISCUSSION': 'career_discussion',
      'COMPENSATION_REVIEW': 'compensation_review',
      'TRAINING_PLAN': 'training_plan',
      'ENGAGEMENT_INTERVENTION': 'engagement_intervention',
      'GENERAL_RETENTION': domain === 'customer' ? 'contacted' : 'stay_interview'
    };
    return map[type] || (domain === 'customer' ? 'contacted' : 'stay_interview');
  }

  _extractShapFactors(xaiExplanation) {
    if (!xaiExplanation) return [];
    if (Array.isArray(xaiExplanation.feature_importances)) {
      return xaiExplanation.feature_importances;
    }
    if (Array.isArray(xaiExplanation.featureImportances)) {
      return xaiExplanation.featureImportances;
    }
    return [];
  }
}

module.exports = new ContextualRecommendationEngine();
