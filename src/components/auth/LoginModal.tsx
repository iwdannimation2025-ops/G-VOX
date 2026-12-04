import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { useVoting } from '../../context/VotingContext';
import { GlassAuthModalFrame } from './GlassAuthModalFrame';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (role: 'admin' | 'staff') => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const { loginPersonnel } = useVoting();

  const accountIdInputRef = useRef<HTMLInputElement | null>(null);
  const successTimerRef = useRef<number | null>(null);

  const [accountId, setAccountId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Reset transient feedback, clear sensitive password buffer, and focus Account ID on open
  useEffect(() => {
    if (!isOpen) {
      setPassword('');
      setShowPassword(false);
      setErrorMsg(null);
      setSuccessMsg(null);
      setIsSubmitting(false);
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);
    setShowPassword(false);
    setIsSubmitting(false);

    const focusTimer = window.setTimeout(() => {
      accountIdInputRef.current?.focus();
    }, 90);

    return () => {
      window.clearTimeout(focusTimer);
    };
  }, [isOpen]);

  // Clean up pending redirect timer if unmounted
  useEffect(() => {
    return () => {
      if (successTimerRef.current !== null) {
        window.clearTimeout(successTimerRef.current);
      }
    };
  }, []);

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

  const handleClose = () => {
    if (isSubmitting) return;
    setPassword('');
    setErrorMsg(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedId = accountId.trim();
    if (!trimmedId || !password) {
      setErrorMsg('Please enter both your Account ID and password to continue.');
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);
    setIsSubmitting(true);

    try {
      // Pass raw password verbatim so casing/whitespace in passwords are never mutated
      const res = await loginPersonnel(trimmedId, password);

      if (res.success && (res.role === 'admin' || res.role === 'staff')) {
        const resolvedRole = res.role;
        setPassword('');
        setSuccessMsg(res.message || 'Credentials verified. Opening workspace...');
        successTimerRef.current = window.setTimeout(() => {
          setIsSubmitting(false);
          onSuccess(resolvedRole);
        }, 320);
        return;
      }

      setErrorMsg(
        res.message ||
          'Invalid Account ID or password. Please verify your credentials and try again.'
      );
      setIsSubmitting(false);
    } catch {
      setErrorMsg('Unable to complete authentication right now. Please try again.');
      setIsSubmitting(false);
    }
  };

  const canSubmit = Boolean(accountId.trim()) && Boolean(password) && !isSubmitting && !successMsg;

  return (
    <GlassAuthModalFrame
      isOpen={isOpen}
      onClose={handleClose}
      closeDisabled={isSubmitting}
      eyebrow="AUTHORIZED PERSONNEL ACCESS"
      title="Secure System Access"
      subtitle="Sign in to access your authorized election management workspace."
      badgeIcon={<ShieldCheck className="w-4 h-4 text-[#FFF1E6]" />}
      ariaLabelledBy="secure-system-access-title"
      ariaDescribedBy="secure-system-access-subtitle"
      closeAriaLabel="Close Secure System Access modal"
      footer={
        <div className="flex items-center justify-center gap-2">
          <span
            aria-hidden="true"
            className="w-1.5 h-1.5 rounded-full bg-[#F36B14] shrink-0"
          />
          <Lock aria-hidden="true" className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
          <p className="text-[11px] font-semibold text-white/75 text-center">
            Protected access for authorized election personnel only.
          </p>
        </div>
      }
    >

              {/* Feedback Banners */}
              <AnimatePresence mode="wait">
                {errorMsg && (
                  <motion.div
                    key="auth-error-banner"
                    initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16 }}
                    role="alert"
                    className="mb-5 p-3.5 rounded-xl bg-[#F36B14]/20 border border-[#F36B14]/75 backdrop-blur-xs flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 text-[#FFF1E6] shrink-0 mt-0.5" />
                    <p className="text-xs font-semibold text-white leading-relaxed">
                      {errorMsg}
                    </p>
                  </motion.div>
                )}

                {successMsg && (
                  <motion.div
                    key="auth-success-banner"
                    initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16 }}
                    role="status"
                    className="mb-5 p-3.5 rounded-xl bg-[#F36B14]/25 border border-[#FFF1E6]/50 backdrop-blur-xs flex items-center gap-2.5"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#FFF1E6] shrink-0" />
                    <p className="text-xs font-bold text-white leading-relaxed">
                      {successMsg}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Single Unified Authentication Form */}
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <motion.div
                  initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.34, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                >
                  <label
                    htmlFor="personnel-account-id"
                    className="block text-xs font-extrabold uppercase tracking-wider text-[#FFF1E6] mb-1.5"
                  >
                    Account ID
                  </label>
                  <div className="glass-underline-field relative">
                    <User
                      aria-hidden="true"
                      className="glass-underline-icon w-4 h-4 text-[#F36B14] absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      ref={accountIdInputRef}
                      id="personnel-account-id"
                      name="accountId"
                      type="text"
                      value={accountId}
                      onChange={(e) => {
                        setAccountId(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="Enter your username, email or ID"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      data-keep-case="true"
                      disabled={isSubmitting}
                      required
                      className="glass-orange-input w-full h-11 pl-8 pr-3 bg-transparent text-sm font-bold text-[#F36B14] placeholder:text-[#F36B14]/60 placeholder:font-medium focus:outline-none disabled:opacity-45"
                    />
                  </div>
                </motion.div>

                <motion.div
                  initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.34, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
                >
                  <label
                    htmlFor="personnel-password"
                    className="block text-xs font-extrabold uppercase tracking-wider text-[#FFF1E6] mb-1.5"
                  >
                    Password
                  </label>
                  <div className="glass-underline-field relative">
                    <Lock
                      aria-hidden="true"
                      className="glass-underline-icon w-4 h-4 text-[#F36B14] absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      id="personnel-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="Enter your secure password"
                      autoComplete="current-password"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      data-keep-case="true"
                      disabled={isSubmitting}
                      required
                      className="glass-orange-input w-full h-11 pl-8 pr-11 bg-transparent text-sm font-bold text-[#F36B14] placeholder:text-[#F36B14]/60 placeholder:font-medium focus:outline-none disabled:opacity-45"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      disabled={isSubmitting}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-white/70 hover:text-[#F36B14] hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </motion.div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className="w-full h-12 px-5 rounded-xl bg-gradient-to-r from-[#F36B14] to-[#D95A0B] hover:from-[#F36B14] hover:to-[#F36B14] active:scale-[0.985] border border-[#FFF1E6]/35 text-white text-sm font-extrabold tracking-wider uppercase flex items-center justify-center gap-2.5 shadow-[0_14px_34px_-8px_rgba(243,107,20,0.65)] transition-all duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>VERIFYING CREDENTIALS...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        <span>SECURE LOGIN</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </form>
    </GlassAuthModalFrame>
  );
};
