import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  FiArrowLeft, FiAlertTriangle, FiUser, FiShield, FiActivity,
  FiMessageSquare, FiCopy, FiCheckCircle, FiPlus, FiInfo, FiSend, FiMail,
  FiCpu, FiBarChart2, FiTrendingUp, FiTrendingDown, FiSliders, FiRefreshCw, FiCheck
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Modal from '../../components/common/Modal';
import { useToast } from '../../context/ToastContext';
import { retentionService, xaiService } from '../../services/retentionService';

const RISK_BADGE_VARIANTS = {
  critical: 'danger', high: 'warning', medium: 'warning', low: 'success'
};
const PRIORITY_COLOR = {
  critical: 'text-red-600', high: 'text-orange-600', medium: 'text-yellow-600', low: 'text-green-600'
};

const SectionHeader = ({ icon: Icon, title }) => (
  <div className="flex items-center gap-2 mb-4">
    <Icon className="h-5 w-5 text-primary-500" />
    <h3 className="font-semibold text-slate-800 text-lg">{title}</h3>
  </div>
);

const EntityDetailPage = () => {
  const { datasetId, entityId } = useParams();
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [commDraft, setCommDraft] = useState(null);
  const [commLoading, setCommLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('lks899439@gmail.com');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailSentResult, setEmailSentResult] = useState(null);

  // Log action modal
  const [showActionModal, setShowActionModal] = useState(false);
  const [actionForm, setActionForm] = useState({
    actionType: 'contacted', status: 'contacted', notes: '', followUpDate: ''
  });
  const [savingAction, setSavingAction] = useState(false);

  // XAI / SHAP state
  const [shapData, setShapData] = useState(null);
  const [shapLoading, setShapLoading] = useState(false);
  const [shapError, setShapError] = useState(null);
  const [counterfactualData, setCounterfactualData] = useState(null);
  const [counterfactualLoading, setCounterfactualLoading] = useState(false);
  const [showCounterfactual, setShowCounterfactual] = useState(false);


  useEffect(() => { loadDetail(); }, [datasetId, entityId]);

  const loadDetail = async () => {
    setLoading(true);
    try {
      const res = await retentionService.getEntityDetail(datasetId, entityId);
      const data = res.data?.data || null;
      setDetail(data);

      // Attempt to load cached SHAP explanation if available
      try {
        const cachedRes = await xaiService.getCachedExplanation(datasetId, parseInt(entityId, 10));
        if (cachedRes.data?.data) {
          setShapData(cachedRes.data.data);
        }
      } catch (cacheErr) {
        // Cache miss is expected if not yet computed
      }
    } catch (err) {
      addToast(err.response?.data?.message || 'Entity not found', 'error');
    } finally { setLoading(false); }
  };

  // ── XAI Handlers ────────────────────────────────────────────────────────────
  const handleGenerateSHAP = async () => {
    if (!detail) return;
    setShapLoading(true);
    setShapError(null);
    try {
      const entityData = detail.recommendation?.entityData || {};
      const domain = detail.domain || 'customer';
      const res = await xaiService.explainEntity(
        datasetId, parseInt(entityId, 10), entityData, { domain }
      );
      setShapData(res.data?.data || null);
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to generate SHAP explanation';
      setShapError(msg);
      addToast(msg, 'error');
    } finally { setShapLoading(false); }
  };

  const handleGenerateCounterfactual = async () => {
    if (!detail) return;
    setCounterfactualLoading(true);
    try {
      const entityData = detail.recommendation?.entityData || {};
      const domain = detail.domain || 'customer';
      const res = await xaiService.explainCounterfactual(
        datasetId, parseInt(entityId, 10), entityData, { domain, targetProbability: 0.3 }
      );
      setCounterfactualData(res.data?.data || null);
      setShowCounterfactual(true);
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to generate counterfactuals';
      addToast(msg, 'error');
    } finally { setCounterfactualLoading(false); }
  };

  const handleGenerateCommunication = async () => {
    setCommLoading(true);
    try {
      const res = await retentionService.generateCommunication(datasetId, entityId);
      setCommDraft(res.data?.data || null);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to generate communication', 'error');
    } finally { setCommLoading(false); }
  };

  const handleCopy = () => {
    if (!commDraft) return;
    const text = `Subject: ${commDraft.subject}\n\n${commDraft.body}`;
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleSendEmail = async () => {
    if (!commDraft) return;
    setSendingEmail(true);
    try {
      const res = await retentionService.sendCommunication({
        datasetId,
        entityId,
        recipientEmail: recipientEmail || 'lks899439@gmail.com',
        subject: commDraft.subject,
        body: commDraft.body,
        actionType: domain === 'customer' ? 'discount_offered' : 'stay_interview'
      });
      const data = res.data?.data || {};
      setEmailSentResult(data);
      addToast(`Email successfully dispatched to ${data.recipient || recipientEmail}!`, 'success');
      loadDetail(); // Refresh the action history timeline
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to dispatch email', 'error');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleOpenInGmail = async () => {
    if (!commDraft) return;
    const target = recipientEmail || 'lks899439@gmail.com';
    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(target)}&su=${encodeURIComponent(commDraft.subject)}&body=${encodeURIComponent(commDraft.body)}`;
    window.open(gmailUrl, '_blank');
    
    try {
      await retentionService.createAction({
        datasetId,
        entityId,
        actionType: domain === 'customer' ? 'discount_offered' : 'stay_interview',
        status: 'offer_sent',
        notes: `Direct Gmail client opened for ${target}. Subject: ${commDraft.subject}`
      });
      addToast(`Opened Gmail composer for ${target}!`, 'success');
      loadDetail();
    } catch (err) {
      console.warn('Action logging note:', err);
    }
  };

  const handleLogAction = async () => {
    setSavingAction(true);
    try {
      await retentionService.createAction({
        datasetId,
        entityId,
        ...actionForm,
        followUpDate: actionForm.followUpDate || undefined
      });
      addToast('Action logged successfully', 'success');
      setShowActionModal(false);
      setActionForm({ actionType: 'contacted', status: 'contacted', notes: '', followUpDate: '' });
      loadDetail();
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to log action', 'error');
    } finally { setSavingAction(false); }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" text="Loading retention profile..." />
      </div>
    );
  }

  if (!detail) return null;

  const rec = detail.recommendation;
  const domain = detail.domain || 'customer';
  const entityLabel = domain === 'employee' ? 'Employee' : 'Customer';
  const entityData = rec?.entityData || {};

  // Helper: show entity field
  const showField = (label, value) => {
    if (!value && value !== 0) return null;
    return (
      <div key={label} className="flex justify-between py-1.5 border-b border-slate-100 last:border-0">
        <span className="text-sm text-slate-500">{label}</span>
        <span className="text-sm font-medium text-slate-900">{String(value)}</span>
      </div>
    );
  };

  const actionOptions = domain === 'customer' ? [
    { value: 'contacted', label: 'Contacted' },
    { value: 'discount_offered', label: 'Discount Offered' },
    { value: 'renewal_sent', label: 'Renewal Offer Sent' },
    { value: 'support_escalation', label: 'Support Escalation' },
    { value: 're_engagement_campaign', label: 'Re-engagement Campaign' },
    { value: 'loyalty_reward', label: 'Loyalty Reward' },
    { value: 'plan_adjustment', label: 'Plan Adjustment' },
    { value: 'follow_up_scheduled', label: 'Follow-up Scheduled' },
    { value: 'product_education', label: 'Product Education' },
    { value: 'no_action', label: 'No Action' },
    { value: 'other', label: 'Other' }
  ] : [
    { value: 'stay_interview', label: 'Stay Interview' },
    { value: 'compensation_review', label: 'Compensation Review' },
    { value: 'career_discussion', label: 'Career Discussion' },
    { value: 'workload_adjustment', label: 'Workload Adjustment' },
    { value: 'training_plan', label: 'Training Plan' },
    { value: 'manager_meeting', label: 'Manager Meeting' },
    { value: 'flexible_work', label: 'Flexible Work Arrangement' },
    { value: 'engagement_intervention', label: 'Engagement Intervention' },
    { value: 'no_action', label: 'No Action' },
    { value: 'other', label: 'Other' }
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="outline" icon={FiArrowLeft} onClick={() => navigate(-1)}>Back</Button>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {entityLabel} Retention Profile — #{entityId}
          </h1>
          <p className="text-slate-500 text-sm mt-0.5">
            Full retention intelligence for this {entityLabel.toLowerCase()}.
          </p>
        </div>
        <Button className="ml-auto" icon={FiPlus} onClick={() => setShowActionModal(true)}>
          Log Action
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column */}
        <div className="space-y-6">
          {/* A. Entity Information */}
          <Card>
            <SectionHeader icon={FiUser} title={`${entityLabel} Information`} />
            <div>
              {Object.entries(entityData).slice(0, 12).map(([k, v]) => showField(k, v))}
              {Object.keys(entityData).length === 0 && (
                <p className="text-slate-400 text-sm">
                  Raw entity data not available. Run recommendations again with schema-mapped data.
                </p>
              )}
            </div>
          </Card>

          {/* C. Segment Info */}
          <Card>
            <SectionHeader icon={FiActivity} title={`${entityLabel} Segment`} />
            {rec?.segmentLabel ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Badge variant="primary">{rec.segmentLabel}</Badge>
                  {rec.segmentId !== null && <span className="text-xs text-slate-400">Cluster {rec.segmentId}</span>}
                </div>
                <p className="text-sm text-slate-600">
                  This {entityLabel.toLowerCase()} belongs to the <strong>{rec.segmentLabel}</strong> segment
                  based on K-Means clustering analysis.
                </p>
              </div>
            ) : (
              <p className="text-slate-400 text-sm">Segment information unavailable. Run Segmentation first.</p>
            )}
          </Card>
        </div>

        {/* Right column (spans 2) */}
        <div className="lg:col-span-2 space-y-6">
          {/* B. Risk Information */}
          <Card>
            <SectionHeader icon={FiAlertTriangle} title="Risk Information" />
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="text-center p-4 bg-slate-50 rounded-lg">
                <div className={`text-3xl font-bold ${(rec?.riskScore || 0) > 75 ? 'text-red-600' : (rec?.riskScore || 0) > 50 ? 'text-orange-600' : 'text-yellow-600'}`}>
                  {Math.round(rec?.riskScore || 0)}
                </div>
                <div className="text-xs text-slate-500 mt-1">Risk Score</div>
              </div>
              <div className="text-center p-4 bg-slate-50 rounded-lg">
                <Badge variant={RISK_BADGE_VARIANTS[rec?.riskTier] || 'default'} className="text-sm">
                  {rec?.riskTier || '—'}
                </Badge>
                <div className="text-xs text-slate-500 mt-2">Risk Tier</div>
              </div>
              <div className="text-center p-4 bg-slate-50 rounded-lg">
                <div className="text-2xl font-bold text-slate-800">
                  {rec?.churnProbability ? `${Math.round(rec.churnProbability * 100)}%` : '—'}
                </div>
                <div className="text-xs text-slate-500 mt-1">{domain === 'employee' ? 'Attrition' : 'Churn'} Probability</div>
              </div>
              <div className="text-center p-4 bg-slate-50 rounded-lg">
                <div className={`text-xl font-bold capitalize ${PRIORITY_COLOR[rec?.priorityTier] || 'text-slate-800'}`}>
                  {rec?.priorityTier || '—'}
                </div>
                <div className="text-xs text-slate-500 mt-1">Priority Tier</div>
              </div>
            </div>
            {!rec?.valueAvailable && (
              <p className="text-xs text-slate-400 mt-3 flex items-center gap-1">
                <FiInfo className="h-3 w-3" />
                {entityLabel} value unavailable — priority based on risk score only.
              </p>
            )}
          </Card>

          {/* D. Why At Risk? — Explainable AI (SHAP) */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FiCpu className="h-5 w-5 text-indigo-600" />
                <div>
                  <h3 className="font-semibold text-slate-800 text-lg">Why At Risk? — Explainable AI (SHAP)</h3>
                  <p className="text-xs text-slate-500">
                    Exact mathematical feature attributions from trained machine learning models.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={shapData ? "outline" : "primary"}
                  icon={shapLoading ? FiActivity : shapData ? FiRefreshCw : FiCpu}
                  onClick={handleGenerateSHAP}
                  disabled={shapLoading}
                >
                  {shapLoading ? 'Computing SHAP...' : shapData ? 'Re-calculate SHAP' : 'Generate SHAP Analysis'}
                </Button>
                {shapData && (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={counterfactualLoading ? FiActivity : FiSliders}
                    onClick={handleGenerateCounterfactual}
                    disabled={counterfactualLoading}
                  >
                    {counterfactualLoading ? 'Simulating...' : 'Simulate Interventions'}
                  </Button>
                )}
              </div>
            </div>

            {shapLoading && (
              <div className="py-8 text-center bg-slate-50 rounded-lg border border-slate-100">
                <LoadingSpinner size="md" text="Computing SHAP values and additivity verification..." />
                <p className="text-xs text-slate-400 mt-2">
                  Decomposing model predictions into individual feature contributions without refitting...
                </p>
              </div>
            )}

            {shapError && !shapLoading && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 mb-4 flex items-start gap-2">
                <FiAlertTriangle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">SHAP Explanation Error:</span> {shapError}
                </div>
              </div>
            )}

            {shapData && !shapLoading ? (
              <div className="space-y-5">
                {/* Business-friendly summary */}
                {shapData.business_summary && (
                  <div className="p-4 bg-indigo-50/70 border border-indigo-100 rounded-lg">
                    <div className="flex items-center gap-2 text-indigo-900 font-semibold text-xs uppercase tracking-wide mb-1">
                      <FiInfo className="h-4 w-4 text-indigo-600" />
                      Executive Summary & Risk Drivers
                    </div>
                    <p className="text-sm text-slate-800 leading-relaxed font-medium">
                      {shapData.business_summary}
                    </p>
                  </div>
                )}

                {/* Model & Explainer Metadata Banner */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                  <div className="flex items-center gap-3">
                    <span>
                      <strong>Model:</strong> {shapData.model_name} (v{shapData.model_version})
                    </span>
                    <span>•</span>
                    <span>
                      <strong>Explainer:</strong> {shapData.explainer_type}
                    </span>
                    <span>•</span>
                    <span>
                      <strong>Base Value:</strong> {shapData.base_value}
                    </span>
                  </div>
                  {shapData.additivity_check?.passes && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-medium border border-emerald-200">
                      <FiCheckCircle className="h-3 w-3 text-emerald-600" />
                      Additivity Verified (Δ = {shapData.additivity_check.delta})
                    </span>
                  )}
                </div>

                {/* SHAP Feature Contribution Bars */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Top Feature Contributions to Risk Score
                    </h4>
                    <span className="text-xs text-slate-400">
                      Red = Increases Risk (+) | Green = Decreases Risk (-)
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {(shapData.feature_importances || []).slice(0, 8).map((fi, i) => {
                      const isPositive = fi.direction === 'increases_risk';
                      const absVal = Math.abs(fi.shap_value);
                      // Normalized width against top feature
                      const maxVal = Math.max(...(shapData.feature_importances || []).map(f => Math.abs(f.shap_value))) || 1;
                      const widthPct = Math.min(100, Math.max(8, (absVal / maxVal) * 100));

                      return (
                        <div key={fi.feature || i} className="p-2.5 bg-slate-50 border border-slate-100 rounded-lg hover:border-slate-300 transition-colors">
                          <div className="flex items-center justify-between gap-2 mb-1.5 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-800">{fi.label || fi.feature}</span>
                              {fi.raw_value !== undefined && fi.raw_value !== null && (
                                <span className="text-slate-500 font-mono bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                  {String(fi.raw_value)}
                                </span>
                              )}
                              {fi.actionable ? (
                                <span className="bg-emerald-100 text-emerald-800 text-[10px] font-semibold px-1.5 py-0.2 rounded">
                                  Actionable
                                </span>
                              ) : (
                                <span className="bg-slate-200 text-slate-600 text-[10px] font-medium px-1.5 py-0.2 rounded">
                                  Fixed
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 font-mono font-semibold">
                              {isPositive ? (
                                <span className="text-red-600 flex items-center gap-0.5">
                                  <FiTrendingUp className="h-3 w-3" />
                                  +{fi.shap_value.toFixed(4)}
                                </span>
                              ) : (
                                <span className="text-emerald-600 flex items-center gap-0.5">
                                  <FiTrendingDown className="h-3 w-3" />
                                  {fi.shap_value.toFixed(4)}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Progress / Contribution bar */}
                          <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden flex">
                            <div
                              className={`h-2 rounded-full ${isPositive ? 'bg-red-500' : 'bg-emerald-500'}`}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Counterfactual Interventions Drawer / Display */}
                {(counterfactualData || (shapData.counterfactuals && shapData.counterfactuals.length > 0)) && (
                  <div className="mt-4 p-4 bg-emerald-50/50 border border-emerald-200 rounded-lg">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <FiSliders className="h-4 w-4 text-emerald-700" />
                        <h4 className="text-xs font-bold text-emerald-950 uppercase tracking-wide">
                          Actionable Counterfactual Interventions (What-If)
                        </h4>
                      </div>
                      {counterfactualData?.target_probability && (
                        <span className="text-xs font-semibold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded">
                          Target Risk: &lt; {Math.round(counterfactualData.target_probability * 100)}%
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-emerald-900 mb-3">
                      Simulated impact of modifying actionable features. Non-actionable factors (age, tenure history, demographics) are excluded from counterfactual analysis.
                    </p>

                    <div className="space-y-2">
                      {(counterfactualData?.counterfactual_recommendations || shapData.counterfactuals || []).map((cf, i) => (
                        <div key={i} className="p-3 bg-white border border-emerald-100 rounded-md shadow-xs flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-800">{cf.label || cf.feature}</span>
                              {cf.current_raw_value !== undefined && (
                                <span className="text-[11px] text-slate-500">
                                  (Current: {String(cf.current_raw_value)})
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-700 font-medium">{cf.intervention}</p>
                          </div>
                          {cf.estimated_probability_reduction !== null && cf.estimated_probability_reduction !== undefined ? (
                            <div className="text-right flex-shrink-0">
                              <span className="inline-block px-2 py-1 bg-emerald-100 text-emerald-800 text-xs font-bold rounded">
                                ↓ {(cf.estimated_probability_reduction * 100).toFixed(1)}% Risk
                              </span>
                              <div className="text-[10px] text-slate-400 mt-0.5">Model Simulation</div>
                            </div>
                          ) : (
                            <div className="text-right flex-shrink-0">
                              <span className="inline-block px-2 py-0.5 bg-slate-100 text-slate-600 text-[10px] font-medium rounded">
                                SHAP Priority
                              </span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : !shapLoading ? (
              <div className="space-y-4">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                  <div className="text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">Explainable AI (SHAP) Available:</span> Click to decompose the predictive model's output into exact feature contributions.
                  </div>
                  <Button size="sm" variant="primary" icon={FiCpu} onClick={handleGenerateSHAP}>
                    Run SHAP Analysis
                  </Button>
                </div>

                {/* Fallback to business rules if SHAP not yet computed */}
                {rec?.riskFactors?.length > 0 ? (
                  <div>
                    <p className="text-xs text-slate-400 mb-2 font-medium">Standard Business Rule Indicators:</p>
                    <ul className="space-y-2">
                      {rec.riskFactors.map((factor, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-0.5 h-5 w-5 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                            <span className="text-red-600 text-xs font-bold">{i + 1}</span>
                          </span>
                          <span className="text-sm text-slate-700">{factor}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-slate-400 text-sm">No specific risk factors detected from available fields.</p>
                )}
              </div>
            ) : null}
          </Card>

          {/* E. Retention Recommendation */}
          <Card>
            <SectionHeader icon={FiShield} title="Retention Recommendation" />
            {rec?.primaryRecommendation ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-slate-900">{rec.primaryRecommendation.title}</h4>
                  <Badge variant={RISK_BADGE_VARIANTS[rec.primaryRecommendation.priority] || 'default'}>
                    {rec.primaryRecommendation.priority} priority
                  </Badge>
                </div>
                <div className="bg-slate-50 rounded-lg p-4 space-y-3">
                  <div>
                    <span className="text-xs font-medium text-slate-500 uppercase">Reason</span>
                    <p className="text-sm text-slate-700 mt-1">{rec.primaryRecommendation.reason}</p>
                  </div>
                  <div>
                    <span className="text-xs font-medium text-slate-500 uppercase">Suggested Action</span>
                    <p className="text-sm text-slate-700 mt-1">{rec.primaryRecommendation.suggestedAction}</p>
                  </div>
                  {rec.primaryRecommendation.expectedOutcome && (
                    <div>
                      <span className="text-xs font-medium text-slate-500 uppercase">Expected Outcome</span>
                      <p className="text-sm text-slate-700 mt-1">{rec.primaryRecommendation.expectedOutcome}</p>
                    </div>
                  )}
                </div>
                {rec.offerType && rec.offerType !== 'none' && (
                  <div className="border border-primary-200 bg-primary-50 rounded-lg p-3">
                    <span className="text-xs font-medium text-primary-700 uppercase">Suggested Offer</span>
                    <p className="text-sm text-primary-800 mt-1 font-medium">
                      {rec.offerType.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                    </p>
                    <p className="text-xs text-primary-600 mt-0.5">{rec.offerReason}</p>
                  </div>
                )}

                {rec.recommendations?.length > 1 && (
                  <div>
                    <p className="text-xs font-medium text-slate-500 uppercase mb-2">
                      Additional Recommendations ({rec.recommendations.length - 1})
                    </p>
                    <div className="space-y-2">
                      {rec.recommendations.slice(1).map((r, i) => (
                        <div key={i} className="bg-slate-50 rounded p-3 flex items-start gap-3">
                          <Badge variant={RISK_BADGE_VARIANTS[r.priority] || 'default'} className="flex-shrink-0">
                            {r.priority}
                          </Badge>
                          <div>
                            <p className="text-sm font-medium text-slate-700">{r.title}</p>
                            <p className="text-xs text-slate-500 mt-0.5">{r.reason}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-slate-400 text-sm">No recommendation generated. Risk may be low or recommendations not yet generated.</p>
            )}
          </Card>

          {/* Communication Generator & Dispatcher */}
          <Card>
            <SectionHeader icon={FiMessageSquare} title="Retention Communication & Email Dispatch" />
            <p className="text-sm text-slate-500 mb-4">
              Generate and immediately dispatch tailored retention offers. By default, messages are sent to your guide (<strong>lks899439@gmail.com</strong>) for live project demonstration.
            </p>
            {!commDraft ? (
              <Button
                onClick={handleGenerateCommunication}
                disabled={commLoading}
                icon={commLoading ? FiActivity : FiMessageSquare}
                variant="outline"
              >
                {commLoading ? 'Generating Message...' : 'Generate Communication'}
              </Button>
            ) : (
              <div className="space-y-4">
                {/* Destination email input */}
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1 flex items-center gap-1.5">
                    <FiMail className="text-primary-600" />
                    Recipient Email (Demonstration Target)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={recipientEmail}
                      onChange={(e) => setRecipientEmail(e.target.value)}
                      placeholder="lks899439@gmail.com"
                      className="flex-1 text-sm bg-white border border-slate-300 rounded-md px-3 py-1.5 focus:outline-none focus:border-primary-500 font-medium"
                    />
                    <Button
                      onClick={handleSendEmail}
                      disabled={sendingEmail || !recipientEmail}
                      icon={sendingEmail ? FiActivity : FiSend}
                      variant="primary"
                      size="sm"
                    >
                      {sendingEmail ? 'Dispatching...' : 'Send Live Email'}
                    </Button>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Clicking <strong>Send Live Email</strong> sends the actual retention offer to this inbox and logs the action in your timeline below.
                  </p>
                </div>

                {emailSentResult && (
                  <div className="bg-green-50 border border-green-200 rounded-lg p-3 flex items-start gap-2">
                    <FiCheckCircle className="text-green-600 h-5 w-5 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-green-900">Email Dispatched Successfully!</p>
                      <p className="text-xs text-green-700 mt-0.5">
                        Delivered to <strong>{emailSentResult.recipient}</strong>. Action has been recorded in the Retention Action History.
                      </p>
                      {emailSentResult.previewUrl && (
                        <a
                          href={emailSentResult.previewUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-primary-600 underline font-medium mt-1 inline-block"
                        >
                          View Live Email Dispatch Preview ↗
                        </a>
                      )}
                    </div>
                  </div>
                )}

                <div className="bg-slate-50 rounded-lg p-4">
                  <p className="text-xs font-medium text-slate-500 uppercase mb-1">Subject</p>
                  <p className="text-sm font-medium text-slate-900">{commDraft.subject}</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-4">
                  <p className="text-xs font-medium text-slate-500 uppercase mb-2">Message</p>
                  <pre className="text-sm text-slate-700 whitespace-pre-wrap font-sans">{commDraft.body}</pre>
                </div>
                <div className="flex flex-wrap gap-3 pt-2">
                  <Button
                    icon={FiMail}
                    onClick={handleOpenInGmail}
                    variant="primary"
                    className="bg-red-600 hover:bg-red-700 text-white"
                  >
                    ⚡ Open & Send via Gmail
                  </Button>
                  <Button
                    icon={sendingEmail ? FiActivity : FiSend}
                    onClick={handleSendEmail}
                    disabled={sendingEmail || !recipientEmail}
                    variant="secondary"
                  >
                    {sendingEmail ? 'Dispatching...' : `Send via Background SMTP`}
                  </Button>
                  <Button icon={copied ? FiCheckCircle : FiCopy} variant="outline" onClick={handleCopy}>
                    {copied ? 'Copied!' : 'Copy Text'}
                  </Button>
                  <Button variant="ghost" size="sm" icon={FiActivity} onClick={handleGenerateCommunication}>
                    Regenerate
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {/* F. Action History */}
          <Card>
            <SectionHeader icon={FiCheckCircle} title="Retention Action History" />
            {detail.actionHistory?.length > 0 ? (
              <div className="space-y-3">
                {detail.actionHistory.map((action, i) => (
                  <div key={i} className="flex items-start gap-3 p-3 bg-slate-50 rounded-lg">
                    <div className="flex-shrink-0 mt-0.5">
                      <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center">
                        <FiActivity className="h-4 w-4 text-primary-600" />
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-slate-800 capitalize">
                          {action.actionType?.replace(/_/g, ' ')}
                        </span>
                        <Badge variant={action.status === 'retained' ? 'success' : action.status === 'churned' ? 'danger' : 'default'}>
                          {action.status}
                        </Badge>
                      </div>
                      {action.notes && <p className="text-xs text-slate-500 mt-1">{action.notes}</p>}
                      {action.outcome && action.outcome !== 'pending' && (
                        <p className="text-xs font-medium mt-1 capitalize">
                          Outcome: <span className={action.outcome === 'retained' ? 'text-green-600' : 'text-red-600'}>{action.outcome}</span>
                        </p>
                      )}
                      <p className="text-xs text-slate-400 mt-1">
                        {new Date(action.createdAt).toLocaleDateString()} —{' '}
                        {action.userId?.fullName || 'User'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-slate-400 text-sm">No actions recorded yet. Log the first intervention above.</p>
            )}
          </Card>
        </div>
      </div>

      {/* Log Action Modal */}
      <Modal
        isOpen={showActionModal}
        onClose={() => setShowActionModal(false)}
        title={`Log Retention Action — ${entityLabel} #${entityId}`}
        size="md"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Action Type</label>
            <select
              className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
              value={actionForm.actionType}
              onChange={(e) => setActionForm(f => ({ ...f, actionType: e.target.value }))}
            >
              {actionOptions.map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
            <select
              className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
              value={actionForm.status}
              onChange={(e) => setActionForm(f => ({ ...f, status: e.target.value }))}
            >
              <option value="pending">Pending</option>
              <option value="contacted">Contacted</option>
              <option value="offer_sent">Offer Sent</option>
              <option value="follow_up_required">Follow-up Required</option>
              <option value="successful">Successful</option>
              <option value="retained">Retained</option>
              <option value="churned">Churned</option>
              <option value="failed">Failed</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
            <textarea
              rows={3}
              className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
              placeholder="Add notes about this action..."
              value={actionForm.notes}
              onChange={(e) => setActionForm(f => ({ ...f, notes: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Follow-up Date (optional)</label>
            <input
              type="date"
              className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
              value={actionForm.followUpDate}
              onChange={(e) => setActionForm(f => ({ ...f, followUpDate: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setShowActionModal(false)}>Cancel</Button>
            <Button onClick={handleLogAction} disabled={savingAction}>
              {savingAction ? 'Saving...' : 'Log Action'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default EntityDetailPage;
