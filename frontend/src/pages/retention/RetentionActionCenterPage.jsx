import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FiAlertTriangle, FiSearch, FiFilter, FiUser, FiChevronRight,
  FiPlay, FiRefreshCw, FiZap, FiShield, FiCheckSquare, FiSquare,
  FiCheck, FiX, FiMail, FiSliders, FiEye, FiPlus, FiTag, FiClock,
  FiArrowRight, FiInfo, FiLayers, FiCheckCircle, FiLoader
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import Modal from '../../components/common/Modal';
import { useToast } from '../../context/ToastContext';
import { datasetService } from '../../services/datasetService';
import { retentionService } from '../../services/retentionService';
import { automationService } from '../../services/automationService';

const RISK_BADGE_VARIANTS = {
  critical: 'danger',
  high: 'warning',
  medium: 'warning',
  low: 'success'
};

const PRIORITY_COLORS = {
  critical: 'text-red-600 font-semibold',
  high: 'text-orange-600 font-semibold',
  medium: 'text-yellow-600',
  low: 'text-green-600'
};

// ── Built-in 24 Action Templates (15 Customer + 9 Employee) ──
const BUILTIN_ACTION_TEMPLATES = [
  // 15 Customer Templates
  {
    id: 'cust-discount-offer',
    name: 'Discount Offer',
    domain: 'customer',
    category: 'Commercial',
    actionType: 'discount_offered',
    description: 'Proactively issue targeted percentage discount on upcoming subscription or invoice.',
    hasDiscount: true,
    defaultDiscount: 10,
    hasEmail: true,
    defaultSubject: 'Special Renewal Courtesy Discount — RetentionIQ',
    defaultBody: 'Dear Valued Customer,\n\nWe appreciate your continued partnership. As a token of our commitment, we are delighted to apply an exclusive discount to your upcoming billing cycle.\n\nBest regards,\nCustomer Success Team'
  },
  {
    id: 'cust-renewal-offer',
    name: 'Renewal Offer',
    domain: 'customer',
    category: 'Commercial',
    actionType: 'renewal_sent',
    description: 'Provide an incentive package to secure multi-term contract renewal before expiration.',
    hasDiscount: true,
    defaultDiscount: 15,
    hasEmail: true,
    defaultSubject: 'Early Renewal Privilege & Value Package',
    defaultBody: 'Hello,\n\nYour renewal window is approaching. We would love to discuss your custom renewal tier with dedicated advantages tailored for your account.\n\nWarm regards,\nRetention Team'
  },
  {
    id: 'cust-loyalty-reward',
    name: 'Loyalty Reward',
    domain: 'customer',
    category: 'Retention',
    actionType: 'loyalty_reward',
    description: 'Grant exclusive loyalty credits, premium features, or priority support status.',
    hasDiscount: false,
    hasEmail: true,
    defaultSubject: 'Exclusive Loyalty Privileges Unlocked',
    defaultBody: 'Dear Partner,\n\nThank you for choosing our platform. In recognition of your loyalty, complimentary platform perks and dedicated advisory hours have been credited to your account.\n\nSincerely,\nAccount Management'
  },
  {
    id: 'cust-support-escalation',
    name: 'Support Escalation',
    domain: 'customer',
    category: 'Operational',
    actionType: 'support_escalation',
    description: 'Escalate open technical or service tickets directly to Senior Engineering Support.',
    hasDiscount: false,
    hasEmail: true,
    defaultSubject: 'Priority Support Escalation Notice',
    defaultBody: 'Dear Customer,\n\nWe noticed recent friction in your service experience. A Principal Technical Specialist has been assigned to personally resolve any outstanding tickets.\n\nSincerely,\nTechnical Operations'
  },
  {
    id: 'cust-personalized-email',
    name: 'Personalized Email',
    domain: 'customer',
    category: 'Outreach',
    actionType: 'contacted',
    description: 'Dispatch a tailored high-touch communication addressing specific customer health drivers.',
    hasDiscount: false,
    hasEmail: true,
    defaultSubject: 'Checking In: Ensuring Your Continued Success',
    defaultBody: 'Hi,\n\nI wanted to personally check in on your recent experience with our platform. Please let us know if there is anything we can do to further assist your team.\n\nBest regards,\nCustomer Success Manager'
  },
  {
    id: 'cust-reengagement',
    name: 'Re-engagement',
    domain: 'customer',
    category: 'Lifecycle',
    actionType: 're_engagement_campaign',
    description: 'Re-activate inactive or dormant customer segments through feature refresh tours.',
    hasDiscount: false,
    hasEmail: true,
    defaultSubject: 'Discover What Is New in Your Workspace',
    defaultBody: 'Hello,\n\nWe have recently rolled out updates designed to speed up your team workflows. Let us help you get re-acquainted with newly launched tools.\n\nWarm regards,\nProduct Team'
  },
  {
    id: 'cust-success-call',
    name: 'Customer Success Call',
    domain: 'customer',
    category: 'Outreach',
    actionType: 'follow_up_scheduled',
    description: 'Schedule an executive-level consultation call with a Senior Customer Success Manager.',
    hasDiscount: false,
    hasEmail: true,
    defaultSubject: 'Invitation: Strategic Account Review Call',
    defaultBody: 'Dear Customer,\n\nWe would love to schedule a 20-minute strategic review to ensure you are maximizing ROI and addressing any potential hurdles.\n\nBest,\nHead of Customer Success'
  },
  {
    id: 'cust-plan-review',
    name: 'Service Plan Review',
    domain: 'customer',
    category: 'Commercial',
    actionType: 'plan_adjustment',
    description: 'Analyze usage metrics to optimize contract tier, seating, or resource limits.',
    hasDiscount: false,
    hasEmail: true,
    defaultSubject: 'Optimizing Your Plan & Resource Tier',
    defaultBody: 'Hello,\n\nOur analytics team conducted a review of your current resource utilization. We have customized options to optimize your tier for higher efficiency.\n\nBest,\nBilling & Planning Team'
  },
  {
    id: 'cust-billing-assistance',
    name: 'Billing Assistance',
    domain: 'customer',
    category: 'Operational',
    actionType: 'contacted',
    description: 'Provide proactive financial advisory, flexible invoicing, or restructured terms.',
    hasDiscount: false,
    hasEmail: true,
    defaultSubject: 'Billing Support & Payment Schedule Optimization',
    defaultBody: 'Dear Client,\n\nIf you have any questions regarding your current statement or wish to explore alternate payment terms, our billing operations desk is here to assist.\n\nRegards,\nFinance Operations'
  },
  {
    id: 'cust-product-education',
    name: 'Product Education',
    domain: 'customer',
    category: 'Enablement',
    actionType: 'product_education',
    description: 'Deliver targeted technical walkthroughs, API tutorials, and best-practice playbooks.',
    hasDiscount: false,
    hasEmail: true,
    defaultSubject: 'Tailored Training & Advanced Feature Playbook',
    defaultBody: 'Hi,\n\nTo help your team get the most out of your setup, our Solutions Engineers have prepared custom training resources for your team.\n\nBest,\nCustomer Enablement'
  },
  {
    id: 'cust-feature-adoption',
    name: 'Feature Adoption',
    domain: 'customer',
    category: 'Enablement',
    actionType: 'product_education',
    description: 'Guide accounts to underutilized high-value capabilities that drive retention stickiness.',
    hasDiscount: false,
    hasEmail: true,
    defaultSubject: 'Unlocking High-Impact Platform Capabilities',
    defaultBody: 'Hello,\n\nDid you know your plan includes automated pipeline intelligence? Here is a quick 3-step guide to enabling it today.\n\nWarm regards,\nProduct Growth Team'
  },
  {
    id: 'cust-satisfaction-followup',
    name: 'Satisfaction Follow-up',
    domain: 'customer',
    category: 'Outreach',
    actionType: 'contacted',
    description: 'Collect direct qualitative CSAT/NPS feedback after recent service interactions.',
    hasDiscount: false,
    hasEmail: true,
    defaultSubject: 'How Was Your Recent Experience With Us?',
    defaultBody: 'Dear Customer,\n\nYour opinion shapes our roadmap. Could you share 1 minute of feedback on your experience over the past 30 days?\n\nThank you,\nQuality Assurance'
  },
  {
    id: 'cust-complaint-resolution',
    name: 'Complaint Resolution',
    domain: 'customer',
    category: 'Operational',
    actionType: 'support_escalation',
    description: 'Execute expedited resolution protocol for escalated accounts with designated SLA.',
    hasDiscount: false,
    hasEmail: true,
    defaultSubject: 'Resolution Action Plan for Your Account',
    defaultBody: 'Dear Customer,\n\nWe acknowledge the issues you raised and have enacted an immediate resolution plan with executive monitoring.\n\nSincerely,\nDirector of Customer Experience'
  },
  {
    id: 'cust-contract-review',
    name: 'Contract Review',
    domain: 'customer',
    category: 'Commercial',
    actionType: 'plan_adjustment',
    description: 'Review SLA terms, renewal dates, and compliance guarantees with client legal/procurement.',
    hasDiscount: false,
    hasEmail: true,
    defaultSubject: 'Annual Agreement Review & Terms Confirmation',
    defaultBody: 'Dear Partner,\n\nAhead of your upcoming cycle, we invite you to review updated service level agreements and terms tailored to your governance requirements.\n\nBest,\nCommercial Legal Team'
  },
  {
    id: 'cust-payment-assistance',
    name: 'Payment Assistance',
    domain: 'customer',
    category: 'Commercial',
    actionType: 'discount_offered',
    description: 'Provide temporary grace periods, split payment schedules, or invoice deferment.',
    hasDiscount: true,
    defaultDiscount: 10,
    hasEmail: true,
    defaultSubject: 'Flexible Billing & Account Courtesy Options',
    defaultBody: 'Hello,\n\nWe understand business cycles fluctuate. We are pleased to provide flexible billing options to keep your operations running smoothly without interruption.\n\nRegards,\nAccount Services'
  },

  // 9 Employee Templates
  {
    id: 'emp-stay-interview',
    name: 'Stay Interview',
    domain: 'employee',
    category: 'Retention',
    actionType: 'stay_interview',
    description: 'Conduct confidential structured interview to understand employee engagement and motivators.',
    hasDiscount: false,
    hasEmail: false
  },
  {
    id: 'emp-workload-review',
    name: 'Workload Review',
    domain: 'employee',
    category: 'Wellbeing',
    actionType: 'workload_adjustment',
    description: 'Audit project allocations and bandwidth to mitigate burnout and balance team capacity.',
    hasDiscount: false,
    hasEmail: false
  },
  {
    id: 'emp-career-development',
    name: 'Career Development',
    domain: 'employee',
    category: 'Growth',
    actionType: 'career_discussion',
    description: 'Design a structured 6-month growth roadmap with milestones toward advancement.',
    hasDiscount: false,
    hasEmail: false
  },
  {
    id: 'emp-compensation-review',
    name: 'Compensation Review',
    domain: 'employee',
    category: 'HR Governance',
    actionType: 'compensation_review',
    description: 'Conduct market benchmark evaluation and salary band adjustment for key contributors.',
    hasDiscount: false,
    hasEmail: false
  },
  {
    id: 'emp-training-plan',
    name: 'Training Plan',
    domain: 'employee',
    category: 'Growth',
    actionType: 'training_plan',
    description: 'Sponsor technical certifications, leadership seminars, or educational tuition stipends.',
    hasDiscount: false,
    hasEmail: false
  },
  {
    id: 'emp-worklife-balance',
    name: 'Work-Life Balance Review',
    domain: 'employee',
    category: 'Wellbeing',
    actionType: 'flexible_work',
    description: 'Evaluate flexible scheduling, remote arrangement options, or recharge sabbaticals.',
    hasDiscount: false,
    hasEmail: false
  },
  {
    id: 'emp-engagement-checkin',
    name: 'Engagement Check-in',
    domain: 'employee',
    category: 'Retention',
    actionType: 'engagement_intervention',
    description: 'Initiate informal touchpoint with People Operations partner to discuss team sentiment.',
    hasDiscount: false,
    hasEmail: false
  },
  {
    id: 'emp-manager-followup',
    name: 'Manager Follow-up',
    domain: 'employee',
    category: 'Leadership',
    actionType: 'manager_meeting',
    description: 'Facilitate dedicated alignment session between employee and senior department lead.',
    hasDiscount: false,
    hasEmail: false
  },
  {
    id: 'emp-internal-mobility',
    name: 'Internal Mobility / Promotion Review',
    domain: 'employee',
    category: 'Growth',
    actionType: 'career_discussion',
    description: 'Explore cross-functional department transfer or early fast-track promotion pathway.',
    hasDiscount: false,
    hasEmail: false
  }
];

