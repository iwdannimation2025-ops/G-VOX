import express from 'express';
import crypto from 'crypto';
import {
  computeElectionAnalytics,
  resolveTargetElection,
  stripForbiddenSecretsDeep,
} from './electionAnalyticsHelper.js';
import { persistToSupabase } from './db.js';
import { getVotingMethodLabel, isScratchCardMode, normalizeCanonicalVotingMode } from './votingModeUtils.js';

export interface SituationRoomRouterDeps {
  memoryStore: any;
  getSessionFromRequest: (req: express.Request) => { role: string; userId: string; user: any; expiresAt: number } | null;
  verifyPassword: (plainText: string, storedHashOrPlain: string) => boolean;
  broadcastDataChange: (event: string, payload?: Record<string, any>) => void;
  ensureDatabaseHydrated: () => Promise<boolean>;
  getActiveVoterSessionsCount: (electionId?: string) => number;
}

interface FailedAttemptState {
  count: number;
  firstAttemptAt: number;
  lockedUntil: number;
}

interface SituationRoomSession {
  token: string;
  adminId: string;
  adminName: string;
  adminEmail: string;
  adminRole: string;
  bearerTokenHash: string;
  electionId: string;
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
  inactivityTimeoutMs: number;
  viewLoggedForElections: Set<string>;
}

const MAX_FAILED_PASSWORD_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const SESSION_INACTIVITY_TIMEOUT_MS = 20 * 60 * 1000; // 20 minutes inactivity limit
const SESSION_MAX_LIFETIME_MS = 4 * 60 * 60 * 1000; // 4 hours absolute max

const failedAttemptsStore = new Map<string, FailedAttemptState>();
const situationRoomSessions = new Map<string, SituationRoomSession>();

let sseSequenceCounter = 0;
let situationRoomRevision = 1;

interface CachedSnapshotEntry {
  revision: number;
  computedAt: number;
  payload: any;
}
const snapshotCache = new Map<string, CachedSnapshotEntry>();
const SNAPSHOT_CACHE_TTL_MS = 2500;

export function nextSituationRoomEventId(): string {
  sseSequenceCounter += 1;
  return `sr-${Date.now()}-${sseSequenceCounter}`;
}

export function invalidateSituationRoomSnapshotCache(): void {
  situationRoomRevision += 1;
  snapshotCache.clear();
}

export function getSituationRoomRevision(): number {
  return situationRoomRevision;
}

export function clearSituationRoomRuntimeStateForTests(): void {
  failedAttemptsStore.clear();
  situationRoomSessions.clear();
  snapshotCache.clear();
  situationRoomRevision = 1;
}

