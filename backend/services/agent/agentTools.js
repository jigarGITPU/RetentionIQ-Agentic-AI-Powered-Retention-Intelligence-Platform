/**
 * RetentionIQ Phase 4 — Agent Tools
 * ===================================
 * Structured, Zod-validated tools for controlled Agentic AI investigation.
 *
 * Security:
 *   - Enforces user authentication, organization boundaries, and dataset access.
 *   - Strictly enforces HR authorization for employee domain queries.
 *   - No arbitrary database execution or shell access.
 */

const { z } = require('zod');
const Dataset = require('../../models/Dataset');
const RiskReport = require('../../models/RiskReport');
const PredictionReport = require('../../models/PredictionReport');
const SegmentationReport = require('../../models/SegmentationReport');
const AIExplanation = require('../../models/AIExplanation');
const RetentionRecommendation = require('../../models/RetentionRecommendation');
const RetentionAction = require('../../models/RetentionAction');
const RetentionCampaign = require('../../models/RetentionCampaign');
const contextualEngine = require('../retention/contextualRecommendationEngine');
const { evaluatePolicy } = require('../policy/policyDecisionEngine');
const approvalService = require('../approval/approvalService');

// ─────────────────────────────────────────────
// AUTHENTICATION & ACCESS VERIFICATION HELPER
// ─────────────────────────────────────────────

async function verifyToolAccess(datasetId, user, domain = 'customer') {
  if (!user || !user._id) {
    const err = new Error('Unauthorized: Tool execution requires an authenticated user.');
    err.statusCode = 401;
    throw err;
  }

  const dataset = await Dataset.findById(datasetId);
  if (!dataset || !dataset.isActive) {
    const err = new Error(`Dataset #${datasetId} not found or inactive.`);
    err.statusCode = 404;
    throw err;
  }

  // Dataset ownership check
  if (user.role !== 'admin' && dataset.uploadedBy.toString() !== user._id.toString()) {
    const err = new Error(`Access denied: You do not own dataset #${datasetId}.`);
    err.statusCode = 403;
    throw err;
  }

  // Employee domain privacy check
  const actualDomain = dataset.retentionType || domain;
  if (actualDomain === 'employee') {
    const isHR = user.role === 'admin' || user.role === 'hr_admin' || user.role === 'hr_specialist';
    if (!isHR) {
      const err = new Error('Access denied: Employee retention investigations require HR authorization (hr_admin/hr_specialist).');
      err.statusCode = 403;
      throw err;
    }
  }

  return dataset;
}

// ─────────────────────────────────────────────
// TOOL SCHEMAS & IMPLEMENTATIONS
// ─────────────────────────────────────────────

