import React, { useState, useEffect } from 'react';
import {
  FiShield, FiAlertTriangle, FiCheckCircle, FiUsers,
  FiActivity, FiTarget, FiTrendingUp, FiPlay, FiRefreshCw, FiZap
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import StatsCard from '../../components/common/StatsCard';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import { useToast } from '../../context/ToastContext';
import { datasetService } from '../../services/datasetService';
import { retentionService } from '../../services/retentionService';
import PieChartComponent from '../../components/charts/PieChartComponent';
import BarChartComponent from '../../components/charts/BarChartComponent';

const RetentionDashboardPage = () => {
  const [datasets, setDatasets] = useState([]);
  const [selectedDataset, setSelectedDataset] = useState('');
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const { addToast } = useToast();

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
        loadDashboard(firstId);
      }
    } catch {
      addToast('Failed to load datasets', 'error');
    }
  };

  const loadDashboard = async (id) => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await retentionService.getRetentionDashboard(id);
      const data = res.data?.data || null;
      setDashboard(data);
    } catch (err) {
      if (err.response?.status !== 404) {
        addToast('Failed to load retention dashboard', 'error');
      }
      setDashboard(null);
    } finally {
      setLoading(false);
    }
  };

  const handleDatasetChange = (id) => {
    setSelectedDataset(id);
    setDashboard(null);
    if (id) loadDashboard(id);
  };

  const handleGenerate = async () => {
    if (!selectedDataset) return;
    setGenerating(true);
    try {
      await retentionService.generateRecommendations(selectedDataset);
      addToast('Retention intelligence generated successfully!', 'success');
      loadDashboard(selectedDataset);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to generate recommendations', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const domainLabel = dashboard?.domain === 'employee' ? 'Employee' : 'Customer';
  const entityLabel = dashboard?.domain === 'employee' ? 'Employees' : 'Customers';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Retention Overview</h1>
          <p className="text-slate-500 mt-1">
            Executive retention intelligence dashboard tracking at-risk {entityLabel.toLowerCase()}s and intervention outcomes.
          </p>
        </div>
        {selectedDataset && (
          <Button
            onClick={handleGenerate}
            disabled={generating}
            icon={generating ? FiRefreshCw : FiZap}
          >
            {generating ? 'Processing Engine...' : 'Run Retention Engine'}
          </Button>
        )}
      </div>

      {/* Dataset selector + actions */}
      <Card className="flex flex-col sm:flex-row items-center gap-4 p-4">
        <div className="w-full sm:w-auto">
          <label className="block text-xs font-medium text-slate-500 mb-1">Active Dataset</label>
          <select
            className="form-select block w-full sm:w-80 rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
            value={selectedDataset}
            onChange={(e) => handleDatasetChange(e.target.value)}
          >
            <option value="">Select a dataset</option>
            {datasets.map(d => (
              <option key={d.id || d._id} value={d.id || d._id}>{d.name}</option>
            ))}
          </select>
        </div>
        {selectedDataset && (
          <div className="flex items-center gap-2 sm:mt-5">
            <Button
              variant="outline"
              size="sm"
              icon={FiRefreshCw}
              onClick={() => loadDashboard(selectedDataset)}
            >
              Refresh
            </Button>
          </div>
        )}
      </Card>

      {loading ? (
        <Card className="p-12 flex justify-center">
          <LoadingSpinner size="lg" text="Loading retention overview..." />
        </Card>
      ) : dashboard && dashboard.totalEntities > 0 ? (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatsCard
              title={`Total ${entityLabel}`}
              value={dashboard.totalEntities ?? 0}
              icon={FiUsers}
              accentColor="primary"
            />
            <StatsCard
              title="High Risk"
              value={dashboard.highRiskEntities ?? 0}
              icon={FiAlertTriangle}
              accentColor="warning"
            />
            <StatsCard
              title="Critical Risk"
              value={dashboard.criticalEntities ?? 0}
              icon={FiAlertTriangle}
              accentColor="danger"
            />
            <StatsCard
              title="Critical Priority"
              value={dashboard.criticalPriorityEntities ?? 0}
              icon={FiTarget}
              accentColor="danger"
            />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatsCard
              title="Actions Pending"
              value={dashboard.pendingActions ?? 0}
              icon={FiActivity}
              accentColor="warning"
            />
            <StatsCard
              title={`${domainLabel}s Contacted`}
              value={dashboard.contactedEntities ?? 0}
              icon={FiCheckCircle}
              accentColor="primary"
            />
            <StatsCard
              title="Retained"
              value={dashboard.retainedEntities ?? 0}
              icon={FiCheckCircle}
              accentColor="success"
            />
            <StatsCard
              title="Retention Rate"
              value={dashboard.estimatedRetentionRate !== null ? `${dashboard.estimatedRetentionRate}%` : '100%'}
              icon={FiTrendingUp}
              accentColor="success"
            />
          </div>

          {/* Charts row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card title="Risk Distribution">
              {dashboard.riskDistribution?.length > 0 ? (
                <PieChartComponent
                  data={dashboard.riskDistribution}
                  dataKey="value"
                  nameKey="name"
                />
              ) : <p className="text-slate-500 text-sm text-center py-8">No data available</p>}
            </Card>

            <Card title="Priority Distribution">
              {dashboard.priorityDistribution?.length > 0 ? (
                <PieChartComponent
                  data={dashboard.priorityDistribution}
                  dataKey="value"
                  nameKey="name"
                />
              ) : <p className="text-slate-500 text-sm text-center py-8">No data available</p>}
            </Card>

            <Card title="Action Status">
              {dashboard.actionStatusDistribution?.length > 0 ? (
                <BarChartComponent
                  data={dashboard.actionStatusDistribution}
                  dataKey="value"
                  nameKey="name"
                  color="#6366f1"
                />
              ) : (
                <div className="text-center py-8">
                  <p className="text-slate-500 text-sm">No actions recorded yet</p>
                  <p className="text-xs text-slate-400 mt-1">Log actions in the Action Center to see updates</p>
                </div>
              )}
            </Card>
          </div>

          {/* At-risk by segment */}
          {dashboard.segmentRiskDistribution?.length > 0 && (
            <Card title={`At-Risk ${entityLabel} by Segment`}>
              <BarChartComponent
                data={dashboard.segmentRiskDistribution.map(s => ({
                  name: s.segment || 'General',
                  value: s.count,
                  avgRisk: s.avgRisk
                }))}
                dataKey="value"
                nameKey="name"
                color="#f97316"
              />
            </Card>
          )}

          {/* Campaign summary */}
          <Card title="Campaign Performance Summary">
            {dashboard.campaigns?.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr>
                      {['Campaign', 'Status', 'Targeted', 'Retained'].map(h => (
                        <th key={h} className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-slate-200">
                    {dashboard.campaigns.map((c, i) => (
                      <tr key={i}>
                        <td className="px-6 py-3 text-sm font-medium text-slate-900">{c.name}</td>
                        <td className="px-6 py-3">
                          <Badge variant={c.status === 'active' ? 'success' : 'neutral'}>{c.status}</Badge>
                        </td>
                        <td className="px-6 py-3 text-sm text-slate-600">{c.targeted}</td>
                        <td className="px-6 py-3 text-sm text-slate-600">{c.retained}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-8">
                <p className="text-slate-500 text-sm">No campaigns active for this dataset.</p>
                <p className="text-xs text-slate-400 mt-1">Create a retention campaign from the Campaigns page.</p>
              </div>
            )}
          </Card>
        </div>
      ) : selectedDataset ? (
        <Card className="text-center py-12 px-6">
          <div className="mx-auto w-16 h-16 bg-primary-50 rounded-full flex items-center justify-center text-primary-600 mb-4">
            <FiShield className="h-8 w-8" />
          </div>
          <h3 className="text-lg font-semibold text-slate-900">Initialize Retention Intelligence</h3>
          <p className="mt-2 text-sm text-slate-500 max-w-md mx-auto">
            Click <strong>Run Retention Engine</strong> to analyze this dataset and populate the executive retention dashboard.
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
          description="Choose a dataset above to load the Retention Overview dashboard."
          icon={FiShield}
        />
      )}
    </div>
  );
};

export default RetentionDashboardPage;
