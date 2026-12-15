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
  monthIndex: number; // 0..11
  day: number; // 1..31
  hour24: number; // 0..23
  minute: number; // 0..59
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

  // Verify calendar day overflow (e.g., reject Feb 30)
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

export function normalizeScheduleTimestamp(raw?: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // If passed without timezone offset like YYYY-MM-DDTHH:mm, interpret as Africa/Lagos (WAT)
  const naiveMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (naiveMatch) {
    const year = Number(naiveMatch[1]);
    const month = Number(naiveMatch[2]);
    const day = Number(naiveMatch[3]);
    const hour = Number(naiveMatch[4]);
    const minute = Number(naiveMatch[5]);
    const utcMs = Date.UTC(year, month - 1, day, hour - 1, minute, 0, 0);
    return Number.isNaN(utcMs) ? '' : new Date(utcMs).toISOString();
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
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
  if (!fields) return 'Not set';
  const monthName = MONTH_NAMES_LONG[fields.monthIndex] || '';
  return `${fields.day} ${monthName} ${fields.year}`;
}

export function formatWatShortDate(iso?: string | null): string {
  const fields = getWatCalendarFields(iso);
  if (!fields) return 'Not set';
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

export interface ScheduleValidationInput {
  startDate?: string | null;
  endDate?: string | null;
  voterRegistrationStartDate?: string | null;
  voterRegistrationEndDate?: string | null;
  votingAuthMode?: string | null;
  requireCompleteVotingSchedule?: boolean;
  requireCompleteRegistrationSchedule?: boolean;
}

export interface ScheduleValidationResult {
  valid: boolean;
  error?: string;
  field?: 'startDate' | 'endDate' | 'voterRegistrationStartDate' | 'voterRegistrationEndDate';
  warning?: string;
  normalized: {
    startDate: string;
    endDate: string;
    voterRegistrationStartDate: string;
    voterRegistrationEndDate: string;
  };
}

export function validateElectionSchedule(input: ScheduleValidationInput): ScheduleValidationResult {
  const rawStart = typeof input.startDate === 'string' ? input.startDate.trim() : '';
  const rawEnd = typeof input.endDate === 'string' ? input.endDate.trim() : '';
  const rawRegStart =
    typeof input.voterRegistrationStartDate === 'string' ? input.voterRegistrationStartDate.trim() : '';
  const rawRegEnd =
    typeof input.voterRegistrationEndDate === 'string' ? input.voterRegistrationEndDate.trim() : '';

  const startDate = rawStart ? normalizeScheduleTimestamp(rawStart) : '';
  const endDate = rawEnd ? normalizeScheduleTimestamp(rawEnd) : '';
  const voterRegistrationStartDate = rawRegStart ? normalizeScheduleTimestamp(rawRegStart) : '';
  const voterRegistrationEndDate = rawRegEnd ? normalizeScheduleTimestamp(rawRegEnd) : '';

  const emptyNorm = { startDate, endDate, voterRegistrationStartDate, voterRegistrationEndDate };

  if (rawStart && !startDate) {
    return {
      valid: false,
      field: 'startDate',
      error: 'Invalid Voting Opening Date & Time format.',
      normalized: emptyNorm,
    };
  }
  if (rawEnd && !endDate) {
    return {
      valid: false,
      field: 'endDate',
      error: 'Invalid Voting Closing Date & Time format.',
      normalized: emptyNorm,
    };
  }
  if (rawRegStart && !voterRegistrationStartDate) {
    return {
      valid: false,
      field: 'voterRegistrationStartDate',
      error: 'Invalid Voter Registration Opening Date & Time format.',
      normalized: emptyNorm,
    };
  }
  if (rawRegEnd && !voterRegistrationEndDate) {
    return {
      valid: false,
      field: 'voterRegistrationEndDate',
      error: 'Invalid Voter Registration Closing Date & Time format.',
      normalized: emptyNorm,
    };
  }

  if (input.requireCompleteVotingSchedule && (!startDate || !endDate)) {
    return {
      valid: false,
      field: !startDate ? 'startDate' : 'endDate',
      error: 'Both Voting Opening and Voting Closing Date & Time are required.',
      normalized: emptyNorm,
    };
  }
  if ((startDate && !endDate) || (!startDate && endDate)) {
    return {
      valid: false,
      field: !startDate ? 'startDate' : 'endDate',
      error:
        'Please specify both Voting Opening and Voting Closing Date & Time (or leave both unset to configure later).',
      normalized: emptyNorm,
    };
  }

  if (input.requireCompleteRegistrationSchedule && (!voterRegistrationStartDate || !voterRegistrationEndDate)) {
    return {
      valid: false,
      field: !voterRegistrationStartDate ? 'voterRegistrationStartDate' : 'voterRegistrationEndDate',
      error: 'Both Voter Registration Opening and Closing Date & Time are required.',
      normalized: emptyNorm,
    };
  }
  if (
    (voterRegistrationStartDate && !voterRegistrationEndDate) ||
    (!voterRegistrationStartDate && voterRegistrationEndDate)
  ) {
    return {
      valid: false,
      field: !voterRegistrationStartDate ? 'voterRegistrationStartDate' : 'voterRegistrationEndDate',
      error:
        'Please specify both Voter Registration Opening and Closing Date & Time (or leave both unset to configure later).',
      normalized: emptyNorm,
    };
  }

  const startMs = startDate ? new Date(startDate).getTime() : NaN;
  const endMs = endDate ? new Date(endDate).getTime() : NaN;
  const regStartMs = voterRegistrationStartDate ? new Date(voterRegistrationStartDate).getTime() : NaN;
  const regEndMs = voterRegistrationEndDate ? new Date(voterRegistrationEndDate).getTime() : NaN;

  if (Number.isFinite(regStartMs) && Number.isFinite(regEndMs) && regEndMs <= regStartMs) {
    return {
      valid: false,
      field: 'voterRegistrationEndDate',
      error: 'Registration Closing Date & Time must be strictly after Registration Opening Date & Time.',
      normalized: emptyNorm,
    };
  }

  if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs <= startMs) {
    return {
      valid: false,
      field: 'endDate',
      error: 'Voting Closing Date & Time must be strictly after Voting Opening Date & Time.',
      normalized: emptyNorm,
    };
  }

  let warning: string | undefined;
  const isScratchOnly = String(input.votingAuthMode || '').trim() === 'scratch_card_only';
  if (!isScratchOnly && Number.isFinite(regStartMs) && Number.isFinite(regEndMs) && Number.isFinite(startMs) && Number.isFinite(endMs)) {
    if (regStartMs >= endMs) {
      return {
        valid: false,
        field: 'voterRegistrationStartDate',
        error: 'Voter Registration Opening Date & Time must occur before Voting Closing Date & Time.',
        normalized: emptyNorm,
      };
    }
    if (regEndMs > endMs) {
      return {
        valid: false,
        field: 'voterRegistrationEndDate',
        error: 'Voter Registration Closing Date & Time cannot extend past Voting Closing Date & Time.',
        normalized: emptyNorm,
      };
    }
    if (regEndMs > startMs) {
      warning =
        'Registration Closing is scheduled after Voting Opening. Voters registered during active voting will follow credential activation rules until Registration Closing.';
    }
  }

  return {
    valid: true,
    warning,
    normalized: emptyNorm,
  };
}

export type ScheduleRegistrationPhase =
  | 'unscheduled'
  | 'not_applicable'
  | 'upcoming_registration'
  | 'registration_open'
  | 'registration_closed';

export type ScheduleVotingPhase =
  | 'unscheduled'
  | 'upcoming_voting'
  | 'voting_open'
  | 'voting_paused'
  | 'voting_closed'
  | 'election_completed';

export interface ElectionScheduleLifecycle {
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
  registrationPhase: ScheduleRegistrationPhase;
  registrationLabel: string;
  votingPhase: ScheduleVotingPhase;
  votingLabel: string;
  registrationWindowText: string;
  votingWindowText: string;
  candidateRegistrationRuleText: string;
  notifications: string[];
  timeZoneLabel: string;
}

export function computeElectionScheduleLifecycle(
  election: any,
  nowMs: number = Date.now()
): ElectionScheduleLifecycle {
  const hasElection = Boolean(election && (election.id || election._id));
  const status = String(election?.status || 'upcoming').trim().toLowerCase();
  const mode = String(election?.votingAuthMode || 'registered_voters').trim();
  const isScratchOnly = mode === 'scratch_card_only';

  const regStartIso = election?.voterRegistrationStartDate ? normalizeScheduleTimestamp(String(election.voterRegistrationStartDate)) : '';
  const regEndIso = election?.voterRegistrationEndDate ? normalizeScheduleTimestamp(String(election.voterRegistrationEndDate)) : '';
  const voteStartIso = election?.startDate ? normalizeScheduleTimestamp(String(election.startDate)) : '';
  const voteEndIso = election?.endDate ? normalizeScheduleTimestamp(String(election.endDate)) : '';

  const regStartMs = regStartIso ? new Date(regStartIso).getTime() : NaN;
  const regEndMs = regEndIso ? new Date(regEndIso).getTime() : NaN;
  const voteStartMs = voteStartIso ? new Date(voteStartIso).getTime() : NaN;
  const voteEndMs = voteEndIso ? new Date(voteEndIso).getTime() : NaN;

  const hasValidRegWindow =
    hasElection && Number.isFinite(regStartMs) && Number.isFinite(regEndMs) && regEndMs > regStartMs;
  const hasValidVoteWindow =
    hasElection && Number.isFinite(voteStartMs) && Number.isFinite(voteEndMs) && voteEndMs > voteStartMs;

  let registrationPhase: ScheduleRegistrationPhase = 'unscheduled';
  let registrationLabel = 'Schedule Not Configured';
  if (isScratchOnly && hasElection) {
    registrationPhase = 'not_applicable';
    registrationLabel = 'Not Required (Scratch Card Only)';
  } else if (!hasValidRegWindow) {
    registrationPhase = 'unscheduled';
    registrationLabel = 'Schedule Not Configured';
  } else if (election?.isWorkClosed || status === 'closed' || status === 'completed') {
    registrationPhase = 'registration_closed';
    registrationLabel = 'Registration Closed';
  } else if (nowMs < regStartMs) {
    registrationPhase = 'upcoming_registration';
    registrationLabel = 'Registration Upcoming';
  } else if (nowMs > regEndMs) {
    registrationPhase = 'registration_closed';
    registrationLabel = 'Registration Closed';
  } else {
    registrationPhase = 'registration_open';
    registrationLabel = 'Registration Open';
  }

  let votingPhase: ScheduleVotingPhase = 'unscheduled';
  let votingLabel = 'Schedule Not Configured';
  if (!hasElection) {
    votingPhase = 'unscheduled';
    votingLabel = 'Schedule Not Configured';
  } else if (status === 'completed') {
    votingPhase = 'election_completed';
    votingLabel = 'Voting Closed';
  } else if (status === 'closed') {
    votingPhase = 'voting_closed';
    votingLabel = 'Voting Closed';
  } else if (!hasValidVoteWindow) {
    votingPhase = 'unscheduled';
    votingLabel = 'Schedule Not Configured';
  } else if (nowMs >= voteEndMs) {
    votingPhase = 'voting_closed';
    votingLabel = 'Voting Closed';
  } else if (status === 'paused' || election?.isWorkClosed) {
    votingPhase = 'voting_paused';
    votingLabel = 'Voting Paused';
  } else if (nowMs < voteStartMs) {
    votingPhase = 'upcoming_voting';
    votingLabel = 'Voting Upcoming';
  } else if (status === 'active' || nowMs >= voteStartMs) {
    votingPhase = status === 'upcoming' ? 'upcoming_voting' : 'voting_open';
    votingLabel = status === 'upcoming' ? 'Voting Upcoming' : 'Voting Open';
  }

  let primaryLabel: ElectionScheduleLifecycle['primaryLabel'] = 'Schedule Not Configured';
  if (!hasElection) {
    primaryLabel = 'Schedule Not Configured';
  } else if (votingPhase === 'election_completed') {
    primaryLabel = 'Election Completed';
  } else if (votingPhase === 'voting_closed') {
    primaryLabel = 'Voting Closed';
  } else if (votingPhase === 'voting_open') {
    primaryLabel = 'Voting Open';
  } else if (votingPhase === 'voting_paused') {
    primaryLabel = 'Voting Paused';
  } else if (registrationPhase === 'upcoming_registration') {
    primaryLabel = 'Registration Upcoming';
  } else if (registrationPhase === 'registration_open') {
    primaryLabel = 'Registration Open';
  } else if (registrationPhase === 'registration_closed' && votingPhase === 'upcoming_voting') {
    primaryLabel = 'Registration Closed';
  } else if (votingPhase === 'upcoming_voting') {
    primaryLabel = 'Voting Upcoming';
  } else {
    primaryLabel = 'Schedule Not Configured';
  }

  const notifications: string[] = [];
  if (!isScratchOnly) {
    if (regStartIso && Number.isFinite(regStartMs) && nowMs < regStartMs) {
      notifications.push(
        `Voter registration will open at ${formatWat12hTime(regStartIso)} on ${formatWatLongDate(regStartIso)} (WAT).`
      );
    } else if (regEndIso && Number.isFinite(regEndMs) && nowMs <= regEndMs && status !== 'closed') {
      notifications.push(
        `Voter registration closes at ${formatWat12hTime(regEndIso)} on ${formatWatLongDate(regEndIso)} (WAT).`
      );
    } else if (regEndIso && Number.isFinite(regEndMs) && nowMs > regEndMs) {
      notifications.push(
        `Voter registration closed at ${formatWat12hTime(regEndIso)} on ${formatWatLongDate(regEndIso)} (WAT).`
      );
    }
  }
  if (voteStartIso && Number.isFinite(voteStartMs) && nowMs < voteStartMs) {
    notifications.push(
      `Voting opens at ${formatWat12hTime(voteStartIso)} on ${formatWatLongDate(voteStartIso)} (WAT).`
    );
  } else if (voteEndIso && Number.isFinite(voteEndMs) && nowMs < voteEndMs && status === 'active') {
    notifications.push(
      `Voting closes at ${formatWat12hTime(voteEndIso)} on ${formatWatLongDate(voteEndIso)} (WAT).`
    );
  } else if (voteEndIso && (status === 'closed' || (Number.isFinite(voteEndMs) && nowMs >= voteEndMs))) {
    notifications.push(
      `Voting has officially closed at ${formatWat12hTime(voteEndIso)} on ${formatWatLongDate(voteEndIso)} (WAT).`
    );
  }

  return {
    primaryLabel,
    registrationPhase,
    registrationLabel,
    votingPhase,
    votingLabel,
    registrationWindowText: isScratchOnly
      ? 'Not required (Anonymous Scratch Cards)'
      : regStartIso && regEndIso
      ? `${formatWat12hDateTime(regStartIso)} to ${formatWat12hDateTime(regEndIso)}`
      : 'Not scheduled yet',
    votingWindowText:
      voteStartIso && voteEndIso
        ? `${formatWat12hDateTime(voteStartIso)} to ${formatWat12hDateTime(voteEndIso)}`
        : 'Not scheduled yet',
    candidateRegistrationRuleText:
      'Preserves existing aspirant enrollment rules linked to contested positions (not independently time-gated).',
    notifications,
    timeZoneLabel: 'Africa/Lagos (WAT)',
  };
}
