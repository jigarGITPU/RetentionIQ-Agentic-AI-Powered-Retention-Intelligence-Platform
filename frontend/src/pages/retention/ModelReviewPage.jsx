import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  FiLayers, FiRefreshCw, FiActivity, FiBarChart2, FiAlertTriangle,
  FiCheckCircle, FiAlertCircle, FiGitBranch, FiClock, FiShield, FiArrowRight
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useToast } from '../../context/ToastContext';
import intelligenceService from '../../services/intelligenceService';
import { datasetService } from '../../services/datasetService';

const ModelReviewPage = () => {
  const [activeTab, setActiveTab] = useState('compare'); // compare | lineage | rollback
  const [datasets, setDatasets] = useState([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState('');
  const [lineage, setLineage] = useState([]);
  const [comparison, setComparison] = useState(null);
  const [rollbackTargets, setRollbackTargets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const { addToast } = useToast();

  useEffect(() => {
    const fetchDatasets = async () => {
      try {
        const res = await datasetService.getDatasets();
        const list = res.data?.data || res.data || [];
        setDatasets(list);
        if (list.length > 0 && !selectedDatasetId) {
          setSelectedDatasetId(list[0]._id || list[0].id);
        }
      } catch (err) {
        console.error('Failed to load datasets:', err);
      }
    };
    fetchDatasets();
  }, []);

  const loadLineage = async () => {
    try {
      setLoading(true);
      const res = await intelligenceService.getModelLineage(selectedDatasetId || undefined);
      setLineage(res.data?.data || []);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to load model lineage', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadComparison = async () => {
    if (!selectedDatasetId) {
      setComparison(null);
      return;
    }
    try {
      setLoading(true);
      const res = await intelligenceService.compareChampionVsCandidate(selectedDatasetId);
      setComparison(res.data?.data || null);
    } catch (err) {
      // If dataset has no evaluation, it gracefully returns null rather than throwing toast
      if (err.response?.status !== 404 && err.response?.status !== 400) {
        addToast(err.response?.data?.message || 'Failed to load model comparison', 'error');
      }
      setComparison(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadRollback = async () => {
    if (!selectedDatasetId) {
      setRollbackTargets([]);
      return;
    }
    try {
      setLoading(true);
      const res = await intelligenceService.getRollbackTargets(selectedDatasetId);
      setRollbackTargets(res.data?.data || []);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to load rollback targets', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'lineage') loadLineage();
    if (activeTab === 'compare') loadComparison();
    if (activeTab === 'rollback') loadRollback();
  }, [activeTab, selectedDatasetId]);

  const selectedDataset = datasets.find(d => (d._id || d.id) === selectedDatasetId);
  const selectedDatasetName = selectedDataset?.name || selectedDataset?.originalFileName || 'Current Dataset';

  const verdictConfig = (verdict) => {
    if (verdict === 'CANDIDATE_BETTER') return { color: 'text-emerald-700 bg-emerald-50 border-emerald-200', label: 'Candidate Outperforms Champion', icon: <FiBarChart2 className="h-5 w-5 text-emerald-600" /> };
    if (verdict === 'CHAMPION_SUPERIOR') return { color: 'text-indigo-700 bg-indigo-50 border-indigo-200', label: 'Champion Remains Superior', icon: <FiCheckCircle className="h-5 w-5 text-indigo-600" /> };
    return { color: 'text-slate-700 bg-slate-50 border-slate-200', label: 'Models Are Equivalent', icon: <FiActivity className="h-5 w-5 text-slate-600" /> };
  };

  const MetricDelta = ({ value, label }) => {
    if (value == null) return <span className="text-slate-400 text-xs">N/A</span>;
    const color = value > 0.01 ? 'text-emerald-600' : value < -0.01 ? 'text-rose-600' : 'text-slate-600';
    return (
      <div className="bg-slate-50 border border-slate-100 rounded-lg p-2.5 min-w-[120px]">
        <div className={`font-bold text-sm ${color}`}>
          {value > 0 ? '+' : ''}{(value * 100).toFixed(1)}%
        </div>
        <p className="text-xs text-slate-500 capitalize mt-0.5">{label}</p>
      </div>
    );
  };

  const tabs = [
    { id: 'compare', label: 'Champion vs Candidate', icon: <FiBarChart2 className="h-4 w-4" /> },
    { id: 'lineage', label: 'Model Lineage', icon: <FiGitBranch className="h-4 w-4" /> },
    { id: 'rollback', label: 'Rollback Checkpoints', icon: <FiClock className="h-4 w-4" /> },
  ];

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
              <FiLayers className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Model Review Center
            </h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Offline champion vs candidate comparison, historical model lineage, and safe rollback checkpoints.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {datasets.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Dataset:</span>
              <select
                value={selectedDatasetId}
                onChange={(e) => setSelectedDatasetId(e.target.value)}
                className="text-sm font-medium bg-white border border-slate-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-800 shadow-xs"
              >
                {datasets.map((d) => (
                  <option key={d._id || d.id} value={d._id || d.id}>
                    {d.name || d.originalFileName || `Dataset #${d._id || d.id}`}
                  </option>
                ))}
              </select>
            </div>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setRefreshing(true);
              if (activeTab === 'lineage') loadLineage();
              else if (activeTab === 'compare') loadComparison();
              else loadRollback();
            }}
            disabled={refreshing}
            icon={FiRefreshCw}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Governance Notice */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 text-sm text-indigo-950 flex items-start gap-3 shadow-xs">
        <FiShield className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <strong className="font-semibold text-indigo-950">Governance Policy:</strong> Champion model comparison is <em className="font-medium">strictly offline</em>.
          No automated model promotion or production deployment occurs here.
          Any champion replacement requires explicit human operator review through the Review Center.
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <nav className="flex gap-6">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 px-1 text-sm font-semibold border-b-2 flex items-center gap-2 transition-colors ${
                activeTab === tab.id
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
              }`}
            >
              {tab.icon} {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Content */}
      {loading ? (
        <div className="py-16 flex justify-center">
          <LoadingSpinner text="Loading model data…" />
        </div>
      ) : (
        <>
          {/* Comparison Tab */}
          {activeTab === 'compare' && (
            !comparison ? (
              <Card className="p-8">
                <div className="text-center py-8 text-slate-500 space-y-3">
                  <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-2">
                    <FiBarChart2 className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {selectedDatasetId ? `No Evaluation Reports for "${selectedDatasetName}"` : 'Select a Dataset'}
                  </h3>
                  <p className="text-sm text-slate-500 max-w-md mx-auto">
                    {selectedDatasetId
                      ? `This dataset has not undergone machine learning model evaluation yet. Run Model Evaluation to evaluate candidates (Random Forest, XGBoost, Logistic Regression) and compare the champion against candidate models.`
                      : 'Please select an active dataset from the dropdown above to inspect champion vs candidate comparisons.'}
                  </p>
                  {selectedDatasetId && (
                    <div className="pt-2">
                      <Link to="/ml/evaluation">
                        <Button variant="primary" size="sm" icon={FiArrowRight}>
                          Go to Model Evaluation
                        </Button>
                      </Link>
                    </div>
                  )}
                </div>
              </Card>
            ) : (
              <div className="space-y-4">
                {/* Verdict Banner */}
                <div className={`p-4 rounded-xl border flex items-center gap-3.5 shadow-xs ${verdictConfig(comparison.verdict).color}`}>
                  <span className="shrink-0">{verdictConfig(comparison.verdict).icon}</span>
                  <div>
                    <div className="font-bold text-base">
                      {verdictConfig(comparison.verdict).label}
                    </div>
                    <p className="text-sm text-slate-600 mt-0.5">{comparison.recommendedAction}</p>
                  </div>
                </div>

                {/* Side-by-Side Model Comparison Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[comparison.champion, comparison.candidate].map((model) => (
                    <Card key={model.name} className={`p-5 ${model.isChampion ? 'border-indigo-200 bg-indigo-50/20' : 'border-emerald-200 bg-emerald-50/20'}`}>
                      <div className="flex items-center justify-between mb-4">
                        <span className="font-bold text-base text-slate-900">{model.name}</span>
                        <Badge variant={model.isChampion ? 'primary' : 'success'} size="sm">
                          {model.isChampion ? 'Current Champion' : 'Candidate'}
                        </Badge>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {['accuracy', 'precision', 'recall', 'f1Score', 'rocAuc'].map(metric => (
                          <div key={metric} className="p-2.5 bg-white rounded-lg border border-slate-100 shadow-2xs">
                            <span className="text-xs text-slate-400 uppercase tracking-wider block font-medium">{metric}</span>
                            <div className="font-bold text-slate-900 text-sm mt-0.5">
                              {model[metric] != null ? (model[metric] * 100).toFixed(1) + '%' : 'N/A'}
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  ))}
                </div>

                {/* Metric Deltas */}
                <Card className="p-5">
                  <h3 className="font-semibold text-slate-800 text-sm mb-3 uppercase tracking-wide">
                    Performance Deltas (Candidate − Champion)
                  </h3>
                  <div className="flex flex-wrap gap-3">
                    {Object.entries(comparison.delta || {}).map(([key, val]) => (
                      <MetricDelta key={key} value={val} label={key} />
                    ))}
                  </div>
                </Card>

                {/* Guardrail Callout */}
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 flex items-center gap-2.5">
                  <FiShield className="h-4 w-4 text-amber-600 shrink-0" />
                  <div>
                    <strong>Autonomous deployment prohibited:</strong> {comparison.governanceNotice}
                  </div>
                </div>
              </div>
            )
          )}

          {/* Lineage Tab */}
          {activeTab === 'lineage' && (
            lineage.length === 0 ? (
              <Card className="p-8">
                <div className="text-center py-8 text-slate-500 space-y-3">
                  <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-2">
                    <FiGitBranch className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-semibold text-slate-900">No Model Lineage Records Found</h3>
                  <p className="text-sm text-slate-500 max-w-md mx-auto">
                    No historical evaluation reports have been saved yet. When you train and evaluate ML models, their validation scores and champion selections will be tracked here chronologically.
                  </p>
                  <div className="pt-2">
                    <Link to="/ml/evaluation">
                      <Button variant="primary" size="sm" icon={FiArrowRight}>
                        Run Model Evaluation
                      </Button>
                    </Link>
                  </div>
                </div>
              </Card>
            ) : (
              <div className="space-y-3">
                {lineage.map((entry, idx) => (
                  <Card key={entry.evaluationId} className="p-5">
                    <div className="flex flex-col md:flex-row md:items-start gap-3">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="font-bold text-slate-900 text-base">
                            {entry.bestModelName}
                          </span>
                          {idx === 0 && <Badge variant="success" size="sm">Current Champion</Badge>}
                          <Badge variant="neutral" size="sm">{entry.retentionType}</Badge>
                        </div>
                        <p className="text-sm text-slate-600">
                          Dataset: <strong className="text-slate-800">{entry.datasetName}</strong> · Evaluated by {entry.evaluatedBy}
                        </p>
                        <p className="text-xs text-slate-400 mt-1">
                          {new Date(entry.evaluatedAt).toLocaleString()} · Reason: {entry.bestModelReason}
                        </p>
                        <div className="flex flex-wrap gap-3 mt-3">
                          {entry.modelsEvaluated.map(m => (
                            <div key={m.name} className="text-xs bg-slate-50 border border-slate-100 rounded-lg p-2.5 min-w-[130px]">
                              <div className="font-semibold text-slate-800">{m.name}</div>
                              <div className="text-slate-500 space-y-0.5 mt-1 font-mono">
                                <div>F1: <strong className="text-slate-700">{m.f1Score != null ? (m.f1Score * 100).toFixed(1) + '%' : 'N/A'}</strong></div>
                                <div>Recall: <strong className="text-slate-700">{m.recall != null ? (m.recall * 100).toFixed(1) + '%' : 'N/A'}</strong></div>
                                <div>ROC-AUC: <strong className="text-slate-700">{m.rocAuc != null ? m.rocAuc.toFixed(3) : 'N/A'}</strong></div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )
          )}

          {/* Rollback Tab */}
          {activeTab === 'rollback' && (
            rollbackTargets.length === 0 ? (
              <Card className="p-8">
                <div className="text-center py-8 text-slate-500 space-y-3">
                  <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-2">
                    <FiClock className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-semibold text-slate-900">No Rollback Checkpoints Found</h3>
                  <p className="text-sm text-slate-500 max-w-md mx-auto">
                    Historical evaluations serve as safe rollback checkpoints. Evaluate models multiple times over model retraining cycles to generate rollback targets.
                  </p>
                </div>
              </Card>
            ) : (
              <div className="space-y-3">
                {rollbackTargets.map((target) => (
                  <Card key={target.evaluationId} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="font-bold text-slate-900 text-base">{target.bestModel}</span>
                          {target.isCurrentChampion && <Badge variant="success" size="sm">Current Champion</Badge>}
                          <Badge variant="neutral" size="sm">{target.notes}</Badge>
                        </div>
                        <p className="text-sm text-slate-600">
                          Evaluated: {new Date(target.evaluatedAt).toLocaleDateString()} · By {target.evaluatedBy}
                        </p>
                        {target.bestF1Score != null && (
                          <p className="text-xs text-slate-400 mt-1 font-mono">
                            F1 Score: {(target.bestF1Score * 100).toFixed(1)}% · {target.modelsCount} model(s) evaluated
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-full text-xs font-semibold border border-emerald-200">
                        <FiCheckCircle className="text-emerald-600" />
                        <span>Safe Checkpoint</span>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )
          )}
        </>
      )}
    </div>
  );
};

export default ModelReviewPage;
