import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Modal from '../../components/common/Modal';
import { automationService } from '../../services/automationService';
import { useToast } from '../../context/ToastContext';
import { formatDate } from '../../utils/helpers';
import {
  FiZap,
  FiSliders,
  FiShield,
  FiCheckCircle,
  FiAlertTriangle,
  FiPlus,
  FiInfo,
  FiArrowRight,
  FiClock,
  FiTrash2,
  FiPlay,
  FiActivity,
  FiCpu,
  FiRefreshCw
} from 'react-icons/fi';

const TRIGGER_OPTIONS = [
  { value: 'HIGH_RISK', label: 'High Risk Detected (riskScore >= threshold)' },
  { value: 'RISK_THRESHOLD_CROSSED', label: 'Risk Threshold Crossed (elevated from prior)' },
  { value: 'PIPELINE_COMPLETED', label: 'Pipeline Completed (new dataset analyzed)' },
  { value: 'SCHEDULED_SWEEP', label: 'Scheduled Sweep (periodic background scan)' },
  { value: 'RENEWAL_APPROACHING', label: 'Renewal Approaching (daysToRenewal <= 30)' },
  { value: 'STALE_RISK', label: 'Stale Risk (> 30 days since prediction)' },
  { value: 'DRIFT_DETECTED', label: 'Drift Detected (feature/model distribution shift)' }
];

const ACTION_OPTIONS = [
  { value: 'RETENTION_WORKFLOW', label: 'Standard Retention Workflow (XAI + Rec + Policy)' },
  { value: 'SEND_COMMUNICATION', label: 'Personalized Outreach Dispatch' },
  { value: 'PRIORITY_ESCALATION', label: 'Priority Escalation (Manager Review)' },
  { value: 'DISCOUNT_OFFER', label: 'Retention Incentive / Offer' },
  { value: 'WORKLOAD_REVIEW', label: 'Workload & Overtime Review (Employee)' },
  { value: 'STAY_INTERVIEW', label: 'Stay Interview Scheduling (Employee)' }
];

