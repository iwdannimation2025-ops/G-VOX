import { HeroBanner } from '../types';

export const WAT_TIMEZONE = 'Africa/Lagos';

/**
 * Formats an ISO timestamp for West Africa Time (WAT · UTC+1).
 */
export function formatWatDateTime(iso?: string | null): string {
  if (!iso) return 'Always';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  const formatted = new Intl.DateTimeFormat('en-NG', {
    timeZone: WAT_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return `${formatted} WAT`;
}

/**
 * Formats an ISO date-only label in WAT (UTC+1).
 */
export function formatWatDateOnly(iso?: string | null): string {
  if (!iso) return 'Not configured';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not configured';
  return new Intl.DateTimeFormat('en-NG', {
    timeZone: WAT_TIMEZONE,
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

/**
 * Formats an ISO time-only label in WAT (UTC+1).
 */
export function formatWatTimeOnly(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const formatted = new Intl.DateTimeFormat('en-NG', {
    timeZone: WAT_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return `${formatted} WAT`;
}

/**
 * Converts a UTC ISO string into an HTML datetime-local input value representing WAT (UTC+1).
 * Nigeria (Africa/Lagos) observes UTC+01:00 year-round with no DST.
 */
export function utcIsoToWatInput(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const watMs = date.getTime() + 60 * 60 * 1000;
  const watDate = new Date(watMs);
  const yyyy = watDate.getUTCFullYear();
  const mm = String(watDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(watDate.getUTCDate()).padStart(2, '0');
  const hh = String(watDate.getUTCHours()).padStart(2, '0');
  const min = String(watDate.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * Converts an HTML datetime-local value entered in WAT (UTC+1) to a UTC ISO string.
 */
export function watInputToUtcIso(watValue?: string | null): string | null {
  if (!watValue || !watValue.trim()) return null;
  const trimmed = watValue.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) {
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  // WAT = UTC+1 -> subtract 1 hour to get UTC
  const utcMs = Date.UTC(year, month, day, hour - 1, minute, 0, 0);
  return new Date(utcMs).toISOString();
}

/**
 * Determines whether a banner is both active and within its optional WAT start/expiration window.
 */
export function isBannerWithinSchedule(
  banner: Pick<HeroBanner, 'isActive' | 'startAt' | 'expiresAt'>,
  nowMs: number = Date.now()
): boolean {
  if (!banner || !banner.isActive) return false;
  if (banner.startAt) {
    const startMs = new Date(banner.startAt).getTime();
    if (!Number.isNaN(startMs) && nowMs < startMs) return false;
  }
  if (banner.expiresAt) {
    const endMs = new Date(banner.expiresAt).getTime();
    if (!Number.isNaN(endMs) && nowMs >= endMs) return false;
  }
  return true;
}

export type BannerScheduleState = 'live' | 'scheduled' | 'expired' | 'inactive';

export function getBannerScheduleState(
  banner: Pick<HeroBanner, 'isActive' | 'startAt' | 'expiresAt'>,
  nowMs: number = Date.now()
): BannerScheduleState {
  if (!banner.isActive) return 'inactive';
  if (banner.startAt) {
    const startMs = new Date(banner.startAt).getTime();
    if (!Number.isNaN(startMs) && nowMs < startMs) return 'scheduled';
  }
  if (banner.expiresAt) {
    const endMs = new Date(banner.expiresAt).getTime();
    if (!Number.isNaN(endMs) && nowMs >= endMs) return 'expired';
  }
  return 'live';
}
