import React, { useState, useEffect } from 'react';
import {
  FiShield, FiUsers, FiActivity, FiCheckCircle, FiXCircle,
  FiClock, FiAlertTriangle, FiEye, FiRadio,
  FiRefreshCw, FiUserCheck, FiUserX, FiCheck, FiX, FiLayers
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Modal from '../../components/common/Modal';
import { useToast } from '../../context/ToastContext';
import { authService } from '../../services/authService';

const AdminControlCenterPage = () => {
  const { addToast } = useToast();

  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'users' | 'activity' | 'approvals'
  const [selectedUser, setSelectedUser] = useState(null);

  // Real KPI stats
  const [stats, setStats] = useState({
    totalUsers: 0,
    activeUsers: 0,
    pendingApprovals: 0,
    activitiesToday: 0
  });
  const [isLoadingStats, setIsLoadingStats] = useState(false);

  // Real Pending Registrations state
  const [pendingUsers, setPendingUsers] = useState([]);
  const [isLoadingPending, setIsLoadingPending] = useState(false);
  const [processingId, setProcessingId] = useState(null);

  // Real All Users Directory state
  const [usersList, setUsersList] = useState([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);

  // Real Live Activity Stream state
  const [liveActivities, setLiveActivities] = useState([]);
  const [isLoadingActivity, setIsLoadingActivity] = useState(false);

  // User Timeline state (when modal opened)
  const [userTimeline, setUserTimeline] = useState([]);
  const [isLoadingTimeline, setIsLoadingTimeline] = useState(false);

  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    loadStats();
    loadPendingRegistrations();
    loadUsers();
    loadLiveActivity();
  };

  const loadStats = async () => {
    setIsLoadingStats(true);
    try {
      const res = await authService.getAdminStats();
      if (res.data?.success && res.data?.data) {
        setStats(res.data.data);
      }
    } catch (err) {
      console.warn('Failed to load admin stats:', err.message);
    } finally {
      setIsLoadingStats(false);
    }
  };

  const loadPendingRegistrations = async () => {
    setIsLoadingPending(true);
    try {
      const res = await authService.getPendingRegistrations();
      setPendingUsers(res.data?.data || []);
    } catch (err) {
      console.warn('Failed to load pending registrations:', err.message);
    } finally {
      setIsLoadingPending(false);
    }
  };

  const loadUsers = async () => {
    setIsLoadingUsers(true);
    try {
      const res = await authService.getAllUsers();
      setUsersList(res.data?.data || []);
    } catch (err) {
      console.warn('Failed to load users list:', err.message);
    } finally {
      setIsLoadingUsers(false);
    }
  };

  const loadLiveActivity = async () => {
    setIsLoadingActivity(true);
    try {
      const res = await authService.getLiveActivity();
      setLiveActivities(res.data?.data || []);
    } catch (err) {
      console.warn('Failed to load live activity:', err.message);
    } finally {
      setIsLoadingActivity(false);
    }
  };

  const handleOpenUserTimeline = async (user) => {
    setSelectedUser(user);
    setIsLoadingTimeline(true);
    try {
      const res = await authService.getUserActivity(user.id);
      setUserTimeline(res.data?.data || []);
    } catch (err) {
      console.warn('Failed to load user activity:', err.message);
      setUserTimeline([]);
    } finally {
      setIsLoadingTimeline(false);
    }
  };

  const handleApprove = async (user) => {
    setProcessingId(user.id);
    try {
      const res = await authService.approveRegistration(user.id);
      addToast(
        res.data?.message || `Approved ${user.fullName}. Verification OTP dispatched to demo email.`,
        'success'
      );
      loadAllData();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to approve registration';
      addToast(msg, 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (user) => {
    setProcessingId(user.id);
    try {
      const res = await authService.rejectRegistration(user.id, 'Rejected by Administrator');
      addToast(res.data?.message || `Rejected registration for ${user.fullName}`, 'warning');
      loadAllData();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to reject registration';
      addToast(msg, 'error');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center text-primary-700 shadow-xs">
              <FiShield className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900 tracking-tight">ADMIN CONTROL CENTER</h1>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                  Active
                </span>
              </div>
              <p className="text-sm text-slate-500 mt-0.5">
                Enterprise administration, user lifecycle governance, and real-time activity oversight.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={FiRefreshCw}
            onClick={loadAllData}
            loading={isLoadingPending || isLoadingStats || isLoadingUsers || isLoadingActivity}
          >
            Refresh All
          </Button>
        </div>
      </div>

      {/* Top 4 Real KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Total Users</span>
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">
            {stats.totalUsers}
          </div>
          <p className="text-xs text-slate-400 mt-1">Across all organizations</p>
        </Card>

        <Card className="p-4 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Active Users</span>
          </div>
          <div className="text-2xl font-bold text-emerald-600 mt-2 flex items-center gap-2">
            {stats.activeUsers}
            <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
          </div>
          <p className="text-xs text-slate-400 mt-1">Approved accounts with active status</p>
        </Card>

        <Card className="p-4 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Activities Today</span>
          </div>
          <div className="text-2xl font-bold text-primary-600 mt-2">
            {stats.activitiesToday}
          </div>
          <p className="text-xs text-slate-400 mt-1">Logged pipeline actions, reviews, operations</p>
        </Card>

        <Card className="p-4 relative overflow-hidden border-amber-200 bg-amber-50/40">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-900 uppercase tracking-wide">Pending Approvals</span>
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-2">
            {pendingUsers.length}
          </div>
          <p className="text-xs text-amber-800 font-medium mt-1">
            {pendingUsers.length === 1 ? '1 new user awaiting OTP approval' : `${pendingUsers.length} new users awaiting approval`}
          </p>
        </Card>
      </div>

      {/* Tabs Navigation */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'approvals', label: `Onboarding Approvals (${pendingUsers.length})`, badge: pendingUsers.length > 0 },
          { id: 'users', label: `Users Directory (${usersList.length})` },
          { id: 'activity', label: `Live Activity (${liveActivities.length})` }
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === t.id
                ? 'border-primary-600 text-primary-700'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            {t.label}
            {t.badge && (
              <span className="px-1.5 py-0.2 bg-amber-500 text-white text-[10px] font-bold rounded-full">
                {pendingUsers.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── SECTION: REAL PENDING ONBOARDING REQUESTS ────────────────────────────── */}
      {(activeTab === 'approvals' || activeTab === 'overview') && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center text-amber-700">
                <FiUserCheck className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                  New User Registration Requests
                </h3>
                <p className="text-xs text-slate-500">
                  Real administrative approval gate. Approving a user triggers cryptographic 6-digit OTP generation and email dispatch.
                </p>
              </div>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
              ● REAL BACKEND INTEGRATION
            </span>
          </div>

          {isLoadingPending ? (
            <div className="py-8 flex justify-center">
              <LoadingSpinner size="md" text="Loading pending registrations..." />
            </div>
          ) : pendingUsers.length === 0 ? (
            <div className="py-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
              <FiCheckCircle className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-700">All Registration Requests Handled</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                When a new user submits the registration form, their account enters PENDING_ADMIN_APPROVAL and appears here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider bg-slate-50/50">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Organization</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{u.fullName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">@{u.username}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">{u.email}</td>
                      <td className="py-3 px-4 capitalize">
                        <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[11px] font-medium">
                          {u.role?.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">{u.organizationId}</td>
                      <td className="py-3 px-4">
                        <span className="bg-amber-100 text-amber-800 font-semibold px-2 py-0.5 rounded text-[11px]">
                          Pending Approval
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="primary"
                            size="sm"
                            icon={FiCheck}
                            loading={processingId === u.id}
                            disabled={Boolean(processingId)}
                            onClick={() => handleApprove(u)}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs py-1"
                          >
                            Approve & Send OTP
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            icon={FiX}
                            disabled={Boolean(processingId)}
                            onClick={() => handleReject(u)}
                            className="text-red-600 hover:bg-red-50 border-red-200 text-xs py-1"
                          >
                            Reject
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* ── SECTION: REAL USERS LIST ─────────────────────────────────── */}
      {(activeTab === 'users' || activeTab === 'overview') && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-100 flex items-center justify-center text-primary-700">
                <FiUsers className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                  Registered Users Directory
                </h3>
                <p className="text-xs text-slate-500">
                  Real accounts registered in the database. Click on any user to inspect their live activity timeline.
                </p>
              </div>
            </div>
          </div>

          {isLoadingUsers ? (
            <div className="py-8 flex justify-center">
              <LoadingSpinner size="md" text="Loading users..." />
            </div>
          ) : usersList.length === 0 ? (
            <div className="py-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
              <p className="text-xs font-semibold text-slate-700">No registered users found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider bg-slate-50/50">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Registered</th>
                    <th className="py-3 px-4">Today's Activity</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usersList.map((user) => (
                    <tr
                      key={user.id}
                      onClick={() => handleOpenUserTimeline(user)}
                      className="hover:bg-indigo-50/40 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{user.fullName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">@{user.username} · {user.email}</div>
                      </td>
                      <td className="py-3 px-4 capitalize">
                        <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[11px] font-medium">
                          {user.role?.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {user.status === 'ACTIVE' ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold text-[11px]">
                            <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
                            Active
                          </span>
                        ) : user.status === 'APPROVED_OTP_PENDING' ? (
                          <span className="inline-flex items-center gap-1.5 text-blue-700 font-semibold text-[11px]">
                            <span className="h-2 w-2 rounded-full bg-blue-500"></span>
                            OTP Pending
                          </span>
                        ) : user.status === 'REJECTED' ? (
                          <span className="inline-flex items-center gap-1.5 text-red-600 font-medium text-[11px]">
                            <span className="h-2 w-2 rounded-full bg-red-400"></span>
                            Rejected
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-amber-700 font-semibold text-[11px]">
                            <span className="h-2 w-2 rounded-full bg-amber-500"></span>
                            Pending Approval
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                        {user.createdAt ? new Date(user.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit', month: 'short', year: 'numeric'
                        }) : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`font-semibold px-2 py-0.5 rounded text-[11px] ${
                          user.activitiesToday > 0
                            ? 'text-indigo-700 bg-indigo-50'
                            : 'text-slate-400 bg-slate-100'
                        }`}>
                          {user.activitiesToday} activities
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-xs py-1"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenUserTimeline(user);
                          }}
                        >
                          View Timeline
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* ── SECTION: REAL LIVE ACTIVITY STREAM ────────────────────────────────────────── */}
      {(activeTab === 'activity' || activeTab === 'overview') && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-700">
                <FiActivity className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                  Live Activity Stream
                </h3>
                <p className="text-xs text-slate-500">
                  Real-time pipeline executions, retention actions, and governance events from system audit logs.
                </p>
              </div>
            </div>
          </div>

          {isLoadingActivity ? (
            <div className="py-8 flex justify-center">
              <LoadingSpinner size="md" text="Loading activity stream..." />
            </div>
          ) : liveActivities.length === 0 ? (
            <div className="py-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
              <p className="text-xs font-semibold text-slate-700">No activity logged yet today</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Activity appears here in real-time as users upload datasets, run analysis, or execute retention actions.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {liveActivities.map((ev) => (
                <div
                  key={ev.id}
                  className="p-3 bg-slate-50/70 border border-slate-100 rounded-lg flex items-center justify-between gap-4 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-slate-400 text-[11px] font-semibold">{ev.time}</span>
                    <div className="w-6 h-6 rounded-full bg-indigo-100 text-primary-700 flex items-center justify-center font-bold text-[10px] uppercase">
                      {ev.user ? ev.user.charAt(0) : 'U'}
                    </div>
                    <div>
                      <span className="font-semibold text-slate-900">{ev.user}</span>{' '}
                      <span className="text-slate-400">({ev.role})</span> —{' '}
                      <span className="text-slate-800 font-medium">{ev.action}</span>
                      {ev.detail && (
                        <p className="text-[11px] text-slate-500 mt-0.5">{ev.detail}</p>
                      )}
                    </div>
                  </div>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border flex-shrink-0 ${
                    ev.status === 'success'
                      ? 'text-emerald-700 bg-emerald-50 border-emerald-100'
                      : 'text-red-700 bg-red-50 border-red-100'
                  }`}>
                    {ev.status === 'success' ? 'Executed' : 'Failed'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* ── SECTION: REAL USER ACTIVITY MODAL ────────────────────────────────── */}
      {selectedUser && (
        <Modal
          isOpen={Boolean(selectedUser)}
          onClose={() => setSelectedUser(null)}
          title={`User Activity Timeline — ${selectedUser.fullName}`}
          size="md"
        >
          <div className="space-y-4 text-xs">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">{selectedUser.fullName}</h4>
                <p className="text-slate-500 text-xs">
                  <span className="capitalize">{selectedUser.role?.replace(/_/g, ' ')}</span> · @{selectedUser.username} · {selectedUser.email}
                </p>
              </div>
              <div className="text-right">
                <span className={`inline-flex items-center gap-1.5 font-semibold text-xs ${
                  selectedUser.status === 'ACTIVE'
                    ? 'text-emerald-700'
                    : selectedUser.status === 'APPROVED_OTP_PENDING'
                    ? 'text-blue-700'
                    : 'text-amber-700'
                }`}>
                  <span className={`h-2 w-2 rounded-full ${
                    selectedUser.status === 'ACTIVE'
                      ? 'bg-emerald-500'
                      : selectedUser.status === 'APPROVED_OTP_PENDING'
                      ? 'bg-blue-500'
                      : 'bg-amber-500'
                  }`}></span>
                  {selectedUser.status === 'ACTIVE' ? 'Active' : selectedUser.status === 'APPROVED_OTP_PENDING' ? 'OTP Pending' : 'Pending Approval'}
                </span>
                <p className="text-[11px] text-slate-400 mt-0.5 font-medium">
                  {selectedUser.activitiesToday} activities today
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">
                Activity Timeline (Today)
              </span>
            </div>

            {isLoadingTimeline ? (
              <div className="py-6 flex justify-center">
                <LoadingSpinner size="sm" text="Loading activity history..." />
              </div>
            ) : userTimeline.length === 0 ? (
              <div className="p-4 text-center bg-slate-50 rounded-lg border border-dashed border-slate-200 text-slate-400">
                <p>No actions logged for this user today.</p>
              </div>
            ) : (
              <div className="space-y-2 border-l-2 border-indigo-200 pl-3 ml-2 max-h-64 overflow-y-auto">
                {userTimeline.map((item, idx) => (
                  <div key={idx} className="relative pb-2">
                    <span className="absolute -left-[19px] top-1 h-2.5 w-2.5 rounded-full bg-primary-600 border-2 border-white"></span>
                    <div className="flex items-start gap-2">
                      <span className="font-mono text-slate-400 font-semibold text-[11px] whitespace-nowrap">{item.time}</span>
                      <div>
                        <span className="font-medium text-slate-800">{item.action}</span>
                        {item.detail && (
                          <p className="text-[11px] text-slate-500">{item.detail}</p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <Button variant="outline" size="sm" onClick={() => setSelectedUser(null)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default AdminControlCenterPage;
