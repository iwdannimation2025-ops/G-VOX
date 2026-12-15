import React from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Mail,
  Settings,
  Ticket,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { AdminCommandTask } from './commandTypes';
import { AdminSubTab } from './AdminSidebar';

interface ActionRequiredNotificationProps {
  task: AdminCommandTask | null;
  onReviewNow: (tab: AdminSubTab) => void;
  onRemindLater: (task: AdminCommandTask) => void;
  onDismiss: (task: AdminCommandTask) => void;
}

export const ActionRequiredNotification: React.FC<ActionRequiredNotificationProps> = ({
  task,
  onReviewNow,
  onRemindLater,
  onDismiss,
}) => {
  const shouldReduceMotion = useReducedMotion();

  const renderTaskIcon = (category: AdminCommandTask['category']) => {
    switch (category) {
      case 'voters':
        return (
          <div className="w-12 h-12 rounded-full bg-[#FFF2E5] border border-[#FF6900]/25 flex items-center justify-center shrink-0">
            <Users className="w-6 h-6 text-[#FF6900]" />
          </div>
        );
      case 'candidates':
        return (
          <div className="w-12 h-12 rounded-full bg-[#EBF3FF] border border-[#2563EB]/25 flex items-center justify-center shrink-0">
            <UserCheck className="w-6 h-6 text-[#2563EB]" />
          </div>
        );
      case 'sms':
        return (
          <div className="w-12 h-12 rounded-full bg-[#EAFBF0] border border-[#16A34A]/25 flex items-center justify-center shrink-0">
            <Mail className="w-6 h-6 text-[#16A34A]" />
          </div>
        );
      case 'scratch':
        return (
          <div className="w-12 h-12 rounded-full bg-[#FFF2E5] border border-[#FF6900]/25 flex items-center justify-center shrink-0">
            <Ticket className="w-6 h-6 text-[#FF6900]" />
          </div>
        );
      case 'certificates':
        return (
          <div className="w-12 h-12 rounded-full bg-[#F3EEFF] border border-[#7C3AED]/25 flex items-center justify-center shrink-0">
            <Award className="w-6 h-6 text-[#7C3AED]" />
          </div>
        );
      case 'config':
        return (
          <div className="w-12 h-12 rounded-full bg-[#FFF2E5] border border-[#FF6900]/25 flex items-center justify-center shrink-0">
            <Settings className="w-6 h-6 text-[#FF6900]" />
          </div>
        );
      default:
        return (
          <div className="w-12 h-12 rounded-full bg-[#EAFBF0] border border-[#16A34A]/25 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6 text-[#16A34A]" />
          </div>
        );
    }
  };

  return (
    <AnimatePresence>
      {task && (
        <motion.aside
          key={`${task.id}-${task.count}`}
          role="alert"
          aria-live="polite"
          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, x: 48, scale: 0.97 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 40, scale: 0.96 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="md:absolute md:top-3 md:right-4 lg:right-5 z-30 w-full md:w-[375px] lg:w-[395px] rounded-2xl bg-white border-2 border-[#E11D48]/70 shadow-[0_18px_40px_-10px_rgba(225,29,72,0.28),0_8px_20px_-6px_rgba(16,27,56,0.16)] overflow-hidden"
        >
          {/* Red Urgent Header matching reference */}
          <div className="bg-gradient-to-r from-[#DC2626] to-[#E11D48] px-4 py-2.5 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-white shrink-0" />
              <span className="text-xs font-extrabold uppercase tracking-[0.06em] truncate">
                ACTION REQUIRED
              </span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(task)}
              className="w-6 h-6 rounded-md bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
              aria-label="Close notification"
              title="Dismiss for now"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Notification Body */}
          <div className="p-4 space-y-3.5">
            <div className="flex items-start gap-3">
              {renderTaskIcon(task.category)}
              <div className="min-w-0 flex-1 space-y-1">
                <h3 className="text-[15px] font-extrabold text-[#101B38] leading-snug">
                  {task.title}
                </h3>
                <p className="text-xs text-[#43506C] leading-relaxed">
                  {task.description}
                </p>
                <div className="flex items-center flex-wrap gap-1.5 pt-1 text-[11px]">
                  <span
                    className={`px-2 py-0.5 rounded font-bold ${
                      task.priority === 'High'
                        ? 'bg-[#FEE2E2] text-[#B91C1C]'
                        : task.priority === 'Normal'
                        ? 'bg-[#DBEAFE] text-[#1D4ED8]'
                        : 'bg-[#FFF2E5] text-[#C2510A]'
                    }`}
                  >
                    {task.priority} Priority
                  </span>
                  <span className="text-[#94A3B8]" aria-hidden="true">
                    |
                  </span>
                  <span className="font-semibold text-[#334155] truncate max-w-[190px]">
                    {task.electionTitle}
                  </span>
                </div>
              </div>
            </div>

            {/* Footer Action Buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-0.5">
              <button
                type="button"
                onClick={() => onReviewNow(task.targetTab as AdminSubTab)}
                className="min-h-[38px] px-3 py-2 rounded-xl bg-gradient-to-r from-[#FF6900] to-[#F45100] hover:from-[#F45100] hover:to-[#DC4600] text-white text-xs font-extrabold uppercase tracking-wide flex items-center justify-center gap-1.5 shadow-[0_4px_12px_rgba(244,81,0,0.28)] transition-all cursor-pointer"
              >
                <span>REVIEW NOW</span>
                <ArrowRight className="w-3.5 h-3.5 text-white shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onRemindLater(task)}
                className="min-h-[38px] px-3 py-2 rounded-xl bg-white hover:bg-[#F5F7FC] border border-[#CBD5E1] text-[#101B38] text-xs font-bold flex items-center justify-center transition-colors cursor-pointer"
              >
                Remind Me Later
              </button>
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