const AgentTools = {
  /**
   * 1. getEntityProfile — Retrieve raw feature context for an entity.
   */
  getEntityProfile: {
    name: 'getEntityProfile',
    description: 'Retrieves raw feature attributes and context values for a specific entity.',
    schema: z.object({
      datasetId: z.string().min(1, 'datasetId is required'),
      entityId: z.string().min(1, 'entityId is required')
    }),
    execute: async (input, user) => {
      const validated = AgentTools.getEntityProfile.schema.parse(input);
      const dataset = await verifyToolAccess(validated.datasetId, user);
      
      const rec = await RetentionRecommendation.findOne({
        datasetId: validated.datasetId,
        entityId: validated.entityId
      }).lean();

      return {
        entityId: validated.entityId,
        domain: dataset.retentionType || 'customer',
        entityData: rec?.entityData || {},
        customerValue: rec?.customerValue || null,
        valueAvailable: rec?.valueAvailable || false
      };
    }
  },

  /**
   * 2. getRiskPrediction — Retrieve predictive risk score, tier, and probability.
   */
  getRiskPrediction: {
    name: 'getRiskPrediction',
    description: 'Retrieves predictive model output: risk score (0-100), risk tier, and churn/attrition probability.',
    schema: z.object({
      datasetId: z.string().min(1, 'datasetId is required'),
      entityId: z.string().min(1, 'entityId is required')
    }),
    execute: async (input, user) => {
      const validated = AgentTools.getRiskPrediction.schema.parse(input);
      const dataset = await verifyToolAccess(validated.datasetId, user);

      const rec = await RetentionRecommendation.findOne({
        datasetId: validated.datasetId,
        entityId: validated.entityId
      }).lean();

      return {
        entityId: validated.entityId,
        domain: dataset.retentionType || 'customer',
        riskScore: rec?.riskScore ?? 0,
        riskTier: rec?.riskTier ?? 'low',
        churnProbability: rec?.churnProbability ?? (rec?.riskScore ? rec.riskScore / 100 : 0)
      };
    }
  },

  /**
   * 3. getXAIExplanation — Retrieve Phase 2 SHAP feature attributions and risk drivers.
   */
  getXAIExplanation: {
    name: 'getXAIExplanation',
    description: 'Retrieves mathematical SHAP feature attributions, directional contributions, and plain-English risk drivers.',
    schema: z.object({
      datasetId: z.string().min(1, 'datasetId is required'),
      entityId: z.string().min(1, 'entityId is required')
    }),
    execute: async (input, user) => {
      const validated = AgentTools.getXAIExplanation.schema.parse(input);
      const dataset = await verifyToolAccess(validated.datasetId, user);

      const rowIndex = parseInt(validated.entityId, 10);
      const xaiDoc = await AIExplanation.findOne({
        datasetId: validated.datasetId,
        rowIndex: !isNaN(rowIndex) ? rowIndex : 0
      }).lean();

      if (!xaiDoc) {
        return {
          available: false,
          message: 'No cached SHAP explanation found for this entity. Run SHAP calculation first.',
          topDrivers: []
        };
      }

      const topDrivers = (xaiDoc.featureImportances || [])
        .filter(f => f.direction === 'increases_risk')
        .slice(0, 5);

      return {
        available: true,
        explainerType: xaiDoc.explainerType,
        baseValue: xaiDoc.baseValue,
        businessSummary: xaiDoc.businessSummary,
        topDrivers,
        allFeatureImportances: (xaiDoc.featureImportances || []).slice(0, 8),
        additivityPasses: xaiDoc.additivityCheck?.passes || false
      };
    }
  },

  /**
   * 4. getCounterfactuals — Retrieve actionable counterfactual simulations.
   */
  getCounterfactuals: {
    name: 'getCounterfactuals',
    description: 'Retrieves actionable what-if interventions and simulated risk reduction percentages.',
    schema: z.object({
      datasetId: z.string().min(1, 'datasetId is required'),
      entityId: z.string().min(1, 'entityId is required')
    }),
    execute: async (input, user) => {
      const validated = AgentTools.getCounterfactuals.schema.parse(input);
      await verifyToolAccess(validated.datasetId, user);

      const rowIndex = parseInt(validated.entityId, 10);
      const xaiDoc = await AIExplanation.findOne({
        datasetId: validated.datasetId,
        rowIndex: !isNaN(rowIndex) ? rowIndex : 0
      }).lean();

      return {
        counterfactuals: xaiDoc?.counterfactuals || [],
        available: Boolean(xaiDoc?.counterfactuals && xaiDoc.counterfactuals.length > 0)
      };
    }
  },

  /**
   * 5. getSegment — Retrieve K-Means cluster assignment and cohort characteristics.
   */
  getSegment: {
    name: 'getSegment',
    description: 'Retrieves K-Means customer/employee segment cluster label and statistics.',
    schema: z.object({
      datasetId: z.string().min(1, 'datasetId is required'),
      entityId: z.string().min(1, 'entityId is required')
    }),
    execute: async (input, user) => {
      const validated = AgentTools.getSegment.schema.parse(input);
      await verifyToolAccess(validated.datasetId, user);

      const rec = await RetentionRecommendation.findOne({
        datasetId: validated.datasetId,
        entityId: validated.entityId
      }).lean();

      return {
        segmentId: rec?.segmentId ?? null,
        segmentLabel: rec?.segmentLabel || 'Standard Segment',
        priorityTier: rec?.priorityTier || 'medium'
      };
    }
  },

  /**
   * 6. getInterventionHistory — Retrieve previous retention actions and recorded outcomes.
   */
  getInterventionHistory: {
    name: 'getInterventionHistory',
    description: 'Retrieves past retention outreach, offers sent, notes, and outcome history for this entity.',
    schema: z.object({
      datasetId: z.string().min(1, 'datasetId is required'),
      entityId: z.string().min(1, 'entityId is required')
    }),
    execute: async (input, user) => {
      const validated = AgentTools.getInterventionHistory.schema.parse(input);
      await verifyToolAccess(validated.datasetId, user);

      const actions = await RetentionAction.find({
        datasetId: validated.datasetId,
        entityId: validated.entityId
      }).sort('-createdAt').limit(10).lean();

      return {
        totalInterventions: actions.length,
        actions: actions.map(a => ({
          actionType: a.actionType,
          status: a.status,
          outcome: a.outcome,
          notes: a.notes,
          date: a.createdAt
        }))
      };
    }
  },

  /**
   * 7. generateRecommendation — Synthesize Layer 2 contextual recommendation.
   */
  generateRecommendation: {
    name: 'generateRecommendation',
    description: 'Synthesizes contextual evidence into a governed retention recommendation with evidence answers.',
    schema: z.object({
      datasetId: z.string().min(1, 'datasetId is required'),
      entityId: z.string().min(1, 'entityId is required'),
      isAutomated: z.boolean().default(true)
    }),
    execute: async (input, user) => {
      const validated = AgentTools.generateRecommendation.schema.parse(input);
      const dataset = await verifyToolAccess(validated.datasetId, user);

      const rec = await RetentionRecommendation.findOne({
        datasetId: validated.datasetId,
        entityId: validated.entityId
      }).lean();

      const rowIndex = parseInt(validated.entityId, 10);
      const xaiDoc = await AIExplanation.findOne({
        datasetId: validated.datasetId,
        rowIndex: !isNaN(rowIndex) ? rowIndex : 0
      }).lean();

      const prevActions = await RetentionAction.find({
        datasetId: validated.datasetId,
        entityId: validated.entityId
      }).lean();

      const recommendation = contextualEngine.generateContextualRecommendation({
        domain: dataset.retentionType || 'customer',
        riskScore: rec?.riskScore || 50,
        riskTier: rec?.riskTier || 'medium',
        churnProbability: rec?.churnProbability || 0.5,
        entityData: rec?.entityData || {},
        xaiExplanation: xaiDoc,
        segmentInfo: { label: rec?.segmentLabel },
        previousActions: prevActions,
        customerValue: rec?.customerValue,
        isAutomated: validated.isAutomated,
        layer1Fallback: rec
      });

      return recommendation;
    }
  },

  /**
   * 8. evaluatePolicy — Evaluate an action proposal against centralized policy rules.
   */
  evaluatePolicy: {
    name: 'evaluatePolicy',
    description: 'Evaluates proposed retention action against governance rules to determine AUTO_EXECUTE, AUTO_DRAFT, HUMAN_APPROVAL, or BLOCKED.',
    schema: z.object({
      domain: z.enum(['customer', 'employee']),
      actionType: z.string().min(1, 'actionType is required'),
      riskTier: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
      discountPercentage: z.number().min(0).max(100).default(0),
      offerValue: z.number().default(0),
      campaignSize: z.number().default(1),
      isAutomated: z.boolean().default(true)
    }),
    execute: async (input, user) => {
      const validated = AgentTools.evaluatePolicy.schema.parse(input);
      const decision = evaluatePolicy({
        ...validated,
        userRole: user.role
      });
      return decision;
    }
  },

  /**
   * 9. createApprovalRequest — Creates an ApprovalRequest in the Approval Center.
   */
  createApprovalRequest: {
    name: 'createApprovalRequest',
    description: 'Generates an auditable human approval request in the Governance & Approval Center.',
    schema: z.object({
      datasetId: z.string().min(1, 'datasetId is required'),
      entityId: z.string().min(1, 'entityId is required'),
      domain: z.enum(['customer', 'employee']),
      recommendationTitle: z.string().min(1, 'recommendationTitle is required'),
      proposedAction: z.string().min(1, 'proposedAction is required'),
      riskScore: z.number().default(50),
      riskTier: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
      policyDecision: z.string().default('HUMAN_APPROVAL'),
      policyReason: z.string(),
      policyId: z.string(),
      supportingFactors: z.array(z.string()).default([]),
      estimatedCost: z.number().nullable().default(null)
    }),
    execute: async (input, user) => {
      const validated = AgentTools.createApprovalRequest.schema.parse(input);
      await verifyToolAccess(validated.datasetId, user, validated.domain);

      const approval = await approvalService.createApprovalRequest(validated, user);
      return {
        approvalId: approval._id,
        status: approval.status,
        requiredRole: approval.requiredRole,
        message: 'Approval request generated in Approval Center.'
      };
    }
  }
};

module.exports = {
  AgentTools,
  verifyToolAccess
};
