/**
 * RetentionIQ Phase 6 — ROI Engine
 * =================================
 * Deterministic, unexaggerated return-on-investment & economic impact calculations.
 *
 * Core Principles:
 *   - Strictly distinguishes between ESTIMATED Protected Value and REALIZED Value.
 *   - Strictly validates preconditions: requires cost > 0 and valid value basis.
 *   - Avoids Infinity, NaN, or fabricated figures; returns UNAVAILABLE when data is missing.
 *   - Complies with Zero-Causal-Overclaiming standards.
 */

class RoiService {
  /**
   * Calculates the estimated protected value based on genuine delta retention probabilities.
   *
   * @param {object} params
   * @param {number} params.annualValue - Verified customer or employee annual value basis
   * @param {number} params.baselineProbability - Pre-intervention retention probability (0 to 1)
   * @param {number} params.postInterventionProbability - Modeled post-intervention retention probability (0 to 1)
   * @returns {{ protectedValue: number|null, deltaProbability: number|null, isEstimated: boolean, impactSource: string, reason: string|null }}
   */
  calculateProtectedValue({ annualValue, baselineProbability, postInterventionProbability }) {
    if (
      annualValue === undefined ||
      annualValue === null ||
      isNaN(Number(annualValue)) ||
      Number(annualValue) <= 0
    ) {
      return {
        protectedValue: null,
        deltaProbability: null,
        isEstimated: false,
        impactSource: 'UNAVAILABLE',
        reason: 'INSUFFICIENT_VALUE_DATA'
      };
    }

    if (
      baselineProbability === undefined ||
      baselineProbability === null ||
      postInterventionProbability === undefined ||
      postInterventionProbability === null ||
      isNaN(Number(baselineProbability)) ||
      isNaN(Number(postInterventionProbability))
    ) {
      return {
        protectedValue: null,
        deltaProbability: null,
        isEstimated: false,
        impactSource: 'UNAVAILABLE',
        reason: 'INSUFFICIENT_OUTCOME_DATA'
      };
    }

    const baseProb = Math.max(0, Math.min(1, Number(baselineProbability)));
    const postProb = Math.max(0, Math.min(1, Number(postInterventionProbability)));
    const deltaProbability = Math.max(0, postProb - baseProb);

    if (deltaProbability === 0) {
      return {
        protectedValue: 0,
        deltaProbability: 0,
        isEstimated: true,
        impactSource: 'MODEL_ESTIMATE',
        reason: null
      };
    }

    const protectedValue = Math.round(Number(annualValue) * deltaProbability * 100) / 100;

    return {
      protectedValue,
      deltaProbability: Math.round(deltaProbability * 1000) / 1000,
      isEstimated: true,
      impactSource: 'MODEL_ESTIMATE',
      reason: null
    };
  }

  /**
   * Calculates Net ROI percentage: ((Value - Cost) / Cost) * 100.
   *
   * @param {object} params
   * @param {number} params.value - Value basis (realized value or estimated protected value)
   * @param {number} params.cost - Known intervention cost
   * @param {boolean} [params.isRealized=false] - True if calculating realized ROI from observed revenue
   * @returns {{
   *   roi: number|null,
   *   roiType: 'ESTIMATED_ROI'|'REALIZED_ROI'|'UNAVAILABLE',
   *   isEstimated: boolean,
   *   valueBasis: number|null,
   *   costBasis: number|null,
   *   calculatedAt: Date|null,
   *   unavailableReason: string
   * }}
   */
  calculateROI({ value, cost, isRealized = false }) {
    const numCost = Number(cost);
    const numValue = Number(value);

    // Validate Cost
    if (cost === undefined || cost === null || isNaN(numCost) || numCost <= 0) {
      return {
        roi: null,
        roiType: 'UNAVAILABLE',
        isEstimated: !isRealized,
        valueBasis: !isNaN(numValue) ? numValue : null,
        costBasis: null,
        calculatedAt: null,
        unavailableReason: isNaN(numCost) || cost === null ? 'INSUFFICIENT_COST_DATA' : 'INVALID_DENOMINATOR'
      };
    }

    // Validate Value
    if (value === undefined || value === null || isNaN(numValue) || numValue < 0) {
      return {
        roi: null,
        roiType: 'UNAVAILABLE',
        isEstimated: !isRealized,
        valueBasis: null,
        costBasis: numCost,
        calculatedAt: null,
        unavailableReason: 'INSUFFICIENT_VALUE_DATA'
      };
    }

    // Deterministic Net ROI calculation
    const rawRoi = ((numValue - numCost) / numCost) * 100;

    if (!isFinite(rawRoi)) {
      return {
        roi: null,
        roiType: 'UNAVAILABLE',
        isEstimated: !isRealized,
        valueBasis: numValue,
        costBasis: numCost,
        calculatedAt: null,
        unavailableReason: 'INVALID_DENOMINATOR'
      };
    }

    const roi = Math.round(rawRoi * 100) / 100;
    const roiType = isRealized ? 'REALIZED_ROI' : 'ESTIMATED_ROI';

    return {
      roi,
      roiType,
      isEstimated: !isRealized,
      valueBasis: numValue,
      costBasis: numCost,
      calculatedAt: new Date(),
      unavailableReason: 'NONE'
    };
  }
}

module.exports = new RoiService();
