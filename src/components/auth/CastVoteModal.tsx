import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useVoting } from '../../context/VotingContext';
import { GlassAuthModalFrame } from './GlassAuthModalFrame';
import {
  getVotingModeMeta,
  isScratchCardMode as checkScratchCardMode,
  isScratchCardOnlyMode,
} from '../../utils/votingModeUtils';
import {
  isValidVoterPinInput,
  sanitizeVoterPinInput,
} from '../../utils/votingCodeUtils';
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
  Ticket,
  Phone,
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
  const {
    election,
    isElectionClosed: contextIsClosed,
    loginVoter,
    loginWithScratchCard,
  } = useVoting();

  const votingAuthMode = election?.votingAuthMode || 'registered_voters';
  const isScratchCardMode = checkScratchCardMode(votingAuthMode);
  const isScratchOnlyMode = isScratchCardOnlyMode(votingAuthMode);
  const modeMeta = getVotingModeMeta(votingAuthMode);

  const voterIdInputRef = useRef<HTMLInputElement | null>(null);
  const scratchPhoneInputRef = useRef<HTMLInputElement | null>(null);
  const scratchSerialInputRef = useRef<HTMLInputElement | null>(null);

  const [voterId, setVoterId] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [voterIdTouched, setVoterIdTouched] = useState(false);
  const [pinTouched, setPinTouched] = useState(false);

  const [scratchPhone, setScratchPhone] = useState('');
  const [scratchPhoneTouched, setScratchPhoneTouched] = useState(false);
  const [scratchSerial, setScratchSerial] = useState('');
  const [scratchSerialTouched, setScratchSerialTouched] = useState(false);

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

  // Reset transient feedback & auto-focus appropriate input whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setVoterIdTouched(false);
    setPinTouched(false);
    setScratchPhoneTouched(false);
    setScratchSerialTouched(false);
    setShowPin(false);
    setIsSubmitting(false);

    const focusTimer = window.setTimeout(() => {
      if (isScratchOnlyMode) {
        scratchSerialInputRef.current?.focus();
      } else if (isScratchCardMode) {
        scratchPhoneInputRef.current?.focus();
      } else {
        voterIdInputRef.current?.focus();
      }
    }, 80);

    return () => window.clearTimeout(focusTimer);
  }, [isOpen, isScratchCardMode, isScratchOnlyMode]);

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

    if (isNoSchedule) {
      return {
        isVotingOpen: false,
        badgeLabel: !hasConfiguredElection ? 'NO ELECTION CONFIGURED' : 'SCHEDULE NOT CONFIGURED',
        helperText: !hasConfiguredElection
          ? 'No election is currently configured.'
          : 'Voting schedule has not been configured yet.',
        blockedMessage: !hasConfiguredElection
          ? 'There is currently no configured election in the system. Balloting is closed.'
          : 'Voting schedule has not been configured yet. Balloting remains closed until an Administrator sets the voting dates.',
        state: 'upcoming' as const,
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
        isValidStart
          ? `Opens ${formatWatDateTime(election?.startDate)}`
          : 'No active voting schedule is open.',
      blockedMessage:
        isValidStart
          ? `Election has not opened yet. Polls open on ${formatWatDateTime(election?.startDate)}.`
          : 'Voting is not yet open. Please return once the official voting schedule begins.',
      state: 'upcoming' as const,
    };
  }, [election, contextIsClosed, now]);

  const cleanVoterId = voterId.trim();
  const isVoterIdValid = cleanVoterId.length > 0;
  const isPinComplete = isValidVoterPinInput(pin);
  const isPinIncomplete = pin.length > 0 && !isPinComplete;
  const canSubmitRegistered =
    electionStatus.isVotingOpen &&
    isVoterIdValid &&
    isPinComplete &&
    !isSubmitting &&
    !isLocked;

  const cleanScratchPhone = scratchPhone.trim();
  const isScratchPhoneValid = isScratchOnlyMode || cleanScratchPhone.replace(/\D/g, '').length >= 10;
  const cleanScratchSerial = scratchSerial.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const isScratchFormatValid =
    cleanScratchSerial.startsWith('GVOX') && cleanScratchSerial.length >= 10;
  const canSubmitScratchCard =
    electionStatus.isVotingOpen &&
    isScratchPhoneValid &&
    cleanScratchSerial.length >= 6 &&
    !isSubmitting;

  const handleSubmitScratchCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setScratchPhoneTouched(true);
    setScratchSerialTouched(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!electionStatus.isVotingOpen) {
      setErrorMsg(electionStatus.blockedMessage || 'Voting is not currently open.');
      return;
    }

    if (!isScratchOnlyMode && !isScratchPhoneValid) {
      setErrorMsg('Please enter your registered mobile phone number.');
      scratchPhoneInputRef.current?.focus();
      return;
    }

    if (!cleanScratchSerial) {
      setErrorMsg('Please enter your G-VOX Scratch Card serial number.');
      scratchSerialInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await loginWithScratchCard(
        cleanScratchSerial,
        election?.id,
        isScratchOnlyMode ? undefined : cleanScratchPhone
      );
      if (res.success) {
        setSuccessMsg(res.message || 'Scratch card verified. Opening your official ballot...');
        setErrorMsg(null);
        setScratchPhone('');
        setScratchSerial('');
        window.setTimeout(() => {
          onSuccess();
          onClose();
        }, 320);
      } else {
        setIsSubmitting(false);
        setErrorMsg(
          res.message ||
            (isScratchOnlyMode
              ? 'Invalid or already used G-VOX scratch card serial number.'
              : 'Invalid phone number or scratch card serial number.')
        );
      }
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMsg(
        err?.message || 'Unable to verify scratch card right now. Please check your connection.'
      );
    }
  };

  const handleSubmitRegisteredVoter = async (e: React.FormEvent) => {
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
      setErrorMsg('Enter your G-VOX Voting Access Code (e.g. GVOX-K7M9-XP4Q).');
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
            'Maximum access code attempts reached. Please contact your electoral administrator or polling unit officer.'
          );
        } else {
          setErrorMsg(
            `${res.message || 'Invalid Voter ID or Voting Access Code.'} (${nextAttempts} attempt${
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
      eyebrow={
        isScratchOnlyMode
          ? 'VOTE WITH SCRATCH CARD'
          : isScratchCardMode
          ? 'VOTE WITH SCRATCH CARD AND PHONE NUMBER'
          : 'VOTE AS A REGISTERED VOTER'
      }
      title="Cast Your Vote"
      subtitle={
        isScratchOnlyMode
          ? 'Enter your G-VOX Scratch Card serial number to access your anonymous ballot.'
          : isScratchCardMode
          ? 'Enter your registered phone number and G-VOX Scratch Card serial number to access your ballot.'
          : 'Enter your assigned Voter ID and G-VOX Voting Access Code (e.g. GVOX-K7M9-XP4Q) to securely access your ballot.'
      }
      badgeIcon={
        isScratchCardMode ? (
          <Ticket className="w-5 h-5 text-white" />
        ) : (
          <Vote className="w-5 h-5 text-white" />
        )
      }
      ariaLabelledBy="cast-vote-modal-title"
      ariaDescribedBy="cast-vote-modal-desc"
      closeAriaLabel="Close Cast Your Vote modal"
      footer={
        <div className="flex items-center justify-between gap-2 text-[11px] text-[#111111]/75 font-medium">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
            <span>
              {isScratchCardMode
                ? 'One Card · One Anonymous Vote'
                : 'Protected G-VOX Voter Session'}
            </span>
          </span>
          {isScratchCardMode ? (
            <span className="font-mono font-bold text-[#C2510A] bg-[#FFF1E6] border border-[#F36B14]/20 px-2.5 py-0.5 rounded-lg">
              {modeMeta.shortLabel}
            </span>
          ) : (
            <span className="font-mono font-bold text-[#C2510A] bg-[#FFF1E6] border border-[#F36B14]/20 px-2.5 py-0.5 rounded-lg tabular-nums">
              {attemptsRemaining} of {maxAttempts} attempts
            </span>
          )}
        </div>
      }
    >
      {/* Dynamic Election Status & Active Voting Mode Indicator */}
      <div
        className={`rounded-2xl border p-3.5 flex items-start gap-3 ${
          electionStatus.isVotingOpen
            ? 'bg-[#FFF1E6]/55 border-[#F36B14]/30'
            : 'bg-[#FFF1E6]/45 border-[#F36B14]/20'
        }`}
      >
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
            electionStatus.isVotingOpen
              ? 'bg-[#F36B14] text-white shadow-sm'
              : 'bg-white border border-[#F36B14]/25 text-[#C2510A]'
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
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#C2510A]">
              {electionStatus.badgeLabel}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#F36B14]/25 text-[10px] font-extrabold uppercase tracking-wider text-[#111111]">
              {isScratchCardMode ? (
                <>
                  <Ticket className="w-3 h-3 text-[#F36B14]" />
                  <span>{modeMeta.shortLabel}</span>
                </>
              ) : (
                <>
                  <User className="w-3 h-3 text-[#F36B14]" />
                  <span>Registered Voters</span>
                </>
              )}
            </span>
          </div>
          <p className="text-xs font-extrabold text-[#111111] truncate">
            {election?.title || 'G-VOX Active Election'}
          </p>
          <p className="text-[11px] font-medium text-[#111111]/70">
            {electionStatus.helperText}
          </p>
        </div>
      </div>

      {/* Blocked Access Notice if Election Not Open */}
      {!electionStatus.isVotingOpen && electionStatus.blockedMessage && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/40 text-xs font-semibold text-[#111111] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
          <span className="leading-relaxed">{electionStatus.blockedMessage}</span>
        </div>
      )}

      {/* Inline Authentication Error / Success Messages */}
      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/45 text-xs font-semibold text-[#111111] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
          <span className="leading-relaxed">{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-900 flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {isScratchCardMode ? (
        /* SCRATCH CARD VOTING ACCESS (ONLY SERIAL ON scratch_card_only; PHONE + SERIAL ON scratch_card_phone / legacy) */
        <form
          onSubmit={handleSubmitScratchCard}
          data-login-form="true"
          noValidate
          className="space-y-4"
        >
          {/* Field 1: Registered Phone Number (shown ONLY when phone binding is required) */}
          {!isScratchOnlyMode && (
            <motion.div
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-1.5"
            >
              <label
                htmlFor="cast-vote-scratch-phone"
                className="block text-xs font-extrabold uppercase tracking-wider text-[#111111]"
              >
                Registered Phone Number <span className="text-[#F36B14]">*</span>
              </label>
              <div className="glass-underline-field relative">
                <Phone className="glass-underline-icon w-4 h-4 text-[#F36B14] absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={scratchPhoneInputRef}
                  id="cast-vote-scratch-phone"
                  type="tel"
                  required
                  data-keep-case="true"
                  data-auth-input="true"
                  autoComplete="tel"
                  value={scratchPhone}
                  onChange={(e) => {
                    setScratchPhone(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  onBlur={() => setScratchPhoneTouched(true)}
                  disabled={isSubmitting || !electionStatus.isVotingOpen}
                  placeholder="e.g. 08031234567 or +2348031234567"
                  className="glass-orange-input w-full min-h-[46px] pl-8 pr-3 py-2.5 text-sm font-mono font-bold bg-transparent text-[#111111] placeholder:font-sans placeholder:font-medium placeholder:text-[#111111]/45 focus:outline-none disabled:opacity-45 disabled:cursor-not-allowed"
                />
              </div>
              {scratchPhoneTouched && !isScratchPhoneValid && electionStatus.isVotingOpen && (
                <p className="text-[11px] font-semibold text-[#C2510A]">
                  Enter the registered phone number linked to your G-VOX scratch card.
                </p>
              )}
            </motion.div>
          )}

          {/* Field 2: G-VOX Scratch Card Serial Number */}
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, delay: 0.09, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="cast-vote-scratch-serial"
                className="block text-xs font-extrabold uppercase tracking-wider text-[#111111]"
              >
                G-VOX Scratch Card Serial Number <span className="text-[#F36B14]">*</span>
              </label>
              <span className="text-[11px] font-mono font-bold text-[#C2510A]">
                Prefix: GVOX
              </span>
            </div>

            <div className="glass-underline-field relative">
              <Ticket className="glass-underline-icon w-4 h-4 text-[#F36B14] absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={scratchSerialInputRef}
                id="cast-vote-scratch-serial"
                type="text"
                required
                data-keep-case="true"
                data-auth-input="true"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={18}
                value={scratchSerial}
                onChange={(e) => {
                  const formatted = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
                  setScratchSerial(formatted);
                  if (errorMsg) setErrorMsg(null);
                }}
                onBlur={() => setScratchSerialTouched(true)}
                disabled={isSubmitting || !electionStatus.isVotingOpen}
                placeholder="e.g. GVOXAB4821K"
                className="glass-orange-input w-full min-h-[48px] pl-8 pr-3 py-2.5 text-base font-mono font-extrabold tracking-widest uppercase bg-transparent text-[#111111] placeholder:font-sans placeholder:tracking-normal placeholder:font-medium placeholder:normal-case placeholder:text-[#111111]/45 focus:outline-none disabled:opacity-45 disabled:cursor-not-allowed"
              />
            </div>

            {scratchSerialTouched && cleanScratchSerial.length === 0 && electionStatus.isVotingOpen ? (
              <p className="text-[11px] font-semibold text-[#C2510A]">
                Scratch card serial number is required to access your ballot.
              </p>
            ) : cleanScratchSerial.length > 0 && !isScratchFormatValid ? (
              <p className="text-[11px] font-semibold text-[#111111]/70">
                Enter your full serial code beginning with <span className="font-mono font-bold text-[#C2510A]">GVOX</span>.
              </p>
            ) : (
              <p className="text-[11px] font-medium text-[#111111]/65 leading-relaxed">
                {isScratchOnlyMode
                  ? 'No phone number is required. Each unused G-VOX scratch card authorizes exactly one anonymous ballot.'
                  : 'Your scratch card is paired to your registered phone number and authorizes one anonymous ballot.'}
              </p>
            )}
          </motion.div>

          <button
            id="btn-verify-scratch-card"
            type="submit"
            disabled={!canSubmitScratchCard}
            className="admin-cmd-btn admin-cmd-btn-primary w-full min-h-[50px] py-3.5 px-5 rounded-xl text-sm font-extrabold tracking-wide flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white" />
                <span>{isScratchOnlyMode ? 'VERIFYING CARD...' : 'VERIFYING CARD & PHONE...'}</span>
              </>
            ) : (
              <>
                <span>VERIFY &amp; CAST VOTE</span>
                <ArrowRight className="w-4 h-4 text-white" />
              </>
            )}
          </button>
        </form>
      ) : (
        /* OPTION B: REGISTERED VOTER CREDENTIALS FORM (PRESERVED EXACTLY) */
        <form
          onSubmit={handleSubmitRegisteredVoter}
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
              className="block text-xs font-extrabold uppercase tracking-wider text-[#111111]"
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
                className="glass-orange-input w-full min-h-[46px] pl-8 pr-3 py-2.5 text-sm font-bold bg-transparent text-[#111111] placeholder:text-[#111111]/45 placeholder:font-medium focus:outline-none disabled:opacity-45 disabled:cursor-not-allowed"
              />
            </div>
            {voterIdTouched && !isVoterIdValid && electionStatus.isVotingOpen && (
              <p className="text-[11px] font-semibold text-[#C2510A]">
                Voter ID is required to access your ballot.
              </p>
            )}
          </motion.div>

          {/* Field 2: G-VOX Voting Access Code */}
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="cast-vote-voter-pin"
                className="block text-xs font-extrabold uppercase tracking-wider text-[#111111]"
              >
                G-VOX Voting Access Code <span className="text-[#F36B14]">*</span>
              </label>
              <span className="text-[11px] font-mono font-bold tabular-nums text-[#C2510A]">
                e.g. GVOX-K7M9-XP4Q
              </span>
            </div>
            <div className="glass-underline-field relative">
              <KeyRound className="glass-underline-icon w-4 h-4 text-[#F36B14] absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="cast-vote-voter-pin"
                type={showPin ? 'text' : 'password'}
                required
                maxLength={14}
                data-keep-case="true"
                autoComplete="current-password"
                value={pin}
                onChange={(e) => {
                  setPin(sanitizeVoterPinInput(e.target.value));
                  if (errorMsg) setErrorMsg(null);
                }}
                onBlur={() => setPinTouched(true)}
                disabled={isSubmitting || isLocked || !electionStatus.isVotingOpen}
                placeholder="Enter GVOX-K7M9-XP4Q"
                className="glass-orange-input w-full min-h-[46px] pl-8 pr-11 py-2.5 text-sm font-mono font-bold tracking-widest bg-transparent text-[#111111] placeholder:font-sans placeholder:tracking-normal placeholder:font-medium placeholder:text-[#111111]/45 focus:outline-none disabled:opacity-45 disabled:cursor-not-allowed"
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                disabled={isSubmitting}
                className="btn-inline-toggle absolute right-1 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center text-[#111111]/60 hover:text-[#F36B14] cursor-pointer rounded-lg transition-colors"
                aria-label={showPin ? 'Hide voting access code' : 'Show voting access code'}
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {isPinIncomplete && (
              <p className="text-[11px] font-semibold text-[#C2510A]">
                Enter your full G-VOX Voting Access Code in the format GVOX-XXXX-XXXX (e.g. GVOX-K7M9-XP4Q).
              </p>
            )}
            {pinTouched && pin.length === 0 && electionStatus.isVotingOpen && (
              <p className="text-[11px] font-semibold text-[#C2510A]">
                G-VOX Voting Access Code is required.
              </p>
            )}
          </motion.div>

          {/* Primary Submit CTA */}
          <button
            id="btn-cast-vote-submit"
            type="submit"
            disabled={!canSubmitRegistered}
            className="admin-cmd-btn admin-cmd-btn-primary w-full min-h-[50px] py-3.5 px-5 rounded-xl text-sm font-extrabold tracking-wide flex items-center justify-center gap-2"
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
      )}
    </GlassAuthModalFrame>
  );
};
