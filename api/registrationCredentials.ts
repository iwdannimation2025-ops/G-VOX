import crypto from 'crypto';
import {
  ONE_PAGE_SMS_LIMIT_ERROR,
  calculateSmsSegmentsServer,
  deriveDefaultOfficialSiteLinkServer,
  dispatchSmsViaGateway,
  fetchSmsLive247MessageStatus,
  getSmsConfigSummary,
  normalizeNigerianProviderPhone,
  prepareAndValidateOnePageSmsServer,
  resolveOfficialSmsLinkFromStore,
} from './smsService.js';
import {
  formatGovVotingCode,
  generateVotingAccessCode,
  isValidGovVotingPinInput,
} from './votingCodeService.js';
import {
  formatWat12hDateTime,
  formatWat12hTime,
  formatWatLongDate,
} from './scheduleUtils.js';
import { persistBatchVotersToSupabase, persistToSupabase } from './db.js';

export type RegistrationSmsStatus =
  | 'pending'
  | 'submitted'
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'rejected';
export type CredentialStatus = 'inactive' | 'active' | 'used' | 'disabled';

// In-memory concurrency locks to prevent duplicate registration or duplicate credential SMS dispatches
const registrationIdempotencyLocks = new Set<string>();
const resendDispatchLocks = new Set<string>();

// Stable server-side AES-256-GCM key derivation strictly for failed-SMS retry cipher
// Uses configured server secret when present; falls back to a process-scoped ephemeral key
// if unset so no static secret is ever hardcoded in source.
const EPHEMERAL_RETRY_FALLBACK = crypto.randomBytes(32);

function getRetryCipherKey(): Buffer {
  const configuredSecret =
    process.env.REGISTRATION_CIPHER_KEY ||
    process.env.SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SMS_API_KEY ||
    '';
  if (configuredSecret.trim().length > 0) {
    return crypto.createHash('sha256').update(`gvox-reg-retry:${configuredSecret}`).digest();
  }
  return EPHEMERAL_RETRY_FALLBACK;
}

export function encryptPinForRetry(pin: string): string {
  const key = getRetryCipherKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(pin), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptPinForRetry(ciphertext?: string | null): string | null {
  if (!ciphertext || typeof ciphertext !== 'string') return null;
  const parts = ciphertext.split(':');
  if (parts.length !== 3) return null;
  try {
    const key = getRetryCipherKey();
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const payload = Buffer.from(parts[2], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(payload), decipher.final()]).toString('utf8');
    if (isValidGovVotingPinInput(decrypted)) {
      return formatGovVotingCode(decrypted, 'VOTING_PIN');
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Collects every recoverable G-VOX Voting Access Code already assigned in an election
 * so newly generated codes can never repeat an existing voter's code.
 */
export function collectExistingVotingAccessCodes(existingVoters: any[], electionId?: string): Set<string> {
  const codes = new Set<string>();
  for (const voter of existingVoters || []) {
    if (!voter || typeof voter !== 'object') continue;
    if (
      electionId &&
      voter.electionId &&
      voter.electionId !== 'elec-default' &&
      String(voter.electionId) !== String(electionId)
    ) {
      continue;
    }
    const recovered = decryptPinForRetry(voter.registrationPinCiphertext);
    if (recovered) codes.add(recovered.toUpperCase());
    const plain = String(voter.voterPin || voter.pin || '').trim();
    if (plain) codes.add(formatGovVotingCode(plain, 'VOTING_PIN').toUpperCase());
  }
  return codes;
}

/**
 * Generates a new GVOX-XXXX-XXXX code that is not already present in the supplied set,
 * then records it in the set so later codes in the same batch stay unique too.
 */
export function generateUniqueVotingAccessCode(existingCodes: Set<string>): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = generateVotingAccessCode();
    const key = candidate.toUpperCase();
    if (!existingCodes.has(key)) {
      existingCodes.add(key);
      return candidate;
    }
  }
  // Cryptographic fallback: 32^8 space makes this branch practically unreachable.
  return generateVotingAccessCode();
}

/**
 * Convenience wrapper that builds the election's existing-code set and generates a
 * non-duplicate GVOX-XXXX-XXXX code for that election.
 */
export function generateUniqueVotingAccessCodeForElection(existingVoters: any[], electionId?: string): string {
  return generateUniqueVotingAccessCode(collectExistingVotingAccessCodes(existingVoters, electionId));
}

export function generateUniqueVoterIdServer(fullName: string, existingVoters: any[]): string {
  const existingSet = new Set(
    (existingVoters || [])
      .map((v) => String(v?.voterId || '').trim().toUpperCase())
      .filter(Boolean)
  );
  let maxSeq = 1000;
  for (const v of existingVoters || []) {
    const m = String(v?.voterId || '').match(/VTR-(\d+)/i);
    if (m && m[1]) {
      const num = parseInt(m[1], 10);
      if (!isNaN(num) && num > maxSeq && num < 100000) maxSeq = num;
    }
  }
  const cleanName = String(fullName || '').trim();
  const initial = (cleanName ? cleanName.charAt(0).toUpperCase().replace(/[^A-Z]/, 'V') : 'V') || 'V';
  let seq = maxSeq + 1;
  let candidate = `VTR-${seq}${initial}`;
  while (existingSet.has(candidate.toUpperCase())) {
    seq++;
    candidate = `VTR-${seq}${initial}`;
  }
  return candidate;
}

/**
 * Strips all secret credential fields (plaintext pin, voterPin, pinHash, retry ciphertext)
 * before any voter record leaves the backend API.
 */
export function sanitizeVoterForClient<T extends Record<string, any>>(voter: T): T {
  if (!voter || typeof voter !== 'object') return voter;
  const {
    pin: _pin,
    voterPin: _voterPin,
    pinHash: _pinHash,
    registrationPinCiphertext: _cipher,
    ...rest
  } = voter;
  return {
    ...rest,
    hasPinConfigured: Boolean(voter.pinHash || voter.pin || voter.voterPin),
    pinMasked: 'GVOX-••••-••••',
    credentialType: voter.credentialType || 'VOTING_PIN',
    registrationSmsStatus: normalizeRegistrationSmsStatus(voter.registrationSmsStatus),
    credentialsActive: Boolean(voter.credentialsActive),
    credentialStatus: normalizeCredentialStatus(voter),
  } as unknown as T;
}

export function normalizeRegistrationSmsStatus(raw?: string | null): RegistrationSmsStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'delivered') return 'delivered';
  if (s === 'rejected' || s.includes('dnd')) return 'rejected';
  if (s === 'failed' || s === 'expired') return 'failed';
  if (s === 'submitted') return 'submitted';
  if (s === 'sent') return 'sent';
  return 'pending';
}

