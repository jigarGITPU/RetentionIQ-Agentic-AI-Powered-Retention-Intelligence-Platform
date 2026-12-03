/**
 * RetentionIQ — Retention Recommendation Rule Engine
 *
 * This service generates deterministic, business-rule-based retention recommendations
 * from existing ML outputs (riskScore, riskTier, segment, entityData fields).
 *
 * IMPORTANT: This is NOT Agentic AI, SHAP, or LIME.
 * It is a transparent, rule-based recommendation engine.
 * Advanced XAI and Agentic AI remain future scope.
 *
 * Priority Score Formula (documented):
 *   priorityScore = (riskNormalized × 0.7) + (valueNormalized × 0.3)
 *   Where:
 *     riskNormalized  = riskScore / 100
 *     valueNormalized = normalize(customerValue, minVal, maxVal) if available, else 0
 *   If valueNormalized = 0 → valueAvailable = false in output
 *
 * Priority Tiers:
 *   ≥ 0.75 → Critical Priority
 *   ≥ 0.50 → High Priority
 *   ≥ 0.30 → Medium Priority
 *    < 0.30 → Low Priority
 */

// ─────────────────────────────────────────────
// FIELD DETECTION HELPERS
// Case-insensitive keyword search across entity data keys
// ─────────────────────────────────────────────

/**
 * Find a value from entityData by matching column name keywords.
 * Returns { key, value } or null if not found.
 */
function findField(entityData, keywords) {
  if (!entityData) return null;
  const keys = Object.keys(entityData);
  for (const keyword of keywords) {
    const match = keys.find(k => k.toLowerCase().includes(keyword.toLowerCase()));
    if (match !== undefined && entityData[match] !== undefined && entityData[match] !== null && entityData[match] !== '') {
      return { key: match, value: entityData[match] };
    }
  }
  return null;
}

function getNumericValue(entityData, keywords) {
  const found = findField(entityData, keywords);
  if (!found) return null;
  const num = parseFloat(found.value);
  return isNaN(num) ? null : num;
}

function getStringValue(entityData, keywords) {
  const found = findField(entityData, keywords);
  if (!found) return null;
  return String(found.value).toLowerCase().trim();
}

function getBooleanLike(entityData, keywords) {
  const str = getStringValue(entityData, keywords);
  if (str === null) return null;
  return ['yes', 'true', '1', 'y'].includes(str);
}

// ─────────────────────────────────────────────
// RISK FACTOR DETECTION
// ─────────────────────────────────────────────

/**
 * Evaluates customer risk factors from entityData.
 * Returns array of human-readable risk factor strings.
 */
function detectCustomerRiskFactors(entityData) {
  const factors = [];

  const monthlyCharges = getNumericValue(entityData, ['monthlycharge', 'monthly_charge', 'monthlyfee', 'charges']);
  if (monthlyCharges !== null && monthlyCharges > 70) {
    factors.push('High monthly charges');
  }

  const tenure = getNumericValue(entityData, ['tenure', 'months_active', 'account_age']);
  if (tenure !== null && tenure < 12) {
    factors.push('Short tenure (less than 12 months)');
  }

  const contract = getStringValue(entityData, ['contract', 'contracttype', 'plan_type', 'subscription_type']);
  if (contract && (contract.includes('month') || contract.includes('monthly'))) {
    factors.push('Month-to-month contract (no commitment)');
  }

  const totalCharges = getNumericValue(entityData, ['totalcharge', 'total_charge', 'total_spend', 'totalspend']);
  if (totalCharges !== null && monthlyCharges !== null && tenure !== null && tenure > 0) {
    const expectedTotal = monthlyCharges * tenure;
    if (totalCharges < expectedTotal * 0.5) {
      factors.push('Lower-than-expected total spend');
    }
  }

  const numProducts = getNumericValue(entityData, ['numofproducts', 'num_products', 'products', 'services']);
  if (numProducts !== null && numProducts <= 1) {
    factors.push('Low product adoption (1 or fewer products)');
  }

  const isActive = getBooleanLike(entityData, ['isactivemember', 'active_member', 'is_active', 'active']);
  if (isActive === false) {
    factors.push('Inactive member status');
  }

  const numComplaints = getNumericValue(entityData, ['complaint', 'complain', 'support_tickets', 'tickets']);
  if (numComplaints !== null && numComplaints > 2) {
    factors.push('Multiple support complaints/tickets');
  }

  const satisfaction = getNumericValue(entityData, ['satisfaction', 'sat_score', 'nps', 'rating']);
  if (satisfaction !== null && satisfaction <= 3) {
    factors.push('Low satisfaction score');
  }

  const daysSinceActivity = getNumericValue(entityData, ['daysinactive', 'days_since', 'last_activity', 'inactivity']);
  if (daysSinceActivity !== null && daysSinceActivity > 30) {
    factors.push(`Inactive for ${Math.round(daysSinceActivity)} days`);
  }

  if (factors.length === 0) {
    factors.push('Elevated churn probability detected by ML model');
  }

  return factors;
}

