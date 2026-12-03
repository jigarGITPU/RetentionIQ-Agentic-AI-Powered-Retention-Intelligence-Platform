/**
 * RetentionIQ Phase 5 — Automation Engine
 * ========================================
 * Central orchestrator connecting triggers, declarative rules, condition evaluation,
 * XAI explainability, contextual recommendations, controlled agent runs,
 * policy governance, and action dispatch.
 */

const crypto = require('crypto');
const AutomationRule = require('../../models/AutomationRule');
const AutomationExecution = require('../../models/AutomationExecution');
const Dataset = require('../../models/Dataset');
const RiskReport = require('../../models/RiskReport');
const RetentionRecommendation = require('../../models/RetentionRecommendation');
const RetentionAction = require('../../models/RetentionAction');
const User = require('../../models/User');

const ConditionEngine = require('./conditionEngine');
const { enqueueAutomationJob } = require('./automationWorker');
const xaiService = require('../xai/xaiService');
const contextualEngine = require('../retention/contextualRecommendationEngine');
const retentionRuleService = require('../retention/retentionRecommendationService');
const agentService = require('../agent/agentService');
const { evaluatePolicy } = require('../policy/policyDecisionEngine');
const approvalService = require('../approval/approvalService');
const { sendRetentionEmail } = require('../email/emailService');
const outcomeService = require('../outcome/outcomeService');

