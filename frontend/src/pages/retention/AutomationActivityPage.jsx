import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { automationService } from '../../services/automationService';
import { useToast } from '../../context/ToastContext';
import { formatDate, truncateText } from '../../utils/helpers';
import {
  FiZap,
  FiFilter,
  FiClock,
  FiCheckCircle,
  FiAlertTriangle,
  FiShield,
  FiCpu,
  FiX,
  FiArrowRight,
  FiRefreshCw,
  FiSliders,
  FiChevronRight,
  FiExternalLink,
  FiAward
} from 'react-icons/fi';

const STATUS_FILTERS = [
  'ALL',
  'EXECUTED',
  'AWAITING_APPROVAL',
  'DRAFTED',
  'RUNNING_WORKFLOW',
  'BLOCKED',
  'COOLDOWN',
  'FAILED'
];

const ExecutionStatusBadge = ({ status }) => {
  switch (status) {
    case 'EXECUTED':
      return <Badge variant="success">EXECUTED</Badge>;
    case 'AWAITING_APPROVAL':
      return <Badge variant="warning">AWAITING APPROVAL</Badge>;
    case 'DRAFTED':
      return <Badge variant="info">DRAFTED</Badge>;
    case 'RUNNING_WORKFLOW':
    case 'QUEUED':
    case 'EVALUATING':
      return <Badge variant="purple">RUNNING</Badge>;
    case 'BLOCKED':
      return <Badge variant="danger">BLOCKED</Badge>;
    case 'COOLDOWN':
      return <Badge variant="neutral">COOLDOWN</Badge>;
    case 'FAILED':
      return <Badge variant="danger">FAILED</Badge>;
    default:
      return <Badge variant="neutral">{status}</Badge>;
  }
};

