import React from 'react';
import {
  Home,
  FileSearch,
  Users,
  BadgeCheck,
  CalendarCheck2,
  BarChart3,
  Settings,
  FileBarChart2,
  Ticket,
  MessageSquareMore,
  UserCog,
  SlidersHorizontal,
  UserCheck,
  Vote,
  LogOut,
  X,
} from 'lucide-react';
import { VotingAuthMode } from '../../types';
import {
  INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
  getExclusiveRegistrationWorkflowConfig,
} from '../../utils/votingModeUtils';

export type AdminSubTab =
  | 'overview'
  | 'election'
  | 'election_management'
  | 'banners'
  | 'voters'
  | 'staff'
  | 'candidates'
  | 'positions'
  | 'admin'
  | 'audit'
  | 'checkouts'
  | 'results'
  | 'reg_settings'
  | 'team_leads'
  | 'delegates'
  | 'sms_centre'
  | 'cost_calculator'
  | 'scratch_cards'
  | 'team_lead_scratch_requests'
  | 'approval_centre'
  | 'credential_hub'
  | 'reports_certificates'
  | 'certificates'
  | 'system_settings'
  | 'voting_config';

interface AdminSidebarProps {
  activeSubTab: AdminSubTab;
  onSelectTab: (tab: AdminSubTab) => void;
  onLogout: () => void;
  isCollapsed: boolean;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  votingAuthMode?: VotingAuthMode | string | null;
}

interface SidebarNavItem {
  id: AdminSubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  matchTabs: AdminSubTab[];
}