export function normalizeCredentialStatus(voter: any): CredentialStatus {
  if (!voter) return 'inactive';
  if (voter.hasVoted || voter.votingStatus === 'Voted' || voter.voting_status === 'voted') {
    return 'used';
  }
  if (voter.status === 'disabled' || voter.status === 'suspended' || voter.isLocked) {
    return 'disabled';
  }
  if (voter.credentialsActive === true && voter.credentialStatus === 'active') {
    return 'active';
  }
  return 'inactive';
}

export interface ElectionActivationWindowState {
  active: boolean;
  state: 'open' | 'upcoming' | 'paused' | 'closed' | 'draft';
  reason: string;
  opensAtIso?: string;
}

export function isElectionVotingActiveNow(election: any): ElectionActivationWindowState {
  if (!election || (!election.id && !election._id)) {
    return {
      active: false,
      state: 'draft',
      reason: 'No active election configuration found.',
    };
  }

  if (election.isWorkClosed) {
    return {
      active: false,
      state: 'paused',
      reason: 'Electoral voting is currently locked by the Administrator.',
    };
  }

  const status = String(election.status || 'upcoming').trim().toLowerCase();
  const startRaw = election.startDate || election.votingStartDate || election.voting_start;
  const endRaw = election.endDate || election.votingEndDate || election.voting_end;
  const startMs = startRaw ? new Date(startRaw).getTime() : NaN;
  const endMs = endRaw ? new Date(endRaw).getTime() : NaN;
  const now = Date.now();

  if (status === 'closed' || status === 'completed') {
    const endLabel = !isNaN(endMs)
      ? `${formatWat12hTime(new Date(endMs).toISOString())} on ${formatWatLongDate(new Date(endMs).toISOString())} (WAT)`
      : null;
    return {
      active: false,
      state: 'closed',
      reason: endLabel
        ? `Voting has officially closed at ${endLabel}.`
        : 'Voting for this election has closed.',
    };
  }
  if (status === 'paused') {
    return {
      active: false,
      state: 'paused',
      reason: 'Voting is currently paused by the administrator.',
    };
  }

  // Strictly keep voting CLOSED whenever voting dates are blank/unconfigured
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return {
      active: false,
      state: 'draft',
      reason: 'Schedule Not Configured — Voting remains closed until opening and closing dates are saved by the administrator.',
    };
  }

  if (status !== 'active') {
    const startIso = new Date(startMs).toISOString();
    return {
      active: false,
      state: status === 'draft' ? 'draft' : 'upcoming',
      opensAtIso: startIso,
      reason: `Voting has not opened yet. Voting opens at ${formatWat12hTime(startIso)} on ${formatWatLongDate(startIso)} (WAT).`,
    };
  }

  // Election status === 'active' -> check configured voting schedule
  if (now < startMs) {
    const startIso = new Date(startMs).toISOString();
    return {
      active: false,
      state: 'upcoming',
      opensAtIso: startIso,
      reason: `Voting has not opened yet. Voting opens at ${formatWat12hTime(startIso)} on ${formatWatLongDate(startIso)} (WAT).`,
    };
  }

  if (now >= endMs) {
    const endIso = new Date(endMs).toISOString();
    return {
      active: false,
      state: 'closed',
      reason: `Voting has officially closed at ${formatWat12hTime(endIso)} on ${formatWatLongDate(endIso)} (WAT).`,
    };
  }

  return {
    active: true,
    state: 'open',
    reason: 'Voting is open.',
  };
}

