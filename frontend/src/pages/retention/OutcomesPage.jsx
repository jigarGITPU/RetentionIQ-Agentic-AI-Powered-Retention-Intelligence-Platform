import React, { useState, useEffect } from 'react';
import {
  FiShield, FiTrendingUp, FiCheckCircle, FiXCircle, FiClock,
  FiDollarSign, FiActivity, FiLayers, FiFilter, FiRefreshCw,
  FiPlusCircle, FiAlertCircle, FiArrowRight, FiInfo, FiAward
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import StatsCard from '../../components/common/StatsCard';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Modal from '../../components/common/Modal';
import { useToast } from '../../context/ToastContext';
import { outcomeService } from '../../services/outcomeService';
import { formatDate } from '../../utils/helpers';

const OutcomeStatusBadge = ({ status }) => {
  const map = {
    SUCCESS:   { variant: 'success', label: 'Retained / Success' },
    CHURNED:   { variant: 'danger',  label: 'Churned' },
    LEFT:      { variant: 'danger',  label: 'Attrition (Left)' },
    OBSERVING: { variant: 'info',    label: 'In Observation' },
    PENDING:   { variant: 'warning', label: 'Pending' },
    PARTIAL:   { variant: 'warning', label: 'Partial' },
    NO_EFFECT: { variant: 'neutral', label: 'No Effect' },
    UNKNOWN:   { variant: 'neutral', label: 'Unknown' },
    CANCELLED: { variant: 'neutral', label: 'Cancelled' }
  };
  const conf = map[status] || { variant: 'neutral', label: status };
  return <Badge variant={conf.variant} size="sm">{conf.label}</Badge>;
};

const OutcomesPage = () => {
  const [activeTab, setActiveTab] = useState('summary'); // 'summary' | 'effectiveness' | 'ledger' | 'feedback'
  const [selectedDomain, setSelectedDomain] = useState(''); // '' | 'customer' | 'employee'
  const [analytics, setAnalytics] = useState(null);
  const [actionEffectiveness, setActionEffectiveness] = useState([]);
  const [recEffectiveness, setRecEffectiveness] = useState([]);
  const [outcomes, setOutcomes] = useState([]);
  const [feedbackList, setFeedbackList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Observation Modal
  const [showObserveModal, setShowObserveModal] = useState(false);
  const [selectedOutcome, setSelectedOutcome] = useState(null);
  const [observeForm, setObserveForm] = useState({
    retained: true,
    churned: false,
    stayed: true,
    left: false,
    realizedRevenue: '',
    outcomeSource: 'MANUAL',
    notes: ''
  });
  const [submittingObserve, setSubmittingObserve] = useState(false);

  const { addToast } = useToast();

  const loadData = async () => {
    try {
      setLoading(true);
      const [analyticsRes, actionRes, recRes, outcomesRes, feedbackRes] = await Promise.all([
        outcomeService.getAnalytics(selectedDomain || undefined),
        outcomeService.getActionEffectiveness(selectedDomain || undefined),
        outcomeService.getRecommendationEffectiveness(selectedDomain || undefined),
        outcomeService.getOutcomes({ retentionType: selectedDomain || undefined, limit: 50 }),
        outcomeService.getFeedback({ limit: 30 })
      ]);

      setAnalytics(analyticsRes.data?.data || null);
      setActionEffectiveness(actionRes.data?.data || []);
      setRecEffectiveness(recRes.data?.data || []);
      setOutcomes(outcomesRes.data?.data?.outcomes || []);
      setFeedbackList(feedbackRes.data?.data?.feedback || []);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to load outcome intelligence', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedDomain]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const handleOpenObserve = (outcome) => {
    setSelectedOutcome(outcome);
    setObserveForm({
      retained: outcome.retentionType === 'customer' ? true : false,
      churned: false,
      stayed: outcome.retentionType === 'employee' ? true : false,
      left: false,
      realizedRevenue: outcome.realizedRevenue || '',
      outcomeSource: 'MANUAL',
      notes: ''
    });
    setShowObserveModal(true);
  };

  const handleSubmitObserve = async (e) => {
    e.preventDefault();
    if (!selectedOutcome) return;

    setSubmittingObserve(true);
    try {
      const payload = {
        outcomeSource: observeForm.outcomeSource,
        notes: observeForm.notes,
        realizedRevenue: observeForm.realizedRevenue ? parseFloat(observeForm.realizedRevenue) : null
      };

      if (selectedOutcome.retentionType === 'customer') {
        payload.retained = observeForm.retained;
        payload.churned = observeForm.churned;
      } else {
        payload.stayed = observeForm.stayed;
        payload.left = observeForm.left;
      }

      await outcomeService.recordObservation(selectedOutcome._id, payload);
      addToast('Intervention outcome recorded successfully', 'success');
      setShowObserveModal(false);
      loadData();
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to record outcome', 'error');
    } finally {
      setSubmittingObserve(false);
    }
  };

  if (loading && !refreshing) {
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" text="Loading outcome & ROI intelligence..." />
      </div>
    );
  }

  const econ = analytics?.economicImpact || {};

  return (
    <div className="space-y-6">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
              Closed-Loop Tracking
            </span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
              Zero Causal Overclaiming
            </span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">Intervention Outcomes &amp; ROI</h1>
          <p className="text-sm text-slate-500">
            Observed results, actual costs, protected values, and economic returns following retention interventions.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
            <FiFilter className="h-4 w-4 text-slate-400" />
            <select
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(e.target.value)}
              className="text-sm border-0 bg-transparent focus:ring-0 text-slate-700 font-medium cursor-pointer"
            >
              <option value="">All Domains</option>
              <option value="customer">Customer Retention</option>
              <option value="employee">Employee Retention</option>
            </select>
          </div>

          <Button
            variant="outline"
            icon={FiRefreshCw}
            onClick={handleRefresh}
            loading={refreshing}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* ── Tabs Navigation ────────────────────────────────────────────────── */}
      <div className="flex border-b border-slate-200">
        {[
          { key: 'summary',       label: 'Outcome & ROI Overview' },
          { key: 'effectiveness', label: 'Intervention Effectiveness' },
          { key: 'ledger',        label: 'Outcome Ledger' },
          { key: 'feedback',      label: 'Feedback Intelligence' }
        ].map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`py-3 px-5 text-sm font-semibold border-b-2 transition-colors ${
              activeTab === key
                ? 'border-primary-600 text-primary-600'
                : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ── TAB 1: SUMMARY & BUSINESS IMPACT ──────────────────────────────── */}
      {activeTab === 'summary' && (
        <div className="space-y-6">
          {/* Top Row: Factual Counts */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            <StatsCard
              title="Total Interventions"
              value={analytics?.totalInterventions?.toLocaleString() || '0'}
              subtitle={`${analytics?.observingCount || 0} in active observation`}
              icon={FiActivity}
              accentColor="blue"
            />
            <StatsCard
              title="Observed Outcomes"
              value={analytics?.observedCount?.toLocaleString() || '0'}
              subtitle="Observation completed"
              icon={FiClock}
              accentColor="indigo"
            />
            <StatsCard
              title="Retained / Stayed"
              value={analytics?.totalRetained?.toLocaleString() || '0'}
              subtitle="Observed positive status"
              icon={FiCheckCircle}
              accentColor="emerald"
            />
            <StatsCard
              title="Lost / Churned"
              value={analytics?.totalLost?.toLocaleString() || '0'}
              subtitle="Observed churn / attrition"
              icon={FiXCircle}
              accentColor="red"
            />
            <StatsCard
              title="Observed Retention Rate"
              value={analytics?.retentionRate !== null ? `${analytics?.retentionRate}%` : 'Unavailable'}
              subtitle={analytics?.observedCount > 0 ? 'Among observed entities' : 'Insufficient observed data'}
              icon={FiAward}
              accentColor="teal"
            />
          </div>

          {/* Business Impact & ROI Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Costs */}
            <Card title="Intervention Investment" subtitle="Actual or recorded intervention costs">
              <div className="space-y-4 pt-2">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-xs text-slate-500 uppercase font-semibold">Total Intervention Cost</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">
                    {econ.costRecordedCount > 0 ? `$${econ.totalCost.toLocaleString()}` : 'Unavailable'}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    {econ.costRecordedCount > 0
                      ? `Based on ${econ.costRecordedCount} recorded intervention(s)`
                      : 'No recorded cost data in actions'}
                  </div>
                </div>

                <div className="flex justify-between items-center px-3 py-2 bg-white border border-slate-100 rounded-lg text-sm">
                  <span className="text-slate-600">Average Cost / Intervention:</span>
                  <span className="font-semibold text-slate-800">
                    {econ.avgInterventionCost !== null ? `$${econ.avgInterventionCost}` : 'Unavailable'}
                  </span>
                </div>
              </div>
            </Card>

            {/* Estimated Business Impact */}
            <Card title="Estimated Business Impact" subtitle="Modeled protected value (delta probability)">
              <div className="space-y-4 pt-2">
                <div className="p-4 bg-indigo-50 border border-indigo-100 rounded-xl">
                  <div className="text-xs text-indigo-700 uppercase font-semibold">Estimated Protected Value</div>
                  <div className="text-2xl font-bold text-indigo-900 mt-1">
                    {econ.protectedRecordedCount > 0 ? `$${econ.totalProtectedEstimate.toLocaleString()}` : 'Unavailable'}
                  </div>
                  <div className="text-xs text-indigo-600 mt-1">
                    {econ.protectedRecordedCount > 0
                      ? `Modeled value based on ${econ.protectedRecordedCount} entity estimate(s)`
                      : 'Unavailable — requires baseline and delta retention probabilities'}
                  </div>
                </div>

                <div className="flex justify-between items-center px-3 py-2 bg-white border border-slate-100 rounded-lg text-sm">
                  <span className="text-slate-600">Estimated Net ROI:</span>
                  <span className={`font-semibold ${econ.overallEstimatedRoi !== null ? 'text-indigo-600' : 'text-slate-400'}`}>
                    {econ.overallEstimatedRoi !== null ? `${econ.overallEstimatedRoi}%` : 'Unavailable (insufficient cost/value)'}
                  </span>
                </div>
              </div>
            </Card>

            {/* Realized Business Impact */}
            <Card title="Realized Business Impact" subtitle="Observed post-intervention revenue">
              <div className="space-y-4 pt-2">
                <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-xl">
                  <div className="text-xs text-emerald-700 uppercase font-semibold">Realized Retained Revenue</div>
                  <div className="text-2xl font-bold text-emerald-900 mt-1">
                    {econ.realizedRecordedCount > 0 ? `$${econ.totalRealizedValue.toLocaleString()}` : 'Unavailable'}
                  </div>
                  <div className="text-xs text-emerald-600 mt-1">
                    {econ.realizedRecordedCount > 0
                      ? `Observed revenue from ${econ.realizedRecordedCount} confirmed retained entity(s)`
                      : 'Unavailable — requires confirmed renewal / billing data'}
                  </div>
                </div>

                <div className="flex justify-between items-center px-3 py-2 bg-white border border-slate-100 rounded-lg text-sm">
                  <span className="text-slate-600">Realized Net ROI:</span>
                  <span className={`font-semibold ${econ.overallRealizedRoi !== null ? 'text-emerald-600' : 'text-slate-400'}`}>
                    {econ.overallRealizedRoi !== null ? `${econ.overallRealizedRoi}%` : 'Unavailable (insufficient realized revenue)'}
                  </span>
                </div>
              </div>
            </Card>
          </div>

          {/* Governance Notice */}
          <div className="flex items-start gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600">
            <FiInfo className="h-5 w-5 text-slate-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-700">Non-Causal Attribution Standard:</p>
              <p className="mt-0.5 text-slate-500">
                RetentionIQ adheres strictly to objective reporting standards. Retention status is reported as
                “observed following intervention”. The system does not claim that the intervention was the sole cause of retention unless randomized controlled evaluation has been applied.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 2: INTERVENTION EFFECTIVENESS ──────────────────────────────── */}
      {activeTab === 'effectiveness' && (
        <div className="space-y-6">
          <Card title="Observed Effectiveness by Action Type" subtitle="Factual retention rates by executed action">
            {actionEffectiveness.length === 0 ? (
              <p className="text-sm text-slate-400 py-8 text-center">No action outcome records observed yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    <tr>
                      <th className="px-6 py-3">Action Type</th>
                      <th className="px-6 py-3">Total Interventions</th>
                      <th className="px-6 py-3">In Observation</th>
                      <th className="px-6 py-3">Retained / Stayed</th>
                      <th className="px-6 py-3">Lost / Churned</th>
                      <th className="px-6 py-3">Observed Retention Rate</th>
                      <th className="px-6 py-3">Avg Cost</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-slate-100 text-sm">
                    {actionEffectiveness.map((row) => (
                      <tr key={row.actionType} className="hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap font-medium text-slate-900">
                          {row.actionType}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-slate-700">
                          {row.total}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-slate-500">
                          {row.observing}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-emerald-600 font-semibold">
                          {row.success}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-red-600 font-semibold">
                          {row.churned}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {row.retentionRate !== null ? (
                            <span className="font-semibold text-slate-800">{row.retentionRate}%</span>
                          ) : (
                            <span className="text-slate-400">Unavailable</span>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-slate-600">
                          {row.avgCost !== null ? `$${row.avgCost}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Observed Effectiveness by Recommendation Type" subtitle="Outcomes linked to retention recommendations">
            {recEffectiveness.length === 0 ? (
              <p className="text-sm text-slate-400 py-8 text-center">No recommendation outcome records yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    <tr>
                      <th className="px-6 py-3">Recommendation Type</th>
                      <th className="px-6 py-3">Interventions</th>
                      <th className="px-6 py-3">Retained / Stayed</th>
                      <th className="px-6 py-3">Lost / Churned</th>
                      <th className="px-6 py-3">Observed Retention Rate</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-slate-100 text-sm">
                    {recEffectiveness.map((row) => (
                      <tr key={row.recommendationType} className="hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap font-medium text-slate-900">
                          {row.recommendationType}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-slate-700">
                          {row.totalGenerated}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-emerald-600 font-semibold">
                          {row.success}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-red-600 font-semibold">
                          {row.churned}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {row.retentionRate !== null ? (
                            <span className="font-semibold text-slate-800">{row.retentionRate}%</span>
                          ) : (
                            <span className="text-slate-400">Unavailable</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ── TAB 3: OUTCOME LEDGER ─────────────────────────────────────────── */}
      {activeTab === 'ledger' && (
        <Card title="Intervention Outcome Ledger" subtitle="Traceable outcome records with observation timing">
          {outcomes.length === 0 ? (
            <div className="text-center py-12">
              <FiShield className="mx-auto h-12 w-12 text-slate-300 mb-3" />
              <h3 className="text-base font-semibold text-slate-800">No Outcome Records Yet</h3>
              <p className="text-sm text-slate-500 max-w-sm mx-auto mt-1">
                Outcomes are automatically initiated when retention actions are executed by the automation engine or approved supervisors.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="px-6 py-3">Entity ID</th>
                    <th className="px-6 py-3">Domain</th>
                    <th className="px-6 py-3">Executed Action</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3">Observation End</th>
                    <th className="px-6 py-3">Cost / Value</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-slate-100 text-sm">
                  {outcomes.map((item) => (
                    <tr key={item._id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap font-medium text-slate-900">
                        {item.entityId}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <Badge variant={item.retentionType === 'employee' ? 'purple' : 'info'} size="sm">
                          {item.retentionType}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-slate-700">
                        {item.retentionActionId?.actionType || 'Intervention'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <OutcomeStatusBadge status={item.status} />
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-xs text-slate-500">
                        {formatDate(item.observationEndAt)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-xs text-slate-700">
                        {item.interventionCost !== null ? `Cost: $${item.interventionCost}` : 'Cost: —'}
                        {item.realizedValue !== null ? ` · Realized: $${item.realizedValue}` : ''}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-xs">
                        <button
                          onClick={() => handleOpenObserve(item)}
                          className="text-primary-600 hover:text-primary-800 font-semibold inline-flex items-center gap-1"
                        >
                          Record Outcome <FiArrowRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* ── TAB 4: FEEDBACK INTELLIGENCE ─────────────────────────────────── */}
      {activeTab === 'feedback' && (
        <Card title="Retention Intelligence Feedback Stream" subtitle="Signals captured from real outcomes to inform future recommendation context">
          {feedbackList.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">No feedback signals captured yet.</p>
          ) : (
            <div className="space-y-3 pt-2">
              {feedbackList.map((fb) => (
                <div key={fb._id} className="p-4 border border-slate-200 rounded-xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`h-8 w-8 rounded-full flex items-center justify-center ${
                      fb.effectivenessSignal === 'EFFECTIVE' ? 'bg-emerald-100 text-emerald-700' :
                      fb.effectivenessSignal === 'INEFFECTIVE' ? 'bg-red-100 text-red-700' :
                      'bg-slate-100 text-slate-600'
                    }`}>
                      {fb.effectivenessSignal === 'EFFECTIVE' ? <FiCheckCircle className="h-4 w-4" /> : <FiAlertCircle className="h-4 w-4" />}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">Entity #{fb.entityId}</span>
                        <Badge variant={fb.effectivenessSignal === 'EFFECTIVE' ? 'success' : fb.effectivenessSignal === 'INEFFECTIVE' ? 'danger' : 'neutral'} size="sm">
                          {fb.feedbackType}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{fb.notes}</p>
                    </div>
                  </div>
                  <span className="text-xs text-slate-400 font-mono">
                    {formatDate(fb.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* ── RECORD OUTCOME OBSERVATION MODAL ───────────────────────────────── */}
      {showObserveModal && selectedOutcome && (
        <Modal
          isOpen={showObserveModal}
          onClose={() => setShowObserveModal(false)}
          title={`Record Intervention Outcome: Entity #${selectedOutcome.entityId}`}
        >
          <form onSubmit={handleSubmitObserve} className="space-y-4">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
              <span className="font-semibold">Domain:</span> {selectedOutcome.retentionType.toUpperCase()} ·
              <span className="font-semibold ml-2">Action:</span> {selectedOutcome.retentionActionId?.actionType || 'Intervention'}
            </div>

            {selectedOutcome.retentionType === 'customer' ? (
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700">Observed Customer State</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setObserveForm({ ...observeForm, retained: true, churned: false })}
                    className={`py-2 px-3 rounded-lg border text-sm font-semibold flex items-center justify-center gap-2 ${
                      observeForm.retained ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    <FiCheckCircle className="h-4 w-4" /> Retained / Active
                  </button>
                  <button
                    type="button"
                    onClick={() => setObserveForm({ ...observeForm, retained: false, churned: true })}
                    className={`py-2 px-3 rounded-lg border text-sm font-semibold flex items-center justify-center gap-2 ${
                      observeForm.churned ? 'bg-red-50 border-red-300 text-red-700' : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    <FiXCircle className="h-4 w-4" /> Confirmed Churn
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700">Observed Employee State</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setObserveForm({ ...observeForm, stayed: true, left: false })}
                    className={`py-2 px-3 rounded-lg border text-sm font-semibold flex items-center justify-center gap-2 ${
                      observeForm.stayed ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    <FiCheckCircle className="h-4 w-4" /> Stayed (Employed)
                  </button>
                  <button
                    type="button"
                    onClick={() => setObserveForm({ ...observeForm, stayed: false, left: true })}
                    className={`py-2 px-3 rounded-lg border text-sm font-semibold flex items-center justify-center gap-2 ${
                      observeForm.left ? 'bg-red-50 border-red-300 text-red-700' : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    <FiXCircle className="h-4 w-4" /> Left (Attrition)
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700">Realized Revenue / Value ($) (Optional)</label>
              <input
                type="number"
                step="0.01"
                placeholder="e.g. 1200.00"
                value={observeForm.realizedRevenue}
                onChange={(e) => setObserveForm({ ...observeForm, realizedRevenue: e.target.value })}
                className="mt-1 block w-full rounded-md border-slate-300 text-sm shadow-sm focus:border-primary-500 focus:ring-primary-500"
              />
              <p className="text-xs text-slate-400 mt-1">Leave blank if actual realized revenue is not yet verified.</p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Outcome Source</label>
              <select
                value={observeForm.outcomeSource}
                onChange={(e) => setObserveForm({ ...observeForm, outcomeSource: e.target.value })}
                className="mt-1 block w-full rounded-md border-slate-300 text-sm shadow-sm focus:border-primary-500 focus:ring-primary-500"
              >
                <option value="MANUAL">Manual Verification</option>
                <option value="DATASET">Dataset Re-run</option>
                <option value="EMAIL_EVENT">Email Event Confirmation</option>
                <option value="RENEWAL_EVENT">Renewal Record Confirmation</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Observation Notes</label>
              <textarea
                rows={3}
                placeholder="Details regarding the observed outcome..."
                value={observeForm.notes}
                onChange={(e) => setObserveForm({ ...observeForm, notes: e.target.value })}
                className="mt-1 block w-full rounded-md border-slate-300 text-sm shadow-sm focus:border-primary-500 focus:ring-primary-500"
              />
            </div>

            <div className="flex justify-end gap-3 pt-3">
              <Button type="button" variant="outline" onClick={() => setShowObserveModal(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={submittingObserve}>
                Save Observed Outcome
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default OutcomesPage;
