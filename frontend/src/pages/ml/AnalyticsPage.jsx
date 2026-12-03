import React, { useState, useEffect } from 'react';
import { FiBarChart2, FiDatabase, FiPlay, FiDownload, FiInfo, FiTrendingUp, FiCheckCircle, FiAlertTriangle, FiGrid, FiPieChart, FiLayers, FiFileText } from 'react-icons/fi';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import StatsCard from '../../components/common/StatsCard';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Badge from '../../components/common/Badge';
import EmptyState from '../../components/common/EmptyState';
import { useToast } from '../../context/ToastContext';
import { datasetService } from '../../services/datasetService';
import { analyticsService } from '../../services/analyticsService';
import { generatePDFReport } from '../../utils/pdfExporter';
import BarChartComponent from '../../components/charts/BarChartComponent';
import PieChartComponent from '../../components/charts/PieChartComponent';

const AnalyticsPage = () => {
  const [datasets, setDatasets] = useState([]);
  const [selectedDataset, setSelectedDataset] = useState('');
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [activeTab, setActiveTab] = useState('summary');
  const { addToast } = useToast();

  useEffect(() => {
    loadDatasets();
  }, []);

  useEffect(() => {
    const fetchExistingReport = async () => {
      if (!selectedDataset) {
        setReport(null);
        return;
      }
      
      const dataset = datasets.find(d => d.id === selectedDataset);
      if (dataset && dataset.status === 'analyzed') {
        try {
          setLoading(true);
          const response = await analyticsService.getReport(selectedDataset);
          setReport(response.data?.data || response.data);
        } catch (error) {
          console.error("No existing report found", error);
          setReport(null);
        } finally {
          setLoading(false);
        }
      } else {
        setReport(null);
      }
    };
    
    fetchExistingReport();
  }, [selectedDataset, datasets]);

  const loadDatasets = async () => {
    try {
      const response = await datasetService.getDatasets();
      setDatasets(response.data?.data || response.data || []);
    } catch (error) {
      addToast('Failed to load datasets', 'error');
    }
  };

  const handleRun = async () => {
    if (!selectedDataset) return;
    setLoading(true);
    try {
      const response = await analyticsService.runAnalytics(selectedDataset);
      setReport(response.data?.data || response.data);
      addToast('Exploratory Data Analysis generated successfully', 'success');
      
      // Update local dataset status
      setDatasets(prev => prev.map(d => 
        d.id === selectedDataset ? { ...d, status: 'analyzed' } : d
      ));
    } catch (error) {
      addToast('Failed to generate analytics', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadPDF = () => {
    if (!report) return;
    const datasetObj = datasets.find(d => d.id === selectedDataset);
    generatePDFReport({
      title: 'Exploratory Data Analysis (EDA) Report',
      datasetName: report.summary?.datasetName || datasetObj?.name || selectedDataset,
      summary: {
        'Dataset Type': report.summary?.datasetType || 'Retention',
        'Total Rows': report.summary?.rows || 0,
        'Total Columns': report.summary?.columns || 0,
        'Health Score': `${report.summary?.healthScore || 95}/100`,
        'Missing Values': report.summary?.missingValues || 0,
        'Duplicate Rows': report.summary?.duplicateRows || 0
      },
      tables: [
        {
          title: 'Numeric Features Statistical Summary',
          headers: ['Column', 'Mean', 'Median', 'Mode', 'Std Dev', 'Min', 'Max', 'IQR'],
          rows: Object.entries(report.numeric || {}).map(([col, s]) => [
            col,
            s.mean,
            s.median,
            s.mode,
            s.std,
            s.min,
            s.max,
            s.iqr
          ])
        },
        {
          title: 'Categorical Feature Breakdown',
          headers: ['Column', 'Unique Categories', 'Top Category', 'Top Count'],
          rows: Object.entries(report.categorical || {}).map(([col, s]) => [
            col,
            s.uniqueCount,
            s.topCategory,
            s.topFrequency
          ])
        }
      ],
      recommendations: report.insights || ['Dataset successfully validated for predictive machine learning pipeline.']
    });
  };

  const handleDownloadJSON = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eda_report_${selectedDataset}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCSV = () => {
    if (!report || !report.numeric) return;
    const headers = ['Column', 'Mean', 'Median', 'Mode', 'StdDev', 'Variance', 'Min', 'Max', 'Range', 'Q1', 'Q3', 'IQR'];
    const rows = Object.entries(report.numeric).map(([col, s]) => [
      col, s.mean, s.median, s.mode, s.std, s.variance, s.min, s.max, s.range, s.q1, s.q3, s.iqr
    ]);
    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `numeric_stats_${selectedDataset}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs = [
    { id: 'summary', label: 'Summary' },
    { id: 'correlations', label: 'Correlations' },
    { id: 'distributions', label: 'Distributions' },
    { id: 'categorical', label: 'Categorical' },
    { id: 'numeric', label: 'Numeric' },
    { id: 'insights', label: 'Insights & Relationships' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Analytics & EDA</h1>
        <p className="text-slate-500 mt-1">Comprehensive Exploratory Data Analysis & Statistical Profiling</p>
      </div>

      <Card className="flex flex-col sm:flex-row items-center justify-between space-y-4 sm:space-y-0 sm:space-x-4 p-4">
        <select
          className="form-select block w-full max-w-md rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
          value={selectedDataset}
          onChange={(e) => setSelectedDataset(e.target.value)}
        >
          <option value="">Select a dataset</option>
          {datasets.map((dataset) => (
            <option key={dataset.id} value={dataset.id}>
              {dataset.name} ({dataset.retentionType || 'customer'})
            </option>
          ))}
        </select>
        <div className="flex space-x-2">
          <Button onClick={handleRun} disabled={!selectedDataset || loading} icon={FiPlay}>
            Generate Analytics
          </Button>
          {report && (
            <div className="flex space-x-2">
              <Button onClick={handleDownloadPDF} variant="outline" icon={FiDownload}>
                PDF Report
              </Button>
              <Button onClick={handleDownloadJSON} variant="outline" icon={FiFileText}>
                JSON
              </Button>
              <Button onClick={handleDownloadCSV} variant="outline" icon={FiGrid}>
                CSV Stats
              </Button>
            </div>
          )}
        </div>
      </Card>

      {loading ? (
        <Card className="p-12 flex justify-center">
          <LoadingSpinner size="lg" text="Processing dataset statistics & correlations..." />
        </Card>
      ) : report ? (
        <div className="space-y-6">
          {/* Navigation Tabs */}
          <div className="flex space-x-2 border-b border-slate-200 overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`py-2.5 px-4 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${
                  activeTab === tab.id
                    ? 'border-primary-500 text-primary-600'
                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: SUMMARY */}
          {activeTab === 'summary' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatsCard title="Dataset Type" value={report.summary?.datasetType || 'Customer Retention'} icon={FiLayers} accentColor="primary" />
                <StatsCard title="Total Rows" value={report.summary?.rows?.toLocaleString() || 0} icon={FiDatabase} accentColor="info" />
                <StatsCard title="Total Columns" value={report.summary?.columns || 0} icon={FiBarChart2} accentColor="success" />
                <StatsCard title="Health Score" value={`${report.summary?.healthScore || 95}/100`} icon={FiCheckCircle} accentColor={report.summary?.healthScore >= 80 ? 'success' : 'warning'} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatsCard title="Numeric Features" value={report.summary?.numericColumnsCount || 0} icon={FiGrid} accentColor="info" />
                <StatsCard title="Categorical Features" value={report.summary?.categoricalColumnsCount || 0} icon={FiPieChart} accentColor="primary" />
                <StatsCard title="Missing Values" value={report.summary?.missingValues || 0} icon={FiInfo} accentColor="warning" />
                <StatsCard title="Duplicate Rows" value={report.summary?.duplicateRows || 0} icon={FiAlertTriangle} accentColor="danger" />
              </div>

              <Card title="Dataset Metadata & Feature Schema">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Column Name</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Data Type</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Status</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-200">
                      {Object.entries(report.summary?.types || {}).map(([col, type]) => (
                        <tr key={col}>
                          <td className="px-6 py-4 text-sm font-medium text-slate-900">{col}</td>
                          <td className="px-6 py-4 text-sm text-slate-500">{type}</td>
                          <td className="px-6 py-4 text-sm">
                            <Badge variant={type === 'Numeric' ? 'info' : type === 'Categorical' ? 'primary' : 'neutral'}>
                              {type}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* TAB 2: CORRELATIONS */}
          {activeTab === 'correlations' && (
            <div className="space-y-6">
              <Card title="Pearson Correlation Heatmap & Matrix">
                {Object.keys(report.correlations || {}).length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 border text-xs text-center">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="p-2 border font-semibold text-slate-600">Feature</th>
                          {Object.keys(report.correlations).map((col) => (
                            <th key={col} className="p-2 border font-semibold text-slate-600 max-w-[100px] truncate" title={col}>{col}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {Object.keys(report.correlations).map((rowCol) => (
                          <tr key={rowCol}>
                            <th className="p-2 border font-semibold text-slate-900 bg-slate-50 text-left whitespace-nowrap">{rowCol}</th>
                            {Object.keys(report.correlations).map((col) => {
                              const val = report.correlations[rowCol]?.[col] !== undefined ? report.correlations[rowCol][col] : 0;
                              const isSelf = rowCol === col;
                              const bgClass = isSelf
                                ? 'bg-slate-100 font-bold text-slate-700'
                                : val >= 0.6
                                ? 'bg-emerald-100 text-emerald-900 font-semibold'
                                : val >= 0.3
                                ? 'bg-emerald-50 text-emerald-800'
                                : val <= -0.6
                                ? 'bg-rose-100 text-rose-900 font-semibold'
                                : val <= -0.3
                                ? 'bg-rose-50 text-rose-800'
                                : 'bg-white text-slate-600';
                              return (
                                <td key={`${rowCol}-${col}`} className={`p-2 border ${bgClass}`}>
                                  {val.toFixed(2)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">No numeric features available to calculate correlations.</p>
                )}
              </Card>

              {/* Highlighted Correlations */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Card title="Strong Positive Correlations (≥ +0.5)">
                  {(report.correlationHighlights?.strong_positive || []).length > 0 ? (
                    <ul className="space-y-2">
                      {report.correlationHighlights.strong_positive.map((pair, i) => (
                        <li key={i} className="flex justify-between items-center p-2 rounded bg-emerald-50 text-sm">
                          <span className="font-medium text-emerald-900">{pair.feature1} ↔ {pair.feature2}</span>
                          <Badge variant="success">+{pair.correlation}</Badge>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-500">No strong positive correlations found.</p>
                  )}
                </Card>

                <Card title="Strong Negative Correlations (≤ -0.5)">
                  {(report.correlationHighlights?.strong_negative || []).length > 0 ? (
                    <ul className="space-y-2">
                      {report.correlationHighlights.strong_negative.map((pair, i) => (
                        <li key={i} className="flex justify-between items-center p-2 rounded bg-rose-50 text-sm">
                          <span className="font-medium text-rose-900">{pair.feature1} ↔ {pair.feature2}</span>
                          <Badge variant="danger">{pair.correlation}</Badge>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-500">No strong negative correlations found.</p>
                  )}
                </Card>
              </div>
            </div>
          )}

          {/* TAB 3: DISTRIBUTIONS */}
          {activeTab === 'distributions' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {Object.entries(report.distributions || {}).map(([col, data]) => (
                <Card key={col} title={`${col} Distribution & Histogram`}>
                  <div className="mb-4">
                    <BarChartComponent
                      data={data.chartData || []}
                      xAxisKey="name"
                      bars={[{ key: 'value', name: 'Count', color: '#3b82f6' }]}
                    />
                  </div>
                  {data.stats && (
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-4 border-t border-slate-100 text-center text-xs">
                      <div className="p-2 bg-slate-50 rounded">
                        <span className="text-slate-400 block">Mean</span>
                        <span className="font-semibold text-slate-800">{data.stats.mean}</span>
                      </div>
                      <div className="p-2 bg-slate-50 rounded">
                        <span className="text-slate-400 block">Median</span>
                        <span className="font-semibold text-slate-800">{data.stats.median}</span>
                      </div>
                      <div className="p-2 bg-slate-50 rounded">
                        <span className="text-slate-400 block">Std</span>
                        <span className="font-semibold text-slate-800">{data.stats.std}</span>
                      </div>
                      <div className="p-2 bg-slate-50 rounded">
                        <span className="text-slate-400 block">Skewness</span>
                        <span className="font-semibold text-slate-800">{data.stats.skewness}</span>
                      </div>
                      <div className="p-2 bg-slate-50 rounded">
                        <span className="text-slate-400 block">Kurtosis</span>
                        <span className="font-semibold text-slate-800">{data.stats.kurtosis}</span>
                      </div>
                      <div className="p-2 bg-amber-50 rounded">
                        <span className="text-amber-600 block">Outliers</span>
                        <span className="font-semibold text-amber-900">{data.stats.outliersCount || 0}</span>
                      </div>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}

          {/* TAB 4: CATEGORICAL */}
          {activeTab === 'categorical' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {Object.entries(report.categorical || {}).map(([col, stats]) => (
                <Card key={col} title={`Categorical: ${col}`}>
                  <div className="flex justify-between items-center mb-4 text-sm text-slate-500">
                    <span>Unique Categories: <strong>{stats.uniqueCount}</strong></span>
                    <span>Top: <Badge variant="primary">{stats.topCategory} ({stats.topFrequency})</Badge></span>
                  </div>

                  {stats.valueCounts && stats.valueCounts.length > 0 && (
                    <div className="mb-4">
                      <PieChartComponent
                        data={stats.valueCounts.slice(0, 6).map(v => ({ name: v.value, value: v.count }))}
                        dataKey="value"
                        nameKey="name"
                      />
                    </div>
                  )}

                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-xs">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="px-4 py-2 text-left font-medium text-slate-500">Value</th>
                          <th className="px-4 py-2 text-right font-medium text-slate-500">Count</th>
                          <th className="px-4 py-2 text-right font-medium text-slate-500">Percentage</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {(stats.valueCounts || []).map((v, i) => (
                          <tr key={i}>
                            <td className="px-4 py-2 font-medium text-slate-900">{v.value}</td>
                            <td className="px-4 py-2 text-right text-slate-600">{v.count}</td>
                            <td className="px-4 py-2 text-right text-slate-600">{v.percentage}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* TAB 5: NUMERIC */}
          {activeTab === 'numeric' && (
            <Card title="Numeric Features - Complete Descriptive Statistics" padding="p-0">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-4 py-3 text-left font-medium text-slate-500">Column</th>
                      <th className="px-4 py-3 text-right font-medium text-slate-500">Mean</th>
                      <th className="px-4 py-3 text-right font-medium text-slate-500">Median</th>
                      <th className="px-4 py-3 text-right font-medium text-slate-500">Mode</th>
                      <th className="px-4 py-3 text-right font-medium text-slate-500">Std Dev</th>
                      <th className="px-4 py-3 text-right font-medium text-slate-500">Variance</th>
                      <th className="px-4 py-3 text-right font-medium text-slate-500">Min</th>
                      <th className="px-4 py-3 text-right font-medium text-slate-500">Max</th>
                      <th className="px-4 py-3 text-right font-medium text-slate-500">Range</th>
                      <th className="px-4 py-3 text-right font-medium text-slate-500">Q1 (25%)</th>
                      <th className="px-4 py-3 text-right font-medium text-slate-500">Q3 (75%)</th>
                      <th className="px-4 py-3 text-right font-medium text-slate-500">IQR</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-slate-200">
                    {Object.entries(report.numeric || {}).map(([col, stats]) => (
                      <tr key={col}>
                        <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{col}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{stats.mean}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{stats.median}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{stats.mode}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{stats.std}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{stats.variance}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{stats.min}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{stats.max}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{stats.range}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{stats.q1}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{stats.q3}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{stats.iqr}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* TAB 6: INSIGHTS & RELATIONSHIPS */}
          {activeTab === 'insights' && (
            <div className="space-y-6">
              {/* Outliers Summary Card */}
              <Card title="Outlier Detection (IQR Method)">
                <div className="flex items-center space-x-6 mb-4">
                  <div>
                    <span className="text-slate-500 text-sm block">Total Outliers Detected</span>
                    <span className="text-2xl font-bold text-amber-600">{report.outliers?.totalOutliers || 0}</span>
                  </div>
                </div>
                {(report.outliers?.affectedColumns || []).length > 0 ? (
                  <div className="overflow-x-auto mb-4">
                    <table className="min-w-full divide-y divide-slate-200 text-xs">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="px-4 py-2 text-left font-medium text-slate-500">Column</th>
                          <th className="px-4 py-2 text-right font-medium text-slate-500">Outlier Count</th>
                          <th className="px-4 py-2 text-right font-medium text-slate-500">Percentage</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {report.outliers.affectedColumns.map((c, i) => (
                          <tr key={i}>
                            <td className="px-4 py-2 font-medium text-slate-900">{c.column}</td>
                            <td className="px-4 py-2 text-right text-slate-600">{c.count}</td>
                            <td className="px-4 py-2 text-right text-slate-600">{c.percentage}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500 mb-4">No columns impacted by severe statistical outliers.</p>
                )}
                {report.outliers?.recommendations && (
                  <div className="p-3 bg-amber-50 rounded border border-amber-100 text-xs text-amber-900">
                    <strong>Recommendations:</strong>
                    <ul className="list-disc ml-4 mt-1 space-y-1">
                      {report.outliers.recommendations.map((rec, i) => (
                        <li key={i}>{rec}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>

              {/* Feature Relationships */}
              {(report.featureRelationships || []).length > 0 && (
                <Card title="Key Feature Relationships">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {report.featureRelationships.map((rel, i) => (
                      <div key={i} className="p-4 border rounded-lg bg-slate-50">
                        <div className="flex justify-between items-center mb-2">
                          <span className="font-semibold text-slate-900 text-sm">{rel.feature1} ↔ {rel.feature2}</span>
                          <Badge variant="info">{rel.type}</Badge>
                        </div>
                        <p className="text-xs text-slate-600">{rel.insight}</p>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {/* Business Insights */}
              <Card title="Data-Driven Business Insights">
                <ul className="space-y-4">
                  {(report.insights || []).map((insight, idx) => (
                    <li key={idx} className="flex items-start p-3 bg-slate-50 rounded-lg">
                      <FiTrendingUp className="mt-0.5 mr-3 text-primary-600 flex-shrink-0" size={18} />
                      <span className="text-slate-800 text-sm">{insight}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          )}
        </div>
      ) : (
        <EmptyState title="No Analytics Available" description="Select a dataset and click 'Generate Analytics' to profile real data." icon={FiBarChart2} />
      )}
    </div>
  );
};

export default AnalyticsPage;
