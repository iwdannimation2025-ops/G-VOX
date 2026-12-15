import React, { useState, useRef, useEffect } from 'react';
import {
  Menu,
  Bell,
  ChevronDown,
  UserCheck,
  RefreshCw,
  BarChart3,
  Database,
  ShieldCheck,
  Clock,
  Radio,
  LogOut,
  Settings,
  User,
  AlertTriangle,
  ArrowRight,
  Power,
} from 'lucide-react';
import { AdminSubTab } from './AdminSidebar';
import { AuditLog, Election } from '../../types';
import { formatWat12hTime } from '../../utils/watTime';
import { AdminCommandTask } from './commandTypes';

interface AdminHeaderProps {
  activeSubTab: AdminSubTab;
  election: Election;
  isWorkClosed: boolean;
  onToggleWorkClosed: () => void;
  onToggleSidebar: () => void;
  onOpenMobileSidebar: () => void;
  adminName: string;
  adminRoleLabel: string;
  adminEmail?: string;
  isSuperAdmin?: boolean;
  auditLogs: AuditLog[];
  pendingTasks?: AdminCommandTask[];
  onNavigateTab: (tab: AdminSubTab) => void;
  onRefreshData: () => Promise<void> | void;
  onViewLiveResults?: () => void;
  onOpenBackup: () => void;
  onOpenProfileModal: () => void;
  onLogout: () => void;
  canOpenSituationRoom?: boolean;
  onOpenSituationRoom?: () => void;
}

