import { useState, useEffect, useCallback } from 'react';
import { useToast } from '../../context/ToastContext';
import { retentionService } from '../../services/retentionService';
import { datasetService } from '../../services/datasetService';
import {
  FiAlertTriangle, FiUser, FiMail, FiSend, FiRefreshCw,
  FiCheck, FiX, FiChevronDown, FiChevronUp, FiShield,
  FiEye, FiEdit3, FiLoader, FiAlertCircle, FiCheckCircle,
  FiDatabase, FiFileText, FiClock, FiCheckSquare, FiSquare,
  FiPieChart, FiTrendingUp, FiActivity, FiArrowRight, FiPrinter
} from 'react-icons/fi';
import Modal from '../../components/common/Modal';

// ─── Visual Constants ──────────────────────────────
const RISK_COLOR = {
  critical: { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200', badge: 'bg-red-600' },
  high:     { bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200', badge: 'bg-orange-500' },
  medium:   { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', badge: 'bg-amber-500' },
  low:      { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', badge: 'bg-emerald-500' },
};
const rc = (level) => RISK_COLOR[level] || RISK_COLOR.medium;

const POLICY_BADGE = {
  AUTO_EXECUTE:   { label: 'Allowed', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  AUTO_DRAFT:     { label: 'Review Rec.', color: 'text-blue-700 bg-blue-50 border-blue-200' },
  HUMAN_APPROVAL: { label: 'Approval Required', color: 'text-amber-700 bg-amber-50 border-amber-200' },
  BLOCKED:        { label: 'Blocked', color: 'text-red-700 bg-red-50 border-red-200' }
};

const STATUS_BADGE = {
  READY_FOR_APPROVAL: { label: 'Ready for Approval', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  SENT:               { label: 'Sent', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  SEND_FAILED:        { label: 'Send Failed', color: 'bg-red-50 text-red-700 border-red-200' },
  POLICY_BLOCKED:     { label: 'Policy Blocked', color: 'bg-slate-100 text-slate-700 border-slate-300' }
};

// ─── Formatted Executive Report Renderer ───────────
function ReportDetailView({ activeReportModal, reports, datasetName, onClose }) {
  const rep = reports?.[activeReportModal] || {};

  const handlePrint = () => {
    window.print();
  };

  // 1. Risk Summary Report
  if (activeReportModal === 'riskSummary') {
    const total = rep.totalEntities || 0;
    const crit = rep.criticalCount || 0;
    const high = rep.highCount || 0;
    const med = rep.mediumCount || 0;
    const low = rep.lowCount || 0;
    const priority = rep.highPriorityEntities ?? (crit + high);
    const scoreVal = rep.avgRiskScore != null
      ? (rep.avgRiskScore <= 1 ? (rep.avgRiskScore * 100) : rep.avgRiskScore)
      : 0;
    const pct = (val) => (total > 0 ? Math.round((val / total) * 100) : 0);

    return (
      <div className="space-y-4 text-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
          <div>
            <span className="text-slate-500">Dataset Context:</span>{' '}
            <strong className="text-slate-900 font-semibold">{datasetName}</strong>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live Scored Data
            </span>
            <span className="text-slate-400 text-[11px]">
              {rep.updatedAt ? new Date(rep.updatedAt).toLocaleDateString() : 'Active'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="p-3 bg-white border border-slate-200 rounded-lg">
            <span className="text-[11px] font-medium text-slate-500 block">Total Entities</span>
            <span className="text-2xl font-bold text-slate-900 mt-1 block">{total}</span>
            <span className="text-[11px] text-slate-400">Total scored records</span>
          </div>
          <div className="p-3 bg-red-50/50 border border-red-100 rounded-lg">
            <span className="text-[11px] font-medium text-red-700 block">High & Critical Risk</span>
            <span className="text-2xl font-bold text-red-700 mt-1 block">{priority}</span>
            <span className="text-[11px] text-red-600 font-medium">{pct(priority)}% of population</span>
          </div>
          <div className="p-3 bg-indigo-50/50 border border-indigo-100 rounded-lg">
            <span className="text-[11px] font-medium text-indigo-700 block">Average Risk Score</span>
            <span className="text-2xl font-bold text-indigo-700 mt-1 block">{scoreVal.toFixed(1)}%</span>
            <span className="text-[11px] text-indigo-600 font-medium">Cohort risk index</span>
          </div>
        </div>

        <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-white">
          <div className="flex justify-between items-center">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Risk Tier Breakdown
            </h4>
            <span className="text-[11px] text-slate-500">
              {total} verified entities
            </span>
          </div>

          {/* Visual Stacked Distribution Bar */}
          <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden flex">
            {crit > 0 && (
              <div
                style={{ width: `${pct(crit)}%` }}
                className="bg-red-500 transition-all duration-300"
                title={`Critical: ${crit} (${pct(crit)}%)`}
              />
            )}
            {high > 0 && (
              <div
                style={{ width: `${pct(high)}%` }}
                className="bg-orange-500 transition-all duration-300"
                title={`High: ${high} (${pct(high)}%)`}
              />
            )}
            {med > 0 && (
              <div
                style={{ width: `${pct(med)}%` }}
                className="bg-amber-400 transition-all duration-300"
                title={`Medium: ${med} (${pct(med)}%)`}
              />
            )}
            {low > 0 && (
              <div
                style={{ width: `${pct(low)}%` }}
                className="bg-emerald-500 transition-all duration-300"
                title={`Low: ${low} (${pct(low)}%)`}
              />
            )}
          </div>

          {/* Tiers Detail Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
            <div className="p-2.5 rounded bg-red-50/70 border border-red-200">
              <div className="flex items-center gap-1.5 font-semibold text-red-700 text-xs">
                <span className="h-2 w-2 rounded-full bg-red-500" /> Critical
              </div>
              <div className="text-lg font-bold text-slate-900 mt-1">{crit}</div>
              <div className="text-[11px] text-slate-500">{pct(crit)}% of total</div>
            </div>

            <div className="p-2.5 rounded bg-orange-50/70 border border-orange-200">
              <div className="flex items-center gap-1.5 font-semibold text-orange-700 text-xs">
                <span className="h-2 w-2 rounded-full bg-orange-500" /> High
              </div>
              <div className="text-lg font-bold text-slate-900 mt-1">{high}</div>
              <div className="text-[11px] text-slate-500">{pct(high)}% of total</div>
            </div>

            <div className="p-2.5 rounded bg-amber-50/70 border border-amber-200">
              <div className="flex items-center gap-1.5 font-semibold text-amber-700 text-xs">
                <span className="h-2 w-2 rounded-full bg-amber-500" /> Medium
              </div>
              <div className="text-lg font-bold text-slate-900 mt-1">{med}</div>
              <div className="text-[11px] text-slate-500">{pct(med)}% of total</div>
            </div>

            <div className="p-2.5 rounded bg-emerald-50/70 border border-emerald-200">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-700 text-xs">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> Low
              </div>
              <div className="text-lg font-bold text-slate-900 mt-1">{low}</div>
              <div className="text-[11px] text-slate-500">{pct(low)}% of total</div>
            </div>
          </div>
        </div>

        <div className="p-3.5 bg-indigo-50/40 border border-indigo-100 rounded-lg text-xs leading-relaxed text-slate-700">
          <span className="font-bold text-indigo-950 block mb-1">Executive Recommendation:</span>
          Machine learning risk scoring identified <strong className="text-red-700">{priority} high-priority entities</strong> ({pct(priority)}% of population) requiring immediate retention intervention. Proactive outreach strategies have been automatically drafted to mitigate attrition risk.
        </div>

        <div className="flex justify-between items-center pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 font-medium rounded-lg"
          >
            <FiPrinter className="h-3.5 w-3.5 text-slate-500" /> Print Summary
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  // 2. Retention Outreach Report
  if (activeReportModal === 'outreachSummary') {
    const eligible = rep.eligibleCount || 0;
    const ready = rep.readyForApprovalCount || 0;
    const sent = rep.approvedAndSentCount || 0;
    const followUps = rep.pendingFollowUps || 0;
    const sentPct = eligible > 0 ? Math.round((sent / eligible) * 100) : 0;

    return (
      <div className="space-y-4 text-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
          <div>
            <span className="text-slate-500">Dataset Context:</span>{' '}
            <strong className="text-slate-900 font-semibold">{datasetName}</strong>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Human-in-the-Loop Active
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 bg-white border border-slate-200 rounded-lg">
            <span className="text-[11px] font-medium text-slate-500 block">1. Risk Eligible</span>
            <span className="text-2xl font-bold text-slate-900 mt-1 block">{eligible}</span>
            <span className="text-[11px] text-slate-400">High & critical entities</span>
          </div>

          <div className="p-3 bg-indigo-50/50 border border-indigo-100 rounded-lg">
            <span className="text-[11px] font-medium text-indigo-700 block">2. Ready for Approval</span>
            <span className="text-2xl font-bold text-indigo-700 mt-1 block">{ready}</span>
            <span className="text-[11px] text-indigo-600 font-medium">Pending manager review</span>
          </div>

          <div className="p-3 bg-emerald-50/50 border border-emerald-100 rounded-lg">
            <span className="text-[11px] font-medium text-emerald-700 block">3. Approved & Sent</span>
            <span className="text-2xl font-bold text-emerald-700 mt-1 block">{sent}</span>
            <span className="text-[11px] text-emerald-600 font-medium">{sentPct}% executed</span>
          </div>

          <div className="p-3 bg-purple-50/50 border border-purple-100 rounded-lg">
            <span className="text-[11px] font-medium text-purple-700 block">4. Active Follow-ups</span>
            <span className="text-2xl font-bold text-purple-700 mt-1 block">{followUps}</span>
            <span className="text-[11px] text-purple-600 font-medium">Post-outreach checks</span>
          </div>
        </div>

        <div className="border border-slate-200 rounded-lg p-4 space-y-2 bg-white">
          <div className="flex justify-between text-xs font-semibold">
            <span className="text-slate-700">Outreach Execution Progress</span>
            <span className="text-indigo-600 font-bold">{sentPct}% Completed</span>
          </div>
          <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              style={{ width: `${Math.min(100, Math.max(sentPct, eligible > 0 && sent > 0 ? 5 : 0))}%` }}
              className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 rounded-full transition-all duration-300"
            />
          </div>
          <p className="text-[11px] text-slate-500 pt-1">
            {sent} out of {eligible} targeted entities have completed approved outreach. {ready} remain pending in the review queue.
          </p>
        </div>

        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs leading-relaxed text-slate-600">
          <span className="font-semibold text-slate-900 block mb-1">Safety & Compliance Policy:</span>
          All automated drafts strictly adhere to governance bounds. No messages are dispatched autonomously without human manager sign-off or pre-configured policy clearance.
        </div>

        <div className="flex justify-between items-center pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 font-medium rounded-lg"
          >
            <FiPrinter className="h-3.5 w-3.5 text-slate-500" /> Print Summary
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  // 3. Intervention Report
  if (activeReportModal === 'interventionReport') {
    const total = rep.totalActions || 0;
    const actionTypes = rep.actionTypes || {};
    const followUps = rep.followUpsScheduled || 0;
    const active = rep.activeInterventions || 0;
    const actionEntries = Object.entries(actionTypes);

    return (
      <div className="space-y-4 text-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
          <div>
            <span className="text-slate-500">Dataset Context:</span>{' '}
            <strong className="text-slate-900 font-semibold">{datasetName}</strong>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
            <FiActivity className="h-3 w-3" /> Operational Log
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-white border border-slate-200 rounded-lg">
            <span className="text-[11px] font-medium text-slate-500 block">Total Interventions</span>
            <span className="text-2xl font-bold text-slate-900 mt-1 block">{total}</span>
            <span className="text-[11px] text-slate-400">All recorded actions</span>
          </div>

          <div className="p-3 bg-indigo-50/50 border border-indigo-100 rounded-lg">
            <span className="text-[11px] font-medium text-indigo-700 block">Active Interventions</span>
            <span className="text-2xl font-bold text-indigo-700 mt-1 block">{active}</span>
            <span className="text-[11px] text-indigo-600 font-medium">Currently in-flight</span>
          </div>

          <div className="p-3 bg-emerald-50/50 border border-emerald-100 rounded-lg">
            <span className="text-[11px] font-medium text-emerald-700 block">Follow-Ups Scheduled</span>
            <span className="text-2xl font-bold text-emerald-700 mt-1 block">{followUps}</span>
            <span className="text-[11px] text-emerald-600 font-medium">Automated checkpoints</span>
          </div>
        </div>

        <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-white">
          <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Intervention Strategy Breakdown
          </h4>
          {actionEntries.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-400">
              No specific action categories recorded yet. Approve outreach actions to log interventions.
            </div>
          ) : (
            <div className="space-y-2">
              {actionEntries.map(([type, count]) => {
                const label = type.replace(/_/g, ' ').toUpperCase();
                const share = total > 0 ? Math.round((count / total) * 100) : 0;
                return (
                  <div key={type} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700">{label}</span>
                      <span className="text-slate-500 font-semibold">{count} ({share}%)</span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${share}%` }}
                        className="h-full bg-indigo-600 rounded-full"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex justify-between items-center pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 font-medium rounded-lg"
          >
            <FiPrinter className="h-3.5 w-3.5 text-slate-500" /> Print Summary
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  // 4. Outcome & ROI Report
  if (activeReportModal === 'outcomeRoiReport') {
    const isAvailable = rep.status === 'available';
    const totalInterventions = rep.interventionsCount || 0;
    const realizedOutcomes = rep.realizedOutcomesCount || 0;
    const retained = rep.retainedCount || 0;
    const churned = rep.churnedCount || 0;
    const rate = rep.retentionRate || '0%';

    return (
      <div className="space-y-4 text-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
          <div>
            <span className="text-slate-500">Dataset Context:</span>{' '}
            <strong className="text-slate-900 font-semibold">{datasetName}</strong>
          </div>
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border ${
            isAvailable
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-amber-50 text-amber-700 border-amber-200'
          }`}>
            <FiShield className="h-3 w-3" /> Strict Verified Data Policy
          </span>
        </div>

        {isAvailable ? (
          <>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-emerald-50/50 border border-emerald-100 rounded-lg">
                <span className="text-[11px] font-medium text-emerald-700 block">Verified Retention Rate</span>
                <span className="text-2xl font-bold text-emerald-700 mt-1 block">{rate}</span>
                <span className="text-[11px] text-emerald-600 font-medium">Post-intervention success</span>
              </div>
              <div className="p-3 bg-white border border-slate-200 rounded-lg">
                <span className="text-[11px] font-medium text-slate-500 block">Retained Entities</span>
                <span className="text-2xl font-bold text-slate-900 mt-1 block">{retained}</span>
                <span className="text-[11px] text-slate-400">Confirmed non-churned</span>
              </div>
              <div className="p-3 bg-red-50/50 border border-red-100 rounded-lg">
                <span className="text-[11px] font-medium text-red-700 block">Churned After Outreach</span>
                <span className="text-2xl font-bold text-red-700 mt-1 block">{churned}</span>
                <span className="text-[11px] text-red-600 font-medium">Attrition despite action</span>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-4 space-y-2 bg-white text-xs">
              <h4 className="font-bold text-slate-900 uppercase tracking-wider">Cohort Conversion Summary</h4>
              <p className="text-slate-600 leading-relaxed">
                Out of {realizedOutcomes} verified entity outcomes, {retained} were successfully preserved following proactive retention intervention, yielding a net {rate} retention efficiency.
              </p>
            </div>
          </>
        ) : (
          <div className="border border-amber-200 bg-amber-50/40 rounded-xl p-5 space-y-3 text-xs">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-amber-100 rounded-lg text-amber-700 mt-0.5">
                <FiClock className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h4 className="font-bold text-slate-900 text-sm">Observation Cycle in Progress</h4>
                <p className="text-slate-600 leading-relaxed">
                  {rep.message || 'Real retention outcomes populate after the observation period ends.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="bg-white p-3 rounded-lg border border-amber-200/80">
                <span className="text-[11px] font-medium text-slate-500 block">Total Interventions</span>
                <span className="text-xl font-bold text-slate-900 mt-0.5 block">{totalInterventions}</span>
                <span className="text-[10px] text-slate-400">Actions logged</span>
              </div>
              <div className="bg-white p-3 rounded-lg border border-amber-200/80">
                <span className="text-[11px] font-medium text-slate-500 block">Realized Outcomes</span>
                <span className="text-xl font-bold text-slate-900 mt-0.5 block">{realizedOutcomes}</span>
                <span className="text-[10px] text-amber-600 font-semibold">Awaiting observation maturity</span>
              </div>
            </div>

            <div className="text-[11px] text-slate-600 bg-white/80 p-2.5 rounded border border-amber-100">
              💡 <strong>Integrity Guarantee:</strong> RetentionIQ avoids synthetic or fabricated ROI figures. Authentic retention rates are calculated purely when confirmed outcome data is logged.
            </div>
          </div>
        )}

        <div className="flex justify-between items-center pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 font-medium rounded-lg"
          >
            <FiPrinter className="h-3.5 w-3.5 text-slate-500" /> Print Summary
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 text-xs text-slate-500">
      No report details available.
    </div>
  );
}

export default function CustomerOutreachPage() {
  const { addToast } = useToast();

  const [datasets, setDatasets] = useState([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState('');
  const [datasetName, setDatasetName] = useState('');
  const [riskFilter, setRiskFilter] = useState('high_and_critical');
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Selection state — DEFAULT IS 0 SELECTED
  const [selectedCustomers, setSelectedCustomers] = useState({});

  // Execution state
  const [executing, setExecuting] = useState(false);

  // Modal Review & Edit state
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [activeReviewCustomer, setActiveReviewCustomer] = useState(null);
  const [editedSubject, setEditedSubject] = useState('');
  const [editedBody, setEditedBody] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  // Reports & Tasks state
  const [reports, setReports] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [loadingReports, setLoadingReports] = useState(false);
  const [activeReportModal, setActiveReportModal] = useState(null); // 'riskSummary', etc.

  // ── Load Datasets ──────────────────────────────
  useEffect(() => {
    datasetService.getDatasets().then(res => {
      const list = Array.isArray(res) ? res : (res?.data?.data || res?.data || []);
      setDatasets(list);
      if (list.length > 0 && !selectedDatasetId) {
        setSelectedDatasetId(list[0]._id || list[0].id);
        setDatasetName(list[0].name || list[0].filename || 'Dataset');
      }
    }).catch(err => {
      console.warn('Dataset load failed:', err.message);
    });
  }, []);

  // ── Load Eligible Customers (Pre-prepared by Agent) ──
  const loadEligible = useCallback(async () => {
    if (!selectedDatasetId) return;
    setLoading(true);
    setError(null);
    setSelectedCustomers({}); // Always reset selection to 0
    try {
      const res = await retentionService.getEligibleCustomers(selectedDatasetId, { riskFilter, limit: 100 });
      setCustomers(res.data.data || []);
      if (res.data.datasetName) setDatasetName(res.data.datasetName);
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to load eligible customers.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [selectedDatasetId, riskFilter]);

  // ── Load Automated Reports and Agent Tasks ─────
  const loadReportsAndTasks = useCallback(async () => {
    if (!selectedDatasetId) return;
    setLoadingReports(true);
    try {
      const [repRes, taskRes] = await Promise.all([
        retentionService.getAgentReports(selectedDatasetId).catch(() => null),
        retentionService.getAgentTasks(selectedDatasetId).catch(() => null)
      ]);
      if (repRes?.data?.reports) setReports(repRes.data.reports);
      if (taskRes?.data?.tasks) setTasks(taskRes.data.tasks);
    } catch (e) {
      console.warn('Reports/Tasks load error:', e.message);
    } finally {
      setLoadingReports(false);
    }
  }, [selectedDatasetId]);

  useEffect(() => {
    loadEligible();
    loadReportsAndTasks();
  }, [loadEligible, loadReportsAndTasks]);

  // ── Selection Handlers ────────────────────────
  const toggleSelect = (entityId) => {
    setSelectedCustomers(prev => {
      const copy = { ...prev };
      if (copy[entityId]) delete copy[entityId];
      else copy[entityId] = true;
      return copy;
    });
  };

  const selectAllEligible = () => {
    const unapproved = customers.filter(c => c.status !== 'SENT');
    const next = {};
    unapproved.forEach(c => { next[c.entityId] = true; });
    setSelectedCustomers(next);
  };

  const clearSelection = () => {
    setSelectedCustomers({});
  };

  // ── Single Customer Approval & Execution ──────
  const handleApproveSingle = async (customer) => {
    setExecuting(true);
    try {
      const payload = {
        datasetId: selectedDatasetId,
        customers: [{
          entityId: customer.entityId,
          displayId: customer.displayId,
          subject: (activeReviewCustomer?.entityId === customer.entityId && editedSubject) || customer.preparedSubject,
          body: (activeReviewCustomer?.entityId === customer.entityId && editedBody) || customer.preparedBody,
          intendedEmail: customer.intendedEmail,
          riskScore: customer.riskScore,
          riskLevel: customer.riskLevel,
          selectedRecommendations: customer.recommendations,
          isEdited: activeReviewCustomer?.entityId === customer.entityId ? isEditing : !!customer.isEdited
        }]
      };

      const res = await retentionService.approveOutreach(payload);
      const outcome = res.data.data?.[0];

      if (outcome && outcome.status === 'SENT') {
        // Update customer in table
        setCustomers(prev => prev.map(c => {
          if (c.entityId === customer.entityId) {
            return {
              ...c,
              status: 'SENT',
              lastSentAt: new Date(),
              followUpDate: outcome.followUpDate
            };
          }
          return c;
        }));

        // Remove from selection
        setSelectedCustomers(prev => {
          const next = { ...prev };
          delete next[customer.entityId];
          return next;
        });

        addToast(`Approved & Executed: Email dispatched to ${outcome.demoRecipient} (Demo)`, 'success');
        if (reviewModalOpen) setReviewModalOpen(false);
        loadReportsAndTasks();
      } else {
        const errorMsg = outcome?.error || 'Send operation failed';
        setCustomers(prev => prev.map(c => c.entityId === customer.entityId ? { ...c, status: 'SEND_FAILED', sendError: errorMsg } : c));
        addToast(errorMsg, 'error');
      }
    } catch (err) {
      addToast(err.response?.data?.message || 'Execution error', 'error');
    } finally {
      setExecuting(false);
    }
  };

  // ── Bulk Approval & Execution ─────────────────
  const handleApproveSelected = async () => {
    const selectedIds = Object.keys(selectedCustomers);
    if (selectedIds.length === 0) return;

    const targets = customers.filter(c => selectedCustomers[c.entityId] && c.status !== 'SENT');
    if (targets.length === 0) {
      addToast('Selected customers are already sent or not actionable.', 'warning');
      return;
    }

    setExecuting(true);
    try {
      const payload = {
        datasetId: selectedDatasetId,
        customers: targets.map(c => ({
          entityId: c.entityId,
          displayId: c.displayId,
          subject: c.preparedSubject,
          body: c.preparedBody,
          intendedEmail: c.intendedEmail,
          riskScore: c.riskScore,
          riskLevel: c.riskLevel,
          selectedRecommendations: c.recommendations,
          isEdited: !!c.isEdited
        }))
      };

      const res = await retentionService.approveOutreach(payload);
      const results = res.data.data || [];
      const sentIds = new Set(results.filter(r => r.status === 'SENT').map(r => r.entityId));

      setCustomers(prev => prev.map(c => {
        if (sentIds.has(c.entityId)) {
          const r = results.find(item => item.entityId === c.entityId);
          return {
            ...c,
            status: 'SENT',
            lastSentAt: new Date(),
            followUpDate: r?.followUpDate
          };
        }
        const failedItem = results.find(item => item.entityId === c.entityId && item.status !== 'SENT');
        if (failedItem) {
          return {
            ...c,
            status: failedItem.status === 'POLICY_BLOCKED' ? 'POLICY_BLOCKED' : 'SEND_FAILED',
            sendError: failedItem.error
          };
        }
        return c;
      }));

      setSelectedCustomers({});
      addToast(`Executed ${res.data.sentCount} outreach action(s) via Agent automation`, 'success');
      loadReportsAndTasks();
    } catch (err) {
      addToast(err.response?.data?.message || 'Bulk approval failed', 'error');
    } finally {
      setExecuting(false);
    }
  };

  // ── Open View/Review Modal ────────────────────
  const openReviewModal = (customer) => {
    setActiveReviewCustomer(customer);
    setEditedSubject(customer.preparedSubject);
    setEditedBody(customer.preparedBody);
    setIsEditing(false);
    setReviewModalOpen(true);
  };

  const selectedCount = Object.keys(selectedCustomers).length;
  const eligibleCount = customers.length;
  const readyCount = customers.filter(c => c.status === 'READY_FOR_APPROVAL').length;
  const sentCount = customers.filter(c => c.status === 'SENT').length;

  return (
    <div className="space-y-6">
      {/* ── Page Header ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-sm">
              <FiSend className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Customer Outreach</h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Agent Identifies & Prepares → Policy Check → Admin Approves → Automatic Agent Execution
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 px-3 py-1 rounded-full font-medium flex items-center gap-1.5">
            <FiShield className="h-3 w-3" /> Governed Execution
          </span>
          <span className="text-xs bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1 rounded-full font-medium">
            Demo Deliveries: <code className="font-mono text-amber-900 font-semibold">pj414942@gmail.com</code>
          </span>
        </div>
      </div>

      {/* ── Status Bar & Dataset Selection ── */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 flex-wrap">
          {/* Dataset Selector */}
          {datasets.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Dataset:</span>
              <select
                value={selectedDatasetId}
                onChange={e => {
                  const ds = datasets.find(d => (d._id || d.id) === e.target.value);
                  setSelectedDatasetId(e.target.value);
                  setDatasetName(ds?.name || ds?.filename || 'Dataset');
                }}
                className="text-xs bg-slate-50 border border-slate-300 rounded-md px-3 py-1.5 font-medium text-slate-800 focus:outline-none focus:border-indigo-500"
              >
                {datasets.map(d => (
                  <option key={d._id || d.id} value={d._id || d.id}>
                    {d.name || d.filename} ({d.retentionType || 'customer'})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Risk Filter */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
            {[
              { id: 'high_and_critical', label: '⚡ High & Critical' },
              { id: 'critical', label: '🔴 Critical Only' },
              { id: 'high', label: '🟠 High Only' }
            ].map(f => (
              <button
                key={f.id}
                onClick={() => setRiskFilter(f.id)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                  riskFilter === f.id
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Counter & Refresh */}
        <div className="flex items-center gap-3">
          <div className="text-xs text-slate-600 flex items-center gap-3">
            <span>Eligible for Outreach: <strong className="text-slate-900">{eligibleCount}</strong></span>
            <span className="text-slate-300">|</span>
            <span>Ready for Approval: <strong className="text-indigo-600">{readyCount}</strong></span>
            <span className="text-slate-300">|</span>
            <span>Sent: <strong className="text-emerald-600">{sentCount}</strong></span>
            <span className="text-slate-300">|</span>
            <span className="bg-slate-100 px-2 py-0.5 rounded font-medium text-slate-800">
              Selected: <strong>{selectedCount}</strong>
            </span>
          </div>

          <button
            onClick={() => { loadEligible(); loadReportsAndTasks(); }}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-600 border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
          >
            <FiRefreshCw className={`h-3 w-3 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* ── Error Banner ── */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
          <FiAlertCircle className="h-5 w-5 text-red-500 mt-0.5 flex-shrink-0" />
          <div>
            <p className="text-sm font-semibold text-red-800">Unable to load eligible candidates</p>
            <p className="text-xs text-red-600 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* ── Outreach Action Table ── */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        {/* Table Toolbar */}
        <div className="px-6 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={selectedCount === eligibleCount ? clearSelection : selectAllEligible}
              className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded hover:bg-indigo-100 transition-colors"
            >
              {selectedCount === eligibleCount ? <FiCheckSquare className="h-3.5 w-3.5" /> : <FiSquare className="h-3.5 w-3.5" />}
              {selectedCount === eligibleCount ? 'Deselect All' : 'Select All Eligible'}
            </button>
            {selectedCount > 0 && (
              <button
                onClick={clearSelection}
                className="text-xs text-slate-500 hover:text-slate-800 font-medium px-2 py-1"
              >
                Clear selection
              </button>
            )}
          </div>

          {/* Bulk Approve Button */}
          {selectedCount > 0 && (
            <button
              onClick={handleApproveSelected}
              disabled={executing}
              className="flex items-center gap-2 px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow-xs transition-colors disabled:opacity-50"
            >
              {executing ? (
                <><FiLoader className="h-3.5 w-3.5 animate-spin" /> Executing…</>
              ) : (
                <><FiCheck className="h-3.5 w-3.5" /> Approve Selected ({selectedCount})</>
              )}
            </button>
          )}
        </div>

        {/* Loading state */}
        {loading && (
          <div className="py-16 flex flex-col items-center justify-center">
            <FiLoader className="h-8 w-8 text-indigo-600 animate-spin mb-2" />
            <p className="text-xs font-medium text-slate-600">Agent evaluating risk scores & preparing recommendations…</p>
          </div>
        )}

        {/* Empty state */}
        {!loading && !error && customers.length === 0 && (
          <div className="py-16 text-center">
            <FiCheckCircle className="h-12 w-12 text-emerald-400 mx-auto mb-3" />
            <p className="text-base font-semibold text-slate-800">No Customers Require Intervention</p>
            <p className="text-xs text-slate-500 mt-1">
              No high or critical churn risk records detected. Check your Risk Score analysis or switch risk filters.
            </p>
          </div>
        )}

        {/* Table rows */}
        {!loading && customers.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4 w-10 text-center">
                    <span className="sr-only">Select</span>
                  </th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Risk</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Recommendation</th>
                  <th className="py-3 px-4">Message</th>
                  <th className="py-3 px-4">Policy</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {customers.map((c) => {
                  const isSelected = !!selectedCustomers[c.entityId];
                  const r = rc(c.riskLevel);
                  const isSent = c.status === 'SENT';
                  const pol = POLICY_BADGE[c.policyDecision] || POLICY_BADGE.AUTO_EXECUTE;
                  const stat = STATUS_BADGE[c.status] || STATUS_BADGE.READY_FOR_APPROVAL;

                  return (
                    <tr
                      key={c.entityId}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isSelected ? 'bg-indigo-50/40' : isSent ? 'bg-emerald-50/20' : ''
                      }`}
                    >
                      {/* Select Checkbox */}
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          disabled={isSent}
                          onClick={() => toggleSelect(c.entityId)}
                          className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                            isSent
                              ? 'bg-slate-100 border-slate-300 cursor-not-allowed text-slate-400'
                              : isSelected
                              ? 'bg-indigo-600 border-indigo-600 text-white'
                              : 'border-slate-300 hover:border-indigo-400'
                          }`}
                        >
                          {isSelected && <FiCheck className="h-3 w-3" />}
                        </button>
                      </td>

                      {/* Customer ID & Email */}
                      <td className="py-3 px-4 font-medium text-slate-900">
                        <div className="font-semibold text-slate-900">{c.displayId}</div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                          <FiMail className="h-3 w-3" />
                          <span>{c.displayIntended}</span>
                        </div>
                      </td>

                      {/* Risk */}
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold text-white ${r.badge}`}>
                          <FiAlertTriangle className="h-3 w-3" />
                          {Math.round(c.riskScore)}% {c.riskLevel?.toUpperCase()}
                        </span>
                      </td>

                      {/* Priority */}
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${r.bg} ${r.text} ${r.border} capitalize`}>
                          {c.priorityTier} Priority
                        </span>
                      </td>

                      {/* Recommendation */}
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-medium text-slate-800 truncate" title={c.recommendationSummary}>
                          {c.recommendationSummary}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                          {c.riskFactors?.slice(0, 2).join(' · ') || 'Elevated model churn score'}
                        </div>
                      </td>

                      {/* Message Status */}
                      <td className="py-3 px-4">
                        <span className="text-[11px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                          {c.isEdited ? 'Edited by Admin' : 'Prepared'}
                        </span>
                      </td>

                      {/* Policy Check */}
                      <td className="py-3 px-4">
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${pol.color}`}>
                          <FiShield className="inline h-2.5 w-2.5 mr-1" />
                          {pol.label}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        {isSent ? (
                          <div className="flex flex-col">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded w-fit">
                              <FiCheckCircle className="h-3 w-3" /> SENT
                            </span>
                            <span className="text-[10px] text-emerald-600 mt-0.5">
                              Follow-up in 7 days
                            </span>
                          </div>
                        ) : (
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${stat.color}`}>
                            {stat.label}
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openReviewModal(c)}
                            className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors"
                          >
                            <FiEye className="h-3 w-3 text-slate-500" />
                            View
                          </button>

                          {!isSent && c.status !== 'POLICY_BLOCKED' && (
                            <button
                              type="button"
                              onClick={() => handleApproveSingle(c)}
                              disabled={executing}
                              className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded transition-colors disabled:opacity-50"
                            >
                              <FiCheck className="h-3 w-3" />
                              Approve
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Review & Approval Modal ── */}
      {activeReviewCustomer && (
        <Modal
          isOpen={reviewModalOpen}
          onClose={() => setReviewModalOpen(false)}
          title={`Outreach Review & Approval — ${activeReviewCustomer.displayId}`}
          size="lg"
        >
          <div className="space-y-4 text-xs">
            {/* Customer & Policy Metadata Card */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold">Customer</span>
                <p className="font-bold text-slate-900 text-sm">{activeReviewCustomer.displayId}</p>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold">Risk Assessment</span>
                <p className={`font-bold text-sm ${rc(activeReviewCustomer.riskLevel).text}`}>
                  {Math.round(activeReviewCustomer.riskScore)}% {activeReviewCustomer.riskLevel?.toUpperCase()}
                </p>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold">Policy Governance</span>
                <p className="font-semibold text-slate-800 mt-0.5">
                  <FiShield className="inline text-indigo-600 mr-1" />
                  {POLICY_BADGE[activeReviewCustomer.policyDecision]?.label || activeReviewCustomer.policyDecision}
                </p>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold">Follow-Up</span>
                <p className="font-medium text-slate-700 mt-0.5">Recheck risk (+7 days)</p>
              </div>
            </div>

            {/* Delivery Safeguard Warning */}
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-amber-800 font-bold">Intended Recipient:</span>
                <span className="font-mono text-slate-800">{activeReviewCustomer.displayIntended}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-amber-800 font-bold">Demo Delivery Destination:</span>
                <span className="font-mono text-indigo-700 font-bold">{activeReviewCustomer.demoRecipient}</span>
              </div>
              <p className="text-[11px] text-amber-700 mt-1">
                Notice: All actual outbound messages in this demo environment are safely dispatched to the configured demo mailbox.
              </p>
            </div>

            {/* Recommendations Applied */}
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1.5">
                Applied Retention Recommendations
              </span>
              <div className="space-y-1.5">
                {activeReviewCustomer.recommendations?.map((rec, i) => (
                  <div key={i} className="p-2 bg-indigo-50/50 border border-indigo-100 rounded text-slate-700">
                    <span className="font-bold text-indigo-900">{rec.title}:</span> {rec.reason}
                  </div>
                ))}
              </div>
            </div>

            {/* Email Subject & Message Preview */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Agent Generated Message {isEditing && <span className="text-indigo-600 font-bold">(EDITED_BY_ADMIN)</span>}
                </span>
                <button
                  type="button"
                  onClick={() => setIsEditing(!isEditing)}
                  className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold flex items-center gap-1"
                >
                  <FiEdit3 className="h-3 w-3" />
                  {isEditing ? 'Revert to Agent Original' : 'Edit Message'}
                </button>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Subject</label>
                {isEditing ? (
                  <input
                    type="text"
                    value={editedSubject}
                    onChange={e => setEditedSubject(e.target.value)}
                    className="w-full text-xs font-semibold text-slate-900 border border-slate-300 rounded px-3 py-1.5 focus:outline-none focus:border-indigo-500"
                  />
                ) : (
                  <p className="p-2 bg-slate-50 border border-slate-200 rounded font-semibold text-slate-800 text-xs">
                    {editedSubject || activeReviewCustomer.preparedSubject}
                  </p>
                )}
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Body</label>
                {isEditing ? (
                  <textarea
                    rows={8}
                    value={editedBody}
                    onChange={e => setEditedBody(e.target.value)}
                    className="w-full text-xs text-slate-800 font-sans border border-slate-300 rounded p-2.5 focus:outline-none focus:border-indigo-500"
                  />
                ) : (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded text-slate-700 whitespace-pre-wrap font-sans text-xs leading-relaxed max-h-48 overflow-y-auto">
                    {editedBody || activeReviewCustomer.preparedBody}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-200">
              <span className="text-xs font-semibold text-slate-500">
                Status: <span className="text-indigo-700">{activeReviewCustomer.status}</span>
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReviewModalOpen(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 font-medium"
                >
                  Cancel
                </button>
                {activeReviewCustomer.status !== 'SENT' && (
                  <button
                    type="button"
                    onClick={() => handleApproveSingle(activeReviewCustomer)}
                    disabled={executing}
                    className="flex items-center gap-1.5 px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded shadow-xs disabled:opacity-50"
                  >
                    {executing ? (
                      <><FiLoader className="h-3 w-3 animate-spin" /> Executing…</>
                    ) : (
                      <><FiCheck className="h-3.5 w-3.5" /> Approve & Execute Outreach</>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Section: Automated Agent Reports ── */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FiFileText className="text-indigo-600" />
              Automated Agent Reports
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Continuously generated intelligence summaries based on actual platform data
            </p>
          </div>
          {loadingReports && <FiLoader className="h-4 w-4 animate-spin text-slate-400" />}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {/* 1. Risk Summary Report */}
          <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/50 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-bold text-slate-900">Risk Summary</span>
                <span className="text-[10px] text-slate-400">Updated</span>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Total Entities: <strong className="text-slate-800">{reports?.riskSummary?.totalEntities ?? '—'}</strong>
              </p>
              <div className="text-[11px] text-slate-500 space-y-0.5 mt-2">
                <div>Critical Risk: <strong className="text-red-600">{reports?.riskSummary?.criticalCount ?? 0}</strong></div>
                <div>High Risk: <strong className="text-orange-600">{reports?.riskSummary?.highCount ?? 0}</strong></div>
              </div>
            </div>
            <button
              onClick={() => setActiveReportModal('riskSummary')}
              className="mt-3 text-xs text-indigo-600 hover:text-indigo-800 font-semibold text-left flex items-center gap-1"
            >
              View Report <FiArrowRight className="h-3 w-3" />
            </button>
          </div>

          {/* 2. Retention Outreach Report */}
          <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/50 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-bold text-slate-900">Outreach Summary</span>
                <span className="text-[10px] text-slate-400">Live</span>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Eligible: <strong className="text-slate-800">{reports?.outreachSummary?.eligibleCount ?? eligibleCount}</strong>
              </p>
              <div className="text-[11px] text-slate-500 space-y-0.5 mt-2">
                <div>Ready for Approval: <strong className="text-indigo-600">{reports?.outreachSummary?.readyForApprovalCount ?? readyCount}</strong></div>
                <div>Approved & Sent: <strong className="text-emerald-600">{reports?.outreachSummary?.approvedAndSentCount ?? sentCount}</strong></div>
              </div>
            </div>
            <button
              onClick={() => setActiveReportModal('outreachSummary')}
              className="mt-3 text-xs text-indigo-600 hover:text-indigo-800 font-semibold text-left flex items-center gap-1"
            >
              View Report <FiArrowRight className="h-3 w-3" />
            </button>
          </div>

          {/* 3. Intervention Report */}
          <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/50 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-bold text-slate-900">Intervention Report</span>
                <span className="text-[10px] text-slate-400">Live</span>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Recorded Actions: <strong className="text-slate-800">{reports?.interventionReport?.totalActions ?? '0'}</strong>
              </p>
              <div className="text-[11px] text-slate-500 space-y-0.5 mt-2">
                <div>Follow-ups Scheduled: <strong className="text-slate-700">{reports?.interventionReport?.followUpsScheduled ?? 0}</strong></div>
                <div>Active Interventions: <strong className="text-slate-700">{reports?.interventionReport?.activeInterventions ?? 0}</strong></div>
              </div>
            </div>
            <button
              onClick={() => setActiveReportModal('interventionReport')}
              className="mt-3 text-xs text-indigo-600 hover:text-indigo-800 font-semibold text-left flex items-center gap-1"
            >
              View Report <FiArrowRight className="h-3 w-3" />
            </button>
          </div>

          {/* 4. Outcome & ROI Report */}
          <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/50 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-bold text-slate-900">Outcome & ROI</span>
                <span className="text-[10px] text-amber-600 font-semibold">Strict Data</span>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Status: <strong className="text-amber-700">
                  {reports?.outcomeRoiReport?.status === 'available' ? 'Available' : 'Insufficient data'}
                </strong>
              </p>
              <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
                {reports?.outcomeRoiReport?.status === 'available'
                  ? `Retained: ${reports.outcomeRoiReport.retainedCount} | Churned: ${reports.outcomeRoiReport.churnedCount}`
                  : 'Real retention outcomes populate after follow-up period.'}
              </p>
            </div>
            <button
              onClick={() => setActiveReportModal('outcomeRoiReport')}
              className="mt-3 text-xs text-indigo-600 hover:text-indigo-800 font-semibold text-left flex items-center gap-1"
            >
              View Details <FiArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* ── Section: Agent Follow-Up Tasks (Task Center) ── */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FiClock className="text-indigo-600" />
              Agent Tasks & Follow-ups
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Automated post-intervention risk checks and scheduled retention actions
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
            {tasks.length} active task{tasks.length !== 1 ? 's' : ''}
          </span>
        </div>

        {tasks.length === 0 ? (
          <div className="p-6 text-center text-slate-400 text-xs bg-slate-50 rounded-lg">
            No pending tasks. Approved outreach actions automatically schedule follow-up checks.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
            {tasks.map(t => (
              <div key={t.id} className="p-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors">
                <div className="flex items-center gap-3">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                    t.priority === 'CRITICAL' ? 'bg-red-100 text-red-700' : 'bg-orange-100 text-orange-700'
                  }`}>
                    {t.priority}
                  </span>
                  <div>
                    <span className="font-semibold text-slate-900 text-xs">{t.displayId}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="text-slate-700 font-medium text-xs">{t.taskType}</span>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <span className="text-xs text-slate-500 font-medium">{t.dueText}</span>
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                    {t.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Report Details Modal ── */}
      {activeReportModal && (
        <Modal
          isOpen={Boolean(activeReportModal)}
          onClose={() => setActiveReportModal(null)}
          title={`Automated Report — ${reports?.[activeReportModal]?.title || 'Intelligence Report'}`}
          size="lg"
        >
          <ReportDetailView
            activeReportModal={activeReportModal}
            reports={reports}
            datasetName={datasetName}
            onClose={() => setActiveReportModal(null)}
          />
        </Modal>
      )}
    </div>
  );
}