export const SIDEBAR_NAV_ITEMS: SidebarNavItem[] = [
  // Dashboard pinned first
  {
    id: 'overview',
    label: 'Dashboard',
    icon: Home,
    matchTabs: ['overview'],
  },
  // Strictly A–Z alphabetically sorted remaining commands
  {
    id: 'audit',
    label: 'Audit Logs',
    icon: FileSearch,
    matchTabs: ['audit', 'checkouts'],
  },
  {
    id: 'candidates',
    label: 'Candidate Management',
    icon: Users,
    matchTabs: ['candidates'],
  },
  {
    id: 'certificates',
    label: 'Certificates',
    icon: BadgeCheck,
    matchTabs: ['certificates'],
  },
  {
    id: 'election_management',
    label: 'Election Management',
    icon: CalendarCheck2,
    matchTabs: ['election_management', 'positions', 'banners'],
  },
  {
    id: 'results',
    label: 'Election Results',
    icon: BarChart3,
    matchTabs: ['results'],
  },
  {
    id: 'election',
    label: 'Election Settings',
    icon: Settings,
    matchTabs: ['election'],
  },
  {
    id: 'reports_certificates',
    label: 'Report Centre',
    icon: FileBarChart2,
    matchTabs: ['reports_certificates'],
  },
  {
    id: 'scratch_cards',
    label: 'Scratch Card Management',
    icon: Ticket,
    matchTabs: ['scratch_cards', 'team_lead_scratch_requests'],
  },
  {
    id: 'sms_centre',
    label: 'Voter Credentials & SMS',
    icon: MessageSquareMore,
    matchTabs: ['sms_centre', 'delegates'],
  },
  {
    id: 'staff',
    label: 'Staff Management',
    icon: UserCog,
    matchTabs: ['staff'],
  },
  {
    id: 'system_settings',
    label: 'System Settings',
    icon: SlidersHorizontal,
    matchTabs: ['system_settings', 'admin', 'cost_calculator'],
  },
  {
    id: 'voters',
    label: 'Voter Management',
    icon: UserCheck,
    matchTabs: ['voters', 'credential_hub', 'approval_centre'],
  },
  {
    id: 'voting_config',
    label: 'Voting Configuration',
    icon: Vote,
    matchTabs: ['voting_config', 'reg_settings', 'team_leads'],
  },
];

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  activeSubTab,
  onSelectTab,
  onLogout,
  isCollapsed,
  isMobileOpen,
  onCloseMobile,
  votingAuthMode,
}) => {
  const wf = getExclusiveRegistrationWorkflowConfig(votingAuthMode);

  const isTabInactive = (tabId: AdminSubTab): boolean => {
    switch (tabId) {
      case 'scratch_cards':
        return !wf.allowBulkScratchCards && !wf.allowTeamLeadScratchCards;
      default:
        return false;
    }
  };

  React.useEffect(() => {
    if (!isMobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isMobileOpen]);

  const handleItemClick = (tab: AdminSubTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const renderSidebarBody = (collapsed: boolean, isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-white border-r border-[#E3E8F4] select-none">
      {/* Mobile drawer top bar */}
      {isMobileDrawer && (
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#EEF2FA] bg-gradient-to-r from-[#FF6900] to-[#F45100] text-white shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-base font-black tracking-tight">G-VOX</span>
            <span className="text-xs font-semibold text-white/90">Navigation</span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-white cursor-pointer"
            aria-label="Close navigation drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main A–Z Navigation Links */}
      <nav
        aria-label="Administrator Navigation"
        className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3 space-y-0.5"
      >
        {SIDEBAR_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = item.matchTabs.includes(activeSubTab);
          const isInactiveWorkflow = isTabInactive(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleItemClick(item.id)}
              title={
                isInactiveWorkflow
                  ? INACTIVE_REGISTRATION_WORKFLOW_MESSAGE
                  : collapsed
                  ? item.label
                  : undefined
              }
              className={`w-full flex items-center rounded-xl text-[13px] transition-all duration-150 cursor-pointer ${
                collapsed
                  ? 'justify-center px-2 py-2.5'
                  : 'justify-start px-3.5 py-2.5 gap-3'
              } ${
                isActive
                  ? 'bg-gradient-to-r from-[#FF6900] to-[#F45100] text-white font-bold shadow-[0_4px_12px_rgba(244,81,0,0.28)]'
                  : isInactiveWorkflow
                  ? 'text-[#101B38]/45 hover:bg-[#F5F7FC] font-medium'
                  : 'text-[#101B38] hover:bg-[#FFF4EB] hover:text-[#F45100] font-semibold'
              }`}
            >
              <Icon
                className={`w-[18px] h-[18px] shrink-0 ${
                  isActive
                    ? 'text-white'
                    : isInactiveWorkflow
                    ? 'text-[#101B38]/35'
                    : 'text-[#32405B]'
                }`}
              />
              {!collapsed && (
                <span className="truncate whitespace-nowrap text-left">{item.label}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Logout + G-VOX Brand Signature matching reference */}
      <div className="shrink-0 border-t border-[#E8EDF7] bg-white">
        <div className="p-2.5">
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onLogout();
            }}
            title={collapsed ? 'Logout' : undefined}
            className={`w-full flex items-center rounded-xl text-[13px] font-bold text-[#E11D48] hover:bg-red-50 transition-colors cursor-pointer ${
              collapsed ? 'justify-center px-2 py-2.5' : 'px-3.5 py-2.5 gap-3'
            }`}
          >
            <LogOut className="w-[18px] h-[18px] text-[#E11D48] shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>

        {!collapsed && (
          <div className="border-t border-[#E8EDF7] px-4 py-3.5 text-center bg-gradient-to-b from-white to-[#FFF9F4]">
            {/* Curved orange accent arc */}
            <div className="w-28 h-2 mx-auto mb-1 overflow-hidden" aria-hidden="true">
              <svg viewBox="0 0 120 12" className="w-full h-full">
                <path
                  d="M4 11 C 42 1, 78 1, 116 4"
                  stroke="#FF6900"
                  strokeWidth="3"
                  fill="none"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <p className="text-[20px] font-black tracking-tight text-[#FF6900] leading-none">
              G-VOX
            </p>
            <p className="text-[10.5px] font-semibold text-[#101B38]/80 mt-1.5 tracking-wide">
              Trusted &bull; Secure &bull; Transparent
            </p>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ease-out self-stretch sticky top-[72px] h-[calc(100vh-72px)] ${
          isCollapsed ? 'w-[74px]' : 'w-[244px]'
        }`}
      >
        {renderSidebarBody(isCollapsed, false)}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#101B38]/45 backdrop-blur-[2px] transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-[264px] max-w-[85vw] h-full shadow-2xl">
            {renderSidebarBody(false, true)}
          </div>
        </div>
      )}
    </>
  );
};
