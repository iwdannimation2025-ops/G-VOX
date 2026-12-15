import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyRound,
  ShieldCheck,
  Smartphone,
  Camera,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  UserCheck,
  MapPin,
  Calendar,
  Mail,
  Lock,
  Printer,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Vote,
  Home,
  Clock,
  Building2,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { AdminModalFrame } from '../admin/AdminModalFrame';
import { ProfessionalCameraCapture } from '../camera/ProfessionalCameraCapture';
import { stopAllGlobalMediaStreams } from '../../utils/hardwareDetection';
import {
  formatGovVotingCode,
  getMaskedGovPinDisplay,
  isValidVoterPinInput,
  sanitizeVoterPinInput,
} from '../../utils/votingCodeUtils';
import { getExclusiveRegistrationWorkflowConfig } from '../../utils/votingModeUtils';
import { InactiveWorkflowBanner } from '../common/InactiveWorkflowBanner';

interface DelegateSelfRegistrationPageProps {
  initialCode?: string;
  onNavigateHome: () => void;
  onOpenTeamLeadPortal: () => void;
  onOpenCastVote: () => void;
}

interface ValidatedInvitation {
  delegateId: string;
  fullName: string;
  phone: string;
  maskedPhone: string;
  email?: string;
  department?: string;
  community: string;
  submissionReference: string;
  electionId: string;
  electionTitle: string;
  organization: string;
  expiresAt: string;
}

interface CompletedRegistration {
  voterId: string;
  pin: string;
  requiresApproval: boolean;
  electionTitle: string;
  community: string;
  fullName: string;
  phone: string;
  passportPhoto: string;
  message: string;
}

type RegistrationStep = 'code' | 'profile_photo' | 'completed';

