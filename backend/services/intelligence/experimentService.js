/**
 * RetentionIQ Phase 7 — Experiment Service
 * ==========================================
 * Controlled A/B experimentation framework for retention interventions.
 *
 * Core Governance:
 *   - Strictly separates EXPERIMENTATION from PRODUCTION POLICY CHANGE.
 *   - Deterministic entity assignment via stable SHA-256 hashing.
 *   - Governed lifecycle: DRAFT -> PENDING_APPROVAL -> APPROVED -> RUNNING -> COMPLETED.
 *   - Mandatory HR approval for employee retention experiments.
 *   - Zero causal overclaiming: reports strictly "observed differences".
 */

const crypto = require('crypto');
const RetentionExperiment = require('../../models/RetentionExperiment');
const InterventionOutcome = require('../../models/InterventionOutcome');
const ActivityLog = require('../../models/ActivityLog');

class ExperimentService {
  /**
   * Deterministically assigns an entity to CONTROL or TREATMENT using SHA-256 hashing.
   */
  getDeterministicAssignment(organizationId, experimentId, entityId, allocationPercentage = 50) {
    const key = `${organizationId}:${experimentId}:${entityId}`;
    const hash = crypto.createHash('sha256').update(key).digest('hex');
    const hashInt = parseInt(hash.substring(0, 8), 16);
    const bucket = hashInt % 100;

    return bucket < allocationPercentage ? 'TREATMENT' : 'CONTROL';
  }

  /**
   * Creates a new experiment in DRAFT status.
   */
  async createExperiment(data, user) {
    const {
      name,
      description,
      retentionType,
      objective,
      hypothesis,
      populationDefinition = {},
      datasetId,
      controlStrategy,
      candidateStrategy,
      allocationPercentage = 50,
      minimumSampleSize = 30
    } = data;

    if (!name || !retentionType || !objective || !controlStrategy || !candidateStrategy) {
      throw new Error('Missing required experiment fields (name, retentionType, objective, controlStrategy, candidateStrategy).');
    }

    const experiment = await RetentionExperiment.create({
      organizationId: user.organizationId || 'default_org',
      name,
      description,
      retentionType,
      objective,
      hypothesis,
      populationDefinition,
      datasetId,
      controlStrategy,
      candidateStrategy,
      allocationPercentage,
      minimumSampleSize: Math.max(5, minimumSampleSize),
      status: 'DRAFT',
      createdBy: user._id
    });

    await ActivityLog.create({
      userId: user._id,
      datasetId: datasetId || null,
      action: 'experiment_created',
      details: `Created retention experiment "${name}" [${retentionType}] in DRAFT status.`,
      status: 'success'
    });

    return experiment;
  }

  /**
   * Submits experiment for approval.
   */
  async submitForApproval(experimentId, user) {
    const experiment = await RetentionExperiment.findById(experimentId);
    if (!experiment) throw new Error('Experiment not found.');

    if (experiment.status !== 'DRAFT') {
      throw new Error(`Cannot submit experiment in status ${experiment.status}. Must be DRAFT.`);
    }

    experiment.status = 'PENDING_APPROVAL';
    experiment.updatedBy = user._id;
    await experiment.save();

    return experiment;
  }

  /**
   * Approves experiment. Requires HR role for employee retention.
   */
  async approveExperiment(experimentId, user) {
    const experiment = await RetentionExperiment.findById(experimentId);
    if (!experiment) throw new Error('Experiment not found.');

    if (experiment.status !== 'PENDING_APPROVAL' && experiment.status !== 'DRAFT') {
      throw new Error(`Cannot approve experiment in status ${experiment.status}.`);
    }

    // Role verification for employee experiments
    if (experiment.retentionType === 'employee') {
      const allowedRoles = ['admin', 'hr_admin', 'hr_specialist'];
      if (!allowedRoles.includes(user.role)) {
        throw new Error('Employee experiments require HR administrator approval.');
      }
    }

    experiment.status = 'APPROVED';
    experiment.approvedBy = user._id;
    experiment.approvedAt = new Date();
    experiment.updatedBy = user._id;
    await experiment.save();

    await ActivityLog.create({
      userId: user._id,
      datasetId: experiment.datasetId || null,
      action: 'experiment_approved',
      details: `Approved retention experiment "${experiment.name}".`,
      status: 'success'
    });

    return experiment;
  }

  /**
   * Starts an approved experiment.
   */
  async startExperiment(experimentId, user) {
    const experiment = await RetentionExperiment.findById(experimentId);
    if (!experiment) throw new Error('Experiment not found.');

    if (experiment.status !== 'APPROVED' && experiment.status !== 'PAUSED') {
      throw new Error(`Cannot start experiment in status ${experiment.status}. Must be APPROVED or PAUSED.`);
    }

    experiment.status = 'RUNNING';
    if (!experiment.startDate) experiment.startDate = new Date();
    experiment.updatedBy = user._id;
    await experiment.save();

    return experiment;
  }

  /**
   * Pauses a running experiment.
   */
  async pauseExperiment(experimentId, user) {
    const experiment = await RetentionExperiment.findById(experimentId);
    if (!experiment) throw new Error('Experiment not found.');

    if (experiment.status !== 'RUNNING') {
      throw new Error(`Cannot pause experiment in status ${experiment.status}. Must be RUNNING.`);
    }

    experiment.status = 'PAUSED';
    experiment.updatedBy = user._id;
    await experiment.save();

    return experiment;
  }