export function resolveElectionLabel(election: any): string {
  const org = String(election?.organization || '').trim();
  const title = String(election?.title || '').trim();
  if (org && title && org.toLowerCase() !== title.toLowerCase()) {
    return `${org} — ${title}`;
  }
  return title || org || 'G-VOX Electoral Commission';
}

export function buildOfficialVoterCredentialsSmsMessage(params: {
  fullName: string;
  voterId: string;
  votersCode: string;
  electionName?: string;
}): string {
  const voterName = String(params.fullName || 'Voter').trim() || 'Voter';
  const electionName = String(params.electionName || 'G-VOX Election').trim() || 'G-VOX Election';
  const voterId = String(params.voterId || '').trim();
  const rawVotersCode = String(params.votersCode || '').trim();
  const votersCode = rawVotersCode.startsWith('[')
    ? rawVotersCode
    : formatGovVotingCode(rawVotersCode, 'VOTING_PIN');

  return [
    'G-VOX VOTING PLATFORM',
    `Dear ${voterName},`,
    `Your voting credentials for ${electionName} are:`,
    `Voter ID: ${voterId}`,
    `G-VOX Voting Access Code: ${votersCode}`,
    'Please keep these details secure. Use them to access the appropriate voting process for your election.',
    'Thank you.',
    'G-VOX Election Management System.',
  ].join('\n');
}

export function buildRegistrationCredentialsSmsMessage(params: {
  fullName: string;
  voterId: string;
  pin: string;
  election?: any;
  organisationElectionName?: string;
  siteLink?: string;
}): string {
  const electionName =
    String(
      params.organisationElectionName ||
        params.election?.title ||
        params.election?.organization ||
        'G-VOX Election'
    ).trim() || 'G-VOX Election';

  return buildOfficialVoterCredentialsSmsMessage({
    fullName: params.fullName,
    voterId: params.voterId,
    votersCode: params.pin,
    electionName,
  });
}

export async function recordCredentialAuditLog(params: {
  memoryStore: any;
  actorName: string;
  actorRole: string;
  action: string;
  details: string;
  voterId?: string;
  electionId?: string;
  ipAddress?: string;
  status?: string;
  broadcastDataChange?: (event: string, data: any) => void;
}) {
  const nowIso = new Date().toISOString();
  const log = {
    id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    actorName: params.actorName || 'System',
    actorRole: params.actorRole || 'System',
    action: params.action,
    details: params.details,
    voterId: params.voterId,
    electionId: params.electionId,
    ipAddress: params.ipAddress || '127.0.0.1',
    timestamp: nowIso,
    type: 'voter' as const,
    status: params.status || 'SUCCESS',
  };
  if (!Array.isArray(params.memoryStore.auditLogs)) {
    params.memoryStore.auditLogs = [];
  }
  params.memoryStore.auditLogs.unshift(log);
  await persistToSupabase('audit_logs', log.id, log).catch(() => {});
  if (params.broadcastDataChange) {
    params.broadcastDataChange('audit_log_created', { log });
  }
  return log;
}

