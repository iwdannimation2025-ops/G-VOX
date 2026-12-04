import React from 'react';
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

export interface FeedbackState {
  type: 'success' | 'error' | 'loading';
  message: string;
  timestamp?: number;
}

interface ContextualFeedbackBadgeProps {
  feedback?: FeedbackState | null;
  className?: string;
}

export const ContextualFeedbackBadge: React.FC<ContextualFeedbackBadgeProps> = ({
  feedback,
  className = '',
}) => {
  if (!feedback) return null;

  if (feedback.type === 'loading') {
    return (
      <span
        role="status"
        aria-live="polite"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFF1E6] border border-[#F36B14]/35 text-[#111111] text-[11px] font-bold shadow-xs transition-all duration-200 ${className}`}
      >
        <Loader2 className="w-3.5 h-3.5 text-[#F36B14] animate-spin shrink-0" />
        <span>{feedback.message || 'Saving changes...'}</span>
      </span>
    );
  }

  if (feedback.type === 'success') {
    return (
      <span
        role="status"
        aria-live="polite"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFF1E6] border border-[#F36B14]/40 text-[#111111] text-[11px] font-bold shadow-xs animate-in fade-in zoom-in-95 duration-200 ${className}`}
      >
        <CheckCircle2 className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
        <span>{feedback.message}</span>
      </span>
    );
  }

  if (feedback.type === 'error') {
    return (
      <span
        role="alert"
        aria-live="assertive"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFF1E6] border-2 border-[#F36B14] text-[#111111] text-[11px] font-bold shadow-xs animate-in fade-in zoom-in-95 duration-200 ${className}`}
      >
        <AlertCircle className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
        <span>{feedback.message}</span>
      </span>
    );
  }

  return null;
};
