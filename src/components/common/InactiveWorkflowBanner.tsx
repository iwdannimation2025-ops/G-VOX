import React from 'react';
import { CheckCircle2, Lock, Sliders } from 'lucide-react';
import { VotingAuthMode } from '../../types';
import {
  INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
  getExclusiveRegistrationWorkflowConfig,
  getVotingModeMeta,
} from '../../utils/votingModeUtils';

interface InactiveWorkflowBannerProps {
  votingAuthMode?: VotingAuthMode | string | null;
  electionTitle?: string;
  processLabel?: string;
  onConfigureMode?: () => void;
  configureLabel?: string;
  className?: string;
}

export const InactiveWorkflowBanner: React.FC<InactiveWorkflowBannerProps> = ({
  votingAuthMode,
  electionTitle,
  processLabel,
  onConfigureMode,
  configureLabel = 'Configure Voting Method',
  className = '',
}) => {
  const wf = getExclusiveRegistrationWorkflowConfig(votingAuthMode);
  const modeMeta = getVotingModeMeta(votingAuthMode);

  return (
    <div
      role="alert"
      className={`rounded-2xl border border-[#F36B14]/40 bg-[#FFF1E6]/80 p-4 sm:p-5 text-[#111111] shadow-xs space-y-3 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#F36B14] text-white flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-md bg-[#111111] text-white text-[10px] font-extrabold uppercase tracking-wider">
                Inactive
              </span>
              {processLabel && (
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#C2510A]">
                  {processLabel}
                </span>
              )}
              {electionTitle && (
                <span className="text-[11px] font-semibold text-[#111111]/70 truncate max-w-xs">
                  · {electionTitle}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm font-extrabold text-[#111111]">
              {INACTIVE_REGISTRATION_WORKFLOW_MESSAGE}
            </p>
            <p className="text-xs text-[#111111]/80 leading-relaxed">
              Selected Voting Method:{' '}
              <strong className="text-[#C2510A]">
                {modeMeta.optionLabel}: {wf.selectedTitle}
              </strong>{' '}
              (<span className="font-bold text-emerald-700">{wf.statusLabel}</span>) —{' '}
              {wf.activeWorkflowTitle}: {wf.activeWorkflowExplanation}
            </p>
          </div>
        </div>

        {onConfigureMode && (
          <button
            type="button"
            onClick={onConfigureMode}
            className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5 shrink-0 self-start"
          >
            <Sliders className="w-3.5 h-3.5 text-[#F36B14]" />
            <span>{configureLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
};

interface WorkflowPreviewCardProps {
  votingAuthMode?: VotingAuthMode | string | null;
  className?: string;
}

export const WorkflowPreviewCard: React.FC<WorkflowPreviewCardProps> = ({
  votingAuthMode,
  className = '',
}) => {
  const wf = getExclusiveRegistrationWorkflowConfig(votingAuthMode);

  return (
    <div
      className={`rounded-xl border border-[#F36B14]/30 bg-white p-3.5 sm:p-4 space-y-3 text-xs ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[#111111]/10">
        <div className="flex items-start gap-2 min-w-0">
          <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A] block">
              Selected Voting Method · Exclusive Registration Workflow
            </span>
            <p className="font-extrabold text-[#111111] text-xs sm:text-sm">
              {wf.selectedTitle} — <span className="text-emerald-700">{wf.statusLabel}</span>
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-extrabold uppercase tracking-wider shrink-0 self-start sm:self-center">
          Registration Workflow Activated
        </span>
      </div>

      <div className="space-y-1">
        <p className="text-xs font-bold text-[#111111]">{wf.activeWorkflowTitle}</p>
        <p className="text-[11px] text-[#111111]/75 leading-relaxed">
          {wf.activeWorkflowExplanation}
        </p>
      </div>

      <div className="pt-2 border-t border-[#111111]/10 space-y-1.5">
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#111111]/60 block">
          Other Voting Methods (Automatically Deactivated)
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {wf.inactiveMethods.map((item) => (
            <div
              key={item.mode}
              className="rounded-lg bg-[#111111]/[0.03] border border-[#111111]/10 px-3 py-2 flex items-center justify-between gap-2"
            >
              <span className="text-[11px] font-semibold text-[#111111]/75 truncate">
                {item.title}
              </span>
              <span className="px-2 py-0.5 rounded bg-[#111111]/10 text-[#111111]/70 text-[10px] font-extrabold uppercase shrink-0">
                {item.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
