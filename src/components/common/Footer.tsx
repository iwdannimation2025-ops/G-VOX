import React from 'react';
import { Lock } from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { GVoxLogo } from './GVoxLogo';
import type { AppView } from './Header';

interface FooterProps {
  onNavigate?: (view: AppView) => void;
  onOpenCastVote?: () => void;
  onOpenLogin?: () => void;
}

export const Footer: React.FC<FooterProps> = ({
  onNavigate,
  onOpenCastVote,
  onOpenLogin,
}) => {
  const { election, communityDelegateRegistrationEnabled } = useVoting();

  const handleLinkNav = (view: AppView) => {
    if (!onNavigate) return;
    onNavigate(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="w-full bg-white border-t border-[#F36B14]/15 text-[#111111] mt-auto pb-16 md:pb-0 print:hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-4">
        {/* Compact Primary Row: Brand + Essential Links + Copyright */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-6">
          <button
            type="button"
            onClick={() => handleLinkNav('dashboard')}
            className="self-start md:self-auto text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F36B14] rounded-md"
            aria-label="G-VOX Home"
          >
            <GVoxLogo size="sm" variant="dark" showTagline />
          </button>

          <nav
            aria-label="Footer Navigation"
            className="flex flex-wrap items-center gap-x-4 sm:gap-x-5 gap-y-1 text-xs font-medium text-[#111111]/80"
          >
            <button
              type="button"
              onClick={() => handleLinkNav('dashboard')}
              className="py-1 hover:text-[#F36B14] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F36B14] rounded-sm"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => (onOpenCastVote ? onOpenCastVote() : handleLinkNav('voter'))}
              className="py-1 font-semibold text-[#111111] hover:text-[#F36B14] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F36B14] rounded-sm"
            >
              Cast Your Vote
            </button>
            <button
              type="button"
              onClick={() => handleLinkNav('results')}
              className="py-1 hover:text-[#F36B14] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F36B14] rounded-sm"
            >
              Live Results
            </button>
            {communityDelegateRegistrationEnabled && (
              <>
                <button
                  type="button"
                  onClick={() => handleLinkNav('delegate_register')}
                  className="py-1 hover:text-[#F36B14] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F36B14] rounded-sm"
                >
                  Delegate Self-Reg
                </button>
                <button
                  type="button"
                  onClick={() => handleLinkNav('team_lead_portal')}
                  className="py-1 hover:text-[#F36B14] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F36B14] rounded-sm"
                >
                  Team Lead Portal
                </button>
              </>
            )}
            {onOpenLogin && (
              <button
                type="button"
                onClick={onOpenLogin}
                aria-label="Staff and Administrator Secure Login"
                className="py-1 inline-flex items-center gap-1 hover:text-[#F36B14] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F36B14] rounded-sm"
              >
                <Lock className="w-3 h-3 text-[#F36B14]" aria-hidden="true" />
                <span>Secure Access</span>
              </button>
            )}
          </nav>

          <p className="text-[11px] sm:text-xs font-normal text-[#111111]/65 whitespace-nowrap shrink-0">
            © 2026 G-VOX Digital Voting Platform
          </p>
        </div>

        {/* Compact Secondary Line: Electoral Help Desk & Active Election */}
        <div className="mt-2.5 pt-2 border-t border-[#F36B14]/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[11px] text-[#111111]/65">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
            <span className="font-medium text-[#111111]/75 whitespace-nowrap">
              Electoral Help Desk
            </span>
            <span aria-hidden="true" className="text-[#F36B14]/50">
              ·
            </span>
            <a
              href="tel:+2347064890249"
              className="font-mono tabular-nums hover:text-[#F36B14] transition-colors whitespace-nowrap"
            >
              +2347064890249
            </a>
            <span aria-hidden="true" className="text-[#F36B14]/50">
              ·
            </span>
            <a
              href="mailto:support@gvox.org"
              className="hover:text-[#F36B14] transition-colors whitespace-nowrap"
            >
              support@gvox.org
            </a>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <span className="truncate max-w-[240px] sm:max-w-xs font-medium text-[#111111]/75">
              {election.title}
            </span>
            <span aria-hidden="true" className="text-[#F36B14]/50 shrink-0">
              ·
            </span>
            <span className="whitespace-nowrap shrink-0 text-[#C2510A] font-medium">
              Secret Ballot Protected
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
};
