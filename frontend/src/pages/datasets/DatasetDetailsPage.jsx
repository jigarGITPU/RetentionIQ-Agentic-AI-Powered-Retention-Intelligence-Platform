import { useEffect, useMemo, useState, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { datasetService } from '../../services/datasetService';
import { retentionService } from '../../services/retentionService';
import { useToast } from '../../context/ToastContext';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Tabs from '../../components/common/Tabs';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { formatDate, formatFileSize, formatNumber, getStatusColor } from '../../utils/helpers';
import {
  FiChevronRight, FiDownload, FiTrash2, FiPlay, FiRefreshCw,
  FiDatabase, FiFileText, FiClock, FiUser, FiHash, FiGrid,
  FiCheckCircle, FiAlertCircle, FiClock as FiPending, FiArrowRight,
  FiShield, FiTarget, FiAlertTriangle, FiUsers, FiZap
} from 'react-icons/fi';


const STAGE_ROUTE_MAP = {
  schemaMapping: '/ai/schema-mapper',
  validation: '/data-engineering/validation',
  cleaning: '/data-engineering/cleaning',
  missingValues: '/data-engineering/missing-values',
  duplicates: '/data-engineering/duplicates',
  selfHealing: '/ai/self-healing',
  readiness: '/data-engineering/readiness',
  statistics: '/data-engineering/statistics',
  featureEngineering: '/ml/feature-engineering',
  analytics: '/ml/analytics',
  segmentation: '/ml/segmentation',
  modelSelection: '/ai/model-selector',
  prediction: '/ml/prediction',
  riskScoring: '/ml/risk-score'
};

const DatasetDetailsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [dataset, setDataset] = useState(null);
  const [pipelineData, setPipelineData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('pipeline');
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);

  // Retention Intelligence state
  const [retentionData, setRetentionData] = useState(null);
  const [isLoadingRetention, setIsLoadingRetention] = useState(false);
  const [isGeneratingRetention, setIsGeneratingRetention] = useState(false);

  const fetchPipelineStatus = useCallback(async () => {
    try {
      const res = await datasetService.getPipelineStatus(id);
      if (res?.success && res.data) {
        setPipelineData(res.data);
        // If pipeline just completed or state changed, update dataset status without recreating callback
        if (res.data.status) {
          setDataset(prev => (prev && prev.status !== res.data.status ? { ...prev, status: res.data.status } : prev));
        }
      }
    } catch {
      // Ignore polling errors silently
    }
  }, [id]);

  useEffect(() => {
    let isMounted = true;

    const fetchDataset = async () => {
      setIsLoading(true);
      try {
        const response = await datasetService.getDataset(id);
        if (isMounted) {
          setDataset(response.data);
        }
      } catch (error) {
        if (isMounted) {
          addToast(error.response?.data?.message || 'Failed to load dataset details', 'error');
          navigate('/datasets');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    fetchDataset();
    fetchPipelineStatus();

    return () => {
      isMounted = false;
    };
  }, [id]); // Only re-fetch when dataset ID changes

  // Poll pipeline status while processing
  useEffect(() => {
    const isProcessing = pipelineData?.overall === 'processing' || dataset?.status === 'processing';
    if (!isProcessing) return;

    const interval = setInterval(() => {
      fetchPipelineStatus();
    }, 2500);

    return () => clearInterval(interval);
  }, [pipelineData?.overall, dataset?.status, fetchPipelineStatus]);

  const previewColumns = useMemo(() => dataset?.columnNames || [], [dataset]);
  const previewRows = useMemo(() => dataset?.sampleData || [], [dataset]);
  const historyItems = useMemo(() => dataset?.processingHistory || [], [dataset]);

  // Fetch retention intelligence
  const fetchRetention = useCallback(async () => {
    setIsLoadingRetention(true);
    try {
      const [highRiskRes, recsRes] = await Promise.allSettled([
        retentionService.getHighRiskEntities(id, { limit: 5 }),
        retentionService.getRecommendations(id, { limit: 5 })
      ]);
      const highRiskPayload = highRiskRes.status === 'fulfilled' ? highRiskRes.value?.data : null;
      const recsPayload = recsRes.status === 'fulfilled' ? recsRes.value?.data : null;

      const highRiskList = highRiskPayload?.data?.entities
        || highRiskPayload?.entities
        || (Array.isArray(highRiskPayload?.data) ? highRiskPayload.data : [])
        || (Array.isArray(highRiskPayload) ? highRiskPayload : []);

      const recsList = recsPayload?.data?.recommendations
        || recsPayload?.recommendations
        || (Array.isArray(recsPayload?.data) ? recsPayload.data : [])
        || (Array.isArray(recsPayload) ? recsPayload : []);

      setRetentionData({
        highRisk: highRiskList,
        recommendations: recsList
      });
    } catch {
      setRetentionData({ highRisk: [], recommendations: [] });
    } finally {
      setIsLoadingRetention(false);
    }
  }, [id]);

  useEffect(() => {
    if (activeTab === 'intelligence' && !retentionData) {
      fetchRetention();
    }
  }, [activeTab, fetchRetention, retentionData]);

  const handleGenerateRetention = async () => {
    setIsGeneratingRetention(true);
    try {
      const res = await retentionService.generateRecommendations(id);
      addToast(res.data?.message || 'Retention recommendations generated successfully!', 'success');
      await fetchRetention();
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to generate recommendations. Ensure ML risk scoring has been run.', 'error');
    } finally {
      setIsGeneratingRetention(false);
    }
  };


  const handleDownload = async () => {
    try {
      const response = await datasetService.downloadDataset(dataset.id);
      const downloadUrl = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      const disposition = response.headers['content-disposition'] || '';
      const match = disposition.match(/filename="?([^\"]+)"?/);
      link.href = downloadUrl;
      link.setAttribute('download', match?.[1] || dataset.originalFileName || dataset.name);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
      addToast('Downloading...', 'info');
    } catch (error) {
      addToast(error.response?.data?.message || 'Download failed', 'error');
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await datasetService.deleteDataset(dataset.id);
      addToast('Dataset deleted successfully', 'success');
      navigate('/datasets');
    } catch (error) {
      addToast(error.response?.data?.message || 'Failed to delete dataset', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleTriggerPipeline = async () => {
    setIsRetrying(true);
    try {
      await datasetService.triggerPipeline(dataset.id);
      addToast('Background pipeline triggered successfully', 'success');
      fetchPipelineStatus();
    } catch (error) {
      addToast(error.response?.data?.message || 'Failed to trigger pipeline', 'error');
    } finally {
      setIsRetrying(false);
    }
  };

  if (isLoading) {
    return (
      <div className="h-64 flex items-center justify-center">
        <LoadingSpinner size="lg" text="Loading dataset details..." />
      </div>
    );
  }

  if (!dataset) return null;

  const MetaCard = ({ icon: Icon, label, value }) => (
    <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm flex items-center">
      <div className="p-3 bg-slate-50 rounded-lg mr-4">
        <Icon className="h-5 w-5 text-slate-500" />
      </div>
      <div>
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">{label}</p>
        <p className="font-semibold text-slate-900 mt-0.5">{value}</p>
      </div>
    </div>
  );

  const getStageIcon = (status) => {
    switch (status) {
      case 'completed':
        return <FiCheckCircle className="h-4 w-4 text-emerald-500 shrink-0" />;
      case 'running':
        return <FiRefreshCw className="h-4 w-4 text-blue-500 animate-spin shrink-0" />;
      case 'failed':
        return <FiAlertCircle className="h-4 w-4 text-red-500 shrink-0" />;
      case 'skipped':
        return <span className="h-4 w-4 text-slate-400 font-bold text-xs shrink-0 flex items-center justify-center">⊘</span>;
      default:
        return <FiPending className="h-4 w-4 text-slate-300 shrink-0" />;
    }
  };

  const getStageBadgeVariant = (status) => {
    switch (status) {
      case 'completed': return 'success';
      case 'running': return 'primary';
      case 'failed': return 'danger';
      case 'skipped': return 'neutral';
      default: return 'neutral';
    }
  };

  return (
    <div className="space-y-6">
      <nav className="flex items-center text-sm font-medium text-slate-500">
        <Link to="/datasets" className="hover:text-primary-600 transition-colors">Datasets</Link>
        <FiChevronRight className="mx-2 h-4 w-4" />
        <span className="text-slate-900">{dataset.name}</span>
      </nav>

      <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div>
          <div className="flex items-center space-x-3 mb-2 flex-wrap gap-y-2">
            <h1 className="text-2xl font-bold text-slate-900">{dataset.name}</h1>
            <Badge variant={getStatusColor(dataset.status)}>{dataset.status}</Badge>
            <Badge variant="neutral">v{dataset.version}</Badge>
            <Badge variant={dataset.retentionType === 'employee' ? 'warning' : 'primary'}>
              {(dataset.retentionType || 'customer').toUpperCase()} RETENTION
            </Badge>
          </div>
          <p className="text-slate-600">{dataset.description || 'No description provided.'}</p>
          {dataset.tags && dataset.tags.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-4">
              {dataset.tags.map(tag => (
                <span key={tag} className="px-2 py-1 bg-slate-100 text-slate-600 text-xs rounded-md">
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center space-x-3 shrink-0 flex-wrap gap-2">
          <Button
            variant="primary"
            icon={FiPlay}
            onClick={handleTriggerPipeline}
            isLoading={isRetrying}
            disabled={pipelineData?.overall === 'processing'}
          >
            {pipelineData?.overall === 'processing' ? 'Pipeline Running...' : 'Reprocess Pipeline'}
          </Button>
          <Button variant="outline" icon={FiDownload} onClick={handleDownload}>
            Download
          </Button>
          <Button variant="danger" icon={FiTrash2} onClick={handleDelete} isLoading={isDeleting}>
            Delete
          </Button>
        </div>
      </div>

      {/* Automated Pipeline Progress Banner */}
      <div className="bg-slate-900 text-white p-6 rounded-xl shadow-md space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                Automated Background Pipeline
              </span>
              {pipelineData?.overall === 'processing' && (
                <span className="flex h-2 w-2 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
                </span>
              )}
            </div>
            <h2 className="text-lg font-bold text-white mt-0.5">
              {pipelineData?.overall === 'completed'
                ? '✓ Dataset Fully Processed & Ready'
                : pipelineData?.overall === 'failed'
                ? '✗ Pipeline Interrupted'
                : `Processing: ${pipelineData?.currentStage || 'Initializing...'}`}
            </h2>
          </div>
          <div className="text-right">
            <span className="text-2xl font-black text-blue-400">
              {pipelineData?.progress ?? 0}%
            </span>
            <p className="text-xs text-slate-400">Overall Completion</p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full bg-slate-800 rounded-full h-2.5 overflow-hidden">
          <div
            className={`h-2.5 rounded-full transition-all duration-500 ${
              pipelineData?.overall === 'failed'
                ? 'bg-red-500'
                : pipelineData?.overall === 'completed'
                ? 'bg-emerald-500'
                : 'bg-blue-500'
            }`}
            style={{ width: `${pipelineData?.progress ?? 0}%` }}
          ></div>
        </div>

        {/* Quick Stage Indicator Bar */}
        <div className="grid grid-cols-4 sm:grid-cols-8 md:grid-cols-16 gap-1 pt-2">
          {(pipelineData?.stages || []).map((st) => (
            <div
              key={st.key}
              title={`${st.label}: ${st.status.toUpperCase()}${st.durationMs ? ` (${st.durationMs}ms)` : ''}`}
              className={`h-2 rounded-sm transition-colors ${
                st.status === 'completed'
                  ? 'bg-emerald-400'
                  : st.status === 'running'
                  ? 'bg-blue-400 animate-pulse'
                  : st.status === 'failed'
                  ? 'bg-red-400'
                  : st.status === 'skipped'
                  ? 'bg-slate-700'
                  : 'bg-slate-800'
              }`}
            ></div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <MetaCard icon={FiHash} label="Rows" value={formatNumber(dataset.rows)} />
        <MetaCard icon={FiGrid} label="Columns" value={formatNumber(dataset.columns)} />
        <MetaCard icon={FiDatabase} label="Size" value={formatFileSize(dataset.fileSize)} />
        <MetaCard icon={FiFileText} label="Type" value={dataset.fileType?.toUpperCase()} />
        <MetaCard icon={FiClock} label="Uploaded" value={formatDate(dataset.createdAt).split(',')[0]} />
        <MetaCard icon={FiUser} label="Author" value={dataset.author} />
      </div>

      <Card padding="p-0">
        <Tabs
          className="px-6"
          activeTab={activeTab}
          onChange={setActiveTab}
          tabs={[
            { id: 'pipeline', label: 'Pipeline (16 Stages)' },
            { id: 'intelligence', label: '🧠 Retention Intelligence' },
            { id: 'preview', label: 'Data Preview' },
            { id: 'statistics', label: 'Statistics' },
            { id: 'history', label: 'History' }
          ]}
        />

        <div className="p-6">
          {activeTab === 'pipeline' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-slate-900">End-to-End Automated Pipeline Execution</h3>
                  <p className="text-xs text-slate-500">Every dataset is automatically processed through 16 intelligence stages without manual intervention.</p>
                </div>
                <Button variant="outline" size="sm" icon={FiRefreshCw} onClick={fetchPipelineStatus}>
                  Refresh Status
                </Button>
              </div>

              {/* Data Quality & Processing Results */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Data Quality & Processing Results
                  </span>
                  <span className="text-xs text-slate-400">
                    Automated background processing services
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {[
                    { label: 'Validation', route: '/data-engineering/validation' },
                    { label: 'Cleaning', route: '/data-engineering/cleaning' },
                    { label: 'Missing Values', route: '/data-engineering/missing-values' },
                    { label: 'Duplicates', route: '/data-engineering/duplicates' },
                    { label: 'Readiness Score', route: '/data-engineering/readiness' },
                    { label: 'Statistics', route: '/data-engineering/statistics' },
                    { label: 'Schema Mapping', route: '/ai/schema-mapper' },
                    { label: 'Feature Engineering', route: '/ml/feature-engineering' }
                  ].map((mod) => (
                    <Link
                      key={mod.label}
                      to={`${mod.route}?datasetId=${id}`}
                      className="p-2.5 bg-white border border-slate-200 rounded-md hover:border-primary-400 hover:bg-primary-50/30 transition-colors flex items-center justify-between group"
                    >
                      <span className="font-medium text-slate-800 group-hover:text-primary-700 truncate">{mod.label}</span>
                      <FiArrowRight className="h-3 w-3 text-slate-400 group-hover:text-primary-600 shrink-0" />
                    </Link>
                  ))}
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden divide-y divide-slate-100">
                {(pipelineData?.stages || []).map((stage, idx) => (
                  <div key={stage.key} className="p-4 flex items-center justify-between hover:bg-slate-50 transition-colors">
                    <div className="flex items-center space-x-3">
                      <span className="text-xs font-mono text-slate-400 w-5 text-right">{idx + 1}.</span>
                      {getStageIcon(stage.status)}
                      <div>
                        <p className="text-sm font-medium text-slate-900">{stage.label}</p>
                        {stage.error && (
                          <p className="text-xs text-red-500 mt-0.5">{stage.error}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center space-x-3">
                      {STAGE_ROUTE_MAP[stage.key] && stage.status === 'completed' && (
                        <Link
                          to={`${STAGE_ROUTE_MAP[stage.key]}?datasetId=${id}`}
                          className="text-xs font-semibold text-primary-600 hover:text-primary-700 hover:underline flex items-center gap-1"
                        >
                          View Report <FiArrowRight className="h-3 w-3" />
                        </Link>
                      )}
                      {stage.durationMs !== null && stage.durationMs !== undefined && (
                        <span className="text-xs font-mono text-slate-400">
                          {stage.durationMs}ms
                        </span>
                      )}
                      <Badge variant={getStageBadgeVariant(stage.status)}>
                        {stage.status.toUpperCase()}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'intelligence' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900">Retention Intelligence</h3>
                  <p className="text-xs text-slate-500">Risk scoring, entity segmentation, and contextual recommendations generated from this dataset.</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    icon={isGeneratingRetention ? FiRefreshCw : FiZap}
                    loading={isGeneratingRetention}
                    disabled={isGeneratingRetention || isLoadingRetention}
                    onClick={handleGenerateRetention}
                  >
                    {isGeneratingRetention ? 'Generating...' : 'Run Retention Engine'}
                  </Button>
                  <Link to={`/retention/dashboard`}>
                    <Button variant="outline" size="sm" icon={FiArrowRight}>Full Retention Overview</Button>
                  </Link>
                </div>
              </div>

              {isLoadingRetention ? (
                <div className="flex justify-center py-10"><LoadingSpinner text="Loading retention intelligence..." /></div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* High Risk Entities */}
                  <div className="border border-red-100 rounded-lg overflow-hidden">
                    <div className="px-4 py-3 bg-red-50 border-b border-red-100 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <FiAlertTriangle className="h-4 w-4 text-red-500" />
                        <span className="font-semibold text-sm text-red-700">High Risk Entities</span>
                      </div>
                      <span className="text-xs text-red-500">{retentionData?.highRisk?.length || 0} shown</span>
                    </div>
                    {(retentionData?.highRisk || []).length === 0 ? (
                      <div className="p-6 text-center text-slate-500 text-sm space-y-2">
                        <p className="font-medium text-slate-700">No high-risk entities calculated yet</p>
                        <p className="text-xs text-slate-400">
                          Click "Run Retention Engine" above to compute risk tiers, analyze segmentation, and identify at-risk entities.
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          icon={FiZap}
                          loading={isGeneratingRetention}
                          onClick={handleGenerateRetention}
                          className="mt-2 text-xs"
                        >
                          Generate Now
                        </Button>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                        {retentionData.highRisk.map((entity, i) => {
                          const idLabel = entity.entityData?.CustomerID
                            || entity.entityData?.EmployeeID
                            || entity.entityId
                            || entity.customerId
                            || entity.employeeId
                            || `Entity #${entity.rowIndex !== undefined ? entity.rowIndex + 1 : i + 1}`;
                          
                          const metaSub = dataset?.retentionType === 'employee'
                            ? [entity.entityData?.Department, entity.entityData?.JobRole].filter(Boolean).join(' · ')
                            : [entity.entityData?.Contract, entity.entityData?.Tenure ? `${entity.entityData.Tenure} mos` : null].filter(Boolean).join(' · ');

                          return (
                            <div key={entity._id || i} className="px-4 py-3 flex items-center justify-between hover:bg-slate-50">
                              <div>
                                <p className="text-sm font-semibold text-slate-900">{idLabel}</p>
                                <p className="text-xs text-slate-500">
                                  Risk Score: <span className="font-semibold text-slate-800">{entity.riskScore !== undefined && entity.riskScore !== null ? Number(entity.riskScore).toFixed(1) : '—'}</span>
                                  {metaSub ? ` · ${metaSub}` : ''}
                                  {entity.customerValue ? ` · Value: $${entity.customerValue}` : ''}
                                </p>
                              </div>
                              <Badge variant={entity.riskTier === 'critical' ? 'danger' : entity.riskTier === 'high' ? 'warning' : 'info'} size="sm">
                                {entity.riskTier || 'high'}
                              </Badge>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Top Recommendations */}
                  <div className="border border-blue-100 rounded-lg overflow-hidden">
                    <div className="px-4 py-3 bg-blue-50 border-b border-blue-100 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <FiTarget className="h-4 w-4 text-blue-500" />
                        <span className="font-semibold text-sm text-blue-700">Top Recommendations</span>
                      </div>
                      <span className="text-xs text-blue-500">{retentionData?.recommendations?.length || 0} shown</span>
                    </div>
                    {(retentionData?.recommendations || []).length === 0 ? (
                      <div className="p-6 text-center text-slate-500 text-sm space-y-2">
                        <p className="font-medium text-slate-700">No recommendations generated yet</p>
                        <p className="text-xs text-slate-400">
                          Click "Run Retention Engine" above to generate tailored interventions, discounts, and retention plans.
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          icon={FiZap}
                          loading={isGeneratingRetention}
                          onClick={handleGenerateRetention}
                          className="mt-2 text-xs"
                        >
                          Generate Now
                        </Button>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                        {retentionData.recommendations.map((rec, i) => {
                          const title = rec.primaryRecommendation?.title || rec.strategy || rec.actionType || (rec.offerType && rec.offerType !== 'none' ? rec.offerType.replace(/_/g, ' ') : null) || 'Retention Intervention';
                          const priority = rec.primaryRecommendation?.priority || rec.priorityTier || rec.priority || 'medium';
                          const description = rec.primaryRecommendation?.reason || rec.offerReason || rec.rationale || rec.description || (Array.isArray(rec.riskFactors) && rec.riskFactors.length > 0 ? `Identified factors: ${rec.riskFactors.join(', ')}` : 'Tailored intervention for retention retention');
                          return (
                            <div key={rec._id || i} className="px-4 py-3 hover:bg-slate-50">
                              <div className="flex items-center justify-between mb-1">
                                <p className="text-sm font-medium text-slate-900 truncate capitalize">{title}</p>
                                <Badge variant={priority === 'critical' ? 'danger' : priority === 'high' ? 'warning' : 'info'} size="sm">
                                  {priority}
                                </Badge>
                              </div>
                              <p className="text-xs text-slate-500 truncate">{description}</p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Call-to-action links */}
              <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-100">
                <Link to="/retention/dashboard" className="flex items-center gap-2 text-sm text-primary-600 hover:text-primary-700 font-medium">
                  <FiShield className="h-4 w-4" /> Retention Overview
                </Link>
                <Link to="/retention/approvals" className="flex items-center gap-2 text-sm text-amber-600 hover:text-amber-700 font-medium">
                  <FiZap className="h-4 w-4" /> Approval Center
                </Link>
                <Link to="/retention/agent" className="flex items-center gap-2 text-sm text-purple-600 hover:text-purple-700 font-medium">
                  <FiUsers className="h-4 w-4" /> Agent Activity
                </Link>
              </div>
            </div>
          )}

          {activeTab === 'preview' && (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    {previewColumns.map((col) => (
                      <th key={col} className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-slate-200">
                  {previewRows.map((row, rowIndex) => (
                    <tr key={rowIndex} className="hover:bg-slate-50">
                      {previewColumns.map((column) => (
                        <td key={`${rowIndex}-${column}`} className="px-4 py-3 whitespace-nowrap text-sm text-slate-700">
                          {row[column] === '' || row[column] === null || row[column] === undefined ? '—' : String(row[column])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="bg-slate-50 px-4 py-3 border-t border-slate-200 text-center">
                <span className="text-sm text-slate-500">Showing first {previewRows.length} rows of {formatNumber(dataset.rows)}</span>
              </div>
              {previewRows.length === 0 && (
                <div className="p-6 text-center text-slate-500">No preview rows available for this dataset.</div>
              )}
            </div>
          )}

          {activeTab === 'statistics' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 font-medium text-slate-900">Column Names</div>
                  <div className="p-4 flex flex-wrap gap-2">
                    {(dataset.columnNames || []).map((column) => (
                      <span key={column} className="px-2 py-1 bg-slate-100 text-slate-700 text-xs rounded-md">
                        {column}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 font-medium text-slate-900">Missing Values</div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200">
                      <thead className="bg-white">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Column</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Missing</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {Object.entries(dataset.missingValues || {}).map(([column, value]) => (
                          <tr key={column}>
                            <td className="px-4 py-3 text-sm text-slate-700">{column}</td>
                            <td className="px-4 py-3 text-sm text-slate-700">{formatNumber(value)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 font-medium text-slate-900">Basic Statistics</div>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-white">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Column</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Type</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Non-null</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Missing</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Min</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Max</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Mean</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {(dataset.columnNames || []).map((column) => {
                        const stats = (dataset.basicStats && dataset.basicStats[column]) || {};
                        return (
                          <tr key={column}>
                            <td className="px-4 py-3 text-sm text-slate-700">{column}</td>
                            <td className="px-4 py-3 text-sm text-slate-700">{(dataset.columnTypes && dataset.columnTypes[column]) || 'unknown'}</td>
                            <td className="px-4 py-3 text-sm text-slate-700">{formatNumber(stats.nonNullCount ?? 0)}</td>
                            <td className="px-4 py-3 text-sm text-slate-700">{formatNumber(stats.missingCount ?? 0)}</td>
                            <td className="px-4 py-3 text-sm text-slate-700">{stats.min ?? '—'}</td>
                            <td className="px-4 py-3 text-sm text-slate-700">{stats.max ?? '—'}</td>
                            <td className="px-4 py-3 text-sm text-slate-700">{stats.mean ?? '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-500 mb-4">Activity log for this specific dataset version.</p>
              <div className="border-l-2 border-slate-200 ml-3 pl-4 space-y-6">
                {historyItems.map((entry, index) => (
                  <div key={entry._id || index} className="relative">
                    <div className="absolute -left-[23px] top-1 h-3 w-3 rounded-full bg-primary-500 ring-4 ring-white"></div>
                    <p className="text-sm font-medium text-slate-900 capitalize">{entry.action}</p>
                    <p className="text-xs text-slate-500">{formatDate(entry.timestamp || dataset.createdAt)}</p>
                    {entry.details && <p className="mt-1 text-sm text-slate-600">{entry.details}</p>}
                  </div>
                ))}
                {historyItems.length === 0 && (
                  <div className="text-sm text-slate-500">No history available for this dataset.</div>
                )}
              </div>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
};

export default DatasetDetailsPage;
