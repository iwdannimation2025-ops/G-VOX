import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ShieldCheck,
  UserPlus,
  Users,
  Vote,
  X,
} from 'lucide-react';

interface HowItWorksModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartVoting: () => void;
}

interface VotingGuideStep {
  number: number;
  label: string;
  title: string;
  description: string;
  guidance: string;
  icon: React.ComponentType<{ className?: string }>;
}

const VOTING_STEPS: VotingGuideStep[] = [
  {
    number: 1,
    label: 'STEP 1 — REGISTER',
    title: 'Register to Vote',
    description:
      'Get registered and have your voter account created or activated by the authorized election administrator, according to the election rules.',
    guidance:
      'To participate in the election, you must be properly registered, verified, and listed as an eligible voter on the official roll.',
    icon: UserPlus,
  },
  {
    number: 2,
    label: 'STEP 2 — ACCESS YOUR VOTER PORTAL',
    title: 'Access Your Voter Portal',
    description:
      'Open the voter portal and sign in with your assigned login credentials to access your voting account.',
    guidance:
      'Use only your authorized Voter ID and assigned G-VOX Voting Access Code to unlock your secure ballot session.',
    icon: ShieldCheck,
  },
  {
    number: 3,
    label: 'STEP 3 — MEET YOUR CANDIDATES',
    title: 'Meet Your Candidates',
    description:
      'View the available electoral positions and review the candidates, their names, profiles and information to help you make your decision.',
    guidance:
      'Take time to review every contested position and familiarize yourself with each approved candidate before making your selections.',
    icon: Users,
  },
  {
    number: 4,
    label: 'STEP 4 — CAST YOUR VOTE',
    title: 'Cast Your Vote',
    description:
      'Select your preferred candidate for each available position. Follow the ballot instructions and make your choices carefully.',
    guidance:
      'Choose your preferred candidate directly inside the official ballot interface in accordance with the active election rules.',
    icon: Vote,
  },
  {
    number: 5,
    label: 'STEP 5 — REVIEW YOUR BALLOT',
    title: 'Review Your Selections',
    description:
      'Carefully review your selections before final submission. Make any permitted corrections before confirming.',
    guidance:
      'Confirm that the right candidate is selected for every position before proceeding, as submitted ballots are final.',
    icon: ClipboardCheck,
  },
  {
    number: 6,
    label: 'STEP 6 — SUBMIT YOUR VOTE',
    title: 'Submit Successfully',
    description:
      "Submit your ballot and wait for the system's confirmation that your vote has been recorded successfully.",
    guidance:
      'Please remain on the confirmation screen until the system displays your official confirmation message and receipt before leaving.',
    icon: CheckCircle2,
  },
];