/**
 * Evaluates employee risk factors from entityData.
 * Returns array of human-readable risk factor strings.
 */
function detectEmployeeRiskFactors(entityData) {
  const factors = [];

  const overtime = getBooleanLike(entityData, ['overtime', 'over_time', 'overwork']);
  if (overtime === true) {
    factors.push('High overtime workload');
  }

  const satisfaction = getNumericValue(entityData, ['jobsatisfaction', 'job_satisfaction', 'satisfaction', 'engagementscore']);
  if (satisfaction !== null && satisfaction <= 2) {
    factors.push('Low job satisfaction score');
  }

  const yearsPromotion = getNumericValue(entityData, ['yearssincelastpromotion', 'years_since_promotion', 'last_promotion']);
  if (yearsPromotion !== null && yearsPromotion > 3) {
    factors.push(`No promotion in ${Math.round(yearsPromotion)} years`);
  }

  const income = getNumericValue(entityData, ['monthlyincome', 'monthly_income', 'salary', 'compensation']);
  if (income !== null && income < 3000) {
    factors.push('Below-average monthly income');
  }

  const training = getNumericValue(entityData, ['trainingtimeslastyear', 'training_times', 'training']);
  if (training !== null && training === 0) {
    factors.push('No training opportunities last year');
  }

  const workLifeBalance = getNumericValue(entityData, ['worklifebalance', 'work_life_balance', 'balance']);
  if (workLifeBalance !== null && workLifeBalance <= 2) {
    factors.push('Poor work-life balance rating');
  }

  const environment = getNumericValue(entityData, ['environmentsatisfaction', 'environment_satisfaction', 'env_sat']);
  if (environment !== null && environment <= 2) {
    factors.push('Low environment satisfaction');
  }

  const yearsAtCompany = getNumericValue(entityData, ['yearsatcompany', 'years_at_company', 'tenure', 'experience']);
  if (yearsAtCompany !== null && yearsAtCompany < 2) {
    factors.push('New employee (less than 2 years tenure)');
  }

  if (factors.length === 0) {
    factors.push('Elevated attrition probability detected by ML model');
  }

  return factors;
}

// ─────────────────────────────────────────────
// CUSTOMER VALUE DETECTION
// ─────────────────────────────────────────────

/**
 * Attempts to extract a numeric customer value indicator.
 * Returns null if unavailable — never fabricates a value.
 */
function detectCustomerValue(entityData) {
  // Try explicit CLV/value columns first
  let val = getNumericValue(entityData, ['clv', 'customer_value', 'ltv', 'lifetime_value', 'customervalue']);
  if (val !== null) return val;

  // Estimate from total charges if available
  val = getNumericValue(entityData, ['totalcharge', 'total_charge', 'total_spend', 'totalspend', 'totalamount']);
  if (val !== null) return val;

  // Estimate from monthly charges × tenure
  const monthly = getNumericValue(entityData, ['monthlycharge', 'monthly_charge', 'monthlyfee', 'charges']);
  const tenure = getNumericValue(entityData, ['tenure', 'months_active', 'account_age']);
  if (monthly !== null && tenure !== null) return monthly * tenure;

  // For employees use income as proxy
  val = getNumericValue(entityData, ['monthlyincome', 'monthly_income', 'salary', 'compensation']);
  if (val !== null) return val;

  return null;
}