export function findElectionForVoter(memoryStore: any, voter: any): any {
  const elections = Array.isArray(memoryStore?.elections) ? memoryStore.elections : [];
  if (voter?.electionId) {
    const exact = elections.find((e: any) => e?.id === voter.electionId || e?._id === voter.electionId);
    if (exact) return exact;
  }
  return elections.find((e: any) => e?.status === 'active') || elections[0] || null;
}

/**
 * Synchronizes voter credential activation state when an election opens/pauses/closes
 * or reaches its configured voting schedule.
 */
export async function syncVoterCredentialActivationForElection(params: {
  election: any;
  memoryStore: any;
  actorName?: string;
  actorRole?: string;
  ipAddress?: string;
  broadcastDataChange?: (event: string, data: any) => void;
}): Promise<{ activatedCount: number; deactivatedCount: number; windowState: ElectionActivationWindowState }> {
  const { election, memoryStore, broadcastDataChange } = params;
  const windowState = isElectionVotingActiveNow(election);
  const voters = Array.isArray(memoryStore?.voters) ? memoryStore.voters : [];
  const allElections = Array.isArray(memoryStore?.elections) ? memoryStore.elections : [];
  const targetElectionId = String(election?.id || election?._id || '');
  const nowIso = new Date().toISOString();

  const belongsToElection = (v: any) => {
    if (!v) return false;
    const vElecId = String(v.electionId || '').trim();
    if (!vElecId || vElecId === 'elec-default') {
      // Single/default election voters follow active or primary election
      return !targetElectionId || allElections.length <= 1 || allElections[0]?.id === targetElectionId || election?.status === 'active';
    }
    return vElecId === targetElectionId;
  };

  const changedVoters: any[] = [];
  let activatedCount = 0;
  let deactivatedCount = 0;

  for (const v of voters) {
    if (!belongsToElection(v)) continue;
    const isBlockedAccount =
      v.status === 'disabled' ||
      v.status === 'suspended' ||
      v.status === 'pending_approval' ||
      Boolean(v.isLocked);
    const hasVoted = Boolean(v.hasVoted || v.votingStatus === 'Voted' || v.voting_status === 'voted');

    if (hasVoted) {
      if (v.credentialsActive || v.credentialStatus !== 'used') {
        v.credentialsActive = false;
        v.credentialStatus = 'used';
        changedVoters.push(v);
      }
      continue;
    }

    if (isBlockedAccount) {
      if (v.credentialsActive) {
        v.credentialsActive = false;
        v.credentialStatus = v.status === 'pending_approval' ? 'inactive' : 'disabled';
        changedVoters.push(v);
        deactivatedCount++;
      }
      continue;
    }

    if (windowState.active) {
      if (!v.credentialsActive || v.credentialStatus !== 'active') {
        v.credentialsActive = true;
        v.credentialStatus = 'active';
        v.credentialActivatedAt = nowIso;
        changedVoters.push(v);
        activatedCount++;
      }
    } else {
      if (v.credentialsActive || v.credentialStatus === 'active') {
        v.credentialsActive = false;
        v.credentialStatus = 'inactive';
        changedVoters.push(v);
        deactivatedCount++;
      }
    }
  }

  if (changedVoters.length > 0) {
    await persistBatchVotersToSupabase(changedVoters).catch(() => {});
  }

  if (activatedCount > 0) {
    await recordCredentialAuditLog({
      memoryStore,
      actorName: params.actorName || 'Electoral Scheduler',
      actorRole: params.actorRole || 'System',
      action: 'VOTER_CREDENTIALS_ACTIVATED',
      details: `Automatically activated login credentials for ${activatedCount} eligible voter(s) in election "${resolveElectionLabel(election)}" (${targetElectionId || 'default'}).`,
      electionId: targetElectionId,
      ipAddress: params.ipAddress,
      broadcastDataChange,
    });
    if (broadcastDataChange) {
      broadcastDataChange('voters_credentials_activated', {
        electionId: targetElectionId,
        activatedCount,
      });
    }
  } else if (deactivatedCount > 0) {
    await recordCredentialAuditLog({
      memoryStore,
      actorName: params.actorName || 'Electoral Scheduler',
      actorRole: params.actorRole || 'System',
      action: 'VOTER_CREDENTIALS_DEACTIVATED',
      details: `Deactivated login credentials for ${deactivatedCount} voter(s) in election "${resolveElectionLabel(election)}" (${windowState.state}).`,
      electionId: targetElectionId,
      ipAddress: params.ipAddress,
      broadcastDataChange,
    });
    if (broadcastDataChange) {
      broadcastDataChange('voters_credentials_deactivated', {
        electionId: targetElectionId,
        deactivatedCount,
      });
    }
  }

  return { activatedCount, deactivatedCount, windowState };
}

