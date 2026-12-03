import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FiTarget, FiPlus, FiEdit2, FiPause, FiCheckCircle, FiPlay, FiRefreshCw
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import Modal from '../../components/common/Modal';
import { useToast } from '../../context/ToastContext';
import { datasetService } from '../../services/datasetService';
import { retentionService } from '../../services/retentionService';

const STATUS_BADGE = {
  active: 'success', draft: 'neutral', paused: 'warning', completed: 'info'
};

const CampaignsPage = () => {
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [datasets, setDatasets] = useState([]);
  const [selectedDataset, setSelectedDataset] = useState('');
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [domain, setDomain] = useState('customer');

  const [form, setForm] = useState({
    name: '',
    description: '',
    riskTiers: ['critical', 'high'],
    priorityTier: 'all',
    minRiskScore: 50,
    channel: 'manual',
    offerType: '',
    startDate: ''
  });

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
        loadCampaigns(firstId);
      }
    } catch {
      addToast('Failed to load datasets', 'error');
    }
  };

  const loadCampaigns = async (id) => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await retentionService.getCampaigns(id);
      const data = res.data?.data || [];
      setCampaigns(data);
      const ds = datasets.find(d => (d._id || d.id) === id);
      setDomain(ds?.retentionType || 'customer');
    } catch (err) {
      if (err.response?.status !== 404) addToast('Failed to load campaigns', 'error');
      setCampaigns([]);
    } finally {
      setLoading(false);
    }
  };

  const handleDatasetChange = (id) => {
    setSelectedDataset(id);
    setCampaigns([]);
    if (id) loadCampaigns(id);
  };

  const handleCreateCampaign = async () => {
    if (!form.name || !selectedDataset) {
      addToast('Campaign name is required', 'error');
      return;
    }
    setSaving(true);
    try {
      await retentionService.createCampaign({
        datasetId: selectedDataset,
        name: form.name,
        description: form.description,
        targetCriteria: {
          riskTiers: form.riskTiers,
          priorityTier: form.priorityTier,
          minRiskScore: parseFloat(form.minRiskScore) || 50
        },
        channel: form.channel,
        offerType: form.offerType,
        startDate: form.startDate || new Date().toISOString()
      });
      addToast('Campaign created successfully!', 'success');
      setShowModal(false);
      setForm({ name: '', description: '', riskTiers: ['critical', 'high'], priorityTier: 'all', minRiskScore: 50, channel: 'manual', offerType: '', startDate: '' });
      loadCampaigns(selectedDataset);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to create campaign', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusUpdate = async (campaignId, newStatus) => {
    try {
      await retentionService.updateCampaign(campaignId, { status: newStatus });
      addToast(`Campaign marked as ${newStatus}`, 'success');
      loadCampaigns(selectedDataset);
    } catch {
      addToast('Failed to update campaign', 'error');
    }
  };

  const toggleRiskTier = (tier) => {
    setForm(f => ({
      ...f,
      riskTiers: f.riskTiers.includes(tier)
        ? f.riskTiers.filter(t => t !== tier)
        : [...f.riskTiers, tier]
    }));
  };

  const entityLabel = domain === 'employee' ? 'Employee' : 'Customer';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Retention Campaigns</h1>
          <p className="text-slate-500 mt-1">Design and manage targeted retention campaigns across risk segments.</p>
        </div>
        {selectedDataset && (
          <Button icon={FiPlus} onClick={() => setShowModal(true)}>
            Create Campaign
          </Button>
        )}
      </div>

      {/* Dataset selector */}
      <Card className="p-4">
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
      </Card>

      {loading ? (
        <Card className="p-12 flex justify-center">
          <LoadingSpinner size="lg" text="Loading campaigns..." />
        </Card>
      ) : campaigns.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {campaigns.map(campaign => {
            const s = campaign.stats || {};
            const m = campaign.metrics || {};
            return (
              <Card key={campaign._id} className="flex flex-col">
                <div className="flex items-start justify-between mb-3">
                  <h3 className="font-semibold text-slate-900 leading-tight">{campaign.name}</h3>
                  <Badge variant={STATUS_BADGE[campaign.status] || 'neutral'}>{campaign.status}</Badge>
                </div>
                {campaign.description && (
                  <p className="text-sm text-slate-500 mb-3 line-clamp-2">{campaign.description}</p>
                )}
                <div className="grid grid-cols-3 gap-2 mb-4">
                  {[
                    { label: 'Targeted', value: s.targeted || 0 },
                    { label: 'Contacted', value: s.contacted || 0 },
                    { label: 'Retained', value: s.retained || 0 },
                  ].map(({ label, value }) => (
                    <div key={label} className="bg-slate-50 rounded p-2 text-center">
                      <div className="text-lg font-bold text-slate-900">{value}</div>
                      <div className="text-xs text-slate-500">{label}</div>
                    </div>
                  ))}
                </div>
                {m.retentionRate !== undefined && (
                  <div className="mb-4">
                    <div className="flex justify-between text-xs text-slate-500 mb-1">
                      <span>Retention Rate</span>
                      <span className="font-medium">{m.retentionRate}%</span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-1.5">
                      <div
                        className="h-1.5 rounded-full bg-green-500"
                        style={{ width: `${m.retentionRate}%` }}
                      />
                    </div>
                  </div>
                )}
                <div className="flex gap-2 mt-auto pt-3 border-t border-slate-100">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/retention/campaigns/${campaign._id}`)}
                  >
                    View Details
                  </Button>
                  {campaign.status === 'active' && (
                    <Button
                      variant="outline"
                      size="sm"
                      icon={FiPause}
                      onClick={() => handleStatusUpdate(campaign._id, 'paused')}
                    >
                      Pause
                    </Button>
                  )}
                  {campaign.status === 'paused' && (
                    <Button
                      variant="outline"
                      size="sm"
                      icon={FiPlay}
                      onClick={() => handleStatusUpdate(campaign._id, 'active')}
                    >
                      Resume
                    </Button>
                  )}
                  {campaign.status !== 'completed' && (
                    <Button
                      variant="outline"
                      size="sm"
                      icon={FiCheckCircle}
                      onClick={() => handleStatusUpdate(campaign._id, 'completed')}
                    >
                      Complete
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : selectedDataset ? (
        <Card className="text-center py-12 px-6">
          <div className="mx-auto w-16 h-16 bg-primary-50 rounded-full flex items-center justify-center text-primary-600 mb-4">
            <FiTarget className="h-8 w-8" />
          </div>
          <h3 className="text-lg font-semibold text-slate-900">No Campaigns Created Yet</h3>
          <p className="mt-2 text-sm text-slate-500 max-w-md mx-auto">
            Group your interventions into structured retention campaigns to measure campaign effectiveness over time.
          </p>
          <div className="mt-6">
            <Button icon={FiPlus} onClick={() => setShowModal(true)}>
              Create First Campaign
            </Button>
          </div>
        </Card>
      ) : (
        <EmptyState
          title="Select a Dataset"
          description="Choose a dataset above to view and manage its retention campaigns."
          icon={FiTarget}
        />
      )}

      {/* Create Campaign Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title="Create Retention Campaign"
        size="lg"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Campaign Name *</label>
            <input
              type="text"
              className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
              placeholder="e.g., High-Value Customer Win-Back Q3"
              value={form.name}
              onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
              placeholder="Target objectives, team owner, or strategy..."
              value={form.description}
              onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Target Risk Tiers</label>
            <div className="flex gap-3 flex-wrap">
              {['critical', 'high', 'medium', 'low'].map(tier => (
                <label key={tier} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.riskTiers.includes(tier)}
                    onChange={() => toggleRiskTier(tier)}
                    className="rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                  />
                  <span className="text-sm capitalize">{tier}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Min Risk Score</label>
              <input
                type="number"
                min="0"
                max="100"
                className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
                value={form.minRiskScore}
                onChange={(e) => setForm(f => ({ ...f, minRiskScore: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Channel</label>
              <select
                className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
                value={form.channel}
                onChange={(e) => setForm(f => ({ ...f, channel: e.target.value }))}
              >
                <option value="manual">Manual Outreach</option>
                <option value="email">Email</option>
                <option value="sms">SMS</option>
                <option value="call">Phone Call</option>
                <option value="in_app">In-App Notification</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Offer Type / Incentive (optional)</label>
            <input
              type="text"
              className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
              placeholder="e.g., 15% renewal discount, Stay interview"
              value={form.offerType}
              onChange={(e) => setForm(f => ({ ...f, offerType: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button onClick={handleCreateCampaign} disabled={saving}>
              {saving ? 'Creating...' : 'Create Campaign'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default CampaignsPage;
