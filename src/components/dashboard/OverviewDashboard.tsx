import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { useVoting } from '../../context/VotingContext';
import { HowItWorksModal } from './HowItWorksModal';
import { AdminModalFrame } from '../admin/AdminModalFrame';
import { HeroBannerStage, BannerCtaButton } from '../common/HeroBannerStage';
import { formatWatDateOnly, formatWatTimeOnly } from '../../utils/watTime';
import {
  getVotingModeMeta,
  getExclusiveRegistrationWorkflowConfig,
  isScratchCardMode,
} from '../../utils/votingModeUtils';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  ChevronRight,
  Clock,
  KeyRound,
  Lock,
  Radio,
  ShieldCheck,
  Ticket,
  UserCheck,
  Users,
  Vote,
} from 'lucide-react';
import type { AppView } from '../common/Header';

interface OverviewDashboardProps {
  onNavigate: (view: AppView) => void;
  onOpenCastVote: () => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  onNavigate,
  onOpenCastVote,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const {
    election,
    isElectionClosed: contextIsClosed,
    activeHeroBanners,
    staffRegistrationEnabled,
    communityDelegateRegistrationEnabled,
  } = useVoting();

  const [now, setNow] = useState(() => Date.now());
  const [showHowItWorksModal, setShowHowItWorksModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  // Real-time 1-second clock for accurate election schedule status & countdown
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Determine real dynamic election status strictly from configured election dates & status
  const hasConfiguredElection = Boolean(election && (election.id || election._id));
  const hasConfiguredSchedule = Boolean(
    hasConfiguredElection && election.startDate && election.endDate
  );
  const startMs = election?.startDate ? new Date(election.startDate).getTime() : 0;
  const endMs = election?.endDate ? new Date(election.endDate).getTime() : 0;

  const isValidStart = Number.isFinite(startMs) && startMs > 0;
  const isValidEnd = Number.isFinite(endMs) && endMs > 0;

  const isNoSchedule = !hasConfiguredSchedule || !isValidStart || !isValidEnd || election?.status === 'draft';
  const isPollClosed =
    !isNoSchedule &&
    (contextIsClosed || election?.status === 'closed' || (isValidEnd && now >= endMs));
  const isPollUpcoming =
    !isNoSchedule &&
    !isPollClosed &&
    (election?.status === 'upcoming' || (isValidStart && now < startMs));
  const isPollPaused =
    !isNoSchedule && !isPollClosed && !isPollUpcoming && election?.status === 'paused';
  const isVotingOpen = !isNoSchedule && !isPollClosed && !isPollUpcoming && !isPollPaused;

  const diffSecs = isValidEnd && !isPollClosed ? Math.max(0, Math.floor((endMs - now) / 1000)) : 0;
  const days = Math.floor(diffSecs / 86400);
  const hours = Math.floor((diffSecs % 86400) / 3600);
  const minutes = Math.floor((diffSecs % 3600) / 60);
  const seconds = diffSecs % 60;

  const statusBadgeText = !hasConfiguredElection
    ? 'NO ELECTION CONFIGURED'
    : isNoSchedule
    ? 'SCHEDULE NOT CONFIGURED'
    : isPollClosed
    ? 'POLL CLOSED'
    : isPollUpcoming
    ? 'UPCOMING'
    : isPollPaused
    ? 'VOTING PAUSED'
    : 'VOTING OPEN';

  const formatWatDate = formatWatDateOnly;
  const formatWatTime = formatWatTimeOnly;

  const scheduleCardContent = (
    <div className="rounded-2xl bg-[#111111]/45 backdrop-blur-md text-white border border-white/25 shadow-[0_24px_60px_-15px_rgba(17,17,17,0.58)] overflow-hidden">
      {/* Signature G-VOX Broadcast Top Accent */}
      <div
        className="h-1 w-full bg-gradient-to-r from-[#F36B14] via-[#FFF1E6]/85 to-[#F36B14]"
        aria-hidden="true"
      />

      {/* Transparent Glass Schedule Header */}
      <div className="px-5 sm:px-6 py-4 bg-[#111111]/30 border-b border-white/15 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#FFF1E6]">
            Election Schedule · WAT (UTC+1)
          </p>
          <p className="text-sm sm:text-base font-extrabold text-white truncate mt-0.5">
            {!hasConfiguredElection ? 'No Election Configured' : election?.title}
          </p>
          {hasConfiguredElection && (
            <p className="text-[11px] font-semibold text-[#FFF1E6]/90 inline-flex items-center gap-1.5 mt-1">
              {isScratchCardMode(election?.votingAuthMode) ? (
                <>
                  <Ticket className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                  <span>Auth Mode: {getVotingModeMeta(election?.votingAuthMode).shortLabel}</span>
                </>
              ) : (
                <>
                  <UserCheck className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                  <span>Auth Mode: {getVotingModeMeta(election?.votingAuthMode).shortLabel}</span>
                </>
              )}
            </p>
          )}
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-extrabold uppercase tracking-wider shrink-0 ${
            isPollClosed
              ? 'bg-[#111111]/75 text-white border border-white/25'
              : isVotingOpen
              ? 'bg-[#F36B14] text-white'
              : 'bg-white/15 text-[#FFF1E6] border border-white/25'
          }`}
        >
          {isVotingOpen && (
            <span
              className={`w-1.5 h-1.5 rounded-full bg-white ${
                shouldReduceMotion ? '' : 'animate-pulse'
              }`}
              aria-hidden="true"
            />
          )}
          <span>{statusBadgeText}</span>
        </span>
      </div>

      {/* Transparent Glass Schedule Body */}
      <div className="p-5 sm:p-6 space-y-4">
        {isNoSchedule ? (
          <div className="rounded-xl bg-white/[0.07] border border-white/15 p-5 text-center space-y-2">
            <Calendar className="w-6 h-6 text-[#F36B14] mx-auto" />
            <p className="text-base font-extrabold text-white">
              {!hasConfiguredElection ? 'No Election Currently Configured' : 'Schedule Not Configured'}
            </p>
            <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
              {!hasConfiguredElection
                ? 'There is currently no active election in the system. Election dates and voter registration will appear once an election is started.'
                : 'Voting and registration dates have not been configured yet. Both voter registration and balloting remain closed until the schedule is published.'}
            </p>
          </div>
        ) : (
          <>
            {/* Dynamic Election Status Banner */}
            {isPollClosed ? (
              <div className="rounded-xl bg-[#111111]/55 border border-[#F36B14]/70 p-5 text-center space-y-1.5">
                <div className="inline-flex items-center justify-center gap-2">
                  <Lock className="w-5 h-5 text-[#F36B14]" />
                  <h2 className="text-xl sm:text-2xl font-extrabold tracking-wide uppercase text-white">
                    POLL CLOSED
                  </h2>
                </div>
                <p className="text-xs sm:text-sm text-[#FFF1E6]/90 leading-relaxed">
                  Voting for this election has officially closed. Thank you for participating.
                </p>
              </div>
            ) : isPollUpcoming ? (
              <div className="rounded-xl bg-[#111111]/45 border border-white/20 p-4 space-y-1">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#FFF1E6]">
                  Upcoming Election
                </p>
                <p className="text-sm font-semibold text-white leading-relaxed">
                  Voting has not opened yet. Polls open on {formatWatDate(election?.startDate)} at {formatWatTime(election?.startDate)}.
                </p>
              </div>
            ) : isPollPaused ? (
              <div className="rounded-xl bg-[#111111]/45 border border-white/20 p-4 space-y-1">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#FFF1E6]">
                  Voting Temporarily Paused
                </p>
                <p className="text-sm font-semibold text-white leading-relaxed">
                  Electoral administration has paused active balloting.
                </p>
              </div>
            ) : (
              <div className="rounded-xl bg-[#111111]/45 border border-white/20 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#FFF1E6]">
                    Voting Open · Closes In
                  </p>
                  <p className="text-[11px] font-medium text-white/75">
                    Auto-locks at close
                  </p>
                </div>
                <div className="grid grid-cols-4 divide-x divide-white/15 rounded-lg bg-white/[0.06] border border-white/15 overflow-hidden">
                  {[
                    { label: 'Days', value: String(days).padStart(2, '0'), highlight: false },
                    { label: 'Hrs', value: String(hours).padStart(2, '0'), highlight: false },
                    { label: 'Min', value: String(minutes).padStart(2, '0'), highlight: false },
                    { label: 'Sec', value: String(seconds).padStart(2, '0'), highlight: true },
                  ].map((unit) => (
                    <div
                      key={unit.label}
                      className={`py-2.5 px-1 text-center ${
                        unit.highlight ? 'bg-[#F36B14]/25' : ''
                      }`}
                    >
                      <p className="font-mono text-lg sm:text-xl font-extrabold text-white tabular-nums leading-none">
                        {unit.value}
                      </p>
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#FFF1E6]/85 mt-1">
                        {unit.label}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Unified Opening & Closing Schedule Strip in WAT (UTC+1) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 rounded-xl bg-white/[0.06] border border-white/15 divide-y sm:divide-y-0 sm:divide-x divide-white/15 overflow-hidden">
              <div className="p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FFF1E6]/90">
                  <Calendar className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                  <span>Opening Schedule</span>
                </div>
                <p className="text-sm font-extrabold text-white">
                  {formatWatDate(election?.startDate)}
                </p>
                <p className="text-xs font-mono font-bold text-[#FFF1E6] flex items-center gap-1.5 tabular-nums">
                  <Clock className="w-3 h-3 text-[#F36B14] shrink-0" />
                  <span>{formatWatTime(election?.startDate)}</span>
                </p>
              </div>

              <div className="p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FFF1E6]/90">
                  <Calendar className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                  <span>Closing Schedule</span>
                </div>
                <p className="text-sm font-extrabold text-white">
                  {formatWatDate(election?.endDate)}
                </p>
                <p className="text-xs font-mono font-bold text-[#FFF1E6] flex items-center gap-1.5 tabular-nums">
                  <Clock className="w-3 h-3 text-[#F36B14] shrink-0" />
                  <span>{formatWatTime(election?.endDate)}</span>
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="w-full bg-white text-[#111111]">
      {/* ================================================================
          MAIN FULL-WIDTH ANIMATED HERO BANNER (SHARED CENTRAL BANNER SYSTEM)
      ================================================================ */}
      <HeroBannerStage
        banners={activeHeroBanners}
        variant="home"
        pausedExternally={showHowItWorksModal || showScheduleModal}
      >
        {({ currentBanner }) => {
          const headlineText =
            currentBanner?.title?.trim() ||
            election?.title ||
            'Your Vote. Your Voice. Your Future.';
          const descriptionText =
            currentBanner?.description?.trim() ||
            'G-VOX is a modern digital election platform designed to make elections accessible, efficient, transparent, and easy to participate in—empowering trusted institutional democracy.';

          const customLabel = currentBanner?.buttonLabel?.trim() || '';
          const customDest = currentBanner?.buttonDestination?.trim() || '';
          const isDuplicateDefaultCta =
            (customDest === 'cast-vote' && customLabel.toUpperCase() === 'CAST YOUR VOTE') ||
            (customDest === 'how-it-works' && customLabel.toUpperCase() === 'HOW IT WORKS');
          const showCustomCta = Boolean(customLabel && customDest && !isDuplicateDefaultCta);

          return (
            <div
              id="home-hero-section"
              className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-16 lg:py-20"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-10 lg:gap-12 items-center">
                {/* Left Zone: Brand Tagline, Dynamic Banner Headline/Copy & Action Buttons */}
                <div className="lg:col-span-7 space-y-4 sm:space-y-6">
                  {/* Brand Tagline & Dynamic Election Status Eyebrow */}
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.14em] sm:tracking-[0.16em]">
                    <span className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-white text-[#F36B14] shadow-xs">
                      {isPollClosed ? (
                        <Lock className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                      ) : isVotingOpen ? (
                        <Radio className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                      )}
                      <span>{statusBadgeText}</span>
                    </span>
                    <span className="text-[#FFF1E6] tracking-[0.16em] hidden sm:inline">
                      G-VOX · EVERY VOICE. ONE FUTURE.
                    </span>
                  </div>

                  {/* Animated Headline & Optional Banner Copy */}
                  <div className="space-y-2.5 sm:space-y-4">
                    <div className="min-h-[3.5rem] sm:min-h-[7.5rem] lg:min-h-[8.5rem] flex items-center">
                      <AnimatePresence mode="wait">
                        <motion.h1
                          key={`${currentBanner?.id || 'default'}-${headlineText}`}
                          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
                          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                          className="text-[clamp(1.7rem,4.4vw,3.7rem)] font-extrabold text-white tracking-tight leading-[1.1] sm:leading-[1.08] text-balance max-w-2xl drop-shadow-[0_2px_12px_rgba(0,0,0,0.28)]"
                        >
                          {headlineText}
                        </motion.h1>
                      </AnimatePresence>
                    </div>

                    <AnimatePresence mode="wait">
                      <motion.p
                        key={`${currentBanner?.id || 'default-desc'}-${descriptionText}`}
                        initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                        className="text-sm sm:text-lg text-white/95 leading-relaxed max-w-xl font-normal line-clamp-3 sm:line-clamp-none drop-shadow-[0_1px_6px_rgba(0,0,0,0.25)]"
                      >
                        {descriptionText}
                      </motion.p>
                    </AnimatePresence>
                  </div>

                  {/* Action Buttons (HOW IT WORKS, CAST YOUR VOTE + Optional Dynamic Banner CTA) */}
                  <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3.5 pt-1 sm:pt-2">
                    <button
                      type="button"
                      id="btn-banner-cast-vote"
                      onClick={onOpenCastVote}
                      className="sm:order-2 w-full sm:w-auto min-h-[46px] group px-6 py-3.5 sm:py-4 rounded-xl bg-[#F36B14]/75 sm:bg-[#F36B14]/45 hover:bg-[#F36B14]/80 active:bg-[#D95A0B]/90 backdrop-blur-md text-white border border-[#FFF1E6]/80 hover:border-white font-extrabold text-sm tracking-wide inline-flex items-center justify-center gap-2.5 shadow-[0_14px_34px_-10px_rgba(243,107,20,0.65)] hover:shadow-[0_18px_40px_-10px_rgba(243,107,20,0.85)] cursor-pointer whitespace-nowrap transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      <Vote className="w-4 h-4 text-[#FFF1E6] group-hover:text-white transition-colors shrink-0" />
                      <span>CAST YOUR VOTE</span>
                      <ArrowRight className="w-4 h-4 text-[#FFF1E6] group-hover:text-white group-hover:translate-x-0.5 transition-all duration-200 shrink-0" />
                    </button>

                    <button
                      type="button"
                      id="btn-banner-how-it-works"
                      onClick={() => setShowHowItWorksModal(true)}
                      className="sm:order-1 w-full sm:w-auto min-h-[46px] group px-6 py-3 sm:py-4 rounded-xl bg-white/[0.12] hover:bg-white/[0.22] active:bg-white/[0.28] backdrop-blur-md text-white border border-white/40 hover:border-white/75 font-extrabold text-sm tracking-wide inline-flex items-center justify-center gap-2.5 shadow-[0_12px_30px_-10px_rgba(17,17,17,0.45)] cursor-pointer whitespace-nowrap transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                    >
                      <BookOpen className="w-4 h-4 text-[#FFF1E6] group-hover:text-white transition-colors shrink-0" />
                      <span>HOW IT WORKS</span>
                    </button>

                    {showCustomCta && (
                      <BannerCtaButton
                        label={customLabel}
                        destination={customDest}
                        onOpenCastVote={onOpenCastVote}
                        onOpenHowItWorks={() => setShowHowItWorksModal(true)}
                        onNavigate={onNavigate}
                        className="sm:order-3 w-full sm:w-auto min-h-[46px] px-5 py-3 sm:py-4 rounded-xl bg-[#111111]/45 hover:bg-[#111111]/60 backdrop-blur-md text-white border border-white/40 hover:border-white/75 font-extrabold text-sm tracking-wide inline-flex items-center justify-center gap-2 shadow-[0_12px_30px_-10px_rgba(17,17,17,0.45)] cursor-pointer whitespace-nowrap transition-all duration-200"
                      />
                    )}
                  </div>
                </div>

                {/* Right Zone (Tablet & Desktop): Full Frosted-Glass Schedule & Countdown */}
                <div className="hidden md:block lg:col-span-5">
                  {scheduleCardContent}
                </div>
              </div>
            </div>
          );
        }}
      </HeroBannerStage>

      {/* ================================================================
          COMMUNITY DELEGATE & REGISTRATION CHANNEL BAR (DYNAMIC TO SETTINGS)
      ================================================================ */}
      {!staffRegistrationEnabled && !communityDelegateRegistrationEnabled ? (
        <section
          className="bg-[#FFF1E6] border-b border-[#F36B14]/25 px-4 py-3.5"
          aria-label="Registration Status Notice"
        >
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2.5 text-[#111111]">
              <Lock className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span className="font-bold">
                All new voter registrations are temporarily suspended by the Election Administrator.
              </span>
            </div>
            <span className="text-[11px] font-semibold text-[#C2510A]">
              Already registered voters can proceed to Cast Your Vote.
            </span>
          </div>
        </section>
      ) : (() => {
        const wf = getExclusiveRegistrationWorkflowConfig(election?.votingAuthMode);
        if (!wf.allowTeamLeadPortal && !wf.allowDelegateSelfRegistrationInvitations) {
          return (
            <section
              className="bg-[#FFF1E6]/70 border-b border-[#F36B14]/20 px-4 sm:px-6 lg:px-8 py-4"
              aria-label="Scratch Card Voting Registration Status"
            >
              <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#F36B14] text-white flex items-center justify-center shrink-0 shadow-xs">
                    <Ticket className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm sm:text-base font-extrabold text-[#111111]">
                        {wf.selectedTitle}
                      </h2>
                      <span className="px-2 py-0.5 rounded-md bg-white border border-[#F36B14]/30 text-[#C2510A] text-[10px] font-extrabold uppercase tracking-wider">
                        {wf.statusLabel}
                      </span>
                    </div>
                    <p className="text-xs text-[#111111]/75 mt-0.5">
                      {wf.activeWorkflowExplanation}
                    </p>
                  </div>
                </div>
              </div>
            </section>
          );
        }

        if (!communityDelegateRegistrationEnabled) return null;

        return (
          <section
            className="bg-[#FFF1E6]/70 border-b border-[#F36B14]/20 px-4 sm:px-6 lg:px-8 py-4"
            aria-label="Community Delegate Registration Portal"
          >
            <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#F36B14] text-white flex items-center justify-center shrink-0 shadow-xs">
                  {wf.allowTeamLeadScratchCards ? (
                    <Ticket className="w-5 h-5" />
                  ) : (
                    <Users className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm sm:text-base font-extrabold text-[#111111]">
                      {wf.allowTeamLeadScratchCards
                        ? 'Team Lead Scratch Card Allocation Portal'
                        : 'Community Delegate Registration'}
                    </h2>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-[#F36B14]/30 text-[#C2510A] text-[10px] font-extrabold uppercase tracking-wider">
                      Channel Active
                    </span>
                    {!staffRegistrationEnabled && wf.allowOfficeVoterRegistration && (
                      <span className="px-2 py-0.5 rounded-md bg-[#111111] text-white text-[10px] font-bold">
                        Community Only Mode
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#111111]/75 mt-0.5">
                    {wf.allowTeamLeadScratchCards
                      ? 'Authorized Electoral Team Leads sign in to submit delegate lists and request phone-linked scratch cards.'
                      : 'Received an approved SMS invitation code (GOV-...)? Self-register now, or sign in as an Electoral Team Lead to submit community delegates.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                {wf.allowDelegateSelfRegistrationInvitations && (
                  <button
                    type="button"
                    id="btn-overview-delegate-self-register"
                    onClick={() => {
                      onNavigate('delegate_register');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="min-h-[42px] px-4 py-2.5 rounded-xl bg-[#F36B14] hover:bg-[#D95A0B] text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>Self-Register with Code</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}

                {wf.allowTeamLeadPortal && (
                  <button
                    type="button"
                    id="btn-overview-team-lead-portal"
                    onClick={() => {
                      onNavigate('team_lead_portal');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="min-h-[42px] px-4 py-2.5 rounded-xl bg-[#111111] hover:bg-[#222222] text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
                    <span>Team Lead Portal</span>
                  </button>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {/* ================================================================
          MOBILE APP QUICK ACTION HUB & SCHEDULE SUMMARY (< 768px only)
      ================================================================ */}
      <section className="md:hidden px-4 py-4 bg-white space-y-3" aria-label="Mobile Quick Actions">
        {/* Clickable Schedule & Live Countdown Tile */}
        <button
          type="button"
          onClick={() => setShowScheduleModal(true)}
          className="w-full text-left rounded-2xl bg-[#FFF1E6] border border-[#F36B14]/30 p-3.5 shadow-2xs active:scale-[0.99] transition flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#F36B14] text-white flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                  {statusBadgeText}
                </span>
                <span className="text-[10px] text-[#111111]/45">·</span>
                <span className="text-[10px] font-mono font-bold text-[#111111]/70">WAT</span>
              </div>
              <p className="text-sm font-extrabold text-[#111111] truncate mt-0.5">
                {isVotingOpen
                  ? `Closes in ${days > 0 ? `${days}d ` : ''}${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`
                  : isNoSchedule
                  ? 'No Active Voting Schedule'
                  : isPollClosed
                  ? 'Voting Poll Closed'
                  : 'View Election Schedule'}
              </p>
              <p className="text-[11px] font-semibold text-[#111111]/70 truncate">
                Mode: {getVotingModeMeta(election?.votingAuthMode).shortLabel} · Tap for schedule
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#F36B14] shrink-0" />
        </button>

        {/* Quick App Tiles Grid */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('results')}
            className="text-left rounded-2xl bg-white border border-[#F36B14]/25 p-3.5 shadow-2xs active:scale-[0.98] transition flex flex-col justify-between gap-2 min-h-[84px] cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/20 flex items-center justify-center text-[#F36B14]">
                <BarChart3 className="w-4 h-4" />
              </div>
              <ChevronRight className="w-4 h-4 text-[#F36B14]" />
            </div>
            <div>
              <span className="text-xs font-extrabold text-[#111111] block">Live Results</span>
              <span className="text-[10px] font-medium text-[#111111]/65 block truncate">
                Real-time vote tally
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setShowHowItWorksModal(true)}
            className="text-left rounded-2xl bg-white border border-[#F36B14]/25 p-3.5 shadow-2xs active:scale-[0.98] transition flex flex-col justify-between gap-2 min-h-[84px] cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/20 flex items-center justify-center text-[#F36B14]">
                <BookOpen className="w-4 h-4" />
              </div>
              <ChevronRight className="w-4 h-4 text-[#F36B14]" />
            </div>
            <div>
              <span className="text-xs font-extrabold text-[#111111] block">Voting Guide</span>
              <span className="text-[10px] font-medium text-[#111111]/65 block truncate">
                Steps &amp; rules
              </span>
            </div>
          </button>
        </div>
      </section>

      {/* Mobile Full Schedule & Countdown Modal */}
      {showScheduleModal && (
        <AdminModalFrame
          onClose={() => setShowScheduleModal(false)}
          title="Election Schedule & Countdown"
          subtitle={election?.organization || 'G-VOX Electoral Commission'}
          icon={<Calendar className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="md"
          bodyClassName="p-4 sm:p-5 bg-[#111111]"
        >
          {scheduleCardContent}
        </AdminModalFrame>
      )}

      {/* Interactive How It Works Walkthrough Modal */}
      <HowItWorksModal
        isOpen={showHowItWorksModal}
        onClose={() => setShowHowItWorksModal(false)}
        onStartVoting={() => {
          setShowHowItWorksModal(false);
          onOpenCastVote();
        }}
      />
    </div>
  );
};