const LOCAL_STORAGE_CUSTOM_KEY = 'retentioniq_custom_templates_v1';

export default function RetentionActionCenterPage() {
  const navigate = useNavigate();
  const { addToast } = useToast();

  // Mode: manual or automation
  const [studioMode, setStudioMode] = useState('manual'); // 'manual' | 'automation'

  // Datasets & active selection
  const [datasets, setDatasets] = useState([]);
  const [selectedDataset, setSelectedDataset] = useState('');
  const [entities, setEntities] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 1 });
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [domain, setDomain] = useState('customer');

  // Filters
  const [filterRisk, setFilterRisk] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Template Library State
  const [customTemplates, setCustomTemplates] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [templateSearch, setTemplateSearch] = useState('');
  const [templateCategory, setTemplateCategory] = useState('ALL');
  const [customModalOpen, setCustomModalOpen] = useState(false);

  // New Custom Template Form
  const [newTemplate, setNewTemplate] = useState({
    name: '',
    category: 'Commercial',
    actionType: 'discount_offered',
    description: '',
    hasDiscount: false,
    defaultDiscount: 10,
    hasEmail: true,
    defaultSubject: '',
    defaultBody: ''
  });

  // Entity Row Selection — MUST START AT 0 SELECTED
  const [selectedEntities, setSelectedEntities] = useState({});

  // Action Configuration (Discount %, Notes, Scheduled Followup, Message)
  const [configuredDiscount, setConfiguredDiscount] = useState(10);
  const [actionNotes, setActionNotes] = useState('');
  const [followUpDays, setFollowUpDays] = useState(7);
  const [customSubject, setCustomSubject] = useState('');
  const [customBody, setCustomBody] = useState('');

  // Workflow / Review Modal
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [executionHistory, setExecutionHistory] = useState([]);

  // Automation Mode Config State
  const [automationTrigger, setAutomationTrigger] = useState('RISK_THRESHOLD');
  const [minRiskScore, setMinRiskScore] = useState(70);
  const [autoCooldownDays, setAutoCooldownDays] = useState(30);
  const [isSavingRule, setIsSavingRule] = useState(false);

  // Load custom templates from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_CUSTOM_KEY);
      if (stored) {
        setCustomTemplates(JSON.parse(stored));
      }
    } catch (e) {
      console.warn('Failed to parse custom templates:', e.message);
    }
  }, []);

  // Load datasets on mount
  useEffect(() => {
    loadDatasets();
  }, []);

  const loadDatasets = async () => {
    try {
      const res = await datasetService.getDatasets();
      const list = res.data?.data || res.data || [];
      setDatasets(list);
      if (list.length > 0 && !selectedDataset) {
        const firstId = list[0].id || list[0]._id;
        setSelectedDataset(firstId);
        loadEntities(firstId, 1);
      }
    } catch (err) {
      addToast('Failed to load datasets', 'error');
    }
  };

  const loadEntities = async (datasetId, pg = 1) => {
    if (!datasetId) return;
    setLoading(true);
    setSelectedEntities({}); // Clear selection on dataset or filter change
    try {
      const params = { page: pg, limit: 50 };
      if (filterRisk) params.riskTier = filterRisk;
      if (filterPriority) params.priorityTier = filterPriority;

      const res = await retentionService.getHighRiskEntities(datasetId, params);
      const data = res.data?.data || {};
      setEntities(data.entities || []);
      setPagination(data.pagination || { total: 0, page: 1, pages: 1 });
      const currentDomain = data.domain || 'customer';
      setDomain(currentDomain);
    } catch (err) {
      if (err.response?.status === 404) {
        setEntities([]);
        setPagination({ total: 0, page: 1, pages: 1 });
      } else {
        addToast('Failed to load retention records', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDatasetChange = (id) => {
    setSelectedDataset(id);
    setEntities([]);
    setSelectedEntities({});
    setSelectedTemplate(null);
    setPage(1);
    if (id) loadEntities(id, 1);
  };

  const handleFilterChange = () => {
    setPage(1);
    loadEntities(selectedDataset, 1);
  };

  const handleGenerate = async () => {
    if (!selectedDataset) return;
    setGenerating(true);
    try {
      const res = await retentionService.generateRecommendations(selectedDataset);
      const data = res.data?.data || {};
      addToast(`Generated ${data.generated || 0} recommendations successfully!`, 'success');
      loadEntities(selectedDataset, 1);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to generate recommendations', 'error');
    } finally {
      setGenerating(false);
    }
  };

  // Combine built-in & custom templates for current domain
  const availableTemplates = useMemo(() => {
    const combined = [...BUILTIN_ACTION_TEMPLATES, ...customTemplates];
    return combined.filter(t => t.domain === domain);
  }, [domain, customTemplates]);

  // Categories list for active domain
  const templateCategories = useMemo(() => {
    const cats = new Set(availableTemplates.map(t => t.category || 'General'));
    return ['ALL', ...Array.from(cats)];
  }, [availableTemplates]);

  // Filtered action templates
  const filteredTemplates = useMemo(() => {
    return availableTemplates.filter(t => {
      const matchesSearch = !templateSearch ||
        t.name.toLowerCase().includes(templateSearch.toLowerCase()) ||
        t.description.toLowerCase().includes(templateSearch.toLowerCase());
      const matchesCategory = templateCategory === 'ALL' || t.category === templateCategory;
      return matchesSearch && matchesCategory;
    });
  }, [availableTemplates, templateSearch, templateCategory]);

  // When a template is selected, initialize form controls
  const handleSelectTemplate = (template) => {
    setSelectedTemplate(template);
    if (template.hasDiscount) {
      setConfiguredDiscount(template.defaultDiscount || 10);
    }
    setCustomSubject(template.defaultSubject || '');
    setCustomBody(template.defaultBody || '');
  };

  // Save custom template
  const handleCreateCustomTemplate = (e) => {
    e.preventDefault();
    if (!newTemplate.name.trim()) {
      addToast('Please provide a template name', 'warning');
      return;
    }
    const created = {
      ...newTemplate,
      id: `custom-${Date.now()}`,
      domain,
      isCustom: true
    };
    const updated = [created, ...customTemplates];
    setCustomTemplates(updated);
    try {
      localStorage.setItem(LOCAL_STORAGE_CUSTOM_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('Storage save error:', e.message);
    }
    addToast(`Saved custom template: "${created.name}"`, 'success');
    setSelectedTemplate(created);
    setCustomModalOpen(false);
    setNewTemplate({
      name: '',
      category: domain === 'customer' ? 'Commercial' : 'Retention',
      actionType: domain === 'customer' ? 'discount_offered' : 'stay_interview',
      description: '',
      hasDiscount: false,
      defaultDiscount: 10,
      hasEmail: domain === 'customer',
      defaultSubject: '',
      defaultBody: ''
    });
  };

  // Row selection helpers
  const selectedCount = Object.keys(selectedEntities).length;

  const toggleSelectEntity = (id) => {
    setSelectedEntities(prev => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = true;
      return next;
    });
  };

  const selectAllFiltered = () => {
    const next = {};
    filtered.forEach(e => {
      next[e.entityId] = true;
    });
    setSelectedEntities(next);
  };

  const clearEntitySelection = () => {
    setSelectedEntities({});
  };

  // Determine Policy & Approval Check for current configuration
  const evaluatedPolicy = useMemo(() => {
    if (!selectedTemplate) {
      return { decision: 'READY', reason: 'Select a template from the Action Library to begin.' };
    }
    if (domain === 'employee') {
      return {
        decision: 'HUMAN_APPROVAL',
        reason: 'Personnel policy mandates Human/HR approval for employee retention interventions.',
        requiredRole: 'hr_admin'
      };
    }
    if (selectedTemplate.hasDiscount && configuredDiscount > 15) {
      return {
        decision: 'HUMAN_APPROVAL',
        reason: `High-value discount (${configuredDiscount}%) exceeds standard auto-dispatch threshold (15%). Commercial sign-off required.`,
        requiredRole: 'manager'
      };
    }
    if (selectedCount > 50) {
      return {
        decision: 'HUMAN_APPROVAL',
        reason: `Bulk cohort (${selectedCount} entities) exceeds autonomous batch cap (50). Supervisor sign-off required.`,
        requiredRole: 'manager'
      };
    }
    return {
      decision: 'AUTO_EXECUTE',
      reason: 'Standard retention action compliant with automated dispatch policies.',
      requiredRole: 'user'
    };
  }, [selectedTemplate, domain, configuredDiscount, selectedCount]);

  // Execute or Submit for Approval
  const handleExecuteActions = async () => {
    if (!selectedTemplate) {
      addToast('Please select a recommendation template first', 'warning');
      return;
    }
    const entityIds = Object.keys(selectedEntities);
    if (entityIds.length === 0) {
      addToast(`Please select at least one ${domain === 'employee' ? 'employee' : 'customer'}`, 'warning');
      return;
    }

    setExecuting(true);
    let successCount = 0;
    let approvalCount = 0;
    let failCount = 0;
    const newLogs = [];

    for (const id of entityIds) {
      try {
        // If email template, dispatch via sendCommunication (use defaultBody as fallback)
        if (selectedTemplate.hasEmail) {
          const res = await retentionService.sendCommunication({
            datasetId: selectedDataset,
            entityId: id,
            actionType: selectedTemplate.actionType,
            subject: customSubject || selectedTemplate.defaultSubject || 'Retention Update',
            body: customBody || selectedTemplate.defaultBody || 'Retention communication.',
            recipientEmail: 'pj414942@gmail.com'
          });

          if (res.data?.approvalRequired) {
            approvalCount++;
            newLogs.push({
              entityId: id,
              template: selectedTemplate.name,
              status: 'PENDING_APPROVAL',
              reason: res.data?.data?.message || 'Approval request filed',
              timestamp: new Date().toLocaleTimeString()
            });
          } else {
            successCount++;
            newLogs.push({
              entityId: id,
              template: selectedTemplate.name,
              status: 'EXECUTED',
              reason: 'Dispatched to demo mailbox pj414942@gmail.com',
              timestamp: new Date().toLocaleTimeString()
            });
          }
        } else {
          // Standard retention action record
          const followUp = new Date();
          followUp.setDate(followUp.getDate() + Number(followUpDays || 7));

          const res = await retentionService.createAction({
            datasetId: selectedDataset,
            entityId: id,
            actionType: selectedTemplate.actionType,
            notes: actionNotes || `Studio executed action: ${selectedTemplate.name}`,
            followUpDate: followUp,
            recommendation: selectedTemplate.name,
            status: evaluatedPolicy.decision === 'HUMAN_APPROVAL' ? 'pending' : 'contacted'
          });

          if (res.data?.approvalRequired) {
            approvalCount++;
            newLogs.push({
              entityId: id,
              template: selectedTemplate.name,
              status: 'PENDING_APPROVAL',
              reason: res.data?.data?.message || 'Human approval required',
              timestamp: new Date().toLocaleTimeString()
            });
          } else {
            successCount++;
            newLogs.push({
              entityId: id,
              template: selectedTemplate.name,
              status: 'EXECUTED',
              reason: 'Action recorded successfully',
              timestamp: new Date().toLocaleTimeString()
            });
          }
        }
      } catch (err) {
        failCount++;
        newLogs.push({
          entityId: id,
          template: selectedTemplate.name,
          status: 'FAILED',
          reason: err.response?.data?.message || err.message || 'Execution error',
          timestamp: new Date().toLocaleTimeString()
        });
      }
    }

    setExecuting(false);
    setReviewModalOpen(false);
    setExecutionHistory(prev => [...newLogs, ...prev]);

    if (successCount > 0 && approvalCount === 0) {
      addToast(`Executed ${successCount} action(s) successfully!`, 'success');
    } else if (approvalCount > 0 && successCount === 0) {
      addToast(`Submitted ${approvalCount} action(s) for Human Approval in Approval Center.`, 'info');
    } else {
      addToast(`Processed: ${successCount} executed, ${approvalCount} pending approval, ${failCount} failed.`, 'info');
    }

    // Refresh table and reset selection
    setSelectedEntities({});
    loadEntities(selectedDataset, page);
  };

  // Automation Rule Creation Handler
  const handleSaveAutomationRule = async (e) => {
    e.preventDefault();
    if (!selectedTemplate) {
      addToast('Please select a template from the Action Library to automate', 'warning');
      return;
    }
    setIsSavingRule(true);
    try {
      // Map frontend trigger values to AutomationRule schema enum
      const TRIGGER_MAP = {
        'RISK_THRESHOLD': 'HIGH_RISK',
        'NEW_RECOMMENDATION': 'PIPELINE_COMPLETED',
        'DRIFT_DETECTED': 'DRIFT_DETECTED',
        'RENEWAL_APPROACHING': 'RENEWAL_APPROACHING',
        'STALE_RISK': 'STALE_RISK',
        'SCHEDULED_SWEEP': 'SCHEDULED_SWEEP'
      };

      // Map frontend actionType (snake_case) to AutomationRule schema enum (UPPER_CASE)
      const ACTION_MAP = {
        'discount_offered': 'DISCOUNT_OFFER',
        'renewal_sent': 'RETENTION_WORKFLOW',
        'loyalty_reward': 'RETENTION_WORKFLOW',
        'support_escalation': 'PRIORITY_ESCALATION',
        'contacted': 'SEND_COMMUNICATION',
        're_engagement_campaign': 'SEND_COMMUNICATION',
        'plan_adjustment': 'RETENTION_WORKFLOW',
        'product_education': 'RETENTION_WORKFLOW',
        'billing_assistance': 'RETENTION_WORKFLOW',
        'complaint_resolution': 'PRIORITY_ESCALATION',
        'contract_review': 'RETENTION_WORKFLOW',
        'payment_assistance': 'RETENTION_WORKFLOW',
        'feature_adoption': 'RETENTION_WORKFLOW',
        'satisfaction_survey': 'RETENTION_WORKFLOW',
        'stay_interview': 'STAY_INTERVIEW',
        'workload_adjustment': 'WORKLOAD_REVIEW',
        'career_discussion': 'RETENTION_WORKFLOW',
        'compensation_review': 'RETENTION_WORKFLOW',
        'training_plan': 'RETENTION_WORKFLOW',
        'manager_meeting': 'RETENTION_WORKFLOW',
        'flexible_work': 'RETENTION_WORKFLOW',
        'engagement_intervention': 'RETENTION_WORKFLOW',
        'follow_up_scheduled': 'SCHEDULE_CHECKIN',
        'internal_mobility': 'RETENTION_WORKFLOW'
      };

      const mappedTrigger = TRIGGER_MAP[automationTrigger] || 'HIGH_RISK';
      const mappedAction = ACTION_MAP[selectedTemplate.actionType] || 'RETENTION_WORKFLOW';

      const rulePayload = {
        name: `Auto: ${selectedTemplate.name} (Risk ≥ ${minRiskScore})`,
        retentionType: domain,         // schema field is 'retentionType', not 'domain'
        triggerType: mappedTrigger,    // must match enum exactly
        actionType: mappedAction,      // must match enum exactly
        cooldownDays: Number(autoCooldownDays),  // top-level field, NOT inside actionPayload
        conditions: [{
          field: 'riskScore',
          operator: 'greaterThanOrEqual',
          value: String(minRiskScore),
          logicalOperator: 'AND'
        }],
        priority: 'high',
        requiresXAI: true,
        requiresAgent: false,
        description: `Studio rule: auto-execute "${selectedTemplate.name}" when risk ≥ ${minRiskScore}%`
      };


      await automationService.createRule(rulePayload);
      addToast(`Automation Rule created: Auto-${selectedTemplate.name}`, 'success');
      setStudioMode('manual');
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to register automation rule', 'error');
    } finally {
      setIsSavingRule(false);
    }
  };

  const entityLabel = domain === 'employee' ? 'Employee' : 'Customer';

  // Client-side search filter
  const filtered = entities.filter(e => {
    if (!search) return true;
    const searchLower = search.toLowerCase();
    return (
      String(e.entityId).includes(searchLower) ||
      (e.primaryRecommendation?.title || '').toLowerCase().includes(searchLower) ||
      (e.segmentLabel || '').toLowerCase().includes(searchLower)
    );
  });

  return (
    <div className="space-y-6">
      {/* ── Top Header & Mode Toggle ── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">Retention Action Studio</h1>
            <span className="text-xs bg-indigo-100 text-indigo-800 font-semibold px-2.5 py-0.5 rounded-full border border-indigo-200 uppercase tracking-wide">
              {domain} Domain
            </span>
          </div>
          <p className="text-slate-500 mt-1 text-sm">
            Operational workspace for browsing recommendation templates, configuring actions, and executing retention interventions.
          </p>
        </div>

        {/* Mode Selector (Manual vs Automation) */}
        <div className="flex items-center gap-3">
          <div className="bg-slate-100 p-1 rounded-xl flex items-center border border-slate-200">
            <button
              type="button"
              onClick={() => setStudioMode('manual')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                studioMode === 'manual'
                  ? 'bg-white text-primary-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FiZap className="h-3.5 w-3.5" />
              Manual Mode
            </button>
            <button
              type="button"
              onClick={() => setStudioMode('automation')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                studioMode === 'automation'
                  ? 'bg-white text-primary-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FiSliders className="h-3.5 w-3.5" />
              Automation Mode
            </button>
          </div>

          {selectedDataset && (
            <Button
              onClick={handleGenerate}
              disabled={generating}
              icon={generating ? FiRefreshCw : FiZap}
              variant="primary"
              size="sm"
            >
              {generating ? 'Processing Engine...' : 'Run Retention Engine'}
            </Button>
          )}
        </div>
      </div>

      {/* ── SECTION 1: RECOMMENDATION ACTION LIBRARY ── */}
      <Card className="p-5 space-y-4 border-indigo-100 bg-gradient-to-b from-indigo-50/20 to-transparent">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white">
              <FiLayers className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                Recommendation Action Library
              </h2>
              <p className="text-xs text-slate-500">
                Browse {availableTemplates.length} standardized {domain} templates or create custom intervention protocols.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <FiSearch className="absolute left-2.5 top-2.5 text-slate-400 h-3.5 w-3.5" />
              <input
                type="text"
                placeholder="Search templates..."
                value={templateSearch}
                onChange={e => setTemplateSearch(e.target.value)}
                className="pl-8 pr-3 py-1 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500 w-44"
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              icon={FiPlus}
              onClick={() => setCustomModalOpen(true)}
              className="text-xs"
            >
              Create Custom
            </Button>
          </div>
        </div>

        {/* Categories Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          {templateCategories.map(cat => (
            <button
              key={cat}
              type="button"
              onClick={() => setTemplateCategory(cat)}
              className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                templateCategory === cat
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Templates Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-72 overflow-y-auto pr-1">
          {filteredTemplates.map(tmpl => {
            const isSelected = selectedTemplate?.id === tmpl.id;
            return (
              <div
                key={tmpl.id}
                onClick={() => handleSelectTemplate(tmpl)}
                className={`p-3 rounded-xl border text-left cursor-pointer transition-all flex flex-col justify-between ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50/70 shadow-sm ring-1 ring-indigo-500'
                    : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50/50'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                      {tmpl.name}
                      {tmpl.isCustom && (
                        <span className="text-[10px] bg-purple-100 text-purple-700 font-semibold px-1.5 py-0.2 rounded">
                          Custom
                        </span>
                      )}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded uppercase">
                      {tmpl.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                    {tmpl.description}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2.5 mt-2 border-t border-slate-100 text-[10px]">
                  <span className="font-mono text-slate-400">Action: {tmpl.actionType}</span>
                  {isSelected ? (
                    <span className="text-indigo-700 font-bold flex items-center gap-0.5">
                      <FiCheckCircle className="h-3 w-3" /> Selected
                    </span>
                  ) : (
                    <span className="text-slate-400 hover:text-indigo-600 font-semibold">Select</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* ── SECTION 2: CONFIGURE SELECTED TEMPLATE (Manual vs Automation) ── */}
      {selectedTemplate && (
        <Card className="p-4 border-indigo-200 bg-indigo-50/30 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
            <div>
              <span className="text-[10px] uppercase font-bold text-indigo-700 tracking-wider">
                Configuring Action Protocol ({studioMode.toUpperCase()} MODE)
              </span>
              <h3 className="text-sm font-bold text-slate-900 mt-0.5">
                {selectedTemplate.name} — <span className="font-normal text-slate-600">{selectedTemplate.description}</span>
              </h3>
            </div>

            {/* Governance Indicator */}
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border ${
                evaluatedPolicy.decision === 'AUTO_EXECUTE'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}>
                <FiShield className="h-3.5 w-3.5" />
                {evaluatedPolicy.decision === 'AUTO_EXECUTE' ? 'Policy Allowed (Direct)' : 'Requires Human Approval'}
              </span>
            </div>
          </div>

          {studioMode === 'manual' ? (
            /* MANUAL CONFIG CONTROLS */
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-1">
              {selectedTemplate.hasDiscount && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Concession Discount: <span className="text-indigo-600 font-bold">{configuredDiscount}%</span>
                  </label>
                  <input
                    type="range"
                    min="5"
                    max="25"
                    step="5"
                    value={configuredDiscount}
                    onChange={e => setConfiguredDiscount(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                  <span className="text-[10px] text-slate-500">Above 15% triggers mandatory supervisor approval.</span>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Follow-up Window</label>
                <select
                  value={followUpDays}
                  onChange={e => setFollowUpDays(Number(e.target.value))}
                  className="w-full text-xs border border-slate-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 bg-white"
                >
                  <option value={3}>3 Days (Urgent)</option>
                  <option value={7}>7 Days (Standard)</option>
                  <option value={14}>14 Days (Bi-weekly)</option>
                  <option value={30}>30 Days (Monthly)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Execution Notes</label>
                <input
                  type="text"
                  placeholder="e.g. Approved under RetentionIQ Campaign"
                  value={actionNotes}
                  onChange={e => setActionNotes(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 bg-white"
                />
              </div>
            </div>
          ) : (
            /* AUTOMATION MODE CONTROLS */
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs pt-1">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Trigger Event</label>
                <select
                  value={automationTrigger}
                  onChange={e => setAutomationTrigger(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 bg-white"
                >
                  <option value="RISK_THRESHOLD">High Risk Tier Detected (Score ≥ Threshold)</option>
                  <option value="NEW_RECOMMENDATION">New Recommendation Generated</option>
                  <option value="DRIFT_DETECTED">Model Drift / Health Anomaly</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Min Risk Score Gate: <span className="text-indigo-600 font-bold">{minRiskScore}%</span>
                </label>
                <input
                  type="range"
                  min="50"
                  max="95"
                  step="5"
                  value={minRiskScore}
                  onChange={e => setMinRiskScore(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Re-trigger Cooldown</label>
                <select
                  value={autoCooldownDays}
                  onChange={e => setAutoCooldownDays(Number(e.target.value))}
                  className="w-full text-xs border border-slate-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 bg-white"
                >
                  <option value={14}>14 Days Cooldown</option>
                  <option value={30}>30 Days Cooldown</option>
                  <option value={60}>60 Days Cooldown</option>
                </select>
              </div>

              <div className="md:col-span-3 flex justify-end">
                <Button
                  size="sm"
                  variant="primary"
                  icon={FiZap}
                  loading={isSavingRule}
                  onClick={handleSaveAutomationRule}
                >
                  Activate Automation Rule in Background Engine
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* ── SECTION 3: DATASET SELECTOR & EXISTING FILTERS (PRESERVED) ── */}
      <Card className="space-y-4 p-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="w-full sm:w-auto">
            <label className="block text-xs font-medium text-slate-500 mb-1">Active Dataset</label>
            <select
              className="form-select block w-full sm:w-80 rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
              value={selectedDataset}
              onChange={(e) => handleDatasetChange(e.target.value)}
            >
              <option value="">Select a dataset</option>
              {datasets.map(d => (
                <option key={d.id || d._id} value={d.id || d._id}>
                  {d.name || d.filename} ({d.retentionType || 'customer'})
                </option>
              ))}
            </select>
          </div>

          {selectedDataset && (
            <div className="flex items-center gap-2 sm:mt-5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadEntities(selectedDataset, 1)}
                icon={FiRefreshCw}
              >
                Refresh
              </Button>
            </div>
          )}
        </div>

        {/* Existing Risk & Priority Filters */}
        {selectedDataset && entities.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <FiFilter className="text-slate-400" />
              <select
                className="text-sm border-slate-300 rounded-md focus:border-primary-500 focus:ring-primary-500 py-1.5"
                value={filterRisk}
                onChange={(e) => { setFilterRisk(e.target.value); }}
              >
                <option value="">All Risk Tiers</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              <select
                className="text-sm border-slate-300 rounded-md focus:border-primary-500 focus:ring-primary-500 py-1.5"
                value={filterPriority}
                onChange={(e) => { setFilterPriority(e.target.value); }}
              >
                <option value="">All Priorities</option>
                <option value="critical">Critical Priority</option>
                <option value="high">High Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="low">Low Priority</option>
              </select>
              <Button variant="outline" size="sm" onClick={handleFilterChange}>Apply</Button>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <FiSearch className="text-slate-400" />
              <input
                type="text"
                placeholder={`Search ${entityLabel.toLowerCase()} ID or segment...`}
                className="text-sm border border-slate-300 rounded-md px-3 py-1.5 focus:outline-none focus:border-primary-500"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        )}
      </Card>

      {/* ── SECTION 4: ENTITY TABLE WITH SELECTION CHECKBOXES ── */}
      {loading ? (
        <Card className="p-12 flex justify-center">
          <LoadingSpinner size="lg" text="Loading retention entities..." />
        </Card>
      ) : filtered.length > 0 ? (
        <Card padding="p-0">
          {/* Action Execution Bar above Table */}
          <div className="px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={selectedCount === filtered.length ? clearEntitySelection : selectAllFiltered}
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-indigo-600"
              >
                {selectedCount > 0 && selectedCount === filtered.length ? (
                  <FiCheckSquare className="h-4 w-4 text-indigo-600" />
                ) : (
                  <FiSquare className="h-4 w-4 text-slate-400" />
                )}
                {selectedCount > 0 ? `${selectedCount} Selected` : 'Select All on Page'}
              </button>

              {selectedCount > 0 && (
                <button
                  type="button"
                  onClick={clearEntitySelection}
                  className="text-xs text-slate-400 hover:text-slate-600 underline"
                >
                  Clear Selection
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500">
                Showing {filtered.length} of {pagination.total} {entityLabel}s
              </span>

              {/* Action Trigger Button */}
              <Button
                variant="primary"
                size="sm"
                icon={FiArrowRight}
                disabled={selectedCount === 0 || !selectedTemplate}
                onClick={() => setReviewModalOpen(true)}
              >
                Review Selected Actions ({selectedCount})
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="w-10 px-4 py-3 text-left">
                    <span className="sr-only">Select</span>
                  </th>
                  {[entityLabel + ' ID', 'Risk Score', 'Risk Tier', 'Priority', 'Segment', 'Recommended Action', 'Action Status', ''].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-slate-200">
                {filtered.map((entity, idx) => {
                  const isChecked = !!selectedEntities[entity.entityId];
                  return (
                    <tr
                      key={entity.entityId || idx}
                      className={`hover:bg-indigo-50/20 transition-colors ${isChecked ? 'bg-indigo-50/40' : ''}`}
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            e.stopPropagation();
                            toggleSelectEntity(entity.entityId);
                          }}
                          className="h-4 w-4 text-indigo-600 focus:ring-indigo-500 border-slate-300 rounded cursor-pointer"
                        />
                      </td>
                      <td
                        className="px-4 py-3 cursor-pointer"
                        onClick={() => navigate(`/retention/entity/${selectedDataset}/${entity.entityId}`)}
                      >
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center">
                            <FiUser className="h-3.5 w-3.5 text-slate-500" />
                          </div>
                          <span className="text-sm font-medium text-slate-900">#{entity.entityId}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">{Math.round(entity.riskScore || 0)}</span>
                          <div className="w-16 bg-slate-200 rounded-full h-1.5">
                            <div
                              className={`h-1.5 rounded-full ${(entity.riskScore || 0) > 75 ? 'bg-red-500' : (entity.riskScore || 0) > 50 ? 'bg-orange-500' : 'bg-yellow-400'}`}
                              style={{ width: `${entity.riskScore || 0}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={RISK_BADGE_VARIANTS[entity.riskTier] || 'default'}>
                          {entity.riskTier}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-sm capitalize ${PRIORITY_COLORS[entity.priorityTier] || ''}`}>
                          {entity.priorityTier}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-600">
                        {entity.segmentLabel || 'General'}
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm text-slate-700 line-clamp-1 max-w-[220px]">
                          {entity.primaryRecommendation?.title || 'Review profile'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {entity.latestAction ? (
                          <Badge variant={entity.latestAction.status === 'retained' ? 'success' : 'default'}>
                            {entity.latestAction.status}
                          </Badge>
                        ) : (
                          <span className="text-xs text-slate-400">Ready</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => navigate(`/retention/entity/${selectedDataset}/${entity.entityId}`)}
                          className="text-slate-400 hover:text-indigo-600 p-1"
                        >
                          <FiChevronRight className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {pagination.pages > 1 && (
            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between">
              <span className="text-sm text-slate-500">Page {page} of {pagination.pages}</span>
              <div className="flex gap-2">
                <Button
                  variant="outline" size="sm"
                  disabled={page <= 1}
                  onClick={() => { const p = page - 1; setPage(p); loadEntities(selectedDataset, p); }}
                >Previous</Button>
                <Button
                  variant="outline" size="sm"
                  disabled={page >= pagination.pages}
                  onClick={() => { const p = page + 1; setPage(p); loadEntities(selectedDataset, p); }}
                >Next</Button>
              </div>
            </div>
          )}
        </Card>
      ) : selectedDataset ? (
        <Card className="text-center py-12 px-6">
          <div className="mx-auto w-16 h-16 bg-primary-50 rounded-full flex items-center justify-center text-primary-600 mb-4">
            <FiZap className="h-8 w-8" />
          </div>
          <h3 className="text-lg font-semibold text-slate-900">Retention Intelligence Ready</h3>
          <p className="mt-2 text-sm text-slate-500 max-w-md mx-auto">
            Click <strong>Run Retention Engine</strong> below to evaluate this dataset, identify high-risk {entityLabel.toLowerCase()}s, and generate personalized intervention plans.
          </p>
          <div className="mt-6">
            <Button
              onClick={handleGenerate}
              disabled={generating}
              icon={generating ? FiRefreshCw : FiPlay}
            >
              {generating ? 'Running Retention Engine...' : 'Run Retention Engine'}
            </Button>
          </div>
        </Card>
      ) : (
        <EmptyState
          title="Select a Dataset"
          description="Choose a dataset above to load the Retention Action Studio."
          icon={FiShield}
        />
      )}

      {/* ── SECTION 5: LIVE EXECUTION STATUS LOG ── */}
      {executionHistory.length > 0 && (
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide flex items-center gap-1.5">
              <FiClock className="text-indigo-600" /> Recent Studio Execution Log
            </h3>
            <button
              type="button"
              onClick={() => setExecutionHistory([])}
              className="text-xs text-slate-400 hover:text-slate-600"
            >
              Clear Log
            </button>
          </div>

          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {executionHistory.map((item, idx) => (
              <div
                key={idx}
                className="p-2.5 rounded-lg border border-slate-100 bg-slate-50/70 flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-slate-400">{item.timestamp}</span>
                  <span className="font-bold text-slate-800">#{item.entityId}</span>
                  <span className="text-slate-600">({item.template})</span>
                  <span className="text-slate-400">— {item.reason}</span>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  item.status === 'EXECUTED'
                    ? 'bg-emerald-100 text-emerald-800'
                    : item.status === 'PENDING_APPROVAL'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-red-100 text-red-800'
                }`}>
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ── MODAL 1: REVIEW & CONFIRM ACTIONS ── */}
      {reviewModalOpen && selectedTemplate && (
        <Modal
          isOpen={reviewModalOpen}
          onClose={() => setReviewModalOpen(false)}
          title={`Review & Authorize Action: ${selectedTemplate.name}`}
          size="lg"
        >
          <div className="space-y-4 text-xs">
            {/* Overview Card */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold">Action Template</span>
                <p className="font-bold text-slate-900 text-sm">{selectedTemplate.name}</p>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold">Target Cohort</span>
                <p className="font-bold text-indigo-700 text-sm">{selectedCount} {entityLabel}(s)</p>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold">Governance Gate</span>
                <p className={`font-semibold mt-0.5 ${evaluatedPolicy.decision === 'AUTO_EXECUTE' ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {evaluatedPolicy.decision}
                </p>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold">Follow-Up Schedule</span>
                <p className="font-medium text-slate-700 mt-0.5">+{followUpDays} Days</p>
              </div>
            </div>

            {/* Policy Notice */}
            <div className={`p-3 rounded-lg border text-xs ${
              evaluatedPolicy.decision === 'AUTO_EXECUTE'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}>
              <div className="flex items-start gap-2">
                <FiShield className="h-4 w-4 mt-0.5 flex-shrink-0" />
                <div>
                  <span className="font-bold">Governance Evaluation: </span>
                  {evaluatedPolicy.reason}
                </div>
              </div>
            </div>

            {/* Demo Safeguard Delivery Notification */}
            {selectedTemplate.hasEmail && (
              <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-900">Demo Dispatch Safeguard:</span>
                  <span className="font-mono text-indigo-700 font-bold text-xs">pj414942@gmail.com</span>
                </div>
                <p className="text-[11px] text-amber-700">
                  All generated outbound emails in this demonstration environment are routed strictly to the verified demo address. No real customer contact is triggered.
                </p>
              </div>
            )}

            {/* Message Preview (if communication template) */}
            {selectedTemplate.hasEmail && (
              <div className="space-y-2 border border-slate-200 rounded-lg p-3 bg-white">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700 uppercase text-[10px]">Message Preview</span>
                  <span className="text-slate-400 text-[10px]">Template defaults applied</span>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-0.5">Subject</label>
                  <input
                    type="text"
                    value={customSubject}
                    onChange={e => setCustomSubject(e.target.value)}
                    className="w-full text-xs border border-slate-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 font-medium"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-0.5">Message Body</label>
                  <textarea
                    rows={5}
                    value={customBody}
                    onChange={e => setCustomBody(e.target.value)}
                    className="w-full text-xs border border-slate-300 rounded p-2 focus:outline-none focus:border-indigo-500 font-sans"
                  />
                </div>
              </div>
            )}

            {/* Selected Entities Preview */}
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                Selected {entityLabel} IDs
              </span>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 bg-slate-50 rounded border border-slate-200">
                {Object.keys(selectedEntities).map(id => (
                  <span key={id} className="px-2 py-0.5 bg-white border border-slate-200 rounded text-slate-700 font-mono text-[11px]">
                    #{id}
                  </span>
                ))}
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setReviewModalOpen(false)}
                disabled={executing}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={FiCheck}
                loading={executing}
                onClick={handleExecuteActions}
              >
                {evaluatedPolicy.decision === 'HUMAN_APPROVAL'
                  ? `Submit ${selectedCount} Action(s) for Approval`
                  : `Execute ${selectedCount} Action(s) Now`}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── MODAL 2: CREATE CUSTOM TEMPLATE ── */}
      {customModalOpen && (
        <Modal
          isOpen={customModalOpen}
          onClose={() => setCustomModalOpen(false)}
          title={`Create Custom ${domain === 'employee' ? 'Employee' : 'Customer'} Recommendation Template`}
          size="md"
        >
          <form onSubmit={handleCreateCustomTemplate} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Template Name *</label>
              <input
                type="text"
                placeholder="e.g. VIP Concierge Upgrade"
                value={newTemplate.name}
                onChange={e => setNewTemplate({ ...newTemplate, name: e.target.value })}
                className="w-full text-xs border border-slate-300 rounded px-3 py-1.5 focus:outline-none focus:border-indigo-500"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={newTemplate.category}
                  onChange={e => setNewTemplate({ ...newTemplate, category: e.target.value })}
                  className="w-full text-xs border border-slate-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 bg-white"
                >
                  <option value="Commercial">Commercial</option>
                  <option value="Retention">Retention</option>
                  <option value="Outreach">Outreach</option>
                  <option value="Enablement">Enablement</option>
                  <option value="Operational">Operational</option>
                  <option value="Wellbeing">Wellbeing</option>
                  <option value="Growth">Growth</option>
                  <option value="HR Governance">HR Governance</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Action Type</label>
                <select
                  value={newTemplate.actionType}
                  onChange={e => setNewTemplate({ ...newTemplate, actionType: e.target.value })}
                  className="w-full text-xs border border-slate-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 bg-white"
                >
                  {domain === 'customer' ? (
                    <>
                      <option value="discount_offered">discount_offered</option>
                      <option value="renewal_sent">renewal_sent</option>
                      <option value="loyalty_reward">loyalty_reward</option>
                      <option value="support_escalation">support_escalation</option>
                      <option value="contacted">contacted</option>
                      <option value="plan_adjustment">plan_adjustment</option>
                      <option value="product_education">product_education</option>
                    </>
                  ) : (
                    <>
                      <option value="stay_interview">stay_interview</option>
                      <option value="workload_adjustment">workload_adjustment</option>
                      <option value="career_discussion">career_discussion</option>
                      <option value="compensation_review">compensation_review</option>
                      <option value="training_plan">training_plan</option>
                      <option value="flexible_work">flexible_work</option>
                      <option value="manager_meeting">manager_meeting</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Description</label>
              <textarea
                rows={2}
                placeholder="Explain the retention purpose and criteria..."
                value={newTemplate.description}
                onChange={e => setNewTemplate({ ...newTemplate, description: e.target.value })}
                className="w-full text-xs border border-slate-300 rounded p-2 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {domain === 'customer' && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="hasDiscountCheck"
                    checked={newTemplate.hasDiscount}
                    onChange={e => setNewTemplate({ ...newTemplate, hasDiscount: e.target.checked })}
                    className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                  />
                  <label htmlFor="hasDiscountCheck" className="text-xs font-semibold text-slate-700">
                    Includes Commercial Discount Parameter
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="hasEmailCheck"
                    checked={newTemplate.hasEmail}
                    onChange={e => setNewTemplate({ ...newTemplate, hasEmail: e.target.checked })}
                    className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                  />
                  <label htmlFor="hasEmailCheck" className="text-xs font-semibold text-slate-700">
                    Supports Outgoing Notification Email
                  </label>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
              <Button variant="outline" size="sm" onClick={() => setCustomModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" type="submit">
                Save Template
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