// ─────────────────────────────────────────────
// PRIORITY SCORE CALCULATION
// Documented formula — transparent and adjustable
// ─────────────────────────────────────────────

/**
 * Calculates Retention Priority Score.
 *
 * Formula:
 *   priorityScore = (riskNormalized × 0.7) + (valueNormalized × 0.3)
 *
 * If customer value is unavailable:
 *   priorityScore = riskNormalized (risk only, clearly indicated)
 *
 * @param {number} riskScore - 0 to 100
 * @param {number|null} customerValue - numeric or null
 * @param {number} minValue - dataset minimum value for normalization
 * @param {number} maxValue - dataset maximum value for normalization
 * @returns {{ priorityScore, priorityTier, valueAvailable }}
 */
function calculatePriorityScore(riskScore, customerValue, minValue = 0, maxValue = 100) {
  const riskNormalized = Math.min(1, Math.max(0, riskScore / 100));

  let priorityScore;
  let valueAvailable = false;

  if (customerValue !== null && customerValue !== undefined && maxValue > minValue) {
    const valueNormalized = Math.min(1, Math.max(0, (customerValue - minValue) / (maxValue - minValue)));
    priorityScore = (riskNormalized * 0.7) + (valueNormalized * 0.3);
    valueAvailable = true;
  } else {
    // Risk-only fallback
    priorityScore = riskNormalized;
    valueAvailable = false;
  }

  let priorityTier;
  if (priorityScore >= 0.75) priorityTier = 'critical';
  else if (priorityScore >= 0.50) priorityTier = 'high';
  else if (priorityScore >= 0.30) priorityTier = 'medium';
  else priorityTier = 'low';

  return {
    priorityScore: Math.round(priorityScore * 1000) / 1000,
    priorityTier,
    valueAvailable
  };
}

// ─────────────────────────────────────────────
// CUSTOMER RECOMMENDATION RULES
// ─────────────────────────────────────────────

/**
 * Generates customer retention recommendations based on risk factors and entity data.
 * Returns an array of recommendation objects ordered by priority.
 */
