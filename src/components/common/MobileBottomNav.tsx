import React from 'react';
import {
  Home,
  BarChart3,
  Vote,
  Lock,
  CreditCard,
  LogOut,
  ClipboardList,
  UserPlus,
  LayoutDashboard,
  Users,
  Menu,
  UserCheck,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { AppView } from './Header';

interface MobileBottomNavProps {
  currentView: AppView;
  setCurrentView: (view: AppView) => void;
  onOpenCastVote: () => void;
  onOpenLogin: () => void;
}

interface NavActionItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
  onClick: () => void;
  accent?: boolean;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentView,
  setCurrentView,
  onOpenCastVote,
  onOpenLogin,
}) => {
  const { authSession, logout } = useVoting();
  const role = authSession.role || 'guest';

  const navigateTop = (view: AppView) => {
    setCurrentView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  let items: NavActionItem[] = [];

  if (role === 'voter') {
    items = [
      {
        id: 'mobile-tab-ballot',
        label: 'Ballot',
        icon: Vote,
        active: currentView === 'voter',
        onClick: () => navigateTop('voter'),
        accent: true,
      },
      {
        id: 'mobile-tab-card',
        label: 'My Card',
        icon: CreditCard,
        active: false,
        onClick: () => {
          if (currentView !== 'voter') {
            navigateTop('voter');
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('gvox-open-mobile-voter-card'));
            }, 120);
          } else {
            window.dispatchEvent(new CustomEvent('gvox-open-mobile-voter-card'));
          }
        },
      },
      {
        id: 'mobile-tab-results',
        label: 'Results',
        icon: BarChart3,
        active: currentView === 'results',
        onClick: () => navigateTop('results'),
      },
      {
        id: 'mobile-tab-exit',
        label: 'Exit',
        icon: LogOut,
        active: false,
        onClick: () => {
          logout();
          navigateTop('dashboard');
        },
      },
    ];
  } else if (role === 'staff') {
    items = [
      {
        id: 'mobile-tab-desk',
        label: 'Staff Desk',
        icon: ClipboardList,
        active: currentView === 'staff',
        onClick: () => navigateTop('staff'),
        accent: true,
      },
      {
        id: 'mobile-tab-register',
        label: 'Register',
        icon: UserPlus,
        active: false,
        onClick: () => {
          if (currentView !== 'staff') {
            navigateTop('staff');
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('gvox-open-staff-register'));
            }, 120);
          } else {
            window.dispatchEvent(new CustomEvent('gvox-open-staff-register'));
          }
        },
      },
      {
        id: 'mobile-tab-results',
        label: 'Results',
        icon: BarChart3,
        active: currentView === 'results',
        onClick: () => navigateTop('results'),
      },
      {
        id: 'mobile-tab-home',
        label: 'Home',
        icon: Home,
        active: currentView === 'dashboard',
        onClick: () => navigateTop('dashboard'),
      },
    ];
  } else if (role === 'admin') {
    items = [
      {
        id: 'mobile-tab-admin',
        label: 'Console',
        icon: LayoutDashboard,
        active: currentView === 'admin',
        onClick: () => {
          navigateTop('admin');
          window.dispatchEvent(new CustomEvent('gvox-admin-nav', { detail: { tab: 'overview' } }));
        },
        accent: true,
      },
      {
        id: 'mobile-tab-voters',
        label: 'Voters',
        icon: UserCheck,
        active: false,
        onClick: () => {
          navigateTop('admin');
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent('gvox-admin-nav', { detail: { tab: 'voters' } }));
          }, 80);
        },
      },
      {
        id: 'mobile-tab-candidates',
        label: 'Aspirants',
        icon: Users,
        active: false,
        onClick: () => {
          navigateTop('admin');
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent('gvox-admin-nav', { detail: { tab: 'candidates' } }));
          }, 80);
        },
      },
      {
        id: 'mobile-tab-results',
        label: 'Results',
        icon: BarChart3,
        active: currentView === 'results',
        onClick: () => navigateTop('results'),
      },
      {
        id: 'mobile-tab-menu',
        label: 'Sections',
        icon: Menu,
        active: false,
        onClick: () => {
          if (currentView !== 'admin') {
            navigateTop('admin');
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('gvox-open-admin-drawer'));
            }, 120);
          } else {
            window.dispatchEvent(new CustomEvent('gvox-open-admin-drawer'));
          }
        },
      },
    ];
  } else if (role === 'team_lead') {
    items = [
      {
        id: 'mobile-tab-team-lead',
        label: 'Team Desk',
        icon: ClipboardList,
        active: currentView === 'team_lead_portal',
        onClick: () => navigateTop('team_lead_portal'),
        accent: true,
      },
      {
        id: 'mobile-tab-delegate-reg',
        label: 'Self-Reg',
        icon: UserPlus,
        active: currentView === 'delegate_register',
        onClick: () => navigateTop('delegate_register'),
      },
      {
        id: 'mobile-tab-results',
        label: 'Results',
        icon: BarChart3,
        active: currentView === 'results',
        onClick: () => navigateTop('results'),
      },
      {
        id: 'mobile-tab-exit',
        label: 'Exit',
        icon: LogOut,
        active: false,
        onClick: () => {
          logout();
          navigateTop('dashboard');
        },
      },
    ];
  } else {
    items = [
      {
        id: 'mobile-tab-home',
        label: 'Home',
        icon: Home,
        active: currentView === 'dashboard',
        onClick: () => navigateTop('dashboard'),
      },
      {
        id: 'mobile-tab-results',
        label: 'Results',
        icon: BarChart3,
        active: currentView === 'results',
        onClick: () => navigateTop('results'),
      },
      {
        id: 'mobile-tab-vote',
        label: 'Vote Now',
        icon: Vote,
        active: false,
        onClick: onOpenCastVote,
        accent: true,
      },
      {
        id: 'mobile-tab-access',
        label: 'Access',
        icon: Lock,
        active: false,
        onClick: onOpenLogin,
      },
    ];
  }

  return (
    <nav
      aria-label="Mobile Bottom App Navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#F36B14]/20 shadow-[0_-6px_22px_-8px_rgba(17,17,17,0.16)] pb-safe print:hidden"
    >
      <div
        className="grid h-14 max-w-lg mx-auto px-1.5"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              id={item.id}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 rounded-xl transition-all active:scale-95 cursor-pointer ${
                item.active
                  ? 'text-[#F36B14]'
                  : item.accent
                  ? 'text-[#C2510A]'
                  : 'text-[#111111]/75 hover:text-[#F36B14]'
              }`}
            >
              {item.active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-[3px] rounded-b-full bg-[#F36B14]"
                />
              )}
              <Icon
                className={`w-[19px] h-[19px] shrink-0 ${
                  item.active || item.accent ? 'text-[#F36B14]' : 'text-current'
                }`}
              />
              <span className="text-[10px] font-extrabold tracking-tight leading-none truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
