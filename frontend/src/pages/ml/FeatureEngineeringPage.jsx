import React, { useState, useEffect } from 'react';
import { FiSettings, FiPlay, FiDownload, FiCheckCircle } from 'react-icons/fi';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import StatsCard from '../../components/common/StatsCard';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import { useToast } from '../../context/ToastContext';
import { datasetService } from '../../services/datasetService';
import { featureService } from '../../services/featureService';
import { generatePDFReport } from '../../utils/pdfExporter';

const FeatureEngineeringPage = () => {
  const [datasets, setDatasets] = useState([]);
  const [selectedDataset, setSelectedDataset] = useState('');
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(null);
  const { addToast } = useToast();

  const [config, setConfig] = useState({
    missingValue: 'mean',
    encoding: 'onehot',
    scaling: 'standard',
    featureSelection: false
  });

  useEffect(() => {
    loadDatasets();
  }, []);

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
      const response = await featureService.runFeatureEngineering(selectedDataset, config);
      setReport(response.data?.data || response.data);
      addToast('Feature engineering completed', 'success');
    } catch (error) {
      addToast('Failed to run feature engineering', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadDataset = async () => {
    if (!selectedDataset) return;
    try {
      const response = await featureService.downloadEngineered(selectedDataset);
      const blob = new Blob([response.data]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `engineered_dataset_${selectedDataset}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      addToast('Failed to download engineered dataset', 'error');
    }
  };

  const handleDownloadReport = () => {
    if (!report) return;
    const datasetObj = datasets.find(d => d.id === selectedDataset);
    generatePDFReport({
      title: 'Feature Engineering Report',
      datasetName: datasetObj?.name || selectedDataset,
      summary: {
        'Total Operations': report.totalOperations || 0,
        'Features Added': report.featuresAdded || 0,
        'Features Removed': report.featuresRemoved || 0
      },
      tables: [{
        title: 'Operations Log',
        headers: ['Operation Type', 'Column', 'Details'],
        rows: (report.operations || []).map(op => [
          op.type,
          op.column,
          op.details
        ])
      }],
      recommendations: report.recommendations || []
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Feature Engineering</h1>
        <p className="text-slate-500 mt-1">Configure and apply transformations to your dataset features.</p>
      </div>

      <Card className="flex flex-col sm:flex-row items-center space-y-4 sm:space-y-0 sm:space-x-4 p-4">
        <select
          className="form-select block w-full max-w-md rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
          value={selectedDataset}
          onChange={(e) => setSelectedDataset(e.target.value)}
        >
          <option value="">Select a dataset</option>
          {datasets.map((dataset) => (
            <option key={dataset.id} value={dataset.id}>
              {dataset.name}
            </option>
          ))}
        </select>
      </Card>

      <Card title="Configuration">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-medium text-slate-700">Missing Value Strategy</label>
            <select
              className="mt-1 block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
              value={config.missingValue}
              onChange={(e) => setConfig({ ...config, missingValue: e.target.value })}
            >
              <option value="mean">Mean Imputation</option>
              <option value="median">Median Imputation</option>
              <option value="mode">Mode Imputation</option>
              <option value="drop">Drop Rows</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Encoding Method</label>
            <select
              className="mt-1 block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
              value={config.encoding}
              onChange={(e) => setConfig({ ...config, encoding: e.target.value })}
            >
              <option value="onehot">One-Hot Encoding</option>
              <option value="label">Label Encoding</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Scaling Method</label>
            <select
              className="mt-1 block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
              value={config.scaling}
              onChange={(e) => setConfig({ ...config, scaling: e.target.value })}
            >
              <option value="standard">Standard Scaler</option>
              <option value="minmax">Min-Max Scaler</option>
            </select>
          </div>
          <div className="flex items-center mt-6">
            <input
              type="checkbox"
              id="featureSelection"
              className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-slate-300 rounded"
              checked={config.featureSelection}
              onChange={(e) => setConfig({ ...config, featureSelection: e.target.checked })}
            />
            <label htmlFor="featureSelection" className="ml-2 block text-sm text-slate-900">
              Enable correlation filtering
            </label>
          </div>
        </div>
        <div className="mt-6">
          <Button onClick={handleRun} disabled={!selectedDataset || loading} icon={FiPlay}>
            Run Feature Engineering
          </Button>
        </div>
      </Card>

      {loading ? (
        <Card className="p-12 flex justify-center">
          <LoadingSpinner size="lg" text="Engineering features..." />
        </Card>
      ) : report ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <StatsCard title="Total Operations" value={report.totalOperations || 0} icon={FiSettings} accentColor="primary" />
            <StatsCard title="Features Added" value={report.featuresAdded || 0} icon={FiCheckCircle} accentColor="success" />
            <StatsCard title="Features Removed" value={report.featuresRemoved || 0} icon={FiSettings} accentColor="warning" />
          </div>

          <Card title="Operations Log" padding="p-0">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Operation Type</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Column</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Details</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-slate-200">
                  {report.operations?.map((op, idx) => (
                    <tr key={idx}>
                      <td className="px-6 py-4 text-sm font-medium text-slate-900">{op.type}</td>
                      <td className="px-6 py-4 text-sm text-slate-500">{op.column}</td>
                      <td className="px-6 py-4 text-sm text-slate-500">{op.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {(report.recommendations || []).length > 0 && (
            <Card title="Processing Log">
              <ul className="space-y-2">
                {report.recommendations.map((rec, idx) => (
                  <li key={idx} className="flex items-start">
                    <FiCheckCircle className="mt-0.5 mr-2 text-success-500 flex-shrink-0" size={14} />
                    <span className="text-sm text-slate-700">{rec}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <div className="flex space-x-4">
            <Button variant="outline" icon={FiDownload} onClick={handleDownloadDataset}>
              Download Engineered Dataset
            </Button>
            <Button variant="outline" icon={FiDownload} onClick={handleDownloadReport}>
              Download Report
            </Button>
          </div>
        </div>
      ) : (
        <EmptyState title="No Results Yet" description="Configure and run feature engineering to see results." icon={FiSettings} />
      )}
    </div>
  );
};

export default FeatureEngineeringPage;