function generateCustomerRecommendation(riskScore, riskTier, entityData, riskFactors) {
  const recommendations = [];

  const monthlyCharges = getNumericValue(entityData, ['monthlycharge', 'monthly_charge', 'monthlyfee', 'charges']);
  const tenure = getNumericValue(entityData, ['tenure', 'months_active', 'account_age']);
  const contract = getStringValue(entityData, ['contract', 'contracttype', 'plan_type', 'subscription_type']);
  const numComplaints = getNumericValue(entityData, ['complaint', 'complain', 'support_tickets', 'tickets']);
  const isActive = getBooleanLike(entityData, ['isactivemember', 'active_member', 'is_active', 'active']);
  const daysSinceActivity = getNumericValue(entityData, ['daysinactive', 'days_since', 'last_activity', 'inactivity']);
  const satisfaction = getNumericValue(entityData, ['satisfaction', 'sat_score', 'nps', 'rating']);
  const numProducts = getNumericValue(entityData, ['numofproducts', 'num_products', 'products', 'services']);

  const isCritical = riskTier === 'critical';
  const isHigh = riskTier === 'high' || riskTier === 'critical';

  // Rule 1: High charges + critical/high risk → discount/plan optimization
  if (isHigh && monthlyCharges !== null && monthlyCharges > 70) {
    const discountLevel = isCritical ? '20%' : (monthlyCharges > 100 ? '15%' : '10%');
    recommendations.push({
      type: 'DISCOUNT',
      title: `Personalized ${discountLevel} Retention Discount`,
      reason: `High monthly charges (${monthlyCharges.toFixed(0)}) combined with ${riskTier} churn risk.`,
      priority: isCritical ? 'critical' : 'high',
      suggestedAction: `Offer a ${discountLevel} discount or billing optimization to reduce churn probability.`,
      expectedOutcome: 'Reduce financial pressure and improve perceived value, decreasing churn probability.'
    });
  }

  // Rule 2: Month-to-month contract + high/critical risk → renewal offer
  if (isHigh && contract && (contract.includes('month') || contract.includes('monthly'))) {
    recommendations.push({
      type: 'RENEWAL_OFFER',
      title: 'Contract Renewal Incentive',
      reason: `Customer is on a month-to-month contract with ${riskTier} churn risk — no long-term commitment.`,
      priority: isCritical ? 'critical' : 'high',
      suggestedAction: 'Proactively offer an annual or biannual contract with a renewal discount or added benefits.',
      expectedOutcome: 'Secure long-term commitment and reduce near-term churn risk.'
    });
  }

  // Rule 3: Long tenure + critical/high risk → VIP loyalty reward
  if (isHigh && tenure !== null && tenure > 24) {
    recommendations.push({
      type: 'LOYALTY_REWARD',
      title: 'Loyalty VIP Reward',
      reason: `Long-tenure customer (${Math.round(tenure)} months) with elevated churn risk deserves recognition.`,
      priority: isCritical ? 'critical' : 'high',
      suggestedAction: 'Offer a loyalty reward — premium upgrade, free add-on, or exclusive benefit — to reinforce relationship value.',
      expectedOutcome: 'Strengthen emotional loyalty and perceived appreciation, reducing attrition likelihood.'
    });
  }

  // Rule 4: Multiple complaints → priority support
  if (isHigh && numComplaints !== null && numComplaints > 2) {
    recommendations.push({
      type: 'SUPPORT_ESCALATION',
      title: 'Priority Support Escalation',
      reason: `Customer has raised ${Math.round(numComplaints)} support complaints and is at ${riskTier} churn risk.`,
      priority: isCritical ? 'critical' : 'high',
      suggestedAction: 'Escalate to a senior support agent. Proactively resolve outstanding issues and offer goodwill credit.',
      expectedOutcome: 'Resolve friction points and demonstrate service commitment to prevent churn.'
    });
  }

  // Rule 5: Inactive member or long inactivity → re-engagement
  if ((isActive === false || (daysSinceActivity !== null && daysSinceActivity > 30)) && isHigh) {
    recommendations.push({
      type: 'RE_ENGAGEMENT',
      title: 'Re-Engagement Campaign',
      reason: `Customer shows signs of disengagement ${daysSinceActivity ? `(inactive ${Math.round(daysSinceActivity)} days)` : ''} with ${riskTier} churn risk.`,
      priority: isCritical ? 'critical' : 'high',
      suggestedAction: 'Launch a personalized re-engagement campaign: usage tips, new feature highlights, or a special re-activation offer.',
      expectedOutcome: 'Revive engagement, increase product stickiness, and reduce churn probability.'
    });
  }

  // Rule 6: Low satisfaction score
  if (isHigh && satisfaction !== null && satisfaction <= 3) {
    recommendations.push({
      type: 'VIP_INTERVENTION',
      title: 'High-Priority Retention Intervention',
      reason: `Low satisfaction score (${satisfaction}/5 or ${satisfaction}/10) combined with ${riskTier} churn risk.`,
      priority: 'critical',
      suggestedAction: 'Direct outreach from account manager. Understand dissatisfaction root cause and offer tailored remediation.',
      expectedOutcome: 'Identify and resolve core satisfaction issues before churn materializes.'
    });
  }

  // Rule 7: Low product adoption → education
  if (numProducts !== null && numProducts <= 1 && isHigh) {
    recommendations.push({
      type: 'PRODUCT_EDUCATION',
      title: 'Product Education & Onboarding',
      reason: `Customer uses only ${Math.round(numProducts)} product(s), suggesting limited engagement with the platform.`,
      priority: 'medium',
      suggestedAction: 'Send personalized product walkthrough, usage tips, or invite to a feature demonstration session.',
      expectedOutcome: 'Increase feature adoption, deepen product usage, and improve retention through value discovery.'
    });
  }

  // Rule 8: Generic — fallback for high/critical with no specific trigger
  if (recommendations.length === 0 && isHigh) {
    recommendations.push({
      type: 'GENERAL_RETENTION',
      title: 'Proactive Retention Outreach',
      reason: `Customer is at ${riskTier} churn risk based on ML model prediction.`,
      priority: isCritical ? 'critical' : 'high',
      suggestedAction: 'Contact the customer proactively to understand concerns and offer appropriate retention incentive.',
      expectedOutcome: 'Reduce churn probability through direct human engagement.'
    });
  }

  // Sort by priority weight
  const priorityWeight = { critical: 4, high: 3, medium: 2, low: 1 };
  recommendations.sort((a, b) => (priorityWeight[b.priority] || 0) - (priorityWeight[a.priority] || 0));

  return recommendations;
}