class AutomationEngine {
  /**
   * Generates a deterministic idempotency key.
   */
  computeIdempotencyKey(organizationId, ruleId, datasetId, entityId, triggerType, timeBucket) {
    const raw = `${organizationId}:${ruleId}:${datasetId}:${entityId}:${triggerType}:${timeBucket}`;
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  /**
   * Evaluates if an entity is currently within a rule's cooldown period.
   *
   * @param {object} rule - AutomationRule document
   * @param {string} entityId - Target entity identifier
   * @param {string} organizationId - Tenant organization ID
   * @returns {Promise<{ inCooldown: boolean, lastExecutedAt: Date|null }>}
   */
  async checkCooldown(rule, entityId, organizationId) {
    if (!rule.cooldownDays || rule.cooldownDays <= 0) {
      return { inCooldown: false, lastExecutedAt: null };
    }

    const cooldownWindowStart = new Date(Date.now() - rule.cooldownDays * 24 * 60 * 60 * 1000);

    const recentExecution = await AutomationExecution.findOne({
      organizationId,
      automationRuleId: rule._id,
      entityId: String(entityId),
      status: { $in: ['EXECUTED', 'AWAITING_APPROVAL', 'DRAFTED', 'RUNNING_WORKFLOW'] },
      createdAt: { $gte: cooldownWindowStart }
    }).sort({ createdAt: -1 });

    if (recentExecution) {
      return { inCooldown: true, lastExecutedAt: recentExecution.createdAt };
    }

    return { inCooldown: false, lastExecutedAt: null };
  }

  /**
   * Primary entry point for event triggers and scheduled sweeps.
   *
   * @param {string} triggerType - Enum trigger identifier
   * @param {object} eventData - Context data for the event
   * @returns {Promise<Array<object>>} Created or evaluated AutomationExecution records
   */
  async handleTrigger(triggerType, eventData = {}) {
    const {
      datasetId,
      organizationId = 'default_org',
      entityId,
      entities = [],
      retentionType,
      triggerData = {},
      user = null
    } = eventData;

    console.log(`[AutomationEngine] Handling trigger: ${triggerType} for org: ${organizationId}, dataset: ${datasetId || 'N/A'}`);

    // Find enabled rules matching tenant and trigger
    const query = {
      organizationId,
      enabled: true,
      triggerType
    };

    if (retentionType && retentionType !== 'all') {
      query.retentionType = { $in: [retentionType, 'all'] };
    }

    const applicableRules = await AutomationRule.find(query);
    if (!applicableRules || applicableRules.length === 0) {
      console.log(`[AutomationEngine] No enabled rules found for trigger ${triggerType}.`);
      return [];
    }

    // Determine target dataset
    let dataset = null;
    if (datasetId) {
      dataset = await Dataset.findById(datasetId);
    }

    // Resolve entities to evaluate
    let targetEntities = [];

    if (entityId) {
      targetEntities = [{ entityId: String(entityId), ...triggerData }];
    } else if (entities && entities.length > 0) {
      targetEntities = entities;
    } else if (dataset) {
      // Load scored entities from RiskReport
      const riskReport = await RiskReport.findOne({ datasetId: dataset._id }).sort('-updatedAt');
      if (riskReport && riskReport.records && riskReport.records.length > 0) {
        targetEntities = riskReport.records.map(r => ({
          entityId: String(r.rowIndex),
          riskScore: r.riskScore,
          riskLevel: r.riskLevel,
          factors: r.factors,
          ...((dataset.metadata?.sampleData && dataset.metadata.sampleData[r.rowIndex - 1]) || {})
        }));
      }
    }

    if (targetEntities.length === 0) {
      console.log(`[AutomationEngine] No entities available to evaluate for trigger ${triggerType}.`);
      return [];
    }

    const executions = [];
    const timeBucket = Math.floor(Date.now() / (3600 * 1000)); // 1-hour idempotency bucket

    for (const rule of applicableRules) {
      const ruleRetentionType = rule.retentionType === 'all'
        ? (dataset?.retentionType || 'customer')
        : rule.retentionType;

      for (const entity of targetEntities) {
        const currentEntityId = String(entity.entityId || entity.customerId || entity.employeeId || 'unknown');
        const entityRiskScore = entity.riskScore !== undefined ? Number(entity.riskScore) : 0;

        // Context object for condition evaluator
        const evaluationContext = {
          ...entity,
          riskScore: entityRiskScore,
          retentionType: ruleRetentionType,
          organizationId
        };

        // 1. Condition Evaluation
        const { matched, conditionResults } = ConditionEngine.evaluateConditions(rule.conditions, evaluationContext);
        if (!matched) {
          continue; // Rule criteria did not match this entity
        }

        // 2. Cooldown Enforcement
        const { inCooldown, lastExecutedAt } = await this.checkCooldown(rule, currentEntityId, organizationId);
        if (inCooldown) {
          const cooldownExec = await AutomationExecution.create({
            organizationId,
            automationRuleId: rule._id,
            datasetId: dataset?._id || datasetId,
            entityId: currentEntityId,
            retentionType: ruleRetentionType,
            triggerType,
            triggerData,
            matchedConditions: conditionResults,
            status: 'COOLDOWN',
            riskScore: entityRiskScore,
            skipReason: `Entity is in cooldown window until ${new Date(lastExecutedAt.getTime() + rule.cooldownDays * 86400000).toISOString()}`,
            completedAt: new Date()
          });
          executions.push(cooldownExec);
          continue;
        }

        // 3. Idempotency Key & Deduplication
        const idempotencyKey = this.computeIdempotencyKey(
          organizationId,
          rule._id.toString(),
          (dataset?._id || datasetId || 'no_dataset').toString(),
          currentEntityId,
          triggerType,
          timeBucket
        );

        const existingJob = await AutomationExecution.findOne({ idempotencyKey });
        if (existingJob) {
          console.log(`[AutomationEngine] Duplicate execution suppressed by idempotency key: ${idempotencyKey}`);
          continue;
        }

        // 4. Create Queued Execution Record
        const execution = await AutomationExecution.create({
          organizationId,
          automationRuleId: rule._id,
          datasetId: dataset?._id || datasetId,
          entityId: currentEntityId,
          retentionType: ruleRetentionType,
          triggerType,
          triggerData: { ...triggerData, entityData: entity },
          matchedConditions: conditionResults,
          status: 'QUEUED',
          riskScore: entityRiskScore,
          idempotencyKey,
          startedAt: new Date()
        });

        // 5. Update Rule stats
        await AutomationRule.findByIdAndUpdate(rule._id, {
          $set: { lastTriggeredAt: new Date() },
          $inc: { executionCount: 1 }
        });

        // 6. Enqueue Background Execution Job
        await enqueueAutomationJob({
          executionId: execution._id.toString(),
          idempotencyKey,
          userId: user?._id?.toString() || rule.createdBy?.toString()
        });

        executions.push(execution);
      }
    }

    return executions;
  }

  /**
   * Background Worker Job Execution Processor
   *
   * Orchestrates:
   *   Context -> XAI -> Recommendation -> Agent (if configured) -> Policy -> Approval/Action
   */
  async executeJob(jobData) {
    const { executionId, userId } = jobData;
    const startTime = Date.now();

    const execution = await AutomationExecution.findById(executionId);
    if (!execution) {
      throw new Error(`AutomationExecution ${executionId} not found`);
    }

    const rule = await AutomationRule.findById(execution.automationRuleId);
    if (!rule) {
      execution.status = 'FAILED';
      execution.error = 'Associated AutomationRule no longer exists';
      execution.completedAt = new Date();
      await execution.save();
      return execution;
    }

    const dataset = await Dataset.findById(execution.datasetId);
    if (!dataset) {
      execution.status = 'FAILED';
      execution.error = 'Target dataset not found';
      execution.completedAt = new Date();
      await execution.save();
      return execution;
    }

    // Resolve acting user context
    let actingUser = null;
    if (userId) {
      actingUser = await User.findById(userId);
    }
    if (!actingUser) {
      actingUser = await User.findById(dataset.uploadedBy);
    }
    if (!actingUser) {
      actingUser = { _id: dataset.uploadedBy, organizationId: execution.organizationId, role: 'admin' };
    }

    // Security check: Employee retention requires HR authorization
    if (execution.retentionType === 'employee') {
      const allowedRoles = ['admin', 'hr_admin', 'hr_specialist'];
      if (!allowedRoles.includes(actingUser.role)) {
        execution.status = 'BLOCKED';
        execution.skipReason = 'Unauthorized: Employee automation requires hr_admin or hr_specialist credentials.';
        execution.completedAt = new Date();
        execution.durationMs = Date.now() - startTime;
        await execution.save();
        return execution;
      }
    }

    execution.status = 'RUNNING_WORKFLOW';
    await execution.save();

    try {
      // 1. Resolve Entity Data & Risk Score
      const entityIndex = parseInt(execution.entityId, 10);
      let entityData = execution.triggerData?.entityData || {};
      if (dataset.metadata?.sampleData && !isNaN(entityIndex) && entityIndex > 0) {
        entityData = dataset.metadata.sampleData[entityIndex - 1] || entityData;
      }

      let riskScore = execution.riskScore || 50;
      let riskTier = riskScore >= 80 ? 'critical' : riskScore >= 60 ? 'high' : riskScore >= 30 ? 'medium' : 'low';

      // 2. Obtain XAI Explanation (SHAP) if required
      let xaiExplanation = null;
      if (rule.requiresXAI) {
        try {
          const rowIndex = !isNaN(entityIndex) && entityIndex > 0 ? entityIndex : 1;
          const xaiResult = await xaiService.explainEntity(
            dataset._id,
            rowIndex,
            entityData,
            { domain: execution.retentionType }
          );
          xaiExplanation = xaiResult?.data || xaiResult || null;
        } catch (xaiErr) {
          console.warn(`[AutomationEngine] XAI explanation fallback: ${xaiErr.message}`);
        }
      }

      // 3. Synthesize Contextual Recommendation
      const contextualResult = contextualEngine.generateContextualRecommendation({
        domain: execution.retentionType,
        riskScore,
        riskTier,
        churnProbability: riskScore / 100,
        entityData,
        xaiExplanation,
        isAutomated: true
      });

      // Persist RetentionRecommendation
      const recommendationDoc = await RetentionRecommendation.create({
        datasetId: dataset._id,
        userId: actingUser._id,
        domain: execution.retentionType,
        entityId: execution.entityId,
        entityData,
        riskScore,
        riskTier,
        churnProbability: riskScore / 100,
        priorityScore: contextualResult.priorityScore || 0.75,
        priorityTier: contextualResult.priorityTier || 'high',
        recommendations: [{
          type: contextualResult.strategy || 'GENERAL_RETENTION',
          action: contextualResult.recommendedAction || 'Contextual Retention Strategy',
          description: contextualResult.rationale || 'Automated retention intervention',
          urgency: contextualResult.urgency || 'medium'
        }],
        primaryRecommendation: {
          type: contextualResult.strategy || 'GENERAL_RETENTION',
          action: contextualResult.recommendedAction || 'Contextual Retention Strategy',
          description: contextualResult.rationale || 'Automated retention intervention'
        }
      });

      execution.recommendationId = recommendationDoc._id;
      execution.status = 'RECOMMENDATION_GENERATED';
      await execution.save();

      // 4. Invoke Controlled AI Agent if configured
      let agentRunDoc = null;
      if (rule.requiresAgent) {
        try {
          agentRunDoc = await agentService.executeAgentRun({
            datasetId: dataset._id.toString(),
            entityId: execution.entityId,
            domain: execution.retentionType,
            trigger: 'HIGH_RISK_DETECTED'
          }, actingUser);
          execution.agentRunId = agentRunDoc._id;
        } catch (agentErr) {
          console.warn(`[AutomationEngine] Controlled agent invocation error: ${agentErr.message}`);
        }
      }

      // 5. Evaluate Centralized Policy Engine
      const policyContext = {
        domain: execution.retentionType,
        actionType: contextualResult.strategy || 'general_retention',
        riskTier,
        discountPercentage: contextualResult.discountPercentage || 0,
        offerValue: contextualResult.offerValue || 0,
        campaignSize: 1,
        userRole: actingUser.role,
        isAutomated: true
      };

      const policyDecision = evaluatePolicy(policyContext);
      execution.policyDecision = policyDecision.decision;
      execution.policyReason = policyDecision.reason;
      execution.status = 'POLICY_CHECKED';
      await execution.save();

      // 6. Action Execution / Approval State Machine
      if (policyDecision.decision === 'HUMAN_APPROVAL') {
        const approvalReq = await approvalService.createApprovalRequest({
          datasetId: dataset._id,
          entityId: execution.entityId,
          domain: execution.retentionType,
          recommendationTitle: contextualResult.recommendedAction || 'Automated Retention Strategy',
          proposedAction: contextualResult.strategy || 'retention_intervention',
          actionData: {
            strategy: contextualResult.strategy,
            details: contextualResult.rationale,
            entityData,
            ruleId: rule._id
          },
          riskScore,
          riskTier,
          supportingFactors: contextualResult.rationale ? [contextualResult.rationale] : [],
          policyDecision: 'HUMAN_APPROVAL',
          policyReason: policyDecision.reason,
          policyId: policyDecision.policyId,
          requiredRole: policyDecision.requiredRole || 'manager'
        }, actingUser);

        execution.approvalRequestId = approvalReq._id;
        execution.status = 'AWAITING_APPROVAL';
      } else if (policyDecision.decision === 'AUTO_EXECUTE') {
        // Double check policy immediately before execution to ensure no stale authorizations
        const recheckPolicy = evaluatePolicy(policyContext);
        if (recheckPolicy.decision !== 'AUTO_EXECUTE') {
          execution.status = 'BLOCKED';
          execution.skipReason = `Stale authorization: Policy re-check resulted in ${recheckPolicy.decision}`;
        } else {
          // Log and execute RetentionAction
          const retentionAction = await RetentionAction.create({
            datasetId: dataset._id,
            entityId: execution.entityId,
            domain: execution.retentionType,
            actionType: contextualResult.strategy || 'outreach',
            status: 'offer_sent',
            details: {
              automated: true,
              ruleId: rule._id,
              action: contextualResult.recommendedAction
            },
            executedBy: actingUser._id,
            executedAt: new Date()
          });

          // If communication is configured and permitted, dispatch real email
          if (rule.actionType === 'SEND_COMMUNICATION' || contextualResult.communicationChannel === 'email') {
            try {
              await sendRetentionEmail({
                subject: `RetentionIQ: ${contextualResult.recommendedAction || 'Important Update'}`,
                body: `Hello,\n\nWe have generated a personalized retention proposal for entity ${execution.entityId}.\nStrategy: ${contextualResult.recommendedAction}\nDetails: ${contextualResult.rationale || 'Please reach out to support.'}`
              });
            } catch (emailErr) {
              console.warn(`[AutomationEngine] Email dispatch warning: ${emailErr.message}`);
            }
          }

          execution.actionId = retentionAction._id;
          execution.actionState = 'executed';
          execution.status = 'EXECUTED';

          // Phase 6: Initialize Outcome Tracking
          try {
            const outcomeDoc = await outcomeService.createOutcomeForAction(retentionAction, {
              domain: execution.retentionType,
              automationExecutionId: execution._id,
              recommendationId: execution.recommendationId,
              agentRunId: execution.agentRunId,
              cost: contextualResult.offerValue || contextualResult.discountPercentage || null,
              customerValue: contextualResult.customerValue || null,
              churnProbability: contextualResult.churnProbability
            }, actingUser);
            execution.interventionOutcomeId = outcomeDoc._id;
          } catch (outcomeErr) {
            console.warn(`[AutomationEngine] Outcome creation warning: ${outcomeErr.message}`);
          }
        }
      } else if (policyDecision.decision === 'AUTO_DRAFT') {
        const draftAction = await RetentionAction.create({
          datasetId: dataset._id,
          entityId: execution.entityId,
          domain: execution.retentionType,
          actionType: contextualResult.strategy || 'outreach',
          status: 'drafted',
          details: {
            automated: true,
            ruleId: rule._id,
            action: contextualResult.recommendedAction,
            draftNotes: 'Auto-drafted by PolicyDecisionEngine'
          },
          executedBy: actingUser._id
        });

        execution.actionId = draftAction._id;
        execution.actionState = 'drafted';
        execution.status = 'DRAFTED';
      } else {
        // BLOCKED
        execution.status = 'BLOCKED';
        execution.skipReason = policyDecision.reason || 'Action blocked by governance policy.';
      }

      // Record completion and update rule stats
      execution.completedAt = new Date();
      execution.durationMs = Date.now() - startTime;
      await execution.save();

      await AutomationRule.findByIdAndUpdate(rule._id, {
        $set: { lastExecutedAt: new Date() }
      });

      console.log(`[AutomationEngine] Execution ${executionId} completed with status: ${execution.status} in ${execution.durationMs}ms`);
      return execution;
    } catch (err) {
      console.error(`[AutomationEngine] Execution ${executionId} failed:`, err);
      execution.status = 'FAILED';
      execution.error = err.message;
      execution.completedAt = new Date();
      execution.durationMs = Date.now() - startTime;
      await execution.save();

      await AutomationRule.findByIdAndUpdate(rule._id, {
        $inc: { failureCount: 1 }
      });

      throw err;
    }
  }
}

const automationEngine = new AutomationEngine();

module.exports = {
  AutomationEngine,
  automationEngine
};
