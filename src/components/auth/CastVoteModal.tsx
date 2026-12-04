import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useVoting } from '../../context/VotingContext';
import { GlassAuthModalFrame } from './GlassAuthModalFrame';
import {
  User,
  KeyRound,
  Eye,
  EyeOff,
  ArrowRight,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Vote,
  Clock,
  Lock,
  Radio,
  ShieldCheck,
} from 'lucide-react';

interface CastVoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const WAT_TIMEZONE = 'Africa/Lagos';

function formatWatDateTime(iso?: string): string {
  if (!iso) return 'Not scheduled';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not scheduled';
  const datePart = new Intl.DateTimeFormat('en-NG', {
    timeZone: WAT_TIMEZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
  const timePart = new Intl.DateTimeFormat('en-NG', {
    timeZone: WAT_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return `${datePart} · ${timePart} WAT`;
}

export const CastVoteModal: React.FC<CastVoteModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const { election, isElectionClosed: contextIsClosed, loginVoter } = useVoting();

  const voterIdInputRef = useRef<HTMLInputElement | null>(null);

  const [voterId, setVoterId] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [voterIdTouched, setVoterIdTouched] = useState(false);
  const [pinTouched, setPinTouched] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const maxAttempts = Number(election?.maxLoginAttempts ?? 3);
  const [attemptsRemaining, setAttemptsRemaining] = useState<number>(maxAttempts);
  const [isLocked, setIsLocked] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Sync maxAttempts when election configuration changes
  useEffect(() => {
    setAttemptsRemaining(Number(election?.maxLoginAttempts ?? 3));
  }, [election?.maxLoginAttempts]);

  // Reset transient feedback & auto-focus Voter ID whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setVoterIdTouched(false);
    setPinTouched(false);
    setShowPin(false);
    setIsSubmitting(false);

    const focusTimer = window.setTimeout(() => {
      voterIdInputRef.current?.focus();
    }, 80);

    return () => window.clearTimeout(focusTimer);
  }, [isOpen]);

  // 1-second clock tick while modal is open for accurate WAT status
  useEffect(() => {
    if (!isOpen) return;
    setNow(Date.now());
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  // Close on Escape key (disabled while authenticating)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  // Real dynamic election status derived from backend election config & WAT timestamps
  const electionStatus = useMemo(() => {
    const hasConfiguredSchedule = Boolean(
      election && election.id && (election.startDate || election.endDate)
    );
    const startMs = election?.startDate ? new Date(election.startDate).getTime() : 0;
    const endMs = election?.endDate ? new Date(election.endDate).getTime() : 0;

    const isValidStart = Number.isFinite(startMs) && startMs > 0;
    const isValidEnd = Number.isFinite(endMs) && endMs > 0;

    const isNoSchedule = !hasConfiguredSchedule || election?.status === 'draft';
    const isPollClosed =
      !isNoSchedule &&
      (contextIsClosed || election?.status === 'closed' || (isValidEnd && now >= endMs));
    const isPollUpcoming =
      !isNoSchedule &&
      !isPollClosed &&
      (election?.status === 'upcoming' || (isValidStart && now < startMs));
    const isPollPaused =
      !isNoSchedule && !isPollClosed && !isPollUpcoming && election?.status === 'paused';
    const isVotingOpen =
      !isNoSchedule &&
      !isPollClosed &&
      !isPollUpcoming &&
      !isPollPaused &&
      election?.status === 'active';

    if (isVotingOpen) {
      return {
        isVotingOpen: true,
        badgeLabel: 'VOTING IS OPEN',
        helperText: isValidEnd
          ? `Polls close ${formatWatDateTime(election?.endDate)}`
          : 'Balloting is currently active.',
        blockedMessage: null,
        state: 'open' as const,
      };
    }

    if (isPollClosed) {
      return {
        isVotingOpen: false,
        badgeLabel: 'POLL CLOSED',
        helperText: isValidEnd
          ? `Closed ${formatWatDateTime(election?.endDate)}`
          : 'Voting for this election has closed.',
        blockedMessage:
          'Voting is currently closed. Voter ballot authentication is disabled because polls have ended.',
        state: 'closed' as const,
      };
    }

    if (isPollPaused) {
      return {
        isVotingOpen: false,
        badgeLabel: 'VOTING PAUSED',
        helperText: 'Temporarily suspended by electoral administration.',
        blockedMessage:
          'Voting is temporarily paused by the Electoral Commission. Please try again once polls resume.',
        state: 'paused' as const,
      };
    }

    return {
      isVotingOpen: false,
      badgeLabel: 'ELECTION NOT YET OPEN',
      helperText:
        !isNoSchedule && isValidStart
          ? `Opens ${formatWatDateTime(election?.startDate)}`
          : 'No active voting schedule is open.',
      blockedMessage:
        !isNoSchedule && isValidStart
          ? `Election has not opened yet. Polls open on ${formatWatDateTime(election?.startDate)}.`
          : 'Voting is not yet open. Please return once the official voting schedule begins.',
      state: 'upcoming' as const,
    };
  }, [election, contextIsClosed, now]);

  const cleanVoterId = voterId.trim();
  const isVoterIdValid = cleanVoterId.length > 0;
  const isPinComplete = /^\d{6}$/.test(pin);
  const isPinIncomplete = pin.length > 0 && pin.length < 6;
  const canSubmit =
    electionStatus.isVotingOpen &&
    isVoterIdValid &&
    isPinComplete &&
    !isSubmitting &&
    !isLocked;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setVoterIdTouched(true);
    setPinTouched(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!electionStatus.isVotingOpen) {
      setErrorMsg(electionStatus.blockedMessage || 'Voting is not currently open.');
      return;
    }

    if (!isVoterIdValid) {
      setErrorMsg('Please enter your assigned Voter ID.');
      voterIdInputRef.current?.focus();
      return;
    }

    if (!isPinComplete) {
      setErrorMsg('Please enter all 6 numeric digits of your Voting PIN.');
      return;
    }

    if (isLocked) {
      setErrorMsg(
        'Access temporarily locked after consecutive failed attempts. Please contact your polling officer.'
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await loginVoter(cleanVoterId, pin);

      if (res.success) {
        setSuccessMsg('Identity verified. Opening your official ballot...');
        setAttemptsRemaining(maxAttempts);
        setErrorMsg(null);
        window.setTimeout(() => {
          onSuccess();
          onClose();
        }, 320);
      } else {
        setIsSubmitting(false);
        const nextAttempts = Math.max(0, attemptsRemaining - 1);
        setAttemptsRemaining(nextAttempts);

        if (nextAttempts <= 0) {
          setIsLocked(true);
          setErrorMsg(
            'Maximum PIN attempts reached. Please contact your electoral administrator or polling unit officer.'
          );
        } else {
          setErrorMsg(
            `${res.message || 'Invalid Voter ID or 6-digit PIN.'} (${nextAttempts} attempt${
              nextAttempts === 1 ? '' : 's'
            } remaining)`
          );
        }
      }
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMsg(
        err?.message || 'Unable to verify credentials right now. Please check your connection.'
      );
    }
  };

  return (
    <GlassAuthModalFrame
      isOpen={isOpen}
      onClose={onClose}
      closeDisabled={isSubmitting}
      eyebrow="SECURE VOTING ACCESS"
      title="Cast Your Vote"
      subtitle="Enter your voter credentials to securely access your ballot."
      badgeIcon={<Vote className="w-4 h-4 text-[#FFF1E6]" />}
      ariaLabelledBy="cast-vote-modal-title"
      ariaDescribedBy="cast-vote-modal-desc"
      closeAriaLabel="Close Cast Your Vote modal"
      footer={
        <div className="flex items-center justify-between gap-2 text-[11px] text-white/75 font-medium">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
            <span>Protected G-VOX Voter Session</span>
          </span>
          <span className="font-mono font-bold text-[#FFF1E6] tabular-nums">
            {attemptsRemaining} of {maxAttempts} attempts
          </span>
        </div>
      }
    >

              {/* Dynamic Frosted-Glass Election Status Indicator */}
              <div
                className={`rounded-2xl border p-3.5 flex items-start gap-3 bg-transparent ${
                  electionStatus.isVotingOpen
                    ? 'border-[#F36B14]'
                    : 'border-[#F36B14]/60'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    electionStatus.isVotingOpen
                      ? 'bg-[#F36B14] text-white shadow-[0_0_20px_rgba(243,107,20,0.55)]'
                      : 'bg-white/10 border border-white/20 text-[#FFF1E6]'
                  }`}
                >
                  {electionStatus.state === 'open' ? (
                    <Radio className="w-4 h-4" />
                  ) : electionStatus.state === 'closed' ? (
                    <Lock className="w-4 h-4" />
                  ) : (
                    <Clock className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#F36B14]">
                      {electionStatus.badgeLabel}
                    </span>
                    {electionStatus.isVotingOpen && !shouldReduceMotion && (
                      <motion.span
                        animate={{ opacity: [0.45, 1, 0.45] }}
                        transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                        className="w-2 h-2 rounded-full bg-[#F36B14] shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p className="text-xs font-bold text-white truncate">
                    {election?.title || 'G-VOX Active Election'}
                  </p>
                  <p className="text-[11px] font-medium text-white/70">
                    {electionStatus.helperText}
                  </p>
                </div>
              </div>

              {/* Blocked Access Notice if Election Not Open */}
              {!electionStatus.isVotingOpen && electionStatus.blockedMessage && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-[#F36B14]/15 border border-[#F36B14]/65 backdrop-blur-xs text-xs font-semibold text-white flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{electionStatus.blockedMessage}</span>
                </div>
              )}

              {/* Inline Authentication Error / Success Messages */}
              {errorMsg && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-[#F36B14]/20 border border-[#F36B14]/75 backdrop-blur-xs text-xs font-semibold text-white flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-[#FFF1E6] shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="p-3.5 rounded-xl bg-[#F36B14]/25 border border-[#FFF1E6]/50 backdrop-blur-xs text-xs font-bold text-white flex items-center gap-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#FFF1E6] shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              {/* Voter Credentials Form (Strictly 2 Required Fields) */}
              <form
                onSubmit={handleSubmit}
                data-login-form="true"
                noValidate
                className="space-y-4"
              >
                {/* Field 1: Voter ID */}
                <motion.div
                  initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.34, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-1.5"
                >
                  <label
                    htmlFor="cast-vote-voter-id"
                    className="block text-xs font-extrabold text-[#FFF1E6] tracking-wide"
                  >
                    Voter ID <span className="text-[#F36B14]">*</span>
                  </label>
                  <div className="glass-underline-field relative">
                    <User className="glass-underline-icon w-4 h-4 text-[#F36B14] absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={voterIdInputRef}
                      id="cast-vote-voter-id"
                      type="text"
                      required
                      data-keep-case="true"
                      autoComplete="username"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={voterId}
                      onChange={(e) => {
                        setVoterId(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      onBlur={() => setVoterIdTouched(true)}
                      disabled={isSubmitting || isLocked || !electionStatus.isVotingOpen}
                      placeholder="Enter your Voter ID"
                      className="glass-orange-input w-full min-h-[46px] pl-8 pr-3 py-2.5 text-sm font-bold bg-transparent text-[#F36B14] placeholder:text-[#F36B14]/60 placeholder:font-medium focus:outline-none disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                  </div>
                  {voterIdTouched && !isVoterIdValid && electionStatus.isVotingOpen && (
                    <p className="text-[11px] font-semibold text-[#FFF1E6]">
                      Voter ID is required to access your ballot.
                    </p>
                  )}
                </motion.div>

                {/* Field 2: 6-Digit Voting PIN */}
                <motion.div
                  initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.34, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="cast-vote-voter-pin"
                      className="block text-xs font-extrabold text-[#FFF1E6] tracking-wide"
                    >
                      6-Digit Voting PIN <span className="text-[#F36B14]">*</span>
                    </label>
                    <span className="text-[11px] font-mono font-bold tabular-nums text-[#F36B14]">
                      {pin.length}/6
                    </span>
                  </div>
                  <div className="glass-underline-field relative">
                    <KeyRound className="glass-underline-icon w-4 h-4 text-[#F36B14] absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="cast-vote-voter-pin"
                      type={showPin ? 'text' : 'password'}
                      required
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      data-keep-case="true"
                      autoComplete="current-password"
                      value={pin}
                      onChange={(e) => {
                        const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
                        setPin(digitsOnly);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      onBlur={() => setPinTouched(true)}
                      disabled={isSubmitting || isLocked || !electionStatus.isVotingOpen}
                      placeholder="Enter your 6-digit PIN"
                      className="glass-orange-input w-full min-h-[46px] pl-8 pr-11 py-2.5 text-sm font-mono font-bold tracking-widest bg-transparent text-[#F36B14] placeholder:font-sans placeholder:tracking-normal placeholder:font-medium placeholder:text-[#F36B14]/60 focus:outline-none disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((prev) => !prev)}
                      disabled={isSubmitting}
                      className="btn-inline-toggle absolute right-1 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center text-white/70 hover:text-[#F36B14] cursor-pointer rounded-lg transition-colors"
                      aria-label={showPin ? 'Hide voting PIN' : 'Show voting PIN'}
                    >
                      {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Incomplete PIN Indicator */}
                  {isPinIncomplete && (
                    <p className="text-[11px] font-semibold text-[#FFF1E6]">
                      Incomplete PIN — enter all 6 numeric digits ({pin.length} of 6 entered).
                    </p>
                  )}
                  {pinTouched && pin.length === 0 && electionStatus.isVotingOpen && (
                    <p className="text-[11px] font-semibold text-[#FFF1E6]">
                      6-digit Voting PIN is required.
                    </p>
                  )}
                </motion.div>

                {/* Primary Submit CTA */}
                <button
                  id="btn-cast-vote-submit"
                  type="submit"
                  disabled={!canSubmit}
                  className="w-full min-h-[50px] py-3.5 px-5 rounded-xl bg-gradient-to-r from-[#F36B14] to-[#D95A0B] hover:from-[#F36B14] hover:to-[#F36B14] active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed border border-[#FFF1E6]/35 text-white font-extrabold text-sm tracking-wide shadow-[0_14px_34px_-8px_rgba(243,107,20,0.65)] flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>VERIFYING CREDENTIALS...</span>
                    </>
                  ) : (
                    <>
                      <span>ACCESS MY VOTE PORTAL</span>
                      <ArrowRight className="w-4 h-4 text-white" />
                    </>
                  )}
                </button>
              </form>

    </GlassAuthModalFrame>
  );
};
