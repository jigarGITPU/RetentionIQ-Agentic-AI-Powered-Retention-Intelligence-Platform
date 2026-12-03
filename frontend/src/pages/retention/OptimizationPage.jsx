import React, { useState, useEffect } from 'react';
import {
  FiCpu, FiTarget, FiTrendingUp, FiAlertTriangle, FiCheckCircle,
  FiRefreshCw, FiEye, FiFilter, FiSliders, FiZap, FiArrowRight
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import StatsCard from '../../components/common/StatsCard';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Modal from '../../components/common/Modal';
import { useToast } from '../../context/ToastContext';
import intelligenceService from '../../services/intelligenceService';

const SuggestionTypeBadge = ({ type }) => {
  const map = {
    STRATEGY_REVIEW:          { variant: 'warning', label: 'Strategy Review' },
    THRESHOLD_ADJUSTMENT:     { variant: 'info',    label: 'Threshold Adjustment' },
    DRIFT_INVESTIGATION:      { variant: 'danger',  label: 'Drift Investigation' },
    CANDIDATE_MODEL_EVALUATION:{ variant: 'primary', label: 'Model Evaluation' },
    SAMPLE_SIZE_WARNING:      { variant: 'neutral', label: 'Sample Size Warning' },
    COST_EFFICIENCY:          { variant: 'warning', label: 'Cost Efficiency' },
  };
  const conf = map[type] || { variant: 'neutral', label: type };
  return <Badge variant={conf.variant} size="sm">{conf.label}</Badge>;
};

const SuggestionStatusBadge = ({ status }) => {
  const map = {
    NEW:          { variant: 'info',    label: 'New' },
    UNDER_REVIEW: { variant: 'warning', label: 'Under Review' },
    ACCEPTED:     { variant: 'success', label: 'Accepted' },
    REJECTED:     { variant: 'danger',  label: 'Rejected' },
    IMPLEMENTED:  { variant: 'success', label: 'Implemented' },
    EXPIRED:      { variant: 'neutral', label: 'Expired' },
  };
  const conf = map[status] || { variant: 'neutral', label: status };
  return <Badge variant={conf.variant} size="sm">{conf.label}</Badge>;
};

const RiskBadge = ({ risk }) => {
  const map = {
    LOW:    { variant: 'success', label: 'Low Risk' },
    MEDIUM: { variant: 'warning', label: 'Medium Risk' },
    HIGH:   { variant: 'danger',  label: 'High Risk' },
  };
  const conf = map[risk] || { variant: 'neutral', label: risk };
  return <Badge variant={conf.variant} size="sm">{conf.label}</Badge>;
};

const OptimizationPage = () => {
  const [suggestions, setSuggestions] = useState([]);
  const [pagination, setPagination] = useState({});
  const [summaryStats, setSummaryStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [scanning, setScanning] = useState(false);

  // Review Modal
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [selectedSuggestion, setSelectedSuggestion] = useState(null);
  const [reviewForm, setReviewForm] = useState({ status: '', reviewNotes: '' });
  const [submittingReview, setSubmittingReview] = useState(false);

  const { addToast } = useToast();

  const loadData = async () => {
    try {
      setLoading(true);
      const params = {};
      if (statusFilter) params.status = statusFilter;
      if (typeFilter) params.type = typeFilter;

      const res = await intelligenceService.getSuggestions(params);
      setSuggestions(res.data?.data || []);
      setPagination(res.data?.pagination || {});
      if (res.data?.stats) {
        setSummaryStats(res.data.stats);
      }
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to load optimization suggestions', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { loadData(); }, [statusFilter, typeFilter]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const handleScan = async () => {
    try {
      setScanning(true);
      await intelligenceService.triggerOptimizationScan();
      addToast('Optimization scan enqueued. Refresh in a moment.', 'success');
      setTimeout(loadData, 2000);
    } catch (err) {
      addToast('Scan failed: ' + (err.response?.data?.message || err.message), 'error');
    } finally {
      setScanning(false);
    }
  };

  const openReviewModal = (suggestion) => {
    setSelectedSuggestion(suggestion);
    setReviewForm({ status: suggestion.status === 'NEW' ? 'UNDER_REVIEW' : suggestion.status, reviewNotes: suggestion.reviewNotes || '' });
    setShowReviewModal(true);
  };

  const handleSubmitReview = async () => {
    if (!reviewForm.status) return;
    try {
      setSubmittingReview(true);
      await intelligenceService.reviewSuggestion(selectedSuggestion._id, reviewForm);
      addToast(`Suggestion marked as ${reviewForm.status}.`, 'success');
      setShowReviewModal(false);
      loadData();
    } catch (err) {
      addToast('Review failed: ' + (err.response?.data?.message || err.message), 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const newCount = summaryStats ? summaryStats.new : suggestions.filter(s => s.status === 'NEW').length;
  const reviewCount = summaryStats ? summaryStats.underReview : suggestions.filter(s => s.status === 'UNDER_REVIEW').length;
  const highRiskCount = summaryStats ? summaryStats.highRisk : suggestions.filter(s => s.risk === 'HIGH').length;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
              <FiCpu className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Human Review Center
            </h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Evidence-based optimization suggestions for human review. All suggestions are advisory — no autonomous policy changes are made.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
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
            onClick={handleScan}
            disabled={scanning}
            icon={FiZap}
          >
            {scanning ? 'Scanning…' : 'Trigger Scan'}
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatsCard
          title="New Suggestions"
          value={newCount}
          icon={<FiAlertTriangle />}
          color="warning"
          subtitle="Awaiting review"
        />
        <StatsCard
          title="Under Review"
          value={reviewCount}
          icon={<FiEye />}
          color="info"
          subtitle="In progress"
        />
        <StatsCard
          title="High Risk"
          value={highRiskCount}
          icon={<FiTarget />}
          color="danger"
          subtitle="Require attention"
        />
      </div>

      {/* Governance Notice */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 text-sm text-indigo-950 flex items-start gap-3 shadow-xs">
        <FiSliders className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <strong className="font-semibold text-indigo-950">Governance Notice:</strong> These suggestions are generated from factual historical outcome patterns, drift reports, and model comparisons.
          They are strictly advisory. No suggestion automatically modifies production policies, model deployments, or threshold configurations.
          All decisions require explicit human review and approval.
        </div>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-wrap gap-4 items-center">
          <FiFilter className="text-slate-400 h-4 w-4" />
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm bg-white text-slate-800 shadow-2xs focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All Statuses</option>
              <option value="NEW">New</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="ACCEPTED">Accepted</option>
              <option value="REJECTED">Rejected</option>
              <option value="IMPLEMENTED">Implemented</option>
              <option value="EXPIRED">Expired</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Type</label>
            <select
              value={typeFilter}
              onChange={e => setTypeFilter(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm bg-white text-slate-800 shadow-2xs focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All Types</option>
              <option value="STRATEGY_REVIEW">Strategy Review</option>
              <option value="DRIFT_INVESTIGATION">Drift Investigation</option>
              <option value="CANDIDATE_MODEL_EVALUATION">Model Evaluation</option>
              <option value="THRESHOLD_ADJUSTMENT">Threshold Adjustment</option>
              <option value="COST_EFFICIENCY">Cost Efficiency</option>
              <option value="SAMPLE_SIZE_WARNING">Sample Size Warning</option>
            </select>
          </div>
          {(statusFilter || typeFilter) && (
            <button
              onClick={() => { setStatusFilter(''); setTypeFilter(''); }}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline mt-5"
            >
              Clear filters
            </button>
          )}
        </div>
      </Card>

      {/* Suggestion List */}
      {loading ? (
        <div className="py-16 flex justify-center">
          <LoadingSpinner text="Loading optimization suggestions…" />
        </div>
      ) : suggestions.length === 0 ? (
        <Card className="p-8">
          <div className="text-center py-8 text-slate-500 space-y-2">
            <FiCheckCircle className="w-12 h-12 mx-auto mb-2 text-emerald-500" />
            <p className="font-semibold text-slate-800">No suggestions match your filters.</p>
            <p className="text-sm text-slate-400">Click "Trigger Scan" above to analyze outcomes, drift alerts, and candidate models.</p>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {suggestions.map(s => (
            <Card key={s._id} className="p-5 hover:shadow-md transition-shadow">
              <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap gap-2 mb-2">
                    <SuggestionTypeBadge type={s.type} />
                    <SuggestionStatusBadge status={s.status} />
                    <RiskBadge risk={s.risk} />
                    {s.isLimitedSample && (
                      <Badge variant="warning" size="sm">Limited Sample</Badge>
                    )}
                  </div>
                  <h3 className="font-bold text-base text-slate-900">{s.title}</h3>
                  <p className="text-sm text-slate-600 mt-1">{s.description}</p>
                  {s.recommendedNextStep && (
                    <div className="mt-2.5 flex items-start gap-2 text-sm text-indigo-700 bg-indigo-50/60 p-2.5 rounded-lg border border-indigo-100">
                      <FiArrowRight className="mt-0.5 shrink-0 text-indigo-600" />
                      <span><strong>Recommended next step:</strong> {s.recommendedNextStep}</span>
                    </div>
                  )}
                  {s.reviewNotes && (
                    <p className="text-xs text-slate-500 mt-2 bg-slate-50 p-2 rounded">
                      <strong>Review notes:</strong> {s.reviewNotes}
                    </p>
                  )}
                  <p className="text-xs text-slate-400 mt-2">
                    Created {new Date(s.createdAt).toLocaleDateString()}
                    {s.reviewedAt && ` · Reviewed ${new Date(s.reviewedAt).toLocaleDateString()}`}
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openReviewModal(s)}
                  >
                    Review
                  </Button>
                </div>
              </div>
            </Card>
          ))}
          {pagination.total > (pagination.limit || 50) && (
            <p className="text-sm text-center text-slate-500">
              Showing {suggestions.length} of {pagination.total} suggestions
            </p>
          )}
        </div>
      )}

      {/* Review Modal */}
      {showReviewModal && selectedSuggestion && (
        <Modal
          isOpen={showReviewModal}
          onClose={() => setShowReviewModal(false)}
          title="Review Optimization Suggestion"
        >
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-4 border border-slate-100">
              <div className="flex gap-2 mb-2 flex-wrap">
                <SuggestionTypeBadge type={selectedSuggestion.type} />
                <RiskBadge risk={selectedSuggestion.risk} />
              </div>
              <h3 className="font-bold text-base text-slate-900">{selectedSuggestion.title}</h3>
              <p className="text-sm text-slate-600 mt-1">{selectedSuggestion.description}</p>
            </div>

            {selectedSuggestion.recommendedNextStep && (
              <div className="text-sm bg-indigo-50/80 rounded-xl p-3 text-indigo-950 border border-indigo-200">
                <strong>Recommended next step:</strong> {selectedSuggestion.recommendedNextStep}
              </div>
            )}

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Your Decision
              </label>
              <select
                value={reviewForm.status}
                onChange={e => setReviewForm(prev => ({ ...prev, status: e.target.value }))}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 shadow-2xs focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Select decision…</option>
                <option value="UNDER_REVIEW">Place Under Review</option>
                <option value="ACCEPTED">Accept (Proceed to Action)</option>
                <option value="REJECTED">Reject</option>
                <option value="IMPLEMENTED">Mark as Implemented</option>
                <option value="EXPIRED">Mark as Expired</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Review Notes (optional)
              </label>
              <textarea
                value={reviewForm.reviewNotes}
                onChange={e => setReviewForm(prev => ({ ...prev, reviewNotes: e.target.value }))}
                rows={3}
                placeholder="Rationale, additional context, or action plan…"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 shadow-2xs resize-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
              <strong>Guardrail:</strong> Accepting this suggestion does NOT automatically modify any policy, threshold, or model deployment.
              You must take manual action to implement the recommendation.
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setShowReviewModal(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleSubmitReview}
                disabled={submittingReview || !reviewForm.status}
              >
                {submittingReview ? 'Saving…' : 'Submit Review'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default OptimizationPage;
