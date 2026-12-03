/**
 * RetentionIQ Phase 4 — Controlled Agent Service
 * =================================================
 * Orchestrates controlled Agentic AI investigations using a deterministic
 * State-Graph workflow with strict execution limits, tool authorization,
 * policy enforcement, and auditable Evidence & Decision Trace logging.
 */

const AgentRun = require('../../models/AgentRun');
const Dataset = require('../../models/Dataset');
const { AgentTools, verifyToolAccess } = require('./agentTools');

class AgentService {
  constructor() {
    this.isAvailable = true;
    this.MAX_TOOL_CALLS = 15;
    this.MAX_EXECUTION_TIMEOUT_MS = 60000;
  }

  /**
   * Execute a controlled agent investigation run.
   *
   * @param {object} params
   * @param {string} params.datasetId
   * @param {string} params.entityId
   * @param {string} [params.domain]
   * @param {string} [params.trigger] - 'MANUAL_ANALYSIS' | 'HIGH_RISK_DETECTED' | 'APPROVAL_FOLLOWUP'
   * @param {object} user - Authenticated user context
   * @returns {Promise<object>} Complete AgentRun document
   */
  async executeAgentRun(params, user, emitter = null) {
    const startTime = Date.now();
    const {
      datasetId,
      entityId,
      trigger = 'MANUAL_ANALYSIS'
    } = params;

    // Helper to emit live SSE events if caller provides an emitter
    const emit = (type, data) => {
      if (emitter) emitter.emit('agent_event', { type, ts: Date.now(), ...data });
    };

    emit('init', { message: `Starting investigation for entity #${entityId}`, entityId, trigger });

    // 1. Initial Access Verification
    const dataset = await verifyToolAccess(datasetId, user);
    const domain = dataset.retentionType || params.domain || 'customer';

    emit('domain', { domain, datasetName: dataset.name });

    // 2. Initialize AgentRun Record in MongoDB
    const agentRun = await AgentRun.create({
      organizationId: user.organizationId || 'default_org',
      datasetId,
      entityId,
      domain,
      userId: user._id,
      trigger,
      status: 'RUNNING',
      retrievedEvidence: [],
      toolCalls: [],
      evaluatedOptions: [],
      policyChecks: [],
      startedAt: new Date()
    });

    const toolCalls = [];
    const retrievedEvidence = [];
    const evaluatedOptions = [];
    const policyChecks = [];
    let toolCallCount = 0;

    // Helper: Execute and trace a tool call safely
    const callTool = async (toolName, input) => {
      if (toolCallCount >= this.MAX_TOOL_CALLS) {
        throw new Error(`Execution limit exceeded: maximum ${this.MAX_TOOL_CALLS} tool calls allowed.`);
      }
      if (Date.now() - startTime > this.MAX_EXECUTION_TIMEOUT_MS) {
        throw new Error(`Execution timeout: exceeded ${this.MAX_EXECUTION_TIMEOUT_MS / 1000}s limit.`);
      }

      toolCallCount++;
      const tool = AgentTools[toolName];
      if (!tool) throw new Error(`Unknown tool '${toolName}'.`);

      emit('tool_start', { toolName, callIndex: toolCallCount });

      const tStart = Date.now();
      try {
        const output = await tool.execute(input, user);
        const durationMs = Date.now() - tStart;
        toolCalls.push({
          toolName,
          input,
          outputSummary: output,
          durationMs,
          status: 'success',
          timestamp: new Date()
        });
        emit('tool_done', { toolName, durationMs, callIndex: toolCallCount, output });
        return output;
      } catch (toolErr) {
        const durationMs = Date.now() - tStart;
        toolCalls.push({
          toolName,
          input,
          durationMs,
          status: 'error',
          error: toolErr.message,
          timestamp: new Date()
        });
        emit('tool_error', { toolName, durationMs, error: toolErr.message });
        throw toolErr;
      }
    };

    try {
      // ── STEP 1: LOAD CONTEXT (Profile & Risk Prediction) ─────────────
      emit('phase', { phase: 1, label: 'Loading Entity Context & Risk Profile', status: 'running' });
      agentRun.status = 'INVESTIGATING';
      await agentRun.save();

      const profile = await callTool('getEntityProfile', { datasetId, entityId });
      const prediction = await callTool('getRiskPrediction', { datasetId, entityId });

      const riskEvidence = {
        category: 'Risk Prediction',
        summary: `Risk Score: ${prediction.riskScore}/100 (${prediction.riskTier} risk tier). Predicted ${domain === 'customer' ? 'Churn' : 'Attrition'} Probability: ${Math.round(prediction.churnProbability * 100)}%.`,
        source: 'Risk Engine',
        data: prediction
      };
      retrievedEvidence.push(riskEvidence);
      emit('phase', { phase: 1, label: 'Entity Context & Risk Profile Loaded', status: 'done',
        detail: `Risk Score: ${prediction.riskScore}/100 — ${prediction.riskTier.toUpperCase()} tier` });

      // ── STEP 2: INVESTIGATE EVIDENCE (XAI SHAP, Segment, Action History) ──
      emit('phase', { phase: 2, label: 'Investigating Evidence: SHAP XAI, Segment & History', status: 'running' });

      const xaiResult = await callTool('getXAIExplanation', { datasetId, entityId });
      if (xaiResult.available) {
        retrievedEvidence.push({
          category: 'Explainable AI (SHAP)',
          summary: xaiResult.businessSummary || `Top risk drivers: ${xaiResult.topDrivers.map(d => d.label || d.feature).join(', ')}`,
          source: 'XAI Engine',
          data: xaiResult
        });
      }

      const segment = await callTool('getSegment', { datasetId, entityId });
      retrievedEvidence.push({
        category: 'Customer Segment',
        summary: `Cluster Assignment: ${segment.segmentLabel || 'Standard Cohort'} (Priority: ${segment.priorityTier})`,
        source: 'Segmentation Engine',
        data: segment
      });

      const history = await callTool('getInterventionHistory', { datasetId, entityId });
      retrievedEvidence.push({
        category: 'Intervention History',
        summary: `${history.totalInterventions} prior retention actions recorded.`,
        source: 'Retention Action Ledger',
        data: history
      });

      emit('phase', { phase: 2, label: 'Evidence Investigation Complete', status: 'done',
        detail: `${retrievedEvidence.length} evidence items collected — XAI drivers ${xaiResult.available ? 'found' : 'unavailable'}, segment: ${segment.segmentLabel || 'Standard'}` });

      // ── STEP 3: EVALUATE AVAILABLE RETENTION OPTIONS ──────────────────
      emit('phase', { phase: 3, label: 'Evaluating Viable Retention Strategies', status: 'running' });
      agentRun.status = 'EVALUATING';
      await agentRun.save();

      if (domain === 'customer') {
        evaluatedOptions.push(
          { option: 'Billing & Discount Concession', viability: 'viable', reason: 'Effective for price-sensitive churn risk profiles.' },
          { option: 'Contract Renewal Incentive', viability: 'viable', reason: 'Eliminates month-to-month subscription risk.' },
          { option: 'Support Escalation', viability: 'viable', reason: 'Resolves technical friction and dissatisfaction.' }
        );
      } else {
        evaluatedOptions.push(
          { option: 'Workload Restructuring', viability: 'viable', reason: 'Addresses active overtime burnout hazard.' },
          { option: 'Stay Interview & Career Planning', viability: 'viable', reason: 'Resolves career stagnation root causes.' },
          { option: 'Compensation Review', viability: 'viable', reason: 'Assesses market alignment and external poaching risk.' }
        );
      }

      emit('phase', { phase: 3, label: 'Strategy Evaluation Complete', status: 'done',
        detail: `${evaluatedOptions.length} viable ${domain === 'customer' ? 'customer retention' : 'employee retention'} strategies evaluated` });

      // ── STEP 4: GENERATE GOVERNED RECOMMENDATION ──────────────────────
      emit('phase', { phase: 4, label: 'Synthesizing Contextual AI Recommendation', status: 'running' });

      const recommendation = await callTool('generateRecommendation', {
        datasetId,
        entityId,
        isAutomated: true
      });

      emit('phase', { phase: 4, label: 'Recommendation Generated', status: 'done',
        detail: recommendation.recommendedAction || 'Contextual action synthesized' });

      // ── STEP 5: POLICY DECISION ENGINE GATE ───────────────────────────
      emit('phase', { phase: 5, label: 'Running Policy Governance Check', status: 'running' });
      agentRun.status = 'POLICY_CHECK';
      await agentRun.save();

      const policyResult = await callTool('evaluatePolicy', {
        domain,
        actionType: recommendation.actionType,
        riskTier: recommendation.riskTier,
        discountPercentage: recommendation.actionType === 'discount_offered' ? 15 : 0,
        isAutomated: true
      });

      policyChecks.push({
        policyId: policyResult.policyId,
        decision: policyResult.decision,
        reason: policyResult.reason,
        requiredRole: policyResult.requiredRole
      });

      emit('phase', { phase: 5, label: 'Policy Check Complete', status: 'done',
        detail: `Policy ${policyResult.policyId}: ${policyResult.decision} — ${policyResult.reason}`,
        policyDecision: policyResult.decision });

      // ── STEP 6: EXECUTE OR REQUEST APPROVAL ───────────────────────────
      emit('phase', { phase: 6, label: 'Determining Execution Path', status: 'running' });

      let approvalRequestId = null;
      let actionState = 'none';

      if (policyResult.decision === 'HUMAN_APPROVAL') {
        agentRun.status = 'AWAITING_APPROVAL';
        actionState = 'approval_requested';

        const approvalRes = await callTool('createApprovalRequest', {
          datasetId,
          entityId,
          domain,
          recommendationTitle: recommendation.recommendedAction,
          proposedAction: recommendation.actionType,
          riskScore: recommendation.riskScore,
          riskTier: recommendation.riskTier,
          policyDecision: policyResult.decision,
          policyReason: policyResult.reason,
          policyId: policyResult.policyId,
          supportingFactors: recommendation.supportingFactors || [],
          estimatedCost: recommendation.estimatedCost || null
        });

        approvalRequestId = approvalRes.approvalId;
        emit('phase', { phase: 6, label: 'Submitted to Human Approval Center', status: 'done',
          detail: 'Policy requires human sign-off — approval ticket created', actionState: 'AWAITING_APPROVAL' });
      } else if (policyResult.decision === 'AUTO_EXECUTE') {
        agentRun.status = 'COMPLETED';
        actionState = 'action_executed';
        emit('phase', { phase: 6, label: 'Action Auto-Executed', status: 'done',
          detail: 'Policy approved autonomous execution', actionState: 'COMPLETED' });
      } else if (policyResult.decision === 'BLOCKED') {
        agentRun.status = 'BLOCKED';
        actionState = 'blocked_by_policy';
        emit('phase', { phase: 6, label: 'Action Blocked by Policy', status: 'done',
          detail: `Blocked: ${policyResult.reason}`, actionState: 'BLOCKED' });
      } else {
        agentRun.status = 'COMPLETED';
        actionState = 'draft_created';
        emit('phase', { phase: 6, label: 'Draft Action Created', status: 'done',
          detail: 'Action plan drafted — awaiting manual execution', actionState: 'COMPLETED' });
      }

      // ── STEP 7: PERSIST AUDITABLE EVIDENCE & DECISION TRACE ───────────
      emit('phase', { phase: 7, label: 'Saving Auditable Evidence & Decision Trace', status: 'running' });

      const completedAt = new Date();
      const durationMs = Date.now() - startTime;

      agentRun.status = agentRun.status === 'RUNNING' || agentRun.status === 'POLICY_CHECK' ? 'COMPLETED' : agentRun.status;
      agentRun.retrievedEvidence = retrievedEvidence;
      agentRun.toolCalls = toolCalls;
      agentRun.evaluatedOptions = evaluatedOptions;
      agentRun.policyChecks = policyChecks;
      agentRun.recommendation = recommendation;
      agentRun.approvalRequestId = approvalRequestId;
      agentRun.actionState = actionState;
      agentRun.completedAt = completedAt;
      agentRun.durationMs = durationMs;

      await agentRun.save();

      emit('phase', { phase: 7, label: 'Audit Trail Saved', status: 'done',
        detail: `${toolCalls.length} tool calls logged — ${durationMs}ms total` });

      emit('complete', {
        runId: agentRun._id,
        status: agentRun.status,
        durationMs,
        toolCallCount: toolCalls.length,
        evidenceCount: retrievedEvidence.length,
        recommendation: recommendation.recommendedAction,
        policyDecision: policyResult.decision
      });

      return agentRun.toObject();

    } catch (runErr) {
      const durationMs = Date.now() - startTime;
      agentRun.status = runErr.message.includes('timeout') ? 'TIMEOUT' : 'FAILED';
      agentRun.error = runErr.message;
      agentRun.toolCalls = toolCalls;
      agentRun.retrievedEvidence = retrievedEvidence;
      agentRun.completedAt = new Date();
      agentRun.durationMs = durationMs;

      await agentRun.save();
      emit('error', { message: runErr.message, durationMs });
      throw runErr;
    }
  }

  /**
   * Retrieve all agent runs for a dataset.
   */
  async getAgentRuns(datasetId, filters = {}, user) {
    await verifyToolAccess(datasetId, user);

    const query = { datasetId };
    if (filters.status) query.status = filters.status;
    if (filters.domain) query.domain = filters.domain;

    const total = await AgentRun.countDocuments(query);
    const page = parseInt(filters.page, 10) || 1;
    const limit = parseInt(filters.limit, 10) || 50;

    const runs = await AgentRun.find(query)
      .sort('-startedAt')
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('userId', 'fullName email')
      .populate('approvalRequestId', 'status requiredRole');

    return {
      runs,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      }
    };
  }

  /**
   * Retrieve a single AgentRun with its full Evidence & Decision Trace.
   */
  async getAgentRunById(runId, user) {
    const run = await AgentRun.findById(runId)
      .populate('userId', 'fullName email')
      .populate('approvalRequestId');

    if (!run) {
      const err = new Error('Agent run not found');
      err.statusCode = 404;
      throw err;
    }

    await verifyToolAccess(run.datasetId, user, run.domain);
    return run;
  }
}

module.exports = new AgentService();
