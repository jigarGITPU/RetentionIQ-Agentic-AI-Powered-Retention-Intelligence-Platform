/**
 * RetentionIQ Phase 5 — Condition Engine
 * =======================================
 * Safe, expression-free rule evaluator.
 *
 * Supported Operators:
 *   - equals, notEquals
 *   - greaterThan, greaterThanOrEqual
 *   - lessThan, lessThanOrEqual
 *   - contains, in, notIn, exists
 *
 * Safe Evaluation:
 *   - Strictly rejects arbitrary JavaScript code execution or eval().
 *   - Case-insensitive field search across nested entity data.
 */

class ConditionEngine {
  /**
   * Resolves a value from target object using direct key or case-insensitive lookup.
   */
  static resolveFieldValue(target, fieldPath) {
    if (!target || typeof target !== 'object' || !fieldPath) return undefined;

    // Check direct match or dot notation
    const parts = fieldPath.split('.');
    let current = target;

    for (const part of parts) {
      if (current === undefined || current === null) return undefined;

      // Direct property match
      if (Object.prototype.hasOwnProperty.call(current, part)) {
        current = current[part];
        continue;
      }

      // Case-insensitive key match
      if (typeof current === 'object') {
        const lowerPart = part.toLowerCase();
        const foundKey = Object.keys(current).find(k => k.toLowerCase() === lowerPart);
        if (foundKey) {
          current = current[foundKey];
          continue;
        }
      }

      return undefined;
    }

    return current;
  }

  /**
   * Evaluates a single condition against an actual value.
   */
  static evaluateSingleCondition(operator, actual, expected) {
    switch (operator) {
      case 'equals': {
        if (actual === undefined || actual === null) return expected === null || expected === undefined;
        if (typeof actual === 'number' || typeof expected === 'number') {
          return Number(actual) === Number(expected);
        }
        return String(actual).toLowerCase().trim() === String(expected).toLowerCase().trim();
      }

      case 'notEquals': {
        return !ConditionEngine.evaluateSingleCondition('equals', actual, expected);
      }

      case 'greaterThan': {
        const numActual = Number(actual);
        const numExpected = Number(expected);
        if (isNaN(numActual) || isNaN(numExpected)) return false;
        return numActual > numExpected;
      }

      case 'greaterThanOrEqual': {
        const numActual = Number(actual);
        const numExpected = Number(expected);
        if (isNaN(numActual) || isNaN(numExpected)) return false;
        return numActual >= numExpected;
      }

      case 'lessThan': {
        const numActual = Number(actual);
        const numExpected = Number(expected);
        if (isNaN(numActual) || isNaN(numExpected)) return false;
        return numActual < numExpected;
      }

      case 'lessThanOrEqual': {
        const numActual = Number(actual);
        const numExpected = Number(expected);
        if (isNaN(numActual) || isNaN(numExpected)) return false;
        return numActual <= numExpected;
      }

      case 'contains': {
        if (actual === undefined || actual === null) return false;
        return String(actual).toLowerCase().includes(String(expected).toLowerCase().trim());
      }

      case 'in': {
        if (!Array.isArray(expected)) {
          expected = String(expected).split(',').map(s => s.trim().toLowerCase());
        } else {
          expected = expected.map(s => String(s).trim().toLowerCase());
        }
        if (actual === undefined || actual === null) return false;
        return expected.includes(String(actual).toLowerCase().trim());
      }

      case 'notIn': {
        return !ConditionEngine.evaluateSingleCondition('in', actual, expected);
      }

      case 'exists': {
        const shouldExist = expected === true || expected === 'true' || expected === 1 || expected === undefined;
        const exists = actual !== undefined && actual !== null && actual !== '';
        return shouldExist ? exists : !exists;
      }

      default:
        return false;
    }
  }

  /**
   * Evaluates an array of conditions against a context object.
   * Supports chaining with logical operators (AND/OR).
   *
   * @param {Array<object>} conditions - Array of condition objects
   * @param {object} context - Entity context data and computed fields
   * @returns {{ matched: boolean, conditionResults: Array<object> }}
   */
  static evaluateConditions(conditions, context) {
    if (!conditions || conditions.length === 0) {
      return { matched: true, conditionResults: [] };
    }

    const conditionResults = [];

    // Group conditions by their logical relations
    // Sequential evaluation: left-to-right with default AND
    let overallMatch = null;

    for (let i = 0; i < conditions.length; i++) {
      const cond = conditions[i];
      const actualValue = ConditionEngine.resolveFieldValue(context, cond.field);
      const passed = ConditionEngine.evaluateSingleCondition(cond.operator, actualValue, cond.value);

      conditionResults.push({
        field: cond.field,
        operator: cond.operator,
        expectedValue: cond.value,
        actualValue: actualValue !== undefined ? actualValue : null,
        passed
      });

      if (i === 0) {
        overallMatch = passed;
      } else {
        const logicalOp = (cond.logicalOperator || 'AND').toUpperCase();
        if (logicalOp === 'OR') {
          overallMatch = overallMatch || passed;
        } else {
          overallMatch = overallMatch && passed;
        }
      }
    }

    return {
      matched: Boolean(overallMatch),
      conditionResults
    };
  }
}

module.exports = ConditionEngine;
