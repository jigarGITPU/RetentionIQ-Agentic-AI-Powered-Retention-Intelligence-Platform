import React, { useState, useEffect } from 'react';
import {
  FiCompass, FiRefreshCw, FiPlusCircle, FiPlay, FiPause, FiCheckCircle,
  FiXCircle, FiAlertTriangle, FiBarChart2, FiShield, FiClock, FiInfo
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import StatsCard from '../../components/common/StatsCard';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Modal from '../../components/common/Modal';
import { useToast } from '../../context/ToastContext';
import intelligenceService from '../../services/intelligenceService';

const ExperimentStatusBadge = ({ status }) => {
  const map = {
    DRAFT:            { variant: 'neutral', label: 'Draft' },
    PENDING_APPROVAL: { variant: 'warning', label: 'Pending Approval' },
    APPROVED:         { variant: 'info',    label: 'Approved' },
    RUNNING:          { variant: 'success', label: 'Running' },
    PAUSED:           { variant: 'warning', label: 'Paused' },
    COMPLETED:        { variant: 'success', label: 'Completed' },
    CANCELLED:        { variant: 'danger',  label: 'Cancelled' },
    ANALYZING:        { variant: 'info',    label: 'Analyzing' },
  };
  const conf = map[status] || { variant: 'neutral', label: status };
  return <Badge variant={conf.variant} size="sm">{conf.label}</Badge>;
};

const ExperimentsPage = () => {
  const [experiments, setExperiments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');

  // Create modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    retentionType: 'customer',
    objective: '',
    hypothesis: '',
    controlStrategy: { type: 'standard_email', title: 'Standard Email' },
    candidateStrategy: { type: 'phone_call', title: 'Phone Outreach' },
    allocationPercentage: 50,
    minimumSampleSize: 30
  });
  const [creating, setCreating] = useState(false);
  const [actioning, setActioning] = useState(null);

  const { addToast } = useToast();

  const loadData = async () => {
    try {
      setLoading(true);
      const params = {};
      if (statusFilter) params.status = statusFilter;
      const res = await intelligenceService.getExperiments(params);
      setExperiments(res.data?.data || []);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to load experiments', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { loadData(); }, [statusFilter]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const handleAction = async (action, experimentId) => {
    try {
      setActioning(`${action}-${experimentId}`);
      const actionFns = {
        submit: () => intelligenceService.submitExperimentForApproval(experimentId),
        approve: () => intelligenceService.approveExperiment(experimentId),
        start: () => intelligenceService.startExperiment(experimentId),
        pause: () => intelligenceService.pauseExperiment(experimentId),
        complete: () => intelligenceService.completeExperiment(experimentId),
        refresh: () => intelligenceService.refreshExperimentMetrics(experimentId),
      };
      await actionFns[action]();
      addToast(`Experiment ${action} action completed.`, 'success');
      loadData();
    } catch (err) {
      addToast(err.response?.data?.message || `Action ${action} failed`, 'error');
    } finally {
      setActioning(null);
    }
  };

  const handleCreate = async () => {
    if (!createForm.name || !createForm.objective) {
      addToast('Name and objective are required.', 'warning');
      return;
    }
    try {
      setCreating(true);
      await intelligenceService.createExperiment(createForm);
      addToast('Experiment created in DRAFT status.', 'success');
      setShowCreateModal(false);
      loadData();
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to create experiment', 'error');
    } finally {
      setCreating(false);
    }
  };

  const runningCount = experiments.filter(e => e.status === 'RUNNING').length;
  const pendingCount = experiments.filter(e => e.status === 'PENDING_APPROVAL').length;
  const completedCount = experiments.filter(e => e.status === 'COMPLETED').length;

  const getAvailableActions = (status) => {
    if (status === 'DRAFT') return ['submit'];
    if (status === 'PENDING_APPROVAL') return ['approve'];
    if (status === 'APPROVED') return ['start'];
    if (status === 'RUNNING') return ['pause', 'complete', 'refresh'];
    if (status === 'PAUSED') return ['start', 'complete'];
    return [];
  };

  const actionLabels = {
    submit: { label: 'Submit for Approval', icon: <FiInfo />, variant: 'outline' },
    approve: { label: 'Approve', icon: <FiCheckCircle />, variant: 'primary' },
    start: { label: 'Start', icon: <FiPlay />, variant: 'success' },
    pause: { label: 'Pause', icon: <FiPause />, variant: 'warning' },
    complete: { label: 'Complete', icon: <FiCheckCircle />, variant: 'outline' },
    refresh: { label: 'Refresh Metrics', icon: <FiRefreshCw />, variant: 'outline' },
  };

  const ObservedDiffCell = ({ metrics }) => {
    if (!metrics) return <span className="text-slate-400">—</span>;
    if (!metrics.sampleSizeMet) return <span className="text-xs text-amber-600 font-medium">Insufficient sample</span>;
    if (metrics.observedDifference == null) return <span className="text-slate-400">—</span>;
    const val = metrics.observedDifference;
    const color = val > 0 ? 'text-emerald-600' : val < 0 ? 'text-rose-600' : 'text-slate-600';
    return (
      <span className={`font-semibold text-sm ${color}`}>
        {val > 0 ? '+' : ''}{val}%
        {metrics.isStatisticallySignificant
          ? <span className="ml-1 text-xs text-emerald-600 font-bold">(z-sig)</span>
          : <span className="ml-1 text-xs text-slate-400">(not sig)</span>}
      </span>
    );
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
              <FiCompass className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Retention Experiments
            </h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Controlled A/B experimentation framework. Deterministic entity assignment via stable SHA-256 hashing.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={refreshing}
            icon={FiRefreshCw}
          >
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowCreateModal(true)}
            icon={FiPlusCircle}
          >
            New Experiment
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatsCard title="Running" value={runningCount} icon={<FiPlay />} color="success" subtitle="Active" />
        <StatsCard title="Pending Approval" value={pendingCount} icon={<FiClock />} color="warning" subtitle="Awaiting sign-off" />
        <StatsCard title="Completed" value={completedCount} icon={<FiBarChart2 />} color="info" subtitle="Results available" />
      </div>

      {/* Governance Notice */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 text-sm text-indigo-950 flex items-start gap-3 shadow-xs">
        <FiShield className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <strong className="font-semibold text-indigo-950">Experimentation Governance:</strong> Experiments are strictly separated from production retention policies.
          Employee retention experiments require HR administrator approval.
          All metrics are factual observed differences — not causal claims. Statistical significance uses two-proportion z-test (α=0.05).
        </div>
      </div>

      {/* Filter */}
      <div className="flex gap-2 flex-wrap items-center">
        {['', 'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'RUNNING', 'PAUSED', 'COMPLETED', 'CANCELLED'].map(s => (
          <button
            key={s || 'all'}
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
              statusFilter === s
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {s || 'All'}
          </button>
        ))}
      </div>

      {/* Experiments List */}
      {loading ? (
        <div className="py-16 flex justify-center">
          <LoadingSpinner text="Loading experiments…" />
        </div>
      ) : experiments.length === 0 ? (
        <Card className="p-8">
          <div className="text-center py-8 text-slate-500 space-y-2">
            <FiCompass className="w-12 h-12 mx-auto mb-2 text-indigo-400" />
            <p className="font-semibold text-slate-800">No experiments found.</p>
            <p className="text-sm text-slate-400">Click "New Experiment" to create your first A/B retention experiment.</p>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {experiments.map(exp => (
            <Card key={exp._id} className="p-5 hover:shadow-md transition-shadow">
              <div className="flex flex-col md:flex-row gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap gap-2 mb-2">
                    <ExperimentStatusBadge status={exp.status} />
                    <Badge variant={exp.retentionType === 'employee' ? 'warning' : 'info'} size="sm">
                      {exp.retentionType === 'employee' ? '👥 Employee' : '👤 Customer'}
                    </Badge>
                    {exp.retentionType === 'employee' && (
                      <Badge variant="danger" size="sm">HR Approval Required</Badge>
                    )}
                  </div>
                  <h3 className="font-bold text-base text-slate-900">{exp.name}</h3>
                  <p className="text-sm text-slate-600 mt-1">{exp.objective}</p>
                  <div className="flex flex-wrap gap-4 mt-3 text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    <span>Control: <strong className="text-slate-900">{exp.controlStrategy?.title}</strong></span>
                    <span>Candidate: <strong className="text-slate-900">{exp.candidateStrategy?.title}</strong></span>
                    <span>Allocation: <strong className="text-slate-900">{exp.allocationPercentage}%</strong></span>
                    <span>Min Sample: <strong className="text-slate-900">{exp.minimumSampleSize}</strong></span>
                  </div>
                  {exp.metrics && (exp.metrics.controlOutcomesObserved > 0 || exp.metrics.treatmentOutcomesObserved > 0) && (
                    <div className="flex flex-wrap gap-4 mt-2.5 text-xs text-slate-600">
                      <span>Control outcomes: <strong className="text-slate-900">{exp.metrics.controlOutcomesObserved}</strong></span>
                      <span>Treatment outcomes: <strong className="text-slate-900">{exp.metrics.treatmentOutcomesObserved}</strong></span>
                      <span>Observed Δ: <ObservedDiffCell metrics={exp.metrics} /></span>
                    </div>
                  )}
                  <p className="text-xs text-slate-400 mt-2">
                    Created {new Date(exp.createdAt).toLocaleDateString()}
                    {exp.createdBy?.fullName && ` by ${exp.createdBy.fullName}`}
                  </p>
                </div>
                <div className="flex flex-col gap-2 shrink-0 justify-center">
                  {getAvailableActions(exp.status).map(action => {
                    const cfg = actionLabels[action];
                    const isLoading = actioning === `${action}-${exp._id}`;
                    return (
                      <Button
                        key={action}
                        size="sm"
                        variant={cfg.variant}
                        onClick={() => handleAction(action, exp._id)}
                        disabled={!!actioning}
                        icon={isLoading ? FiRefreshCw : undefined}
                      >
                        {isLoading ? '…' : cfg.label}
                      </Button>
                    );
                  })}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create Experiment Modal */}
      {showCreateModal && (
        <Modal
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          title="Create New Experiment"
        >
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">Experiment Name *</label>
              <input
                type="text"
                value={createForm.name}
                onChange={e => setCreateForm(p => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Concierge Call vs Email Discount"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 shadow-2xs focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">Retention Type</label>
              <select
                value={createForm.retentionType}
                onChange={e => setCreateForm(p => ({ ...p, retentionType: e.target.value }))}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 shadow-2xs focus:ring-2 focus:ring-indigo-500"
              >
                <option value="customer">Customer</option>
                <option value="employee">Employee (HR approval required)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">Objective *</label>
              <textarea
                value={createForm.objective}
                onChange={e => setCreateForm(p => ({ ...p, objective: e.target.value }))}
                rows={2}
                placeholder="What do you want to learn from this experiment?"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 shadow-2xs resize-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">Control Strategy Title</label>
                <input
                  type="text"
                  value={createForm.controlStrategy.title}
                  onChange={e => setCreateForm(p => ({ ...p, controlStrategy: { ...p.controlStrategy, title: e.target.value } }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 shadow-2xs focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">Candidate Strategy Title</label>
                <input
                  type="text"
                  value={createForm.candidateStrategy.title}
                  onChange={e => setCreateForm(p => ({ ...p, candidateStrategy: { ...p.candidateStrategy, title: e.target.value } }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 shadow-2xs focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">Treatment Allocation (%)</label>
                <input
                  type="number"
                  min={1} max={99}
                  value={createForm.allocationPercentage}
                  onChange={e => setCreateForm(p => ({ ...p, allocationPercentage: Number(e.target.value) }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 shadow-2xs focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">Min Sample Size (per arm)</label>
                <input
                  type="number"
                  min={5}
                  value={createForm.minimumSampleSize}
                  onChange={e => setCreateForm(p => ({ ...p, minimumSampleSize: Number(e.target.value) }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 shadow-2xs focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setShowCreateModal(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleCreate}
                disabled={creating}
              >
                {creating ? 'Creating…' : 'Create Experiment'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default ExperimentsPage;
