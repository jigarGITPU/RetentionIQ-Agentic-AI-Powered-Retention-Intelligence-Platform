import React, { useState, useEffect } from 'react';
import {
  FiActivity, FiRefreshCw, FiAlertTriangle, FiCheckCircle,
  FiBarChart2, FiShield, FiDatabase, FiAlertCircle
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import StatsCard from '../../components/common/StatsCard';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useToast } from '../../context/ToastContext';
import intelligenceService from '../../services/intelligenceService';

const SeverityBadge = ({ severity }) => {
  const map = {
    high:   { variant: 'danger',  label: 'High' },
    medium: { variant: 'warning', label: 'Medium' },
    low:    { variant: 'info',    label: 'Low' },
    none:   { variant: 'success', label: 'None' },
  };
  const conf = map[severity] || { variant: 'neutral', label: severity || 'Unknown' };
  return <Badge variant={conf.variant} size="sm">{conf.label}</Badge>;
};

const DriftMonitoringPage = () => {
  const [activeTab, setActiveTab] = useState('overview'); // overview | details
  const [overview, setOverview] = useState([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState(null);
  const [datasetDetails, setDatasetDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const { addToast } = useToast();

  const loadOverview = async () => {
    try {
      setLoading(true);
      const res = await intelligenceService.getDriftOverview();
      setOverview(res.data?.data || []);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to load drift overview', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadDatasetDetails = async (datasetId) => {
    try {
      setDetailsLoading(true);
      const res = await intelligenceService.getDatasetDriftDetails(datasetId);
      setDatasetDetails(res.data?.data || null);
    } catch (err) {
      addToast('Failed to load drift details', 'error');
    } finally {
      setDetailsLoading(false);
    }
  };

  useEffect(() => { loadOverview(); }, []);

  useEffect(() => {
    if (selectedDatasetId) loadDatasetDetails(selectedDatasetId);
  }, [selectedDatasetId]);

  const handleSelectDataset = (datasetId) => {
    setSelectedDatasetId(datasetId);
    setActiveTab('details');
  };

  const highSeverityCount = overview.filter(d => d.overallSeverity === 'high').length;
  const totalDriftedFeatures = overview.reduce((sum, d) => sum + (d.driftedFeatures || 0), 0);
  const requiresReviewCount = overview.filter(d => d.requiresHumanReview).length;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
              <FiActivity className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Drift Monitoring
            </h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Real distribution drift tracking across datasets. High drift triggers advisory Human Review alerts.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => { setRefreshing(true); loadOverview(); }}
          disabled={refreshing}
          icon={FiRefreshCw}
        >
          Refresh
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatsCard
          title="High Severity Datasets"
          value={highSeverityCount}
          icon={<FiAlertTriangle />}
          color="danger"
          subtitle="Require human investigation"
        />
        <StatsCard
          title="Total Drifted Features"
          value={totalDriftedFeatures}
          icon={<FiBarChart2 />}
          color="warning"
          subtitle="Across all datasets"
        />
        <StatsCard
          title="Needs Review"
          value={requiresReviewCount}
          icon={<FiAlertCircle />}
          color="info"
          subtitle="Advisory alerts pending"
        />
      </div>

      {/* Governance Notice */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 text-sm text-indigo-950 flex items-start gap-3 shadow-xs">
        <FiShield className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <strong className="font-semibold text-indigo-950">Autonomous Retraining Policy:</strong> Drift detection <strong>never</strong> triggers automatic model retraining or parameter updates.
          High-severity drift generates an advisory suggestion in the Human Review Center for investigation by the team.
          Statistical methods applied: Population Stability Index (PSI), Kolmogorov-Smirnov test (KS), Jensen-Shannon divergence (JS).
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <nav className="flex gap-6">
          {[
            { id: 'overview', label: 'Dataset Overview', icon: <FiDatabase className="h-4 w-4" /> },
            { id: 'details', label: 'Feature Detail', icon: <FiBarChart2 className="h-4 w-4" /> },
          ].map(tab => (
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

      {/* Overview Tab */}
      {activeTab === 'overview' && (
        loading ? (
          <div className="py-16 flex justify-center">
            <LoadingSpinner text="Loading drift overview…" />
          </div>
        ) : overview.length === 0 ? (
          <Card className="p-8">
            <div className="text-center py-8 text-slate-500 space-y-2">
              <FiCheckCircle className="w-12 h-12 mx-auto mb-2 text-emerald-500" />
              <p className="font-semibold text-slate-800">No drift reports found.</p>
              <p className="text-sm text-slate-400">Run the Drift Detector on a dataset in the AI menu to see results here.</p>
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            {overview.map(d => (
              <Card key={d.datasetId} className={`p-5 cursor-pointer hover:shadow-md transition-shadow ${d.requiresHumanReview ? 'border-l-4 border-l-rose-500' : ''}`}
                onClick={() => handleSelectDataset(d.datasetId)}>
                <div className="flex flex-col md:flex-row md:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-bold text-slate-900 text-base">{d.datasetName}</span>
                      <SeverityBadge severity={d.overallSeverity} />
                      <Badge variant={d.retentionType === 'employee' ? 'warning' : 'info'} size="sm">
                        {d.retentionType}
                      </Badge>
                      {d.requiresHumanReview && (
                        <Badge variant="danger" size="sm">Review Required</Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-4 text-sm text-slate-600 mt-2">
                      <span>Features: <strong className="text-slate-900">{d.totalFeatures}</strong></span>
                      <span>Drifted: <strong className={d.driftedFeatures > 0 ? 'text-rose-600 font-bold' : 'text-emerald-600'}>{d.driftedFeatures}</strong></span>
                      <span>High: <strong className="text-rose-600">{d.highDriftCount}</strong></span>
                      <span>Medium: <strong className="text-amber-600">{d.mediumDriftCount}</strong></span>
                      {d.targetDriftDetected && (
                        <span className="text-rose-600 font-bold">⚠ Target variable drift</span>
                      )}
                    </div>
                    {d.highDriftFeatures?.length > 0 && (
                      <div className="mt-2 text-xs text-rose-700 bg-rose-50 p-2 rounded-lg border border-rose-100">
                        High drift features: <strong>{d.highDriftFeatures.join(', ')}</strong>
                      </div>
                    )}
                    <p className="text-xs text-slate-400 mt-2">
                      Evaluated {new Date(d.evaluatedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 shrink-0">
                    View details →
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )
      )}

      {/* Details Tab */}
      {activeTab === 'details' && (
        !selectedDatasetId ? (
          <Card className="p-8">
            <div className="text-center py-8 text-slate-500 space-y-2">
              <FiDatabase className="w-12 h-12 mx-auto mb-2 text-indigo-400" />
              <p className="font-semibold text-slate-800">Select a Dataset</p>
              <p className="text-sm text-slate-400">Click on a dataset in the Overview tab to inspect feature-level drift details.</p>
            </div>
          </Card>
        ) : detailsLoading ? (
          <div className="py-16 flex justify-center">
            <LoadingSpinner text="Loading feature drift details…" />
          </div>
        ) : !datasetDetails?.hasReport ? (
          <Card className="p-8">
            <p className="text-slate-500 py-6 text-center font-medium">{datasetDetails?.message || 'No drift report available for this dataset.'}</p>
          </Card>
        ) : (
          <div className="space-y-4">
            <Card className="p-5">
              <div className="flex flex-wrap gap-6 text-sm">
                <div><span className="text-slate-500">Dataset:</span> <strong className="text-slate-900">{datasetDetails.datasetName}</strong></div>
                <div><span className="text-slate-500">Reference:</span> <strong className="text-slate-900">{datasetDetails.referenceDatasetName || 'Baseline'}</strong></div>
                <div><span className="text-slate-500">Overall Severity:</span> <SeverityBadge severity={datasetDetails.summary?.overallSeverity} /></div>
                <div><span className="text-slate-500">Total Features:</span> <strong className="text-slate-900">{datasetDetails.summary?.totalFeatures}</strong></div>
                <div><span className="text-slate-500">Drifted:</span> <strong className="text-rose-600">{datasetDetails.summary?.driftedFeatures}</strong></div>
                <div><span className="text-slate-500">Evaluated:</span> <strong className="text-slate-900">{new Date(datasetDetails.evaluatedAt).toLocaleString()}</strong></div>
              </div>
            </Card>

            {datasetDetails.targetDrift?.driftDetected && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 flex items-start gap-2.5">
                <FiAlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Target Variable Drift Detected.</strong> {datasetDetails.targetDrift.details}
                  — Model predictions may be degraded due to target distribution shifts.
                </div>
              </div>
            )}

            {/* Feature Drift Table */}
            <Card className="p-5">
              <h3 className="font-semibold text-slate-800 text-sm mb-3 uppercase tracking-wide">Feature-Level Drift Analysis</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                      <th className="text-left py-2.5 pr-4">Feature</th>
                      <th className="text-left py-2.5 pr-4">Severity</th>
                      <th className="text-right py-2.5 pr-4">PSI</th>
                      <th className="text-right py-2.5 pr-4">KS Stat</th>
                      <th className="text-right py-2.5 pr-4">KS p-val</th>
                      <th className="text-right py-2.5">JS Dist</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(datasetDetails.featureDrift || [])
                      .sort((a, b) => {
                        const ord = { high: 0, medium: 1, low: 2, none: 3 };
                        return (ord[a.driftSeverity] || 3) - (ord[b.driftSeverity] || 3);
                      })
                      .map(f => (
                        <tr key={f.feature} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 pr-4 font-semibold text-slate-900">{f.feature}</td>
                          <td className="py-2.5 pr-4"><SeverityBadge severity={f.driftSeverity} /></td>
                          <td className="py-2.5 pr-4 text-right font-mono text-slate-700">{f.psi !== undefined && f.psi !== null ? Number(f.psi).toFixed(3) : '—'}</td>
                          <td className="py-2.5 pr-4 text-right font-mono text-slate-700">{f.ksStatistic !== undefined && f.ksStatistic !== null ? Number(f.ksStatistic).toFixed(3) : '—'}</td>
                          <td className="py-2.5 pr-4 text-right font-mono text-slate-700">{f.ksPValue !== undefined && f.ksPValue !== null ? Number(f.ksPValue).toFixed(3) : '—'}</td>
                          <td className="py-2.5 text-right font-mono text-slate-700">{f.jsDistance !== undefined && f.jsDistance !== null ? Number(f.jsDistance).toFixed(3) : '—'}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </Card>

            {datasetDetails.recommendations?.length > 0 && (
              <Card className="p-5">
                <h3 className="font-semibold text-slate-800 text-sm mb-2.5 uppercase tracking-wide">Drift Recommendations</h3>
                <ul className="space-y-1.5">
                  {datasetDetails.recommendations.map((r, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-slate-700">
                      <span className="mt-0.5 text-indigo-600 font-bold">→</span> {r}
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
              <FiShield className="inline mr-1 text-amber-600" />
              {datasetDetails.governanceNotice}
            </div>
          </div>
        )
      )}
    </div>
  );
};

export default DriftMonitoringPage;
