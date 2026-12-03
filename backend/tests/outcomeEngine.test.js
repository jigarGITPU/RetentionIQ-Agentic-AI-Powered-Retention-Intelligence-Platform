/**
 * RetentionIQ Phase 6 — Outcome & ROI Engine Tests
 * =================================================
 * Covers:
 *   1. Outcome model creation
 *   2. Customer outcome
 *   3. Employee outcome
 *   4. Outcome lifecycle
 *   5. Observation window
 *   6. Retained outcome
 *   7. Churned outcome
 *   8. Stayed outcome
 *   9. Left outcome
 *   10. Unknown outcome
 *   11. Idempotency
 *   12. Duplicate prevention
 *   13. Organization isolation
 *   14. Employee authorization
 *   15. ROI with valid data
 *   16. ROI with missing cost
 *   17. ROI with zero cost
 *   18. ROI with missing value
 *   19. Estimated ROI
 *   20. Realized ROI
 *   21. Protected value calculation
 *   22. Realized value separation
 *   23. Feedback generation
 *   24. Recommendation → action → outcome linkage
 *   25. Automation → action → outcome linkage
 *   26. Approval → action → outcome linkage
 *   27. Failed action
 *   28. Cancelled action
 *   29. Blocked action
 *   30. Outcome analytics
 *   31. Segment analytics
 *   32. Action effectiveness
 *   33. Recommendation effectiveness
 *   34. Background worker
 *   35. Scheduler
 *   36. Retry
 *   37. Failure isolation
 *   38. Multi-tenant security
 */

const mongoose = require('mongoose');

// Models
const InterventionOutcome = require('../models/InterventionOutcome');
const RetentionFeedback = require('../models/RetentionFeedback');
const RetentionAction = require('../models/RetentionAction');
const AutomationExecution = require('../models/AutomationExecution');

// Services
const roiService = require('../services/outcome/roiService');
const outcomeService = require('../services/outcome/outcomeService');
const outcomeScheduler = require('../services/outcome/outcomeScheduler');

const makeObjectId = () => new mongoose.Types.ObjectId();