// ─────────────────────────────────────────────
// EMPLOYEE RECOMMENDATION RULES
// ─────────────────────────────────────────────

/**
 * Generates HR retention recommendations for employee attrition risk.
 */
function generateEmployeeRecommendation(riskScore, riskTier, entityData, riskFactors) {
  const recommendations = [];

  const overtime = getBooleanLike(entityData, ['overtime', 'over_time', 'overwork']);
  const satisfaction = getNumericValue(entityData, ['jobsatisfaction', 'job_satisfaction', 'satisfaction']);
  const yearsPromotion = getNumericValue(entityData, ['yearssincelastpromotion', 'years_since_promotion', 'last_promotion']);
  const income = getNumericValue(entityData, ['monthlyincome', 'monthly_income', 'salary', 'compensation']);
  const training = getNumericValue(entityData, ['trainingtimeslastyear', 'training_times', 'training']);
  const workLifeBalance = getNumericValue(entityData, ['worklifebalance', 'work_life_balance', 'balance']);
  const yearsAtCompany = getNumericValue(entityData, ['yearsatcompany', 'years_at_company', 'tenure']);
  const environment = getNumericValue(entityData, ['environmentsatisfaction', 'environment_satisfaction']);

  const isCritical = riskTier === 'critical';
  const isHigh = riskTier === 'high' || riskTier === 'critical';

  // Rule 1: High overtime → workload review
  if (overtime === true && isHigh) {
    recommendations.push({
      type: 'WORKLOAD_REVIEW',
      title: 'Workload Review & Adjustment',
      reason: `Employee is working overtime with ${riskTier} attrition risk — burnout is a key driver.`,
      priority: isCritical ? 'critical' : 'high',
      suggestedAction: 'Conduct manager discussion to review current workload. Explore team support, deadline flexibility, or task redistribution.',
      expectedOutcome: 'Reduce burnout risk and improve work-life balance, lowering attrition probability.'
    });
  }

  // Rule 2: Low satisfaction → stay interview
  if (isHigh && satisfaction !== null && satisfaction <= 2) {
    recommendations.push({
      type: 'STAY_INTERVIEW',
      title: 'Stay Interview — Urgent',
      reason: `Low job satisfaction (${satisfaction}/4 or similar) combined with ${riskTier} attrition risk.`,
      priority: 'critical',
      suggestedAction: 'Schedule a confidential stay interview with HR or direct manager to understand concerns and formulate a retention plan.',
      expectedOutcome: 'Surface and address dissatisfaction root causes before the employee decides to leave.'
    });
  }

  // Rule 3: No promotion in 3+ years → career discussion
  if (isHigh && yearsPromotion !== null && yearsPromotion > 3) {
    recommendations.push({
      type: 'CAREER_DISCUSSION',
      title: 'Career Progression Discussion',
      reason: `Employee has not received a promotion in ${Math.round(yearsPromotion)} years with ${riskTier} attrition risk.`,
      priority: isCritical ? 'critical' : 'high',
      suggestedAction: 'Schedule a career development discussion. Present a clear growth roadmap, mentorship opportunities, or upcoming promotion timeline.',
      expectedOutcome: 'Demonstrate investment in employee future, improving engagement and retention commitment.'
    });
  }

  // Rule 4: Low income → compensation review
  if (isHigh && income !== null && income < 3000) {
    recommendations.push({
      type: 'COMPENSATION_REVIEW',
      title: 'Compensation & Benefits Review',
      reason: `Below-average monthly income (${income.toFixed(0)}) combined with ${riskTier} attrition risk — compensation concern likely.`,
      priority: isCritical ? 'critical' : 'high',
      suggestedAction: 'HR to conduct a salary benchmarking review. Consider merit increase, bonus, or enhanced benefits package.',
      expectedOutcome: 'Align compensation with market rates and reduce financial motivation to seek other employment.'
    });
  }

  // Rule 5: No training → training plan
  if (isHigh && training !== null && training === 0) {
    recommendations.push({
      type: 'TRAINING_PLAN',
      title: 'Learning & Development Plan',
      reason: `Employee received no training last year with ${riskTier} attrition risk — skill stagnation is a retention risk.`,
      priority: 'high',
      suggestedAction: 'Enroll employee in relevant skill development programs, certifications, or internal training initiatives.',
      expectedOutcome: 'Invest in employee growth, improve engagement, and reduce attrition through professional development.'
    });
  }

  // Rule 6: Poor work-life balance
  if (isHigh && workLifeBalance !== null && workLifeBalance <= 2) {
    recommendations.push({
      type: 'ENGAGEMENT_INTERVENTION',
      title: 'Work-Life Balance & Flexibility Review',
      reason: `Low work-life balance rating (${workLifeBalance}/4) with ${riskTier} attrition risk.`,
      priority: isCritical ? 'critical' : 'high',
      suggestedAction: 'Discuss flexible work arrangements, remote options, or schedule adjustments with manager.',
      expectedOutcome: 'Improve work-life quality and reduce attrition driven by personal wellbeing concerns.'
    });
  }

  // Fallback
  if (recommendations.length === 0 && isHigh) {
    recommendations.push({
      type: 'STAY_INTERVIEW',
      title: 'Proactive Stay Interview',
      reason: `Employee is at ${riskTier} attrition risk based on ML model prediction.`,
      priority: isCritical ? 'critical' : 'high',
      suggestedAction: 'HR to conduct a stay interview to understand employee concerns and create a personalized retention plan.',
      expectedOutcome: 'Surface key attrition drivers and engage employee with a targeted retention response.'
    });
  }

  const priorityWeight = { critical: 4, high: 3, medium: 2, low: 1 };
  recommendations.sort((a, b) => (priorityWeight[b.priority] || 0) - (priorityWeight[a.priority] || 0));

  return recommendations;
}

