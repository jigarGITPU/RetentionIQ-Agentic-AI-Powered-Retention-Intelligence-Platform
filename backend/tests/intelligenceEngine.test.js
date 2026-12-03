/**
 * RetentionIQ Phase 7 — Advanced Intelligence & Controlled Optimization Tests
 * =============================================================================
 * Comprehensive verification of:
 *   - Factual Effectiveness & Strategy Analytics (sample size safety, zero causal claims)
 *   - Retention Experiments (deterministic SHA-256 assignment, lifecycle state machine, HR governance)
 *   - Model Monitoring & Champion vs Candidate Evaluation (offline comparison, rollback checkpoints)
 *   - Drift Monitoring (severity breakdown, advisory alerts, prohibition of autonomous retraining)
 *   - Human Review Center & Optimization Suggestions (traceability, review workflows, safety)
 */

const mongoose = require('mongoose');
const RetentionExperiment = require('../models/RetentionExperiment');
const OptimizationSuggestion = require('../models/OptimizationSuggestion');
const InterventionOutcome = require('../models/InterventionOutcome');
const RetentionAction = require('../models/RetentionAction');
const EvaluationReport = require('../models/EvaluationReport');
const DriftReport = require('../models/DriftReport');
const Dataset = require('../models/Dataset');
const ActivityLog = require('../models/ActivityLog');

const effectivenessService = require('../services/intelligence/effectivenessService');
const strategyAnalysisService = require('../services/intelligence/strategyAnalysisService');
const experimentService = require('../services/intelligence/experimentService');
const modelMonitoringService = require('../services/intelligence/modelMonitoringService');
const driftMonitoringService = require('../services/intelligence/driftMonitoringService');
const optimizationService = require('../services/intelligence/optimizationService');

