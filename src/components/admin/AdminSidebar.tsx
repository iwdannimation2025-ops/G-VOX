import React from 'react';
import {
  LayoutDashboard,
  Award,
  Users,
  Sliders,
  UserCheck,
  Building2,
  ShieldCheck,
  FileText,
  Layers,
  BarChart3,
  Database,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  X,
} from 'lucide-react';

export type AdminSubTab =
  | 'overview'
  | 'election'
  | 'banners'
  | 'voters'
  | 'staff'
  | 'candidates'
  | 'positions'
  | 'admin'
  | 'audit'
  | 'checkouts'
  | 'results';

interface AdminSidebarProps {
  activeSubTab: AdminSubTab;
  onSelectTab: (tab: AdminSubTab) => void;
  onOpenBackup: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  counts: {
    positions: number;
    candidates: number;
    voters: number;
    staff: number;
    admins: number;
    auditLogs: number;
    checkouts: number;
    banners?: number;
  };
  organizationName: string;
}

interface NavGroup {
  title: string;
  items: {
    id: AdminSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }[];
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  activeSubTab,
  onSelectTab,
  onOpenBackup,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
  counts,
  organizationName,
}) => {
  React.useEffect(() => {
    if (!isMobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isMobileOpen]);

  const navGroups: NavGroup[] = [
    {
      title: 'Command & Analytics',
      items: [
        { id: 'overview', label: 'System Analytics', icon: LayoutDashboard },
        { id: 'results', label: 'Results Table', icon: BarChart3, count: counts.candidates },
      ],
    },
    {
      title: 'Electoral Setup',
      items: [
        { id: 'positions', label: 'Positions', icon: Award, count: counts.positions },
        { id: 'candidates', label: 'Candidate Aspirants', icon: Users, count: counts.candidates },
        { id: 'banners', label: 'Hero Banners', icon: ImageIcon, count: counts.banners },
        { id: 'election', label: 'Schedule & Config', icon: Sliders },
      ],
    },
    {
      title: 'Operations & Directory',
      items: [
        { id: 'voters', label: 'Voter Directory', icon: UserCheck, count: counts.voters },
        { id: 'staff', label: 'Staff Accounts', icon: Building2, count: counts.staff },
        { id: 'admin', label: 'Admin Users', icon: ShieldCheck, count: counts.admins },
      ],
    },
    {
      title: 'Governance & Audit',
      items: [
        { id: 'audit', label: 'Audit Logs', icon: FileText, count: counts.auditLogs },
        { id: 'checkouts', label: 'Checkouts & Receipts', icon: Layers, count: counts.checkouts },
      ],
    },
  ];

  const handleItemClick = (tab: AdminSubTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const renderSidebarBody = (collapsed: boolean, isMobileDrawer: boolean) => (
    <div
      className={`flex flex-col bg-white border border-[#F36B14]/20 rounded-2xl shadow-[0_14px_34px_-14px_rgba(17,17,17,0.16)] overflow-hidden ${
        isMobileDrawer ? 'h-full' : 'max-h-[calc(100vh-11.5rem)]'
      }`}
    >
      {/* Signature G-VOX Top Accent Line */}
      <div
        className="h-1 w-full bg-gradient-to-r from-[#F36B14] via-[#D95A0B] to-[#F36B14] shrink-0"
        aria-hidden="true"
      />

      {/* Executive Charcoal Command Console Header */}
      <div
        className={`flex items-center border-b border-white/10 px-3.5 py-3.5 shrink-0 bg-[#111111] text-white ${
          collapsed ? 'justify-center' : 'justify-between gap-2'
        }`}
      >
        {!collapsed && (
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold tracking-[0.14em] uppercase text-[#F36B14] truncate">
              G-VOX Command Console
            </p>
            <p className="text-xs font-extrabold text-white truncate mt-0.5">
              {organizationName || 'Electoral Board'}
            </p>
          </div>
        )}

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={onCloseMobile}
            className="w-8 h-8 rounded-xl bg-white/12 hover:bg-[#F36B14] border border-white/20 hover:border-[#F36B14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] flex items-center justify-center transition-all duration-150 active:scale-95 shrink-0"
            aria-label="Close navigation drawer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="w-8 h-8 rounded-xl bg-white/12 hover:bg-[#F36B14] border border-white/20 hover:border-[#F36B14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] flex items-center justify-center transition-all duration-150 active:scale-95 shrink-0"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Navigation Sections */}
      <nav
        aria-label="Admin Dashboard Navigation"
        className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3.5 space-y-4"
      >
        {navGroups.map((group) => (
          <div key={group.title} className="space-y-1">
            {!collapsed ? (
              <div className="px-2.5 pb-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#C2510A]">
                {group.title}
              </div>
            ) : (
              <div className="mx-2 my-1.5 border-t border-[#F36B14]/15" />
            )}

            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeSubTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleItemClick(item.id)}
                  title={collapsed ? item.label : undefined}
                  className={`w-full flex items-center rounded-xl text-xs font-bold transition-all duration-150 active:scale-[0.985] ${
                    collapsed
                      ? 'justify-center px-2 py-2.5'
                      : 'justify-between px-3 py-2.5 gap-2.5'
                  } ${
                    isActive
                      ? 'bg-gradient-to-b from-[#F87A26] via-[#F36B14] to-[#DC5B0B] border border-[#C85007] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.26),0_6px_16px_-5px_rgba(243,107,20,0.48)]'
                      : 'text-[#111111] hover:bg-[#FFF1E6]/90 border border-transparent hover:border-[#F36B14]/25 hover:shadow-[0_1px_4px_rgba(243,107,20,0.10)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-[17px] h-[17px] shrink-0 ${
                        isActive ? 'text-white' : 'text-[#F36B14]'
                      }`}
                    />
                    {!collapsed && (
                      <span className="truncate whitespace-nowrap text-left">
                        {item.label}
                      </span>
                    )}
                  </div>

                  {!collapsed && typeof item.count === 'number' && (
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold tabular-nums shrink-0 ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-[#FFF1E6] text-[#C2510A]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom Maintenance Action: Back Up Election */}
      <div className="border-t border-[#F36B14]/15 p-3 shrink-0 bg-[#FFF1E6]/50">
        <button
          type="button"
          onClick={() => {
            onOpenBackup();
            onCloseMobile();
          }}
          title="Security Authentication: Back Up Election Data & Initialize New Election"
          className={`admin-cmd-btn admin-cmd-btn-orange w-full text-xs font-bold ${
            collapsed
              ? 'justify-center px-2 py-2.5'
              : '!justify-between px-3.5 py-2.5 gap-2'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Database className="w-[17px] h-[17px] shrink-0 text-white" />
            {!collapsed && (
              <span className="truncate whitespace-nowrap text-white">
                Back Up Election
              </span>
            )}
          </div>
          {!collapsed && (
            <span className="px-1.5 py-0.5 rounded bg-white/20 text-[10px] font-mono text-white shrink-0">
              Admin
            </span>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar (bounded above footer clearance) */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ease-out self-start sticky top-20 ${
          isCollapsed ? 'w-[74px]' : 'w-[264px]'
        }`}
      >
        {renderSidebarBody(isCollapsed, false)}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#111111]/55 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-[280px] max-w-[85vw] h-full p-3">
            {renderSidebarBody(false, true)}
          </div>
        </div>
      )}
    </>
  );
};