// ─────────────────────────────────────────────
// OFFER RECOMMENDATION
// ─────────────────────────────────────────────

/**
 * Maps a customer recommendation to a specific personalized offer.
 * Only for customer domain — employee domain uses HR actions.
 */
function generateOffer(riskTier, entityData, domain, primaryRecommendationType) {
  if (domain !== 'customer') {
    // Employee offers are HR actions, not discount offers
    const empMap = {
      'WORKLOAD_REVIEW': { offerType: 'none', offerReason: 'Workload review scheduled with management.' },
      'STAY_INTERVIEW': { offerType: 'none', offerReason: 'Stay interview to be conducted by HR.' },
      'CAREER_DISCUSSION': { offerType: 'career_plan', offerReason: 'Career development plan and growth roadmap discussion.' },
      'COMPENSATION_REVIEW': { offerType: 'compensation_review', offerReason: 'Salary benchmarking and compensation adjustment review.' },
      'TRAINING_PLAN': { offerType: 'training_plan', offerReason: 'Skill development and certification program enrollment.' },
      'ENGAGEMENT_INTERVENTION': { offerType: 'none', offerReason: 'Work-life balance and flexibility discussion.' }
    };
    return empMap[primaryRecommendationType] || { offerType: 'none', offerReason: 'HR retention action required.' };
  }

  const monthlyCharges = getNumericValue(entityData, ['monthlycharge', 'monthly_charge', 'monthlyfee', 'charges']);
  const tenure = getNumericValue(entityData, ['tenure', 'months_active', 'account_age']);

  const offerMap = {
    'DISCOUNT': (() => {
      if (riskTier === 'critical' && tenure !== null && tenure > 24) {
        return { offerType: '20_percent_discount', offerReason: 'Critical risk long-tenure customer — maximum loyalty discount applied.' };
      }
      if (riskTier === 'critical' || (monthlyCharges !== null && monthlyCharges > 100)) {
        return { offerType: '15_percent_discount', offerReason: 'High-value high-risk customer — significant discount to retain.' };
      }
      return { offerType: '10_percent_discount', offerReason: 'Elevated churn risk — promotional discount to improve retention.' };
    })(),
    'RENEWAL_OFFER': { offerType: 'renewal_discount', offerReason: 'Month-to-month customer — annual renewal discount to secure commitment.' },
    'LOYALTY_REWARD': { offerType: 'loyalty_reward', offerReason: 'Long-tenure customer appreciation reward.' },
    'VIP_INTERVENTION': { offerType: 'premium_upgrade', offerReason: 'VIP intervention with complimentary premium feature access.' },
    'SUPPORT_ESCALATION': { offerType: 'free_support_period', offerReason: 'Complimentary priority support to resolve outstanding issues.' },
    'RE_ENGAGEMENT': { offerType: 're_engagement_offer', offerReason: 'Re-engagement campaign with special returning member offer.' },
    'PRODUCT_EDUCATION': { offerType: 'free_addon', offerReason: 'Complimentary add-on to encourage product exploration.' },
    'GENERAL_RETENTION': { offerType: '10_percent_discount', offerReason: 'Proactive discount for at-risk customer.' }
  };

  return offerMap[primaryRecommendationType] || { offerType: 'none', offerReason: 'No specific offer applicable.' };
}