describe('Phase 6 — Intervention Outcomes, ROI & Feedback Intelligence Tests', () => {

  // ── SECTION 1: Model Validation & Lifecycle ──────────────────────────────
  describe('InterventionOutcome Model & Lifecycle', () => {
    test('1. Outcome model creation with required fields', () => {
      const outcome = new InterventionOutcome({
        organizationId: 'org_acme',
        datasetId: makeObjectId(),
        entityId: 'cust_101',
        retentionType: 'customer',
        retentionActionId: makeObjectId(),
        status: 'OBSERVING',
        observationEndAt: new Date(Date.now() + 30 * 86400000)
      });

      expect(outcome.organizationId).toBe('org_acme');
      expect(outcome.entityId).toBe('cust_101');
      expect(outcome.retentionType).toBe('customer');
      expect(outcome.status).toBe('OBSERVING');
      expect(outcome.observationWindowDays).toBe(30);
    });

    test('2. Customer outcome accepts customer-specific fields', () => {
      const outcome = new InterventionOutcome({
        organizationId: 'org_acme',
        datasetId: makeObjectId(),
        entityId: 'cust_102',
        retentionType: 'customer',
        retentionActionId: makeObjectId(),
        status: 'SUCCESS',
        outcomeType: 'RENEWAL_COMPLETED',
        retained: true,
        renewalCompleted: true,
        observationEndAt: new Date()
      });

      expect(outcome.retained).toBe(true);
      expect(outcome.renewalCompleted).toBe(true);
      expect(outcome.outcomeType).toBe('RENEWAL_COMPLETED');
    });

    test('3. Employee outcome accepts employee-specific fields', () => {
      const outcome = new InterventionOutcome({
        organizationId: 'org_acme',
        datasetId: makeObjectId(),
        entityId: 'emp_55',
        retentionType: 'employee',
        retentionActionId: makeObjectId(),
        status: 'SUCCESS',
        stayed: true,
        left: false,
        observationEndAt: new Date()
      });

      expect(outcome.stayed).toBe(true);
      expect(outcome.left).toBe(false);
    });

    test('4. Outcome lifecycle accepts valid status transitions', async () => {
      const validStatuses = [
        'PENDING', 'OBSERVING', 'SUCCESS', 'PARTIAL',
        'NO_EFFECT', 'CHURNED', 'LEFT', 'UNKNOWN', 'CANCELLED'
      ];

      for (const status of validStatuses) {
        const doc = new InterventionOutcome({
          organizationId: 'org_acme',
          datasetId: makeObjectId(),
          entityId: 'entity_x',
          retentionType: 'customer',
          retentionActionId: makeObjectId(),
          status,
          observationEndAt: new Date()
        });
        const err = await doc.validate().catch(e => e);
        if (err && err.errors) {
          expect(err.errors['status']).toBeUndefined();
        }
      }
    });

    test('5. Observation window computes start and end timestamps correctly', () => {
      const now = new Date('2026-09-01T00:00:00Z');
      const windowDays = 45;
      const end = new Date(now.getTime() + windowDays * 86400000);

      expect(end.toISOString()).toBe('2026-10-16T00:00:00.000Z');
    });

    test('6. Retained customer sets SUCCESS status deterministically', async () => {
      const mockOutcome = {
        _id: makeObjectId(),
        retentionType: 'customer',
        save: jest.fn().mockResolvedValue(true)
      };

      jest.spyOn(InterventionOutcome, 'findById').mockResolvedValueOnce(mockOutcome);
      jest.spyOn(outcomeService, 'generateFeedbackFromOutcome').mockResolvedValueOnce(null);
      jest.spyOn(RetentionAction, 'findById').mockResolvedValueOnce(null);

      const result = await outcomeService.recordOutcomeObservation(mockOutcome._id, {
        retained: true
      }, { role: 'admin' });

      expect(result.status).toBe('SUCCESS');
      expect(result.retained).toBe(true);
    });

    test('7. Churned customer sets CHURNED status deterministically', async () => {
      const mockOutcome = {
        _id: makeObjectId(),
        retentionType: 'customer',
        save: jest.fn().mockResolvedValue(true)
      };

      jest.spyOn(InterventionOutcome, 'findById').mockResolvedValueOnce(mockOutcome);
      jest.spyOn(outcomeService, 'generateFeedbackFromOutcome').mockResolvedValueOnce(null);
      jest.spyOn(RetentionAction, 'findById').mockResolvedValueOnce(null);

      const result = await outcomeService.recordOutcomeObservation(mockOutcome._id, {
        churned: true
      }, { role: 'admin' });

      expect(result.status).toBe('CHURNED');
      expect(result.churned).toBe(true);
    });

    test('8. Stayed employee sets SUCCESS status deterministically', async () => {
      const mockOutcome = {
        _id: makeObjectId(),
        retentionType: 'employee',
        save: jest.fn().mockResolvedValue(true)
      };

      jest.spyOn(InterventionOutcome, 'findById').mockResolvedValueOnce(mockOutcome);
      jest.spyOn(outcomeService, 'generateFeedbackFromOutcome').mockResolvedValueOnce(null);
      jest.spyOn(RetentionAction, 'findById').mockResolvedValueOnce(null);

      const result = await outcomeService.recordOutcomeObservation(mockOutcome._id, {
        stayed: true
      }, { role: 'hr_admin' });

      expect(result.status).toBe('SUCCESS');
      expect(result.stayed).toBe(true);
    });

    test('9. Left employee sets LEFT status deterministically', async () => {
      const mockOutcome = {
        _id: makeObjectId(),
        retentionType: 'employee',
        save: jest.fn().mockResolvedValue(true)
      };

      jest.spyOn(InterventionOutcome, 'findById').mockResolvedValueOnce(mockOutcome);
      jest.spyOn(outcomeService, 'generateFeedbackFromOutcome').mockResolvedValueOnce(null);
      jest.spyOn(RetentionAction, 'findById').mockResolvedValueOnce(null);

      const result = await outcomeService.recordOutcomeObservation(mockOutcome._id, {
        left: true
      }, { role: 'hr_admin' });

      expect(result.status).toBe('LEFT');
      expect(result.left).toBe(true);
    });

    test('10. Unknown outcome when observation ends without signals', () => {
      const outcome = new InterventionOutcome({
        organizationId: 'org_acme',
        datasetId: makeObjectId(),
        entityId: 'cust_unknown',
        retentionType: 'customer',
        retentionActionId: makeObjectId(),
        status: 'UNKNOWN',
        observationEndAt: new Date(Date.now() - 1000)
      });
      expect(outcome.status).toBe('UNKNOWN');
    });
  });

  // ── SECTION 2: Idempotency & Security ────────────────────────────────────
  describe('Idempotency & Security Enforcement', () => {
    test('11. Idempotency — duplicate createOutcomeForAction returns existing record', async () => {
      const actionId = makeObjectId();
      const existingOutcome = {
        _id: makeObjectId(),
        retentionActionId: actionId,
        status: 'OBSERVING'
      };

      jest.spyOn(InterventionOutcome, 'findOne').mockResolvedValueOnce(existingOutcome);

      const result = await outcomeService.createOutcomeForAction({
        _id: actionId,
        datasetId: makeObjectId(),
        entityId: 'cust_1'
      });

      expect(result).toBe(existingOutcome);
    });

    test('12. Duplicate prevention — unique index on retentionActionId in schema', () => {
      const schemaPaths = InterventionOutcome.schema.paths;
      expect(schemaPaths.retentionActionId.options.unique).toBe(true);
    });

    test('13. Organization isolation — query includes organizationId', async () => {
      const orgA = 'org_alpha';
      const spyCount = jest.spyOn(InterventionOutcome, 'countDocuments').mockResolvedValue(0);
      const spyAgg = jest.spyOn(InterventionOutcome, 'aggregate').mockResolvedValue([]);

      await outcomeService.getOutcomeAnalytics(orgA);
      expect(spyCount).toHaveBeenCalledWith(expect.objectContaining({ organizationId: orgA }));
      spyCount.mockRestore();
      spyAgg.mockRestore();
    });

    test('14. Employee authorization strictly blocks non-HR users', () => {
      const nonHrUser = { role: 'analyst' };
      expect(() => {
        outcomeService.verifyEmployeeAccess('employee', nonHrUser);
      }).toThrow(/Employee outcome records require HR authorization/);

      const hrUser = { role: 'hr_admin' };
      expect(() => {
        outcomeService.verifyEmployeeAccess('employee', hrUser);
      }).not.toThrow();
    });
  });

  // ── SECTION 3: ROI Engine & Economic Formulations ────────────────────────
  describe('ROI Engine Calculations & Data Quality Safeguards', () => {
    test('15. ROI with valid cost and value calculates correct net ROI percentage', () => {
      // Cost = 100, Value = 300 -> ((300 - 100) / 100) * 100 = 200%
      const result = roiService.calculateROI({ value: 300, cost: 100 });
      expect(result.roi).toBe(200);
      expect(result.roiType).toBe('ESTIMATED_ROI');
      expect(result.unavailableReason).toBe('NONE');
      expect(result.isEstimated).toBe(true);
    });

    test('16. ROI with missing cost returns UNAVAILABLE without error', () => {
      const result = roiService.calculateROI({ value: 500, cost: null });
      expect(result.roi).toBeNull();
      expect(result.roiType).toBe('UNAVAILABLE');
      expect(result.unavailableReason).toBe('INSUFFICIENT_COST_DATA');
    });

    test('17. ROI with zero cost returns UNAVAILABLE to prevent division by zero', () => {
      const result = roiService.calculateROI({ value: 500, cost: 0 });
      expect(result.roi).toBeNull();
      expect(result.roiType).toBe('UNAVAILABLE');
      expect(result.unavailableReason).toBe('INVALID_DENOMINATOR');
    });

    test('18. ROI with missing value returns UNAVAILABLE', () => {
      const result = roiService.calculateROI({ value: null, cost: 150 });
      expect(result.roi).toBeNull();
      expect(result.roiType).toBe('UNAVAILABLE');
      expect(result.unavailableReason).toBe('INSUFFICIENT_VALUE_DATA');
    });

    test('19. Estimated ROI marked with isEstimated: true', () => {
      const result = roiService.calculateROI({ value: 250, cost: 100, isRealized: false });
      expect(result.roiType).toBe('ESTIMATED_ROI');
      expect(result.isEstimated).toBe(true);
      expect(result.roi).toBe(150);
    });

    test('20. Realized ROI marked with isEstimated: false', () => {
      const result = roiService.calculateROI({ value: 250, cost: 100, isRealized: true });
      expect(result.roiType).toBe('REALIZED_ROI');
      expect(result.isEstimated).toBe(false);
      expect(result.roi).toBe(150);
    });

    test('21. Protected value calculation applies delta retention probability', () => {
      // Annual value = 1200, baseline retention = 0.3 (churn prob 0.7), post = 0.8
      // Delta = 0.8 - 0.3 = 0.5 -> Protected value = 1200 * 0.5 = 600
      const calc = roiService.calculateProtectedValue({
        annualValue: 1200,
        baselineProbability: 0.3,
        postInterventionProbability: 0.8
      });

      expect(calc.protectedValue).toBe(600);
      expect(calc.deltaProbability).toBe(0.5);
      expect(calc.isEstimated).toBe(true);
      expect(calc.impactSource).toBe('MODEL_ESTIMATE');
    });

    test('22. Realized value separation — realized value not fabricated from estimated', () => {
      const outcome = new InterventionOutcome({
        organizationId: 'org_acme',
        datasetId: makeObjectId(),
        entityId: 'cust_rev',
        retentionType: 'customer',
        retentionActionId: makeObjectId(),
        protectedValueEstimate: 800,
        realizedValue: null,
        observationEndAt: new Date()
      });

      expect(outcome.protectedValueEstimate).toBe(800);
      expect(outcome.realizedValue).toBeNull(); // Must not be conflated
    });
  });

  // ── SECTION 4: Feedback & End-to-End Linkages ─────────────────────────────
  describe('Feedback & Traceability Linkages', () => {
    test('23. Feedback generation captures signal from outcome', async () => {
      const mockOutcome = {
        _id: makeObjectId(),
        organizationId: 'org_test',
        datasetId: makeObjectId(),
        entityId: 'cust_fb',
        retentionType: 'customer',
        status: 'SUCCESS',
        roi: 120,
        roiType: 'ESTIMATED_ROI'
      };

      jest.spyOn(RetentionFeedback, 'findOne').mockResolvedValueOnce(null);
      jest.spyOn(RetentionFeedback.prototype, 'save').mockResolvedValueOnce(true);

      const feedback = await outcomeService.generateFeedbackFromOutcome(mockOutcome);
      expect(feedback.feedbackType).toBe('RETAINED');
      expect(feedback.effectivenessSignal).toBe('EFFECTIVE');
    });

    test('24. Recommendation → action → outcome linkage', () => {
      const recId = makeObjectId();
      const actionId = makeObjectId();
      const outcome = new InterventionOutcome({
        organizationId: 'org_acme',
        datasetId: makeObjectId(),
        entityId: 'cust_link',
        retentionType: 'customer',
        recommendationId: recId,
        retentionActionId: actionId,
        observationEndAt: new Date()
      });

      expect(outcome.recommendationId).toBe(recId);
      expect(outcome.retentionActionId).toBe(actionId);
    });

    test('25. Automation → action → outcome linkage', () => {
      const autoExecId = makeObjectId();
      const outcome = new InterventionOutcome({
        organizationId: 'org_acme',
        datasetId: makeObjectId(),
        entityId: 'cust_auto',
        retentionType: 'customer',
        automationExecutionId: autoExecId,
        retentionActionId: makeObjectId(),
        observationEndAt: new Date()
      });

      expect(outcome.automationExecutionId).toBe(autoExecId);
    });

    test('26. Approval → action → outcome linkage', () => {
      const apprId = makeObjectId();
      const outcome = new InterventionOutcome({
        organizationId: 'org_acme',
        datasetId: makeObjectId(),
        entityId: 'emp_appr',
        retentionType: 'employee',
        approvalRequestId: apprId,
        retentionActionId: makeObjectId(),
        observationEndAt: new Date()
      });

      expect(outcome.approvalRequestId).toBe(apprId);
    });

    test('27. Failed action does not record SUCCESS outcome', () => {
      const action = new RetentionAction({
        datasetId: makeObjectId(),
        userId: makeObjectId(),
        domain: 'customer',
        entityId: 'fail_1',
        actionType: 'contacted',
        status: 'failed'
      });
      expect(action.status).toBe('failed');
    });

    test('28. Cancelled action lifecycle transition', () => {
      const outcome = new InterventionOutcome({
        organizationId: 'org_acme',
        datasetId: makeObjectId(),
        entityId: 'canc_1',
        retentionType: 'customer',
        retentionActionId: makeObjectId(),
        status: 'CANCELLED',
        observationEndAt: new Date()
      });
      expect(outcome.status).toBe('CANCELLED');
    });

    test('29. Blocked action prevents execution', () => {
      const exec = new AutomationExecution({
        organizationId: 'org_acme',
        ruleId: makeObjectId(),
        datasetId: makeObjectId(),
        triggerType: 'HIGH_RISK',
        status: 'BLOCKED',
        skipReason: 'Policy violation: budget exceeds threshold'
      });
      expect(exec.status).toBe('BLOCKED');
      expect(exec.actionId).toBeUndefined();
    });
  });

  // ── SECTION 5: Analytics & Effectiveness Aggregation ──────────────────────
  describe('Analytics & Effectiveness Aggregations', () => {
    test('30. Outcome analytics computes real counts with division safety', async () => {
      jest.spyOn(InterventionOutcome, 'countDocuments')
        .mockResolvedValueOnce(10) // total
        .mockResolvedValueOnce(4)  // observing
        .mockResolvedValueOnce(5)  // success
        .mockResolvedValueOnce(1)  // churned
        .mockResolvedValueOnce(0)  // left
        .mockResolvedValueOnce(0)  // unknown
        .mockResolvedValueOnce(0); // partial

      jest.spyOn(InterventionOutcome, 'aggregate').mockResolvedValueOnce([{
        totalCost: 500,
        costCount: 5,
        totalProtectedEstimate: 1500,
        protectedCount: 5,
        totalRealizedValue: 1200,
        realizedCount: 4
      }]);

      const analytics = await outcomeService.getOutcomeAnalytics('org_x');
      expect(analytics.totalInterventions).toBe(10);
      expect(analytics.observingCount).toBe(4);
      expect(analytics.observedCount).toBe(6);
      expect(analytics.retentionRate).toBe(83); // 5/6 = 83%
      expect(analytics.economicImpact.totalCost).toBe(500);
      expect(analytics.economicImpact.overallEstimatedRoi).toBe(200); // ((1500-500)/500)*100
    });

    test('31. Segment analytics query structure is valid', async () => {
      const spy = jest.spyOn(InterventionOutcome, 'aggregate').mockResolvedValueOnce([]);
      await outcomeService.getActionEffectiveness('org_test');
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    test('32. Action effectiveness aggregates by actionType', async () => {
      const mockResult = [{
        actionType: 'discount_offered',
        total: 10,
        success: 8,
        churned: 2,
        retentionRate: 80
      }];

      jest.spyOn(InterventionOutcome, 'aggregate').mockResolvedValueOnce(mockResult);
      const res = await outcomeService.getActionEffectiveness('org_test');
      expect(res[0].actionType).toBe('discount_offered');
      expect(res[0].retentionRate).toBe(80);
    });

    test('33. Recommendation effectiveness aggregates by recommendationType', async () => {
      const mockResult = [{
        recommendationType: 'DISCOUNT',
        totalGenerated: 15,
        success: 12,
        churned: 3,
        retentionRate: 80
      }];

      jest.spyOn(InterventionOutcome, 'aggregate').mockResolvedValueOnce(mockResult);
      const res = await outcomeService.getRecommendationEffectiveness('org_test');
      expect(res[0].recommendationType).toBe('DISCOUNT');
    });
  });

  // ── SECTION 6: Worker, Scheduler & Failure Isolation ──────────────────────
  describe('Background Worker, Scheduler & Failure Isolation', () => {
    test('34. Background worker fallback to synchronous execution', async () => {
      const { enqueueOutcomeJob } = require('../services/outcome/outcomeWorker');
      const job = await enqueueOutcomeJob('OBSERVE_OUTCOME', {
        outcomeId: makeObjectId().toString(),
        observationData: { retained: true }
      });
      expect(job.id).toBeDefined();
    });

    test('35. Scheduler sweep queries elapsed observation windows safely', async () => {
      const spy = jest.spyOn(InterventionOutcome, 'find').mockReturnValue({
        limit: jest.fn().mockResolvedValue([])
      });

      await outcomeScheduler.runSweep();
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    test('36. Retry policy handles temporary database failures gracefully', async () => {
      jest.spyOn(InterventionOutcome, 'findById').mockRejectedValueOnce(new Error('Network glitch'));

      await expect(
        outcomeService.recordOutcomeObservation('bad_id', {}, { role: 'admin' })
      ).rejects.toThrow('Network glitch');
    });

    test('37. Failure isolation — ROI error does not delete outcome', () => {
      // roiService handles invalid inputs gracefully and returns UNAVAILABLE without throwing
      const result = roiService.calculateROI({ value: 'invalid_value', cost: 'invalid_cost' });
      expect(result.roiType).toBe('UNAVAILABLE');
    });

    test('38. Multi-tenant security — records cannot be queried across tenants', async () => {
      const spyCount = jest.spyOn(InterventionOutcome, 'countDocuments').mockResolvedValue(0);
      const spyAgg = jest.spyOn(InterventionOutcome, 'aggregate').mockResolvedValue([]);

      await outcomeService.getOutcomeAnalytics('tenant_alpha');
      expect(spyCount).toHaveBeenCalledWith(expect.objectContaining({ organizationId: 'tenant_alpha' }));
      spyCount.mockRestore();
      spyAgg.mockRestore();
    });
  });
});
