import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { Clock, Lock, User } from 'lucide-react';
import { useVoting } from '../../context/VotingContext';

interface AnimatedVoteCountProps {
  value: number;
  className?: string;
}

/**
 * Smoothly animates vote count transitions ONLY when `value` actually changes
 * after initial mount. Never re-animates unchanged numbers or on initial load.
 */
export const AnimatedVoteCount: React.FC<AnimatedVoteCountProps> = ({ value, className = '' }) => {
  const shouldReduceMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = useState<number>(value);
  const previousValueRef = useRef<number>(value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const startVal = previousValueRef.current;
    if (startVal === value) {
      setDisplayValue(value);
      return;
    }

    if (shouldReduceMotion) {
      previousValueRef.current = value;
      setDisplayValue(value);
      return;
    }

    const durationMs = 650;
    const startTime = performance.now();
    const diff = value - startVal;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextVal = Math.round(startVal + diff * eased);
      setDisplayValue(nextVal);

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        previousValueRef.current = value;
        setDisplayValue(value);
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      previousValueRef.current = value;
    };
  }, [value, shouldReduceMotion]);

  return <span className={`tabular-nums ${className}`}>{displayValue.toLocaleString()}</span>;
};

interface CandidatePortraitProps {
  src?: string;
  name: string;
  sizeClass?: string;
  highlighted?: boolean;
}

export const CandidatePortrait: React.FC<CandidatePortraitProps> = ({
  src,
  name,
  sizeClass = 'w-12 h-12',
  highlighted = false,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`${sizeClass} rounded-xl bg-[#FFF1E6] border ${
          highlighted ? 'border-[#F36B14]' : 'border-[#F36B14]/25'
        } flex items-center justify-center text-[#F36B14] shrink-0`}
        aria-label={name}
      >
        <User className="w-1/2 h-1/2 text-[#F36B14]" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-xl object-cover border ${
        highlighted ? 'border-2 border-[#F36B14]' : 'border-[#F36B14]/25'
      } shrink-0 bg-white`}
    />
  );
};

/**
 * Isolated 1-second poll window clock so ticking seconds never force
 * charts, candidate lists, or spotlights in LiveResultsDashboard to re-render.
 * Follows the exact Days | Hrs | Min | Sec format from the home page schedule panel.
 */
export const PollWindowClock: React.FC = React.memo(() => {
  const { timeRemainingSeconds, isElectionClosed, election } = useVoting();

  if (isElectionClosed) {
    return (
      <div className="rounded-2xl bg-[#111111]/78 backdrop-blur-md border border-white/25 px-4 py-3.5 flex items-center justify-between gap-3 shadow-[0_18px_40px_-14px_rgba(17,17,17,0.65)]">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#FFF1E6]">
            Election Window
          </p>
          <p className="text-base sm:text-lg font-extrabold text-white mt-0.5">
            Polls Closed &amp; Certified
          </p>
        </div>
        <div className="w-10 h-10 rounded-xl bg-[#F36B14] text-white flex items-center justify-center shrink-0">
          <Lock className="w-5 h-5" />
        </div>
      </div>
    );
  }

  const safeSecs = Math.max(0, Math.floor(timeRemainingSeconds));
  const days = Math.floor(safeSecs / 86400);
  const hours = Math.floor((safeSecs % 86400) / 3600);
  const minutes = Math.floor((safeSecs % 3600) / 60);
  const seconds = safeSecs % 60;

  const statusTitle =
    election.status === 'paused'
      ? 'Voting Paused'
      : election.status === 'upcoming'
      ? 'Opening Schedule Active'
      : 'Voting Open · Closes In';

  return (
    <div className="rounded-2xl bg-[#111111]/78 backdrop-blur-md border border-white/25 p-4 space-y-3 shadow-[0_18px_40px_-14px_rgba(17,17,17,0.65)]">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#FFF1E6]">
          {statusTitle}
        </p>
        <p className="text-[11px] font-medium text-white/75 inline-flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
          <span>Auto-locks at close</span>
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
  );
});

PollWindowClock.displayName = 'PollWindowClock';
