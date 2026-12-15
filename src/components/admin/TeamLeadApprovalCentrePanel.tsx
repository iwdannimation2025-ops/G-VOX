import React, { useEffect, useState } from 'react';
import {
  Ticket,
  ClipboardCheck,
  ShieldCheck,
  UserCheck,
  AlertCircle,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import {
  getExclusiveRegistrationWorkflowConfig,
  getVotingModeMeta,
  isScratchCardOnlyMode,
  isScratchCardPhoneMode,
} from '../../utils/votingModeUtils';
import { TeamLeadScratchRequestsPanel } from './TeamLeadScratchRequestsPanel';
import { DelegateApprovalMonitoringPanel } from './DelegateApprovalMonitoringPanel';
import { InactiveWorkflowBanner } from '../common/InactiveWorkflowBanner';

interface TeamLeadApprovalCentrePanelProps {
  initialCategory?: 'scratch_requests' | 'voter_invitations';
}

export const TeamLeadApprovalCentrePanel: React.FC<TeamLeadApprovalCentrePanelProps> = ({
  initialCategory,
}) => {
  const { election } = useVoting();
  const mode = election?.votingAuthMode || 'registered_voters';
  const modeMeta = getVotingModeMeta(mode);
  const wf = getExclusiveRegistrationWorkflowConfig(mode);

  const defaultTab: 'scratch_requests' | 'voter_invitations' =
    initialCategory ||
    (isScratchCardPhoneMode(mode) || mode === 'scratch_card'
      ? 'scratch_requests'
      : 'voter_invitations');

  const [category, setCategory] = useState<'scratch_requests' | 'voter_invitations'>(defaultTab);

  useEffect(() => {
    if (initialCategory) {
      setCategory(initialCategory);
    } else {
      setCategory(wf.allowTeamLeadScratchCards ? 'scratch_requests' : 'voter_invitations');
    }
  }, [initialCategory, wf.allowTeamLeadScratchCards]);

  return (
    <div className="space-y-5">
      {/* Unified Command Header */}
      <section className="bg-white border border-[#F36B14]/25 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#FFF1E6] border border-[#F36B14]/30 text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>Unified Approval &amp; Distribution Queue</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#111111] text-white text-[10px] font-extrabold uppercase tracking-wider">
                {modeMeta.shortLabel}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-[#111111] tracking-tight">
              TEAM LEAD DELEGATE APPROVAL &amp; DISTRIBUTION CENTRE
            </h2>
            <p className="text-xs text-[#111111]/70 max-w-3xl leading-relaxed">
              Review, approve, partially approve, or reject all Team Lead delegate submissions across{' '}
              <strong>Scratch Card + Phone</strong> requests and{' '}
              <strong>Normal Registered Voter Invitation</strong> lists before triggering SMSLive247 distribution.
            </p>
          </div>
        </div>

        {isScratchCardOnlyMode(mode) && (
          <InactiveWorkflowBanner
            votingAuthMode={mode}
            electionTitle={election?.title}
            processLabel="Team Lead Delegate Approval & Distribution Centre"
          />
        )}

        {/* Two Distinct Categories Switcher */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={() => setCategory('scratch_requests')}
            className={`p-4 rounded-xl border text-left transition flex items-start gap-3 cursor-pointer ${
              category === 'scratch_requests'
                ? 'bg-[#FFF1E6] border-[#F36B14] ring-1 ring-[#F36B14]'
                : 'bg-white border-[#111111]/12 hover:border-[#F36B14]/50'
            }`}
          >
            <span
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                category === 'scratch_requests'
                  ? 'bg-[#F36B14] text-white'
                  : 'bg-[#111111]/6 text-[#111111]'
              }`}
            >
              <Ticket className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                  Category 1 · Option 2 Elections
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider shrink-0 ${
                    wf.allowTeamLeadScratchCards
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      : 'bg-[#111111]/8 text-[#111111]/55'
                  }`}
                >
                  {wf.allowTeamLeadScratchCards ? 'ACTIVE' : 'Inactive'}
                </span>
              </div>
              <span className="block text-sm font-extrabold text-[#111111]">
                Scratch Card Generation Requests
              </span>
              <span className="block text-[11px] text-[#111111]/70 mt-0.5">
                Approve full or selected delegates, verify phone bindings, and choose SEND SMS NOW or SEND SMS LATER.
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCategory('voter_invitations')}
            className={`p-4 rounded-xl border text-left transition flex items-start gap-3 cursor-pointer ${
              category === 'voter_invitations'
                ? 'bg-[#FFF1E6] border-[#F36B14] ring-1 ring-[#F36B14]'
                : 'bg-white border-[#111111]/12 hover:border-[#F36B14]/50'
            }`}
          >
            <span
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                category === 'voter_invitations'
                  ? 'bg-[#F36B14] text-white'
                  : 'bg-[#111111]/6 text-[#111111]'
              }`}
            >
              <UserCheck className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                  Category 2 · Option 3 Elections
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider shrink-0 ${
                    wf.allowDelegateSelfRegistrationInvitations
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      : 'bg-[#111111]/8 text-[#111111]/55'
                  }`}
                >
                  {wf.allowDelegateSelfRegistrationInvitations ? 'ACTIVE' : 'Inactive'}
                </span>
              </div>
              <span className="block text-sm font-extrabold text-[#111111]">
                Voter Registration Invitation Requests
              </span>
              <span className="block text-[11px] text-[#111111]/70 mt-0.5">
                Approve delegate lists and dispatch GOV self-registration invitation codes (registration only, not voting).
              </span>
            </div>
          </button>
        </div>
      </section>

      {category === 'scratch_requests' ? (
        <TeamLeadScratchRequestsPanel />
      ) : (
        <DelegateApprovalMonitoringPanel />
      )}
    </div>
  );
};
