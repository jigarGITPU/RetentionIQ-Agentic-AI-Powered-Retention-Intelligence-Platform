import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  FiArrowLeft, FiTarget, FiTrendingUp, FiUsers, FiActivity, FiPlus, FiCheckCircle
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import StatsCard from '../../components/common/StatsCard';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Modal from '../../components/common/Modal';
import { useToast } from '../../context/ToastContext';
import { retentionService } from '../../services/retentionService';
import BarChartComponent from '../../components/charts/BarChartComponent';
import PieChartComponent from '../../components/charts/PieChartComponent';

const STATUS_BADGE = {
  active: 'success', draft: 'neutral', paused: 'warning', completed: 'info'
};

const CampaignDetailPage = () => {
  const { campaignId } = useParams();
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [savingAction, setSavingAction] = useState(false);

  const [actionForm, setActionForm] = useState({
    entityId: '1',
    actionType: 'discount_offered',
    status: 'retained',
    notes: 'Customer accepted retention offer and renewed contract.'
  });

  useEffect(() => { loadDetail(); }, [campaignId]);

  const loadDetail = async () => {
    setLoading(true);
    try {
      const res = await retentionService.getCampaignDetail(campaignId);
      setData(res.data?.data || null);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to load campaign', 'error');
    } finally { setLoading(false); }
  };

  const handleRecordAction = async () => {
    if (!data?.campaign?.datasetId || !actionForm.entityId) {
      addToast('Entity ID is required', 'error');
      return;
    }
    setSavingAction(true);
    try {
      await retentionService.createAction({
        datasetId: data.campaign.datasetId,
        campaignId,
        entityId: actionForm.entityId,
        actionType: actionForm.actionType,
        status: actionForm.status,
        notes: actionForm.notes
      });
      addToast('Campaign action recorded and metrics updated!', 'success');
      setShowModal(false);
      loadDetail();
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to record campaign action', 'error');
    } finally {
      setSavingAction(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" text="Loading campaign performance..." />
      </div>
    );
  }

  if (!data) return null;

  const { campaign, metrics, actionStatusBreakdown, outcomeBreakdown, actionTypeBreakdown } = data;
  const s = campaign?.stats || {};
  const m = metrics || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button variant="outline" icon={FiArrowLeft} onClick={() => navigate(-1)}>Back</Button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-900">{campaign?.name}</h1>
              <Badge variant={STATUS_BADGE[campaign?.status] || 'neutral'}>{campaign?.status}</Badge>
            </div>
            {campaign?.description && <p className="text-slate-500 text-sm mt-0.5">{campaign.description}</p>}
          </div>
        </div>
        <Button icon={FiPlus} onClick={() => setShowModal(true)}>
          Record Campaign Action
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatsCard title="Targeted" value={s.targeted || 0} icon={FiUsers} accentColor="primary" />
        <StatsCard title="Contacted" value={s.contacted || 0} icon={FiActivity} accentColor="primary" />
        <StatsCard title="Retained" value={s.retained || 0} icon={FiTrendingUp} accentColor="success" />
        <StatsCard title="Churned" value={s.churned || 0} icon={FiTarget} accentColor="danger" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="text-center py-6">
          <div className="text-4xl font-bold text-green-600">{m.retentionRate ?? 0}%</div>
          <div className="text-sm font-medium text-slate-600 mt-1">Retention Rate</div>
          <div className="text-xs text-slate-400 mt-0.5">(Retained / Targeted)</div>
        </Card>
        <Card className="text-center py-6">
          <div className="text-4xl font-bold text-blue-600">{m.responseRate ?? 0}%</div>
          <div className="text-sm font-medium text-slate-600 mt-1">Response Rate</div>
          <div className="text-xs text-slate-400 mt-0.5">(Responded / Contacted)</div>
        </Card>
        <Card className="text-center py-6">
          <div className="text-4xl font-bold text-indigo-600">{m.conversionRate ?? 0}%</div>
          <div className="text-sm font-medium text-slate-600 mt-1">Conversion Rate</div>
          <div className="text-xs text-slate-400 mt-0.5">(Retained / Contacted)</div>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card title="Action Status Breakdown">
          {actionStatusBreakdown?.length > 0 ? (
            <PieChartComponent
              data={actionStatusBreakdown.map(a => ({ name: a._id, value: a.count }))}
              dataKey="value"
              nameKey="name"
            />
          ) : (
            <div className="text-center py-8">
              <p className="text-slate-400 text-sm">No actions recorded</p>
              <p className="text-xs text-slate-400 mt-1">Click "+ Record Campaign Action" to log an outcome</p>
            </div>
          )}
        </Card>

        <Card title="Outcome Distribution">
          {outcomeBreakdown?.length > 0 ? (
            <PieChartComponent
              data={outcomeBreakdown.map(o => ({ name: o._id || 'pending', value: o.count }))}
              dataKey="value"
              nameKey="name"
            />
          ) : (
            <div className="text-center py-8">
              <p className="text-slate-400 text-sm">No outcomes recorded</p>
              <p className="text-xs text-slate-400 mt-1">Log retained/churned outcomes</p>
            </div>
          )}
        </Card>

        <Card title="Action Type Distribution">
          {actionTypeBreakdown?.length > 0 ? (
            <BarChartComponent
              data={actionTypeBreakdown.map(a => ({
                name: (a._id || 'other').replace(/_/g, ' '),
                value: a.count
              }))}
              dataKey="value"
              nameKey="name"
              color="#6366f1"
            />
          ) : (
            <div className="text-center py-8">
              <p className="text-slate-400 text-sm">No action types recorded</p>
              <p className="text-xs text-slate-400 mt-1">Actions will appear here</p>
            </div>
          )}
        </Card>
      </div>

      {/* Campaign criteria */}
      <Card title="Targeting Criteria">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-slate-500 uppercase font-medium mb-1">Risk Tiers</p>
            <div className="flex flex-wrap gap-1">
              {campaign?.targetCriteria?.riskTiers?.map(t => (
                <Badge key={t} variant={t === 'critical' ? 'danger' : t === 'high' ? 'warning' : 'neutral'}>
                  {t}
                </Badge>
              )) || <span className="text-sm text-slate-400">All</span>}
            </div>
          </div>
          <div>
            <p className="text-xs text-slate-500 uppercase font-medium mb-1">Priority Tier</p>
            <span className="text-sm text-slate-700 capitalize">
              {campaign?.targetCriteria?.priorityTier || 'All'}
            </span>
          </div>
          <div>
            <p className="text-xs text-slate-500 uppercase font-medium mb-1">Min Risk Score</p>
            <span className="text-sm text-slate-700">
              {campaign?.targetCriteria?.minRiskScore ?? '—'}
            </span>
          </div>
          <div>
            <p className="text-xs text-slate-500 uppercase font-medium mb-1">Channel</p>
            <span className="text-sm text-slate-700 capitalize">{campaign?.channel || 'Manual'}</span>
          </div>
        </div>
      </Card>

      {/* Record Action Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={`Record Action for Campaign: ${campaign?.name}`}
        size="md"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Target Entity ID *</label>
            <input
              type="text"
              className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
              placeholder="e.g. 1"
              value={actionForm.entityId}
              onChange={(e) => setActionForm(f => ({ ...f, entityId: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Action Type</label>
            <select
              className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
              value={actionForm.actionType}
              onChange={(e) => setActionForm(f => ({ ...f, actionType: e.target.value }))}
            >
              <option value="discount_offered">Discount Offered</option>
              <option value="contract_renewal">Contract Renewal Offered</option>
              <option value="loyalty_reward">Loyalty VIP Reward</option>
              <option value="priority_support">Priority Support</option>
              <option value="stay_interview">Stay Interview</option>
              <option value="workload_review">Workload Review</option>
              <option value="compensation_review">Compensation Review</option>
              <option value="contacted">General Outreach</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Outcome Status</label>
            <select
              className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
              value={actionForm.status}
              onChange={(e) => setActionForm(f => ({ ...f, status: e.target.value }))}
            >
              <option value="retained">Retained (Success 🎉)</option>
              <option value="contacted">Contacted (In Progress)</option>
              <option value="offer_sent">Offer Sent</option>
              <option value="churned">Churned (Lost)</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
            <textarea
              rows={2}
              className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
              value={actionForm.notes}
              onChange={(e) => setActionForm(f => ({ ...f, notes: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button onClick={handleRecordAction} disabled={savingAction}>
              {savingAction ? 'Recording...' : 'Save & Update Metrics'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default CampaignDetailPage;