export const HowItWorksModal: React.FC<HowItWorksModalProps> = ({
  isOpen,
  onClose,
  onStartVoting,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const [currentStep, setCurrentStep] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);

  useEffect(() => {
    if (!isOpen) return;
    setCurrentStep(0);
    setDirection(1);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' && currentStep < VOTING_STEPS.length - 1) {
        setDirection(1);
        setCurrentStep((prev) => prev + 1);
      } else if (e.key === 'ArrowLeft' && currentStep > 0) {
        setDirection(-1);
        setCurrentStep((prev) => prev - 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, currentStep, onClose]);

  const activeStep = VOTING_STEPS[currentStep];
  const StepIcon = activeStep.icon;
  const isFirstStep = currentStep === 0;
  const isFinalStep = currentStep === VOTING_STEPS.length - 1;
  const progressPercent = ((currentStep + 1) / VOTING_STEPS.length) * 100;

  const handleNext = () => {
    if (currentStep < VOTING_STEPS.length - 1) {
      setDirection(1);
      setCurrentStep((prev) => prev + 1);
    }
  };

  const handleBack = () => {
    if (currentStep > 0) {
      setDirection(-1);
      setCurrentStep((prev) => prev - 1);
    }
  };

  const handleStepSelect = (index: number) => {
    if (index === currentStep) return;
    setDirection(index > currentStep ? 1 : -1);
    setCurrentStep(index);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-[#111111]/70 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="how-it-works-modal-title"
        >
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-2xl max-h-[92dvh] sm:max-h-[calc(100dvh-2rem)] rounded-t-3xl sm:rounded-2xl bg-white border border-[#F36B14]/25 shadow-[0_28px_72px_-16px_rgba(17,17,17,0.52),0_12px_28px_-8px_rgba(243,107,20,0.24)] flex flex-col overflow-hidden text-[#111111]"
          >
            {/* Signature Top G-VOX Executive Crown Bar */}
            <div
              aria-hidden="true"
              className="h-[3px] w-full bg-gradient-to-r from-[#F36B14] via-[#F87A26] to-[#D95A0B] shrink-0"
            />

            {/* Fixed Executive-Dark Modal Title Bar */}
            <div className="shrink-0 bg-[#111111] text-white px-3.5 sm:px-5 py-3 sm:py-3.5 border-b border-white/12 flex items-center justify-between gap-2.5 sm:gap-4">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <div
                  aria-hidden="true"
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#F36B14] text-white border border-[#F87A26]/50 shadow-[0_4px_12px_-3px_rgba(243,107,20,0.5)] flex items-center justify-center shrink-0"
                >
                  <Vote className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#F36B14] truncate">
                    G-VOX Voter Walkthrough Guide
                  </p>
                  <h2
                    id="how-it-works-modal-title"
                    className="text-sm sm:text-base font-extrabold tracking-tight leading-snug text-white truncate"
                  >
                    How G-VOX Works
                  </h2>
                  <p className="text-[11px] font-medium text-white/75 truncate mt-0.5">
                    Your guide to a simple, secure and seamless voting experience.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                title="Close modal"
                aria-label="Close How G-VOX Works modal"
                className="admin-cmd-btn admin-cmd-btn-close-dark shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Step Progress Rail & Bar */}
            <div className="px-5 sm:px-7 pt-4 pb-3.5 bg-[#FFF1E6]/45 border-b border-[#F36B14]/15 shrink-0 space-y-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[#C2510A] uppercase tracking-wider">
                  {activeStep.label}
                </span>
                <span className="font-mono text-[#111111] tabular-nums">
                  Step {activeStep.number} of {VOTING_STEPS.length}
                </span>
              </div>

              {/* Continuous Progress Bar */}
              <div
                className="w-full h-1.5 bg-[#F36B14]/15 rounded-full overflow-hidden"
                role="progressbar"
                aria-valuenow={activeStep.number}
                aria-valuemin={1}
                aria-valuemax={VOTING_STEPS.length}
              >
                <div
                  className="h-full bg-gradient-to-r from-[#F36B14] to-[#D95A0B] rounded-full transition-all duration-300 ease-out"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {/* Numbered Step Indicators (Completed, Current, Upcoming) */}
              <div className="grid grid-cols-6 gap-1.5 sm:gap-2 pt-1">
                {VOTING_STEPS.map((step, index) => {
                  const isCompleted = index < currentStep;
                  const isCurrent = index === currentStep;
                  return (
                    <button
                      key={step.number}
                      type="button"
                      onClick={() => handleStepSelect(index)}
                      aria-label={`Go to Step ${step.number}: ${step.title}`}
                      aria-current={isCurrent ? 'step' : undefined}
                      className={`h-9 sm:h-10 rounded-xl border text-xs font-extrabold font-mono tabular-nums flex items-center justify-center gap-1 cursor-pointer transition-all ${
                        isCurrent
                          ? 'bg-[#F36B14] border-[#F36B14] text-white shadow-[0_6px_16px_-4px_rgba(243,107,20,0.45)]'
                          : isCompleted
                          ? 'bg-[#FFF1E6] border-[#F36B14]/40 text-[#C2510A] hover:bg-[#FFE8D4]'
                          : 'bg-white border-[#F36B14]/25 text-[#111111]/70 hover:border-[#F36B14] hover:text-[#111111]'
                      }`}
                    >
                      {isCompleted ? (
                        <Check className="w-3.5 h-3.5 text-[#C2510A] shrink-0" />
                      ) : (
                        <span>{step.number}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Step Content Stage */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-white px-5 sm:px-7 py-6 sm:py-8">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activeStep.number}
                  initial={
                    shouldReduceMotion
                      ? { opacity: 1 }
                      : { opacity: 0, x: direction * 20 }
                  }
                  animate={{ opacity: 1, x: 0 }}
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, x: direction * -20 }
                  }
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-5"
                >
                  {/* Step Icon Tile & Heading */}
                  <div className="flex items-start gap-4">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#FFF1E6]/65 border border-[#F36B14]/25 shadow-sm flex items-center justify-center shrink-0">
                      <StepIcon className="w-7 h-7 sm:w-8 sm:h-8 text-[#F36B14]" />
                    </div>
                    <div className="space-y-1 min-w-0 pt-0.5">
                      <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#C2510A]">
                        Step {activeStep.number} of {VOTING_STEPS.length}
                      </p>
                      <h3 className="text-xl sm:text-2xl font-extrabold text-[#111111] tracking-tight">
                        {activeStep.title}
                      </h3>
                    </div>
                  </div>

                  {/* Step Description Box */}
                  <div className="rounded-2xl bg-[#FFF1E6]/45 border border-[#F36B14]/20 p-5 sm:p-6 space-y-3.5">
                    <p className="text-sm sm:text-base font-bold text-[#111111] leading-relaxed">
                      {activeStep.description}
                    </p>
                    <p className="text-xs sm:text-sm font-medium text-[#111111]/80 leading-relaxed border-t border-[#F36B14]/15 pt-3.5">
                      {activeStep.guidance}
                    </p>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Executive Footer Controls */}
            <div className="px-4 sm:px-6 py-3.5 pb-safe bg-[#FFFBF7] border-t border-[#F36B14]/15 flex items-center justify-between gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleBack}
                disabled={isFirstStep}
                className="admin-cmd-btn admin-cmd-btn-surface min-h-[44px] px-4 sm:px-5 py-2.5 text-xs sm:text-sm inline-flex items-center gap-2"
              >
                <ArrowLeft className="w-4 h-4 text-[#111111]" />
                <span>Back</span>
              </button>

              <div className="flex items-center gap-2.5">
                {isFinalStep ? (
                  <>
                    <button
                      type="button"
                      onClick={onClose}
                      className="admin-cmd-btn admin-cmd-btn-surface min-h-[44px] px-4 py-2.5 text-xs sm:text-sm"
                    >
                      Got It
                    </button>
                    <button
                      type="button"
                      onClick={onStartVoting}
                      className="admin-cmd-btn admin-cmd-btn-primary min-h-[44px] px-5 sm:px-6 py-2.5 text-xs sm:text-sm inline-flex items-center gap-2 whitespace-nowrap"
                    >
                      <Vote className="w-4 h-4 text-white" />
                      <span>Start Voting</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="admin-cmd-btn admin-cmd-btn-primary min-h-[44px] px-5 sm:px-6 py-2.5 text-xs sm:text-sm inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <span>Next</span>
                    <ArrowRight className="w-4 h-4 text-white" />
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
