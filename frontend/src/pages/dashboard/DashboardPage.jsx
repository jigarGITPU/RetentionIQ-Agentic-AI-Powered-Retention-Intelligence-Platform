import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import StatsCard from '../../components/common/StatsCard'
import Card from '../../components/common/Card'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import AreaChartComponent from '../../components/charts/AreaChartComponent'
import BarChartComponent from '../../components/charts/BarChartComponent'
import LineChartComponent from '../../components/charts/LineChartComponent'
import { CHART_COLORS } from '../../utils/constants'
import { dashboardService } from '../../services/dashboardService'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import { formatDate, formatFileSize, getStatusColor, truncateText } from '../../utils/helpers'
import {
  FiDatabase,
  FiCpu,
  FiTrendingDown,
  FiAlertTriangle,
  FiUserCheck,
  FiArrowRight,
  FiUploadCloud,
  FiPieChart,
  FiTarget,
  FiFileText,
  FiCheckSquare,
  FiCopy,
  FiActivity,
  FiUsers,
  FiZap,
  FiLayers,
  FiFilter,
  FiShield,
  FiCheckCircle,
  FiBell,
  FiChevronDown,
  FiChevronUp,
  FiBarChart2,
  FiAlertCircle,
  FiCompass,
  FiKey
} from 'react-icons/fi'

const DOMAIN_OPTIONS = [
  { value: '', label: 'All Domains' },
  { value: 'customer', label: 'Customer Retention' },
  { value: 'employee', label: 'Employee Retention' }
]

// Risk tier colour helpers
const RISK_COLORS = {
  critical: { bg: 'bg-red-100', text: 'text-red-700', dot: 'bg-red-500', bar: 'bg-red-500' },
  high:     { bg: 'bg-orange-100', text: 'text-orange-700', dot: 'bg-orange-400', bar: 'bg-orange-400' },
  medium:   { bg: 'bg-yellow-100', text: 'text-yellow-700', dot: 'bg-yellow-400', bar: 'bg-yellow-400' },
  low:      { bg: 'bg-green-100', text: 'text-green-700', dot: 'bg-green-500', bar: 'bg-green-500' }
}

const AgentStatusBadge = ({ status }) => {
  const map = {
    completed: 'success',
    running: 'info',
    awaitingApproval: 'warning',
    blocked: 'danger',
    failed: 'danger'
  }
  return <Badge variant={map[status] || 'default'} size="sm">{status}</Badge>
}