// ─────────────────────────────────────────────
// COMMUNICATION TEMPLATE GENERATION
// ─────────────────────────────────────────────

/**
 * Generates a personalized retention communication draft.
 * This produces a text draft only — no actual email/SMS is sent.
 *
 * @param {Object} entityData - Raw entity fields
 * @param {Object} recommendation - Primary recommendation object
 * @param {string} offerType - Offer type from generateOffer()
 * @param {string} domain - 'customer' or 'employee'
 * @returns {{ subject, body, channel }}
 */
function generateCommunication(entityData, recommendation, offerType, domain) {
  const name = getStringValue(entityData, ['name', 'customername', 'customer_name', 'firstname', 'first_name', 'employeename', 'employee_name']) || null;
  const displayName = name ? name.charAt(0).toUpperCase() + name.slice(1) : (domain === 'customer' ? 'Valued Customer' : 'Team Member');

  if (domain === 'customer') {
    const offerMessages = {
      '10_percent_discount': { offer: 'a 10% discount on your next billing cycle', benefit: 'save on your monthly plan' },
      '15_percent_discount': { offer: 'a 15% loyalty discount', benefit: 'significantly reduce your monthly costs' },
      '20_percent_discount': { offer: 'an exclusive 20% loyalty discount', benefit: 'enjoy our best available rate' },
      'renewal_discount': { offer: 'a special renewal discount when you switch to an annual plan', benefit: 'lock in a lower rate and enjoy uninterrupted service' },
      'loyalty_reward': { offer: 'a loyalty reward as a token of our appreciation', benefit: 'enjoy complimentary benefits' },
      'premium_upgrade': { offer: 'a complimentary premium feature upgrade', benefit: 'experience our full platform capabilities' },
      'free_addon': { offer: 'a free add-on service', benefit: 'explore more of what we offer' },
      'free_support_period': { offer: 'a complimentary priority support period', benefit: 'get dedicated assistance at no extra cost' },
      're_engagement_offer': { offer: 'a special re-engagement offer', benefit: 'rediscover the full value of your membership' }
    };

    const offerMsg = offerMessages[offerType] || { offer: 'a special personalized offer', benefit: 'enhance your experience with us' };

    return {
      channel: 'email',
      subject: `A special offer just for you, ${displayName}`,
      body: `Dear ${displayName},

We hope you're doing well. At RetentionIQ, we truly value every customer, and your continued relationship means a great deal to us.

We noticed that your experience with us might benefit from some additional attention, and we'd love to help ensure you're getting the most value from our services.

As a gesture of our appreciation, we'd like to offer you ${offerMsg.offer}, so you can ${offerMsg.benefit}.

${recommendation?.suggestedAction ? `Our team is ready to assist you and would love to connect personally to understand how we can better serve your needs.` : ''}

To take advantage of this offer or to speak with a member of our customer success team, simply reply to this message or contact us directly.

We value your business and look forward to continuing to serve you.

Warm regards,
The Customer Success Team
RetentionIQ

---
Note: This communication is part of our customer care program. If you have any concerns, please contact our support team.`
    };
  } else {
    // Employee communication — HR internal memo style
    const actionMessages = {
      'STAY_INTERVIEW': 'schedule a confidential stay interview at your earliest convenience to discuss your experience and career goals',
      'WORKLOAD_REVIEW': 'review your current workload and explore how we can better support you',
      'CAREER_DISCUSSION': 'discuss your career development roadmap and upcoming growth opportunities within the organization',
      'COMPENSATION_REVIEW': 'conduct a compensation benchmarking review to ensure your remuneration reflects your contributions and market standards',
      'TRAINING_PLAN': 'explore learning and development opportunities that can support your professional growth',
      'ENGAGEMENT_INTERVENTION': 'discuss flexible working arrangements and other wellbeing initiatives that might better suit your needs'
    };

    const actionMsg = actionMessages[recommendation?.type] || 'connect with you regarding your overall experience and wellbeing at the organization';

    return {
      channel: 'internal_memo',
      subject: `HR Check-In — ${displayName}`,
      body: `Dear ${displayName},

I hope this message finds you well.

As part of our ongoing commitment to employee wellbeing and career growth, we'd like to ${actionMsg}.

Your contributions to the team are valued, and we want to ensure you have the support and opportunities you deserve to thrive in your role.

I'd appreciate the opportunity to schedule a meeting at your convenience. Please feel free to suggest a time that works best for you.

This conversation is entirely confidential and is intended to support your continued success and satisfaction within the organization.

Looking forward to speaking with you.

Kind regards,
HR Department

---
This is a confidential HR communication. Please do not share externally.`
    };
  }
}