describe('Phase 7 — Advanced Retention Intelligence & Controlled Optimization Tests', () => {
  const mockOrgId = 'org_test_phase7';
  const mockUserId = new mongoose.Types.ObjectId();
  const mockDatasetId = new mongoose.Types.ObjectId();

  const mockAdminUser = {
    _id: mockUserId,
    fullName: 'Test Admin',
    role: 'admin',
    organizationId: mockOrgId
  };

  const mockStandardUser = {
    _id: new mongoose.Types.ObjectId(),
    fullName: 'Standard User',
    role: 'user',
    organizationId: mockOrgId
  };

  const mockHrUser = {
    _id: new mongoose.Types.ObjectId(),
    fullName: 'HR Specialist',
    role: 'hr_specialist',
    organizationId: mockOrgId
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // =========================================================================
  // 1. Effectiveness Service & Sample Size Safety
  // =========================================================================
  describe('Effectiveness Service & Sample Size Safety', () => {
    it('1. Computes action effectiveness with sample size >= 30 as sufficient', async () => {
      jest.spyOn(InterventionOutcome, 'aggregate').mockResolvedValueOnce([
        {
          _id: 'discount_offer',
          totalInterventions: 50,
          outcomesObserved: 40,
          retainedCount: 32,
          lostCount: 8,
          unknownCount: 0,
          observingCount: 10,
          totalCost: 1000,
          costRecordedCount: 40,
          totalProtected: 16000,
          totalRealized: 15000
        }
      ]);

      const res = await effectivenessService.getEffectivenessByAction(mockOrgId);
      expect(res).toHaveLength(1);
      const row = res[0];
      expect(row.actionType).toBe('discount_offer');
      expect(row.isLimitedSample).toBe(false);
      expect(row.sampleWarning).toBeNull();
      expect(row.observedRetentionRate).toBe(80); // 32 / (32 + 8) * 100
      expect(row.avgCost).toBe(25); // 1000 / 40
      expect(row.attributionNote).toMatch(/Observed retention rate/i);
    });

    it('2. Flags sample size < 30 as LIMITED_SAMPLE with cautionary warning', async () => {
      jest.spyOn(InterventionOutcome, 'aggregate').mockResolvedValueOnce([
        {
          _id: 'vip_call',
          totalInterventions: 15,
          outcomesObserved: 12,
          retainedCount: 10,
          lostCount: 2,
          unknownCount: 0,
          observingCount: 3,
          totalCost: 300,
          costRecordedCount: 12,
          totalProtected: 5000,
          totalRealized: 4500
        }
      ]);

      const res = await effectivenessService.getEffectivenessByAction(mockOrgId);
      expect(res[0].isLimitedSample).toBe(true);
      expect(res[0].sampleWarning).toMatch(/Limited observations — interpret with caution/i);
      expect(res[0].observedRetentionRate).toBe(83.3);
    });

    it('3. Computes effectiveness by risk band safely', async () => {
      jest.spyOn(InterventionOutcome, 'aggregate').mockResolvedValueOnce([
        {
          _id: 'critical',
          totalInterventions: 60,
          outcomesObserved: 45,
          retainedCount: 27,
          lostCount: 18,
          unknownCount: 0,
          observingCount: 15,
          totalCost: 2000,
          costRecordedCount: 45,
          totalProtected: 25000,
          totalRealized: 22000
        }
      ]);

      const res = await effectivenessService.getEffectivenessByRiskBand(mockOrgId);
      expect(res[0].riskBand).toBe('critical');
      expect(res[0].observedRetentionRate).toBe(60);
      expect(res[0].isLimitedSample).toBe(false);
    });

    it('4. Handles empty observed outcomes gracefully without division by zero', async () => {
      jest.spyOn(InterventionOutcome, 'aggregate').mockResolvedValueOnce([
        {
          _id: 'new_experiment',
          totalInterventions: 5,
          outcomesObserved: 0,
          retainedCount: 0,
          lostCount: 0,
          unknownCount: 0,
          observingCount: 5,
          totalCost: 0,
          costRecordedCount: 0,
          totalProtected: 0,
          totalRealized: 0
        }
      ]);

      const res = await effectivenessService.getEffectivenessByAction(mockOrgId);
      expect(res[0].observedRetentionRate).toBeNull();
      expect(res[0].avgCost).toBeNull();
      expect(res[0].isLimitedSample).toBe(true);
    });
  });

  // =========================================================================
  // 2. Strategy Analysis Service
  // =========================================================================
  describe('Strategy Analysis Service', () => {
    it('5. Computes comparative strategy metrics including cost per retained entity', async () => {
      jest.spyOn(InterventionOutcome, 'aggregate').mockResolvedValueOnce([
        {
          _id: 'loyalty_perk',
          totalInterventions: 100,
          outcomesObserved: 80,
          retainedCount: 60,
          lostCount: 20,
          unknownCount: 0,
          observingCount: 20,
          totalCost: 3000,
          costRecordedCount: 80,
          totalProtected: 40000,
          totalRealized: 36000
        }
      ]);

      const res = await strategyAnalysisService.getStrategyComparison(mockOrgId);
      expect(res[0].strategy).toBe('loyalty_perk');
      expect(res[0].costPerRetainedEntity).toBe(50); // 3000 / 60
      expect(res[0].realizedPerCostRatio).toBe(12); // 36000 / 3000
      expect(res[0].attributionNote).toMatch(/Observed retention rate following historical intervention/i);
    });

    it('6. Computes strategy by risk matrix breakdown', async () => {
      jest.spyOn(InterventionOutcome, 'aggregate').mockResolvedValueOnce([
        {
          _id: { strategy: 'discount_15', riskTier: 'high' },
          totalInterventions: 40,
          outcomesObserved: 35,
          retainedCount: 28,
          lostCount: 7
        }
      ]);

      const res = await strategyAnalysisService.getStrategyByRiskMatrix(mockOrgId);
      expect(res[0].strategy).toBe('discount_15');
      expect(res[0].riskTier).toBe('high');
      expect(res[0].observedRetentionRate).toBe(80);
      expect(res[0].isLimitedSample).toBe(false);
    });
  });

  // =========================================================================
  // 3. Retention Experimentation Framework
  // =========================================================================
  describe('Retention Experimentation Framework', () => {
    it('7. Deterministic hashing yields consistent variant assignment for identical inputs', () => {
      const v1 = experimentService.getDeterministicAssignment('org1', 'exp1', 'cust_101', 50);
      const v2 = experimentService.getDeterministicAssignment('org1', 'exp1', 'cust_101', 50);
      const v3 = experimentService.getDeterministicAssignment('org1', 'exp1', 'cust_101', 50);

      expect(v1).toBe(v2);
      expect(v2).toBe(v3);
      expect(['CONTROL', 'TREATMENT']).toContain(v1);
    });

    it('8. Allocation percentage boundary conditions function accurately', () => {
      // 0% candidate allocation should always yield CONTROL
      const controlOnly = experimentService.getDeterministicAssignment('org1', 'exp1', 'cust_101', 0);
      expect(controlOnly).toBe('CONTROL');

      // 100% candidate allocation should always yield TREATMENT
      const treatOnly = experimentService.getDeterministicAssignment('org1', 'exp1', 'cust_101', 100);
      expect(treatOnly).toBe('TREATMENT');
    });

    it('9. Creates experiment in DRAFT status with audit log', async () => {
      jest.spyOn(RetentionExperiment, 'create').mockImplementationOnce(data => Promise.resolve({
        _id: new mongoose.Types.ObjectId(),
        ...data,
        status: 'DRAFT'
      }));
      jest.spyOn(ActivityLog, 'create').mockResolvedValueOnce({});

      const exp = await experimentService.createExperiment({
        name: 'Discount vs Concierge Call',
        retentionType: 'customer',
        objective: 'Evaluate retention uplift of concierge outreach',
        controlStrategy: { type: 'standard_email', title: '10% Discount Email' },
        candidateStrategy: { type: 'phone_call', title: 'Executive Concierge Call' },
        allocationPercentage: 50
      }, mockAdminUser);

      expect(exp.status).toBe('DRAFT');
      expect(exp.name).toBe('Discount vs Concierge Call');
    });

    it('10. Governed Lifecycle: DRAFT -> PENDING_APPROVAL -> APPROVED -> RUNNING -> COMPLETED', async () => {
      const mockExp = {
        _id: new mongoose.Types.ObjectId(),
        name: 'Q3 Winback',
        retentionType: 'customer',
        status: 'DRAFT',
        save: jest.fn().mockResolvedValue(true)
      };

      jest.spyOn(RetentionExperiment, 'findById').mockResolvedValue(mockExp);
      jest.spyOn(ActivityLog, 'create').mockResolvedValue({});

      // 1. Submit for approval
      const submitted = await experimentService.submitForApproval(mockExp._id, mockAdminUser);
      expect(submitted.status).toBe('PENDING_APPROVAL');

      // 2. Approve
      const approved = await experimentService.approveExperiment(mockExp._id, mockAdminUser);
      expect(approved.status).toBe('APPROVED');

      // 3. Start
      const running = await experimentService.startExperiment(mockExp._id, mockAdminUser);
      expect(running.status).toBe('RUNNING');
      expect(running.startDate).toBeDefined();

      // 4. Complete
      mockExp.metrics = { controlOutcomesObserved: 35, treatmentOutcomesObserved: 35 };
      mockExp.minimumSampleSize = 30;
      const completed = await experimentService.completeExperiment(mockExp._id, mockAdminUser);
      expect(completed.status).toBe('COMPLETED');
      expect(completed.endDate).toBeDefined();
    });

    it('11. Employee retention experiment strictly requires HR role for approval', async () => {
      const mockEmpExp = {
        _id: new mongoose.Types.ObjectId(),
        name: 'Manager Check-in Experiment',
        retentionType: 'employee',
        status: 'PENDING_APPROVAL',
        save: jest.fn().mockResolvedValue(true)
      };

      jest.spyOn(RetentionExperiment, 'findById').mockResolvedValue(mockEmpExp);

      // Standard user should fail approval
      await expect(
        experimentService.approveExperiment(mockEmpExp._id, mockStandardUser)
      ).rejects.toThrow(/Employee experiments require HR administrator approval/i);

      // HR Specialist should succeed
      jest.spyOn(ActivityLog, 'create').mockResolvedValue({});
      const approved = await experimentService.approveExperiment(mockEmpExp._id, mockHrUser);
      expect(approved.status).toBe('APPROVED');
    });

    it('12. Computes experiment factual metrics and two-proportion z-test significance', async () => {
      const mockExp = {
        _id: new mongoose.Types.ObjectId(),
        minimumSampleSize: 30,
        metrics: {
          controlOutcomesObserved: 50,
          treatmentOutcomesObserved: 50,
          controlRetained: 30, // 60%
          treatmentRetained: 45 // 90%
        },
        save: jest.fn().mockResolvedValue(true)
      };

      const updated = await experimentService.refreshExperimentMetrics(mockExp);
      expect(updated.metrics.sampleSizeMet).toBe(true);
      expect(updated.metrics.observedDifference).toBe(30); // 90% - 60%
      expect(updated.metrics.isStatisticallySignificant).toBe(true);
    });

    it('13. Marks significance as false when sample size is below threshold', async () => {
      const mockExp = {
        _id: new mongoose.Types.ObjectId(),
        minimumSampleSize: 30,
        metrics: {
          controlOutcomesObserved: 10,
          treatmentOutcomesObserved: 10,
          controlRetained: 6,
          treatmentRetained: 9
        },
        save: jest.fn().mockResolvedValue(true)
      };

      const updated = await experimentService.refreshExperimentMetrics(mockExp);
      expect(updated.metrics.sampleSizeMet).toBe(false);
      expect(updated.metrics.isStatisticallySignificant).toBe(false);
    });

    it('14. Resolves assigned entity strategy only when experiment is RUNNING', async () => {
      const mockExpRunning = {
        _id: new mongoose.Types.ObjectId(),
        name: 'Running Experiment',
        status: 'RUNNING',
        allocationPercentage: 50,
        controlStrategy: { type: 'email', title: 'Email Offer' },
        candidateStrategy: { type: 'phone', title: 'Phone Call' }
      };

      jest.spyOn(RetentionExperiment, 'findById').mockResolvedValueOnce(mockExpRunning);
      const res = await experimentService.assignEntity(mockExpRunning._id, 'entity_123');
      expect(res.isEligible).toBe(true);
      expect(['CONTROL', 'TREATMENT']).toContain(res.variant);
      expect(res.assignedStrategy).toBeDefined();

      // When experiment is DRAFT, should return not eligible
      const mockExpDraft = { ...mockExpRunning, status: 'DRAFT' };
      jest.spyOn(RetentionExperiment, 'findById').mockResolvedValueOnce(mockExpDraft);
      const resDraft = await experimentService.assignEntity(mockExpDraft._id, 'entity_123');
      expect(resDraft.isEligible).toBe(false);
      expect(resDraft.reason).toMatch(/Experiment is not running/i);
    });
  });

  // =========================================================================
  // 4. Model Monitoring & Champion vs Candidate Evaluation
  // =========================================================================
  describe('Model Monitoring & Offline Comparison', () => {
    it('15. Extracts model lineage from historical evaluation reports', async () => {
      jest.spyOn(Dataset, 'find').mockReturnValueOnce({
        select: jest.fn().mockResolvedValue([{ _id: mockDatasetId, name: 'Dataset1', retentionType: 'customer' }])
      });

      jest.spyOn(EvaluationReport, 'find').mockReturnValueOnce({
        sort: jest.fn().mockReturnThis(),
        populate: jest.fn().mockReturnThis(),
        then: jest.fn().mockImplementation(cb => cb([
          {
            _id: new mongoose.Types.ObjectId(),
            datasetId: { _id: mockDatasetId, name: 'Dataset1', retentionType: 'customer' },
            bestModel: { name: 'RandomForest', reason: 'Highest F1' },
            createdAt: new Date(),
            userId: { fullName: 'Lead Data Scientist' },
            models: [
              { name: 'RandomForest', accuracy: 0.88, f1Score: 0.86, recall: 0.84 },
              { name: 'GradientBoosting', accuracy: 0.85, f1Score: 0.83, recall: 0.80 }
            ]
          }
        ]))
      });

      const lineage = await modelMonitoringService.getModelLineage(mockOrgId);
      expect(lineage).toHaveLength(1);
      expect(lineage[0].bestModelName).toBe('RandomForest');
      expect(lineage[0].modelsEvaluated).toHaveLength(2);
    });

    it('16. Computes offline champion vs candidate deltas and prohibits autonomous deployment', async () => {
      jest.spyOn(EvaluationReport, 'findOne').mockReturnValueOnce({
        sort: jest.fn().mockResolvedValueOnce({
          _id: new mongoose.Types.ObjectId(),
          bestModel: { name: 'RandomForest' },
          models: [
            { name: 'RandomForest', accuracy: 0.84, precision: 0.82, recall: 0.80, f1Score: 0.81, rocAuc: 0.88 },
            { name: 'GradientBoosting', accuracy: 0.89, precision: 0.87, recall: 0.86, f1Score: 0.865, rocAuc: 0.92 }
          ]
        })
      });

      const comparison = await modelMonitoringService.compareChampionVsCandidate(mockDatasetId, 'GradientBoosting');
      expect(comparison.champion.name).toBe('RandomForest');
      expect(comparison.candidate.name).toBe('GradientBoosting');
      expect(comparison.delta.f1Score).toBe(0.055);
      expect(comparison.delta.recall).toBe(0.06);
      expect(comparison.verdict).toBe('CANDIDATE_BETTER');
      expect(comparison.autonomousDeploymentAllowed).toBe(false);
      expect(comparison.governanceNotice).toMatch(/Autonomous model deployment is strictly prohibited/i);
    });

    it('17. Retrieves historical rollback targets in safe order', async () => {
      jest.spyOn(EvaluationReport, 'find').mockReturnValueOnce({
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        populate: jest.fn().mockResolvedValue([
          { _id: new mongoose.Types.ObjectId(), createdAt: new Date(), bestModel: { name: 'Model_v2' }, summary: { bestF1Score: 0.88 }, models: [{}, {}] },
          { _id: new mongoose.Types.ObjectId(), createdAt: new Date(Date.now() - 86400000), bestModel: { name: 'Model_v1' }, summary: { bestF1Score: 0.85 }, models: [{}] }
        ])
      });

      const targets = await modelMonitoringService.getRollbackTargets(mockDatasetId);
      expect(targets).toHaveLength(2);
      expect(targets[0].isCurrentChampion).toBe(true);
      expect(targets[1].isCurrentChampion).toBe(false);
      expect(targets[1].rollbackSafe).toBe(true);
    });
  });

  // =========================================================================
  // 5. Drift Monitoring & Alerts
  // =========================================================================
  describe('Drift Monitoring & Alerts', () => {
    it('18. Summarizes dataset drift overview with severity counts', async () => {
      jest.spyOn(Dataset, 'find').mockReturnValueOnce({
        select: jest.fn().mockResolvedValue([{ _id: mockDatasetId, name: 'Dataset1', retentionType: 'customer' }])
      });

      jest.spyOn(DriftReport, 'find').mockReturnValueOnce({
        sort: jest.fn().mockReturnThis(),
        populate: jest.fn().mockResolvedValue([
          {
            _id: new mongoose.Types.ObjectId(),
            datasetId: { _id: mockDatasetId, name: 'Dataset1', retentionType: 'customer' },
            summary: { totalFeatures: 10, driftedFeatures: 2, overallSeverity: 'high' },
            featureDrift: [
              { feature: 'monthly_spend', driftSeverity: 'high', driftDetected: true },
              { feature: 'login_frequency', driftSeverity: 'medium', driftDetected: true },
              { feature: 'support_tickets', driftSeverity: 'none', driftDetected: false }
            ],
            targetDrift: { driftDetected: false },
            createdAt: new Date()
          }
        ])
      });

      const overview = await driftMonitoringService.getDriftOverview(mockOrgId);
      expect(overview).toHaveLength(1);
      expect(overview[0].highDriftCount).toBe(1);
      expect(overview[0].mediumDriftCount).toBe(1);
      expect(overview[0].requiresHumanReview).toBe(true);
    });

    it('19. Generates DRIFT_INVESTIGATION suggestion for high drift without autonomous retraining', async () => {
      jest.spyOn(DriftReport, 'findOne').mockReturnValueOnce({
        sort: jest.fn().mockReturnThis(),
        populate: jest.fn().mockResolvedValue({
          _id: new mongoose.Types.ObjectId(),
          datasetId: { _id: mockDatasetId, name: 'Dataset1', retentionType: 'customer' },
          featureDrift: [{ feature: 'tenure_months', driftSeverity: 'high', driftDetected: true }],
          targetDrift: { driftDetected: false },
          summary: { totalFeatures: 12 }
        })
      });

      // No existing suggestion
      jest.spyOn(OptimizationSuggestion, 'findOne').mockResolvedValueOnce(null);
      jest.spyOn(OptimizationSuggestion, 'create').mockImplementationOnce(data => Promise.resolve({
        _id: new mongoose.Types.ObjectId(),
        ...data
      }));

      const sugg = await driftMonitoringService.generateDriftSuggestionIfDetected(mockDatasetId, mockOrgId);
      expect(sugg).toBeDefined();
      expect(sugg.type).toBe('DRIFT_INVESTIGATION');
      expect(sugg.risk).toBe('HIGH');
      expect(sugg.description).toMatch(/Autonomous retraining is prohibited/i);
    });
  });

  // =========================================================================
  // 6. Optimization Service & Human Review Center
  // =========================================================================
  describe('Optimization Service & Human Review Center', () => {
    it('20. Generates STRATEGY_REVIEW suggestion when observed retention is low on sufficient sample', async () => {
      jest.spyOn(strategyAnalysisService, 'getStrategyComparison').mockResolvedValueOnce([
        {
          strategy: 'standard_email',
          sampleSize: 60,
          outcomesObserved: 50,
          retainedCount: 12,
          lostCount: 38,
          observedRetentionRate: 24, // < 35%
          isLimitedSample: false,
          costPerRetainedEntity: 80
        }
      ]);

      jest.spyOn(Dataset, 'find').mockReturnValueOnce({
        select: jest.fn().mockResolvedValue([])
      });

      jest.spyOn(OptimizationSuggestion, 'findOne').mockResolvedValueOnce(null);
      jest.spyOn(OptimizationSuggestion, 'create').mockImplementationOnce(data => Promise.resolve({
        _id: new mongoose.Types.ObjectId(),
        ...data
      }));

      const generated = await optimizationService.scanAndGenerateSuggestions(mockOrgId);
      expect(generated).toHaveLength(1);
      expect(generated[0].type).toBe('STRATEGY_REVIEW');
      expect(generated[0].title).toMatch(/Yielding Low Retention/i);
    });

    it('21. Generates SAMPLE_SIZE_WARNING suggestion when outcomes are between 10 and 29', async () => {
      jest.spyOn(strategyAnalysisService, 'getStrategyComparison').mockResolvedValueOnce([
        {
          strategy: 'beta_perk',
          sampleSize: 18,
          outcomesObserved: 15,
          retainedCount: 12,
          lostCount: 3,
          observedRetentionRate: 80,
          isLimitedSample: true,
          costPerRetainedEntity: 20
        }
      ]);

      jest.spyOn(Dataset, 'find').mockReturnValueOnce({
        select: jest.fn().mockResolvedValue([])
      });

      jest.spyOn(OptimizationSuggestion, 'findOne').mockResolvedValueOnce(null);
      jest.spyOn(OptimizationSuggestion, 'create').mockImplementationOnce(data => Promise.resolve({
        _id: new mongoose.Types.ObjectId(),
        ...data
      }));

      const generated = await optimizationService.scanAndGenerateSuggestions(mockOrgId);
      expect(generated).toHaveLength(1);
      expect(generated[0].type).toBe('SAMPLE_SIZE_WARNING');
      expect(generated[0].isLimitedSample).toBe(true);
    });

    it('22. Avoids generating duplicate open suggestions', async () => {
      jest.spyOn(strategyAnalysisService, 'getStrategyComparison').mockResolvedValueOnce([
        {
          strategy: 'standard_email',
          sampleSize: 60,
          outcomesObserved: 50,
          retainedCount: 12,
          lostCount: 38,
          observedRetentionRate: 24,
          isLimitedSample: false,
          costPerRetainedEntity: 80
        }
      ]);

      jest.spyOn(Dataset, 'find').mockReturnValueOnce({
        select: jest.fn().mockResolvedValue([])
      });

      // Existing suggestion found in open state
      jest.spyOn(OptimizationSuggestion, 'findOne').mockResolvedValueOnce({
        _id: new mongoose.Types.ObjectId(),
        status: 'NEW'
      });

      const generated = await optimizationService.scanAndGenerateSuggestions(mockOrgId);
      expect(generated).toHaveLength(0);
    });

    it('23. Reviews suggestion with valid status transition and records human audit trail', async () => {
      const mockSugg = {
        _id: new mongoose.Types.ObjectId(),
        title: 'Review Strategy Discount',
        status: 'NEW',
        save: jest.fn().mockResolvedValue(true)
      };

      jest.spyOn(OptimizationSuggestion, 'findById').mockResolvedValueOnce(mockSugg);
      jest.spyOn(ActivityLog, 'create').mockResolvedValueOnce({});

      const updated = await optimizationService.reviewSuggestion(
        mockSugg._id,
        { status: 'ACCEPTED', reviewNotes: 'Approved for Q4 campaign test.' },
        mockAdminUser
      );

      expect(updated.status).toBe('ACCEPTED');
      expect(updated.reviewNotes).toBe('Approved for Q4 campaign test.');
      expect(updated.reviewedBy).toBe(mockAdminUser._id);
      expect(updated.reviewedAt).toBeDefined();
    });

    it('24. Rejects invalid review status transition', async () => {
      await expect(
        optimizationService.reviewSuggestion(
          new mongoose.Types.ObjectId(),
          { status: 'INVALID_STATUS' },
          mockAdminUser
        )
      ).rejects.toThrow(/Invalid status transition/i);
    });
  });
});