const DashboardPage = () => {
  const { user } = useAuth()
  const [dashboardData, setDashboardData] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [selectedDomain, setSelectedDomain] = useState('')
  const [techSectionOpen, setTechSectionOpen] = useState(false)

  const fetchDashboard = async (domain) => {
    try {
      setIsLoading(true)
      const response = await dashboardService.getDashboardStats(domain || undefined)
      setDashboardData(response.data)
    } catch (error) {
      console.error('Failed to load dashboard:', error)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchDashboard(selectedDomain)
  }, [selectedDomain])

  // ── Derived values ──────────────────────────────────────────────────────────
  const riskDist     = dashboardData?.riskDistribution || { critical: 0, high: 0, medium: 0, low: 0 }
  const totalHighRisk = dashboardData?.totalHighRisk || 0
  const totalRec     = dashboardData?.totalRecommendations || 0
  const pendingAppr  = dashboardData?.pendingApprovalsCount || 0
  const totalAppr    = dashboardData?.totalApprovalsCount || 0
  const agentRuns    = dashboardData?.agentRunMetrics || { total: 0, completed: 0, running: 0, awaitingApproval: 0, blocked: 0, failed: 0 }
  const totalActions = dashboardData?.totalActionsCount || 0
  const execActions  = dashboardData?.executedActionsCount || 0
  const domainKPIs   = dashboardData?.domainKPIs || {}
  const autoMetrics  = dashboardData?.automationMetrics || { activeRules: 0, triggeredToday: 0, totalExecutions: 0, running: 0, awaitingApproval: 0, executed: 0, drafted: 0, blocked: 0, failed: 0 }
  const outcomeMetrics = dashboardData?.outcomeMetrics || {
    totalInterventions: 0,
    observingCount: 0,
    observedCount: 0,
    retainedCount: 0,
    lostCount: 0,
    retentionRate: null,
    totalCost: 0,
    totalProtectedEstimate: 0,
    totalRealizedValue: 0,
    estimatedRoi: null,
    realizedRoi: null,
    hasCostData: false,
    hasProtectedData: false,
    hasRealizedData: false
  }

  const totalEntitiesScored = riskDist.critical + riskDist.high + riskDist.medium + riskDist.low
  const riskBarPct = (count) => totalEntitiesScored > 0 ? Math.round((count / totalEntitiesScored) * 100) : 0

  const uploadTrendData = dashboardData?.uploadTrend || []
  const readinessTrendData = (dashboardData?.readinessTrend || []).map((item, i) => ({
    label: item.datasetName?.length > 12 ? `${item.datasetName.slice(0, 12)}…` : item.datasetName,
    score: item.score,
    order: i + 1
  }))

  if (isLoading) {
    return <div className="flex justify-center items-center h-64"><LoadingSpinner size="lg" text="Loading dashboard..." /></div>
  }

  return (
    <div className="space-y-6">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl font-bold text-slate-900">
              {user?.role === 'admin' ? 'Admin Intelligence Hub' : 'Retention Intelligence'}
            </h1>
            <span className={`px-2 py-0.5 text-xs font-bold rounded-full ${
              user?.role === 'admin'
                ? 'bg-purple-100 text-purple-700 border border-purple-200'
                : 'bg-blue-100 text-blue-700 border border-blue-200'
            }`}>
              {user?.role === 'admin' ? '👑 SYSTEM ADMINISTRATOR' : '👤 USER WORKSPACE'}
            </span>
          </div>
          <p className="text-slate-500">
            {user?.role === 'admin'
              ? 'Organization-wide risk monitoring, governance approvals, user management, and agent orchestration.'
              : 'Live overview of risk, recommendations, approvals, and agent activity.'}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {user?.role === 'admin' && (
            <Link to="/admin/control-center">
              <Button variant="secondary" icon={FiShield} className="border-purple-200 text-purple-700 hover:bg-purple-50">
                Admin Control Center
              </Button>
            </Link>
          )}
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
            <FiFilter className="h-4 w-4 text-slate-400" />
            <select
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(e.target.value)}
              className="text-sm border-0 bg-transparent focus:ring-0 text-slate-700 font-medium cursor-pointer"
            >
              {DOMAIN_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          <Link to="/analysis/create">
            <Button icon={FiUploadCloud}>New Analysis</Button>
          </Link>
        </div>
      </div>

      {/* ── PRIMARY: Retention Intelligence KPIs ──────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard
          title="High-Risk Entities"
          value={totalHighRisk.toLocaleString()}
          subtitle={`${riskDist.critical} critical · ${riskDist.high} high`}
          icon={FiAlertTriangle}
          accentColor="red"
        />
        <StatsCard
          title="Recommendations"
          value={totalRec.toLocaleString()}
          subtitle="Retention actions generated"
          icon={FiTarget}
          accentColor="blue"
        />
        <StatsCard
          title="Pending Approvals"
          value={pendingAppr.toLocaleString()}
          subtitle={`${totalAppr} total approvals`}
          icon={FiBell}
          accentColor="amber"
        />
        <StatsCard
          title="Agent Runs"
          value={agentRuns.total.toLocaleString()}
          subtitle={`${agentRuns.completed} completed · ${agentRuns.running} running`}
          icon={FiCpu}
          accentColor="purple"
        />
      </div>

      {/* ── Retention Action Summary row ───────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Risk Distribution */}
        <Card title="Risk Distribution" subtitle={totalEntitiesScored > 0 ? `${totalEntitiesScored} entities scored` : 'No data yet'}>
          {totalEntitiesScored === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">Run predictions to see risk scores</p>
          ) : (
            <div className="space-y-3 pt-2">
              {[
                { tier: 'critical', label: 'Critical', count: riskDist.critical },
                { tier: 'high',     label: 'High',     count: riskDist.high },
                { tier: 'medium',   label: 'Medium',   count: riskDist.medium },
                { tier: 'low',      label: 'Low',      count: riskDist.low }
              ].map(({ tier, label, count }) => {
                const c = RISK_COLORS[tier]
                const pct = riskBarPct(count)
                return (
                  <div key={tier}>
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${c.dot}`} />
                        <span className="text-sm font-medium text-slate-700">{label}</span>
                      </div>
                      <span className={`text-sm font-semibold ${c.text}`}>{count.toLocaleString()} <span className="text-slate-400 font-normal">({pct}%)</span></span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-1.5">
                      <div className={`h-1.5 rounded-full ${c.bar}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </Card>

        {/* Approvals Status */}
        <Card title="Approval Governance" subtitle="Policy governance decisions">
          {totalAppr === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">No approval requests yet</p>
          ) : (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between p-3 bg-amber-50 rounded-lg border border-amber-100">
                <div className="flex items-center gap-2">
                  <FiBell className="h-4 w-4 text-amber-500" />
                  <span className="text-sm font-medium text-slate-700">Pending Review</span>
                </div>
                <span className="text-lg font-bold text-amber-600">{pendingAppr}</span>
              </div>
              <div className="flex items-center justify-between p-3 bg-green-50 rounded-lg border border-green-100">
                <div className="flex items-center gap-2">
                  <FiCheckCircle className="h-4 w-4 text-green-500" />
                  <span className="text-sm font-medium text-slate-700">Approved</span>
                </div>
                <span className="text-lg font-bold text-green-600">{dashboardData?.approvedApprovalsCount || 0}</span>
              </div>
              <div className="pt-1">
                <Link
                  to="/retention/approvals"
                  className="flex items-center justify-center gap-2 w-full text-sm font-medium text-primary-600 hover:text-primary-700 py-2 rounded-lg border border-primary-200 hover:bg-primary-50 transition-colors"
                >
                  Open Approval Center <FiArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          )}
        </Card>

        {/* Agent Status */}
        <Card title="Agent Activity" subtitle="Autonomous agentic runs">
          {agentRuns.total === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">No agent runs yet</p>
          ) : (
            <div className="space-y-2 pt-2">
              {[
                { key: 'completed', label: 'Completed', color: 'text-green-600', bg: 'bg-green-50' },
                { key: 'running', label: 'Running', color: 'text-blue-600', bg: 'bg-blue-50' },
                { key: 'awaitingApproval', label: 'Awaiting Approval', color: 'text-amber-600', bg: 'bg-amber-50' },
                { key: 'blocked', label: 'Blocked', color: 'text-red-600', bg: 'bg-red-50' },
                { key: 'failed', label: 'Failed', color: 'text-slate-500', bg: 'bg-slate-50' }
              ].map(({ key, label, color, bg }) => agentRuns[key] > 0 ? (
                <div key={key} className={`flex items-center justify-between px-3 py-2 ${bg} rounded-lg`}>
                  <span className="text-sm text-slate-700">{label}</span>
                  <span className={`text-sm font-bold ${color}`}>{agentRuns[key]}</span>
                </div>
              ) : null)}
              <div className="pt-1">
                <Link
                  to="/retention/agent"
                  className="flex items-center justify-center gap-2 w-full text-sm font-medium text-primary-600 hover:text-primary-700 py-2 rounded-lg border border-primary-200 hover:bg-primary-50 transition-colors"
                >
                  View Agent Runs <FiArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* ── Background Automation ─────────────────────────────── */}
      <div className="bg-gradient-to-r from-violet-50 to-indigo-50 border border-violet-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-violet-100 flex items-center justify-center">
              <FiZap className="h-5 w-5 text-violet-600" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Background Automation Engine</h3>
              <p className="text-xs text-slate-500">Auto-triggered retention workflows</p>
            </div>
          </div>
          <Link
            to="/retention/automation/activity"
            className="flex items-center gap-1.5 text-xs font-medium text-violet-600 hover:text-violet-700 bg-white border border-violet-200 px-3 py-1.5 rounded-lg hover:bg-violet-50 transition-colors"
          >
            Execution Activity <FiArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {[
            { label: 'Active Rules',     value: autoMetrics.activeRules,     color: 'text-violet-700', bg: 'bg-violet-100' },
            { label: 'Triggered Today',  value: autoMetrics.triggeredToday,  color: 'text-indigo-700', bg: 'bg-indigo-100' },
            { label: 'Total Executions', value: autoMetrics.totalExecutions,  color: 'text-slate-700',  bg: 'bg-white'  },
            { label: 'Running',          value: autoMetrics.running,          color: 'text-blue-700',   bg: 'bg-blue-50' },
            { label: 'Awaiting Approval',value: autoMetrics.awaitingApproval, color: 'text-amber-700',  bg: 'bg-amber-50' },
            { label: 'Executed',         value: autoMetrics.executed,         color: 'text-green-700',  bg: 'bg-green-50' },
            { label: 'Blocked',          value: autoMetrics.blocked,          color: 'text-red-700',    bg: 'bg-red-50' },
            { label: 'Failed',           value: autoMetrics.failed,           color: 'text-slate-500',  bg: 'bg-slate-50' },
          ].map(({ label, value, color, bg }) => (
            <div key={label} className={`${bg} border border-white/60 rounded-lg px-3 py-2.5 text-center shadow-sm`}>
              <div className={`text-lg font-bold ${color}`}>{value}</div>
              <div className="text-xs text-slate-500 mt-0.5 leading-tight">{label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Retention Outcomes & Business Impact ───────────────── */}
      <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 border border-emerald-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-emerald-100 flex items-center justify-center">
              <FiShield className="h-5 w-5 text-emerald-600" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Retention Outcomes &amp; Business Impact</h3>
              <p className="text-xs text-slate-500">Observed retention results &amp; verifiable economic ROI</p>
            </div>
          </div>
          <Link
            to="/retention/outcomes"
            className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 bg-white border border-emerald-200 px-3 py-1.5 rounded-lg hover:bg-emerald-50 transition-colors"
          >
            Outcomes &amp; ROI Hub <FiArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white border border-emerald-100 rounded-lg p-3 text-center shadow-sm">
            <div className="text-lg font-bold text-slate-900">{outcomeMetrics.totalInterventions}</div>
            <div className="text-xs text-slate-500 mt-0.5">Total Interventions</div>
          </div>

          <div className="bg-white border border-emerald-100 rounded-lg p-3 text-center shadow-sm">
            <div className="text-lg font-bold text-emerald-600">{outcomeMetrics.retainedCount}</div>
            <div className="text-xs text-slate-500 mt-0.5">Retained / Stayed</div>
          </div>

          <div className="bg-white border border-emerald-100 rounded-lg p-3 text-center shadow-sm">
            <div className="text-lg font-bold text-red-600">{outcomeMetrics.lostCount}</div>
            <div className="text-xs text-slate-500 mt-0.5">Lost / Churned</div>
          </div>

          <div className="bg-white border border-emerald-100 rounded-lg p-3 text-center shadow-sm">
            <div className="text-lg font-bold text-slate-800">
              {outcomeMetrics.retentionRate !== null ? `${outcomeMetrics.retentionRate}%` : 'Unavailable'}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">Retention Rate</div>
          </div>

          <div className="bg-white border border-emerald-100 rounded-lg p-3 text-center shadow-sm">
            <div className="text-lg font-bold text-indigo-700">
              {outcomeMetrics.hasProtectedData ? `$${outcomeMetrics.totalProtectedEstimate.toLocaleString()}` : 'Unavailable'}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">Protected Value (Est.)</div>
          </div>

          <div className="bg-white border border-emerald-100 rounded-lg p-3 text-center shadow-sm">
            <div className={`text-lg font-bold ${outcomeMetrics.realizedRoi !== null ? 'text-emerald-700' : 'text-slate-400'}`}>
              {outcomeMetrics.realizedRoi !== null ? `${outcomeMetrics.realizedRoi}%` : outcomeMetrics.estimatedRoi !== null ? `${outcomeMetrics.estimatedRoi}% (Est.)` : 'Unavailable'}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">Economic Net ROI</div>
          </div>
        </div>
      </div>

      {/* ── Advanced Retention Intelligence & Controlled Optimization ──────────────── */}
      <div className="bg-gradient-to-r from-indigo-50/70 via-purple-50/50 to-slate-50 border border-indigo-200/80 rounded-xl p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <FiCpu className="h-4 w-4" />
            </span>
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-700">Optimization</span>
              <h3 className="text-base font-bold text-slate-900 leading-tight">Advanced Retention Intelligence & Controlled Optimization</h3>
            </div>
          </div>
          <span className="text-xs text-slate-500 bg-white/80 border border-indigo-100 rounded-full px-3 py-1 self-start sm:self-auto font-medium">
            Human-in-the-Loop Governance
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Link
            to="/intelligence/optimization"
            className="group flex flex-col justify-between p-3.5 bg-white rounded-lg border border-slate-200/80 hover:border-indigo-400 hover:shadow-md transition-all"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-indigo-700 uppercase tracking-wide">Review Center</span>
                <FiArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-indigo-600 group-hover:translate-x-0.5 transition-all" />
              </div>
              <p className="text-xs text-slate-600 font-medium">Optimization Suggestions</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Advisory strategy & drift reviews</p>
            </div>
            <span className="mt-3 text-[11px] font-semibold text-indigo-600 group-hover:underline">Open Center →</span>
          </Link>

          <Link
            to="/intelligence/experiments"
            className="group flex flex-col justify-between p-3.5 bg-white rounded-lg border border-slate-200/80 hover:border-indigo-400 hover:shadow-md transition-all"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-purple-700 uppercase tracking-wide">A/B Testing</span>
                <FiCompass className="h-3.5 w-3.5 text-slate-400 group-hover:text-purple-600 group-hover:translate-x-0.5 transition-all" />
              </div>
              <p className="text-xs text-slate-600 font-medium">Retention Experiments</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Deterministic SHA-256 allocations</p>
            </div>
            <span className="mt-3 text-[11px] font-semibold text-purple-600 group-hover:underline">View Experiments →</span>
          </Link>

          <Link
            to="/intelligence/model-review"
            className="group flex flex-col justify-between p-3.5 bg-white rounded-lg border border-slate-200/80 hover:border-indigo-400 hover:shadow-md transition-all"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-blue-700 uppercase tracking-wide">Offline Review</span>
                <FiLayers className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all" />
              </div>
              <p className="text-xs text-slate-600 font-medium">Model Comparison</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Champion vs candidate offline deltas</p>
            </div>
            <span className="mt-3 text-[11px] font-semibold text-blue-600 group-hover:underline">Compare Models →</span>
          </Link>

          <Link
            to="/intelligence/drift-monitoring"
            className="group flex flex-col justify-between p-3.5 bg-white rounded-lg border border-slate-200/80 hover:border-indigo-400 hover:shadow-md transition-all"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-emerald-700 uppercase tracking-wide">Drift Alerts</span>
                <FiActivity className="h-3.5 w-3.5 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 transition-all" />
              </div>
              <p className="text-xs text-slate-600 font-medium">Distribution Drift</p>
              <p className="text-[11px] text-slate-400 mt-0.5">PSI, KS & JS divergence alerts</p>
            </div>
            <span className="mt-3 text-[11px] font-semibold text-emerald-600 group-hover:underline">Monitor Drift →</span>
          </Link>
        </div>
      </div>

      {/* ── Actions + Domain Row ──────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">

        <StatsCard
          title="Total Actions Logged"
          value={totalActions.toLocaleString()}
          subtitle={`${execActions} executed`}
          icon={FiShield}
          accentColor="teal"
        />
        <StatsCard
          title="Total Datasets"
          value={(dashboardData?.totalDatasets || 0).toLocaleString()}
          subtitle={`${dashboardData?.datasetsToday || 0} added today`}
          icon={FiDatabase}
          accentColor="blue"
        />

        {/* Domain-specific KPIs */}
        {selectedDomain === 'customer' && (
          <>
            <StatsCard
              title="Total Customers"
              value={(domainKPIs.totalCustomers || 0).toLocaleString()}
              subtitle={`Churn rate: ${domainKPIs.churnRate || 0}%`}
              icon={FiUsers}
              accentColor="purple"
            />
            <StatsCard
              title="Retention Score"
              value={`${domainKPIs.retentionScore || 0}%`}
              subtitle="Based on risk model"
              icon={FiTarget}
              accentColor="emerald"
            />
          </>
        )}
        {selectedDomain === 'employee' && (
          <>
            <StatsCard
              title="Total Employees"
              value={(domainKPIs.totalEmployees || 0).toLocaleString()}
              subtitle={`Attrition: ${domainKPIs.attritionRate || 0}%`}
              icon={FiUsers}
              accentColor="purple"
            />
            <StatsCard
              title="High Risk Employees"
              value={(domainKPIs.highRiskEmployees || 0).toLocaleString()}
              subtitle="Needs intervention"
              icon={FiAlertTriangle}
              accentColor="red"
            />
          </>
        )}
        {!selectedDomain && (
          <>
            <StatsCard
              title="Total Records"
              value={(dashboardData?.totalRecords || 0).toLocaleString()}
              subtitle="Across all datasets"
              icon={FiActivity}
              accentColor="emerald"
            />
            <StatsCard
              title="Recommendations"
              value={totalRec.toLocaleString()}
              subtitle="Retention strategies"
              icon={FiTarget}
              accentColor="indigo"
            />
          </>
        )}
      </div>

      {/* ── Charts Row ───────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Dataset Upload Trend" subtitle="Weekly dataset uploads">
          <div className="pt-4">
            {uploadTrendData.length > 0 ? (
              <AreaChartComponent
                data={uploadTrendData}
                dataKey="uploads"
                xAxisKey="week"
                color={CHART_COLORS.primary}
              />
            ) : (
              <p className="text-sm text-slate-400 text-center py-8">No upload history yet</p>
            )}
          </div>
        </Card>

        <Card title="Data Readiness Trend" subtitle="Dataset readiness scores over time">
          <div className="pt-4">
            {readinessTrendData.length > 0 ? (
              <LineChartComponent
                data={readinessTrendData}
                xAxisKey="label"
                lines={[{ key: 'score', name: 'Readiness Score', color: CHART_COLORS.success }]}
              />
            ) : (
              <p className="text-sm text-slate-400 text-center py-8">No readiness data yet</p>
            )}
          </div>
        </Card>
      </div>

      {/* ── Recent Uploads + Quick Actions ───────────────────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2">
          <Card
            title="Recent Datasets"
            actions={<Link to="/datasets" className="text-sm font-medium text-primary-600 hover:text-primary-500">View all</Link>}
            padding="p-0"
          >
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Dataset</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Domain</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Date</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Records</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Pipeline</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-slate-200">
                  {(dashboardData?.recentUploads || []).length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-6 py-8 text-sm text-slate-400 text-center">No datasets yet — <Link to="/analysis/create" className="text-primary-600 hover:underline">create your first analysis</Link></td>
                    </tr>
                  )}
                  {(dashboardData?.recentUploads || []).map((upload) => (
                    <tr key={upload.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <Link to={`/datasets/${upload.id}`} className="flex items-center group">
                          <FiDatabase className="h-4 w-4 text-slate-400 mr-3 group-hover:text-primary-500" />
                          <span className="text-sm font-medium text-slate-900 group-hover:text-primary-600">{truncateText(upload.name, 30)}</span>
                        </Link>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <Badge variant={upload.retentionType === 'employee' ? 'purple' : 'info'} size="sm">
                          {upload.retentionType === 'employee' ? 'Employee' : 'Customer'}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">{formatDate(upload.date)}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">{(upload.rows || 0).toLocaleString()}</td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <Badge variant={getStatusColor(upload.analysisStatus || upload.status)}>{upload.analysisStatus || upload.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        {/* Quick Actions */}
        <div className="xl:col-span-1">
          <Card title="Quick Actions">
            <div className="space-y-3">
              {[
                { to: '/analysis/create',     icon: FiUploadCloud,  bg: 'bg-primary-100',   text: 'text-primary-600',  title: 'New Analysis',      sub: 'Upload & start retention analysis' },
                { to: '/retention/approvals', icon: FiBell,         bg: 'bg-amber-100',     text: 'text-amber-600',    title: 'Review Approvals',  sub: `${pendingAppr} pending decisions` },
                { to: '/retention/agent',     icon: FiCpu,          bg: 'bg-purple-100',    text: 'text-purple-600',   title: 'Agent Activity',    sub: `${agentRuns.total} total runs` },
                { to: '/retention/dashboard', icon: FiShield,       bg: 'bg-teal-100',      text: 'text-teal-600',     title: 'Retention Overview',sub: 'Full retention intelligence' },
                { to: '/retention/actions',   icon: FiTarget,       bg: 'bg-emerald-100',   text: 'text-emerald-600',  title: 'Action Center',     sub: `${execActions} actions executed` },
              ].map(({ to, icon: Icon, bg, text, title, sub }) => (
                <Link key={to} to={to} className="block group">
                  <div className="flex items-center p-3 rounded-lg border border-slate-200 hover:border-primary-300 hover:bg-primary-50 transition-colors">
                    <div className={`h-9 w-9 rounded-full ${bg} flex items-center justify-center ${text} mr-3 flex-shrink-0`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-medium text-slate-900 group-hover:text-primary-700">{title}</h4>
                      <p className="text-xs text-slate-500 truncate">{sub}</p>
                    </div>
                    <FiArrowRight className="h-4 w-4 text-slate-400 group-hover:text-primary-500 flex-shrink-0" />
                  </div>
                </Link>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* ── SECONDARY: Data Engineering / Technical Details (collapsible) ─── */}
      <div className="border border-slate-200 rounded-xl overflow-hidden">
        <button
          onClick={() => setTechSectionOpen(o => !o)}
          className="w-full flex items-center justify-between px-6 py-4 bg-slate-50 hover:bg-slate-100 transition-colors"
        >
          <div className="flex items-center gap-3">
            <FiActivity className="h-5 w-5 text-slate-500" />
            <div className="text-left">
              <p className="text-sm font-semibold text-slate-700">Data Quality &amp; Processing Details</p>
              <p className="text-xs text-slate-400">Validation · Cleaning · Missing values · Readiness scores</p>
            </div>
          </div>
          {techSectionOpen ? <FiChevronUp className="h-5 w-5 text-slate-400" /> : <FiChevronDown className="h-5 w-5 text-slate-400" />}
        </button>

        {techSectionOpen && (
          <div className="p-6 space-y-6 bg-white">
            {/* Tech KPI Row */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              <StatsCard title="Avg Readiness" value={`${Math.round(dashboardData?.avgReadinessScore || 0)}%`} icon={FiCpu} accentColor="emerald" />
              <StatsCard title="Validation Reports" value={dashboardData?.totalValidationReports || 0} icon={FiCheckSquare} accentColor="blue" />
              <StatsCard title="Cleaning Jobs" value={dashboardData?.cleaningJobsCompleted || 0} icon={FiUserCheck} accentColor="teal" />
              <StatsCard title="Missing Values" value={(dashboardData?.totalMissingValues || 0).toLocaleString()} icon={FiAlertCircle} accentColor="amber" />
              <StatsCard title="Duplicate Records" value={(dashboardData?.totalDuplicateRecords || 0).toLocaleString()} icon={FiCopy} accentColor="red" />
              <StatsCard title="Total Records" value={(dashboardData?.totalRecords || 0).toLocaleString()} icon={FiDatabase} accentColor="purple" />
            </div>

            {/* Activity Log */}
            {(dashboardData?.recentActivities || []).length > 0 && (
              <Card title="Recent Processing Activity" padding="p-0">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Action</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Dataset</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Status</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Time</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-200">
                      {dashboardData.recentActivities.map((activity) => (
                        <tr key={activity.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-6 py-4 text-sm text-slate-900">{activity.action}</td>
                          <td className="px-6 py-4 text-sm text-slate-500">{activity.datasetName}</td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <Badge variant={getStatusColor(activity.status)}>{activity.status}</Badge>
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-500">{activity.executionTimeMs ? `${activity.executionTimeMs} ms` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        )}
      </div>

    </div>
  )
}

export default DashboardPage