export function clearSituationRoomSessions(): void {
  situationRoomSessions.clear();
  snapshotCache.clear();
  situationRoomRevision += 1;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

function extractBearerToken(req: express.Request): string {
  const authHeader = req.headers.authorization;
  return authHeader?.startsWith('Bearer ') ? authHeader.substring(7).trim() : '';
}

function hasSituationRoomPermission(adminUser: any): boolean {
  if (!adminUser) return false;
  if (String(adminUser.status || 'active').toLowerCase() === 'disabled') return false;
  const role = String(adminUser.role || '').toLowerCase();
  if (role === 'super_admin' || role === 'admin') return true;
  if (adminUser.allowSituationRoom === true) return true;
  return false;
}

function maskActorIdentifier(raw: string | undefined | null, prefix: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return `${prefix} #ANON`;
  const alnum = clean.replace(/[^A-Za-z0-9]/g, '');
  const tail = alnum.slice(-4).toUpperCase() || '0000';
  return `${prefix} #•••${tail}`;
}

function scrubSensitivePatterns(text: string): string {
  return String(text || '')
    .replace(/\bGOV\d{4,12}\b/gi, '[PROTECTED-CREDENTIAL]')
    .replace(/\bGVOX-[A-Z0-9]{4}-[A-Z0-9]{4}\b/gi, '[PROTECTED-CREDENTIAL]')
    .replace(/\bGVOX-[A-Z0-9-]+\b/gi, '[PROTECTED-CARD]')
    .replace(/\+?\d[\d\s-]{8,14}\d/g, '[PROTECTED-CONTACT]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[PROTECTED-EMAIL]');
}

function recordSituationAuditLog(
  deps: SituationRoomRouterDeps,
  entry: {
    action: string;
    details: string;
    actorName: string;
    actorRole: string;
    electionId?: string;
    ipAddress: string;
    type?: string;
    verificationResult?: string;
  }
) {
  const log = {
    id: `log-sr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    actorName: entry.actorName,
    actorRole: entry.actorRole,
    action: entry.action,
    details: scrubSensitivePatterns(entry.details),
    electionId: entry.electionId,
    ipAddress: entry.ipAddress,
    verificationResult: entry.verificationResult,
    timestamp: new Date().toISOString(),
    type: entry.type || 'security',
  };
  if (!Array.isArray(deps.memoryStore.auditLogs)) {
    deps.memoryStore.auditLogs = [];
  }
  deps.memoryStore.auditLogs.unshift(log);
  persistToSupabase('audit_logs', log.id, log).catch(() => {});
  return log;
}

function isLogForElection(log: any, targetElection: any, allElectionsCount: number): boolean {
  if (!log || typeof log !== 'object') return false;
  const targetId = String(targetElection?.id || targetElection?._id || '');
  if (log.electionId) {
    return String(log.electionId) === targetId;
  }
  if (allElectionsCount <= 1) return true;
  if (targetElection?.status === 'active') {
    const startRef = targetElection.voterRegistrationStartDate || targetElection.startDate;
    if (startRef && log.timestamp) {
      const logMs = new Date(log.timestamp).getTime();
      const startMs = new Date(startRef).getTime() - 24 * 60 * 60 * 1000;
      if (!Number.isNaN(logMs) && !Number.isNaN(startMs)) {
        return logMs >= startMs;
      }
    }
    return true;
  }
  return false;
}

function computeAuthoritativeTimer(
  election: any,
  serverNowMs: number,
  hasApprovedReport: boolean
) {
  const status = String(election?.status || 'active').toLowerCase();
  const startMs = election?.startDate ? new Date(election.startDate).getTime() : NaN;
  const endMs = election?.endDate ? new Date(election.endDate).getTime() : NaN;
  const hasStart = Number.isFinite(startMs);
  const hasEnd = Number.isFinite(endMs);

  if (status === 'paused') {
    return {
      state: 'ELECTION_SUSPENDED' as const,
      label: 'ELECTION SUSPENDED',
      sublabel: 'Voting is temporarily paused by electoral administration.',
      countdownTargetIso: null,
      remainingSeconds: null,
      startDate: election?.startDate || null,
      endDate: election?.endDate || null,
    };
  }

  if (status === 'closed') {
    return {
      state: hasApprovedReport ? ('ELECTION_COMPLETED' as const) : ('ELECTION_CLOSED' as const),
      label: hasApprovedReport ? 'ELECTION COMPLETED & CERTIFIED' : 'ELECTION CLOSED',
      sublabel: hasApprovedReport
        ? 'Official voting has closed and certified results are approved.'
        : 'Official voting period has ended.',
      countdownTargetIso: null,
      remainingSeconds: 0,
      startDate: election?.startDate || null,
      endDate: election?.endDate || null,
    };
  }

  if (hasStart && serverNowMs < startMs) {
    return {
      state: 'BEFORE_ELECTION' as const,
      label: 'ELECTION OPENS IN',
      sublabel: 'Voting scheduled to commence automatically at start time.',
      countdownTargetIso: new Date(startMs).toISOString(),
      remainingSeconds: Math.max(0, Math.floor((startMs - serverNowMs) / 1000)),
      startDate: election?.startDate || null,
      endDate: election?.endDate || null,
    };
  }

  if (status === 'upcoming' || status === 'draft') {
    return {
      state: 'BEFORE_ELECTION' as const,
      label: 'BEFORE ELECTION',
      sublabel: 'Awaiting official election activation and opening schedule.',
      countdownTargetIso: hasStart ? new Date(startMs).toISOString() : null,
      remainingSeconds: hasStart ? Math.max(0, Math.floor((startMs - serverNowMs) / 1000)) : null,
      startDate: election?.startDate || null,
      endDate: election?.endDate || null,
    };
  }

  if (hasEnd && serverNowMs >= endMs) {
    return {
      state: hasApprovedReport ? ('ELECTION_COMPLETED' as const) : ('ELECTION_CLOSED' as const),
      label: hasApprovedReport ? 'ELECTION COMPLETED' : 'ELECTION CLOSED',
      sublabel: 'Configured voting closing time has been reached.',
      countdownTargetIso: null,
      remainingSeconds: 0,
      startDate: election?.startDate || null,
      endDate: election?.endDate || null,
    };
  }

  return {
    state: 'ELECTION_ACTIVE' as const,
    label: 'ELECTION CLOSES IN',
    sublabel: 'Real-time live balloting is currently underway.',
    countdownTargetIso: hasEnd ? new Date(endMs).toISOString() : null,
    remainingSeconds: hasEnd ? Math.max(0, Math.floor((endMs - serverNowMs) / 1000)) : null,
    startDate: election?.startDate || null,
    endDate: election?.endDate || null,
  };
}

function buildSituationRoomSnapshot(
  deps: SituationRoomRouterDeps,
  options: {
    electionId?: string;
    activityRange?: string;
    activityType?: string;
    eventLimit?: number;
  }
) {
  const memoryStore = deps.memoryStore;
  const allElections = Array.isArray(memoryStore.elections) ? memoryStore.elections : [];
  const targetElection = resolveTargetElection(memoryStore, options.electionId);
  if (!targetElection) return null;

  const targetId = String(targetElection.id || targetElection._id || '');
  const analytics = computeElectionAnalytics(memoryStore, targetId);
  if (!analytics) return null;

  const serverNowMs = Date.now();
  const serverTime = new Date(serverNowMs).toISOString();
  const votingAuthMode = normalizeCanonicalVotingMode(targetElection.votingAuthMode);
  const isScratchCardElection = isScratchCardMode(votingAuthMode);

  const timer = computeAuthoritativeTimer(
    targetElection,
    serverNowMs,
    analytics.hasApprovedResultsReport
  );

  const isClosedOrCompleted =
    timer.state === 'ELECTION_CLOSED' ||
    timer.state === 'ELECTION_COMPLETED' ||
    String(targetElection.status || '').toLowerCase() === 'closed';

  const allowLiveSituationRoomResults = targetElection.allowLiveSituationRoomResults !== false;
  const resultsVisible = allowLiveSituationRoomResults || isClosedOrCompleted;

  const electionLogs = (memoryStore.auditLogs || []).filter((l: any) =>
    isLogForElection(l, targetElection, allElections.length)
  );

  // Scoped election voters & scratch cards
  const votersForElection = (memoryStore.voters || []).filter((v: any) => {
    if (!v) return false;
    if (!v.electionId) return allElections.length <= 1 || targetElection.status === 'active';
    return String(v.electionId) === targetId;
  });

  const scratchCardsForElection = (memoryStore.scratchCards || []).filter(
    (c: any) => c && String(c.electionId || '') === targetId
  );

  const votesForElection = (memoryStore.votes || []).filter((v: any) => {
    if (!v) return false;
    if (!v.electionId) return allElections.length <= 1 || targetElection.status === 'active';
    return String(v.electionId) === targetId;
  });

  // Deduplicated unique successful logins
  const uniqueLoginActorKeys = new Set<string>();
  const uniqueLoginKeysToday = new Set<string>();
  const todayUtcPrefix = serverTime.slice(0, 10);

  let failedAuthenticationAttempts = 0;
  let duplicateSubmissionAttemptsBlocked = 0;

  const LOGIN_SUCCESS_ACTIONS = new Set([
    'VOTER_AUTHENTICATION_SUCCESS',
    'VOTER_PIN_SUCCESS',
    'SCRATCH_CARD_VERIFIED',
  ]);
  const LOGIN_FAILED_ACTIONS = new Set([
    'VOTER_PIN_FAILED',
    'VOTER_ACCOUNT_LOCKED',
    'VOTER_LOGIN_FAILED',
    'SCRATCH_CARD_VERIFY_FAILED',
    'SCRATCH_CARD_PHONE_MISMATCH',
  ]);
  const DUPLICATE_BLOCKED_ACTIONS = new Set([
    'VOTER_DUPLICATE_LOGIN_PREVENTED',
    'DUPLICATE_VOTE_BLOCKED',
    'SCRATCH_CARD_DUPLICATE_ATTEMPT',
    'SCRATCH_CARD_ALREADY_USED',
  ]);

  if (isScratchCardElection) {
    for (const card of scratchCardsForElection) {
      if (card.status === 'USED') {
        const key = String(card.id || card.maskedSerial || '');
        if (key) uniqueLoginActorKeys.add(`sc:${key}`);
      }
    }
    for (const v of votesForElection) {
      if (v.scratchCardId) uniqueLoginActorKeys.add(`sc:${String(v.scratchCardId)}`);
      else if (v.voterId) uniqueLoginActorKeys.add(`sc:${String(v.voterId)}`);
    }
  } else {
    for (const voter of votersForElection) {
      if (
        voter.hasVoted ||
        voter.votingStatus === 'Voted' ||
        String(voter.voting_status || '').toLowerCase() === 'voted' ||
        voter.lastVerificationTime ||
        voter.lastVerificationMethod
      ) {
        const canonicalKey = String(voter.voterId || voter.id || '').toUpperCase();
        if (canonicalKey) {
          uniqueLoginActorKeys.add(`v:${canonicalKey}`);
          const verTs = String(voter.lastVerificationTime || voter.voteTimestamp || '');
          if (verTs.startsWith(todayUtcPrefix)) {
            uniqueLoginKeysToday.add(`v:${canonicalKey}`);
          }
        }
      }
    }
  }

  for (const log of electionLogs) {
    const action = String(log.action || '').toUpperCase();
    const logTs = String(log.timestamp || log.loginTime || '');
    const isToday = logTs.startsWith(todayUtcPrefix);

    if (LOGIN_SUCCESS_ACTIONS.has(action)) {
      let actorKey = '';
      if (action === 'SCRATCH_CARD_VERIFIED') {
        actorKey = `sc:${String(log.scratchCardId || log.maskedSerial || log.actorName || log.id)}`;
      } else {
        const rawVid = String(log.voterId || log.actorName || '').toUpperCase();
        actorKey = `v:${rawVid}`;
      }
      if (actorKey) {
        uniqueLoginActorKeys.add(actorKey);
        if (isToday) uniqueLoginKeysToday.add(actorKey);
      }
    }

    if (LOGIN_FAILED_ACTIONS.has(action)) {
      failedAuthenticationAttempts += 1;
    }
    if (DUPLICATE_BLOCKED_ACTIONS.has(action)) {
      duplicateSubmissionAttemptsBlocked += 1;
    }
  }

  const eligibleElectorate = analytics.statistics.eligibleElectorateDenominator;
  const totalVotesCast = analytics.statistics.totalRecordedBallots;
  const votesRemaining = Math.max(0, eligibleElectorate - totalVotesCast);
  const votersYetToVote = isScratchCardElection
    ? analytics.statistics.scratchCardBreakdown.cardsUnused
    : Math.max(0, analytics.statistics.totalRegisteredVoters - analytics.statistics.votersWhoVoted);
  const turnoutPercentage =
    eligibleElectorate > 0
      ? Math.min(100, Math.round((totalVotesCast / eligibleElectorate) * 10000) / 100)
      : 0;

  // Build candidate monitoring positions (honoring results embargo!)
  const positions = analytics.positions.map((pos) => {
    const topVotes = pos.candidates[0]?.votesCount ?? 0;
    const candidates = pos.candidates.map((cand) => {
      if (!resultsVisible) {
        return {
          candidateId: cand.candidateId,
          candidateNumber: cand.candidateNumber,
          fullName: cand.fullName,
          partyOrAffiliation: cand.partyOrAffiliation,
          department: cand.department,
          photoUrl: cand.photoUrl,
          votesCount: null as number | null,
          percentageOfValidVotes: null as number | null,
          rank: null as number | null,
          votesFromLeader: null as number | null,
          isLeading: false,
          isTied: false,
          isUnopposed: cand.isUnopposed,
          statusLabel: 'Embargoed',
        };
      }
      const isLeading = !pos.isTie && topVotes > 0 && cand.rank === 1;
      const isTied = pos.isTie && cand.votesCount === topVotes && topVotes > 0;
      const statusLabel = isClosedOrCompleted
        ? cand.outcomeLabel
        : pos.isUnopposed
        ? 'Unopposed'
        : pos.totalVotesCast === 0
        ? '0 Votes'
        : isTied
        ? 'Tied for Lead'
        : isLeading
        ? 'Leading'
        : `Rank #${cand.rank}`;

      return {
        candidateId: cand.candidateId,
        candidateNumber: cand.candidateNumber,
        fullName: cand.fullName,
        partyOrAffiliation: cand.partyOrAffiliation,
        department: cand.department,
        photoUrl: cand.photoUrl,
        votesCount: cand.votesCount,
        percentageOfValidVotes: cand.percentageOfValidVotes,
        rank: cand.rank,
        votesFromLeader: Math.max(0, topVotes - cand.votesCount),
        isLeading,
        isTied,
        isUnopposed: cand.isUnopposed,
        statusLabel,
      };
    });

    return {
      positionId: pos.positionId,
      positionTitle: pos.positionTitle,
      description: pos.description,
      displayOrder: pos.displayOrder,
      totalCandidates: pos.totalCandidates,
      totalVotesCast: resultsVisible ? pos.totalVotesCast : null,
      status: resultsVisible ? pos.status : 'EMBARGOED',
      isTie: resultsVisible ? pos.isTie : false,
      isUnopposed: pos.isUnopposed,
      candidates,
    };
  });

  // Activity feed filtering
  const range = String(options.activityRange || 'all').toLowerCase();
  const typeFilter = String(options.activityType || 'all').toLowerCase();
  const eventLimit = Math.min(120, Math.max(10, Number(options.eventLimit || 60)));

  const rangeCutoffMs =
    range === '15m'
      ? serverNowMs - 15 * 60 * 1000
      : range === '1h'
      ? serverNowMs - 60 * 60 * 1000
      : range === 'today'
      ? new Date(`${todayUtcPrefix}T00:00:00.000Z`).getTime()
      : 0;

  const RELEVANT_FEED_ACTIONS = new Set([
    'VOTER_AUTHENTICATION_SUCCESS',
    'VOTER_PIN_SUCCESS',
    'VOTER_PIN_FAILED',
    'VOTER_ACCOUNT_LOCKED',
    'VOTER_DUPLICATE_LOGIN_PREVENTED',
    'VOTER_ACCOUNT_UNLOCKED',
    'SCRATCH_CARD_VERIFIED',
    'SCRATCH_CARD_VERIFY_FAILED',
    'SCRATCH_CARD_PHONE_MISMATCH',
    'SCRATCH_CARD_DUPLICATE_ATTEMPT',
    'SCRATCH_CARD_ALREADY_USED',
    'CAST_VOTE',
    'VOTE_CAST',
    'DUPLICATE_VOTE_BLOCKED',
    'SITUATION_ROOM_ACCESSED',
    'SITUATION_ROOM_AUTH_FAILED',
    'SITUATION_ROOM_AUTH_LOCKED',
    'SITUATION_ROOM_EXITED',
  ]);

  const rawFeedItems: Array<{
    id: string;
    eventType: string;
    category: 'auth' | 'vote' | 'security';
    severity: 'success' | 'warning' | 'danger' | 'info';
    title: string;
    summary: string;
    actorRef: string;
    timestamp: string;
    stage: string;
  }> = [];

  for (const log of electionLogs) {
    const action = String(log.action || '').toUpperCase();
    if (!RELEVANT_FEED_ACTIONS.has(action)) continue;
    const ts = String(log.timestamp || log.loginTime || serverTime);
    const tsMs = new Date(ts).getTime();
    if (rangeCutoffMs > 0 && Number.isFinite(tsMs) && tsMs < rangeCutoffMs) continue;

    let category: 'auth' | 'vote' | 'security' = 'auth';
    let severity: 'success' | 'warning' | 'danger' | 'info' = 'info';
    let title = action.replace(/_/g, ' ');
    let summary = '';
    let actorRef = 'Participant #ANON';
    let stage = 'Authentication';

    if (action === 'VOTER_AUTHENTICATION_SUCCESS' || action === 'VOTER_PIN_SUCCESS') {
      category = 'auth';
      severity = 'success';
      title = 'Voter Verified';
      actorRef = maskActorIdentifier(log.voterId || log.actorName, 'Voter');
      summary = 'Eligible voter authenticated for ballot access.';
      stage = 'Ballot Access';
    } else if (action === 'SCRATCH_CARD_VERIFIED') {
      category = 'auth';
      severity = 'success';
      title = 'Scratch Card Verified';
      actorRef = maskActorIdentifier(log.maskedSerial || log.actorName, 'Scratch Voter');
      summary = 'Approved scratch card verified for ballot session.';
      stage = 'Ballot Access';
    } else if (action === 'VOTER_PIN_FAILED' || action === 'SCRATCH_CARD_VERIFY_FAILED' || action === 'SCRATCH_CARD_PHONE_MISMATCH') {
      category = 'security';
      severity = 'warning';
      title = 'Failed Authentication';
      actorRef = maskActorIdentifier(log.voterId || log.actorName, isScratchCardElection ? 'Card Attempt' : 'Voter');
      summary = 'Rejected invalid voting credential attempt.';
      stage = 'Security Check';
    } else if (action === 'VOTER_ACCOUNT_LOCKED') {
      category = 'security';
      severity = 'danger';
      title = 'Voter Account Locked';
      actorRef = maskActorIdentifier(log.voterId || log.actorName, 'Voter');
      summary = 'Account auto-locked after exceeding maximum failed verification attempts.';
      stage = 'Security Lockout';
    } else if (DUPLICATE_BLOCKED_ACTIONS.has(action)) {
      category = 'security';
      severity = 'danger';
      title = 'Duplicate Vote Blocked';
      actorRef = maskActorIdentifier(log.voterId || log.maskedSerial || log.actorName, isScratchCardElection ? 'Card' : 'Voter');
      summary = 'Duplicate login or ballot attempt intercepted by one-person-one-vote guard.';
      stage = 'Integrity Guard';
    } else if (action === 'CAST_VOTE' || action === 'VOTE_CAST') {
      category = 'vote';
      severity = 'success';
      title = 'Ballot Recorded';
      actorRef = isScratchCardElection
        ? 'Anonymous Scratch Ballot'
        : maskActorIdentifier(log.voterId || log.actorName, 'Voter');
      summary = 'Encrypted ballot permanently committed without exposing selections.';
      stage = 'Ballot Box';
    } else if (action.startsWith('SITUATION_ROOM_')) {
      category = 'security';
      severity = action.includes('FAILED') || action.includes('LOCKED') ? 'danger' : 'info';
      title = action === 'SITUATION_ROOM_ACCESSED'
        ? 'Situation Room Opened'
        : action === 'SITUATION_ROOM_EXITED'
        ? 'Situation Room Exited'
        : action === 'SITUATION_ROOM_AUTH_LOCKED'
        ? 'Situation Room Lockout'
        : 'Situation Room Auth Failed';
      actorRef = String(log.actorName || 'Administrator');
      summary = scrubSensitivePatterns(String(log.details || ''));
      stage = 'Command Access';
    }

    if (typeFilter !== 'all' && category !== typeFilter) continue;

    rawFeedItems.push({
      id: String(log.id || `evt-${tsMs}`),
      eventType: action,
      category,
      severity,
      title,
      summary,
      actorRef,
      timestamp: ts,
      stage,
    });
  }

  // Also synthesize anonymized BALLOT_RECORDED entries from votes if audit logs lacked CAST_VOTE (e.g. seeded ballots)
  const loggedVoteTimes = new Set(
    rawFeedItems.filter((i) => i.eventType === 'CAST_VOTE' || i.eventType === 'VOTE_CAST').map((i) => i.timestamp)
  );
  if ((typeFilter === 'all' || typeFilter === 'vote') && rawFeedItems.length < eventLimit) {
    const checkoutsForElec = (memoryStore.checkouts || []).filter((c: any) => {
      if (!c) return false;
      if (!c.electionId) return allElections.length <= 1 || targetElection.status === 'active';
      return String(c.electionId) === targetId;
    });
    for (let idx = checkoutsForElec.length - 1; idx >= 0 && rawFeedItems.length < eventLimit; idx--) {
      const chk = checkoutsForElec[idx];
      const ts = String(chk.timestamp || chk.votedAt || serverTime);
      const tsMs = new Date(ts).getTime();
      if (rangeCutoffMs > 0 && Number.isFinite(tsMs) && tsMs < rangeCutoffMs) continue;
      if (loggedVoteTimes.has(ts)) continue;
      rawFeedItems.push({
        id: `chk-evt-${String(chk.id || chk.receiptId || idx)}`,
        eventType: 'CAST_VOTE',
        category: 'vote',
        severity: 'success',
        title: 'Ballot Recorded',
        summary: 'Encrypted ballot receipt permanently committed.',
        actorRef: isScratchCardElection
          ? 'Anonymous Scratch Ballot'
          : maskActorIdentifier(chk.voterId, 'Voter'),
        timestamp: ts,
        stage: 'Ballot Box',
      });
    }
  }

  rawFeedItems.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  const activityFeed = rawFeedItems.slice(0, eventLimit);

  const activeVotingSessions = deps.getActiveVoterSessionsCount(targetId);

  const snapshot = {
    serverTime,
    serverEpochMs: serverNowMs,
    revision: situationRoomRevision,
    snapshotSequence: nextSituationRoomEventId(),
    electionsList: allElections.map((e: any) => ({
      id: String(e.id || e._id || ''),
      title: String(e.title || 'Election'),
      organization: String(e.organization || ''),
      status: String(e.status || 'active'),
      votingAuthMode: normalizeCanonicalVotingMode(e.votingAuthMode),
    })),
    election: {
      ...analytics.election,
      allowLiveSituationRoomResults,
      showResultsAfterCloseOnly: Boolean(targetElection.showResultsAfterCloseOnly),
      votingMethodLabel: getVotingMethodLabel(votingAuthMode),
    },
    timer,
    visibility: {
      allowLiveSituationRoomResults,
      resultsVisible,
      resultsEmbargoed: !resultsVisible,
      embargoMessage: !resultsVisible
        ? 'Candidate vote totals and standings are intentionally embargoed during active voting per Election Integrity Settings. Operational turnout and activity metrics remain live.'
        : null,
    },
    kpis: {
      totalRegisteredVoters: analytics.statistics.totalRegisteredVoters,
      accreditedVoters: analytics.statistics.accreditedVoters,
      eligibleElectorate,
      uniqueSuccessfulLogins: uniqueLoginActorKeys.size,
      totalVotesCast,
      totalPositionVotesCast: resultsVisible ? analytics.statistics.totalPositionVotesCast : null,
      votesRemaining,
      votersYetToVote,
      turnoutPercentage,
      totalPositions: analytics.statistics.totalPositions,
      totalCandidates: analytics.statistics.totalCandidates,
      scratchCardMetrics: analytics.statistics.scratchCardBreakdown,
    },
    activityCounters: {
      successfulLoginsToday: uniqueLoginKeysToday.size,
      successfulLoginsElection: uniqueLoginActorKeys.size,
      ballotsRecorded: totalVotesCast,
      failedAuthenticationAttempts,
      duplicateSubmissionAttemptsBlocked,
      activeVotingSessions,
    },
    positions,
    activityFeed,
  };

  return stripForbiddenSecretsDeep(snapshot);
}

