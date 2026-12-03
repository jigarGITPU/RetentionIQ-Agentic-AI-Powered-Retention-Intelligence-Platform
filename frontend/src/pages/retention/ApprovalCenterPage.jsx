import React, { useState, useEffect } from 'react';
import {
  FiCheckCircle, FiXCircle, FiAlertTriangle, FiClock,
  FiUser, FiShield, FiInfo, FiSliders, FiPlay, FiSearch,
  FiFilter, FiRefreshCw, FiFileText
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Modal from '../../components/common/Modal';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { approvalService } from '../../services/retentionService';

const STATUS_BADGES = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  executed: 'primary',
  cancelled: 'default'
};

const RISK_BADGES = {
  critical: 'danger',
  high: 'warning',
  medium: 'warning',
  low: 'success'
};

const ApprovalCenterPage = () => {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [approvals, setApprovals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [domainFilter, setDomainFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected approval for detail modal
  const [selectedApproval, setSelectedApproval] = useState(null);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [processingDecision, setProcessingDecision] = useState(false);
  const [executingAction, setExecutingAction] = useState(false);

  useEffect(() => {
    loadApprovals();
  }, [statusFilter, domainFilter]);

  const loadApprovals = async () => {
    setLoading(true);
    try {
      const params = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (domainFilter !== 'all') params.domain = domainFilter;

      const res = await approvalService.getPendingApprovals(params);
      setApprovals(res.data?.data || []);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to load approvals', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDecide = async (id, decision) => {
    setProcessingDecision(true);
    try {
      await approvalService.decideApproval(id, decision, decisionNotes);
      addToast(`Action ${decision} successfully!`, 'success');
      setSelectedApproval(null);
      setDecisionNotes('');
      loadApprovals();
    } catch (err) {
      const errorMsg = err.response?.data?.errors?.map(e => `${e.field}: ${e.message}`).join(', ')
        || err.response?.data?.message
        || `Failed to ${decision} request`;
      addToast(errorMsg, 'error');
    } finally {
      setProcessingDecision(false);
    }
  };

  const handleExecute = async (id) => {
    setExecutingAction(true);
    try {
      const res = await approvalService.executeApprovedAction(id);
      addToast('Action executed successfully! Confirmation dispatched.', 'success');
      setSelectedApproval(null);
      loadApprovals();
    } catch (err) {
      const errorMsg = err.response?.data?.errors?.map(e => `${e.field}: ${e.message}`).join(', ')
        || err.response?.data?.message
        || 'Failed to execute action';
      addToast(errorMsg, 'error');
    } finally {
      setExecutingAction(false);
    }
  };

  const filteredApprovals = approvals.filter(app => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      app.entityId?.toLowerCase().includes(query) ||
      app.recommendationTitle?.toLowerCase().includes(query) ||
      app.proposedAction?.toLowerCase().includes(query) ||
      app.policyReason?.toLowerCase().includes(query)
    );
  });

  const isHRAuthorized = user?.role === 'admin' || user?.role === 'hr_admin' || user?.role === 'hr_specialist';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-primary-100 rounded-lg flex items-center justify-center text-primary-700">
              <FiShield className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900">Governance & Approval Center</h1>
          </div>
          <p className="text-slate-500 text-sm mt-1">
            Supervisory review and policy-gated authorization for customer and employee retention interventions.
          </p>
        </div>
        <Button variant="outline" icon={FiRefreshCw} onClick={loadApprovals} disabled={loading}>
          Refresh Queue
        </Button>
      </div>

      {/* Filter Toolbar */}
      <Card>
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          {/* Status Tabs */}
          <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-lg w-full md:w-auto">
            {['pending', 'approved', 'rejected', 'executed', 'all'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'pending' ? 'Pending Review' : st === 'approved' ? 'Approved' : st}
              </button>
            ))}
          </div>

          {/* Domain Filter & Search */}
          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            <div className="flex items-center gap-2">
              <select
                value={domainFilter}
                onChange={(e) => setDomainFilter(e.target.value)}
                className="text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5 font-medium text-slate-700 focus:outline-none focus:border-primary-500"
              >
                <option value="all">All Domains</option>
                <option value="customer">Customer Retention</option>
                {isHRAuthorized && <option value="employee">Employee Retention (HR)</option>}
              </select>
            </div>

            <div className="relative flex-1 md:w-64">
              <FiSearch className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search entity, action, policy..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full text-xs pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-primary-500"
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Approvals Table / List */}
      <Card>
        {loading ? (
          <div className="py-12 flex justify-center">
            <LoadingSpinner size="lg" text="Loading governance approvals..." />
          </div>
        ) : filteredApprovals.length === 0 ? (
          <div className="py-12 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3 text-slate-400">
              <FiCheckCircle className="h-6 w-6 text-emerald-500" />
            </div>
            <h3 className="text-sm font-semibold text-slate-800">No Approvals in This Queue</h3>
            <p className="text-xs text-slate-400 mt-1">
              All retention actions have been processed or compliant with automated dispatch policies.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider bg-slate-50/50">
                  <th className="py-3 px-4">Entity</th>
                  <th className="py-3 px-4">Domain</th>
                  <th className="py-3 px-4">Risk Level</th>
                  <th className="py-3 px-4">Proposed Action</th>
                  <th className="py-3 px-4">Policy Governance Trigger</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredApprovals.map((app) => (
                  <tr key={app._id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      #{app.entityId}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center gap-1 font-medium capitalize ${
                        app.domain === 'employee' ? 'text-purple-700' : 'text-blue-700'
                      }`}>
                        {app.domain}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-800">{app.riskScore ?? '—'}</span>
                        <Badge variant={RISK_BADGES[app.riskTier] || 'default'}>
                          {app.riskTier || 'medium'}
                        </Badge>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{app.recommendationTitle}</div>
                      <div className="text-[11px] text-slate-400">{app.proposedAction?.replace(/_/g, ' ')}</div>
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <div className="text-slate-700 truncate font-medium" title={app.policyReason}>
                        {app.policyReason}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5">{app.policyId}</div>
                    </td>
                    <td className="py-3 px-4">
                      <Badge variant={STATUS_BADGES[app.status] || 'default'} className="capitalize">
                        {app.status}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedApproval(app)}
                      >
                        Review
                      </Button>
                      {app.status === 'approved' && (
                        <Button
                          size="sm"
                          variant="primary"
                          icon={FiPlay}
                          onClick={() => handleExecute(app._id)}
                        >
                          Execute
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Review & Decision Modal */}
      {selectedApproval && (
        <Modal
          isOpen={Boolean(selectedApproval)}
          onClose={() => setSelectedApproval(null)}
          title={`Review Retention Approval — ${selectedApproval.domain} #${selectedApproval.entityId}`}
          size="lg"
        >
          <div className="space-y-4 text-xs">
            {/* Context Banner */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Entity</span>
                <p className="font-bold text-slate-800 text-sm">#{selectedApproval.entityId}</p>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Risk Score</span>
                <p className="font-bold text-red-600 text-sm">{selectedApproval.riskScore ?? '—'}/100</p>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Domain</span>
                <p className="font-semibold text-slate-800 capitalize">{selectedApproval.domain}</p>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Status</span>
                <div>
                  <Badge variant={STATUS_BADGES[selectedApproval.status] || 'default'} className="capitalize">
                    {selectedApproval.status}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Proposed Intervention */}
            <div className="p-3.5 bg-indigo-50/60 border border-indigo-100 rounded-lg space-y-1.5">
              <span className="text-[10px] font-bold text-indigo-900 uppercase tracking-wide">
                Proposed Action & Recommendation
              </span>
              <p className="text-sm font-bold text-indigo-950">{selectedApproval.recommendationTitle}</p>
              <p className="text-slate-700">
                Action Type: <span className="font-semibold">{selectedApproval.proposedAction?.replace(/_/g, ' ')}</span>
              </p>
            </div>

            {/* Policy Reason */}
            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg space-y-1">
              <div className="flex items-center gap-1.5 text-amber-900 font-bold text-[11px]">
                <FiAlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                Policy Governance Trigger: {selectedApproval.policyId}
              </div>
              <p className="text-amber-950 font-medium">{selectedApproval.policyReason}</p>
            </div>

            {/* Supporting XAI Evidence */}
            {selectedApproval.supportingFactors?.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                  Supporting XAI Evidence & Factors
                </span>
                <ul className="space-y-1 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                  {selectedApproval.supportingFactors.map((factor, i) => (
                    <li key={i} className="flex items-start gap-1.5 text-slate-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-400 mt-1.5 flex-shrink-0" />
                      <span>{factor}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Economic Impact & Confidence */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Expected Impact</span>
                <p className="font-semibold text-slate-800 mt-0.5">{selectedApproval.expectedImpact || 'Unavailable'}</p>
                <span className="text-[10px] text-slate-400">Source: {selectedApproval.impactSource || 'unavailable'}</span>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Estimated Cost</span>
                <p className="font-semibold text-slate-800 mt-0.5">
                  {selectedApproval.estimatedCost !== null && selectedApproval.estimatedCost !== undefined
                    ? `$${selectedApproval.estimatedCost}`
                    : 'Not specified'}
                </p>
                <span className="text-[10px] text-slate-400">Commercial allocation</span>
              </div>
            </div>

            {/* Decision Notes */}
            {selectedApproval.status === 'pending' && (
              <div className="space-y-1 pt-1">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Supervisor Decision Notes / Directives
                </label>
                <textarea
                  rows={2}
                  className="w-full text-xs p-2 border border-slate-300 rounded-md focus:outline-none focus:border-primary-500"
                  placeholder="Add optional notes for the approval or rejection..."
                  value={decisionNotes}
                  onChange={(e) => setDecisionNotes(e.target.value)}
                />
              </div>
            )}

            {/* Modal Controls */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <Button variant="outline" onClick={() => setSelectedApproval(null)}>
                Close
              </Button>

              {selectedApproval.status === 'pending' && (
                <>
                  <Button
                    variant="danger"
                    icon={FiXCircle}
                    disabled={processingDecision}
                    onClick={() => handleDecide(selectedApproval._id, 'rejected')}
                  >
                    Reject Action
                  </Button>
                  <Button
                    variant="primary"
                    icon={FiCheckCircle}
                    disabled={processingDecision}
                    onClick={() => handleDecide(selectedApproval._id, 'approved')}
                  >
                    Authorize & Approve
                  </Button>
                </>
              )}

              {selectedApproval.status === 'approved' && (
                <Button
                  variant="primary"
                  icon={FiPlay}
                  disabled={executingAction}
                  onClick={() => handleExecute(selectedApproval._id)}
                >
                  {executingAction ? 'Executing...' : 'Execute Approved Action'}
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default ApprovalCenterPage;
