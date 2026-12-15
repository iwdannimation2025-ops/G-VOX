import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Eye,
  EyeOff,
  AlertTriangle,
  Radio,
  X,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { Election } from '../../types';
import { getVotingModeMeta } from '../../utils/votingModeUtils';

export interface SituationRoomVerifiedSession {
  situationRoomToken: string;
  expiresAt: string;
  inactivityTimeoutMs: number;
  serverTime: string;
  electionId: string;
}

interface SituationRoomAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVerified: (session: SituationRoomVerifiedSession) => void;
  authToken: string;
  adminName: string;
  adminEmail: string;
  adminRoleLabel: string;
  election: Election | null | undefined;
  reauthReason?: string | null;
}

export const SituationRoomAuthModal: React.FC<SituationRoomAuthModalProps> = ({
  isOpen,
  onClose,
  onVerified,
  authToken,
  adminName,
  adminEmail,
  adminRoleLabel,
  election,
  reauthReason,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(null);
  const [lockedSecondsRemaining, setLockedSecondsRemaining] = useState<number>(0);

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPassword('');
      setShowPassword(false);
      setErrorMsg(null);
      setAttemptsRemaining(null);
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || lockedSecondsRemaining <= 0) return;
    const id = window.setInterval(() => {
      setLockedSecondsRemaining((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [isOpen, lockedSecondsRemaining]);

  if (!isOpen) return null;

  const targetElectionId = String(election?.id || election?._id || '');
  const modeMeta = getVotingModeMeta(election?.votingAuthMode);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockedSecondsRemaining > 0) return;

    const candidatePassword = password;
    if (!candidatePassword) {
      setErrorMsg('Please enter your current administrator account password.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const response = await fetch('/api/situation-room/verify-access', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          password: candidatePassword,
          electionId: targetElectionId,
        }),
      });

      const data = await response.json().catch(() => ({}));
      setPassword(''); // Clear password immediately after dispatch

      if (!response.ok || !data.success) {
        if (response.status === 429 || data.locked) {
          setLockedSecondsRemaining(Number(data.retryAfterSeconds || 900));
          setAttemptsRemaining(0);
        } else if (typeof data.attemptsRemaining === 'number') {
          setAttemptsRemaining(data.attemptsRemaining);
        }
        setErrorMsg(data.message || 'Password verification failed. Access denied.');
        return;
      }

      onVerified({
        situationRoomToken: String(data.situationRoomToken || ''),
        expiresAt: String(data.expiresAt || ''),
        inactivityTimeoutMs: Number(data.inactivityTimeoutMs || 20 * 60 * 1000),
        serverTime: String(data.serverTime || new Date().toISOString()),
        electionId: String(data.electionId || targetElectionId),
      });
    } catch {
      setPassword('');
      setErrorMsg('Unable to contact verification service. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatLockCountdown = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  return (
    <div
      className="fixed inset-0 z-[9995] bg-[#111111]/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sr-auth-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-[#F36B14]/30 rounded-2xl shadow-[0_24px_64px_-12px_rgba(17,17,17,0.35)] overflow-hidden">
        {/* Top Header */}
        <div className="px-6 py-5 bg-[#FFF1E6] border-b border-[#F36B14]/20 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#F36B14] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Radio className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="sr-auth-modal-title"
                className="text-base sm:text-lg font-extrabold text-[#111111] leading-snug"
              >
                Live Election Situation Room
              </h2>
              <p className="text-xs font-semibold text-[#C2510A] mt-0.5">
                Administrator Password Verification Required
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setPassword('');
              onClose();
            }}
            className="w-9 h-9 rounded-xl border border-[#111111]/10 bg-white text-[#111111]/70 hover:text-[#111111] hover:border-[#F36B14] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            aria-label="Close security verification modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {reauthReason && (
            <div className="rounded-xl bg-amber-50 border border-amber-300/80 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span className="font-semibold leading-relaxed">{reauthReason}</span>
            </div>
          )}

          {/* Account & Election Identity Card */}
          <div className="rounded-xl border border-[#111111]/10 bg-[#FFFBF7] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-[#111111]/8">
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#111111]/55">
                  Authenticated Administrator
                </span>
                <span className="block font-extrabold text-[#111111] text-sm truncate mt-0.5">
                  {adminName || 'Administrator'}
                </span>
                {adminEmail && (
                  <span className="block font-mono text-[11px] text-[#111111]/70 truncate">
                    {adminEmail}
                  </span>
                )}
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#FFF1E6] border border-[#F36B14]/25 text-[#C2510A] text-[11px] font-extrabold uppercase tracking-wider shrink-0">
                {adminRoleLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#111111]/55">
                  Target Election
                </span>
                <span
                  className="block font-bold text-[#111111] truncate mt-0.5"
                  title={election?.title}
                >
                  {election?.title || 'Active Election'}
                </span>
              </div>
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#111111]/55">
                  Voting Method &amp; Status
                </span>
                <span className="block font-bold text-[#111111] truncate mt-0.5">
                  {modeMeta.shortLabel} · {String(election?.status || 'active').toUpperCase()}
                </span>
              </div>
            </div>
          </div>

          {/* Password Verification Field */}
          <div className="space-y-1.5">
            <label
              htmlFor="sr-admin-password"
              className="block text-xs font-extrabold uppercase tracking-wider text-[#111111]"
            >
              Confirm Current Account Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none">
                <Lock className="w-4 h-4 text-[#F36B14]" />
              </div>
              <input
                ref={inputRef}
                id="sr-admin-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSubmitting || lockedSecondsRemaining > 0}
                autoComplete="current-password"
                placeholder="Enter your administrator password"
                className="w-full h-11 pl-10 pr-11 rounded-xl border border-[#111111]/20 bg-white text-sm font-semibold text-[#111111] placeholder:text-[#111111]/40 focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20 disabled:bg-[#111111]/5"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                disabled={isSubmitting || lockedSecondsRemaining > 0}
                className="absolute inset-y-0 right-2 px-2 flex items-center justify-center text-[#111111]/60 hover:text-[#F36B14] cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Lockout or Auth Error Message */}
          {(errorMsg || lockedSecondsRemaining > 0) && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-900 space-y-1"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="font-bold leading-relaxed">
                  {errorMsg ||
                    'Situation Room access temporarily locked due to repeated failed verification attempts.'}
                </div>
              </div>
              {lockedSecondsRemaining > 0 ? (
                <p className="font-mono text-[11px] font-extrabold text-rose-700 pl-6 tabular-nums">
                  Lockout remaining: {formatLockCountdown(lockedSecondsRemaining)}
                </p>
              ) : (
                attemptsRemaining !== null && (
                  <p className="text-[11px] font-semibold text-rose-700 pl-6 tabular-nums">
                    Remaining attempts before temporary lockout: {attemptsRemaining}
                  </p>
                )
              )}
            </div>
          )}

          {/* Security Notice */}
          <div className="rounded-xl bg-[#111111]/[0.03] border border-[#111111]/10 px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-[#111111]/75">
            <ShieldCheck className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
            <span>
              Verification is processed securely on the server, rate-limited against brute-force
              attempts, and permanently recorded in the electoral audit log. Entered passwords are
              never stored or logged.
            </span>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#111111]/10">
            <button
              type="button"
              onClick={() => {
                setPassword('');
                onClose();
              }}
              disabled={isSubmitting}
              className="admin-cmd-btn admin-cmd-btn-surface h-10 px-5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || lockedSecondsRemaining > 0 || !password}
              className="admin-cmd-btn admin-cmd-btn-orange h-10 px-5 text-xs font-extrabold gap-2 text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Verifying...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Verify &amp; Enter</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