export function buildSituationRoomLivePatch(
  memoryStore: any,
  getActiveVoterSessionsCount: (electionId?: string) => number,
  electionId?: string,
  ballotEventId?: string
) {
  invalidateSituationRoomSnapshotCache();
  const full = buildSituationRoomSnapshot(
    {
      memoryStore,
      getSessionFromRequest: () => null,
      verifyPassword: () => false,
      broadcastDataChange: () => {},
      ensureDatabaseHydrated: async () => false,
      getActiveVoterSessionsCount,
    },
    {
      electionId,
      activityRange: 'all',
      activityType: 'all',
      eventLimit: 10,
    }
  );
  if (!full) return null;

  const latestVoteItem =
    (full.activityFeed || []).find(
      (item: any) => item && (item.eventType === 'CAST_VOTE' || item.eventType === 'VOTE_CAST')
    ) || full.activityFeed?.[0] || null;

  return stripForbiddenSecretsDeep({
    ballotEventId: ballotEventId || nextSituationRoomEventId(),
    revision: full.revision,
    serverTime: full.serverTime,
    serverEpochMs: full.serverEpochMs,
    electionId: full.election.id,
    timer: full.timer,
    visibility: full.visibility,
    kpis: full.kpis,
    activityCounters: full.activityCounters,
    positions: full.positions,
    latestActivityItem: latestVoteItem,
  });
}