const AutomationPage = () => {
  const { addToast } = useToast();
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterDomain, setFilterDomain] = useState('all');

  // Create Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newRule, setNewRule] = useState({
    name: '',
    description: '',
    retentionType: 'customer',
    triggerType: 'HIGH_RISK',
    actionType: 'RETENTION_WORKFLOW',
    priority: 'high',
    cooldownDays: 7,
    requiresXAI: true,
    requiresAgent: false,
    conditions: [{ field: 'riskScore', operator: 'greaterThanOrEqual', value: '75', logicalOperator: 'AND' }]
  });

  // Test Modal State
  const [testRuleData, setTestRuleData] = useState(null);
  const [testContext, setTestContext] = useState({ riskScore: 82, tenure: 6, monthlyCharges: 85 });
  const [testResult, setTestResult] = useState(null);
  const [isTesting, setIsTesting] = useState(false);

  // Sweep Trigger State
  const [isSweeping, setIsSweeping] = useState(false);

  const fetchRules = async () => {
    setLoading(true);
    try {
      const params = {};
      if (filterDomain !== 'all') {
        params.retentionType = filterDomain;
      }
      const res = await automationService.getRules(params);
      if (res?.data?.success) {
        setRules(res.data.data || []);
      }
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to load automation rules', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRules();
  }, [filterDomain]);

  const handleToggle = async (ruleId) => {
    try {
      const res = await automationService.toggleRule(ruleId);
      if (res?.data?.success) {
        addToast(res.data.data.message || 'Rule status updated', 'success');
        fetchRules();
      }
    } catch (err) {
      addToast('Failed to toggle rule', 'error');
    }
  };

  const handleDelete = async (ruleId) => {
    if (!window.confirm('Are you sure you want to delete this automation rule?')) return;
    try {
      const res = await automationService.deleteRule(ruleId);
      if (res?.data?.success) {
        addToast('Rule deleted successfully', 'success');
        fetchRules();
      }
    } catch (err) {
      addToast('Failed to delete rule', 'error');
    }
  };

  const handleAddCondition = () => {
    setNewRule(prev => ({
      ...prev,
      conditions: [...prev.conditions, { field: '', operator: 'greaterThanOrEqual', value: '', logicalOperator: 'AND' }]
    }));
  };

  const handleRemoveCondition = (index) => {
    setNewRule(prev => ({
      ...prev,
      conditions: prev.conditions.filter((_, idx) => idx !== index)
    }));
  };

  const handleConditionChange = (index, field, value) => {
    setNewRule(prev => {
      const updated = [...prev.conditions];
      updated[index] = { ...updated[index], [field]: value };
      return { ...prev, conditions: updated };
    });
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!newRule.name.trim()) {
      addToast('Rule name is required', 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await automationService.createRule(newRule);
      if (res?.data?.success) {
        addToast('Automation rule created successfully', 'success');
        setIsCreateOpen(false);
        fetchRules();
      }
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to create automation rule', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRunTest = async () => {
    if (!testRuleData) return;
    setIsTesting(true);
    try {
      const res = await automationService.testRule(testRuleData._id, { sampleEntityData: testContext });
      if (res?.data?.success) {
        setTestResult(res.data.data);
      }
    } catch (err) {
      addToast('Failed to evaluate rule test', 'error');
    } finally {
      setIsTesting(false);
    }
  };

  const handleTriggerSweep = async () => {
    setIsSweeping(true);
    try {
      const res = await automationService.triggerSweep({ sweepType: 'all' });
      if (res?.data?.success) {
        addToast(res.data.message || 'Background sweep initiated', 'success');
      }
    } catch (err) {
      addToast('Failed to trigger sweep', 'error');
    } finally {
      setIsSweeping(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Retention Automation Rules</h1>
          <p className="text-slate-500 mt-1">
            Configure autonomous background triggers, policy gates, and retention workflows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" icon={FiRefreshCw} onClick={handleTriggerSweep} isLoading={isSweeping}>
            Run Sweep Now
          </Button>
          <Link to="/retention/automation/activity">
            <Button variant="outline" icon={FiActivity}>
              Execution Activity
            </Button>
          </Link>
          <Button variant="primary" icon={FiPlus} onClick={() => setIsCreateOpen(true)}>
            Create Rule
          </Button>
        </div>
      </div>

      {/* Info Banner */}
      <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4 flex items-start gap-3">
        <FiInfo className="h-5 w-5 text-indigo-600 mt-0.5 shrink-0" />
        <div className="text-sm text-indigo-900">
          <span className="font-semibold">Autonomous Retention Loop Active:</span> All enabled rules are
          automatically evaluated in the background on pipeline completion, risk detection, and periodic scheduler sweeps.
          Actions exceeding governance limits route to human approval via the PolicyDecisionEngine.
        </div>
      </div>

      {/* Domain Filter */}
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold uppercase text-slate-400 mr-2">Scope:</span>
        {['all', 'customer', 'employee'].map((d) => (
          <button
            key={d}
            onClick={() => setFilterDomain(d)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
              filterDomain === d
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {d === 'all' ? 'All Rules' : `${d} Retention`}
          </button>
        ))}
      </div>

      {/* Rules List */}
      <Card
        title="Configured Automation Rules"
        subtitle={`${rules.length} rules active in organization`}
        padding="p-0"
      >
        {loading ? (
          <div className="py-16 flex justify-center">
            <LoadingSpinner size="lg" text="Loading automation rules..." />
          </div>
        ) : rules.length === 0 ? (
          <div className="py-16 text-center">
            <FiSliders className="h-10 w-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-slate-800">No automation rules configured</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">
              Create your first automation rule to automatically triage high-risk customers or employees.
            </p>
            <Button variant="primary" icon={FiPlus} onClick={() => setIsCreateOpen(true)}>
              Create First Rule
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {rules.map((rule) => (
              <div
                key={rule._id}
                className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/50 transition-colors"
              >
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{rule.name}</h3>
                    <Badge variant={rule.retentionType === 'employee' ? 'purple' : rule.retentionType === 'customer' ? 'info' : 'neutral'} size="sm">
                      {rule.retentionType.toUpperCase()}
                    </Badge>
                    <Badge variant={rule.priority === 'critical' ? 'danger' : rule.priority === 'high' ? 'warning' : 'neutral'} size="sm">
                      {rule.priority.toUpperCase()}
                    </Badge>
                    {rule.enabled ? (
                      <Badge variant="success" size="sm">ACTIVE</Badge>
                    ) : (
                      <Badge variant="neutral" size="sm">DISABLED</Badge>
                    )}
                  </div>

                  {rule.description && (
                    <p className="text-xs text-slate-500">{rule.description}</p>
                  )}

                  {/* Conditions & Trigger Summary */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 pt-1">
                    <span className="font-semibold text-slate-700">Trigger:</span>
                    <span className="font-mono bg-slate-100 px-2 py-0.5 rounded text-slate-800">
                      {rule.triggerType}
                    </span>
                    <FiArrowRight className="h-3 w-3 text-slate-400" />
                    <span className="font-semibold text-slate-700">Conditions:</span>
                    {(rule.conditions || []).map((c, i) => (
                      <span key={i} className="font-mono bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-100">
                        {c.field} {c.operator} {String(c.value)}
                      </span>
                    ))}
                  </div>

                  {/* Badges row */}
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 pt-1">
                    <span>Cooldown: <strong className="text-slate-700">{rule.cooldownDays}d</strong></span>
                    <span>·</span>
                    <span>Executions: <strong className="text-slate-700">{rule.executionCount || 0}</strong></span>
                    <span>·</span>
                    <span>Requires XAI: <strong className="text-slate-700">{rule.requiresXAI ? 'Yes' : 'No'}</strong></span>
                    <span>·</span>
                    <span>Requires Agent: <strong className="text-slate-700">{rule.requiresAgent ? 'Yes' : 'No'}</strong></span>
                    {rule.lastExecutedAt && (
                      <>
                        <span>·</span>
                        <span>Last Executed: <strong className="text-slate-700">{formatDate(rule.lastExecutedAt)}</strong></span>
                      </>
                    )}
                  </div>
                </div>

                {/* Right Action Controls */}
                <div className="flex items-center gap-3 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    icon={FiPlay}
                    onClick={() => {
                      setTestRuleData(rule);
                      setTestResult(null);
                    }}
                  >
                    Test Rule
                  </Button>
                  <Button
                    variant={rule.enabled ? 'outline' : 'primary'}
                    size="sm"
                    onClick={() => handleToggle(rule._id)}
                  >
                    {rule.enabled ? 'Disable' : 'Enable'}
                  </Button>
                  <button
                    onClick={() => handleDelete(rule._id)}
                    className="p-2 text-slate-400 hover:text-red-600 rounded-lg transition-colors"
                    title="Delete rule"
                  >
                    <FiTrash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Create Rule Modal */}
      {isCreateOpen && (
        <Modal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          title="Create Automation Rule"
          size="lg"
        >
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rule Name</label>
              <input
                type="text"
                value={newRule.name}
                onChange={(e) => setNewRule({ ...newRule, name: e.target.value })}
                placeholder="e.g., High Risk Customer Escalation"
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:ring-primary-500 focus:border-primary-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
              <input
                type="text"
                value={newRule.description}
                onChange={(e) => setNewRule({ ...newRule, description: e.target.value })}
                placeholder="Briefly describe what this rule achieves"
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Retention Domain</label>
                <select
                  value={newRule.retentionType}
                  onChange={(e) => setNewRule({ ...newRule, retentionType: e.target.value })}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
                >
                  <option value="customer">Customer Retention</option>
                  <option value="employee">Employee Retention (HR Auth)</option>
                  <option value="all">All Domains</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Trigger Event</label>
                <select
                  value={newRule.triggerType}
                  onChange={(e) => setNewRule({ ...newRule, triggerType: e.target.value })}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
                >
                  {TRIGGER_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Conditions Builder */}
            <div className="border border-slate-200 rounded-lg p-3 space-y-3 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">Evaluation Conditions</span>
                <button
                  type="button"
                  onClick={handleAddCondition}
                  className="text-xs font-semibold text-primary-600 hover:text-primary-800 flex items-center gap-1"
                >
                  <FiPlus className="h-3 w-3" /> Add Condition
                </button>
              </div>

              {newRule.conditions.map((cond, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={cond.field}
                    onChange={(e) => handleConditionChange(idx, 'field', e.target.value)}
                    placeholder="field (e.g. riskScore)"
                    className="w-1/3 text-xs border border-slate-300 rounded px-2 py-1.5 bg-white"
                    required
                  />
                  <select
                    value={cond.operator}
                    onChange={(e) => handleConditionChange(idx, 'operator', e.target.value)}
                    className="w-1/3 text-xs border border-slate-300 rounded px-2 py-1.5 bg-white"
                  >
                    <option value="greaterThanOrEqual">&gt;=</option>
                    <option value="greaterThan">&gt;</option>
                    <option value="equals">==</option>
                    <option value="lessThanOrEqual">&lt;=</option>
                    <option value="lessThan">&lt;</option>
                    <option value="contains">contains</option>
                    <option value="in">in</option>
                    <option value="exists">exists</option>
                  </select>
                  <input
                    type="text"
                    value={cond.value}
                    onChange={(e) => handleConditionChange(idx, 'value', e.target.value)}
                    placeholder="value (e.g. 75)"
                    className="w-1/3 text-xs border border-slate-300 rounded px-2 py-1.5 bg-white"
                  />
                  {newRule.conditions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveCondition(idx)}
                      className="p-1 text-slate-400 hover:text-red-500"
                    >
                      <FiTrash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Action Type</label>
                <select
                  value={newRule.actionType}
                  onChange={(e) => setNewRule({ ...newRule, actionType: e.target.value })}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
                >
                  {ACTION_OPTIONS.map((a) => (
                    <option key={a.value} value={a.value}>{a.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Priority Tier</label>
                <select
                  value={newRule.priority}
                  onChange={(e) => setNewRule({ ...newRule, priority: e.target.value })}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Cooldown (Days)</label>
                <input
                  type="number"
                  min="0"
                  value={newRule.cooldownDays}
                  onChange={(e) => setNewRule({ ...newRule, cooldownDays: Number(e.target.value) })}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
                />
              </div>

              <div className="flex items-center gap-2 pt-5">
                <input
                  type="checkbox"
                  id="requiresXAI"
                  checked={newRule.requiresXAI}
                  onChange={(e) => setNewRule({ ...newRule, requiresXAI: e.target.checked })}
                  className="h-4 w-4 text-primary-600 rounded"
                />
                <label htmlFor="requiresXAI" className="text-xs text-slate-700 font-medium cursor-pointer">
                  Requires XAI (SHAP)
                </label>
              </div>

              <div className="flex items-center gap-2 pt-5">
                <input
                  type="checkbox"
                  id="requiresAgent"
                  checked={newRule.requiresAgent}
                  onChange={(e) => setNewRule({ ...newRule, requiresAgent: e.target.checked })}
                  className="h-4 w-4 text-primary-600 rounded"
                />
                <label htmlFor="requiresAgent" className="text-xs text-slate-700 font-medium cursor-pointer">
                  Invoke Controlled Agent
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
              <Button variant="outline" type="button" onClick={() => setIsCreateOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit" isLoading={isSubmitting}>
                Save Rule
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Dry-Run Test Rule Modal */}
      {testRuleData && (
        <Modal
          isOpen={Boolean(testRuleData)}
          onClose={() => setTestRuleData(null)}
          title={`Test Rule: ${testRuleData.name}`}
          size="md"
        >
          <div className="space-y-4">
            <p className="text-xs text-slate-500">
              Simulate rule evaluation against sample entity variables without dispatching any real actions.
            </p>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Risk Score</label>
                <input
                  type="number"
                  value={testContext.riskScore}
                  onChange={(e) => setTestContext({ ...testContext, riskScore: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Monthly Charges ($)</label>
                <input
                  type="number"
                  value={testContext.monthlyCharges}
                  onChange={(e) => setTestContext({ ...testContext, monthlyCharges: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="primary" size="sm" onClick={handleRunTest} isLoading={isTesting}>
                Evaluate Rule
              </Button>
            </div>

            {testResult && (
              <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">Evaluation Outcome:</span>
                  <Badge variant={testResult.matched ? 'success' : 'danger'}>
                    {testResult.matched ? 'CONDITIONS MATCHED' : 'NO MATCH'}
                  </Badge>
                </div>

                <div className="space-y-1">
                  <span className="text-slate-500 font-semibold block">Condition Results:</span>
                  {(testResult.conditionResults || []).map((cr, idx) => (
                    <div key={idx} className="flex justify-between items-center text-[11px]">
                      <span>{cr.field} {cr.operator} {String(cr.expectedValue)} (Actual: {String(cr.actualValue)})</span>
                      <span className={cr.passed ? 'text-green-600 font-bold' : 'text-red-500 font-bold'}>
                        {cr.passed ? '✓' : '✗'}
                      </span>
                    </div>
                  ))}
                </div>

                {testResult.hypotheticalOutcome && (
                  <div className="p-3 bg-white rounded border border-slate-200 space-y-1">
                    <span className="font-bold text-slate-800 block">Hypothetical Workflow:</span>
                    <p><span className="text-slate-400">Policy Decision:</span> <strong className="text-slate-700">{testResult.hypotheticalOutcome.policyDecision}</strong></p>
                    <p><span className="text-slate-400">Human Approval:</span> <strong className="text-slate-700">{testResult.hypotheticalOutcome.requiresHumanApproval ? 'Required' : 'Auto-Permitted'}</strong></p>
                    <p><span className="text-slate-400">Policy Reason:</span> {testResult.hypotheticalOutcome.policyReason}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};

export default AutomationPage;