export const DelegateSelfRegistrationPage: React.FC<DelegateSelfRegistrationPageProps> = ({
  initialCode = '',
  onNavigateHome,
  onOpenTeamLeadPortal,
  onOpenCastVote,
}) => {
  const {
    communityDelegateRegistrationEnabled,
    election,
    notifyCrudFeedback,
    refreshRegistrationSettings,
  } = useVoting();

  const workflowCfg = getExclusiveRegistrationWorkflowConfig(election?.votingAuthMode);
  const isWorkflowAllowed = workflowCfg.allowDelegateSelfRegistrationInvitations;

  const [step, setStep] = useState<RegistrationStep>('code');

  // Step 1: Code validation
  const [codeInput, setCodeInput] = useState(initialCode);
  const [validatingCode, setValidatingCode] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [invitation, setInvitation] = useState<ValidatedInvitation | null>(null);
  const [requireAdminApproval, setRequireAdminApproval] = useState(false);

  // Step 3: Profile, PIN & Photo
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState('Male');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [address, setAddress] = useState('');
  const [autoGeneratePin, setAutoGeneratePin] = useState(false);
  const [voterPin, setVoterPin] = useState('');
  const [confirmVoterPin, setConfirmVoterPin] = useState('');
  const [showPinField, setShowPinField] = useState(false);

  // Camera state
  const [passportPhoto, setPassportPhoto] = useState('');
  const [cameraDeviceUsed, setCameraDeviceUsed] = useState('');
  const [showCameraStudio, setShowCameraStudio] = useState(false);

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Step 4: Completion state
  const [completed, setCompleted] = useState<CompletedRegistration | null>(null);
  const [showCompletedPin, setShowCompletedPin] = useState(true);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);

  // Cleanup camera streams if page unmounts
  useEffect(() => {
    return () => {
      stopAllGlobalMediaStreams();
    };
  }, []);

  useEffect(() => {
    void refreshRegistrationSettings();
  }, [refreshRegistrationSettings]);

  const validateCodeValue = useCallback(
    async (rawCode: string) => {
      const cleaned = rawCode.trim().toUpperCase();
      if (!cleaned) {
        setCodeError('Please enter your unique delegate registration code (e.g. GOV-XXXXX-XXXXX).');
        return;
      }

      setValidatingCode(true);
      setCodeError(null);
      try {
        const res = await fetch('/api/delegate-register/validate-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: cleaned }),
        });
        const data = await res.json();
        if (!res.ok || !data?.success) {
          throw new Error(data?.message || 'Unable to validate delegate registration code.');
        }

        const inv: ValidatedInvitation = data.invitation;
        setCodeInput(cleaned);
        setInvitation(inv);
        setRequireAdminApproval(Boolean(data.requireAdminApproval));

        // Pre-fill profile fields from approved delegate record and proceed directly to registration form
        setFullName(inv.fullName || '');
        setEmail(inv.email || '');
        setDepartment(inv.department || inv.community || 'Community Delegate');
        setStep('profile_photo');
      } catch (err: any) {
        setCodeError(err?.message || 'Invalid or expired delegate registration code.');
      } finally {
        setValidatingCode(false);
      }
    },
    []
  );

  // Auto-validate if launched with ?code=...
  useEffect(() => {
    if (
      initialCode &&
      initialCode.trim() &&
      communityDelegateRegistrationEnabled &&
      isWorkflowAllowed
    ) {
      void validateCodeValue(initialCode);
    }
  }, [initialCode, communityDelegateRegistrationEnabled, isWorkflowAllowed, validateCodeValue]);

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!fullName.trim() || fullName.trim().length < 2) {
      setSubmitError('Please enter your full legal name.');
      return;
    }
    if (!dateOfBirth) {
      setSubmitError('Please enter your date of birth.');
      return;
    }

    // Age check >= 18
    const dob = new Date(dateOfBirth);
    if (Number.isNaN(dob.getTime())) {
      setSubmitError('Please provide a valid date of birth.');
      return;
    }
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
      age -= 1;
    }
    if (age < 18) {
      setSubmitError('Voter must be at least 18 years old to register.');
      return;
    }

    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setSubmitError('Please enter a valid email address or leave the email field empty.');
      return;
    }

    if (!autoGeneratePin) {
      if (!isValidVoterPinInput(voterPin)) {
        setSubmitError('Please enter a valid G-VOX Voting Access Code in the format GVOX-XXXX-XXXX (e.g. GVOX-K7M9-XP4Q) or select auto-generate.');
        return;
      }
      if (
        formatGovVotingCode(voterPin, 'VOTING_PIN') !==
        formatGovVotingCode(confirmVoterPin, 'VOTING_PIN')
      ) {
        setSubmitError('Voting Access Code and Confirm Access Code do not match.');
        return;
      }
    }

    if (!passportPhoto) {
      setSubmitError('Please capture or upload an official passport photograph before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/delegate-register/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: codeInput.trim().toUpperCase(),
          fullName: fullName.trim(),
          gender,
          dateOfBirth,
          email: email.trim().toLowerCase(),
          department: department.trim() || invitation?.community || 'Community Delegate',
          address: address.trim(),
          passportPhoto,
          cameraDeviceUsed: cameraDeviceUsed || 'Delegate Camera',
          voterPin: autoGeneratePin ? '' : formatGovVotingCode(voterPin.trim(), 'VOTING_PIN'),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || 'Failed to complete delegate registration.');
      }

      const completion: CompletedRegistration = {
        voterId: data.voterId,
        pin: data.pin,
        requiresApproval: Boolean(data.requiresApproval),
        electionTitle: data.electionTitle || invitation?.electionTitle || election.title,
        community: data.community || invitation?.community || 'Community Delegate',
        fullName: data.voter?.fullName || fullName.trim(),
        phone: invitation?.maskedPhone || invitation?.phone || '',
        passportPhoto,
        message: data.message,
      };
      setCompleted(completion);
      setStep('completed');
      notifyCrudFeedback('success', `Registration completed! Voter ID: ${data.voterId}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      const msg = err?.message || 'Unable to complete registration.';
      setSubmitError(msg);
      notifyCrudFeedback('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyText = async (text: string, type: 'id' | 'pin') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'id') {
        setCopiedId(true);
        setTimeout(() => setCopiedId(false), 2000);
      } else {
        setCopiedPin(true);
        setTimeout(() => setCopiedPin(false), 2000);
      }
    } catch {
      // Clipboard API may be restricted in non-HTTPS contexts
    }
  };

  if (!isWorkflowAllowed) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10 space-y-4">
        <InactiveWorkflowBanner
          votingAuthMode={election?.votingAuthMode}
          electionTitle={election?.title}
          processLabel="Community Delegate Self-Registration"
        />
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onNavigateHome}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#F36B14] hover:bg-[#D95A0B] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Home className="w-4 h-4" />
            <span>Return to Home</span>
          </button>
        </div>
      </div>
    );
  }

  if (!communityDelegateRegistrationEnabled) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10">
        <div className="bg-white border border-[#F36B14]/30 rounded-2xl p-6 sm:p-10 text-center space-y-5 shadow-md">
          <div className="w-16 h-16 rounded-2xl bg-[#FFF1E6] border border-[#F36B14]/30 flex items-center justify-center mx-auto text-[#F36B14]">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <span className="inline-block px-3 py-1 rounded-lg bg-[#111111] text-white text-[11px] font-extrabold uppercase tracking-wider">
              Channel Temporarily Suspended
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#111111]">
              Community Delegate Self-Registration Is Closed
            </h1>
            <p className="text-xs sm:text-sm text-[#111111]/75 max-w-lg mx-auto leading-relaxed">
              The Election Administrator has currently disabled Community Delegate Self-Registration for{' '}
              <strong>{election.organization}</strong>. Please check back later or contact an Electoral Staff officer.
            </p>
          </div>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onNavigateHome}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#F36B14] hover:bg-[#D95A0B] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Home className="w-4 h-4" />
              <span>Return to Home</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const stepsMeta = [
    { key: 'code', num: 1, label: 'Access Code' },
    { key: 'profile_photo', num: 2, label: 'Profile & Photo' },
    { key: 'completed', num: 3, label: 'Voter Slip' },
  ];
  const currentStepIdx = stepsMeta.findIndex((s) => s.key === step);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 sm:py-10 space-y-6">
      {/* Header Banner */}
      <div className="bg-[#111111] text-white rounded-2xl p-5 sm:p-7 border border-[#F36B14]/35 shadow-lg print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-[#F36B14] text-white text-[11px] font-extrabold uppercase tracking-wider">
                Community Delegate Registration
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-white/10 text-[#FFF1E6] text-[11px] font-semibold">
                {election.organization}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              Delegate Voter Self-Registration
            </h1>
            <p className="text-xs sm:text-sm text-white/80 max-w-2xl">
              Redeem your approved single-use SMS registration code, complete your voter profile, and capture your official voter photograph.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenTeamLeadPortal}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-bold cursor-pointer transition-colors"
            >
              Team Lead Portal
            </button>
            <button
              type="button"
              onClick={onNavigateHome}
              className="px-3 py-2 rounded-xl bg-white text-[#111111] hover:bg-[#FFF1E6] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Home className="w-3.5 h-3.5 text-[#F36B14]" />
              <span>Home</span>
            </button>
          </div>
        </div>

        {/* Stepper Bar */}
        <div className="mt-5 pt-4 border-t border-white/15 grid grid-cols-1 sm:grid-cols-3 gap-2">
          {stepsMeta.map((s, idx) => {
            const isDone = idx < currentStepIdx || step === 'completed';
            const isActive = s.key === step;
            return (
              <div
                key={s.key}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                  isActive
                    ? 'bg-[#F36B14] text-white border-[#F36B14]'
                    : isDone
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35'
                    : 'bg-white/5 text-white/60 border-white/10'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-black/25 flex items-center justify-center text-[11px] font-mono shrink-0">
                  {isDone && !isActive ? '✓' : s.num}
                </span>
                <span className="truncate">{s.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* STEP 1: ENTER REGISTRATION CODE */}
      {step === 'code' && (
        <div className="bg-white border border-[#F36B14]/25 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/30 flex items-center justify-center text-[#F36B14] shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#111111]">
                Step 1: Enter Your Delegate Registration Code
              </h2>
              <p className="text-xs sm:text-sm text-[#111111]/70 mt-0.5">
                Enter the unique single-use code sent via SMS after your Electoral Team Lead&apos;s delegate list was approved.
              </p>
              <p className="text-[11px] font-bold text-[#C2510A] mt-1">
                Note: Your GOV invitation code is strictly for voter registration — once completed, you will receive your Voter ID and official G-VOX Voting Access Code to cast your vote.
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void validateCodeValue(codeInput);
            }}
            className="space-y-4 max-w-lg"
          >
            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-[#111111]/80 mb-1.5">
                Delegate Registration Code *
              </label>
              <input
                type="text"
                data-keep-case="true"
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value.toUpperCase());
                  if (codeError) setCodeError(null);
                }}
                placeholder="GOV-XXXXX-XXXXX"
                className="w-full px-4 py-3 rounded-xl border-2 border-[#F36B14]/30 focus:border-[#F36B14] focus:outline-none font-mono text-base font-bold tracking-widest text-[#111111] bg-[#FFF1E6]/35"
                required
              />
            </div>

            {codeError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{codeError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={validatingCode}
              className="min-h-[46px] px-6 py-3 rounded-xl bg-[#F36B14] hover:bg-[#D95A0B] disabled:opacity-60 text-white font-extrabold text-sm inline-flex items-center gap-2 cursor-pointer shadow-sm transition-colors"
            >
              {validatingCode ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Validating Code...</span>
                </>
              ) : (
                <>
                  <span>Verify Registration Code</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      )}

      {/* STEP 2: PROFILE DETAILS, VOTING ACCESS CODE & OFFICIAL PHOTOGRAPH */}
      {step === 'profile_photo' && invitation && (
        <form
          onSubmit={handleCompleteRegistration}
          className="bg-white border border-[#F36B14]/25 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#F36B14]/15">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/30 flex items-center justify-center text-[#F36B14] shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-[#111111]">
                  Step 2: Complete Voter Profile &amp; Official Photograph
                </h2>
                <p className="text-xs sm:text-sm text-[#111111]/70">
                  Review your information, set a confidential G-VOX Voting Access Code, and capture your passport photograph.
                </p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-lg bg-[#FFF1E6] border border-[#F36B14]/30 text-[#C2510A] text-xs font-extrabold self-start">
              {invitation.community}
            </span>
          </div>

          {/* Election & Identity Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#111111] text-white text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span className="truncate font-semibold">{invitation.electionTitle}</span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <MapPin className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span className="truncate font-semibold">{invitation.community}</span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span className="font-mono font-bold">{invitation.maskedPhone} (Linked)</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Form Fields */}
            <div className="lg:col-span-7 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#111111]/80 mb-1">
                  Full Legal Name *
                </label>
                <input
                  type="text"
                  data-keep-case="true"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#F36B14]/30 focus:border-[#F36B14] focus:outline-none text-sm font-semibold"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#111111]/80 mb-1">
                    Gender *
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#F36B14]/30 focus:border-[#F36B14] focus:outline-none text-sm bg-white font-semibold"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#111111]/80 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#F36B14]" />
                      Date of Birth (18+) *
                    </span>
                  </label>
                  <input
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    max={new Date(new Date().setFullYear(new Date().getFullYear() - 18)).toISOString().split('T')[0]}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#F36B14]/30 focus:border-[#F36B14] focus:outline-none text-sm font-semibold"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#111111]/80 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-[#F36B14]" />
                      Email Address (Optional)
                    </span>
                  </label>
                  <input
                    type="email"
                    data-keep-case="true"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#F36B14]/30 focus:border-[#F36B14] focus:outline-none text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#111111]/80 mb-1">
                    Ward / Community / Department
                  </label>
                  <input
                    type="text"
                    data-keep-case="true"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#F36B14]/30 focus:border-[#F36B14] focus:outline-none text-sm font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#111111]/80 mb-1">
                  Residential Address (Optional)
                </label>
                <input
                  type="text"
                  data-keep-case="true"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street, Town / Ward, LGA"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#F36B14]/30 focus:border-[#F36B14] focus:outline-none text-sm"
                />
              </div>

              {/* G-VOX Voting Access Code Box */}
              <div className="p-4 rounded-xl bg-[#FFF1E6]/70 border border-[#F36B14]/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#F36B14]" />
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#111111]">
                      G-VOX Voting Access Code
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C2510A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoGeneratePin}
                      onChange={(e) => setAutoGeneratePin(e.target.checked)}
                      className="accent-[#F36B14]"
                    />
                    <span>Auto-generate code for me</span>
                  </label>
                </div>

                {!autoGeneratePin ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#111111]/75 mb-1">
                        Create G-VOX Voting Access Code (e.g. GVOX-K7M9-XP4Q) *
                      </label>
                      <div className="relative">
                        <input
                          type={showPinField ? 'text' : 'password'}
                          maxLength={14}
                          data-keep-case="true"
                          value={voterPin}
                          onChange={(e) => setVoterPin(sanitizeVoterPinInput(e.target.value))}
                          placeholder="e.g. GVOX-K7M9-XP4Q"
                          className="w-full px-3.5 py-2 rounded-xl border border-[#F36B14]/35 bg-white font-mono text-sm font-bold tracking-widest pr-9"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPinField((prev) => !prev)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#111111]/60 hover:text-[#F36B14] cursor-pointer"
                          aria-label={showPinField ? 'Hide Voting Access Code' : 'Show Voting Access Code'}
                        >
                          {showPinField ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#111111]/75 mb-1">
                        Confirm Voting Access Code *
                      </label>
                      <input
                        type={showPinField ? 'text' : 'password'}
                        maxLength={14}
                        data-keep-case="true"
                        value={confirmVoterPin}
                        onChange={(e) => setConfirmVoterPin(sanitizeVoterPinInput(e.target.value))}
                        placeholder="e.g. GVOX-K7M9-XP4Q"
                        className="w-full px-3.5 py-2 rounded-xl border border-[#F36B14]/35 bg-white font-mono text-sm font-bold tracking-widest"
                        required
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[#111111]/75">
                    A secure random G-VOX Voting Access Code in the format GVOX-XXXX-XXXX (e.g. GVOX-K7M9-XP4Q) will be generated and displayed on your official registration slip.
                  </p>
                )}
              </div>
            </div>

            {/* Right Column: Official Passport Photograph Capture */}
            <div className="lg:col-span-5">
              <div className="p-4 rounded-2xl bg-[#FFF1E6]/45 border border-[#F36B14]/30 space-y-4 h-full flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#111111]">
                      Official Voter Photograph *
                    </span>
                    {passportPhoto && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                        Captured
                      </span>
                    )}
                  </div>

                  <div className="aspect-[4/5] max-w-[240px] mx-auto rounded-2xl border-2 border-dashed border-[#F36B14]/45 bg-white overflow-hidden flex flex-col items-center justify-center text-center relative">
                    {passportPhoto ? (
                      <img
                        src={passportPhoto}
                        alt={fullName || 'Voter Passport Preview'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="p-5 space-y-2 text-[#111111]/60">
                        <Camera className="w-10 h-10 text-[#F36B14] mx-auto" />
                        <p className="text-xs font-bold text-[#111111]">No Photograph Yet</p>
                        <p className="text-[11px] leading-relaxed">
                          Use any front/rear phone camera, built-in webcam, external USB camera, or upload &amp; crop an existing passport photo.
                        </p>
                      </div>
                    )}
                  </div>

                  {cameraDeviceUsed && (
                    <p className="text-[11px] text-center font-semibold text-[#C2510A]">
                      Source: {cameraDeviceUsed}
                    </p>
                  )}
                </div>

                <div className="space-y-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCameraStudio(true)}
                    className="w-full min-h-[46px] px-4 py-3 rounded-xl bg-[#111111] hover:bg-[#222222] text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-colors"
                  >
                    <Camera className="w-4 h-4 text-[#F36B14]" />
                    <span>{passportPhoto ? 'Retake / Replace Photograph' : 'Open Camera & Upload Studio'}</span>
                  </button>

                  {requireAdminApproval && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5 flex items-start gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        Note: Self-registered accounts require final Election Administrator activation before casting a ballot.
                      </span>
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {submitError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="pt-2 border-t border-[#F36B14]/15 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setStep('code');
                setInvitation(null);
              }}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#111111]/20 text-[#111111] hover:bg-[#FFF1E6] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[46px] px-7 py-3 rounded-xl bg-[#F36B14] hover:bg-[#D95A0B] disabled:opacity-60 text-white font-extrabold text-sm inline-flex items-center gap-2 cursor-pointer shadow-md transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Completing Voter Registration...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Complete Voter Registration</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* STEP 4: OFFICIAL REGISTRATION SLIP & CONFIRMATION */}
      {step === 'completed' && completed && (
        <div className="bg-white border-2 border-[#F36B14]/35 rounded-2xl p-6 sm:p-8 shadow-md space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#F36B14]/20">
            <div className="flex items-start gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 border border-emerald-300 flex items-center justify-center text-emerald-700 shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <span className="inline-block px-2.5 py-0.5 rounded-md bg-[#FFF1E6] text-[#C2510A] text-[10px] font-extrabold uppercase tracking-wider">
                  Official Voter Registration Confirmation
                </span>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#111111] mt-1">
                  Registration Successful
                </h2>
                <p className="text-xs sm:text-sm text-[#111111]/75">{completed.message}</p>
              </div>
            </div>

            <span
              className={`self-start px-3 py-1.5 rounded-xl text-xs font-extrabold uppercase tracking-wider border ${
                completed.requiresApproval
                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                  : 'bg-emerald-100 text-emerald-900 border-emerald-300'
              }`}
            >
              {completed.requiresApproval ? 'Pending Admin Approval' : 'Active — Ready to Vote'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-4 flex flex-col items-center">
              <img
                src={completed.passportPhoto}
                alt={completed.fullName}
                className="w-40 h-48 object-cover rounded-2xl border-2 border-[#F36B14]/40 shadow-sm"
              />
              <p className="text-xs font-extrabold text-[#111111] mt-2.5 text-center">{completed.fullName}</p>
              <p className="text-[11px] font-semibold text-[#C2510A]">{completed.community}</p>
            </div>

            <div className="md:col-span-8 space-y-3.5">
              <div className="p-4 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/30 flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#C2510A] block">
                    Official Voter ID
                  </span>
                  <span className="font-mono text-2xl font-extrabold text-[#111111] tracking-wider">
                    {completed.voterId}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyText(completed.voterId, 'id')}
                  className="px-3 py-2 rounded-lg bg-white border border-[#F36B14]/30 text-xs font-bold text-[#111111] hover:bg-[#F36B14] hover:text-white inline-flex items-center gap-1.5 cursor-pointer print:hidden transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedId ? 'Copied' : 'Copy ID'}</span>
                </button>
              </div>

              <div className="p-4 rounded-xl bg-[#111111] text-white flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#FFF1E6]/80 block">
                    Official G-VOX Voting Access Code
                  </span>
                  <span className="font-mono text-xl sm:text-2xl font-extrabold tracking-[0.18em] text-[#F36B14]">
                    {showCompletedPin ? completed.pin : getMaskedGovPinDisplay()}
                  </span>
                </div>
                <div className="flex items-center gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => setShowCompletedPin((p) => !p)}
                    className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                    aria-label={showCompletedPin ? 'Hide Voting Access Code' : 'Show Voting Access Code'}
                  >
                    {showCompletedPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(completed.pin, 'pin')}
                    className="px-3 py-2 rounded-lg bg-[#F36B14] hover:bg-[#D95A0B] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedPin ? 'Copied' : 'Copy Code'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs p-3.5 rounded-xl bg-gray-50 border border-gray-200">
                <div>
                  <span className="text-[#111111]/60 font-bold uppercase text-[10px] block">Assigned Election</span>
                  <span className="font-bold text-[#111111]">{completed.electionTitle}</span>
                </div>
                <div>
                  <span className="text-[#111111]/60 font-bold uppercase text-[10px] block">Registration Channel</span>
                  <span className="font-bold text-[#C2510A]">Community Delegate Self-Registration</span>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#F36B14]/15 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#F36B14]/35 bg-white hover:bg-[#FFF1E6] text-[#111111] font-bold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Printer className="w-4 h-4 text-[#F36B14]" />
              <span>Print Voter Slip</span>
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onNavigateHome}
                className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#111111]/20 bg-white hover:bg-gray-50 text-[#111111] font-bold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <Home className="w-4 h-4" />
                <span>Home</span>
              </button>

              {!completed.requiresApproval && (
                <button
                  type="button"
                  onClick={onOpenCastVote}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#F36B14] hover:bg-[#D95A0B] text-white font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer shadow-sm transition-colors"
                >
                  <Vote className="w-4 h-4" />
                  <span>Proceed to Cast Vote</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reusable Universal Camera & Upload Studio Modal */}
      {showCameraStudio && (
        <AdminModalFrame
          zIndexClass="z-[60]"
          onClose={() => {
            stopAllGlobalMediaStreams();
            setShowCameraStudio(false);
          }}
          title="Official Voter Photo Capture"
          subtitle="Built-in Webcam · External USB Camera · Phone Camera · Upload & Crop"
          icon={<Camera className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="3xl"
          mobileFullScreen={true}
          bodyClassName="p-0"
        >
          <ProfessionalCameraCapture
            registrantName={fullName.trim() || invitation?.fullName || 'Delegate Voter'}
            registrantType="voter"
            hideHeader
            onCapture={(capturedPhotoUrl, meta) => {
              setPassportPhoto(capturedPhotoUrl);
              setCameraDeviceUsed(meta?.cameraName || 'Camera Capture');
              stopAllGlobalMediaStreams();
              setShowCameraStudio(false);
            }}
            onCancel={() => {
              stopAllGlobalMediaStreams();
              setShowCameraStudio(false);
            }}
          />
        </AdminModalFrame>
      )}
    </div>
  );
};