// ─────────────────────────────────────────────
// MAIN PUBLIC FUNCTIONS
// ─────────────────────────────────────────────

/**
 * Process a single entity (customer or employee) and generate full retention intelligence.
 *
 * @param {Object} options
 * @param {string} options.domain - 'customer' | 'employee'
 * @param {number} options.riskScore - 0 to 100
 * @param {string} options.riskTier - 'low'|'medium'|'high'|'critical'
 * @param {Object} options.entityData - Row data from dataset
 * @param {number} options.entityIndex - Row index
 * @param {Object|null} options.segmentInfo - Cluster info { clusterId, label, statistics }
 * @param {number|null} options.minValue - Dataset min for normalization
 * @param {number|null} options.maxValue - Dataset max for normalization
 */
function processEntity({ domain, riskScore, riskTier, entityData, entityIndex, segmentInfo, minValue, maxValue }) {
  const isCustomer = domain === 'customer';

  // Detect risk factors
  const riskFactors = isCustomer
    ? detectCustomerRiskFactors(entityData)
    : detectEmployeeRiskFactors(entityData);

  // Detect customer value
  const customerValue = detectCustomerValue(entityData);

  // Calculate priority
  const { priorityScore, priorityTier, valueAvailable } = calculatePriorityScore(
    riskScore,
    customerValue,
    minValue || 0,
    maxValue || 100
  );

  // Generate recommendations
  const recommendations = isCustomer
    ? generateCustomerRecommendation(riskScore, riskTier, entityData, riskFactors)
    : generateEmployeeRecommendation(riskScore, riskTier, entityData, riskFactors);

  const primaryRecommendation = recommendations[0] || null;

  // Generate offer
  const { offerType, offerReason } = generateOffer(
    riskTier,
    entityData,
    domain,
    primaryRecommendation?.type
  );

  return {
    entityId: String(entityIndex),
    entityData,
    riskScore,
    riskTier,
    riskFactors,
    segmentId: segmentInfo?.clusterId !== undefined ? segmentInfo.clusterId : null,
    segmentLabel: segmentInfo?.label || null,
    priorityScore,
    priorityTier,
    valueAvailable,
    customerValue,
    recommendations,
    primaryRecommendation,
    offerType,
    offerReason
  };
}

/**
 * Generate communication draft for an entity.
 */
function generateEntityCommunication(entityData, recommendation, offerType, domain) {
  return generateCommunication(entityData, recommendation, offerType, domain);
}

module.exports = {
  processEntity,
  calculatePriorityScore,
  detectCustomerRiskFactors,
  detectEmployeeRiskFactors,
  detectCustomerValue,
  generateCustomerRecommendation,
  generateEmployeeRecommendation,
  generateOffer,
  generateEntityCommunication
};
