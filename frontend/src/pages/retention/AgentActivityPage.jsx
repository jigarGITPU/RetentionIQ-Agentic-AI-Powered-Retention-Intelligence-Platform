import React, { useState, useEffect, useRef } from 'react';
import {
  FiCpu, FiActivity, FiCheckCircle, FiAlertTriangle,
  FiClock, FiSearch, FiPlay, FiTool, FiShield, FiFileText,
  FiArrowRight, FiInfo, FiSliders, FiList, FiRefreshCw,
  FiZap, FiLoader, FiXCircle, FiRadio
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Modal from '../../components/common/Modal';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { agentService } from '../../services/retentionService';
import api from '../../services/api';

const BACKEND_URL = import.meta.env.VITE_API_BASE_URL
  ? import.meta.env.VITE_API_BASE_URL.replace('/api', '')
  : (import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000');

const STATUS_BADGES = {
  COMPLETED: 'success',
  AWAITING_APPROVAL: 'warning',
  RUNNING: 'primary',
  INVESTIGATING: 'primary',
  EVALUATING: 'primary',
  POLICY_CHECK: 'warning',
  BLOCKED: 'danger',
  FAILED: 'danger',
  TIMEOUT: 'danger',
  QUEUED: 'default'
};

// Phase metadata for the live execution panel
const PHASE_META = [
  { phase: 1, icon: '🔍', label: 'Load Entity Context & Risk Profile',    tool: ['getEntityProfile', 'getRiskPrediction'] },
  { phase: 2, icon: '🧠', label: 'Investigate Evidence (SHAP, Segment)',   tool: ['getXAIExplanation', 'getSegment', 'getInterventionHistory'] },
  { phase: 3, icon: '⚖️',  label: 'Evaluate Retention Strategies',          tool: [] },
  { phase: 4, icon: '🎯', label: 'Synthesize AI Recommendation',           tool: ['generateRecommendation'] },
  { phase: 5, icon: '🛡️', label: 'Policy Governance Check',               tool: ['evaluatePolicy'] },
  { phase: 6, icon: '📤', label: 'Execute or Route to Approval',           tool: ['createApprovalRequest'] },
  { phase: 7, icon: '📝', label: 'Save Audit Trail & Decision Trace',      tool: [] },
];

// ── Live Execution Panel ──────────────────────────────────────────────────────
const LiveExecutionPanel = ({ datasetId, entityId, token, onComplete, onClose }) => {
  const [phases, setPhases] = useState(
    PHASE_META.map(p => ({ ...p, status: 'pending', detail: null, durationMs: null }))
  );
  const [toolLog, setToolLog] = useState([]);
  const [currentPhase, setCurrentPhase] = useState(null);
  const [finalResult, setFinalResult] = useState(null);
  const [error, setError] = useState(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [toolCallCount, setToolCallCount] = useState(0);
  const [isConnected, setIsConnected] = useState(false);
  const startRef = useRef(Date.now());
  const timerRef = useRef(null);
  const esRef = useRef(null);
  const logEndRef = useRef(null);

  // Elapsed timer
  useEffect(() => {
    timerRef.current = setInterval(() => {
      setElapsedMs(Date.now() - startRef.current);
    }, 100);
    return () => clearInterval(timerRef.current);
  }, []);

  // Scroll tool log to bottom
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [toolLog]);

  // Open SSE stream
  useEffect(() => {
    const activeToken = token || localStorage.getItem('token') || '';
    // Use relative /api/agent/stream so it uses the Vite dev proxy (or relative in prod) to eliminate CORS and cross-origin issues
    const url = `/api/agent/stream?datasetId=${encodeURIComponent(datasetId)}&entityId=${encodeURIComponent(entityId)}&trigger=MANUAL_ANALYSIS&token=${encodeURIComponent(activeToken)}`;
    const es = new EventSource(url, { withCredentials: true });
    esRef.current = es;

    es.onmessage = (e) => {
      let event;
      try { event = JSON.parse(e.data); } catch { return; }

      if (event.type === 'connected') {
        setIsConnected(true);
        setToolLog(prev => [...prev, { kind: 'info', text: '🔌 SSE stream connected — agent starting...', ts: Date.now() }]);
      }

      if (event.type === 'domain') {
        setToolLog(prev => [...prev, { kind: 'info', text: `📂 Dataset: ${event.datasetName} (${event.domain} domain)`, ts: Date.now() }]);
      }

      if (event.type === 'phase') {
        setCurrentPhase(event.phase);
        setPhases(prev => prev.map(p => {
          if (p.phase !== event.phase) return p;
          return { ...p, status: event.status, detail: event.detail || null };
        }));
        if (event.status === 'running') {
          setToolLog(prev => [...prev, { kind: 'phase', text: `▶ Phase ${event.phase}: ${event.label}`, ts: Date.now() }]);
        }
        if (event.status === 'done') {
          setToolLog(prev => [...prev, { kind: 'done', text: `✓ ${event.label}${event.detail ? ' — ' + event.detail : ''}`, ts: Date.now() }]);
        }
      }

      if (event.type === 'tool_start') {
        setToolLog(prev => [...prev, { kind: 'tool', text: `  ⚙ Calling ${event.toolName}()...`, ts: Date.now() }]);
      }

      if (event.type === 'tool_done') {
        setToolCallCount(c => c + 1);
        setToolLog(prev => [...prev, { kind: 'tool_ok', text: `  ✓ ${event.toolName}() → ${event.durationMs}ms`, ts: Date.now() }]);
      }

      if (event.type === 'tool_error') {
        setToolLog(prev => [...prev, { kind: 'error', text: `  ✗ ${event.toolName}() failed: ${event.error}`, ts: Date.now() }]);
      }

      if (event.type === 'complete') {
        clearInterval(timerRef.current);
        setElapsedMs(Date.now() - startRef.current);
        setFinalResult(event);
        setPhases(prev => prev.map(p => ({ ...p, status: p.status === 'pending' ? 'skipped' : p.status })));
        setToolLog(prev => [...prev, {
          kind: 'complete',
          text: `🎉 Investigation complete — ${event.status} — ${event.durationMs}ms — ${event.toolCallCount} tools called`,
          ts: Date.now()
        }]);
        es.close();
        if (onComplete) onComplete(event);
      }

      if (event.type === 'error') {
        clearInterval(timerRef.current);
        setError(event.message);
        setToolLog(prev => [...prev, { kind: 'error', text: `✗ Agent error: ${event.message}`, ts: Date.now() }]);
        es.close();
      }
    };

    es.onerror = () => {
      clearInterval(timerRef.current);
      if (!finalResult && !error) {
        setError('Connection lost. Check the backend is running.');
        setToolLog(prev => [...prev, { kind: 'error', text: '✗ SSE connection error — check backend', ts: Date.now() }]);
      }
      es.close();
    };

    return () => {
      es.close();
      clearInterval(timerRef.current);
    };
  }, []);

  const policyColor = (decision) => {
    if (!decision) return '';
    if (decision === 'AUTO_EXECUTE') return 'text-emerald-600';
    if (decision === 'HUMAN_APPROVAL') return 'text-amber-600';
    if (decision === 'BLOCKED') return 'text-red-600';
    return 'text-slate-600';
  };

  return (
    <div className="space-y-4">
      {/* Header strip */}
      <div className="flex items-center justify-between p-3 bg-indigo-950 rounded-lg">
        <div className="flex items-center gap-2">
          <span className={`flex h-2 w-2 rounded-full ${isConnected && !finalResult && !error ? 'bg-emerald-400 animate-pulse' : finalResult ? 'bg-emerald-400' : 'bg-red-400'}`} />
          <span className="text-xs font-mono text-indigo-200">
            {isConnected
              ? (finalResult ? '● COMPLETE' : error ? '✗ ERROR' : '● LIVE')
              : 'CONNECTING...'}
          </span>
          <span className="text-xs text-indigo-400 font-mono ml-2">Entity #{entityId}</span>
        </div>
        <span className="text-xs font-mono text-indigo-300">
          {(elapsedMs / 1000).toFixed(1)}s elapsed · {toolCallCount} tools
        </span>
      </div>

      {/* Phase tracker */}
      <div className="space-y-1.5">
        {phases.map((p) => (
          <div key={p.phase} className={`flex items-start gap-3 p-2.5 rounded-lg border transition-all duration-300 ${
            p.status === 'running' ? 'border-indigo-300 bg-indigo-50 shadow-sm' :
            p.status === 'done'    ? 'border-emerald-200 bg-emerald-50' :
            p.status === 'skipped' ? 'border-slate-100 bg-slate-50 opacity-40' :
            'border-slate-200 bg-white opacity-60'
          }`}>
            <div className="mt-0.5 flex-shrink-0 w-5 text-center text-sm">
              {p.status === 'running' ? <FiLoader className="h-4 w-4 text-indigo-500 animate-spin" /> :
               p.status === 'done'    ? <FiCheckCircle className="h-4 w-4 text-emerald-500" /> :
               p.status === 'error'   ? <FiXCircle className="h-4 w-4 text-red-500" /> :
               <span className="text-slate-300">{p.icon}</span>}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <p className={`text-xs font-semibold truncate ${
                  p.status === 'running' ? 'text-indigo-800' :
                  p.status === 'done'    ? 'text-emerald-800' :
                  'text-slate-500'
                }`}>
                  Step {p.phase}: {p.label}
                </p>
              </div>
              {p.detail && p.status === 'done' && (
                <p className="text-[10px] text-emerald-700 mt-0.5 truncate">{p.detail}</p>
              )}
              {p.status === 'running' && (
                <p className="text-[10px] text-indigo-500 mt-0.5 animate-pulse">Running...</p>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Live log terminal */}
      <div className="bg-slate-950 rounded-lg p-3 h-36 overflow-y-auto font-mono">
        {toolLog.map((entry, i) => (
          <div key={i} className={`text-[10px] leading-5 ${
            entry.kind === 'complete'  ? 'text-emerald-400 font-semibold' :
            entry.kind === 'error'     ? 'text-red-400' :
            entry.kind === 'done'      ? 'text-emerald-300' :
            entry.kind === 'phase'     ? 'text-indigo-300 font-semibold' :
            entry.kind === 'tool'      ? 'text-slate-400' :
            entry.kind === 'tool_ok'   ? 'text-slate-300' :
            'text-slate-500'
          }`}>
            {entry.text}
          </div>
        ))}
        <div ref={logEndRef} />
      </div>

      {/* Final result banner */}
      {finalResult && (
        <div className={`p-3 rounded-lg border-2 ${
          finalResult.policyDecision === 'AUTO_EXECUTE' ? 'bg-emerald-50 border-emerald-300' :
          finalResult.policyDecision === 'HUMAN_APPROVAL' ? 'bg-amber-50 border-amber-300' :
          finalResult.policyDecision === 'BLOCKED' ? 'bg-red-50 border-red-300' :
          'bg-indigo-50 border-indigo-300'
        }`}>
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs font-bold text-slate-900">🎯 AI Recommendation</p>
            <span className={`text-[10px] font-bold uppercase ${policyColor(finalResult.policyDecision)}`}>
              Policy: {finalResult.policyDecision}
            </span>
          </div>
          <p className="text-sm font-semibold text-slate-800">{finalResult.recommendation}</p>
          <p className="text-[11px] text-slate-500 mt-1">
            {finalResult.status} · {finalResult.durationMs}ms · {finalResult.toolCallCount} tools · {finalResult.evidenceCount} evidence items
          </p>
        </div>
      )}

      {/* Error banner */}
      {error && !finalResult && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
          <p className="text-xs font-bold text-red-800">Agent Investigation Failed</p>
          <p className="text-xs text-red-600 mt-0.5">{error}</p>
          <p className="text-[10px] text-red-400 mt-1">
            Make sure recommendations are generated first: Retention Overview → Generate Recommendations
          </p>
        </div>
      )}

      <div className="flex justify-end gap-2 pt-1 border-t border-slate-100">
        <Button variant="outline" size="sm" onClick={onClose}>
          {finalResult || error ? 'Close' : 'Close (running in background)'}
        </Button>
      </div>
    </div>
  );
};

// ── Main Page ─────────────────────────────────────────────────────────────────
const AgentActivityPage = () => {
  const { token } = useAuth();
  const { addToast } = useToast();

  const [datasets, setDatasets] = useState([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState('');
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected run for decision trace modal
  const [selectedRun, setSelectedRun] = useState(null);

  // Trigger + live execution modal state
  const [showTriggerModal, setShowTriggerModal] = useState(false);
  const [triggerEntityId, setTriggerEntityId] = useState('1');
  const [isStreaming, setIsStreaming] = useState(false);

  useEffect(() => { loadDatasets(); }, []);

  useEffect(() => {
    if (selectedDatasetId) loadRuns(selectedDatasetId);
  }, [selectedDatasetId, statusFilter]);

  const loadDatasets = async () => {
    try {
      const res = await api.get('/datasets');
      const rawList = res.data?.data || res.data?.datasets || [];
      const list = Array.isArray(rawList) ? rawList : (rawList.datasets || []);
      setDatasets(list);
      if (list.length > 0) {
        setSelectedDatasetId(prev => prev || list[0]._id || list[0].id);
      } else {
        setLoading(false);
      }
    } catch (err) {
      addToast('Failed to load datasets', 'error');
      setLoading(false);
    }
  };

  const loadRuns = async (datasetId) => {
    setLoading(true);
    try {
      const params = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      const res = await agentService.getAgentRuns(datasetId, params);
      setRuns(res.data?.data || []);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to load agent runs', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleStreamComplete = (result) => {
    addToast(`Investigation complete — ${result.status}`, result.status === 'COMPLETED' ? 'success' : 'warning');
    // Reload runs after short delay to give MongoDB time to persist
    setTimeout(() => loadRuns(selectedDatasetId), 800);
  };

  const filteredRuns = runs.filter(run => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      run.entityId?.toLowerCase().includes(q) ||
      run.trigger?.toLowerCase().includes(q) ||
      run.status?.toLowerCase().includes(q) ||
      run.recommendation?.recommendedAction?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-indigo-100 rounded-lg flex items-center justify-center text-indigo-600">
              <FiCpu className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Agent Activity & Decision Trace</h1>
              <div className="flex items-center gap-1.5 mt-0.5">
                <FiRadio className="h-3 w-3 text-emerald-500 animate-pulse" />
                <span className="text-xs text-emerald-600 font-medium">Live Streaming Agentic AI</span>
              </div>
            </div>
          </div>
          <p className="text-slate-500 text-sm mt-1">
            Real-time investigation streams with auditable evidence collection, SHAP analysis, and policy-governed action routing.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            icon={FiRefreshCw}
            onClick={() => selectedDatasetId && loadRuns(selectedDatasetId)}
            disabled={loading}
          >
            Refresh Logs
          </Button>
          <Button
            variant="primary"
            icon={FiPlay}
            onClick={() => setShowTriggerModal(true)}
            disabled={!selectedDatasetId}
          >
            Trigger Investigation
          </Button>
        </div>
      </div>

      {/* Dataset & Filter Toolbar */}
      <Card>
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 w-full md:w-auto">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Dataset:</span>
            <select
              value={selectedDatasetId}
              onChange={(e) => setSelectedDatasetId(e.target.value)}
              className="text-xs bg-white border border-slate-300 rounded-md px-3 py-1.5 font-medium text-slate-700 focus:outline-none focus:border-primary-500"
            >
              {datasets.map(d => (
                <option key={d._id || d.id} value={d._id || d.id}>{d.name} ({d.retentionType || 'customer'})</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
            {['all', 'COMPLETED', 'AWAITING_APPROVAL', 'BLOCKED', 'FAILED'].map(st => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'all' ? 'All Runs' : st.replace(/_/g, ' ')}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-56">
            <FiSearch className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search runs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-xs pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-primary-500"
            />
          </div>
        </div>
      </Card>

      {/* Runs Table */}
      <Card>
        {loading ? (
          <div className="py-12 flex justify-center">
            <LoadingSpinner size="lg" text="Loading agent execution logs..." />
          </div>
        ) : filteredRuns.length === 0 ? (
          <div className="py-12 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3 text-slate-400">
              <FiCpu className="h-6 w-6 text-indigo-500" />
            </div>
            <h3 className="text-sm font-semibold text-slate-800">No Agent Runs Recorded</h3>
            <p className="text-xs text-slate-400 mt-1">
              Click "Trigger Investigation" to execute a live Agentic AI analysis for an entity.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider bg-slate-50/50">
                  <th className="py-3 px-4">Entity</th>
                  <th className="py-3 px-4">Domain</th>
                  <th className="py-3 px-4">Trigger</th>
                  <th className="py-3 px-4">Tools Executed</th>
                  <th className="py-3 px-4">Outcome / Recommendation</th>
                  <th className="py-3 px-4">Duration</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredRuns.map((run) => (
                  <tr key={run._id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      #{run.entityId}
                    </td>
                    <td className="py-3 px-4 capitalize font-medium text-slate-700">
                      {run.domain}
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-[11px] font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                        {run.trigger?.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1">
                        <FiTool className="h-3 w-3 text-slate-400" />
                        <span className="font-semibold text-slate-800">{run.toolCalls?.length || 0}</span>
                        <span className="text-slate-400 text-[11px]">calls</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <div className="text-slate-900 font-medium truncate">
                        {run.recommendation?.recommendedAction || run.error || 'Investigation completed'}
                      </div>
                      <div className="text-[10px] text-slate-400 capitalize">{run.actionState?.replace(/_/g, ' ')}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-500 font-mono">
                      {run.durationMs ? `${run.durationMs}ms` : '—'}
                    </td>
                    <td className="py-3 px-4">
                      <Badge variant={STATUS_BADGES[run.status] || 'default'} className="capitalize">
                        {run.status?.replace(/_/g, ' ')}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedRun(run)}
                      >
                        Decision Trace
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* ── Decision Trace Modal ── */}
      {selectedRun && (
        <Modal
          isOpen={Boolean(selectedRun)}
          onClose={() => setSelectedRun(null)}
          title={`Evidence & Decision Trace — ${selectedRun.domain} #${selectedRun.entityId}`}
          size="xl"
        >
          <div className="space-y-5 text-xs max-h-[75vh] overflow-y-auto pr-1">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="flex items-center gap-4">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-semibold">Entity</span>
                  <p className="font-bold text-slate-900 text-sm">#{selectedRun.entityId}</p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-semibold">Trigger</span>
                  <p className="font-semibold text-slate-700">{selectedRun.trigger}</p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-semibold">Duration</span>
                  <p className="font-mono text-slate-700">{selectedRun.durationMs}ms</p>
                </div>
              </div>
              <Badge variant={STATUS_BADGES[selectedRun.status] || 'default'}>
                {selectedRun.status?.replace(/_/g, ' ')}
              </Badge>
            </div>

            {/* Agent Activity Lifecycle Stages */}
            <div className="bg-white p-3.5 border border-slate-200 rounded-lg space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <span>Agent Execution Lifecycle Stages</span>
                <span className="text-emerald-700 font-semibold flex items-center gap-1">
                  <FiCheckCircle className="h-3 w-3" /> Audited & Governed
                </span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                {[
                  { label: 'Investigated', desc: 'Context & risk factors evaluated' },
                  { label: 'Recommendation', desc: 'Strategy synthesized' },
                  { label: 'Message Prepared', desc: 'Personalized draft composed' },
                  { label: 'Policy Checked', desc: 'Governance rules validated' },
                  { label: 'Admin Approved', desc: 'Human sign-off verified' },
                  { label: 'Agent Executing', desc: 'Dispatch initiated' },
                  { label: 'Email Sent', desc: 'Delivered to demo address' },
                  { label: 'Follow-up Scheduled', desc: '7-day risk recheck set' }
                ].map((st, idx) => {
                  const isDone = selectedRun.status === 'COMPLETED' || selectedRun.actionState === 'action_executed';
                  return (
                    <div
                      key={idx}
                      className={`p-2 rounded border flex flex-col justify-between ${
                        isDone ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900' : 'bg-slate-50 border-slate-200 text-slate-500'
                      }`}
                    >
                      <div className="flex items-center gap-1 font-semibold text-[11px]">
                        <FiCheckCircle className="h-3 w-3 text-emerald-600 flex-shrink-0" />
                        <span className="truncate">{st.label}</span>
                      </div>
                      <span className="text-[10px] text-slate-500 mt-0.5 truncate">{st.desc}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 1. Retrieved Evidence */}
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wide mb-2">
                <FiInfo className="text-primary-600" />
                1. Factual Evidence Discovered
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {(selectedRun.retrievedEvidence || []).map((ev, i) => (
                  <div key={i} className="p-3 bg-white border border-slate-200 rounded-lg space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800 text-xs">{ev.category}</span>
                      <span className="text-[10px] text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">{ev.source}</span>
                    </div>
                    <p className="text-slate-600 text-xs leading-relaxed">{ev.summary}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* 2. Tool Calls Ledger */}
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wide mb-2">
                <FiTool className="text-indigo-600" />
                2. Structured Tool Execution Ledger ({selectedRun.toolCalls?.length || 0} calls)
              </div>
              <div className="space-y-1.5 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                {(selectedRun.toolCalls || []).map((tc, i) => (
                  <div key={i} className="p-2 bg-white rounded border border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-indigo-700">{tc.toolName}</span>
                      <span className="text-[10px] text-slate-400 font-mono">({tc.durationMs}ms)</span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                      <FiCheckCircle className="h-3 w-3" />
                      Executed
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 3. Evaluated Options */}
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wide mb-2">
                <FiSliders className="text-purple-600" />
                3. Evaluated Retention Options
              </div>
              <div className="space-y-1.5">
                {(selectedRun.evaluatedOptions || []).map((opt, i) => (
                  <div key={i} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-800">{opt.option}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{opt.reason}</p>
                    </div>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-purple-100 text-purple-800 capitalize">
                      {opt.viability}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 4. Policy Governance Check & Recommendation */}
            <div className="p-3.5 bg-indigo-50/70 border border-indigo-100 rounded-lg space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-indigo-950 font-bold text-xs uppercase tracking-wide">
                  <FiShield className="text-indigo-600" />
                  4. Governed Recommendation & Policy Decision
                </div>
                {selectedRun.policyChecks?.[0] && (
                  <Badge variant={selectedRun.policyChecks[0].decision === 'HUMAN_APPROVAL' ? 'warning' : 'success'}>
                    {selectedRun.policyChecks[0].decision}
                  </Badge>
                )}
              </div>

              {selectedRun.recommendation && (
                <div className="bg-white p-3 rounded-md border border-indigo-100 space-y-1.5">
                  <p className="font-bold text-slate-900 text-sm">{selectedRun.recommendation.recommendedAction}</p>
                  <p className="text-slate-700">{selectedRun.recommendation.reason}</p>
                  {selectedRun.recommendation.whyNow && (
                    <p className="text-[11px] text-slate-500">
                      <strong>Why Now:</strong> {selectedRun.recommendation.whyNow}
                    </p>
                  )}
                </div>
              )}

              {selectedRun.approvalRequestId && (
                <div className="flex items-center justify-between p-2 bg-amber-50 border border-amber-200 rounded text-amber-900 text-xs">
                  <span>Approval request submitted to the Governance & Approval Center.</span>
                  <a href="/retention/approvals" className="font-bold underline text-amber-950 hover:text-amber-800">
                    Open Approval Center →
                  </a>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <Button variant="outline" onClick={() => setSelectedRun(null)}>
                Close Trace
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Trigger + Live Execution Modal ── */}
      <Modal
        isOpen={showTriggerModal}
        onClose={() => { if (!isStreaming) setShowTriggerModal(false); }}
        title={isStreaming ? '🤖 Live Agentic AI Execution' : 'Trigger Controlled Agent Investigation'}
        size={isStreaming ? 'xl' : 'md'}
      >
        {!isStreaming ? (
          <div className="space-y-4 text-xs">
            <p className="text-slate-600">
              Execute a governed Agentic AI investigation. The agent will stream each step live — 
              discovering evidence, analyzing SHAP risk drivers, evaluating options, checking governance policies, and routing the action.
            </p>

            <div className="p-3 bg-indigo-50 border border-indigo-100 rounded-lg space-y-1">
              <p className="font-semibold text-indigo-900 text-xs">What will stream in real time:</p>
              {PHASE_META.map(p => (
                <div key={p.phase} className="flex items-center gap-2 text-[11px] text-indigo-700">
                  <span>{p.icon}</span>
                  <span>Step {p.phase}: {p.label}</span>
                </div>
              ))}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Entity Row Index / ID</label>
              <input
                type="text"
                className="w-full p-2 border border-slate-300 rounded-md focus:outline-none focus:border-primary-500 text-xs"
                placeholder="e.g. 1"
                value={triggerEntityId}
                onChange={(e) => setTriggerEntityId(e.target.value)}
              />
              <p className="text-[11px] text-slate-400 mt-1">Enter an entity ID that exists in the recommendations (run Generate Recommendations first if empty).</p>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <Button variant="outline" onClick={() => setShowTriggerModal(false)}>Cancel</Button>
              <Button
                variant="primary"
                icon={FiZap}
                disabled={!triggerEntityId}
                onClick={() => setIsStreaming(true)}
              >
                ▶ Start Live Investigation
              </Button>
            </div>
          </div>
        ) : (
          <LiveExecutionPanel
            datasetId={selectedDatasetId}
            entityId={triggerEntityId.trim()}
            token={token}
            onComplete={handleStreamComplete}
            onClose={() => { setShowTriggerModal(false); setIsStreaming(false); }}
          />
        )}
      </Modal>
    </div>
  );
};

export default AgentActivityPage;
