import { HeroBanner } from '../types';

export const WAT_TIMEZONE = 'Africa/Lagos' as const;
export const WAT_UTC_OFFSET_MS = 60 * 60 * 1000; // UTC+01:00 year-round (no DST)

export type ClockPeriod = 'AM' | 'PM';

export interface Wat12hParts {
  date: string; // YYYY-MM-DD in Africa/Lagos
  hour12: number; // 1..12
  minute: number; // 0..59
  period: ClockPeriod;
}

const MONTH_NAMES_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const MONTH_NAMES_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function getWatCalendarFields(iso?: string | null): {
  year: number;
  monthIndex: number;
  day: number;
  hour24: number;
  minute: number;
} | null {
  if (!iso || typeof iso !== 'string' || !iso.trim()) return null;
  const parsed = new Date(iso);
  const ms = parsed.getTime();
  if (Number.isNaN(ms)) return null;
  const watDate = new Date(ms + WAT_UTC_OFFSET_MS);
  return {
    year: watDate.getUTCFullYear(),
    monthIndex: watDate.getUTCMonth(),
    day: watDate.getUTCDate(),
    hour24: watDate.getUTCHours(),
    minute: watDate.getUTCMinutes(),
  };
}

export function hour24To12h(hour24: number): { hour12: number; period: ClockPeriod } {
  const normalized = ((Math.floor(hour24) % 24) + 24) % 24;
  if (normalized === 0) return { hour12: 12, period: 'AM' };
  if (normalized < 12) return { hour12: normalized, period: 'AM' };
  if (normalized === 12) return { hour12: 12, period: 'PM' };
  return { hour12: normalized - 12, period: 'PM' };
}

export function hour12To24h(hour12: number, period: ClockPeriod): number {
  const clamped = Math.max(1, Math.min(12, Math.floor(hour12)));
  if (period === 'AM') {
    return clamped === 12 ? 0 : clamped;
  }
  return clamped === 12 ? 12 : clamped + 12;
}

export function utcIsoToWat12hParts(iso?: string | null): Wat12hParts | null {
  const fields = getWatCalendarFields(iso);
  if (!fields) return null;
  const { hour12, period } = hour24To12h(fields.hour24);
  const yyyy = String(fields.year).padStart(4, '0');
  const mm = String(fields.monthIndex + 1).padStart(2, '0');
  const dd = String(fields.day).padStart(2, '0');
  return {
    date: `${yyyy}-${mm}-${dd}`,
    hour12,
    minute: fields.minute,
    period,
  };
}

export function wat12hPartsToUtcIso(parts: Wat12hParts): string | null {
  if (!parts || !parts.date) return null;
  const dateMatch = String(parts.date).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dateMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const hour12 = Number(parts.hour12);
  const minute = Number(parts.minute);
  if (!Number.isInteger(hour12) || hour12 < 1 || hour12 > 12) return null;
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;
  if (parts.period !== 'AM' && parts.period !== 'PM') return null;

  const checkCal = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    checkCal.getUTCFullYear() !== year ||
    checkCal.getUTCMonth() !== month - 1 ||
    checkCal.getUTCDate() !== day
  ) {
    return null;
  }

  const hour24 = hour12To24h(hour12, parts.period);
  const utcMs = Date.UTC(year, month - 1, day, hour24 - 1, minute, 0, 0);
  return new Date(utcMs).toISOString();
}

