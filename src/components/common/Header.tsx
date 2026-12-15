import React, { useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { useVoting } from '../../context/VotingContext';
import { GVoxLogo } from './GVoxLogo';
import { isRegisteredVotersMode } from '../../utils/votingModeUtils';
import {
  LogOut,
  Menu,
  X,
  UserCheck,
  ChevronRight,
} from 'lucide-react';

export type AppView =
  | 'dashboard'
  | 'voter'
  | 'staff'
  | 'admin'
  | 'results'
  | 'team_lead_portal'
  | 'delegate_register'
  | 'verify_certificate';

interface HeaderProps {
  currentView: AppView;
  setCurrentView: (view: AppView) => void;
  onOpenCastVote: () => void;
  onOpenLogin: () => void;
}

interface NavTarget {
  id: string;
  label: string;
  view: AppView;
  visible: boolean;
  action?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentView,
  setCurrentView,
  onOpenCastVote,
  onOpenLogin,
}) => {
  const { authSession, logout, communityDelegateRegistrationEnabled, election } = useVoting();
  const shouldReduceMotion = useReducedMotion();
  const allowDelegateSelfReg = isRegisteredVotersMode(election?.votingAuthMode);

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleNavSelection = (item: NavTarget) => {
    setIsMobileMenuOpen(false);
    if (item.action) {
      item.action();
      return;
    }
    setCurrentView(item.view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navItems: NavTarget[] = [
    {
      id: 'home',
      label: 'Home',
      view: 'dashboard',
      visible: true,
    },
    {
      id: 'results',
      label: 'Live Results',
      view: 'results',
      visible: true,
    },
    {
      id: 'cast-vote',
      label: 'CAST YOUR VOTE',
      view: 'voter',
      visible: true,
      action: onOpenCastVote,
    },
    {
      id: 'delegate-register',
      label: 'Delegate Reg',
      view: 'delegate_register',
      visible:
        allowDelegateSelfReg &&
        communityDelegateRegistrationEnabled &&
        (authSession.role === 'guest' || authSession.role === 'team_lead'),
    },
    {
      id: 'team-lead-portal',
      label: 'Team Lead Desk',
      view: 'team_lead_portal',
      visible: authSession.role === 'team_lead',
    },
    {
      id: 'staff',
      label: 'Staff Desk',
      view: 'staff',
      visible: authSession.role === 'staff',
    },
    {
      id: 'admin',
      label: 'Admin Panel',
      view: 'admin',
      visible: authSession.role === 'admin',
    },
  ];

  const visibleNavItems = navItems.filter((item) => item.visible);

  return (
    <header className="sticky top-0 z-40 w-full bg-white border-b border-[#F36B14]/20 shadow-[0_1px_4px_rgba(243,107,20,0.08)] print:hidden">
      <div
        className={`w-full mx-auto px-3.5 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-3 lg:gap-8 ${
          currentView === 'admin' ? 'max-w-[1440px]' : 'max-w-7xl'
        }`}
      >
        {/* Zone 1: Official G-VOX Brand Wordmark, Tagline & Portal Identity */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0 min-w-0">
          <button
            type="button"
            onClick={() => {
              setIsMobileMenuOpen(false);
              setCurrentView('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center text-left shrink-0 cursor-pointer py-1 focus-visible:outline-2 focus-visible:outline-[#F36B14]"
            aria-label="G-VOX Home"
          >
            <GVoxLogo size="md" variant="dark" showTagline={currentView === 'voter'} />
          </button>

          {currentView === 'voter' && (
            <div className="hidden sm:flex items-center gap-3 pl-3 border-l border-[#F36B14]/25 shrink-0">
              <span className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#C2510A] whitespace-nowrap">
                OFFICIAL BALLOT
              </span>
            </div>
          )}
        </div>

        {/* Zone 2: Integrated Single-Line Typography Navigation Links */}
        <nav
          aria-label="Primary Navigation"
          className="hidden md:flex items-center gap-5 lg:gap-7 h-full overflow-x-auto no-scrollbar"
        >
          {visibleNavItems.map((item) => {
            const active = currentView === item.view;
            return (
              <button
                key={item.id}
                id={`nav-item-${item.id}`}
                type="button"
                onClick={() => handleNavSelection(item)}
                aria-current={active ? 'page' : undefined}
                className={`group relative h-full inline-flex items-center text-sm whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                  item.id === 'cast-vote'
                    ? active
                      ? 'text-[#F36B14] font-extrabold tracking-wide'
                      : 'text-[#111111] hover:text-[#F36B14] font-extrabold tracking-wide'
                    : active
                    ? 'text-[#F36B14] font-bold'
                    : 'text-[#111111]/80 hover:text-[#F36B14] font-semibold'
                }`}
              >
                <span>{item.label}</span>
                <span
                  aria-hidden="true"
                  className={`absolute bottom-0 inset-x-0 h-[3px] transition-opacity duration-150 ${
                    active ? 'bg-[#F36B14] opacity-100' : 'bg-[#F36B14]/40 opacity-0 group-hover:opacity-100'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Clear Primary Action (Voter Login / Authenticated Session) */}
        <div className="flex items-center gap-2.5 shrink-0">
          {authSession.role !== 'guest' ? (
            <div className="flex items-center gap-2.5">
              <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#FFF1E6] border border-[#F36B14]/25">
                <UserCheck className="w-4 h-4 text-[#F36B14] shrink-0" />
                <div className="leading-tight text-left">
                  <p className="text-xs font-bold text-[#111111] truncate max-w-[130px]">
                    {authSession.user?.name}
                  </p>
                  <p className="text-[11px] font-semibold text-[#C2510A] capitalize">
                    {authSession.role === 'team_lead' ? 'Team Lead' : authSession.role}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  logout();
                  setCurrentView('dashboard');
                  setIsMobileMenuOpen(false);
                }}
                className="px-3.5 py-2 rounded-lg border border-[#F36B14]/35 bg-white text-[#111111] hover:bg-[#FFF1E6] hover:border-[#F36B14] text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <LogOut className="w-4 h-4 text-[#F36B14]" />
                <span>Logout</span>
              </button>
            </div>
          ) : (
            <div className="relative group flex items-center">
              <button
                id="secure-access-trigger"
                type="button"
                onClick={onOpenLogin}
                title="Secure Access"
                aria-label="Staff and Administrator Secure Login"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-[#111111]/12 bg-white text-[#111111]/75 hover:bg-[#FFF1E6] hover:text-[#F36B14] hover:border-[#F36B14]/35 active:scale-95 transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F36B14]"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="w-5 h-5 transition-transform duration-150 group-hover:scale-105"
                >
                  <path d="M12 2.5L4.5 5.8v5.7c0 5.1 3.2 9.4 7.5 10.9 4.3-1.5 7.5-5.8 7.5-10.9V5.8L12 2.5z" />
                  <rect x="9.2" y="10.8" width="5.6" height="4.4" rx="1" />
                  <path d="M10.4 10.8V9.4a1.6 1.6 0 0 1 3.2 0v1.4" />
                </svg>
              </button>
              <span
                role="tooltip"
                className="pointer-events-none hidden md:block opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 translate-y-1 group-hover:translate-y-0 group-focus-within:translate-y-0 transition-all duration-150 absolute top-full right-0 mt-2 px-2.5 py-1 rounded-md bg-[#111111] text-white text-[11px] font-semibold tracking-wide whitespace-nowrap shadow-md border border-[#F36B14]/30 z-50"
              >
                Secure Access
              </span>
            </div>
          )}

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
            className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-[#F36B14]/25 bg-white text-[#111111] hover:bg-[#FFF1E6] cursor-pointer transition-colors"
            aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={isMobileMenuOpen}
          >
            {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Attached Full-Width Mobile Navigation Drawer */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="md:hidden w-full border-t border-[#F36B14]/20 bg-white shadow-lg"
          >
            <div className="px-4 py-4 space-y-2">
              {authSession.role !== 'guest' && (
                <div className="flex items-center justify-between p-3 rounded-lg bg-[#FFF1E6] border border-[#F36B14]/25 mb-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserCheck className="w-4 h-4 text-[#F36B14] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#111111] truncate">
                        {authSession.user?.name}
                      </p>
                      <p className="text-[11px] font-semibold text-[#C2510A] capitalize">
                        {authSession.role === 'team_lead' ? 'Team Lead' : authSession.role} Session
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      setIsMobileMenuOpen(false);
                      setCurrentView('dashboard');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#F36B14] hover:bg-[#D95A0B] text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    Logout
                  </button>
                </div>
              )}

              <nav aria-label="Mobile Navigation" className="flex flex-col divide-y divide-[#F36B14]/15">
                {visibleNavItems.map((item) => {
                  const active = currentView === item.view;
                  return (
                    <button
                      key={item.id}
                      id={`mobile-nav-item-${item.id}`}
                      type="button"
                      onClick={() => handleNavSelection(item)}
                      className={`w-full min-h-[44px] px-3 py-2.5 text-left text-sm flex items-center justify-between cursor-pointer transition-colors ${
                        item.id === 'cast-vote'
                          ? 'text-[#F36B14] font-extrabold tracking-wide bg-[#FFF1E6]/60 hover:bg-[#FFF1E6]'
                          : active
                          ? 'text-[#F36B14] font-bold bg-[#FFF1E6]'
                          : 'text-[#111111] font-semibold hover:bg-[#FFF1E6]'
                      }`}
                    >
                      <span>{item.label}</span>
                      <ChevronRight
                        className={`w-4 h-4 ${
                          active || item.id === 'cast-vote' ? 'text-[#F36B14]' : 'text-[#111111]/45'
                        }`}
                      />
                    </button>
                  );
                })}
              </nav>

              {authSession.role === 'guest' && (
                <div className="pt-3 border-t border-[#F36B14]/15">
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      onOpenCastVote();
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#F36B14] hover:bg-[#D95A0B] text-white text-sm font-extrabold tracking-wide flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>CAST YOUR VOTE</span>
                    <ChevronRight className="w-4 h-4 text-white" />
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};