export async function ensureScheduledVoterActivation(
  memoryStore: any,
  broadcastDataChange?: (event: string, data: any) => void
): Promise<void> {
  const elections = Array.isArray(memoryStore?.elections) ? memoryStore.elections : [];
  for (const elec of elections) {
    if (!elec) continue;
    const ws = isElectionVotingActiveNow(elec);
    if (ws.active) {
      const hasInactiveEligible = (memoryStore.voters || []).some((v: any) => {
        if (!v) return false;
        const matches =
          !v.electionId || v.electionId === 'elec-default' || v.electionId === elec.id || v.electionId === elec._id;
        if (!matches) return false;
        if (
          v.hasVoted ||
          v.votingStatus === 'Voted' ||
          v.status === 'disabled' ||
          v.status === 'suspended' ||
          v.status === 'pending_approval' ||
          v.isLocked
        ) {
          return false;
        }
        return !v.credentialsActive || v.credentialStatus !== 'active';
      });
      if (hasInactiveEligible) {
        await syncVoterCredentialActivationForElection({
          election: elec,
          memoryStore,
          actorName: 'Automated Election Schedule',
          actorRole: 'System',
          broadcastDataChange,
        });
      }
    } else if (elec.status === 'closed' || elec.status === 'paused' || elec.status === 'upcoming') {
      const hasStaleActive = (memoryStore.voters || []).some((v: any) => {
        if (!v) return false;
        const matches = v.electionId === elec.id || v.electionId === elec._id;
        if (!matches) return false;
        return Boolean(v.credentialsActive) && !v.hasVoted;
      });
      if (hasStaleActive) {
        await syncVoterCredentialActivationForElection({
          election: elec,
          memoryStore,
          actorName: 'Automated Election Schedule',
          actorRole: 'System',
          broadcastDataChange,
        });
      }
    }
  }
}

let isScheduledLifecycleSyncInProgress = false;

/**
 * Authoritative server-side scheduler that keeps election lifecycle status
 * (`upcoming -> active -> closed`) and voter credentials synchronized with
 * the scheduled Africa/Lagos timestamps.
 */
export async function syncScheduledElectionLifecycle(
  memoryStore: any,
  broadcastDataChange?: (event: string, data: any) => void
): Promise<{ updatedElections: number }> {
  if (isScheduledLifecycleSyncInProgress) {
    return { updatedElections: 0 };
  }
  isScheduledLifecycleSyncInProgress = true;
  let updatedElections = 0;

  try {
    const elections = Array.isArray(memoryStore?.elections) ? memoryStore.elections : [];
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    for (const elec of elections) {
      if (!elec) continue;
      const status = String(elec.status || 'upcoming').trim().toLowerCase();
      if (status === 'draft') continue;

      const startRaw = elec.startDate || elec.votingStartDate || elec.voting_start;
      const endRaw = elec.endDate || elec.votingEndDate || elec.voting_end;
      const startMs = startRaw ? new Date(startRaw).getTime() : NaN;
      const endMs = endRaw ? new Date(endRaw).getTime() : NaN;

      // 1. Auto-close any active/upcoming/paused election once its voting closing time passes
      if (
        Number.isFinite(endMs) &&
        nowMs >= endMs &&
        (status === 'active' || status === 'upcoming' || status === 'paused')
      ) {
        elec.status = 'closed';
        elec.updatedAt = nowIso;
        updatedElections++;
        await persistToSupabase('elections', elec.id || elec._id, elec).catch(() => {});
        const endIso = new Date(endMs).toISOString();
        await recordCredentialAuditLog({
          memoryStore,
          actorName: 'Automated Election Schedule',
          actorRole: 'System',
          action: 'SCHEDULED_VOTING_CLOSED',
          details: `Voting has officially closed at ${formatWat12hTime(endIso)} on ${formatWatLongDate(endIso)} (WAT) for "${elec.title || elec.id}".`,
          electionId: elec.id || elec._id,
          broadcastDataChange,
        });
        await syncVoterCredentialActivationForElection({
          election: elec,
          memoryStore,
          actorName: 'Automated Election Schedule',
          actorRole: 'System',
          broadcastDataChange,
        });
        if (broadcastDataChange) {
          broadcastDataChange('election_updated', { election: elec, reason: 'scheduled_close' });
          broadcastDataChange('schedule_status_changed', {
            electionId: elec.id || elec._id,
            status: 'closed',
            message: `Voting has officially closed at ${formatWat12hDateTime(endIso)}.`,
          });
        }
        continue;
      }

      // 2. Auto-open an 'upcoming' election once its scheduled opening arrives (before closing)
      if (
        status === 'upcoming' &&
        !elec.isWorkClosed &&
        Number.isFinite(startMs) &&
        Number.isFinite(endMs) &&
        endMs > startMs &&
        nowMs >= startMs &&
        nowMs < endMs
      ) {
        for (const other of elections) {
          if (other && (other.id || other._id) !== (elec.id || elec._id) && other.status === 'active') {
            other.status = 'closed';
            other.updatedAt = nowIso;
            await persistToSupabase('elections', other.id || other._id, other).catch(() => {});
          }
        }
        elec.status = 'active';
        elec.updatedAt = nowIso;
        updatedElections++;
        await persistToSupabase('elections', elec.id || elec._id, elec).catch(() => {});
        const startIso = new Date(startMs).toISOString();
        await recordCredentialAuditLog({
          memoryStore,
          actorName: 'Automated Election Schedule',
          actorRole: 'System',
          action: 'SCHEDULED_VOTING_OPENED',
          details: `Voting officially opened at ${formatWat12hTime(startIso)} on ${formatWatLongDate(startIso)} (WAT) for "${elec.title || elec.id}".`,
          electionId: elec.id || elec._id,
          broadcastDataChange,
        });
        await syncVoterCredentialActivationForElection({
          election: elec,
          memoryStore,
          actorName: 'Automated Election Schedule',
          actorRole: 'System',
          broadcastDataChange,
        });
        if (broadcastDataChange) {
          broadcastDataChange('election_updated', { election: elec, reason: 'scheduled_open' });
          broadcastDataChange('schedule_status_changed', {
            electionId: elec.id || elec._id,
            status: 'active',
            message: `Voting has officially opened at ${formatWat12hDateTime(startIso)}.`,
          });
        }
      }
    }

    await ensureScheduledVoterActivation(memoryStore, broadcastDataChange);
  } finally {
    isScheduledLifecycleSyncInProgress = false;
  }

  return { updatedElections };
}