export const AdminHeader: React.FC<AdminHeaderProps> = ({
  election,
  isWorkClosed,
  onToggleWorkClosed,
  onToggleSidebar,
  onOpenMobileSidebar,
  adminName,
  adminRoleLabel,
  adminEmail,
  isSuperAdmin = false,
  auditLogs,
  pendingTasks = [],
  onNavigateTab,
  onRefreshData,
  onViewLiveResults,
  onOpenBackup,
  onOpenProfileModal,
  onLogout,
  canOpenSituationRoom = false,
  onOpenSituationRoom,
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

  const handleManualSync = async () => {
    setIsRefreshing(true);
    try {
      await onRefreshData();
    } finally {
      setTimeout(() => setIsRefreshing(false), 450);
    }
  };

  const initials = (() => {
    const clean = String(adminName || adminRoleLabel || 'SA').trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return isSuperAdmin ? 'SA' : clean.slice(0, 2).toUpperCase() || 'AD';
  })();

  const pendingActionCount = pendingTasks.length;

  return (
    <header className="sticky top-0 z-40 w-full bg-gradient-to-r from-[#FF6900] via-[#FA5D00] to-[#F45100] text-white shadow-[0_4px_18px_rgba(244,81,0,0.24)] border-b border-white/15 select-none">
      {/* Subtle decorative radial burst on right side matching reference visual */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-24 top-0 h-full w-48 opacity-20 overflow-hidden hidden lg:block"
      >
        <svg viewBox="0 0 180 72" fill="none" className="w-full h-full">
          <path d="M90 70 L70 28 M102 68 L96 18 M114 70 L124 22 M126 72 L152 38" stroke="#FFD600" strokeWidth="4" strokeLinecap="round" />
        </svg>
      </div>

      <div className="relative h-[68px] sm:h-[72px] px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-3">
        {/* LEFT ZONE: Brand Logo + Name + Subtitle + Sidebar Collapse Toggle */}
        <div className="flex items-center gap-3 sm:gap-5 shrink-0 min-w-0">
          <button
            type="button"
            onClick={() => onNavigateTab('overview')}
            className="flex items-center gap-2.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-white rounded-lg py-1"
            aria-label="G-VOX Admin Dashboard Home"
          >
            {/* White Ballot Box + Checkmark Emblem matching reference */}
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 shadow-xs">
              <svg
                viewBox="0 0 36 36"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="w-7 h-7 text-white"
                aria-hidden="true"
              >
                <path
                  d="M7 15.5L18 9L29 15.5V27.5C29 28.6 28.1 29.5 27 29.5H9C7.9 29.5 7 28.6 7 27.5V15.5Z"
                  fill="white"
                  fillOpacity="0.96"
                />
                <path
                  d="M12.5 19.5L16.5 23.2L24 15.5"
                  stroke="#F45100"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect x="13" y="6" width="10" height="4" rx="1.5" fill="white" />
              </svg>
            </div>

            <div className="flex flex-col leading-none">
              <span className="text-xl sm:text-[22px] font-black tracking-tight text-white whitespace-nowrap">
                G-VOX
              </span>
              <span className="text-[11px] font-semibold text-white/90 tracking-wide whitespace-nowrap mt-0.5">
                Voting System
              </span>
            </div>
          </button>

          {/* Desktop Sidebar Collapse Button */}
          <button
            type="button"
            onClick={onToggleSidebar}
            className="hidden lg:inline-flex w-10 h-10 rounded-xl items-center justify-center text-white hover:bg-white/15 active:scale-95 transition-all cursor-pointer shrink-0"
            title="Collapse or expand navigation sidebar"
            aria-label="Toggle navigation sidebar"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="lg:hidden inline-flex w-10 h-10 rounded-xl items-center justify-center text-white bg-white/15 hover:bg-white/25 active:scale-95 transition-all cursor-pointer shrink-0"
            title="Open navigation menu"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>

        {/* CENTRE ZONE: Shield Icon + Welcome Greeting + Subtitle */}
        <div className="hidden md:flex items-center gap-3 min-w-0 max-w-md lg:max-w-xl">
          <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0 leading-tight">
            <p className="text-sm lg:text-[15px] font-extrabold text-white truncate">
              Welcome, {isSuperAdmin ? 'Super Admin' : adminName || 'Administrator'}
            </p>
            <p className="text-[11px] font-medium text-white/85 truncate">
              Election Administration Console
            </p>
          </div>
        </div>

        {/* RIGHT ZONE: Live Situation Room (if permitted), Bell with Red Badge, Circular Avatar + Role Dropdown */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {canOpenSituationRoom && onOpenSituationRoom && (
            <button
              type="button"
              onClick={onOpenSituationRoom}
              className="hidden xl:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/16 hover:bg-white/26 border border-white/30 text-white text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-all"
              title="Open Live Election Situation Room (password verification required)"
            >
              <Radio className="w-3.5 h-3.5 text-white shrink-0" />
              <span>Situation Room</span>
            </button>
          )}

          {/* Notification Bell with Red Counter */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => {
                setShowNotifications((prev) => !prev);
                setShowProfileMenu(false);
              }}
              className="relative w-10 h-10 rounded-xl bg-white/12 hover:bg-white/22 border border-white/20 flex items-center justify-center text-white transition-all cursor-pointer"
              aria-label={`Notifications (${pendingActionCount} pending tasks)`}
              aria-expanded={showNotifications}
            >
              <Bell className="w-5 h-5 text-white" />
              {pendingActionCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-[#E11D48] border-2 border-[#F45100] text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums shadow-sm">
                  {pendingActionCount > 99 ? '99+' : pendingActionCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2.5 w-80 sm:w-96 bg-white text-[#101B38] border border-[#E2E8F5] rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="px-4 py-3 bg-gradient-to-r from-[#FF6900] to-[#F45100] text-white flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-white" />
                    <span className="text-xs font-extrabold tracking-wide">
                      Command Notifications
                    </span>
                  </div>
                  <span className="text-[11px] font-mono font-bold bg-white/20 px-2 py-0.5 rounded-md tabular-nums">
                    {pendingActionCount} pending
                  </span>
                </div>

                {pendingTasks.length > 0 && (
                  <div className="divide-y divide-[#EEF2FA] border-b border-[#E2E8F5] max-h-56 overflow-y-auto">
                    {pendingTasks.map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => {
                          setShowNotifications(false);
                          onNavigateTab(task.targetTab as AdminSubTab);
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-[#FFF6EE] transition-colors flex items-start justify-between gap-2.5 cursor-pointer"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                              task.priority === 'High'
                                ? 'bg-[#E11D48]'
                                : task.priority === 'Normal'
                                ? 'bg-[#2563EB]'
                                : 'bg-[#FF6900]'
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#101B38] truncate">{task.title}</p>
                            <p className="text-[11px] text-[#5B6783] line-clamp-2">{task.description}</p>
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[#FF6900] shrink-0 mt-1" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="px-4 py-2 bg-[#F8FAFD] border-b border-[#EEF2FA] flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B6783]">
                    Recent Activity Trail
                  </span>
                  <span className="text-[10px] font-mono font-semibold text-[#5B6783] tabular-nums">
                    {auditLogs.length} total logs
                  </span>
                </div>

                <div className="divide-y divide-[#EEF2FA] max-h-48 overflow-y-auto">
                  {auditLogs.length === 0 ? (
                    <div className="p-5 text-center text-xs text-[#5B6783]">
                      No recent system events recorded.
                    </div>
                  ) : (
                    auditLogs.slice(0, 4).map((log) => (
                      <div key={log.id} className="px-4 py-2.5 hover:bg-[#F5F7FC] transition-colors">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#101B38] truncate">
                            {log.action}
                          </span>
                          <span className="text-[10px] font-mono text-[#F45100] font-semibold tabular-nums shrink-0 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatWat12hTime(log.timestamp)}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#5B6783] mt-0.5 line-clamp-1">
                          {log.actorName} — {log.details}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                <div className="px-4 py-2.5 border-t border-[#EEF2FA] bg-[#F8FAFD] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNotifications(false);
                      onNavigateTab('audit');
                    }}
                    className="text-xs font-bold text-[#F45100] hover:underline cursor-pointer"
                  >
                    View Audit Logs
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNotifications(false)}
                    className="px-3 py-1 rounded-lg border border-[#D7E0F1] bg-white text-xs font-bold text-[#101B38] hover:bg-[#F5F7FC] cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Admin Circular Profile Avatar + Super Admin Label + Dropdown */}
          <div className="relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => {
                setShowProfileMenu((prev) => !prev);
                setShowNotifications(false);
              }}
              className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1.5 rounded-full bg-white/12 hover:bg-white/22 border border-white/25 text-white transition-all cursor-pointer"
              aria-expanded={showProfileMenu}
            >
              <div className="w-8 h-8 rounded-full bg-white/25 border border-white/60 text-white flex items-center justify-center text-xs font-extrabold shrink-0">
                {initials}
              </div>
              <span className="hidden sm:inline text-xs font-extrabold text-white whitespace-nowrap max-w-[130px] truncate">
                {isSuperAdmin ? 'Super Admin' : adminRoleLabel || 'Administrator'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-white/90 shrink-0" />
            </button>

            {showProfileMenu && (
              <div className="absolute right-0 mt-2.5 w-68 bg-white text-[#101B38] border border-[#E2E8F5] rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="px-4 py-3.5 border-b border-[#EEF2FA] bg-[#F8FAFD] space-y-0.5">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-[#FF6900] shrink-0" />
                    <span className="text-xs font-extrabold text-[#101B38] truncate">
                      {adminName}
                    </span>
                  </div>
                  <p className="text-[11px] font-bold text-[#F45100]">{adminRoleLabel}</p>
                  {adminEmail && (
                    <p className="text-[11px] font-mono text-[#5B6783] truncate">
                      {adminEmail}
                    </p>
                  )}
                  <p className="text-[10px] text-[#5B6783] truncate pt-0.5">
                    Active Election: <strong className="text-[#101B38]">{election?.title}</strong>
                  </p>
                </div>

                <div className="p-2 space-y-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      onOpenProfileModal();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl font-semibold text-[#101B38] hover:bg-[#FFF6EE] hover:text-[#F45100] transition-colors cursor-pointer text-left"
                  >
                    <User className="w-4 h-4 text-[#FF6900] shrink-0" />
                    <span>Profile</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      onNavigateTab('system_settings');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl font-semibold text-[#101B38] hover:bg-[#FFF6EE] hover:text-[#F45100] transition-colors cursor-pointer text-left"
                  >
                    <Settings className="w-4 h-4 text-[#FF6900] shrink-0" />
                    <span>Account Settings</span>
                  </button>

                  {canOpenSituationRoom && onOpenSituationRoom && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onOpenSituationRoom();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl font-semibold text-[#101B38] hover:bg-[#FFF6EE] hover:text-[#F45100] transition-colors cursor-pointer text-left"
                    >
                      <Radio className="w-4 h-4 text-[#FF6900] shrink-0" />
                      <span>Open Election Situation Room</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      onToggleWorkClosed();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl font-semibold text-[#101B38] hover:bg-[#FFF6EE] hover:text-[#F45100] transition-colors cursor-pointer text-left"
                  >
                    <span className="flex items-center gap-2.5">
                      <Power className="w-4 h-4 text-[#FF6900] shrink-0" />
                      <span>Staff Work Lock</span>
                    </span>
                    <span
                      className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                        isWorkClosed ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {isWorkClosed ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleManualSync();
                      setShowProfileMenu(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl font-semibold text-[#101B38] hover:bg-[#FFF6EE] hover:text-[#F45100] transition-colors cursor-pointer text-left"
                  >
                    <RefreshCw
                      className={`w-4 h-4 text-[#FF6900] shrink-0 ${isRefreshing ? 'animate-spin' : ''}`}
                    />
                    <span>Synchronize Database</span>
                  </button>

                  {onViewLiveResults && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onViewLiveResults();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl font-semibold text-[#101B38] hover:bg-[#FFF6EE] hover:text-[#F45100] transition-colors cursor-pointer text-left"
                    >
                      <BarChart3 className="w-4 h-4 text-[#FF6900] shrink-0" />
                      <span>Public Live Results</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      onOpenBackup();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl font-semibold text-[#101B38] hover:bg-[#FFF6EE] hover:text-[#F45100] transition-colors cursor-pointer text-left"
                  >
                    <Database className="w-4 h-4 text-[#FF6900] shrink-0" />
                    <span>Backup &amp; Start New Election</span>
                  </button>

                  <div className="my-1 border-t border-[#EEF2FA]" />

                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      onLogout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl font-bold text-[#E11D48] hover:bg-red-50 transition-colors cursor-pointer text-left"
                  >
                    <LogOut className="w-4 h-4 text-[#E11D48] shrink-0" />
                    <span>Logout</span>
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