  /**
   * Completes an experiment and computes final metrics.
   */
  async completeExperiment(experimentId, user) {
    const experiment = await RetentionExperiment.findById(experimentId);
    if (!experiment) throw new Error('Experiment not found.');

    if (!['RUNNING', 'PAUSED'].includes(experiment.status)) {
      throw new Error(`Cannot complete experiment in status ${experiment.status}.`);
    }

    experiment.status = 'COMPLETED';
    experiment.endDate = new Date();
    experiment.updatedBy = user._id;

    await this.refreshExperimentMetrics(experiment);
    await experiment.save();

    return experiment;
  }

  /**
   * Cancels an experiment.
   */
  async cancelExperiment(experimentId, user, reason = '') {
    const experiment = await RetentionExperiment.findById(experimentId);
    if (!experiment) throw new Error('Experiment not found.');

    experiment.status = 'CANCELLED';
    experiment.description = experiment.description
      ? `${experiment.description} [CANCELLED: ${reason}]`
      : `[CANCELLED: ${reason}]`;
    experiment.updatedBy = user._id;
    await experiment.save();

    return experiment;
  }

  /**
   * Evaluates entity and assigns to appropriate strategy variant.
   */
  async assignEntity(experimentId, entityId, organizationId = 'default_org') {
    const experiment = await RetentionExperiment.findById(experimentId);
    if (!experiment) throw new Error('Experiment not found.');

    if (experiment.status !== 'RUNNING') {
      return {
        isEligible: false,
        reason: `Experiment is not running (status: ${experiment.status}).`
      };
    }

    const variant = this.getDeterministicAssignment(
      organizationId,
      experiment._id.toString(),
      entityId.toString(),
      experiment.allocationPercentage
    );

    const assignedStrategy = variant === 'TREATMENT'
      ? experiment.candidateStrategy
      : experiment.controlStrategy;

    return {
      isEligible: true,
      experimentId: experiment._id,
      experimentName: experiment.name,
      variant, // 'CONTROL' or 'TREATMENT'
      assignedStrategy,
      attributionNote: 'Assignment deterministically generated via stable SHA-256 hash.'
    };
  }

  /**
   * Refreshes experiment factual metrics and statistical calculations.
   */
  async refreshExperimentMetrics(experimentOrId) {
    const experiment = typeof experimentOrId === 'string'
      ? await RetentionExperiment.findById(experimentOrId)
      : experimentOrId;

    if (!experiment) throw new Error('Experiment not found.');

    const ctrlObs = experiment.metrics.controlOutcomesObserved || 0;
    const treatObs = experiment.metrics.treatmentOutcomesObserved || 0;
    const ctrlRet = experiment.metrics.controlRetained || 0;
    const treatRet = experiment.metrics.treatmentRetained || 0;

    const sampleSizeMet = ctrlObs >= experiment.minimumSampleSize && treatObs >= experiment.minimumSampleSize;
    experiment.metrics.sampleSizeMet = sampleSizeMet;

    if (ctrlObs > 0 && treatObs > 0) {
      const p1 = ctrlRet / ctrlObs;
      const p2 = treatRet / treatObs;
      const observedDifference = Math.round((p2 - p1) * 100 * 10) / 10;
      experiment.metrics.observedDifference = observedDifference;

      if (sampleSizeMet) {
        // Pooled two-proportion z-test calculation
        const pPooled = (ctrlRet + treatRet) / (ctrlObs + treatObs);
        const se = Math.sqrt(pPooled * (1 - pPooled) * (1 / ctrlObs + 1 / treatObs));
        if (se > 0) {
          const z = (p2 - p1) / se;
          // Two-tailed alpha = 0.05 corresponds to |z| >= 1.96
          experiment.metrics.isStatisticallySignificant = Math.abs(z) >= 1.96;
        } else {
          experiment.metrics.isStatisticallySignificant = false;
        }
      } else {
        experiment.metrics.isStatisticallySignificant = false;
      }
    } else {
      experiment.metrics.observedDifference = null;
      experiment.metrics.isStatisticallySignificant = false;
    }

    if (typeof experimentOrId === 'string') {
      await experiment.save();
    }

    return experiment;
  }

  /**
   * Retrieves experiments with query filtering and multi-tenant security.
   */
  async getExperiments(organizationId = 'default_org', filters = {}) {
    const query = { organizationId };
    if (filters.retentionType) query.retentionType = filters.retentionType;
    if (filters.status) query.status = filters.status;

    return RetentionExperiment.find(query)
      .sort('-createdAt')
      .populate('createdBy', 'fullName email role')
      .populate('approvedBy', 'fullName email role');
  }

  /**
   * Retrieves single experiment by ID.
   */
  async getExperimentById(experimentId, organizationId = 'default_org') {
    const experiment = await RetentionExperiment.findOne({ _id: experimentId, organizationId })
      .populate('createdBy', 'fullName email role')
      .populate('approvedBy', 'fullName email role')
      .populate('datasetId', 'name retentionType');

    if (!experiment) throw new Error('Experiment not found or access denied.');
    return experiment;
  }
}

module.exports = new ExperimentService();