export function getWatTodayDateString(nowMs: number = Date.now()): string {
  const watDate = new Date(nowMs + WAT_UTC_OFFSET_MS);
  const yyyy = String(watDate.getUTCFullYear()).padStart(4, '0');
  const mm = String(watDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(watDate.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatWat12hTime(iso?: string | null): string {
  const fields = getWatCalendarFields(iso);
  if (!fields) return '—';
  const { hour12, period } = hour24To12h(fields.hour24);
  const minStr = String(fields.minute).padStart(2, '0');
  return `${hour12}:${minStr} ${period}`;
}

export function formatWatLongDate(iso?: string | null): string {
  const fields = getWatCalendarFields(iso);
  if (!fields) return 'Not configured';
  const monthName = MONTH_NAMES_LONG[fields.monthIndex] || '';
  return `${fields.day} ${monthName} ${fields.year}`;
}

export function formatWatShortDate(iso?: string | null): string {
  const fields = getWatCalendarFields(iso);
  if (!fields) return 'Not configured';
  const monthName = MONTH_NAMES_SHORT[fields.monthIndex] || '';
  return `${fields.day} ${monthName} ${fields.year}`;
}

export function formatWat12hDateTime(
  iso?: string | null,
  options?: {
    includeTz?: boolean;
    separator?: string;
    shortMonth?: boolean;
    emptyLabel?: string;
  }
): string {
  const fields = getWatCalendarFields(iso);
  if (!fields) return options?.emptyLabel ?? 'Not scheduled';
  const datePart = options?.shortMonth ? formatWatShortDate(iso) : formatWatLongDate(iso);
  const timePart = formatWat12hTime(iso);
  const sep = options?.separator ?? ' — ';
  const tzSuffix = options?.includeTz === false ? '' : ' (WAT)';
  return `${datePart}${sep}${timePart}${tzSuffix}`;
}

/**
 * Formats an ISO timestamp for West Africa Time (WAT · UTC+1) using 12-hour AM/PM format.
 */
export function formatWatDateTime(iso?: string | null): string {
  if (!iso) return 'Always';
  const fields = getWatCalendarFields(iso);
  if (!fields) return 'Invalid date';
  return `${formatWatShortDate(iso)}, ${formatWat12hTime(iso)} WAT`;
}

/**
 * Formats an ISO date-only label in WAT (UTC+1).
 */
export function formatWatDateOnly(iso?: string | null): string {
  if (!iso) return 'Not configured';
  const fields = getWatCalendarFields(iso);
  if (!fields) return 'Not configured';
  return formatWatLongDate(iso);
}

/**
 * Formats an ISO time-only label in WAT (UTC+1) using 12-hour AM/PM clock.
 */
export function formatWatTimeOnly(iso?: string | null): string {
  if (!iso) return '—';
  const time = formatWat12hTime(iso);
  return time === '—' ? '—' : `${time} WAT`;
}

/**
 * Converts a UTC ISO string into an internal WAT wall-clock string (YYYY-MM-DDTHH:mm).
 */
export function utcIsoToWatInput(iso?: string | null): string {
  const fields = getWatCalendarFields(iso);
  if (!fields) return '';
  const yyyy = String(fields.year).padStart(4, '0');
  const mm = String(fields.monthIndex + 1).padStart(2, '0');
  const dd = String(fields.day).padStart(2, '0');
  const hh = String(fields.hour24).padStart(2, '0');
  const min = String(fields.minute).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * Converts a WAT wall-clock value (YYYY-MM-DDTHH:mm) or ISO string to canonical UTC ISO.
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
  const utcMs = Date.UTC(year, month, day, hour - 1, minute, 0, 0);
  return Number.isNaN(utcMs) ? null : new Date(utcMs).toISOString();
}

export interface ElectionScheduleValidationInput {
  startDate?: string | null;
  endDate?: string | null;
  voterRegistrationStartDate?: string | null;
  voterRegistrationEndDate?: string | null;
  votingAuthMode?: string | null;
  requireCompleteVotingSchedule?: boolean;
  requireCompleteRegistrationSchedule?: boolean;
}

export interface ElectionScheduleValidationResult {
  valid: boolean;
  error?: string;
  field?: 'startDate' | 'endDate' | 'voterRegistrationStartDate' | 'voterRegistrationEndDate';
  warning?: string;
}

export function validateElectionScheduleClient(
  input: ElectionScheduleValidationInput
): ElectionScheduleValidationResult {
  const sIso = input.startDate ? watInputToUtcIso(input.startDate) : null;
  const eIso = input.endDate ? watInputToUtcIso(input.endDate) : null;
  const rsIso = input.voterRegistrationStartDate ? watInputToUtcIso(input.voterRegistrationStartDate) : null;
  const reIso = input.voterRegistrationEndDate ? watInputToUtcIso(input.voterRegistrationEndDate) : null;

  if (input.startDate && !sIso) {
    return { valid: false, field: 'startDate', error: 'Invalid Voting Opening Date & Time.' };
  }
  if (input.endDate && !eIso) {
    return { valid: false, field: 'endDate', error: 'Invalid Voting Closing Date & Time.' };
  }
  if (input.voterRegistrationStartDate && !rsIso) {
    return { valid: false, field: 'voterRegistrationStartDate', error: 'Invalid Registration Opening Date & Time.' };
  }
  if (input.voterRegistrationEndDate && !reIso) {
    return { valid: false, field: 'voterRegistrationEndDate', error: 'Invalid Registration Closing Date & Time.' };
  }

  if (input.requireCompleteVotingSchedule && (!sIso || !eIso)) {
    return {
      valid: false,
      field: !sIso ? 'startDate' : 'endDate',
      error: 'Please set both Voting Opening and Voting Closing Date & Time.',
    };
  }
  if ((sIso && !eIso) || (!sIso && eIso)) {
    return {
      valid: false,
      field: !sIso ? 'startDate' : 'endDate',
      error: 'Please enter both Voting Opening and Voting Closing Date & Time (or leave both unset).',
    };
  }

  if (input.requireCompleteRegistrationSchedule && (!rsIso || !reIso)) {
    return {
      valid: false,
      field: !rsIso ? 'voterRegistrationStartDate' : 'voterRegistrationEndDate',
      error: 'Please set both Voter Registration Opening and Closing Date & Time.',
    };
  }
  if ((rsIso && !reIso) || (!rsIso && reIso)) {
    return {
      valid: false,
      field: !rsIso ? 'voterRegistrationStartDate' : 'voterRegistrationEndDate',
      error: 'Please enter both Voter Registration Opening and Closing Date & Time (or leave both unset).',
    };
  }

  const sMs = sIso ? new Date(sIso).getTime() : NaN;
  const eMs = eIso ? new Date(eIso).getTime() : NaN;
  const rsMs = rsIso ? new Date(rsIso).getTime() : NaN;
  const reMs = reIso ? new Date(reIso).getTime() : NaN;

  if (Number.isFinite(rsMs) && Number.isFinite(reMs) && reMs <= rsMs) {
    return {
      valid: false,
      field: 'voterRegistrationEndDate',
      error: 'Registration Closing Date & Time must be strictly after Registration Opening Date & Time.',
    };
  }

  if (Number.isFinite(sMs) && Number.isFinite(eMs) && eMs <= sMs) {
    return {
      valid: false,
      field: 'endDate',
      error: 'Voting Closing Date & Time must be strictly after Voting Opening Date & Time.',
    };
  }

  let warning: string | undefined;
  const isScratchOnly = String(input.votingAuthMode || '').trim() === 'scratch_card_only';
  if (!isScratchOnly && Number.isFinite(rsMs) && Number.isFinite(reMs) && Number.isFinite(sMs) && Number.isFinite(eMs)) {
    if (rsMs >= eMs) {
      return {
        valid: false,
        field: 'voterRegistrationStartDate',
        error: 'Voter Registration Opening Date & Time must occur before Voting Closing Date & Time.',
      };
    }
    if (reMs > eMs) {
      return {
        valid: false,
        field: 'voterRegistrationEndDate',
        error: 'Voter Registration Closing Date & Time cannot be later than Voting Closing Date & Time.',
      };
    }
    if (reMs > sMs) {
      warning =
        'Registration Closing is scheduled after Voting Opening. Voters registered during active voting will follow active credential rules until registration closes.';
    }
  }

  return { valid: true, warning };
}

export interface ClientScheduleLifecycle {
  primaryLabel:
    | 'Schedule Not Configured'
    | 'Registration Upcoming'
    | 'Registration Open'
    | 'Registration Closed'
    | 'Voting Upcoming'
    | 'Voting Open'
    | 'Voting Closed'
    | 'Voting Paused'
    | 'Election Completed';
  registrationState: 'na' | 'upcoming' | 'open' | 'closed' | 'not_configured';
  votingState: 'not_configured' | 'upcoming' | 'open' | 'paused' | 'closed' | 'completed';
  registrationLabel: string;
  votingLabel: string;
  notifications: string[];
}

export function computeElectionScheduleLifecycleClient(
  election: {
    id?: string;
    _id?: string;
    status?: string;
    startDate?: string | null;
    endDate?: string | null;
    voterRegistrationStartDate?: string | null;
    voterRegistrationEndDate?: string | null;
    votingAuthMode?: string;
    isWorkClosed?: boolean;
  } | null | undefined,
  nowMs: number = Date.now()
): ClientScheduleLifecycle {
  const hasElection = Boolean(election && (election.id || election._id));
  const status = String(election?.status || 'upcoming').trim().toLowerCase();
  const isScratchOnly = String(election?.votingAuthMode || '').trim() === 'scratch_card_only';

  const regStartMs = election?.voterRegistrationStartDate ? new Date(election.voterRegistrationStartDate).getTime() : NaN;
  const regEndMs = election?.voterRegistrationEndDate ? new Date(election.voterRegistrationEndDate).getTime() : NaN;
  const voteStartMs = election?.startDate ? new Date(election.startDate).getTime() : NaN;
  const voteEndMs = election?.endDate ? new Date(election.endDate).getTime() : NaN;

  const hasValidRegWindow =
    hasElection && Number.isFinite(regStartMs) && Number.isFinite(regEndMs) && regEndMs > regStartMs;
  const hasValidVoteWindow =
    hasElection && Number.isFinite(voteStartMs) && Number.isFinite(voteEndMs) && voteEndMs > voteStartMs;

  let registrationLabel = 'Schedule Not Configured';
  let regState: ClientScheduleLifecycle['registrationState'] = 'not_configured';
  if (isScratchOnly && hasElection) {
    regState = 'na';
    registrationLabel = 'Not Required (Scratch Card Only)';
  } else if (!hasValidRegWindow) {
    regState = 'not_configured';
    registrationLabel = 'Schedule Not Configured';
  } else if (election?.isWorkClosed || status === 'closed' || status === 'completed') {
    regState = 'closed';
    registrationLabel = 'Registration Closed';
  } else if (nowMs < regStartMs) {
    regState = 'upcoming';
    registrationLabel = 'Registration Upcoming';
  } else if (nowMs > regEndMs) {
    regState = 'closed';
    registrationLabel = 'Registration Closed';
  } else {
    regState = 'open';
    registrationLabel = 'Registration Open';
  }

  let votingLabel = 'Schedule Not Configured';
  let voteState: ClientScheduleLifecycle['votingState'] = 'not_configured';
  if (!hasElection) {
    voteState = 'not_configured';
    votingLabel = 'Schedule Not Configured';
  } else if (status === 'completed') {
    voteState = 'completed';
    votingLabel = 'Voting Closed';
  } else if (status === 'closed') {
    voteState = 'closed';
    votingLabel = 'Voting Closed';
  } else if (!hasValidVoteWindow) {
    voteState = 'not_configured';
    votingLabel = 'Schedule Not Configured';
  } else if (nowMs >= voteEndMs) {
    voteState = 'closed';
    votingLabel = 'Voting Closed';
  } else if (status === 'paused' || election?.isWorkClosed) {
    voteState = 'paused';
    votingLabel = 'Voting Paused';
  } else if (nowMs < voteStartMs) {
    voteState = 'upcoming';
    votingLabel = 'Voting Upcoming';
  } else if (status === 'active') {
    voteState = 'open';
    votingLabel = 'Voting Open';
  } else {
    voteState = 'upcoming';
    votingLabel = 'Voting Upcoming';
  }

  let primaryLabel: ClientScheduleLifecycle['primaryLabel'] = 'Schedule Not Configured';
  if (!hasElection) primaryLabel = 'Schedule Not Configured';
  else if (voteState === 'completed') primaryLabel = 'Election Completed';
  else if (voteState === 'closed') primaryLabel = 'Voting Closed';
  else if (voteState === 'open') primaryLabel = 'Voting Open';
  else if (voteState === 'paused') primaryLabel = 'Voting Paused';
  else if (regState === 'upcoming') primaryLabel = 'Registration Upcoming';
  else if (regState === 'open') primaryLabel = 'Registration Open';
  else if (regState === 'closed' && voteState === 'upcoming') primaryLabel = 'Registration Closed';
  else if (voteState === 'upcoming') primaryLabel = 'Voting Upcoming';
  else primaryLabel = 'Schedule Not Configured';

  const notifications: string[] = [];
  if (!isScratchOnly && hasElection) {
    if (election?.voterRegistrationStartDate && Number.isFinite(regStartMs) && nowMs < regStartMs) {
      notifications.push(
        `Voter registration will open at ${formatWat12hTime(election.voterRegistrationStartDate)} on ${formatWatLongDate(election.voterRegistrationStartDate)} (WAT).`
      );
    } else if (election?.voterRegistrationEndDate && Number.isFinite(regEndMs) && nowMs <= regEndMs && status !== 'closed') {
      notifications.push(
        `Voter registration closes at ${formatWat12hTime(election.voterRegistrationEndDate)} on ${formatWatLongDate(election.voterRegistrationEndDate)} (WAT).`
      );
    }
  }
  if (hasElection && election?.startDate && Number.isFinite(voteStartMs) && nowMs < voteStartMs) {
    notifications.push(
      `Voting opens at ${formatWat12hTime(election.startDate)} on ${formatWatLongDate(election.startDate)} (WAT).`
    );
  } else if (hasElection && election?.endDate && Number.isFinite(voteEndMs) && nowMs < voteEndMs && status === 'active') {
    notifications.push(
      `Voting closes at ${formatWat12hTime(election.endDate)} on ${formatWatLongDate(election.endDate)} (WAT).`
    );
  } else if (hasElection && election?.endDate && (status === 'closed' || (Number.isFinite(voteEndMs) && nowMs >= voteEndMs))) {
    notifications.push(
      `Voting has officially closed at ${formatWat12hTime(election.endDate)} on ${formatWatLongDate(election.endDate)} (WAT).`
    );
  }

  return {
    primaryLabel,
    registrationState: regState,
    votingState: voteState,
    registrationLabel,
    votingLabel,
    notifications,
  };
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
