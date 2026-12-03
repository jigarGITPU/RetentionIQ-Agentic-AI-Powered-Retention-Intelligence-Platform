import { useState } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { classNames } from '../utils/helpers';
import {
  FiHome,
  FiDatabase,
  FiUploadCloud,
  FiList,
  FiClock,
  FiPieChart,
  FiTarget,
  FiFileText,
  FiUser,
  FiSettings,
  FiLogOut,
  FiChevronLeft,
  FiChevronRight,
  FiChevronDown,
  FiSearch,
  FiBell,
  FiLock,
  FiCheckCircle,
  FiFilter,
  FiAlertCircle,
  FiCopy,
  FiActivity,
  FiBarChart2,
  FiZap,
  FiTool,
  FiCpu,
  FiRefreshCw,
  FiSliders,
  FiLayers,
  FiAward,
  FiAlertTriangle,
  FiShield,
  FiCompass,
  FiSend
} from 'react-icons/fi';
import Dropdown from '../components/common/Dropdown';

const MainLayout = () => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const adminNavigation = [
    // ── ADMIN SUITE ───────────────────────────────────────────────────────
    { name: 'ADMINISTRATION' },
    { name: 'Control Center',      href: '/admin/control-center',         icon: FiShield },
    { name: 'Approval Center',     href: '/retention/approvals',         icon: FiCheckCircle },
    { name: 'Customer Outreach',   href: '/retention/outreach',          icon: FiSend },

    // ── OVERSIGHT & METRICS ──────────────────────────────────────────────
    { name: 'SYSTEM OVERSIGHT' },
    { name: 'Outcomes & ROI',      href: '/retention/outcomes',          icon: FiAward },

    // ── AI & AUTOMATION GOVERNANCE ───────────────────────────────────────
    { name: 'AGENT & AUTOMATION' },
    { name: 'Agent Activity',      href: '/retention/agent',             icon: FiCpu },
    { name: 'Automation Rules',    href: '/retention/automation',        icon: FiZap },

    // ── ADVANCED INTELLIGENCE ────────────────────────────────────────────
    { name: 'INTELLIGENCE' },
    { name: 'Review Center',       href: '/intelligence/optimization',   icon: FiCpu },
    { name: 'Model Review',        href: '/intelligence/model-review',   icon: FiLayers },

    // ── DATA MANAGEMENT ──────────────────────────────────────────────────
    { name: 'DATA REPOSITORY' },
    { name: 'Datasets',            href: '/datasets',                    icon: FiList },
    { name: 'New Analysis',        href: '/analysis/create',             icon: FiUploadCloud },
    { name: 'History',             href: '/datasets/history',            icon: FiClock },

    // ── ACCOUNT ──────────────────────────────────────────────────────────
    { name: 'ACCOUNT' },
    { name: 'Profile',             href: '/profile',                      icon: FiUser },
    { name: 'Settings',            href: '/settings',                     icon: FiSettings },
  ];

  const userNavigation = [
    // ── WORKSPACE ────────────────────────────────────────────────────────
    { name: 'WORKSPACE' },
    { name: 'Dashboard',           href: '/dashboard',                   icon: FiHome },

    // ── DATA & ANALYSIS ──────────────────────────────────────────────────
    { name: 'MY DATA' },
    { name: 'New Analysis',        href: '/analysis/create',             icon: FiUploadCloud },
    { name: 'My Datasets',         href: '/datasets',                    icon: FiList },
    { name: 'History',             href: '/datasets/history',            icon: FiClock },

    // ── RETENTION WORKFLOW ───────────────────────────────────────────────
    { name: 'RETENTION' },
    { name: 'Recommendations',     href: '/retention/actions',           icon: FiTarget },
    { name: 'Customer Outreach',   href: '/retention/outreach',          icon: FiSend },
    { name: 'Approval Center',     href: '/retention/approvals',         icon: FiCheckCircle },
    { name: 'What-If Analysis',    href: '/retention/what-if',           icon: FiSliders },
    { name: 'Campaigns',           href: '/retention/campaigns',         icon: FiLayers },

    // ── INTELLIGENCE ─────────────────────────────────────────────────────
    { name: 'INTELLIGENCE' },
    { name: 'Segmentation',        href: '/ml/segmentation',             icon: FiLayers },
    { name: 'Experiments',         href: '/intelligence/experiments',    icon: FiCompass },
    { name: 'Retention Overview',  href: '/retention/dashboard',         icon: FiShield },

    // ── ACCOUNT ──────────────────────────────────────────────────────────
    { name: 'ACCOUNT' },
    { name: 'Profile',             href: '/profile',                      icon: FiUser },
    { name: 'Settings',            href: '/settings',                     icon: FiSettings },
  ];

  const navigation = user?.role === 'admin' ? adminNavigation : userNavigation;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const isActive = (href) => {
    if (href === '#') return false;
    return location.pathname.startsWith(href) && (href !== '/datasets' || location.pathname === '/datasets') && (href.length > 1);
  };

  return (
    <div className="flex h-screen bg-slate-50 font-sans">
      <div
        className={classNames(
          'flex flex-col bg-slate-900 text-slate-300 transition-all duration-300 ease-in-out z-20',
          isCollapsed ? 'w-20' : 'w-64'
        )}
      >
        <div className="h-16 flex items-center justify-between px-4 bg-slate-950 border-b border-slate-800">
          {!isCollapsed && (
            <div className="flex items-center space-x-2 overflow-hidden">
              <div className={`w-8 h-8 rounded-md flex items-center justify-center ${
                user?.role === 'admin' ? 'bg-purple-600' : 'bg-primary-600'
              }`}>
                {user?.role === 'admin' ? <FiShield className="h-5 w-5 text-white" /> : <FiDatabase className="h-5 w-5 text-white" />}
              </div>
              <div className="flex flex-col">
                <span className="text-white font-bold text-base leading-none tracking-tight">RetentionIQ</span>
                <span className={`text-[10px] font-extrabold uppercase tracking-wider mt-0.5 ${
                  user?.role === 'admin' ? 'text-purple-400' : 'text-slate-400'
                }`}>
                  {user?.role === 'admin' ? 'Admin Portal' : 'User Workspace'}
                </span>
              </div>
            </div>
          )}
          {isCollapsed && (
            <div className="w-full flex justify-center">
              <div className={`w-8 h-8 rounded-md flex items-center justify-center ${
                user?.role === 'admin' ? 'bg-purple-600' : 'bg-primary-600'
              }`}>
                {user?.role === 'admin' ? <FiShield className="h-5 w-5 text-white" /> : <FiDatabase className="h-5 w-5 text-white" />}
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto py-4 scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent">
          <nav className="px-3 space-y-1">
            {navigation.map((item, index) => {
              // Hide admin-only items from non-admins
              if (item.adminOnly && user?.role !== 'admin') return null;

              if (!item.icon) {
                if (isCollapsed) return <div key={index} className="h-8" />;
                return (
                  <div key={index} className="pt-4 pb-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    {item.name}
                  </div>
                );
              }

              const active = isActive(item.href);

              if (item.locked) {
                return (
                  <div
                    key={item.name}
                    className={classNames(
                      'group flex items-center px-3 py-2.5 text-sm font-medium rounded-md opacity-50 cursor-not-allowed',
                      isCollapsed ? 'justify-center' : ''
                    )}
                    title={isCollapsed ? `${item.name} (Coming Soon)` : ''}
                  >
                    <item.icon className={classNames('flex-shrink-0 h-5 w-5', !isCollapsed && 'mr-3')} />
                    {!isCollapsed && <span className="flex-1 truncate">{item.name}</span>}
                    {!isCollapsed && <FiLock className="h-4 w-4 text-slate-600" />}
                  </div>
                );
              }

              return (
                <Link
                  key={item.name}
                  to={item.href}
                  className={classNames(
                    'group flex items-center px-3 py-2.5 text-sm font-medium rounded-md transition-colors',
                    active ? 'bg-primary-600/10 text-primary-400' : 'hover:bg-slate-800 hover:text-white',
                    isCollapsed ? 'justify-center' : ''
                  )}
                  title={isCollapsed ? item.name : ''}
                >
                  <div className="relative flex items-center justify-center">
                    {active && !isCollapsed && (
                      <div className="absolute -left-3 top-0 bottom-0 w-1 bg-primary-500 rounded-r-md" />
                    )}
                    <item.icon
                      className={classNames(
                        'flex-shrink-0 h-5 w-5 transition-colors',
                        active ? 'text-primary-400' : 'text-slate-400 group-hover:text-slate-300',
                        !isCollapsed && 'mr-3'
                      )}
                    />
                  </div>
                  {!isCollapsed && <span className="truncate">{item.name}</span>}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="p-4 bg-slate-950 border-t border-slate-800 flex flex-col space-y-2">
          <button
            onClick={handleLogout}
            className={classNames(
              'group flex items-center px-3 py-2 text-sm font-medium rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors',
              isCollapsed ? 'justify-center' : ''
            )}
            title={isCollapsed ? 'Logout' : ''}
          >
            <FiLogOut className={classNames('flex-shrink-0 h-5 w-5', !isCollapsed && 'mr-3')} />
            {!isCollapsed && <span>Logout</span>}
          </button>

          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="flex items-center justify-center p-2 rounded-md text-slate-500 hover:text-slate-300 hover:bg-slate-800 transition-colors"
          >
            {isCollapsed ? <FiChevronRight className="h-5 w-5" /> : <FiChevronLeft className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-6 z-10 shadow-sm">
          <div className="flex-1 flex max-w-md">
            <div className="relative w-full text-slate-400 focus-within:text-slate-600">
              <div className="absolute inset-y-0 left-0 flex items-center pointer-events-none">
                <FiSearch className="h-5 w-5" />
              </div>
              <input
                type="text"
                className="block w-full h-full pl-8 pr-3 py-2 border-transparent text-slate-900 placeholder-slate-400 focus:outline-none focus:placeholder-slate-300 focus:ring-0 focus:border-transparent sm:text-sm bg-transparent"
                placeholder="Search datasets, reports..."
              />
            </div>
          </div>

          <div className="ml-4 flex items-center space-x-4">
            <button className="relative p-2 text-slate-400 hover:text-slate-500 rounded-full hover:bg-slate-100 transition-colors">
              <span className="sr-only">View notifications</span>
              <FiBell className="h-5 w-5" />
              <span className="absolute top-1.5 right-1.5 block h-2 w-2 rounded-full bg-danger-500 ring-2 ring-white" />
            </button>

            <Dropdown
              trigger={
                <div className="flex items-center space-x-3 cursor-pointer p-1 pr-2 rounded-full hover:bg-slate-50 transition-colors border border-transparent hover:border-slate-200">
                  <div className={`h-8 w-8 rounded-full flex items-center justify-center font-bold text-sm ${
                    user?.role === 'admin'
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'bg-primary-100 text-primary-700'
                  }`}>
                    {user?.role === 'admin' ? '👑' : (user?.fullName?.charAt(0) || 'U')}
                  </div>
                  <div className="hidden md:block text-left">
                    <p className="text-sm font-semibold text-slate-800 leading-tight flex items-center gap-1.5">
                      {user?.fullName}
                      {user?.role === 'admin' && (
                        <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.2 bg-purple-100 text-purple-700 rounded-sm">
                          Admin
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500 leading-tight capitalize">{user?.role || 'user'}</p>
                  </div>
                  <FiChevronDown className="hidden md:block h-4 w-4 text-slate-400" />
                </div>
              }
              items={[
                ...(user?.role === 'admin' ? [
                  { label: 'Admin Control Center', icon: <FiShield className="text-purple-600" />, onClick: () => navigate('/admin/control-center') },
                  { divider: true }
                ] : []),
                { label: 'Your Profile', icon: <FiUser />, onClick: () => navigate('/profile') },
                { label: 'Settings', icon: <FiSettings />, onClick: () => navigate('/settings') },
                { divider: true },
                { label: 'Sign out', icon: <FiLogOut />, onClick: handleLogout, danger: true },
              ]}
            />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto bg-slate-50 p-6 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default MainLayout;