export function createSituationRoomRouter(deps: SituationRoomRouterDeps): express.Router {
  const router = express.Router();

  // Middleware: Verify both Admin Bearer session AND active Situation Room reauthentication token
  function requireSituationRoomAuth(req: express.Request, res: express.Response): {
    adminSession: NonNullable<ReturnType<SituationRoomRouterDeps['getSessionFromRequest']>>;
    srSession: SituationRoomSession;
  } | null {
    const adminSession = deps.getSessionFromRequest(req);
    if (!adminSession || adminSession.role !== 'admin') {
      res.status(401).json({
        success: false,
        code: 'ADMIN_AUTH_REQUIRED',
        requiresReauth: true,
        message: 'Administrator authentication is required.',
      });
      return null;
    }

    if (!hasSituationRoomPermission(adminSession.user)) {
      res.status(403).json({
        success: false,
        code: 'SITUATION_ROOM_FORBIDDEN',
        message: 'Access denied: Your account does not have election-monitoring permission for the Situation Room.',
      });
      return null;
    }

    const srToken = String(req.headers['x-situation-room-token'] || '').trim();
    if (!srToken) {
      res.status(401).json({
        success: false,
        code: 'SITUATION_ROOM_TOKEN_REQUIRED',
        requiresReauth: true,
        message: 'Situation Room password verification is required.',
      });
      return null;
    }

    const srSession = situationRoomSessions.get(srToken);
    if (!srSession) {
      res.status(401).json({
        success: false,
        code: 'SITUATION_ROOM_SESSION_EXPIRED',
        requiresReauth: true,
        message: 'Situation Room session not found or expired. Please re-verify your password.',
      });
      return null;
    }

    const bearerHash = hashToken(extractBearerToken(req));
    const currentAdminId = String(adminSession.user?.id || adminSession.userId || '');
    const now = Date.now();
    const isInactive = now - srSession.lastActivityAt > srSession.inactivityTimeoutMs;
    const isExpired = now > srSession.expiresAt;
    const ownerMismatch =
      srSession.adminId !== currentAdminId || srSession.bearerTokenHash !== bearerHash;

    if (isInactive || isExpired || ownerMismatch) {
      situationRoomSessions.delete(srToken);
      if (isInactive || isExpired) {
        recordSituationAuditLog(deps, {
          action: 'SITUATION_ROOM_SESSION_EXPIRED',
          details: `Situation Room monitoring session expired (${isInactive ? 'inactivity timeout' : 'max session duration'}) for ${srSession.adminName}.`,
          actorName: srSession.adminName,
          actorRole: srSession.adminRole,
          electionId: srSession.electionId,
          ipAddress: getClientIp(req),
          type: 'security',
        });
      }
      res.status(401).json({
        success: false,
        code: 'SITUATION_ROOM_SESSION_EXPIRED',
        requiresReauth: true,
        message: 'Situation Room monitoring session expired. Please reauthenticate to continue.',
      });
      return null;
    }

    srSession.lastActivityAt = now;
    return { adminSession, srSession };
  }

  // 1. Verify Admin Password & Issue Scoped Situation Room Token
  router.post('/situation-room/verify-access', async (req, res) => {
    try {
      await deps.ensureDatabaseHydrated().catch(() => false);
      const clientIp = getClientIp(req);
      const adminSession = deps.getSessionFromRequest(req);

      if (!adminSession || adminSession.role !== 'admin') {
        return res.status(401).json({
          success: false,
          message: 'Active administrator session required before entering the Situation Room.',
        });
      }

      const sessionUser = adminSession.user || {};
      const adminId = String(sessionUser.id || adminSession.userId || '');
      const adminRecord = (deps.memoryStore.admins || []).find(
        (a: any) =>
          a &&
          (String(a.id) === adminId ||
            (sessionUser.email && String(a.email || '').toLowerCase() === String(sessionUser.email).toLowerCase()) ||
            (sessionUser.username && String(a.username || '').toLowerCase() === String(sessionUser.username).toLowerCase()))
      );

      if (!adminRecord || String(adminRecord.status || 'active').toLowerCase() === 'disabled') {
        return res.status(403).json({
          success: false,
          message: 'Administrator account is disabled or unavailable.',
        });
      }

      const actorName = String(adminRecord.name || sessionUser.name || 'Administrator');
      const actorRoleLabel =
        String(adminRecord.role || 'admin').toLowerCase() === 'super_admin'
          ? 'Super Admin'
          : String(adminRecord.role || 'admin').toLowerCase() === 'observer'
          ? 'Observer'
          : 'Admin';

      const requestedElectionId = String(req.body?.electionId || '').trim();
      const targetElection = resolveTargetElection(deps.memoryStore, requestedElectionId);
      const targetElectionId = String(targetElection?.id || targetElection?._id || '');

      if (!hasSituationRoomPermission(adminRecord)) {
        recordSituationAuditLog(deps, {
          action: 'SITUATION_ROOM_AUTH_FAILED',
          details: `Unauthorized Situation Room access blocked for "${actorName}" (Role: ${actorRoleLabel}).`,
          actorName,
          actorRole: actorRoleLabel,
          electionId: targetElectionId,
          ipAddress: clientIp,
          verificationResult: 'forbidden',
        });
        return res.status(403).json({
          success: false,
          message: 'Access denied: Only authorized Administrators and Super Administrators with monitoring permission can enter the Election Situation Room.',
        });
      }

      const attemptKeys = [`admin:${adminRecord.id}:${clientIp}`, `admin:${adminRecord.id}`];
      const now = Date.now();
      for (const key of attemptKeys) {
        const existingState = failedAttemptsStore.get(key);
        if (existingState && existingState.lockedUntil > now) {
          const retryAfterSeconds = Math.ceil((existingState.lockedUntil - now) / 1000);
          return res.status(429).json({
            success: false,
            locked: true,
            retryAfterSeconds,
            lockedUntil: new Date(existingState.lockedUntil).toISOString(),
            message: `Too many failed Situation Room verification attempts. Access temporarily locked for ${Math.ceil(retryAfterSeconds / 60)} minute(s).`,
          });
        }
      }

      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!rawPassword) {
        return res.status(400).json({
          success: false,
          message: 'Current administrator password is required.',
        });
      }

      const isPasswordValid = deps.verifyPassword(rawPassword, adminRecord.password || '');
      if (!isPasswordValid) {
        let highestCount = 0;
        let lockedUntil = 0;

        for (const key of attemptKeys) {
          const current = failedAttemptsStore.get(key);
          const freshWindow = !current || now - current.firstAttemptAt > ATTEMPT_WINDOW_MS;
          const nextCount = freshWindow ? 1 : current.count + 1;
          const nextLockedUntil = nextCount >= MAX_FAILED_PASSWORD_ATTEMPTS ? now + LOCKOUT_DURATION_MS : 0;
          failedAttemptsStore.set(key, {
            count: nextCount,
            firstAttemptAt: freshWindow ? now : current.firstAttemptAt,
            lockedUntil: nextLockedUntil,
          });
          if (nextCount > highestCount) highestCount = nextCount;
          if (nextLockedUntil > lockedUntil) lockedUntil = nextLockedUntil;
        }

        const isNowLocked = lockedUntil > now;
        const attemptsRemaining = Math.max(0, MAX_FAILED_PASSWORD_ATTEMPTS - highestCount);

        recordSituationAuditLog(deps, {
          action: isNowLocked ? 'SITUATION_ROOM_AUTH_LOCKED' : 'SITUATION_ROOM_AUTH_FAILED',
          details: isNowLocked
            ? `Situation Room verification locked for "${actorName}" after ${MAX_FAILED_PASSWORD_ATTEMPTS} failed password attempts.`
            : `Failed Situation Room password verification attempt for "${actorName}". ${attemptsRemaining} attempt(s) remaining before temporary lockout.`,
          actorName,
          actorRole: actorRoleLabel,
          electionId: targetElectionId,
          ipAddress: clientIp,
          verificationResult: isNowLocked ? 'locked' : 'failed',
        });

        deps.broadcastDataChange('situation_room_event', {
          eventId: nextSituationRoomEventId(),
          eventType: isNowLocked ? 'SITUATION_ROOM_AUTH_LOCKED' : 'SITUATION_ROOM_AUTH_FAILED',
          electionId: targetElectionId,
        });

        if (isNowLocked) {
          const retryAfterSeconds = Math.ceil((lockedUntil - now) / 1000);
          return res.status(429).json({
            success: false,
            locked: true,
            retryAfterSeconds,
            lockedUntil: new Date(lockedUntil).toISOString(),
            attemptsRemaining: 0,
            message: `Situation Room access temporarily locked after ${MAX_FAILED_PASSWORD_ATTEMPTS} failed attempts. Try again in 15 minutes.`,
          });
        }

        return res.status(401).json({
          success: false,
          locked: false,
          attemptsRemaining,
          maxAttempts: MAX_FAILED_PASSWORD_ATTEMPTS,
          message: `Invalid administrator password. ${attemptsRemaining} attempt(s) remaining before temporary lockout.`,
        });
      }

      // Clear failed attempts on valid authentication
      for (const key of attemptKeys) {
        failedAttemptsStore.delete(key);
      }

      // Prune stale Situation Room sessions
      for (const [tok, sess] of situationRoomSessions.entries()) {
        if (now > sess.expiresAt || now - sess.lastActivityAt > sess.inactivityTimeoutMs) {
          situationRoomSessions.delete(tok);
        }
      }

      const srToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = now + SESSION_MAX_LIFETIME_MS;
      const bearerHash = hashToken(extractBearerToken(req));

      situationRoomSessions.set(srToken, {
        token: srToken,
        adminId: String(adminRecord.id),
        adminName: actorName,
        adminEmail: String(adminRecord.email || ''),
        adminRole: actorRoleLabel,
        bearerTokenHash: bearerHash,
        electionId: targetElectionId,
        createdAt: now,
        lastActivityAt: now,
        expiresAt,
        inactivityTimeoutMs: SESSION_INACTIVITY_TIMEOUT_MS,
        viewLoggedForElections: new Set([targetElectionId]),
      });

      recordSituationAuditLog(deps, {
        action: 'SITUATION_ROOM_ACCESSED',
        details: `Administrator "${actorName}" verified password and entered Live Election Situation Room for "${targetElection?.title || 'Election'}".`,
        actorName,
        actorRole: actorRoleLabel,
        electionId: targetElectionId,
        ipAddress: clientIp,
        verificationResult: 'success',
      });

      return res.json({
        success: true,
        situationRoomToken: srToken,
        expiresAt: new Date(expiresAt).toISOString(),
        inactivityTimeoutMs: SESSION_INACTIVITY_TIMEOUT_MS,
        serverTime: new Date(now).toISOString(),
        admin: {
          id: adminRecord.id,
          name: actorName,
          email: adminRecord.email,
          role: adminRecord.role,
          roleLabel: actorRoleLabel,
        },
        electionId: targetElectionId,
      });
    } catch (error: any) {
      return res.status(500).json({
        success: false,
        message: error?.message || 'Unable to verify Situation Room access.',
      });
    }
  });

  // 2. Heartbeat / Session Refresh
  router.post('/situation-room/heartbeat', (req, res) => {
    const auth = requireSituationRoomAuth(req, res);
    if (!auth) return;
    const now = Date.now();
    const inactivityRemaining = Math.max(
      0,
      Math.floor((auth.srSession.lastActivityAt + auth.srSession.inactivityTimeoutMs - now) / 1000)
    );
    return res.json({
      success: true,
      serverTime: new Date(now).toISOString(),
      inactivityTimeoutMs: auth.srSession.inactivityTimeoutMs,
      remainingInactivitySeconds: inactivityRemaining,
    });
  });

  // 3. Exit & Revoke Situation Room Session
  router.post('/situation-room/exit', (req, res) => {
    const adminSession = deps.getSessionFromRequest(req);
    const srToken = String(req.headers['x-situation-room-token'] || '').trim();
    const existing = srToken ? situationRoomSessions.get(srToken) : null;
    if (srToken) {
      situationRoomSessions.delete(srToken);
    }
    if (existing || (adminSession && adminSession.role === 'admin')) {
      const actorName = existing?.adminName || String(adminSession?.user?.name || 'Administrator');
      const actorRole = existing?.adminRole || 'Admin';
      recordSituationAuditLog(deps, {
        action: 'SITUATION_ROOM_EXITED',
        details: `Administrator "${actorName}" exited the Live Election Situation Room.`,
        actorName,
        actorRole,
        electionId: existing?.electionId || String(req.body?.electionId || ''),
        ipAddress: getClientIp(req),
        type: 'security',
      });
    }
    return res.json({ success: true });
  });

  // 4. Authoritative Situation Room Snapshot (Cached by Revision to Avoid Redundant DB/CPU Work)
  router.get('/situation-room/snapshot', async (req, res) => {
    try {
      const auth = requireSituationRoomAuth(req, res);
      if (!auth) return;

      const forceReconcile = String(req.query.reconcile || '') === '1';
      if (forceReconcile || snapshotCache.size === 0) {
        await deps.ensureDatabaseHydrated().catch(() => false);
      }

      const electionId = typeof req.query.electionId === 'string' ? req.query.electionId.trim() : '';
      const activityRange = typeof req.query.activityRange === 'string' ? req.query.activityRange : 'all';
      const activityType = typeof req.query.activityType === 'string' ? req.query.activityType : 'all';
      const eventLimit = Number(req.query.eventLimit || 60);

      const cacheKey = `${electionId || 'default'}:${activityRange}:${activityType}:${eventLimit}`;
      const cached = snapshotCache.get(cacheKey);
      const now = Date.now();

      let snapshot =
        !forceReconcile &&
        cached &&
        cached.revision === situationRoomRevision &&
        now - cached.computedAt < SNAPSHOT_CACHE_TTL_MS
          ? cached.payload
          : null;

      if (!snapshot) {
        snapshot = buildSituationRoomSnapshot(deps, {
          electionId: electionId || undefined,
          activityRange,
          activityType,
          eventLimit,
        });
        if (snapshot) {
          snapshotCache.set(cacheKey, {
            revision: situationRoomRevision,
            computedAt: now,
            payload: snapshot,
          });
          if (snapshotCache.size > 40) {
            const firstKey = snapshotCache.keys().next().value;
            if (firstKey) snapshotCache.delete(firstKey);
          }
        }
      }

      if (!snapshot) {
        return res.status(404).json({
          success: false,
          message: 'No election configured for monitoring.',
        });
      }

      const activeId = String(snapshot.election.id || '');
      if (activeId && !auth.srSession.viewLoggedForElections.has(activeId)) {
        auth.srSession.viewLoggedForElections.add(activeId);
        recordSituationAuditLog(deps, {
          action: 'SITUATION_ROOM_ACCESSED',
          details: `Administrator "${auth.srSession.adminName}" switched Situation Room view to "${snapshot.election.title}".`,
          actorName: auth.srSession.adminName,
          actorRole: auth.srSession.adminRole,
          electionId: activeId,
          ipAddress: getClientIp(req),
          verificationResult: 'success',
        });
      }

      return res.json({
        success: true,
        ...snapshot,
        serverTime: new Date().toISOString(),
        serverEpochMs: Date.now(),
      });
    } catch (error: any) {
      return res.status(500).json({
        success: false,
        message: error?.message || 'Failed to compute Situation Room snapshot.',
      });
    }
  });

  // 5. Authorized Monitoring Summary Export (Zero Secrets, Audited)
  router.get('/situation-room/export', async (req, res) => {
    try {
      await deps.ensureDatabaseHydrated().catch(() => false);
      const auth = requireSituationRoomAuth(req, res);
      if (!auth) return;

      const electionId = typeof req.query.electionId === 'string' ? req.query.electionId.trim() : '';
      const format = String(req.query.format || 'json').toLowerCase() === 'csv' ? 'csv' : 'json';

      const snapshot = buildSituationRoomSnapshot(deps, {
        electionId: electionId || undefined,
        activityRange: 'all',
        activityType: 'all',
        eventLimit: 100,
      });

      if (!snapshot) {
        return res.status(404).json({ success: false, message: 'Election not found.' });
      }

      recordSituationAuditLog(deps, {
        action: 'SITUATION_ROOM_SUMMARY_EXPORTED',
        details: `Administrator "${auth.srSession.adminName}" exported Situation Room summary (${format.toUpperCase()}) for "${snapshot.election.title}".`,
        actorName: auth.srSession.adminName,
        actorRole: auth.srSession.adminRole,
        electionId: String(snapshot.election.id || ''),
        ipAddress: getClientIp(req),
        type: 'admin',
      });

      if (format === 'csv') {
        const lines: string[] = [];
        const esc = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;
        lines.push('G-VOX LIVE ELECTION SITUATION ROOM SUMMARY');
        lines.push(`Election,${esc(snapshot.election.title)}`);
        lines.push(`Organization,${esc(snapshot.election.organization)}`);
        lines.push(`Reference,${esc(snapshot.election.referenceNumber)}`);
        lines.push(`Status,${esc(snapshot.timer.state)}`);
        lines.push(`Generated At (UTC),${esc(snapshot.serverTime)}`);
        lines.push(`Exported By,${esc(auth.srSession.adminName)}`);
        lines.push('');
        lines.push('OPERATIONAL METRIC,VALUE');
        lines.push(`Eligible Electorate,${snapshot.kpis.eligibleElectorate}`);
        lines.push(`Unique Successful Logins,${snapshot.kpis.uniqueSuccessfulLogins}`);
        lines.push(`Total Votes Cast (Ballots),${snapshot.kpis.totalVotesCast}`);
        lines.push(`Votes Remaining,${snapshot.kpis.votesRemaining}`);
        lines.push(`Voter Turnout (%),${snapshot.kpis.turnoutPercentage}`);
        lines.push(`Voters Yet To Vote,${snapshot.kpis.votersYetToVote}`);
        lines.push(`Failed Authentication Attempts,${snapshot.activityCounters.failedAuthenticationAttempts}`);
        lines.push(`Duplicate Attempts Blocked,${snapshot.activityCounters.duplicateSubmissionAttemptsBlocked}`);
        lines.push(`Active Voting Sessions,${snapshot.activityCounters.activeVotingSessions}`);
        lines.push('');
        if (snapshot.visibility.resultsEmbargoed) {
          lines.push('CANDIDATE STANDINGS,EMBARGOED BY ELECTION INTEGRITY POLICY');
        } else {
          lines.push('POSITION,RANK,CANDIDATE NAME,AFFILIATION,VOTES RECEIVED,SHARE (%),STATUS');
          for (const pos of snapshot.positions) {
            for (const cand of pos.candidates) {
              lines.push(
                [
                  esc(pos.positionTitle),
                  esc(cand.rank ?? ''),
                  esc(cand.fullName),
                  esc(cand.partyOrAffiliation),
                  esc(cand.votesCount ?? 0),
                  esc(cand.percentageOfValidVotes ?? 0),
                  esc(cand.statusLabel),
                ].join(',')
              );
            }
          }
        }
        const safeSlug = String(snapshot.election.title || 'election')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 40);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="gvox-situation-room-${safeSlug || 'summary'}.csv"`
        );
        return res.send(lines.join('\n'));
      }

      return res.json({
        success: true,
        exportedAt: snapshot.serverTime,
        exportedBy: auth.srSession.adminName,
        summary: snapshot,
      });
    } catch (error: any) {
      return res.status(500).json({
        success: false,
        message: error?.message || 'Failed to export Situation Room summary.',
      });
    }
  });

  return router;
}