export async function dispatchVoterRegistrationCredentialsSms(params: {
  voter: any;
  plainPin: string;
  election: any;
  memoryStore: any;
  actorName?: string;
  actorRole?: string;
  actorId?: string;
  ipAddress?: string;
  isResend?: boolean;
  broadcastDataChange?: (event: string, data: any) => void;
}): Promise<{
  status: RegistrationSmsStatus;
  logId: string;
  providerMessageId?: string;
  error?: string;
  duplicatePrevented?: boolean;
}> {
  const { voter, plainPin, election, memoryStore, isResend, broadcastDataChange } = params;
  const voterKey = String(voter.id || voter.voterId);

  if (!Array.isArray(memoryStore.smsDeliveryLogs)) {
    memoryStore.smsDeliveryLogs = [];
  }

  // Prevent duplicate delivery if already submitted, sent, or delivered on initial registration
  const currentStatus = normalizeRegistrationSmsStatus(voter.registrationSmsStatus);
  if (
    !isResend &&
    (currentStatus === 'submitted' || currentStatus === 'sent' || currentStatus === 'delivered') &&
    voter.registrationSmsLogId
  ) {
    return {
      status: currentStatus,
      logId: String(voter.registrationSmsLogId),
      providerMessageId: voter.registrationSmsProviderMessageId,
      duplicatePrevented: true,
    };
  }

  // On manual resend, verify existing provider reference status first so uncertain deliveries aren't duplicated
  if (isResend && voter.registrationSmsProviderMessageId) {
    const remoteCheck = await fetchSmsLive247MessageStatus(String(voter.registrationSmsProviderMessageId));
    if (
      remoteCheck.found &&
      (remoteCheck.mappedStatus === 'delivered' || remoteCheck.mappedStatus === 'submitted')
    ) {
      const syncedStatus: RegistrationSmsStatus =
        remoteCheck.mappedStatus === 'delivered' ? 'delivered' : 'submitted';
      voter.registrationSmsStatus = syncedStatus;
      if (syncedStatus === 'delivered') {
        voter.registrationSmsDeliveredAt = new Date().toISOString();
        voter.registrationSmsError = undefined;
      }
      await persistToSupabase('voters', voter.id, voter).catch(() => {});
      return {
        status: syncedStatus,
        logId: String(voter.registrationSmsLogId || ''),
        providerMessageId: String(voter.registrationSmsProviderMessageId),
        duplicatePrevented: true,
      };
    }
  }

  if (resendDispatchLocks.has(voterKey)) {
    return {
      status: currentStatus,
      logId: String(voter.registrationSmsLogId || ''),
      duplicatePrevented: true,
      error: 'Credential SMS dispatch is already in progress for this voter.',
    };
  }

  resendDispatchLocks.add(voterKey);
  try {
    const nowIso = new Date().toISOString();
    const fullName = String(voter.fullName || voter.name || 'Voter').trim();
    const rawPhone = String(voter.phoneNumber || voter.phone || '').trim();
    const phoneCheck = normalizeNigerianProviderPhone(rawPhone);
    const providerMeta = getSmsConfigSummary();
    const logId = `smslog-reg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const nextAttempts = Number(voter.registrationSmsAttempts || 0) + 1;

    voter.registrationSmsStatus = 'pending';
    voter.registrationSmsLogId = logId;
    voter.registrationSmsAttempts = nextAttempts;

    if (!phoneCheck.valid || !phoneCheck.providerPhone) {
      const errMsg = 'Valid Nigerian phone number is required for SMS credential delivery.';
      const logRec = {
        id: logId,
        voterRecordId: voter.id,
        voterId: voter.voterId,
        electionId: election?.id || voter.electionId || 'elec-default',
        recipientPhone: rawPhone,
        phone: rawPhone,
        recipientName: fullName,
        messageType: 'voter_registration_credentials',
        messageCategory: 'voter_registration_credentials',
        status: 'failed',
        provider: providerMeta.provider,
        providerResponse: 'INVALID_PHONE',
        attempts: nextAttempts,
        errorMessage: errMsg,
        errorDescription: errMsg,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      memoryStore.smsDeliveryLogs.unshift(logRec);
      voter.registrationSmsStatus = 'failed';
      voter.registrationSmsError = errMsg;

      await Promise.all([
        persistToSupabase('sms_delivery_logs', logRec.id, logRec).catch(() => {}),
        persistToSupabase('voters', voter.id, voter).catch(() => {}),
      ]);

      await recordCredentialAuditLog({
        memoryStore,
        actorName: params.actorName || 'Automated SMS Engine',
        actorRole: params.actorRole || 'System',
        action: isResend ? 'REGISTRATION_SMS_RESEND_FAILED' : 'REGISTRATION_SMS_FAILED',
        details: `${isResend ? 'Resend of registration' : 'Registration'} credential SMS failed for ${fullName} (${voter.voterId}): ${errMsg}`,
        voterId: voter.voterId,
        electionId: election?.id || voter.electionId,
        ipAddress: params.ipAddress,
        status: 'FAILED',
        broadcastDataChange,
      });

      if (broadcastDataChange) {
        broadcastDataChange('voter_updated', { voter: sanitizeVoterForClient(voter) });
      }
      return { status: 'failed', logId, error: errMsg };
    }

    const electionTitle = String(election?.title || election?.organization || 'G-VOX Election').trim();
    const message = buildRegistrationCredentialsSmsMessage({
      fullName,
      voterId: voter.voterId,
      pin: plainPin,
      election,
    });
    const segInfo = calculateSmsSegmentsServer(message);

    const logRec: any = {
      id: logId,
      voterRecordId: voter.id,
      voterId: voter.voterId,
      electionId: election?.id || voter.electionId || 'elec-default',
      electionTitle,
      recipientPhone: phoneCheck.e164Phone || rawPhone,
      phone: phoneCheck.e164Phone || rawPhone,
      recipientName: fullName,
      messageType: 'voter_registration_credentials',
      messageCategory: 'VOTING_PIN',
      credentialType: 'VOTING_PIN',
      segments: segInfo.segmentsPerRecipient,
      initiatedBy: params.actorName || 'Administrator',
      initiatedById: params.actorId || '',
      initiatedByRole: params.actorRole || 'Admin',
      status: 'pending',
      provider: providerMeta.provider,
      attempts: nextAttempts,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const gatewayRes = await dispatchSmsViaGateway(
      {
        to: phoneCheck.providerPhone,
        message,
        referenceId: logId,
        credentialType: 'VOTING_PIN',
        allowMultiSegment: true,
        skipSiteLinkAppend: true,
      },
      {
        recipientName: fullName,
        messageType: 'voter_registration_credentials',
        credentialType: 'VOTING_PIN',
      }
    );

    const finishedIso = new Date().toISOString();
    let finalStatus: RegistrationSmsStatus;

    if (gatewayRes.success) {
      // Never mark as 'delivered' merely because provider accepted request; only DLR marks 'delivered'
      finalStatus =
        gatewayRes.status === 'delivered'
          ? 'delivered'
          : gatewayRes.status === 'sent'
          ? 'sent'
          : 'submitted';
      logRec.status = finalStatus;
      logRec.provider = gatewayRes.provider;
      logRec.providerMessageId = gatewayRes.providerMessageId;
      logRec.providerBatchId = gatewayRes.providerBatchId;
      logRec.providerResponse = gatewayRes.providerResponseRaw || gatewayRes.providerResponseCode || 'HTTP 200';
      logRec.sentAt = finishedIso;
      if (finalStatus === 'delivered') {
        logRec.deliveredAt = finishedIso;
        voter.registrationSmsDeliveredAt = finishedIso;
      }
      logRec.updatedAt = finishedIso;

      voter.registrationSmsStatus = finalStatus;
      voter.registrationSmsProviderMessageId = gatewayRes.providerMessageId;
      voter.registrationSmsSentAt = finishedIso;
      voter.registrationSmsInitiatedBy = params.actorName || 'Administrator';
      voter.registrationSmsError = undefined;
    } else {
      finalStatus = gatewayRes.status === 'rejected' ? 'rejected' : 'failed';
      logRec.status = finalStatus;
      logRec.provider = gatewayRes.provider;
      logRec.providerResponse = gatewayRes.providerResponseRaw || gatewayRes.providerResponseCode || 'ERROR';
      logRec.errorMessage = gatewayRes.errorMessage || 'SMS gateway failed to accept message.';
      logRec.errorDescription = logRec.errorMessage;
      logRec.updatedAt = finishedIso;

      voter.registrationSmsStatus = finalStatus;
      voter.registrationSmsInitiatedBy = params.actorName || 'Administrator';
      voter.registrationSmsError = logRec.errorMessage;
    }

    memoryStore.smsDeliveryLogs.unshift(logRec);
    await Promise.all([
      persistToSupabase('sms_delivery_logs', logRec.id, logRec).catch(() => {}),
      persistToSupabase('voters', voter.id, voter).catch(() => {}),
    ]);

    await recordCredentialAuditLog({
      memoryStore,
      actorName: params.actorName || 'Administrator',
      actorRole: params.actorRole || 'Admin',
      action:
        finalStatus === 'failed' || finalStatus === 'rejected'
          ? isResend
            ? 'REGISTRATION_SMS_RESEND_FAILED'
            : 'REGISTRATION_SMS_FAILED'
          : isResend
          ? 'REGISTRATION_SMS_RESENT'
          : 'REGISTRATION_SMS_SUBMITTED',
      details:
        finalStatus === 'failed' || finalStatus === 'rejected'
          ? `${isResend ? 'Resend failed' : 'Delivery failed'} for registration credentials SMS to ${fullName} (${voter.voterId}, ${phoneCheck.e164Phone}): ${logRec.errorMessage}`
          : `${isResend ? 'Resent' : 'Submitted'} registration confirmation & login credentials SMS to ${fullName} (${voter.voterId}, ${phoneCheck.e164Phone}) via ${gatewayRes.provider} (${finalStatus.toUpperCase()}). Ref: ${gatewayRes.providerMessageId || logId}.`,
      voterId: voter.voterId,
      electionId: election?.id || voter.electionId,
      ipAddress: params.ipAddress,
      status: finalStatus === 'failed' || finalStatus === 'rejected' ? 'FAILED' : 'SUCCESS',
      broadcastDataChange,
    });

    if (broadcastDataChange) {
      broadcastDataChange('voter_updated', { voter: sanitizeVoterForClient(voter) });
    }

    return {
      status: finalStatus,
      logId,
      providerMessageId: gatewayRes.providerMessageId,
      error: gatewayRes.errorMessage,
      duplicatePrevented: gatewayRes.duplicatePrevented,
    };
  } finally {
    resendDispatchLocks.delete(voterKey);
  }
}

export function acquireRegistrationIdempotencyLock(key: string): boolean {
  if (!key) return true;
  if (registrationIdempotencyLocks.has(key)) return false;
  registrationIdempotencyLocks.add(key);
  return true;
}

export function releaseRegistrationIdempotencyLock(key: string): void {
  if (key) registrationIdempotencyLocks.delete(key);
}
