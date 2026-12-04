import React from 'react';
import {
  CheckCircle2,
  Clock,
  XCircle,
  AlertCircle,
  Lock,
  Award,
  ShieldCheck,
  PauseCircle,
  Calendar,
} from 'lucide-react';

export type StatusVariant =
  | 'approved'
  | 'cleared'
  | 'active'
  | 'confirmed'
  | 'synced'
  | 'success'
  | 'pending'
  | 'upcoming'
  | 'paused'
  | 'rejected'
  | 'disqualified'
  | 'disabled'
  | 'inactive'
  | 'locked'
  | 'failed'
  | 'completed'
  | 'closed'
  | 'unopposed'
  | 'contested'
  | 'vacant';

interface StatusBadgeProps {
  status: StatusVariant | string;
  label?: string;
  size?: 'xs' | 'sm';
  showIcon?: boolean;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  label,
  size = 'xs',
  showIcon = true,
  className = '',
}) => {
  const normalized = (status || 'active').toLowerCase().trim();

  let styles = 'bg-[#FFF1E6] text-[#C2510A] border-[#F36B14]/30';
  let IconComponent: React.ComponentType<{ className?: string }> = CheckCircle2;
  let defaultLabel = status;

  switch (normalized) {
    case 'approved':
    case 'cleared':
    case 'active':
    case 'confirmed':
    case 'synced':
    case 'success':
      styles = 'bg-[#FFF1E6] text-[#C2510A] border-[#F36B14]/35';
      IconComponent = CheckCircle2;
      defaultLabel =
        normalized === 'cleared'
          ? 'Cleared'
          : normalized === 'approved'
          ? 'Approved'
          : normalized === 'confirmed'
          ? 'Confirmed'
          : normalized === 'synced'
          ? 'Synced'
          : normalized === 'success'
          ? 'Success'
          : 'Active';
      break;

    case 'pending':
      styles = 'bg-white text-[#C2510A] border-[#F36B14]/40';
      IconComponent = Clock;
      defaultLabel = 'Pending';
      break;

    case 'upcoming':
      styles = 'bg-[#FFF1E6] text-[#111111] border-[#F36B14]/30';
      IconComponent = Calendar;
      defaultLabel = 'Upcoming';
      break;

    case 'paused':
      styles = 'bg-white text-[#111111] border-[#F36B14]/40';
      IconComponent = PauseCircle;
      defaultLabel = 'Paused';
      break;

    case 'contested':
      styles = 'bg-[#FFF1E6] text-[#C2510A] border-[#F36B14]/35';
      IconComponent = ShieldCheck;
      defaultLabel = 'Contested';
      break;

    case 'rejected':
    case 'disqualified':
    case 'disabled':
    case 'inactive':
    case 'failed':
      styles = 'bg-[#111111] text-white border-[#111111]';
      IconComponent = XCircle;
      defaultLabel =
        normalized === 'disqualified'
          ? 'Disqualified'
          : normalized === 'rejected'
          ? 'Rejected'
          : normalized === 'disabled'
          ? 'Disabled'
          : normalized === 'failed'
          ? 'Failed'
          : 'Inactive';
      break;

    case 'locked':
      styles = 'bg-[#111111] text-white border-[#111111]';
      IconComponent = Lock;
      defaultLabel = 'Locked';
      break;

    case 'completed':
    case 'closed':
      styles = 'bg-[#F36B14] text-white border-[#F36B14]';
      IconComponent = ShieldCheck;
      defaultLabel = normalized === 'completed' ? 'Completed' : 'Closed';
      break;

    case 'unopposed':
      styles = 'bg-[#F36B14] text-white border-[#F36B14]';
      IconComponent = Award;
      defaultLabel = 'Unopposed';
      break;

    case 'vacant':
      styles = 'bg-white text-[#111111]/75 border-[#F36B14]/25';
      IconComponent = AlertCircle;
      defaultLabel = 'Vacant';
      break;

    default:
      styles = 'bg-[#FFF1E6] text-[#C2510A] border-[#F36B14]/30';
      IconComponent = AlertCircle;
      defaultLabel = status;
  }

  const sizeClasses =
    size === 'sm'
      ? 'px-3 py-1 text-[11px] gap-1.5'
      : 'px-2.5 py-0.5 text-[10px] gap-1';

  const iconSize = size === 'sm' ? 'w-3.5 h-3.5' : 'w-3 h-3';

  return (
    <span
      className={`inline-flex items-center font-bold tracking-wide rounded-lg border whitespace-nowrap shrink-0 ${sizeClasses} ${styles} ${className}`}
    >
      {showIcon && <IconComponent className={`${iconSize} shrink-0`} />}
      <span>{label || defaultLabel}</span>
    </span>
  );
};