const AutomationActivityPage = () => {
  const { addToast } = useToast();
  const [executions, setExecutions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedExecution, setSelectedExecution] = useState(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [total, setTotal] = useState(0);

  const fetchExecutions = async () => {
    setLoading(true);
    try {
      const params = {};
      if (statusFilter !== 'ALL') {
        params.status = statusFilter;
      }
      const res = await automationService.getExecutions(params);
      if (res?.data?.success) {
        setExecutions(res.data.data || []);
        setTotal(res.data.total || 0);
      }
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to load execution activity', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExecutions();
  }, [statusFilter]);

  const handleOpenDrawer = async (executionId) => {
    setDrawerLoading(true);
    try {
      const res = await automationService.getExecutionById(executionId);
      if (res?.data?.success) {
        setSelectedExecution(res.data.data);
      }
    } catch (err) {
      addToast('Failed to load execution details', 'error');
    } finally {
      setDrawerLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Link to="/retention/automation" className="text-slate-400 hover:text-slate-600 text-sm font-medium">
              Automation Rules
            </Link>
            <FiChevronRight className="h-4 w-4 text-slate-400" />
            <span className="text-slate-900 text-sm font-semibold">Activity &amp; Decision Logs</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">Automation Execution Activity</h1>
          <p className="text-slate-500 mt-1">
            Real-time auditable ledger of all background triggers, evaluated rules, and retention actions.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="outline" icon={FiRefreshCw} onClick={fetchExecutions} isLoading={loading}>
            Refresh
          </Button>
          <Link to="/retention/automation">
            <Button variant="primary" icon={FiSliders}>
              Manage Rules
            </Button>
          </Link>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-400 uppercase mr-1">Status:</span>
        {STATUS_FILTERS.map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              statusFilter === st
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {st.replace('_', ' ')}
          </button>
        ))}
        <span className="text-xs text-slate-400 ml-auto">Total: {total} executions</span>
      </div>

      {/* Executions Table */}
      <Card padding="p-0">
        {loading ? (
          <div className="py-16 flex justify-center">
            <LoadingSpinner size="lg" text="Loading execution logs..." />
          </div>
        ) : executions.length === 0 ? (
          <div className="py-16 text-center">
            <FiClock className="h-10 w-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-slate-800">No automation activity found</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
              {statusFilter === 'ALL'
                ? 'No automation executions have run yet. Trigger a dataset pipeline or wait for scheduled sweeps.'
                : `No executions matched the '${statusFilter}' filter.`}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-6 py-3">Entity</th>
                  <th className="px-6 py-3">Rule Name</th>
                  <th className="px-6 py-3">Trigger</th>
                  <th className="px-6 py-3">Risk Score</th>
                  <th className="px-6 py-3">Policy Decision</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3">Executed At</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-slate-100 text-sm">
                {executions.map((exec) => (
                  <tr key={exec._id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap font-medium text-slate-900">
                      {exec.entityId}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-slate-700">
                      {exec.automationRuleId?.name || 'Rule'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                        {exec.triggerType}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {exec.riskScore !== undefined ? (
                        <span className={`font-semibold ${exec.riskScore >= 80 ? 'text-red-600' : exec.riskScore >= 60 ? 'text-orange-500' : 'text-slate-700'}`}>
                          {exec.riskScore}%
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {exec.policyDecision ? (
                        <span className="text-xs font-medium text-slate-800">
                          {exec.policyDecision}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <ExecutionStatusBadge status={exec.status} />
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-xs text-slate-500">
                      {formatDate(exec.createdAt)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-xs">
                      <button
                        onClick={() => handleOpenDrawer(exec._id)}
                        className="text-primary-600 hover:text-primary-800 font-semibold inline-flex items-center gap-1"
                      >
                        Inspect Trace <FiArrowRight className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Slide-Over Execution Detail Drawer */}
      {selectedExecution && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/50 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-2xl bg-white h-full shadow-2xl overflow-y-auto flex flex-col">
            {/* Drawer Header */}
            <div className="p-6 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-blue-400">ID: {selectedExecution._id}</span>
                  <ExecutionStatusBadge status={selectedExecution.status} />
                </div>
                <h2 className="text-lg font-bold text-white mt-1">
                  Automation Decision Trace
                </h2>
                <p className="text-xs text-slate-400">
                  Target Entity: {selectedExecution.entityId} · Domain: {selectedExecution.retentionType?.toUpperCase()}
                </p>
              </div>
              <button
                onClick={() => setSelectedExecution(null)}
                className="p-2 text-slate-400 hover:text-white rounded-lg transition-colors"
              >
                <FiX className="h-6 w-6" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="p-6 space-y-6 flex-1">
              {/* Step 1: Trigger & Rule Context */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <FiZap className="h-4 w-4 text-amber-500" /> 1. Trigger Event &amp; Rule
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                  <div>
                    <span className="text-slate-400 block">Trigger:</span>
                    <span className="font-mono font-semibold text-slate-800">{selectedExecution.triggerType}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Automation Rule:</span>
                    <span className="font-semibold text-slate-800">{selectedExecution.automationRuleId?.name || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Started:</span>
                    <span className="text-slate-700">{formatDate(selectedExecution.startedAt)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Duration:</span>
                    <span className="text-slate-700">{selectedExecution.durationMs ? `${selectedExecution.durationMs}ms` : '—'}</span>
                  </div>
                </div>
                {selectedExecution.skipReason && (
                  <div className="p-2 bg-amber-50 border border-amber-200 rounded text-xs text-amber-800">
                    <span className="font-semibold">Reason:</span> {selectedExecution.skipReason}
                  </div>
                )}
                {selectedExecution.error && (
                  <div className="p-2 bg-red-50 border border-red-200 rounded text-xs text-red-800">
                    <span className="font-semibold">Error:</span> {selectedExecution.error}
                  </div>
                )}
              </div>

              {/* Step 2: Matched Conditions */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <FiCheckCircle className="h-4 w-4 text-emerald-500" /> 2. Condition Evaluation Breakdown
                </div>
                {(selectedExecution.matchedConditions || []).length === 0 ? (
                  <p className="text-xs text-slate-500">Default criteria satisfied (no custom conditions specified).</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {selectedExecution.matchedConditions.map((cond, idx) => (
                      <div key={idx} className="py-2 flex items-center justify-between">
                        <div>
                          <span className="font-mono text-slate-700 font-semibold">{cond.field}</span>{' '}
                          <span className="text-slate-500">{cond.operator}</span>{' '}
                          <span className="font-mono bg-slate-100 px-1 rounded">{String(cond.expectedValue)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400">Actual: {cond.actualValue !== null ? String(cond.actualValue) : 'null'}</span>
                          <Badge variant={cond.passed ? 'success' : 'danger'} size="sm">
                            {cond.passed ? 'PASSED' : 'FAILED'}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Step 3: Recommendation Details */}
              {selectedExecution.recommendationId && (
                <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <FiSliders className="h-4 w-4 text-indigo-500" /> 3. Synthesized Recommendation
                  </div>
                  <div className="text-xs text-slate-700 space-y-1">
                    <p><span className="text-slate-400">Strategy:</span> <span className="font-semibold">{selectedExecution.recommendationId?.primaryRecommendation?.type || 'RETENTION'}</span></p>
                    <p><span className="text-slate-400">Action:</span> {selectedExecution.recommendationId?.primaryRecommendation?.action}</p>
                    <p className="text-slate-500 italic mt-1">{selectedExecution.recommendationId?.primaryRecommendation?.description}</p>
                  </div>
                </div>
              )}

              {/* Step 4: Agent Activity Link */}
              {selectedExecution.agentRunId && (
                <div className="border border-purple-200 bg-purple-50/50 rounded-xl p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-purple-100 rounded-lg text-purple-600">
                      <FiCpu className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Controlled Agent Invoked</p>
                      <p className="text-xs text-slate-500">Autonomous investigation trace logged</p>
                    </div>
                  </div>
                  <Link
                    to="/retention/agent"
                    className="text-xs font-semibold text-purple-700 hover:text-purple-900 flex items-center gap-1"
                  >
                    Open Agent Trace <FiExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              )}

              {/* Step 5: Policy Decision & Approval Gate */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <FiShield className="h-4 w-4 text-blue-600" /> 4. Policy Decision Gate
                  </div>
                  <Badge
                    variant={
                      selectedExecution.policyDecision === 'AUTO_EXECUTE'
                        ? 'success'
                        : selectedExecution.policyDecision === 'HUMAN_APPROVAL'
                        ? 'warning'
                        : selectedExecution.policyDecision === 'BLOCKED'
                        ? 'danger'
                        : 'info'
                    }
                  >
                    {selectedExecution.policyDecision || 'EVALUATED'}
                  </Badge>
                </div>
                <p className="text-xs text-slate-600">
                  {selectedExecution.policyReason || 'Evaluated against centralized PolicyDecisionEngine.'}
                </p>

                {selectedExecution.approvalRequestId && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-amber-900 block">Approval Request Active</span>
                      <span className="text-[11px] text-amber-700">Requires manager/HR authorization</span>
                    </div>
                    <Link
                      to="/retention/approvals"
                      className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded text-xs font-semibold transition-colors flex items-center gap-1"
                    >
                      Review Approval <FiArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                )}
              </div>

              {/* Step 5: Retention Action Execution */}
              {selectedExecution.actionId && (
                <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <FiZap className="h-4 w-4 text-emerald-600" /> 5. Action Dispatched
                    </div>
                    <Badge variant="success">EXECUTED</Badge>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-100 rounded-lg text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Action ID:</span>
                      <span className="font-mono text-slate-800">{selectedExecution.actionId}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">State:</span>
                      <span className="font-semibold text-emerald-700 uppercase">{selectedExecution.actionState || 'executed'}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Step 6: Intervention Outcome & Economic ROI */}
              <div className="border border-emerald-200 bg-emerald-50/40 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                    <FiAward className="h-4 w-4 text-emerald-600" /> 6. Closed-Loop Outcome &amp; ROI
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                    Outcome Tracking
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  {selectedExecution.interventionOutcomeId ? (
                    <span>Outcome tracking active. Linked outcome record: <span className="font-mono text-slate-800">{selectedExecution.interventionOutcomeId}</span></span>
                  ) : (
                    <span>Intervention outcome initiated post-execution. Monitored through configurable observation windows.</span>
                  )}
                </p>
                <div className="pt-1">
                  <Link
                    to="/retention/outcomes"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-900"
                  >
                    View in Outcomes &amp; ROI Hub <FiArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <Button variant="outline" size="sm" onClick={() => setSelectedExecution(null)}>
                Close Trace
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AutomationActivityPage;
