import React, { useState, useRef, useEffect } from 'react';
import {
  Menu,
  Bell,
  Power,
  ChevronRight,
  ChevronDown,
  UserCheck,
  RefreshCw,
  BarChart3,
  Database,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import { AdminSubTab } from './AdminSidebar';
import { StatusBadge } from './StatusBadge';
import { AuditLog, Election } from '../../types';

interface AdminHeaderProps {
  activeSubTab: AdminSubTab;
  election: Election;
  isWorkClosed: boolean;
  onToggleWorkClosed: () => void;
  onOpenMobileSidebar: () => void;
  adminName: string;
  adminRoleLabel: string;
  adminEmail?: string;
  auditLogs: AuditLog[];
  onNavigateTab: (tab: AdminSubTab) => void;
  onRefreshData: () => Promise<void> | void;
  onViewLiveResults?: () => void;
  onOpenBackup: () => void;
}

const TAB_META: Record<
  AdminSubTab,
  { title: string; description: string; breadcrumb: string }
> = {
  overview: {
    title: 'System Analytics & Command Overview',
    description:
      'Real-time election turnout, voter accreditation metrics, position tallies, and operational readiness.',
    breadcrumb: 'System Analytics',
  },
  results: {
    title: 'Certified Election Results Table',
    description:
      'Inspect position-by-position vote counts, unopposed returns, official result sheets, and winner certificates.',
    breadcrumb: 'Results Table',
  },
  positions: {
    title: 'Elective Positions & Contest Offices',
    description:
      'Create, reorder, and monitor contested, unopposed, and vacant offices across the ballot.',
    breadcrumb: 'Positions',
  },
  candidates: {
    title: 'Candidate Aspirants Registry',
    description:
      'Manage aspirant profiles, clearance status, party slates, and official candidate registers.',
    breadcrumb: 'Candidate Aspirants',
  },
  banners: {
    title: 'Hero Banner Management',
    description:
      'Upload, edit, reorder, schedule (WAT · UTC+1), and preview shared full-width animated hero banners for both Homepage and Live Results.',
    breadcrumb: 'Hero Banners',
  },
  election: {
    title: 'Election Schedule & Global Configuration',
    description:
      'Configure voting windows, registration process rules, hero visuals, PIN security, and results visibility.',
    breadcrumb: 'Schedule & Config',
  },
  voters: {
    title: 'Voter Master Directory',
    description:
      'Search, verify, edit, and manage registered voter credentials, PIN slips, and voting statuses.',
    breadcrumb: 'Voter Directory',
  },
  staff: {
    title: 'Authorized Electoral Staff Accounts',
    description:
      'Provision, enable, disable, and audit registration desk officers synchronized with the database.',
    breadcrumb: 'Staff Accounts',
  },
  admin: {
    title: 'System Administrator Governance',
    description:
      'Create and manage administrator credentials, role authorizations, and account status controls.',
    breadcrumb: 'Admin Users',
  },
  audit: {
    title: 'Security Audit Trail & Auth Reports',
    description:
      'Inspect immutable security activity logs, 3-factor verification attempts, and account lockout controls.',
    breadcrumb: 'Audit Logs',
  },
  checkouts: {
    title: 'Ballot Checkouts & Receipt Records',
    description:
      'Review immutable ballot submission receipts, timestamps, and verification status records.',
    breadcrumb: 'Checkouts & Receipts',
  },
};

export const AdminHeader: React.FC<AdminHeaderProps> = ({
  activeSubTab,
  election,
  isWorkClosed,
  onToggleWorkClosed,
  onOpenMobileSidebar,
  adminName,
  adminRoleLabel,
  adminEmail,
  auditLogs,
  onNavigateTab,
  onRefreshData,
  onViewLiveResults,
  onOpenBackup,
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setShowProfileMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const meta = TAB_META[activeSubTab];

  const handleManualSync = async () => {
    setIsRefreshing(true);
    try {
      await onRefreshData();
    } finally {
      setTimeout(() => setIsRefreshing(false), 450);
    }
  };

  return (
    <header className="bg-white border border-[#F36B14]/20 border-t-2 border-t-[#F36B14] rounded-2xl px-4 py-4 sm:px-6 sm:py-5 shadow-[0_10px_30px_-12px_rgba(17,17,17,0.09)]">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        {/* Left: Mobile Trigger + Breadcrumbs + Title & Description */}
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="admin-cmd-btn admin-cmd-btn-surface lg:hidden w-10 h-10 p-0 text-[#111111] shrink-0 mt-0.5"
            aria-label="Open admin navigation menu"
          >
            <Menu className="w-5 h-5 text-[#F36B14]" />
          </button>

          <div className="min-w-0 space-y-1.5">
            {/* Breadcrumb Trail + Election Status Indicator */}
            <div className="flex items-center flex-wrap gap-2 text-xs">
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[#111111]/70 font-medium">
                <button
                  type="button"
                  onClick={() => onNavigateTab('overview')}
                  className="admin-cmd-btn admin-cmd-btn-ghost !rounded-lg px-2 py-0.5 text-xs font-bold text-[#C2510A] hover:text-[#F36B14]"
                >
                  G-VOX Admin Control
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-[#F36B14]/60 shrink-0" />
                <span className="font-bold text-[#111111]">{meta.breadcrumb}</span>
              </nav>

              <span className="text-[#F36B14]/30 hidden sm:inline">|</span>

              <div className="flex items-center gap-2">
                <StatusBadge status={election?.status || 'active'} size="xs" />
                <span className="text-[11px] font-semibold text-[#111111]/75 truncate max-w-[220px] hidden sm:inline">
                  {election?.title}
                </span>
              </div>
            </div>

            {/* Page Title */}
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#111111] tracking-tight leading-snug">
              {meta.title}
            </h1>

            {/* Page Description */}
            <p className="text-xs sm:text-[13px] text-[#111111]/75 max-w-2xl leading-relaxed">
              {meta.description}
            </p>
          </div>
        </div>

        {/* Right: Controls Cluster (Work Close, Notifications, Profile) */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0 xl:self-center">
          {/* Work Close Power Button */}
          <button
            type="button"
            onClick={onToggleWorkClosed}
            className={`admin-cmd-btn px-3.5 py-2 text-xs font-bold gap-2 shrink-0 ${
              isWorkClosed
                ? 'admin-cmd-btn-orange text-white'
                : 'admin-cmd-btn-surface text-[#111111]'
            }`}
            title={
              isWorkClosed
                ? 'Work Close power lock is ACTIVE (Staff page locked). Click to resume staff work.'
                : 'Click to activate Work Close power lock (locks staff page).'
            }
          >
            <Power className={`w-4 h-4 shrink-0 ${isWorkClosed ? 'text-white' : 'text-[#F36B14]'}`} />
            <span>{isWorkClosed ? 'Work Close: ON' : 'Work Close: OFF'}</span>
          </button>

          {/* Notification / Activity Popover */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => {
                setShowNotifications((prev) => !prev);
                setShowProfileMenu(false);
              }}
              className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 gap-2 text-xs font-bold text-[#111111] shrink-0"
              aria-label="Recent security notifications"
              aria-expanded={showNotifications}
            >
              <Bell className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span className="hidden sm:inline">Activity</span>
              <span className="px-1.5 py-0.5 rounded-md bg-[#FFF1E6] border border-[#F36B14]/25 text-[#C2510A] font-mono text-[10px] font-bold tabular-nums">
                {auditLogs.length}
              </span>
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#F36B14]/25 rounded-2xl shadow-xl z-40 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="px-4 py-3 border-b border-[#F36B14]/15 flex items-center justify-between bg-[#FFF1E6]">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
                    <span className="text-xs font-extrabold text-[#111111]">
                      Recent Electoral Activity
                    </span>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-[#C2510A] tabular-nums">
                    {auditLogs.length} total
                  </span>
                </div>

                <div className="divide-y divide-[#F36B14]/10 max-h-72 overflow-y-auto">
                  {auditLogs.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#111111]/70">
                      No recent system events recorded.
                    </div>
                  ) : (
                    auditLogs.slice(0, 6).map((log) => (
                      <div key={log.id} className="px-4 py-3 hover:bg-[#FFF1E6]/50 transition-colors">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#111111] truncate">
                            {log.action}
                          </span>
                          <span className="text-[10px] font-mono text-[#C2510A] font-semibold tabular-nums shrink-0 flex items-center gap-1">
                            <Clock className="w-3 h-3 text-[#F36B14]" />
                            {new Date(log.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#111111]/80 mt-0.5 line-clamp-2">
                          {log.actorName} ({log.actorRole}) — {log.details}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                <div className="px-4 py-2.5 border-t border-[#F36B14]/15 bg-[#FFF1E6]/60 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNotifications(false);
                      onNavigateTab('audit');
                    }}
                    className="admin-cmd-btn admin-cmd-btn-soft px-3 py-1.5 text-xs font-bold"
                  >
                    Open Full Audit Logs
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNotifications(false)}
                    className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-xs font-bold"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Admin Profile Dropdown */}
          <div className="relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => {
                setShowProfileMenu((prev) => !prev);
                setShowNotifications(false);
              }}
              className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 gap-2.5 shrink-0"
              aria-expanded={showProfileMenu}
            >
              <div className="w-7 h-7 rounded-lg bg-gradient-to-b from-[#F87A26] to-[#D95A0B] border border-[#C85007] text-white flex items-center justify-center text-xs font-extrabold shrink-0 shadow-xs">
                {(adminName || 'A').charAt(0).toUpperCase()}
              </div>
              <div className="text-left hidden sm:block max-w-[140px]">
                <p className="text-xs font-bold text-[#111111] truncate leading-tight">
                  {adminName || 'Administrator'}
                </p>
                <p className="text-[10px] font-semibold text-[#C2510A] truncate leading-tight">
                  {adminRoleLabel}
                </p>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-[#111111]/70 shrink-0" />
            </button>

            {showProfileMenu && (
              <div className="absolute right-0 mt-2 w-64 bg-white border border-[#F36B14]/25 rounded-2xl shadow-xl z-40 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="px-4 py-3 border-b border-[#F36B14]/15 bg-[#FFF1E6] space-y-0.5">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-[#F36B14] shrink-0" />
                    <span className="text-xs font-extrabold text-[#111111] truncate">
                      {adminName}
                    </span>
                  </div>
                  <p className="text-[11px] font-semibold text-[#C2510A]">{adminRoleLabel}</p>
                  {adminEmail && (
                    <p className="text-[11px] font-mono text-[#111111]/70 truncate">
                      {adminEmail}
                    </p>
                  )}
                </div>

                <div className="p-2 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      handleManualSync();
                      setShowProfileMenu(false);
                    }}
                    className="admin-cmd-btn admin-cmd-btn-ghost w-full !justify-start px-3 py-2 text-left text-xs font-semibold text-[#111111] gap-2.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-[#F36B14] shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} />
                    <span>Synchronize Database</span>
                  </button>

                  {onViewLiveResults && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onViewLiveResults();
                      }}
                      className="admin-cmd-btn admin-cmd-btn-ghost w-full !justify-start px-3 py-2 text-left text-xs font-semibold text-[#111111] gap-2.5"
                    >
                      <BarChart3 className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                      <span>Open Public Live Results</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      onOpenBackup();
                    }}
                    className="admin-cmd-btn admin-cmd-btn-ghost w-full !justify-start px-3 py-2 text-left text-xs font-semibold text-[#111111] gap-2.5"
                  >
                    <Database className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                    <span>Back Up Election Archive</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
