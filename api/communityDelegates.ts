import express from 'express';
import crypto from 'crypto';
import {
  persistToSupabase,
  persistBatchToSupabase,
  persistBatchVotersToSupabase,
} from './db.js';
import {
  ONE_PAGE_SMS_LIMIT_ERROR,
  calculateSmsSegmentsServer,
  clearSandboxOutboxMessages,
  dispatchSmsViaGateway,
  getSandboxOutboxMessages,
  getSmsConfigSummary,
  prepareAndValidateOnePageSmsServer,
  resolveOfficialSmsLinkFromStore,
  validateBulkMessagesOnePageServer,
} from './smsService.js';
import {
  encryptPinForRetry,
  generateUniqueVoterIdServer,
  isElectionVotingActiveNow,
  recordCredentialAuditLog,
  sanitizeVoterForClient,
} from './registrationCredentials.js';
import {
  formatGovVotingCode,
  generateGovAccessCode,
  generateGovVotingPin,
  isValidGovVotingPinInput,
  normalizeAsciiForGsm7,
  truncateForSms,
} from './votingCodeService.js';
import {
  INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
  isRegisteredVotersMode,
  isScratchCardMode,
  supportsTeamLeadPortalForMode,
} from './votingModeUtils.js';
import { formatWat12hTime, formatWatLongDate } from './scheduleUtils.js';

function isDelegateVoterRegistrationWindowOpen(election: any): { open: boolean; reason?: string } {
  if (!election) return { open: true };
  if (election.isWorkClosed) {
    return {
      open: false,
      reason: 'Electoral operations are currently closed by the Administrator.',
    };
  }
  const status = String(election.status || 'upcoming').trim().toLowerCase();
  if (status === 'closed' || status === 'completed') {
    return {
      open: false,
      reason: 'Voter registration is closed because this election has officially closed.',
    };
  }
  const nowMs = Date.now();
  const startRaw = election.voterRegistrationStartDate;
  const endRaw = election.voterRegistrationEndDate;
  const startMs = startRaw ? new Date(startRaw).getTime() : NaN;
  const endMs = endRaw ? new Date(endRaw).getTime() : NaN;
  if (Number.isFinite(startMs) && nowMs < startMs) {
    const startIso = new Date(startMs).toISOString();
    return {
      open: false,
      reason: `Voter registration has not opened yet. Voter registration will open at ${formatWat12hTime(startIso)} on ${formatWatLongDate(startIso)} (WAT).`,
    };
  }
  if (Number.isFinite(endMs) && nowMs > endMs) {
    const endIso = new Date(endMs).toISOString();
    return {
      open: false,
      reason: `Voter registration closed at ${formatWat12hTime(endIso)} on ${formatWatLongDate(endIso)} (WAT).`,
    };
  }
  return { open: true };
}

export interface DelegateModuleDeps {
  memoryStore: any;
  getSessionFromRequest: (req: express.Request) => { role: string; userId: string; user: any; expiresAt: number } | null;
  createSessionToken: (role: string, user: any) => string;
  revokeSessionsByUserId: (userId: string) => void;
  broadcastDataChange: (event: string, payload?: Record<string, any>) => void;
  formatNigerianPhoneServer: (raw?: string | null) => string;
  hashPassword: (plain: string) => string;
  generateNextShortVoterIdServer: (fullName: string, voters: any[]) => string;
  computeAgeYearsServer: (dobRaw: unknown) => { valid: boolean; age: number; iso?: string };
}

const DEFAULT_REGISTRATION_SETTINGS = {
  id: 'default',
  staffRegistrationEnabled: true,
  communityDelegateRegistrationEnabled: true,
  teamLeadCodeExpiryHours: 48,
  delegateCodeExpiryHours: 72,
  requireOtpVerification: false,
  otpExpiryMinutes: 10,
  requireAdminApprovalForSelfRegisteredVoters: false,
  maxDelegatesPerSubmission: 5000,
  smsBatchSize: 50,
  smsBatchRatePerSecond: 20,
  updatedAt: new Date().toISOString(),
  updatedBy: 'System Default',
};

// In-memory rate limits, OTP records, and concurrency locks
interface RateBucket {
  count: number;
  resetAt: number;
}
const rateLimitBuckets = new Map<string, RateBucket>();

interface OtpEntry {
  id: string;
  delegateId: string;
  codeId: string;
  normalizedPhone: string;
  salt: string;
  otpHash: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: number;
  verified: boolean;
  verifiedToken?: string;
  verifiedTokenExpiresAt?: number;
}
const otpStore = new Map<string, OtpEntry>();

const activeDispatchLocks = new Set<string>();
const completingDelegateLocks = new Set<string>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = rateLimitBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
    if (rateLimitBuckets.size > 5000) {
      for (const [k, v] of rateLimitBuckets.entries()) {
        if (v.resetAt <= now) rateLimitBuckets.delete(k);
      }
    }
    return true;
  }
  if (bucket.count >= maxRequests) return false;
  bucket.count += 1;
  return true;
}

function getClientIp(req: express.Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

// Centralized GOV access code generation delegated to votingCodeService.ts

function normalizeCodeInput(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function hashNormalizedCode(normalizedCode: string): string {
  return crypto.createHash('sha256').update(`gvox-code:${normalizedCode}`).digest('hex');
}

function hashSaltedValue(value: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${value}`).digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function maskPhone(phone: string): string {
  if (!phone || phone.length < 7) return phone;
  return `${phone.slice(0, 5)}****${phone.slice(-3)}`;
}

function isValidNigerianPhoneServer(normalizedPhone: string): boolean {
  if (!normalizedPhone) return false;
  return /^\+234[789]\d{9}$/.test(normalizedPhone);
}

export function getRegistrationSettingsRecord(memoryStore: any) {
  if (!Array.isArray(memoryStore.registrationSettings)) {
    memoryStore.registrationSettings = [];
  }
  const existing = memoryStore.registrationSettings.find((s: any) => s?.id === 'default') || memoryStore.registrationSettings[0];
  const smsConfig = getSmsConfigSummary();
  const base = existing ? { ...DEFAULT_REGISTRATION_SETTINGS, ...existing } : { ...DEFAULT_REGISTRATION_SETTINGS };
  return {
    ...base,
    requireOtpVerification: false,
    smsProviderConfigured: smsConfig.configured,
    smsProviderName: smsConfig.provider,
    smsSenderId: smsConfig.senderId,
  };
}

export function createCommunityDelegateRouter(deps: DelegateModuleDeps): express.Router {
  const router = express.Router();
  const {
    memoryStore,
    getSessionFromRequest,
    createSessionToken,
    revokeSessionsByUserId,
    broadcastDataChange,
    formatNigerianPhoneServer,
    hashPassword,
    generateNextShortVoterIdServer,
    computeAgeYearsServer,
  } = deps;

  const ensureArrays = () => {
    if (!Array.isArray(memoryStore.registrationSettings)) memoryStore.registrationSettings = [];
    if (!Array.isArray(memoryStore.electoralTeamLeads)) memoryStore.electoralTeamLeads = [];
    if (!Array.isArray(memoryStore.teamLeadAccessCodes)) memoryStore.teamLeadAccessCodes = [];
    if (!Array.isArray(memoryStore.delegateSubmissions)) memoryStore.delegateSubmissions = [];
    if (!Array.isArray(memoryStore.communityDelegates)) memoryStore.communityDelegates = [];
    if (!Array.isArray(memoryStore.delegateRegistrationCodes)) memoryStore.delegateRegistrationCodes = [];
    if (!Array.isArray(memoryStore.smsDispatchBatches)) memoryStore.smsDispatchBatches = [];
    if (!Array.isArray(memoryStore.smsDeliveryLogs)) memoryStore.smsDeliveryLogs = [];
    if (!Array.isArray(memoryStore.registrationAuditLogs)) memoryStore.registrationAuditLogs = [];
  };

  const recordRegistrationAudit = async (params: {
    actorName: string;
    actorRole: 'Admin' | 'Super Admin' | 'Team Lead' | 'Delegate' | 'System';
    actorId?: string;
    action: string;
    entityType: 'settings' | 'team_lead' | 'submission' | 'delegate' | 'code' | 'sms_batch' | 'voter_registration';
    entityId?: string;
    details: string;
    beforeValue?: any;
    afterValue?: any;
    ipAddress?: string;
  }) => {
    ensureArrays();
    const entry = {
      id: `raudit-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      ...params,
      timestamp: new Date().toISOString(),
    };
    memoryStore.registrationAuditLogs.unshift(entry);
    await persistToSupabase('registration_audit_logs', entry.id, entry);
    broadcastDataChange('registration_audit_created', { log: entry });
    return entry;
  };

  const requireAdminAuth = (req: express.Request, res: express.Response) => {
    const session = getSessionFromRequest(req);
    if (!session) {
      res.status(401).json({ success: false, message: 'Administrator authentication required.' });
      return null;
    }
    if (session.role !== 'admin') {
      res.status(403).json({ success: false, message: 'Forbidden: Super Administrator or Administrator access required.' });
      return null;
    }
    const adminRec = memoryStore.admins.find(
      (a: any) => String(a.id) === String(session.user?.id || session.userId)
    );
    if (adminRec && adminRec.status === 'disabled') {
      res.status(403).json({ success: false, message: 'Administrator account is disabled.' });
      return null;
    }
    return session;
  };

  const requireTeamLeadAuth = (req: express.Request, res: express.Response) => {
    const session = getSessionFromRequest(req);
    if (!session) {
      res.status(401).json({ success: false, message: 'Electoral Team Lead authentication required.' });
      return null;
    }
    if (session.role !== 'team_lead') {
      res.status(403).json({ success: false, message: 'Forbidden: Team Lead workspace access only.' });
      return null;
    }
    ensureArrays();
    const settings = getRegistrationSettingsRecord(memoryStore);
    const lead = memoryStore.electoralTeamLeads.find(
      (t: any) => String(t.id) === String(session.user?.id || session.userId)
    );
    if (!lead || lead.status !== 'active') {
      res.status(403).json({
        success: false,
        message: 'Your Electoral Team Lead authorization is suspended or revoked.',
      });
      return null;
    }
    const leadElection = (memoryStore.elections || []).find(
      (e: any) => String(e.id) === String(lead.electionId)
    );
    const isScratchCardElection = isScratchCardMode(leadElection?.votingAuthMode);
    if (!settings.communityDelegateRegistrationEnabled && !isScratchCardElection) {
      res.status(403).json({
        success: false,
        message: 'Community Delegate Self-Registration is currently suspended by the Super Administrator.',
      });
      return null;
    }
    return { session, teamLead: lead, leadElection };
  };

  const resolveElectionTitle = (electionId: string): string => {
    const found = (memoryStore.elections || []).find((e: any) => String(e.id) === String(electionId));
    return String(found?.title || memoryStore.elections?.[0]?.title || 'Official Election');
  };

  const resolveOrigin = (req: express.Request): string => {
    const envUrl = String(process.env.APP_URL || '').trim().replace(/\/$/, '');
    if (envUrl) return envUrl;
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
    return `${proto}://${host}`;
  };

  const recomputeSubmissionStats = async (submissionId: string) => {
    ensureArrays();
    const subIdx = memoryStore.delegateSubmissions.findIndex((s: any) => s.id === submissionId);
    if (subIdx < 0) return null;
    const sub = memoryStore.delegateSubmissions[subIdx];
    const rows = memoryStore.communityDelegates.filter((d: any) => d.submissionId === submissionId);

    let approvedCount = 0;
    let rejectedCount = 0;
    let pendingCount = 0;
    let codesGeneratedCount = 0;
    let registeredCount = 0;

    for (const r of rows) {
      if (r.approvalStatus === 'approved') approvedCount++;
      else if (r.approvalStatus === 'rejected') rejectedCount++;
      else pendingCount++;

      if (r.codeStatus && r.codeStatus !== 'not_generated' && r.codeStatus !== 'revoked') {
        codesGeneratedCount++;
      }
      if (r.registrationStatus === 'registered') {
        registeredCount++;
      }
    }

    let nextStatus = sub.status;
    if (sub.status !== 'draft') {
      if (rows.length > 0 && approvedCount === rows.length) nextStatus = 'approved';
      else if (rows.length > 0 && rejectedCount === rows.length) nextStatus = 'rejected';
      else if (approvedCount > 0 && (pendingCount > 0 || rejectedCount > 0)) nextStatus = 'partially_approved';
      else nextStatus = 'pending_review';
    }

    const updated = {
      ...sub,
      status: nextStatus,
      submittedCount: rows.length,
      approvedCount,
      rejectedCount,
      pendingCount,
      codesGeneratedCount,
      registeredCount,
      updatedAt: new Date().toISOString(),
    };
    memoryStore.delegateSubmissions[subIdx] = updated;
    await persistToSupabase('delegate_submissions', updated.id, updated);
    return updated;
  };

  // Helper to run non-blocking bulk SMS dispatch with batching & rate throttling
  const runSmsDispatchBatchWorker = async (
    batchId: string,
    tasks: Array<{
      logId: string;
      delegateId: string;
      codeId: string;
      phone: string;
      recipientName: string;
      message: string;
    }>,
    ratePerSecond: number
  ) => {
    const effectiveRate = Math.max(1, Math.min(100, ratePerSecond || 20));
    const batchSliceSize = Math.min(25, effectiveRate);

    const findBatch = () => memoryStore.smsDispatchBatches.find((b: any) => b.id === batchId);

    const initialBatch = findBatch();
    if (initialBatch) {
      initialBatch.status = 'processing';
      initialBatch.updatedAt = new Date().toISOString();
      await persistToSupabase('sms_dispatch_batches', initialBatch.id, initialBatch);
    }

    for (let i = 0; i < tasks.length; i += batchSliceSize) {
      const slice = tasks.slice(i, i + batchSliceSize);
      const updatedLogs: any[] = [];
      const updatedDelegates: any[] = [];

      await Promise.all(
        slice.map(async (task) => {
          const result = await dispatchSmsViaGateway(
            {
              to: task.phone,
              message: task.message,
              referenceId: task.logId,
              credentialType: 'DELEGATE_ACCESS_CODE',
              isOtp: false,
            },
            {
              recipientName: task.recipientName,
              messageType: 'delegate_registration_invite',
              credentialType: 'DELEGATE_ACCESS_CODE',
            }
          );

          const nowIso = new Date().toISOString();
          const finalDeliveryStatus = result.success
            ? result.status
            : result.status === 'rejected'
            ? 'rejected'
            : 'failed';
          const logRec = memoryStore.smsDeliveryLogs.find((l: any) => l.id === task.logId);
          if (logRec) {
            logRec.status = finalDeliveryStatus;
            logRec.provider = result.provider;
            logRec.providerMessageId = result.providerMessageId;
            logRec.providerBatchId = result.providerBatchId;
            logRec.providerResponse = result.providerResponseRaw || result.providerResponseCode;
            logRec.messageCategory = 'DELEGATE_ACCESS_CODE';
            logRec.credentialType = 'DELEGATE_ACCESS_CODE';
            logRec.isOtp = false;
            logRec.errorMessage = result.errorMessage;
            logRec.errorDescription = result.errorMessage;
            logRec.attempts = (logRec.attempts || 0) + 1;
            if (result.success) {
              logRec.sentAt = nowIso;
              if (result.status === 'delivered') logRec.deliveredAt = nowIso;
            }
            logRec.updatedAt = nowIso;
            updatedLogs.push(logRec);
          }

          const delRec = memoryStore.communityDelegates.find((d: any) => d.id === task.delegateId);
          if (delRec) {
            delRec.smsStatus = finalDeliveryStatus;
            delRec.smsError = result.errorMessage;
            if (result.success && delRec.codeStatus === 'generated') {
              delRec.codeStatus = 'sent';
            }
            delRec.updatedAt = nowIso;
            updatedDelegates.push(delRec);
          }
        })
      );

      if (updatedLogs.length > 0) await persistBatchToSupabase('sms_delivery_logs', updatedLogs);
      if (updatedDelegates.length > 0) await persistBatchToSupabase('community_delegates', updatedDelegates);

      const batch = findBatch();
      if (batch) {
        const batchLogs = memoryStore.smsDeliveryLogs.filter((l: any) => l.batchId === batchId);
        batch.queuedCount = batchLogs.filter((l: any) => l.status === 'queued').length;
        batch.sentCount = batchLogs.filter(
          (l: any) => l.status === 'sent' || l.status === 'submitted' || l.status === 'delivered'
        ).length;
        batch.deliveredCount = batchLogs.filter((l: any) => l.status === 'delivered').length;
        batch.failedCount = batchLogs.filter((l: any) => l.status === 'failed' || l.status === 'rejected').length;
        batch.pendingRetryCount = batchLogs.filter((l: any) => l.status === 'pending_retry').length;
        batch.updatedAt = new Date().toISOString();
        await persistToSupabase('sms_dispatch_batches', batch.id, batch);
        broadcastDataChange('sms_batch_progress', { batch });
      }

      if (i + batchSliceSize < tasks.length) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }

    const finalBatch = findBatch();
    if (finalBatch) {
      finalBatch.completedAt = new Date().toISOString();
      finalBatch.updatedAt = finalBatch.completedAt;
      if (finalBatch.failedCount > 0 && finalBatch.sentCount === 0) {
        finalBatch.status = 'failed';
      } else if (finalBatch.failedCount > 0) {
        finalBatch.status = 'completed_with_errors';
      } else {
        finalBatch.status = 'completed';
      }
      await persistToSupabase('sms_dispatch_batches', finalBatch.id, finalBatch);
      if (finalBatch.submissionId) {
        await recomputeSubmissionStats(finalBatch.submissionId);
      }
      broadcastDataChange('sms_batch_completed', { batch: finalBatch });
    }
  };

  // Validate rows against intra-list duplicates, existing voters, and other Team Leads
  const validateDelegateRowsInternal = (
    rawRows: any[],
    electionId: string,
    teamLeadId: string,
    excludeSubmissionId?: string
  ) => {
    ensureArrays();
    const existingVoterPhones = new Map<string, any>();
    for (const v of memoryStore.voters || []) {
      const vElecId = String(v?.electionId || '');
      if (electionId && vElecId && vElecId !== electionId) continue;
      const norm = formatNigerianPhoneServer(v?.phoneNumber || v?.phone || '');
      if (norm && norm !== 'N/A' && norm.startsWith('+')) {
        existingVoterPhones.set(norm, v);
      }
    }

    const otherDelegatePhones = new Map<string, any>();
    for (const d of memoryStore.communityDelegates || []) {
      if (!d) continue;
      if (excludeSubmissionId && d.submissionId === excludeSubmissionId) continue;
      if (electionId && d.electionId && d.electionId !== electionId) continue;
      if (d.approvalStatus === 'rejected' || d.registrationStatus === 'expired') continue;
      if (d.normalizedPhone) {
        otherDelegatePhones.set(d.normalizedPhone, d);
      }
    }

    const seenInList = new Map<string, number>();
    const validatedRows: any[] = [];
    let validCount = 0;
    let duplicateCount = 0;
    let invalidCount = 0;

    rawRows.forEach((row, idx) => {
      const serialNumber = Number(row?.serialNumber || idx + 1);
      const fullName = String(row?.fullName || row?.name || '').trim().replace(/\s+/g, ' ');
      const rawPhone = String(row?.phone || row?.mobile || row?.phoneNumber || '').trim();
      const normalizedPhone = formatNigerianPhoneServer(rawPhone);
      const cleanEmail = String(row?.email || '').trim().toLowerCase();
      const cleanDepartment = String(row?.department || row?.constituency || '').trim();

      let validationStatus:
        | 'valid'
        | 'duplicate_in_list'
        | 'duplicate_voter'
        | 'duplicate_other_team_lead'
        | 'invalid' = 'valid';
      let validationMessage = 'Valid Nigerian mobile record';

      if (!fullName || fullName.length < 2) {
        validationStatus = 'invalid';
        validationMessage = 'Full name is required (min 2 characters).';
        invalidCount++;
      } else if (!rawPhone || !isValidNigerianPhoneServer(normalizedPhone)) {
        validationStatus = 'invalid';
        validationMessage = 'Invalid Nigerian mobile phone format (use 080xxxxxxxx or +23480xxxxxxxx).';
        invalidCount++;
      } else if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        validationStatus = 'invalid';
        validationMessage = 'Invalid optional email format.';
        invalidCount++;
      } else if (seenInList.has(normalizedPhone)) {
        validationStatus = 'duplicate_in_list';
        validationMessage = `Duplicate phone number in this list (already on row #${seenInList.get(normalizedPhone)}).`;
        duplicateCount++;
      } else if (existingVoterPhones.has(normalizedPhone)) {
        const matchedVoter = existingVoterPhones.get(normalizedPhone);
        validationStatus = 'duplicate_voter';
        validationMessage = `Already registered as voter (${matchedVoter?.voterId || matchedVoter?.fullName}) in this election.`;
        duplicateCount++;
      } else if (otherDelegatePhones.has(normalizedPhone)) {
        const otherDel = otherDelegatePhones.get(normalizedPhone);
        const isSameLead = String(otherDel.teamLeadId) === String(teamLeadId);
        validationStatus = 'duplicate_other_team_lead';
        validationMessage = isSameLead
          ? `Already submitted by you in submission ${otherDel.submissionReference}.`
          : `Already submitted by Team Lead ${otherDel.teamLeadName} (${otherDel.community}, Ref: ${otherDel.submissionReference}).`;
        duplicateCount++;
      } else {
        validCount++;
      }

      if (normalizedPhone && isValidNigerianPhoneServer(normalizedPhone) && !seenInList.has(normalizedPhone)) {
        seenInList.set(normalizedPhone, serialNumber);
      }

      validatedRows.push({
        id: row?.id || undefined,
        serialNumber,
        fullName,
        phone: rawPhone,
        normalizedPhone,
        email: cleanEmail || undefined,
        department: cleanDepartment || undefined,
        validationStatus,
        validationMessage,
      });
    });

    return {
      totalSubmitted: rawRows.length,
      validCount,
      duplicateCount,
      invalidCount,
      rows: validatedRows,
    };
  };

  // ==========================================================================
  // 1. REGISTRATION MANAGEMENT SETTINGS
  // ==========================================================================

  router.get('/registration-settings', (req, res) => {
    ensureArrays();
    const settings = getRegistrationSettingsRecord(memoryStore);
    const session = getSessionFromRequest(req);
    const isAdmin = session?.role === 'admin';
    const smsConfig = getSmsConfigSummary();

    if (isAdmin) {
      return res.json({
        success: true,
        settings: {
          ...settings,
          smsSandboxMode: smsConfig.mode === 'sandbox',
        },
      });
    }

    return res.json({
      success: true,
      settings: {
        id: settings.id,
        staffRegistrationEnabled: settings.staffRegistrationEnabled,
        communityDelegateRegistrationEnabled: settings.communityDelegateRegistrationEnabled,
        requireOtpVerification: settings.requireOtpVerification,
        otpExpiryMinutes: settings.otpExpiryMinutes,
        requireAdminApprovalForSelfRegisteredVoters: settings.requireAdminApprovalForSelfRegisteredVoters,
        maxDelegatesPerSubmission: settings.maxDelegatesPerSubmission,
        updatedAt: settings.updatedAt,
      },
    });
  });

  router.put('/registration-settings', async (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    try {
      const current = getRegistrationSettingsRecord(memoryStore);
      const body = req.body || {};

      const clampInt = (val: any, fallback: number, min: number, max: number) => {
        const n = Number(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(max, Math.max(min, Math.round(n)));
      };

      const next = {
        ...current,
        id: 'default',
        staffRegistrationEnabled:
          typeof body.staffRegistrationEnabled === 'boolean'
            ? body.staffRegistrationEnabled
            : current.staffRegistrationEnabled,
        communityDelegateRegistrationEnabled:
          typeof body.communityDelegateRegistrationEnabled === 'boolean'
            ? body.communityDelegateRegistrationEnabled
            : current.communityDelegateRegistrationEnabled,
        teamLeadCodeExpiryHours: clampInt(body.teamLeadCodeExpiryHours, current.teamLeadCodeExpiryHours, 1, 720),
        delegateCodeExpiryHours: clampInt(body.delegateCodeExpiryHours, current.delegateCodeExpiryHours, 1, 720),
        requireOtpVerification: false,
        otpExpiryMinutes: clampInt(body.otpExpiryMinutes, current.otpExpiryMinutes, 2, 60),
        requireAdminApprovalForSelfRegisteredVoters:
          typeof body.requireAdminApprovalForSelfRegisteredVoters === 'boolean'
            ? body.requireAdminApprovalForSelfRegisteredVoters
            : current.requireAdminApprovalForSelfRegisteredVoters,
        maxDelegatesPerSubmission: clampInt(body.maxDelegatesPerSubmission, current.maxDelegatesPerSubmission, 10, 5000),
        smsBatchSize: clampInt(body.smsBatchSize, current.smsBatchSize, 5, 200),
        smsBatchRatePerSecond: clampInt(body.smsBatchRatePerSecond, current.smsBatchRatePerSecond, 1, 100),
        updatedAt: new Date().toISOString(),
        updatedBy: session.user?.name || session.user?.username || 'Administrator',
      };

      const idx = memoryStore.registrationSettings.findIndex((s: any) => s?.id === 'default');
      if (idx >= 0) memoryStore.registrationSettings[idx] = next;
      else memoryStore.registrationSettings.push(next);

      await persistToSupabase('registration_settings', next.id, next);

      // If Community Delegate registration was turned OFF, revoke active Team Lead tokens
      if (current.communityDelegateRegistrationEnabled && !next.communityDelegateRegistrationEnabled) {
        for (const lead of memoryStore.electoralTeamLeads) {
          revokeSessionsByUserId(lead.id);
        }
      }

      await recordRegistrationAudit({
        actorName: next.updatedBy,
        actorRole: (session.user as any)?.role === 'super_admin' ? 'Super Admin' : 'Admin',
        actorId: session.user?.id,
        action: 'REGISTRATION_SETTINGS_UPDATED',
        entityType: 'settings',
        entityId: next.id,
        details: `Updated Registration Channels — Staff-Assisted: ${next.staffRegistrationEnabled ? 'ON' : 'OFF'}, Community Delegate: ${next.communityDelegateRegistrationEnabled ? 'ON' : 'OFF'}.`,
        beforeValue: {
          staffRegistrationEnabled: current.staffRegistrationEnabled,
          communityDelegateRegistrationEnabled: current.communityDelegateRegistrationEnabled,
        },
        afterValue: {
          staffRegistrationEnabled: next.staffRegistrationEnabled,
          communityDelegateRegistrationEnabled: next.communityDelegateRegistrationEnabled,
        },
        ipAddress: getClientIp(req),
      });

      broadcastDataChange('registration_settings_updated', { settings: next });
      return res.json({
        success: true,
        settings: getRegistrationSettingsRecord(memoryStore),
        message: 'Registration management settings saved.',
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: error?.message || 'Failed to save registration settings.' });
    }
  });

  // ==========================================================================
  // 2. SUPER ADMIN: ELECTORAL TEAM LEAD MANAGEMENT
  // ==========================================================================

  router.get('/admin/team-leads', (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    const now = Date.now();
    const enriched = memoryStore.electoralTeamLeads.map((lead: any) => {
      const codes = memoryStore.teamLeadAccessCodes
        .filter((c: any) => c.teamLeadId === lead.id)
        .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const latest = codes[0];
      let latestAccessCodeStatus: 'unused' | 'used' | 'expired' | 'revoked' | 'none' = 'none';
      if (latest) {
        if (latest.isRevoked) latestAccessCodeStatus = 'revoked';
        else if (latest.isUsed) latestAccessCodeStatus = 'used';
        else if (new Date(latest.expiresAt).getTime() <= now) latestAccessCodeStatus = 'expired';
        else latestAccessCodeStatus = 'unused';
      }
      const subs = memoryStore.delegateSubmissions.filter((s: any) => s.teamLeadId === lead.id && s.status !== 'draft');
      const delCount = subs.reduce((sum: number, s: any) => sum + (s.submittedCount || 0), 0);

      return {
        ...lead,
        electionTitle: resolveElectionTitle(lead.electionId),
        latestAccessCodeMasked: latest?.maskedPrefix || undefined,
        latestAccessCodeExpiresAt: latest?.expiresAt || undefined,
        latestAccessCodeStatus,
        latestAccessCodeSmsStatus: latest?.smsDeliveryStatus || 'not_sent',
        submissionCount: subs.length,
        submittedDelegatesCount: delCount,
      };
    });

    return res.json({ success: true, teamLeads: enriched });
  });

  const issueTeamLeadAccessCode = async (params: {
    lead: any;
    actorName: string;
    actorRole: 'Admin' | 'Super Admin';
    actorId?: string;
    sendSms: boolean;
    origin: string;
    ipAddress: string;
  }) => {
    const { lead, actorName, actorRole, actorId, sendSms, origin, ipAddress } = params;
    const settings = getRegistrationSettingsRecord(memoryStore);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const plainCode = generateGovAccessCode(2, 5);
    const normalized = normalizeCodeInput(plainCode);
    const codeHash = hashNormalizedCode(normalized);
    const expiresAt = new Date(now + settings.teamLeadCodeExpiryHours * 3600 * 1000).toISOString();
    const expiryShort = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Lagos',
      day: '2-digit',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(expiresAt));

    let validatedTeamLeadSms: ReturnType<typeof prepareAndValidateOnePageSmsServer> | null = null;
    if (sendSms) {
      const activeSiteLink = resolveOfficialSmsLinkFromStore(memoryStore);
      const shortLeadName = truncateForSms(lead.fullName, 24);
      const shortCommunity = truncateForSms(lead.community, 20);
      const rawTeamLeadSms = `G-VOX TEAM LEAD ACCESS CODE\n${shortLeadName} (${shortCommunity})\nCode: ${plainCode}\nExp: ${expiryShort} WAT\n${activeSiteLink}`;
      validatedTeamLeadSms = prepareAndValidateOnePageSmsServer(rawTeamLeadSms, activeSiteLink);
      if (!validatedTeamLeadSms.valid) {
        return {
          onePageBlocked: true as const,
          errorMessage: validatedTeamLeadSms.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
          segments: validatedTeamLeadSms.segments,
        };
      }
    }

    // Revoke any active unused codes for this Team Lead
    const revokedToPersist: any[] = [];
    for (const c of memoryStore.teamLeadAccessCodes) {
      if (c.teamLeadId === lead.id && !c.isUsed && !c.isRevoked) {
        c.isRevoked = true;
        c.revokedAt = nowIso;
        revokedToPersist.push(c);
      }
    }
    if (revokedToPersist.length > 0) {
      await persistBatchToSupabase('team_lead_access_codes', revokedToPersist);
    }

    const codeRecord: any = {
      id: `tlcode-${now}-${crypto.randomBytes(3).toString('hex')}`,
      teamLeadId: lead.id,
      electionId: lead.electionId,
      codeHash,
      maskedPrefix: `${plainCode.slice(0, 6)}••••${plainCode.slice(-2)}`,
      credentialType: 'DELEGATE_ACCESS_CODE',
      isUsed: false,
      isRevoked: false,
      expiresAt,
      createdAt: nowIso,
      createdBy: actorName,
      smsDeliveryStatus: sendSms ? 'queued' : 'not_sent',
    };

    let smsResult: any = null;
    if (sendSms && validatedTeamLeadSms) {
      const smsMessage = validatedTeamLeadSms.finalMessage;

      const logId = `smslog-${now}-${crypto.randomBytes(3).toString('hex')}`;
      const smsRes = await dispatchSmsViaGateway(
        {
          to: lead.normalizedPhone,
          message: smsMessage,
          referenceId: logId,
          credentialType: 'DELEGATE_ACCESS_CODE',
          isOtp: false,
        },
        {
          recipientName: lead.fullName,
          messageType: 'team_lead_access_code',
          credentialType: 'DELEGATE_ACCESS_CODE',
        }
      );
      smsResult = smsRes;
      const smsFinalStatus = smsRes.success
        ? smsRes.status
        : smsRes.status === 'rejected'
        ? 'rejected'
        : 'failed';
      codeRecord.smsDeliveryStatus = smsFinalStatus;

      const smsLog = {
        id: logId,
        teamLeadId: lead.id,
        electionId: lead.electionId,
        recipientName: lead.fullName,
        recipientPhone: lead.normalizedPhone,
        messageType: 'team_lead_access_code' as const,
        messageCategory: 'DELEGATE_ACCESS_CODE' as const,
        credentialType: 'DELEGATE_ACCESS_CODE' as const,
        isOtp: false,
        status: smsFinalStatus,
        provider: smsRes.provider,
        providerMessageId: smsRes.providerMessageId,
        providerBatchId: smsRes.providerBatchId,
        providerResponse: smsRes.providerResponseRaw || smsRes.providerResponseCode,
        errorMessage: smsRes.errorMessage,
        errorDescription: smsRes.errorMessage,
        attempts: 1,
        sentAt: smsRes.success ? nowIso : undefined,
        deliveredAt: smsRes.status === 'delivered' ? nowIso : undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      memoryStore.smsDeliveryLogs.unshift(smsLog);
      await persistToSupabase('sms_delivery_logs', smsLog.id, smsLog);
    }

    memoryStore.teamLeadAccessCodes.unshift(codeRecord);
    await persistToSupabase('team_lead_access_codes', codeRecord.id, codeRecord);

    await recordRegistrationAudit({
      actorName,
      actorRole,
      actorId,
      action: 'TEAM_LEAD_CODE_ISSUED',
      entityType: 'team_lead',
      entityId: lead.id,
      details: `Issued single-use authorization code (${codeRecord.maskedPrefix}) for Team Lead ${lead.fullName} (${lead.community}). SMS status: ${codeRecord.smsDeliveryStatus}.`,
      ipAddress,
    });

    return { plainCode, codeRecord, smsResult };
  };

  router.post('/admin/team-leads', async (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    try {
      const { fullName, phone, community, electionId, sendSms = true } = req.body || {};
      const cleanName = String(fullName || '').trim().replace(/\s+/g, ' ');
      const cleanCommunity = String(community || '').trim();
      const rawPhone = String(phone || '').trim();
      const normalizedPhone = formatNigerianPhoneServer(rawPhone);
      const targetElectionId = String(
        electionId ||
          memoryStore.elections.find((e: any) => e.status === 'active')?.id ||
          memoryStore.elections[0]?.id ||
          'elec-default'
      );
      const targetElection = (memoryStore.elections || []).find(
        (e: any) => e && (String(e.id) === targetElectionId || String(e._id) === targetElectionId)
      );
      if (targetElection && !supportsTeamLeadPortalForMode(targetElection.votingAuthMode)) {
        return res.status(403).json({
          success: false,
          code: 'INACTIVE_REGISTRATION_WORKFLOW',
          error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
          message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        });
      }

      if (!cleanName || cleanName.length < 2) {
        return res.status(400).json({ success: false, message: 'Team Lead full name is required.' });
      }
      if (!cleanCommunity) {
        return res.status(400).json({ success: false, message: 'Community / electoral area is required.' });
      }
      if (!isValidNigerianPhoneServer(normalizedPhone)) {
        return res.status(400).json({
          success: false,
          message: 'Please enter a valid Nigerian mobile phone number (e.g. 08012345678 or +2348012345678).',
        });
      }

      const duplicate = memoryStore.electoralTeamLeads.find(
        (t: any) =>
          t.normalizedPhone === normalizedPhone &&
          t.electionId === targetElectionId &&
          t.status !== 'revoked'
      );
      if (duplicate) {
        return res.status(400).json({
          success: false,
          message: `An Electoral Team Lead with phone ${normalizedPhone} is already assigned to this election (${duplicate.fullName}).`,
        });
      }

      const actorName = session.user?.name || session.user?.username || 'Administrator';
      const actorRole = (session.user as any)?.role === 'super_admin' ? 'Super Admin' : 'Admin';
      const nowIso = new Date().toISOString();

      const newLead = {
        id: `tl-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        fullName: cleanName,
        name: cleanName,
        phone: normalizedPhone,
        normalizedPhone,
        community: cleanCommunity,
        electionId: targetElectionId,
        electionTitle: resolveElectionTitle(targetElectionId),
        status: 'active' as const,
        role: 'team_lead' as const,
        createdAt: nowIso,
        createdBy: actorName,
        updatedAt: nowIso,
      };

      // Validate strict 1-page SMS limit before persisting Team Lead if SMS dispatch is enabled
      if (Boolean(sendSms)) {
        const previewExpiry = new Intl.DateTimeFormat('en-US', {
          timeZone: 'Africa/Lagos',
          day: '2-digit',
          month: 'short',
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        }).format(new Date(Date.now() + getRegistrationSettingsRecord(memoryStore).teamLeadCodeExpiryHours * 3600 * 1000));
        const activeSiteLink = resolveOfficialSmsLinkFromStore(memoryStore);
        const precheck = prepareAndValidateOnePageSmsServer(
          `G-VOX TEAM LEAD ACCESS CODE\n${truncateForSms(newLead.fullName, 24)} (${truncateForSms(newLead.community, 20)})\nCode: GOV-XXXXX-XXXXX\nExp: ${previewExpiry} WAT\n${activeSiteLink}`,
          activeSiteLink
        );
        if (!precheck.valid) {
          return res.status(400).json({
            success: false,
            code: 'ONE_PAGE_LIMIT_EXCEEDED',
            message: precheck.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
            segments: precheck.segments,
          });
        }
      }

      memoryStore.electoralTeamLeads.unshift(newLead);
      await persistToSupabase('electoral_team_leads', newLead.id, newLead);

      const issued = await issueTeamLeadAccessCode({
        lead: newLead,
        actorName,
        actorRole,
        actorId: session.user?.id,
        sendSms: Boolean(sendSms),
        origin: resolveOrigin(req),
        ipAddress: getClientIp(req),
      });
      if ((issued as any).onePageBlocked) {
        return res.status(400).json({
          success: false,
          code: 'ONE_PAGE_LIMIT_EXCEEDED',
          message: (issued as any).errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
          segments: (issued as any).segments,
        });
      }
      const { plainCode, codeRecord, smsResult } = issued as any;

      broadcastDataChange('team_lead_created', { teamLead: newLead });

      return res.json({
        success: true,
        teamLead: {
          ...newLead,
          latestAccessCodeMasked: codeRecord.maskedPrefix,
          latestAccessCodeExpiresAt: codeRecord.expiresAt,
          latestAccessCodeStatus: 'unused',
          latestAccessCodeSmsStatus: codeRecord.smsDeliveryStatus,
        },
        oneTimeAccessCode: plainCode,
        smsResult,
        message: `Electoral Team Lead "${cleanName}" created and single-use code ${sendSms ? 'dispatched via SMS' : 'generated'}.`,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: error?.message || 'Failed to create Team Lead.' });
    }
  });

  router.post('/admin/team-leads/:id/generate-code', async (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    const lead = memoryStore.electoralTeamLeads.find((t: any) => t.id === req.params.id);
    if (!lead) {
      return res.status(404).json({ success: false, message: 'Electoral Team Lead not found.' });
    }
    const leadElection = (memoryStore.elections || []).find(
      (e: any) => e && (String(e.id) === String(lead.electionId) || String(e._id) === String(lead.electionId))
    );
    if (leadElection && !supportsTeamLeadPortalForMode(leadElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }
    if (lead.status !== 'active') {
      return res.status(400).json({ success: false, message: 'Reactivate this Team Lead before generating a new access code.' });
    }

    const sendSms = req.body?.sendSms !== false;
    const actorName = session.user?.name || session.user?.username || 'Administrator';
    const actorRole = (session.user as any)?.role === 'super_admin' ? 'Super Admin' : 'Admin';

    const issued = await issueTeamLeadAccessCode({
      lead,
      actorName,
      actorRole,
      actorId: session.user?.id,
      sendSms,
      origin: resolveOrigin(req),
      ipAddress: getClientIp(req),
    });
    if ((issued as any).onePageBlocked) {
      return res.status(400).json({
        success: false,
        code: 'ONE_PAGE_LIMIT_EXCEEDED',
        message: (issued as any).errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
        segments: (issued as any).segments,
      });
    }
    const { plainCode, codeRecord, smsResult } = issued as any;

    broadcastDataChange('team_lead_updated', { teamLeadId: lead.id });
    return res.json({
      success: true,
      oneTimeAccessCode: plainCode,
      codeMeta: {
        id: codeRecord.id,
        maskedPrefix: codeRecord.maskedPrefix,
        expiresAt: codeRecord.expiresAt,
        smsDeliveryStatus: codeRecord.smsDeliveryStatus,
      },
      smsResult,
      message: sendSms
        ? 'Fresh single-use authorization code generated and sent via SMS.'
        : 'Fresh single-use authorization code generated.',
    });
  });

  router.patch('/admin/team-leads/:id/status', async (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    const idx = memoryStore.electoralTeamLeads.findIndex((t: any) => t.id === req.params.id);
    if (idx < 0) {
      return res.status(404).json({ success: false, message: 'Electoral Team Lead not found.' });
    }
    const nextStatus = req.body?.status;
    if (!['active', 'suspended', 'revoked'].includes(nextStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid status value.' });
    }

    const prevStatus = memoryStore.electoralTeamLeads[idx].status;
    memoryStore.electoralTeamLeads[idx] = {
      ...memoryStore.electoralTeamLeads[idx],
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    const updated = memoryStore.electoralTeamLeads[idx];
    await persistToSupabase('electoral_team_leads', updated.id, updated);

    if (nextStatus !== 'active') {
      revokeSessionsByUserId(updated.id);
      const revokedCodes: any[] = [];
      for (const c of memoryStore.teamLeadAccessCodes) {
        if (c.teamLeadId === updated.id && !c.isUsed && !c.isRevoked) {
          c.isRevoked = true;
          c.revokedAt = new Date().toISOString();
          revokedCodes.push(c);
        }
      }
      if (revokedCodes.length > 0) await persistBatchToSupabase('team_lead_access_codes', revokedCodes);
    }

    await recordRegistrationAudit({
      actorName: session.user?.name || 'Administrator',
      actorRole: (session.user as any)?.role === 'super_admin' ? 'Super Admin' : 'Admin',
      actorId: session.user?.id,
      action: 'TEAM_LEAD_STATUS_CHANGED',
      entityType: 'team_lead',
      entityId: updated.id,
      details: `Team Lead ${updated.fullName} status changed from "${prevStatus}" to "${nextStatus}".`,
      beforeValue: { status: prevStatus },
      afterValue: { status: nextStatus },
      ipAddress: getClientIp(req),
    });

    broadcastDataChange('team_lead_updated', { teamLead: updated });
    return res.json({ success: true, teamLead: updated, message: `Team Lead status updated to ${nextStatus}.` });
  });

  router.get('/admin/team-leads/:id/submissions', (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    const submissions = memoryStore.delegateSubmissions
      .filter((s: any) => s.teamLeadId === req.params.id)
      .sort((a: any, b: any) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    return res.json({ success: true, submissions });
  });

  // ==========================================================================
  // 3. TEAM LEAD PORTAL LOGIN & WORKSPACE (ISOLATED TENANT)
  // ==========================================================================

  router.post('/team-lead-auth/login', async (req, res) => {
    ensureArrays();
    const ip = getClientIp(req);
    if (!checkRateLimit(`tl-login:${ip}`, 15, 10 * 60 * 1000)) {
      return res.status(429).json({
        success: false,
        message: 'Too many authentication attempts. Please wait a few minutes and try again.',
      });
    }

    const settings = getRegistrationSettingsRecord(memoryStore);

    try {
      const body = req.body || {};
      const rawCode = body.accessCode ?? body.authorizationCode ?? body.code;
      const rawPhone = body.phone ?? body.phoneNumber;
      const normalizedInputCode = normalizeCodeInput(rawCode);
      const normalizedInputPhone = formatNigerianPhoneServer(String(rawPhone || '').trim());

      if (!normalizedInputCode || !normalizedInputPhone) {
        return res.status(400).json({
          success: false,
          message: 'Please enter both your authorization code and registered mobile phone number.',
        });
      }

      const incomingDigest = hashNormalizedCode(normalizedInputCode);
      const matchedCode = memoryStore.teamLeadAccessCodes.find((c: any) =>
        timingSafeHexEqual(String(c.codeHash || ''), incomingDigest)
      );

      if (!matchedCode) {
        return res.status(401).json({
          success: false,
          message: 'Invalid authorization code or phone number. Please verify your SMS message.',
        });
      }

      if (matchedCode.isRevoked) {
        return res.status(403).json({
          success: false,
          message: 'This authorization code has been revoked by the Super Administrator.',
        });
      }

      if (matchedCode.isUsed) {
        return res.status(401).json({
          success: false,
          message: 'This single-use authorization code has already been used. Request a new code from your Administrator.',
        });
      }

      if (new Date(matchedCode.expiresAt).getTime() <= Date.now()) {
        return res.status(401).json({
          success: false,
          message: 'This authorization code has expired. Please request a fresh code from the Administrator.',
        });
      }

      const lead = memoryStore.electoralTeamLeads.find((t: any) => t.id === matchedCode.teamLeadId);
      if (!lead) {
        return res.status(401).json({ success: false, message: 'Team Lead account not found.' });
      }

      if (lead.normalizedPhone !== normalizedInputPhone) {
        return res.status(401).json({
          success: false,
          message: 'Identity verification failed: Phone number does not match the authorized Team Lead.',
        });
      }

      if (lead.status !== 'active') {
        return res.status(403).json({
          success: false,
          message: `Your Team Lead account is currently ${lead.status}. Contact the Super Administrator.`,
        });
      }

      const leadElection = (memoryStore.elections || []).find(
        (e: any) => String(e.id) === String(lead.electionId)
      );
      if (leadElection && !supportsTeamLeadPortalForMode(leadElection.votingAuthMode)) {
        return res.status(403).json({
          success: false,
          code: 'INACTIVE_REGISTRATION_WORKFLOW',
          error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
          message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        });
      }
      const isScratchCardElection = isScratchCardMode(leadElection?.votingAuthMode);
      if (!settings.communityDelegateRegistrationEnabled && !isScratchCardElection) {
        return res.status(403).json({
          success: false,
          message: 'Community Delegate Self-Registration is currently suspended by the Super Administrator.',
        });
      }

      // Consume single-use authorization code atomically
      const nowIso = new Date().toISOString();
      matchedCode.isUsed = true;
      matchedCode.usedAt = nowIso;
      lead.lastLoginAt = nowIso;
      lead.updatedAt = nowIso;

      await Promise.all([
        persistToSupabase('team_lead_access_codes', matchedCode.id, matchedCode),
        persistToSupabase('electoral_team_leads', lead.id, lead),
      ]);

      const safeUser = {
        ...lead,
        name: lead.fullName,
        electionTitle: resolveElectionTitle(lead.electionId),
        votingAuthMode: leadElection?.votingAuthMode || 'registered_voters',
        role: 'team_lead',
      };
      const token = createSessionToken('team_lead', safeUser);

      await recordRegistrationAudit({
        actorName: lead.fullName,
        actorRole: 'Team Lead',
        actorId: lead.id,
        action: 'TEAM_LEAD_LOGIN_SUCCESS',
        entityType: 'team_lead',
        entityId: lead.id,
        details: `Team Lead ${lead.fullName} (${lead.community}) authenticated using single-use code ${matchedCode.maskedPrefix}.`,
        ipAddress: ip,
      });

      return res.json({
        success: true,
        role: 'team_lead',
        token,
        sessionToken: token,
        teamLead: safeUser,
        user: safeUser,
        message: 'Team Lead identity verified. Welcome to the Community Delegate workspace.',
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: error?.message || 'Team Lead login error.' });
    }
  });

  router.get('/team-lead-portal/overview', (req, res) => {
    const auth = requireTeamLeadAuth(req, res);
    if (!auth) return;
    ensureArrays();

    const { teamLead } = auth;
    const ownSubmissions = memoryStore.delegateSubmissions
      .filter((s: any) => s.teamLeadId === teamLead.id)
      .sort((a: any, b: any) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    // Strict scoping: ONLY this Team Lead's delegates, NEVER registration code hashes or secret tokens
    const ownDelegates = memoryStore.communityDelegates
      .filter((d: any) => d.teamLeadId === teamLead.id)
      .map((d: any) => ({
        id: d.id,
        submissionId: d.submissionId,
        submissionReference: d.submissionReference,
        serialNumber: d.serialNumber,
        fullName: d.fullName,
        phone: d.phone,
        normalizedPhone: d.normalizedPhone,
        email: d.email,
        department: d.department,
        community: d.community,
        electionId: d.electionId,
        approvalStatus: d.approvalStatus,
        rejectionReason: d.rejectionReason,
        smsStatus: d.smsStatus,
        registrationStatus: d.registrationStatus,
        linkedVoterId: d.linkedVoterId,
        registeredAt: d.registeredAt,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      }));

    const nonDraftDelegates = ownDelegates.filter((d: any) => d.approvalStatus !== 'draft');
    const summary = {
      totalSubmitted: nonDraftDelegates.length,
      approved: nonDraftDelegates.filter((d: any) => d.approvalStatus === 'approved').length,
      rejected: nonDraftDelegates.filter((d: any) => d.approvalStatus === 'rejected').length,
      invitationsSent: nonDraftDelegates.filter((d: any) => d.smsStatus === 'sent' || d.smsStatus === 'delivered').length,
      registered: nonDraftDelegates.filter((d: any) => d.registrationStatus === 'registered').length,
      pending: nonDraftDelegates.filter(
        (d: any) => d.approvalStatus === 'pending' || (d.approvalStatus === 'approved' && d.registrationStatus !== 'registered')
      ).length,
    };

    const settings = getRegistrationSettingsRecord(memoryStore);

    return res.json({
      success: true,
      teamLead: {
        ...teamLead,
        electionTitle: resolveElectionTitle(teamLead.electionId),
        votingAuthMode: auth.leadElection?.votingAuthMode || 'registered_voters',
      },
      election: auth.leadElection
        ? {
            id: auth.leadElection.id,
            title: auth.leadElection.title,
            organization: auth.leadElection.organization,
            status: auth.leadElection.status,
            votingAuthMode: auth.leadElection.votingAuthMode || 'registered_voters',
          }
        : null,
      summary,
      submissions: ownSubmissions,
      delegates: ownDelegates,
      limits: {
        maxDelegatesPerSubmission: settings.maxDelegatesPerSubmission,
      },
    });
  });

  router.post('/team-lead-portal/validate', (req, res) => {
    const auth = requireTeamLeadAuth(req, res);
    if (!auth) return;

    const mode = auth.leadElection?.votingAuthMode || 'registered_voters';
    if (!isRegisteredVotersMode(mode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }

    const { delegates, draftId } = req.body || {};
    if (!Array.isArray(delegates)) {
      return res.status(400).json({ success: false, message: 'Delegates array is required.' });
    }

    const report = validateDelegateRowsInternal(
      delegates,
      auth.teamLead.electionId,
      auth.teamLead.id,
      draftId ? String(draftId) : undefined
    );

    return res.json({ success: true, report });
  });

  router.post('/team-lead-portal/submissions', async (req, res) => {
    const auth = requireTeamLeadAuth(req, res);
    if (!auth) return;
    ensureArrays();

    try {
      const { teamLead, leadElection } = auth;
      const electionMode = leadElection?.votingAuthMode || 'registered_voters';
      if (!isRegisteredVotersMode(electionMode)) {
        return res.status(403).json({
          success: false,
          code: 'INACTIVE_REGISTRATION_WORKFLOW',
          error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
          message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        });
      }
      const settings = getRegistrationSettingsRecord(memoryStore);
      const {
        mode = 'submit',
        draftId,
        targetQuantity,
        delegates,
      } = req.body || {};

      if (!Array.isArray(delegates) || delegates.length === 0) {
        return res.status(400).json({ success: false, message: 'At least one delegate entry is required.' });
      }

      if (delegates.length > settings.maxDelegatesPerSubmission) {
        return res.status(400).json({
          success: false,
          message: `Maximum allowed delegates per submission is ${settings.maxDelegatesPerSubmission.toLocaleString()}.`,
        });
      }

      const resolvedTargetQty = Math.max(delegates.length, Number(targetQuantity || delegates.length));

      // Prevent editing post-approval or post-submission lists
      if (draftId) {
        const existingSub = memoryStore.delegateSubmissions.find(
          (s: any) => s.id === draftId && s.teamLeadId === teamLead.id
        );
        if (!existingSub) {
          return res.status(404).json({ success: false, message: 'Draft submission not found.' });
        }
        if (existingSub.status !== 'draft') {
          return res.status(403).json({
            success: false,
            message: 'Submitted or reviewed delegate lists cannot be modified directly. Contact the Super Administrator for authorized corrections.',
          });
        }
      }

      const report = validateDelegateRowsInternal(
        delegates,
        teamLead.electionId,
        teamLead.id,
        draftId ? String(draftId) : undefined
      );

      if (mode === 'submit' && (report.invalidCount > 0 || report.duplicateCount > 0 || report.validCount === 0)) {
        return res.status(400).json({
          success: false,
          message: `Submission paused: ${report.invalidCount} invalid and ${report.duplicateCount} duplicate entries detected. Please review and correct all flagged entries before final submission.`,
          report,
        });
      }

      const nowIso = new Date().toISOString();
      const isDraft = mode === 'draft';
      const submissionId = draftId || `dsub-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const existingSub = draftId
        ? memoryStore.delegateSubmissions.find((s: any) => s.id === draftId)
        : null;
      const submissionReference =
        existingSub?.submissionReference ||
        `SUB-${nowIso.slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const electionTitle = resolveElectionTitle(teamLead.electionId);

      // Remove old rows if updating an existing draft
      if (existingSub) {
        memoryStore.communityDelegates = memoryStore.communityDelegates.filter(
          (d: any) => d.submissionId !== submissionId
        );
      }

      const newDelegateRows = report.rows.map((row: any, index: number) => ({
        id: row.id || `cdel-${Date.now()}-${index}-${crypto.randomBytes(2).toString('hex')}`,
        submissionId,
        submissionReference,
        teamLeadId: teamLead.id,
        teamLeadName: teamLead.fullName,
        community: teamLead.community,
        electionId: teamLead.electionId,
        electionTitle,
        serialNumber: row.serialNumber || index + 1,
        fullName: row.fullName,
        phone: row.normalizedPhone || row.phone,
        normalizedPhone: row.normalizedPhone || row.phone,
        email: row.email || undefined,
        department: row.department || undefined,
        approvalStatus: isDraft ? ('draft' as const) : ('pending' as const),
        codeStatus: 'not_generated' as const,
        smsStatus: 'not_sent' as const,
        registrationStatus: isDraft ? ('pending_submission' as const) : ('awaiting_approval' as const),
        validationStatus: row.validationStatus,
        validationMessage: row.validationMessage,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));

      const submissionRecord = {
        id: submissionId,
        submissionReference,
        teamLeadId: teamLead.id,
        teamLeadName: teamLead.fullName,
        teamLeadPhone: teamLead.normalizedPhone,
        community: teamLead.community,
        electionId: teamLead.electionId,
        electionTitle,
        targetQuantity: resolvedTargetQty,
        submittedCount: newDelegateRows.length,
        validCount: report.validCount,
        duplicateCount: report.duplicateCount,
        invalidCount: report.invalidCount,
        status: isDraft ? ('draft' as const) : ('pending_review' as const),
        submittedAt: isDraft ? undefined : nowIso,
        createdAt: existingSub?.createdAt || nowIso,
        updatedAt: nowIso,
        approvedCount: 0,
        rejectedCount: 0,
        pendingCount: isDraft ? 0 : newDelegateRows.length,
        codesGeneratedCount: 0,
        registeredCount: 0,
      };

      const subIdx = memoryStore.delegateSubmissions.findIndex((s: any) => s.id === submissionId);
      if (subIdx >= 0) memoryStore.delegateSubmissions[subIdx] = submissionRecord;
      else memoryStore.delegateSubmissions.unshift(submissionRecord);

      memoryStore.communityDelegates.push(...newDelegateRows);

      await Promise.all([
        persistToSupabase('delegate_submissions', submissionRecord.id, submissionRecord),
        persistBatchToSupabase('community_delegates', newDelegateRows),
      ]);

      await recordRegistrationAudit({
        actorName: teamLead.fullName,
        actorRole: 'Team Lead',
        actorId: teamLead.id,
        action: isDraft ? 'DELEGATE_DRAFT_SAVED' : 'DELEGATE_LIST_SUBMITTED',
        entityType: 'submission',
        entityId: submissionRecord.id,
        details: `${isDraft ? 'Saved draft' : 'Submitted'} ${newDelegateRows.length} delegates for ${teamLead.community} (Ref: ${submissionReference}).`,
        ipAddress: getClientIp(req),
      });

      broadcastDataChange('delegate_submission_updated', { submission: submissionRecord });

      return res.json({
        success: true,
        submission: submissionRecord,
        report,
        message: isDraft
          ? `Draft saved with ${newDelegateRows.length} delegate record(s) (Ref: ${submissionReference}).`
          : `Successfully submitted ${newDelegateRows.length} delegates for Super Admin review (Ref: ${submissionReference}).`,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: error?.message || 'Failed to save delegate submission.' });
    }
  });

  // ==========================================================================
  // 4. SUPER ADMIN: DELEGATE SUBMISSIONS, APPROVAL & CODE DISPATCH
  // ==========================================================================

  router.get('/admin/delegate-submissions', (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    const { electionId, status, teamLeadId, search } = req.query as Record<string, string>;
    let list = memoryStore.delegateSubmissions.filter((s: any) => s.status !== 'draft');

    if (electionId && electionId !== 'all') list = list.filter((s: any) => s.electionId === electionId);
    if (status && status !== 'all') list = list.filter((s: any) => s.status === status);
    if (teamLeadId && teamLeadId !== 'all') list = list.filter((s: any) => s.teamLeadId === teamLeadId);
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (s: any) =>
          String(s.submissionReference || '').toLowerCase().includes(q) ||
          String(s.teamLeadName || '').toLowerCase().includes(q) ||
          String(s.community || '').toLowerCase().includes(q) ||
          String(s.electionTitle || '').toLowerCase().includes(q)
      );
    }

    list = [...list].sort((a: any, b: any) => new Date(b.submittedAt || b.updatedAt).getTime() - new Date(a.submittedAt || a.updatedAt).getTime());
    return res.json({ success: true, submissions: list });
  });

  router.get('/admin/delegate-submissions/:id', (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    const sub = memoryStore.delegateSubmissions.find((s: any) => s.id === req.params.id);
    if (!sub) {
      return res.status(404).json({ success: false, message: 'Delegate submission not found.' });
    }

    const now = Date.now();
    const delegates = memoryStore.communityDelegates
      .filter((d: any) => d.submissionId === sub.id)
      .sort((a: any, b: any) => (a.serialNumber || 0) - (b.serialNumber || 0))
      .map((d: any) => {
        const codeMeta = d.codeId
          ? memoryStore.delegateRegistrationCodes.find((c: any) => c.id === d.codeId)
          : null;
        let effectiveCodeStatus = d.codeStatus;
        if (codeMeta) {
          if (codeMeta.isRevoked) effectiveCodeStatus = 'revoked';
          else if (codeMeta.isUsed) effectiveCodeStatus = 'used';
          else if (new Date(codeMeta.expiresAt).getTime() <= now) effectiveCodeStatus = 'expired';
        }
        return {
          ...d,
          codeStatus: effectiveCodeStatus,
          codeMaskedPrefix: codeMeta?.maskedPrefix,
        };
      });

    const batches = memoryStore.smsDispatchBatches
      .filter((b: any) => b.submissionId === sub.id)
      .sort((a: any, b: any) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());

    return res.json({ success: true, submission: sub, delegates, batches });
  });

  router.patch('/admin/delegates/:id', async (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    const idx = memoryStore.communityDelegates.findIndex((d: any) => d.id === req.params.id);
    if (idx < 0) {
      return res.status(404).json({ success: false, message: 'Delegate record not found.' });
    }

    const current = memoryStore.communityDelegates[idx];
    if (current.registrationStatus === 'registered') {
      return res.status(400).json({
        success: false,
        message: 'Cannot modify delegate record after voter registration has already been completed.',
      });
    }

    const nextName =
      req.body?.fullName !== undefined ? String(req.body.fullName).trim().replace(/\s+/g, ' ') : current.fullName;
    const rawPhone = req.body?.phone !== undefined ? String(req.body.phone).trim() : current.phone;
    const normalizedPhone = formatNigerianPhoneServer(rawPhone);

    if (!nextName || nextName.length < 2) {
      return res.status(400).json({ success: false, message: 'Delegate full name is required.' });
    }
    if (!isValidNigerianPhoneServer(normalizedPhone)) {
      return res.status(400).json({ success: false, message: 'Invalid Nigerian phone number format.' });
    }

    // Check duplicate against other non-rejected delegates & voters in election
    const dupVoter = memoryStore.voters.find((v: any) => {
      if (current.electionId && v?.electionId && v.electionId !== current.electionId) return false;
      const vp = formatNigerianPhoneServer(v?.phoneNumber || v?.phone || '');
      return vp && vp === normalizedPhone;
    });
    if (dupVoter) {
      return res.status(400).json({
        success: false,
        message: `Phone ${normalizedPhone} is already registered to voter ${dupVoter.voterId}.`,
      });
    }

    const dupDelegate = memoryStore.communityDelegates.find(
      (d: any) =>
        d.id !== current.id &&
        d.electionId === current.electionId &&
        d.normalizedPhone === normalizedPhone &&
        d.approvalStatus !== 'rejected'
    );
    if (dupDelegate) {
      return res.status(400).json({
        success: false,
        message: `Phone ${normalizedPhone} already exists in submission ${dupDelegate.submissionReference}.`,
      });
    }

    const actorName = session.user?.name || session.user?.username || 'Administrator';
    const nowIso = new Date().toISOString();

    const nextEmail =
      req.body?.email !== undefined ? String(req.body.email).trim().toLowerCase() : current.email;
    const nextDepartment =
      req.body?.department !== undefined ? String(req.body.department).trim() : current.department;

    if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      return res.status(400).json({ success: false, message: 'Invalid email address format.' });
    }

    const updated = {
      ...current,
      fullName: nextName,
      phone: normalizedPhone,
      normalizedPhone,
      email: nextEmail || undefined,
      department: nextDepartment || undefined,
      editedBy: actorName,
      editedAt: nowIso,
      updatedAt: nowIso,
    };
    memoryStore.communityDelegates[idx] = updated;
    await persistToSupabase('community_delegates', updated.id, updated);

    await recordRegistrationAudit({
      actorName,
      actorRole: (session.user as any)?.role === 'super_admin' ? 'Super Admin' : 'Admin',
      actorId: session.user?.id,
      action: 'DELEGATE_RECORD_EDITED',
      entityType: 'delegate',
      entityId: updated.id,
      details: `Edited delegate #${updated.serialNumber} in submission ${updated.submissionReference}: "${current.fullName}" (${current.normalizedPhone}) -> "${updated.fullName}" (${updated.normalizedPhone}).`,
      beforeValue: { fullName: current.fullName, phone: current.normalizedPhone },
      afterValue: { fullName: updated.fullName, phone: updated.normalizedPhone },
      ipAddress: getClientIp(req),
    });

    broadcastDataChange('delegate_updated', { delegate: updated });
    return res.json({ success: true, delegate: updated, message: 'Delegate record updated with audit trail.' });
  });

  router.post('/admin/delegate-submissions/:id/review', async (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    const sub = memoryStore.delegateSubmissions.find((s: any) => s.id === req.params.id);
    if (!sub) {
      return res.status(404).json({ success: false, message: 'Delegate submission not found.' });
    }
    const subElection = (memoryStore.elections || []).find(
      (e: any) => e && (String(e.id) === String(sub.electionId) || String(e._id) === String(sub.electionId))
    );
    if (subElection && !isRegisteredVotersMode(subElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }

    const { action, reason, approvedDelegateIds, rejectedDelegateIds } = req.body || {};
    if (!['approve_all', 'reject_all', 'partial_approve'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Invalid review action.' });
    }

    if (action === 'reject_all' && (!reason || !String(reason).trim())) {
      return res.status(400).json({ success: false, message: 'Please provide a rejection reason.' });
    }

    const actorName = session.user?.name || session.user?.username || 'Administrator';
    const actorRole = (session.user as any)?.role === 'super_admin' ? 'Super Admin' : 'Admin';
    const nowIso = new Date().toISOString();
    const approveSet = new Set(Array.isArray(approvedDelegateIds) ? approvedDelegateIds.map(String) : []);
    const rejectSet = new Set(Array.isArray(rejectedDelegateIds) ? rejectedDelegateIds.map(String) : []);

    const delegates = memoryStore.communityDelegates.filter((d: any) => d.submissionId === sub.id);

    // Check for duplicate mobile phone numbers BEFORE approving any delegate
    const normalizePhoneKey = (raw: unknown): string => {
      const formatted = formatNigerianPhoneServer(String(raw || '').trim());
      if (formatted && formatted !== 'N/A' && formatted.startsWith('+')) return formatted;
      return String(raw || '').replace(/\D/g, '');
    };

    const delegatesToApprove =
      action === 'approve_all'
        ? delegates.filter((d: any) => d.approvalStatus !== 'rejected')
        : action === 'partial_approve'
        ? delegates.filter((d: any) => approveSet.has(d.id))
        : [];

    if (delegatesToApprove.length > 0) {
      const targetElectionId = String(sub.electionId || '');
      const approvedByPhone = new Map<string, any[]>();
      for (const existing of memoryStore.communityDelegates || []) {
        if (!existing || existing.approvalStatus !== 'approved') continue;
        if (targetElectionId && existing.electionId && String(existing.electionId) !== targetElectionId) continue;
        const pKey = normalizePhoneKey(existing.normalizedPhone || existing.phone);
        if (!pKey) continue;
        const arr = approvedByPhone.get(pKey) || [];
        arr.push(existing);
        approvedByPhone.set(pKey, arr);
      }

      const votersByPhone = new Map<string, any[]>();
      for (const voter of memoryStore.voters || []) {
        if (!voter) continue;
        if (targetElectionId && voter.electionId && String(voter.electionId) !== targetElectionId) continue;
        const pKey = normalizePhoneKey(voter.phoneNumber || voter.phone);
        if (!pKey) continue;
        const arr = votersByPhone.get(pKey) || [];
        arr.push(voter);
        votersByPhone.set(pKey, arr);
      }

      const batchByPhone = new Map<string, any[]>();
      for (const cand of delegatesToApprove) {
        const pKey = normalizePhoneKey(cand.normalizedPhone || cand.phone);
        if (!pKey) continue;
        const arr = batchByPhone.get(pKey) || [];
        arr.push(cand);
        batchByPhone.set(pKey, arr);
      }

      const duplicatePhoneConflicts: Array<{
        delegateId: string;
        serialNumber: number;
        fullName: string;
        phone: string;
        conflictingContacts: Array<{
          source: 'approved_delegate' | 'registered_voter' | 'selected_batch';
          id: string;
          fullName: string;
          phone: string;
          serialNumber?: number;
          submissionReference?: string;
          community?: string;
          teamLeadName?: string;
          voterId?: string;
        }>;
      }> = [];

      for (const cand of delegatesToApprove) {
        const pKey = normalizePhoneKey(cand.normalizedPhone || cand.phone);
        if (!pKey) continue;

        const conflictingContacts: Array<{
          source: 'approved_delegate' | 'registered_voter' | 'selected_batch';
          id: string;
          fullName: string;
          phone: string;
          serialNumber?: number;
          submissionReference?: string;
          community?: string;
          teamLeadName?: string;
          voterId?: string;
        }> = [];
        const seenConflictKeys = new Set<string>();

        for (const existing of approvedByPhone.get(pKey) || []) {
          if (existing.id === cand.id) continue;
          const dedupKey = `del:${existing.id}`;
          if (seenConflictKeys.has(dedupKey)) continue;
          seenConflictKeys.add(dedupKey);
          conflictingContacts.push({
            source: 'approved_delegate',
            id: existing.id,
            fullName: existing.fullName,
            phone: existing.normalizedPhone || existing.phone,
            serialNumber: existing.serialNumber,
            submissionReference: existing.submissionReference,
            community: existing.community,
            teamLeadName: existing.teamLeadName,
            voterId: existing.linkedVoterId || undefined,
          });
        }

        for (const voter of votersByPhone.get(pKey) || []) {
          if (
            (cand.linkedVoterRecordId && voter.id === cand.linkedVoterRecordId) ||
            (cand.linkedVoterId && voter.voterId === cand.linkedVoterId)
          ) {
            continue;
          }
          // Skip if already represented by an approved delegate linked to this voter
          const alreadyListedViaDelegate = conflictingContacts.some(
            (c) => c.voterId && voter.voterId && c.voterId === voter.voterId
          );
          if (alreadyListedViaDelegate) continue;

          const dedupKey = `voter:${voter.id}`;
          if (seenConflictKeys.has(dedupKey)) continue;
          seenConflictKeys.add(dedupKey);
          conflictingContacts.push({
            source: 'registered_voter',
            id: voter.id,
            fullName: voter.fullName || voter.name || 'Registered Voter',
            phone: voter.phoneNumber || voter.phone || pKey,
            voterId: voter.voterId,
            community: voter.constituency || voter.department,
          });
        }

        for (const peer of batchByPhone.get(pKey) || []) {
          if (peer.id === cand.id) continue;
          const dedupKey = `del:${peer.id}`;
          if (seenConflictKeys.has(dedupKey)) continue;
          seenConflictKeys.add(dedupKey);
          conflictingContacts.push({
            source: 'selected_batch',
            id: peer.id,
            fullName: peer.fullName,
            phone: peer.normalizedPhone || peer.phone,
            serialNumber: peer.serialNumber,
            submissionReference: peer.submissionReference,
            community: peer.community,
            teamLeadName: peer.teamLeadName,
          });
        }

        if (conflictingContacts.length > 0) {
          duplicatePhoneConflicts.push({
            delegateId: cand.id,
            serialNumber: cand.serialNumber,
            fullName: cand.fullName,
            phone: cand.normalizedPhone || cand.phone || pKey,
            conflictingContacts,
          });
        }
      }

      if (duplicatePhoneConflicts.length > 0) {
        const summaryLines = duplicatePhoneConflicts.slice(0, 5).map((conflict) => {
          const matchesDesc = conflict.conflictingContacts
            .map((m) => {
              if (m.source === 'registered_voter') {
                return `${m.fullName} (Registered Voter ${m.voterId || ''})`;
              }
              if (m.source === 'selected_batch') {
                return `#${m.serialNumber ?? '?'} ${m.fullName} (selected in this list)`;
              }
              return `#${m.serialNumber ?? '?'} ${m.fullName} (Previously Approved · Ref: ${m.submissionReference || 'N/A'}${m.community ? `, ${m.community}` : ''})`;
            })
            .join('; ');
          return `#${conflict.serialNumber} ${conflict.fullName} [${conflict.phone}] -> same number as: ${matchesDesc}`;
        });
        const extraCount =
          duplicatePhoneConflicts.length > 5
            ? ` (+${duplicatePhoneConflicts.length - 5} more duplicate contact(s))`
            : '';

        const conflictMessage = `Approval blocked: Duplicate mobile phone number detected. Duplicate numbers are not allowed. Contacts sharing the same number: ${summaryLines.join(' | ')}${extraCount}`;

        await recordRegistrationAudit({
          actorName,
          actorRole,
          actorId: session.user?.id,
          action: 'SUBMISSION_APPROVAL_BLOCKED_DUPLICATE_PHONE',
          entityType: 'submission',
          entityId: sub.id,
          details: conflictMessage,
          ipAddress: getClientIp(req),
        });

        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_PHONE_NUMBER',
          message: conflictMessage,
          duplicatePhoneConflicts,
        });
      }
    }

    const updatedDelegates: any[] = [];

    for (const d of delegates) {
      let nextApproval = d.approvalStatus;
      let nextReg = d.registrationStatus;
      let nextReason = d.rejectionReason;

      if (action === 'approve_all') {
        if (d.approvalStatus !== 'rejected') {
          nextApproval = 'approved';
          if (nextReg === 'awaiting_approval' || nextReg === 'pending_submission') {
            nextReg = 'pending_registration';
          }
          nextReason = undefined;
        }
      } else if (action === 'reject_all') {
        if (d.registrationStatus !== 'registered') {
          nextApproval = 'rejected';
          nextReg = 'rejected';
          nextReason = String(reason).trim();
        }
      } else if (action === 'partial_approve') {
        if (approveSet.has(d.id)) {
          nextApproval = 'approved';
          if (nextReg === 'awaiting_approval' || nextReg === 'rejected') {
            nextReg = 'pending_registration';
          }
          nextReason = undefined;
        } else if (rejectSet.has(d.id) && d.registrationStatus !== 'registered') {
          nextApproval = 'rejected';
          nextReg = 'rejected';
          nextReason = reason ? String(reason).trim() : 'Excluded during partial review';
        }
      }

      if (nextApproval !== d.approvalStatus || nextReg !== d.registrationStatus || nextReason !== d.rejectionReason) {
        d.approvalStatus = nextApproval;
        d.registrationStatus = nextReg;
        d.rejectionReason = nextReason;
        d.updatedAt = nowIso;
        updatedDelegates.push(d);
      }
    }

    sub.reviewedBy = actorName;
    sub.reviewedAt = nowIso;
    if (action === 'reject_all') sub.rejectionReason = String(reason).trim();
    else if (action === 'approve_all') sub.rejectionReason = undefined;

    if (updatedDelegates.length > 0) {
      await persistBatchToSupabase('community_delegates', updatedDelegates);
    }
    const updatedSub = await recomputeSubmissionStats(sub.id);

    await recordRegistrationAudit({
      actorName,
      actorRole,
      actorId: session.user?.id,
      action:
        action === 'approve_all'
          ? 'SUBMISSION_APPROVED'
          : action === 'reject_all'
          ? 'SUBMISSION_REJECTED'
          : 'SUBMISSION_PARTIALLY_APPROVED',
      entityType: 'submission',
      entityId: sub.id,
      details: `Reviewed submission ${sub.submissionReference} (${action})${reason ? `: ${reason}` : ''}. Approved: ${updatedSub?.approvedCount}, Rejected: ${updatedSub?.rejectedCount}.`,
      ipAddress: getClientIp(req),
    });

    broadcastDataChange('delegate_submission_updated', { submission: updatedSub });
    return res.json({
      success: true,
      submission: updatedSub,
      message: `Submission ${sub.submissionReference} updated (${updatedSub?.approvedCount || 0} approved).`,
    });
  });

  // Confirmation preview before generating & sending codes
  router.post('/admin/delegate-submissions/:id/preview-dispatch', (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    const sub = memoryStore.delegateSubmissions.find((s: any) => s.id === req.params.id);
    if (!sub) {
      return res.status(404).json({ success: false, message: 'Delegate submission not found.' });
    }
    const subElection = (memoryStore.elections || []).find(
      (e: any) => e && (String(e.id) === String(sub.electionId) || String(e._id) === String(sub.electionId))
    );
    if (subElection && !isRegisteredVotersMode(subElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }

    const now = Date.now();
    const delegates = memoryStore.communityDelegates.filter((d: any) => d.submissionId === sub.id);
    const approved = delegates.filter((d: any) => d.approvalStatus === 'approved');
    const eligible = approved.filter((d: any) => {
      if (d.registrationStatus === 'registered') return false;
      if (!d.codeId) return true;
      const codeRec = memoryStore.delegateRegistrationCodes.find((c: any) => c.id === d.codeId);
      if (!codeRec) return true;
      if (codeRec.isRevoked || new Date(codeRec.expiresAt).getTime() <= now) return true;
      return false;
    });

    const smsConfig = getSmsConfigSummary();
    const settings = getRegistrationSettingsRecord(memoryStore);

    return res.json({
      success: true,
      preview: {
        submissionId: sub.id,
        submissionReference: sub.submissionReference,
        community: sub.community,
        electionTitle: sub.electionTitle,
        totalSubmitted: delegates.length,
        totalApproved: approved.length,
        eligibleToDispatch: eligible.length,
        alreadyIssuedOrRegistered: Math.max(0, approved.length - eligible.length),
        codeExpiryHours: settings.delegateCodeExpiryHours,
        smsProvider: smsConfig.provider,
        smsSandboxMode: smsConfig.mode === 'sandbox',
      },
    });
  });

  // Bulk Generate Individual Registration Codes & Queue SMS Distribution
  router.post('/admin/delegate-submissions/:id/generate-and-dispatch', async (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    const submissionId = req.params.id;
    if (activeDispatchLocks.has(submissionId)) {
      return res.status(409).json({
        success: false,
        message: 'A code generation and SMS dispatch job is already running for this submission.',
      });
    }

    const sub = memoryStore.delegateSubmissions.find((s: any) => s.id === submissionId);
    if (!sub) {
      return res.status(404).json({ success: false, message: 'Delegate submission not found.' });
    }
    const subElection = (memoryStore.elections || []).find(
      (e: any) => e && (String(e.id) === String(sub.electionId) || String(e._id) === String(sub.electionId))
    );
    if (subElection && !isRegisteredVotersMode(subElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }

    activeDispatchLocks.add(submissionId);
    try {
      const settings = getRegistrationSettingsRecord(memoryStore);
      const smsConfig = getSmsConfigSummary();
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const actorName = session.user?.name || session.user?.username || 'Administrator';
      const actorRole = (session.user as any)?.role === 'super_admin' ? 'Super Admin' : 'Admin';
      const expiresAt = new Date(now + settings.delegateCodeExpiryHours * 3600 * 1000).toISOString();
      const expiryShort = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Africa/Lagos',
        day: '2-digit',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).format(new Date(expiresAt));

      const delegates = memoryStore.communityDelegates.filter((d: any) => d.submissionId === sub.id);
      const eligible = delegates.filter((d: any) => {
        if (d.approvalStatus !== 'approved' || d.registrationStatus === 'registered') return false;
        if (!d.codeId) return true;
        const codeRec = memoryStore.delegateRegistrationCodes.find((c: any) => c.id === d.codeId);
        if (!codeRec) return true;
        return Boolean(codeRec.isRevoked || new Date(codeRec.expiresAt).getTime() <= now);
      });

      if (eligible.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No eligible approved delegates require registration codes in this submission.',
        });
      }

      const activeSiteLink = resolveOfficialSmsLinkFromStore(memoryStore);
      const usedHashesInBatch = new Set<string>();
      const preparedItems = eligible.map((del: any) => {
        let plainCode = generateGovAccessCode(2, 5);
        let codeHash = hashNormalizedCode(normalizeCodeInput(plainCode));
        while (usedHashesInBatch.has(codeHash)) {
          plainCode = generateGovAccessCode(2, 5);
          codeHash = hashNormalizedCode(normalizeCodeInput(plainCode));
        }
        usedHashesInBatch.add(codeHash);

        const cleanName = normalizeAsciiForGsm7(del.fullName) || 'Delegate';
        let nameBudget = Math.min(cleanName.length, 24);
        let rawMessage = `G-VOX REGISTRATION ACCESS CODE\nDear ${truncateForSms(cleanName, nameBudget)},\nCode: ${plainCode}\nReg only, exp ${expiryShort}\n${activeSiteLink}`;
        while (calculateSmsSegmentsServer(rawMessage).septetOrUnitCount > 160 && nameBudget > 8) {
          nameBudget = Math.max(8, nameBudget - 3);
          rawMessage = `G-VOX REGISTRATION ACCESS CODE\nDear ${truncateForSms(cleanName, nameBudget)},\nCode: ${plainCode}\nReg only, exp ${expiryShort}\n${activeSiteLink}`;
        }
        return { del, plainCode, codeHash, rawMessage };
      });

      const bulkValidation = validateBulkMessagesOnePageServer(
        preparedItems.map((item) => ({
          recipientName: item.del.fullName,
          phone: item.del.normalizedPhone,
          rawMessage: item.rawMessage,
        })),
        activeSiteLink
      );

      if (!bulkValidation.allValid) {
        return res.status(400).json({
          success: false,
          code: 'ONE_PAGE_LIMIT_EXCEEDED',
          message: bulkValidation.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
          validCount: bulkValidation.validCount,
          blockedCount: bulkValidation.blockedCount,
          totalRecipients: bulkValidation.totalRecipients,
          blockedRecipients: bulkValidation.blockedRecipients,
        });
      }

      const batchId = `smsbatch-${now}-${crypto.randomBytes(3).toString('hex')}`;
      const newCodeRecords: any[] = [];
      const revokedOldCodes: any[] = [];
      const updatedDelegates: any[] = [];
      const newSmsLogs: any[] = [];
      const dispatchTasks: Array<{
        logId: string;
        delegateId: string;
        codeId: string;
        phone: string;
        recipientName: string;
        message: string;
      }> = [];

      preparedItems.forEach((item, idx) => {
        const { del, plainCode, codeHash } = item;
        const validatedTask = bulkValidation.validatedTasks[idx];

        // Revoke any old expired code on this delegate
        if (del.codeId) {
          const prevCode = memoryStore.delegateRegistrationCodes.find((c: any) => c.id === del.codeId);
          if (prevCode && !prevCode.isUsed && !prevCode.isRevoked) {
            prevCode.isRevoked = true;
            prevCode.revokedAt = nowIso;
            prevCode.revokedBy = actorName;
            revokedOldCodes.push(prevCode);
          }
        }

        const codeId = `dcode-${now}-${crypto.randomBytes(4).toString('hex')}`;
        const codeRec = {
          id: codeId,
          delegateId: del.id,
          submissionId: sub.id,
          teamLeadId: sub.teamLeadId,
          electionId: sub.electionId,
          normalizedPhone: del.normalizedPhone,
          codeHash,
          maskedPrefix: `${plainCode.slice(0, 6)}••••${plainCode.slice(-2)}`,
          credentialType: 'DELEGATE_ACCESS_CODE',
          isUsed: false,
          isRevoked: false,
          expiresAt,
          createdAt: nowIso,
          createdBy: actorName,
        };
        newCodeRecords.push(codeRec);

        del.codeId = codeId;
        del.codeStatus = 'generated';
        del.codeExpiresAt = expiresAt;
        del.smsStatus = 'queued';
        del.smsError = undefined;
        del.registrationStatus = 'pending_registration';
        del.updatedAt = nowIso;
        updatedDelegates.push(del);

        const logId = `smslog-${now}-${crypto.randomBytes(4).toString('hex')}`;
        const logRec = {
          id: logId,
          batchId,
          delegateId: del.id,
          teamLeadId: sub.teamLeadId,
          submissionId: sub.id,
          electionId: sub.electionId,
          recipientName: del.fullName,
          recipientPhone: del.normalizedPhone,
          messageType: 'delegate_registration_invite' as const,
          messageCategory: 'DELEGATE_ACCESS_CODE' as const,
          credentialType: 'DELEGATE_ACCESS_CODE' as const,
          isOtp: false,
          status: 'queued' as const,
          provider: smsConfig.provider,
          attempts: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        newSmsLogs.push(logRec);

        dispatchTasks.push({
          logId,
          delegateId: del.id,
          codeId,
          phone: del.normalizedPhone,
          recipientName: del.fullName,
          message: validatedTask.finalMessage,
        });
      });

      const batchRecord = {
        id: batchId,
        submissionId: sub.id,
        submissionReference: sub.submissionReference,
        electionId: sub.electionId,
        electionTitle: sub.electionTitle,
        totalRecipients: dispatchTasks.length,
        queuedCount: dispatchTasks.length,
        sentCount: 0,
        deliveredCount: 0,
        failedCount: 0,
        pendingRetryCount: 0,
        status: 'queued' as const,
        provider: smsConfig.provider,
        initiatedBy: actorName,
        startedAt: nowIso,
        updatedAt: nowIso,
      };

      memoryStore.delegateRegistrationCodes.push(...newCodeRecords);
      memoryStore.smsDispatchBatches.unshift(batchRecord);
      memoryStore.smsDeliveryLogs.unshift(...newSmsLogs);
      sub.latestBatchId = batchId;

      await Promise.all([
        revokedOldCodes.length > 0 ? persistBatchToSupabase('delegate_registration_codes', revokedOldCodes) : Promise.resolve(true),
        persistBatchToSupabase('delegate_registration_codes', newCodeRecords),
        persistBatchToSupabase('community_delegates', updatedDelegates),
        persistToSupabase('sms_dispatch_batches', batchRecord.id, batchRecord),
        persistBatchToSupabase('sms_delivery_logs', newSmsLogs),
      ]);
      await recomputeSubmissionStats(sub.id);

      await recordRegistrationAudit({
        actorName,
        actorRole,
        actorId: session.user?.id,
        action: 'DELEGATE_CODES_GENERATED_AND_QUEUED',
        entityType: 'sms_batch',
        entityId: batchRecord.id,
        details: `Generated ${newCodeRecords.length} single-use registration codes and queued bulk SMS batch ${batchRecord.id} for submission ${sub.submissionReference}.`,
        ipAddress: getClientIp(req),
      });

      broadcastDataChange('sms_batch_started', { batch: batchRecord });

      // Launch non-blocking async queue worker
      setImmediate(() => {
        void runSmsDispatchBatchWorker(batchRecord.id, dispatchTasks, settings.smsBatchRatePerSecond);
      });

      return res.status(202).json({
        success: true,
        batch: batchRecord,
        sandboxMode: smsConfig.mode === 'sandbox',
        validCount: bulkValidation.validCount,
        blockedCount: 0,
        message: `Generated ${newCodeRecords.length} single-use codes and started background SMS dispatch (${batchRecord.totalRecipients} recipients).`,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: error?.message || 'Failed to generate and dispatch registration codes.' });
    } finally {
      activeDispatchLocks.delete(submissionId);
    }
  });

  // Retry failed SMS messages cleanly by minting fresh single-use codes (no plaintext storage)
  router.post('/admin/sms-batches/:batchId/retry-failed', async (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    const batch = memoryStore.smsDispatchBatches.find((b: any) => b.id === req.params.batchId);
    if (!batch) {
      return res.status(404).json({ success: false, message: 'SMS dispatch batch not found.' });
    }
    const batchElection = (memoryStore.elections || []).find(
      (e: any) => e && (String(e.id) === String(batch.electionId) || String(e._id) === String(batch.electionId))
    );
    if (batchElection && !isRegisteredVotersMode(batchElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }

    const failedLogs = memoryStore.smsDeliveryLogs.filter(
      (l: any) =>
        l.batchId === batch.id &&
        (l.status === 'failed' || l.status === 'rejected' || l.status === 'pending_retry')
    );
    if (failedLogs.length === 0) {
      return res.status(400).json({ success: false, message: 'No failed SMS messages found in this batch.' });
    }

    const settings = getRegistrationSettingsRecord(memoryStore);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const actorName = session.user?.name || session.user?.username || 'Administrator';
    const expiresAt = new Date(now + settings.delegateCodeExpiryHours * 3600 * 1000).toISOString();
    const expiryShort = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Lagos',
      day: '2-digit',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(expiresAt));

    const preparedRetries: Array<{
      log: any;
      del: any;
      plainCode: string;
      codeHash: string;
      rawMessage: string;
    }> = [];

    const activeSiteLink = resolveOfficialSmsLinkFromStore(memoryStore);
    for (const log of failedLogs) {
      const del = memoryStore.communityDelegates.find((d: any) => d.id === log.delegateId);
      if (!del || del.registrationStatus === 'registered' || del.approvalStatus !== 'approved') continue;

      const plainCode = generateGovAccessCode(2, 5);
      const codeHash = hashNormalizedCode(normalizeCodeInput(plainCode));
      const cleanName = normalizeAsciiForGsm7(del.fullName) || 'Delegate';
      let nameBudget = Math.min(cleanName.length, 24);
      let rawMessage = `G-VOX REGISTRATION ACCESS CODE\nDear ${truncateForSms(cleanName, nameBudget)},\nCode: ${plainCode}\nReg only, exp ${expiryShort}\n${activeSiteLink}`;
      while (calculateSmsSegmentsServer(rawMessage).septetOrUnitCount > 160 && nameBudget > 8) {
        nameBudget = Math.max(8, nameBudget - 3);
        rawMessage = `G-VOX REGISTRATION ACCESS CODE\nDear ${truncateForSms(cleanName, nameBudget)},\nCode: ${plainCode}\nReg only, exp ${expiryShort}\n${activeSiteLink}`;
      }
      preparedRetries.push({ log, del, plainCode, codeHash, rawMessage });
    }

    if (preparedRetries.length === 0) {
      return res.status(400).json({ success: false, message: 'No eligible approved pending delegates remain to retry.' });
    }

    const retryValidation = validateBulkMessagesOnePageServer(
      preparedRetries.map((item) => ({
        recipientName: item.del.fullName,
        phone: item.del.normalizedPhone,
        rawMessage: item.rawMessage,
      })),
      activeSiteLink
    );

    if (!retryValidation.allValid) {
      return res.status(400).json({
        success: false,
        code: 'ONE_PAGE_LIMIT_EXCEEDED',
        message: retryValidation.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
        validCount: retryValidation.validCount,
        blockedCount: retryValidation.blockedCount,
        totalRecipients: retryValidation.totalRecipients,
        blockedRecipients: retryValidation.blockedRecipients,
      });
    }

    const newCodes: any[] = [];
    const revokedCodes: any[] = [];
    const updatedDelegates: any[] = [];
    const updatedLogs: any[] = [];
    const tasks: Array<{
      logId: string;
      delegateId: string;
      codeId: string;
      phone: string;
      recipientName: string;
      message: string;
    }> = [];

    preparedRetries.forEach((item, idx) => {
      const { log, del, plainCode, codeHash } = item;
      const validatedTask = retryValidation.validatedTasks[idx];

      if (del.codeId) {
        const oldCode = memoryStore.delegateRegistrationCodes.find((c: any) => c.id === del.codeId);
        if (oldCode && !oldCode.isUsed && !oldCode.isRevoked) {
          oldCode.isRevoked = true;
          oldCode.revokedAt = nowIso;
          oldCode.revokedBy = actorName;
          revokedCodes.push(oldCode);
        }
      }

      const codeId = `dcode-${now}-${crypto.randomBytes(4).toString('hex')}`;
      const newCode = {
        id: codeId,
        delegateId: del.id,
        submissionId: del.submissionId,
        teamLeadId: del.teamLeadId,
        electionId: del.electionId,
        normalizedPhone: del.normalizedPhone,
        codeHash,
        maskedPrefix: `${plainCode.slice(0, 6)}••••${plainCode.slice(-2)}`,
        credentialType: 'DELEGATE_ACCESS_CODE',
        isUsed: false,
        isRevoked: false,
        expiresAt,
        createdAt: nowIso,
        createdBy: actorName,
      };
      newCodes.push(newCode);

      del.codeId = codeId;
      del.codeStatus = 'generated';
      del.codeExpiresAt = expiresAt;
      del.smsStatus = 'pending_retry';
      del.smsError = undefined;
      del.updatedAt = nowIso;
      updatedDelegates.push(del);

      log.status = 'pending_retry';
      log.errorMessage = undefined;
      log.errorDescription = undefined;
      log.updatedAt = nowIso;
      updatedLogs.push(log);

      tasks.push({
        logId: log.id,
        delegateId: del.id,
        codeId,
        phone: del.normalizedPhone,
        recipientName: del.fullName,
        message: validatedTask.finalMessage,
      });
    });

    await Promise.all([
      revokedCodes.length > 0 ? persistBatchToSupabase('delegate_registration_codes', revokedCodes) : Promise.resolve(true),
      persistBatchToSupabase('delegate_registration_codes', newCodes),
      persistBatchToSupabase('community_delegates', updatedDelegates),
      persistBatchToSupabase('sms_delivery_logs', updatedLogs),
    ]);
    memoryStore.delegateRegistrationCodes.push(...newCodes);

    await recordRegistrationAudit({
      actorName,
      actorRole: (session.user as any)?.role === 'super_admin' ? 'Super Admin' : 'Admin',
      actorId: session.user?.id,
      action: 'SMS_BATCH_RETRY_INITIATED',
      entityType: 'sms_batch',
      entityId: batch.id,
      details: `Initiated retry of ${tasks.length} failed SMS messages for batch ${batch.id}.`,
      ipAddress: getClientIp(req),
    });

    setImmediate(() => {
      void runSmsDispatchBatchWorker(batch.id, tasks, settings.smsBatchRatePerSecond);
    });

    return res.status(202).json({
      success: true,
      retryingCount: tasks.length,
      validCount: retryValidation.validCount,
      blockedCount: 0,
      message: `Retrying ${tasks.length} failed SMS message(s) in background queue.`,
    });
  });

  // Revoke an individual unused registration code
  router.post('/admin/delegate-codes/:codeId/revoke', async (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    const codeRec = memoryStore.delegateRegistrationCodes.find((c: any) => c.id === req.params.codeId);
    if (!codeRec) {
      return res.status(404).json({ success: false, message: 'Registration code record not found.' });
    }
    if (codeRec.isUsed) {
      return res.status(400).json({ success: false, message: 'Cannot revoke a code that has already been redeemed.' });
    }

    const nowIso = new Date().toISOString();
    const actorName = session.user?.name || 'Administrator';
    codeRec.isRevoked = true;
    codeRec.revokedAt = nowIso;
    codeRec.revokedBy = actorName;
    await persistToSupabase('delegate_registration_codes', codeRec.id, codeRec);

    const del = memoryStore.communityDelegates.find((d: any) => d.id === codeRec.delegateId);
    if (del) {
      del.codeStatus = 'revoked';
      del.updatedAt = nowIso;
      await persistToSupabase('community_delegates', del.id, del);
    }

    await recordRegistrationAudit({
      actorName,
      actorRole: (session.user as any)?.role === 'super_admin' ? 'Super Admin' : 'Admin',
      actorId: session.user?.id,
      action: 'DELEGATE_CODE_REVOKED',
      entityType: 'code',
      entityId: codeRec.id,
      details: `Revoked unused registration code ${codeRec.maskedPrefix} for delegate ${del?.fullName || codeRec.delegateId}.`,
      ipAddress: getClientIp(req),
    });

    broadcastDataChange('delegate_updated', { delegate: del });
    return res.json({ success: true, message: 'Registration code revoked successfully.' });
  });

  // ==========================================================================
  // 5. SUPER ADMIN: MONITORING ANALYTICS, FILTERS & SANDBOX OUTBOX
  // ==========================================================================

  router.get('/admin/delegate-monitoring', (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    ensureArrays();

    const { electionId, community, teamLeadId, status, dateFrom, dateTo, search } = req.query as Record<string, string>;
    const now = Date.now();

    let delegates = memoryStore.communityDelegates.filter((d: any) => d.approvalStatus !== 'draft');

    if (electionId && electionId !== 'all') delegates = delegates.filter((d: any) => d.electionId === electionId);
    if (community && community !== 'all') delegates = delegates.filter((d: any) => d.community === community);
    if (teamLeadId && teamLeadId !== 'all') delegates = delegates.filter((d: any) => d.teamLeadId === teamLeadId);
    if (dateFrom) {
      const fromMs = new Date(dateFrom).getTime();
      if (Number.isFinite(fromMs)) delegates = delegates.filter((d: any) => new Date(d.createdAt).getTime() >= fromMs);
    }
    if (dateTo) {
      const toMs = new Date(dateTo).getTime() + 86400000;
      if (Number.isFinite(toMs)) delegates = delegates.filter((d: any) => new Date(d.createdAt).getTime() <= toMs);
    }

    const enriched = delegates.map((d: any) => {
      const codeRec = d.codeId ? memoryStore.delegateRegistrationCodes.find((c: any) => c.id === d.codeId) : null;
      let effectiveCodeStatus = d.codeStatus;
      if (codeRec) {
        if (codeRec.isRevoked) effectiveCodeStatus = 'revoked';
        else if (codeRec.isUsed) effectiveCodeStatus = 'used';
        else if (new Date(codeRec.expiresAt).getTime() <= now) effectiveCodeStatus = 'expired';
      }
      return {
        ...d,
        codeStatus: effectiveCodeStatus,
        codeMaskedPrefix: codeRec?.maskedPrefix,
      };
    });

    const filteredRows = enriched.filter((d: any) => {
      if (status && status !== 'all') {
        if (status === 'approved' && d.approvalStatus !== 'approved') return false;
        if (status === 'rejected' && d.approvalStatus !== 'rejected') return false;
        if (status === 'pending_review' && d.approvalStatus !== 'pending') return false;
        if (status === 'registered' && d.registrationStatus !== 'registered') return false;
        if (status === 'pending_registration' && !(d.approvalStatus === 'approved' && d.registrationStatus !== 'registered')) return false;
        if (status === 'sms_failed' && d.smsStatus !== 'failed') return false;
        if (status === 'expired_code' && d.codeStatus !== 'expired') return false;
      }
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          String(d.fullName || '').toLowerCase().includes(q) ||
          String(d.normalizedPhone || '').toLowerCase().includes(q) ||
          String(d.submissionReference || '').toLowerCase().includes(q) ||
          String(d.linkedVoterId || '').toLowerCase().includes(q) ||
          String(d.community || '').toLowerCase().includes(q) ||
          String(d.teamLeadName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    const totalSubmitted = enriched.length;
    const approved = enriched.filter((d: any) => d.approvalStatus === 'approved').length;
    const rejected = enriched.filter((d: any) => d.approvalStatus === 'rejected').length;
    const pendingReview = enriched.filter((d: any) => d.approvalStatus === 'pending').length;
    const codesGenerated = enriched.filter((d: any) => d.codeStatus !== 'not_generated').length;
    const smsSent = enriched.filter((d: any) => d.smsStatus === 'sent' || d.smsStatus === 'delivered').length;
    const smsDelivered = enriched.filter((d: any) => d.smsStatus === 'delivered').length;
    const smsFailed = enriched.filter((d: any) => d.smsStatus === 'failed').length;
    const smsPending = enriched.filter((d: any) => d.smsStatus === 'queued' || d.smsStatus === 'pending_retry').length;
    const registeredVoters = enriched.filter((d: any) => d.registrationStatus === 'registered').length;
    const pendingRegistrations = enriched.filter(
      (d: any) => d.approvalStatus === 'approved' && d.registrationStatus !== 'registered'
    ).length;
    const expiredCodes = enriched.filter((d: any) => d.codeStatus === 'expired').length;
    const unusedCodes = enriched.filter((d: any) => d.codeStatus === 'generated' || d.codeStatus === 'sent').length;
    const revokedCodes = enriched.filter((d: any) => d.codeStatus === 'revoked').length;

    const analytics = {
      totalSubmitted,
      approved,
      rejected,
      pendingReview,
      codesGenerated,
      smsSent,
      smsDelivered,
      smsFailed,
      smsPending,
      registeredVoters,
      pendingRegistrations,
      expiredCodes,
      unusedCodes,
      revokedCodes,
      rates: {
        approvalRate: totalSubmitted > 0 ? Math.round((approved / totalSubmitted) * 1000) / 10 : 0,
        smsDeliveryRate: codesGenerated > 0 ? Math.round((smsSent / codesGenerated) * 1000) / 10 : 0,
        registrationConversionRate: approved > 0 ? Math.round((registeredVoters / approved) * 1000) / 10 : 0,
      },
    };

    const batches = memoryStore.smsDispatchBatches
      .filter((b: any) => !electionId || electionId === 'all' || b.electionId === electionId)
      .slice(0, 50);

    const communities = Array.from(new Set(memoryStore.communityDelegates.map((d: any) => d.community).filter(Boolean))).sort();

    return res.json({
      success: true,
      analytics,
      delegates: filteredRows.slice(0, 1000),
      totalFilteredDelegates: filteredRows.length,
      batches,
      communities,
      auditLogs: memoryStore.registrationAuditLogs.slice(0, 100),
    });
  });

  router.get('/admin/sms-sandbox-outbox', (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    const smsConfig = getSmsConfigSummary();
    if (smsConfig.mode !== 'sandbox') {
      return res.json({ success: true, sandboxMode: false, messages: [] });
    }
    return res.json({
      success: true,
      sandboxMode: true,
      messages: getSandboxOutboxMessages(100),
    });
  });

  router.delete('/admin/sms-sandbox-outbox', (req, res) => {
    const session = requireAdminAuth(req, res);
    if (!session) return;
    clearSandboxOutboxMessages();
    return res.json({ success: true });
  });

  // ==========================================================================
  // 6. PUBLIC DELEGATE SELF-REGISTRATION FLOW
  // ==========================================================================

  const resolveValidDelegateCode = (rawCode: string) => {
    ensureArrays();
    const normalized = normalizeCodeInput(rawCode);
    if (!normalized) return { valid: false, message: 'Registration code is required.' };
    const digest = hashNormalizedCode(normalized);
    const codeRec = memoryStore.delegateRegistrationCodes.find((c: any) =>
      timingSafeHexEqual(String(c.codeHash || ''), digest)
    );
    if (!codeRec) {
      return { valid: false, message: 'Invalid delegate registration code. Check your SMS invitation and try again.' };
    }
    if (codeRec.isRevoked) {
      return { valid: false, message: 'This registration code has been revoked by the Election Administrator.' };
    }
    if (codeRec.isUsed) {
      return { valid: false, message: 'This single-use registration code has already been used to register a voter.' };
    }
    if (new Date(codeRec.expiresAt).getTime() <= Date.now()) {
      return { valid: false, message: 'This registration code has expired. Contact your Team Lead or Administrator.' };
    }

    const delegate = memoryStore.communityDelegates.find((d: any) => d.id === codeRec.delegateId);
    if (!delegate || delegate.approvalStatus !== 'approved') {
      return { valid: false, message: 'This delegate nomination is no longer approved for registration.' };
    }
    if (delegate.registrationStatus === 'registered') {
      return { valid: false, message: 'This delegate has already completed voter registration.' };
    }

    const electionObj = (memoryStore.elections || []).find((e: any) => String(e.id) === String(codeRec.electionId)) || memoryStore.elections?.[0];
    return { valid: true, codeRec, delegate, electionObj };
  };

  router.post('/delegate-register/validate-code', (req, res) => {
    ensureArrays();
    const ip = getClientIp(req);
    if (!checkRateLimit(`del-val:${ip}`, 25, 10 * 60 * 1000)) {
      return res.status(429).json({
        success: false,
        message: 'Too many code validation requests. Please wait a few minutes.',
      });
    }

    const lookup = resolveValidDelegateCode(req.body?.code);
    const activeElection =
      (memoryStore.elections || []).find((e: any) => e && e.status === 'active') || memoryStore.elections?.[0];
    const resolvedElection = lookup.valid ? lookup.electionObj || activeElection : activeElection;
    if (resolvedElection && !isRegisteredVotersMode(resolvedElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }

    const regWinCheck = isDelegateVoterRegistrationWindowOpen(resolvedElection);
    if (!regWinCheck.open) {
      return res.status(403).json({
        success: false,
        code: 'VOTER_REGISTRATION_CLOSED',
        error: regWinCheck.reason,
        message: regWinCheck.reason,
      });
    }

    const settings = getRegistrationSettingsRecord(memoryStore);
    if (!settings.communityDelegateRegistrationEnabled) {
      return res.status(403).json({
        success: false,
        suspended: true,
        message: 'Community Delegate Self-Registration is temporarily suspended by the Election Administrator.',
      });
    }

    if (!lookup.valid || !lookup.delegate || !lookup.codeRec) {
      return res.status(400).json({ success: false, message: lookup.message });
    }

    return res.json({
      success: true,
      requireOtpVerification: false,
      requireAdminApproval: settings.requireAdminApprovalForSelfRegisteredVoters,
      invitation: {
        delegateId: lookup.delegate.id,
        fullName: lookup.delegate.fullName,
        phone: lookup.delegate.normalizedPhone,
        maskedPhone: maskPhone(lookup.delegate.normalizedPhone),
        email: lookup.delegate.email || '',
        department: lookup.delegate.department || '',
        community: lookup.delegate.community,
        submissionReference: lookup.delegate.submissionReference,
        electionId: lookup.delegate.electionId,
        electionTitle: resolveElectionTitle(lookup.delegate.electionId),
        organization: lookup.electionObj?.organization || 'G-VOX Electoral Commission',
        expiresAt: lookup.codeRec.expiresAt,
      },
    });
  });

  router.post('/delegate-register/send-otp', async (req, res) => {
    ensureArrays();
    const ip = getClientIp(req);
    if (!checkRateLimit(`del-otp-send:${ip}`, 10, 10 * 60 * 1000)) {
      return res.status(429).json({ success: false, message: 'Too many OTP requests. Please wait before retrying.' });
    }

    const lookup = resolveValidDelegateCode(req.body?.code);
    const activeElection =
      (memoryStore.elections || []).find((e: any) => e && e.status === 'active') || memoryStore.elections?.[0];
    const resolvedElection = lookup.valid ? lookup.electionObj || activeElection : activeElection;
    if (resolvedElection && !isRegisteredVotersMode(resolvedElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }

    const settings = getRegistrationSettingsRecord(memoryStore);
    if (!settings.communityDelegateRegistrationEnabled) {
      return res.status(403).json({
        success: false,
        message: 'Community Delegate Self-Registration is currently suspended.',
      });
    }

    if (!lookup.valid || !lookup.delegate || !lookup.codeRec) {
      return res.status(400).json({ success: false, message: lookup.message });
    }

    if (!checkRateLimit(`del-otp-phone:${lookup.delegate.normalizedPhone}`, 4, 10 * 60 * 1000)) {
      return res.status(429).json({
        success: false,
        message: 'OTP rate limit reached for this phone number. Please wait 10 minutes.',
      });
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const salt = crypto.randomBytes(16).toString('hex');
    const otpHash = hashSaltedValue(otp, salt);
    const now = Date.now();
    const expiresAt = now + settings.otpExpiryMinutes * 60 * 1000;
    const otpSessionId = `otp-${now}-${crypto.randomBytes(6).toString('hex')}`;

    const activeSiteLink = resolveOfficialSmsLinkFromStore(memoryStore);
    const rawOtpSms = `G-VOX OTP: ${otp}. Valid ${settings.otpExpiryMinutes} mins for ${lookup.delegate.fullName}. Do not share.\n${activeSiteLink}`;
    const otpValidation = prepareAndValidateOnePageSmsServer(rawOtpSms, activeSiteLink);
    if (!otpValidation.valid) {
      return res.status(400).json({
        success: false,
        code: 'ONE_PAGE_LIMIT_EXCEEDED',
        message: otpValidation.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
        segments: otpValidation.segments,
      });
    }

    otpStore.set(otpSessionId, {
      id: otpSessionId,
      delegateId: lookup.delegate.id,
      codeId: lookup.codeRec.id,
      normalizedPhone: lookup.delegate.normalizedPhone,
      salt,
      otpHash,
      attempts: 0,
      maxAttempts: 5,
      expiresAt,
      verified: false,
    });

    const smsRes = await dispatchSmsViaGateway(
      {
        to: lookup.delegate.normalizedPhone,
        message: otpValidation.finalMessage,
        referenceId: otpSessionId,
        credentialType: 'OTP',
        isOtp: true,
      },
      {
        recipientName: lookup.delegate.fullName,
        messageType: 'delegate_otp',
        credentialType: 'OTP',
      }
    );

    const nowIso = new Date().toISOString();
    const otpFinalStatus = smsRes.success
      ? smsRes.status
      : smsRes.status === 'rejected'
      ? 'rejected'
      : 'failed';
    const smsLog = {
      id: `smslog-${now}-${crypto.randomBytes(3).toString('hex')}`,
      delegateId: lookup.delegate.id,
      submissionId: lookup.delegate.submissionId,
      electionId: lookup.delegate.electionId,
      recipientName: lookup.delegate.fullName,
      recipientPhone: lookup.delegate.normalizedPhone,
      messageType: 'delegate_otp' as const,
      messageCategory: 'OTP' as const,
      credentialType: 'OTP' as const,
      isOtp: true,
      status: otpFinalStatus,
      provider: smsRes.provider,
      providerMessageId: smsRes.providerMessageId,
      providerBatchId: smsRes.providerBatchId,
      providerResponse: smsRes.providerResponseRaw || smsRes.providerResponseCode,
      errorMessage: smsRes.errorMessage,
      errorDescription: smsRes.errorMessage,
      attempts: 1,
      sentAt: smsRes.success ? nowIso : undefined,
      deliveredAt: smsRes.status === 'delivered' ? nowIso : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    memoryStore.smsDeliveryLogs.unshift(smsLog);
    await persistToSupabase('sms_delivery_logs', smsLog.id, smsLog);

    if (!smsRes.success) {
      return res.status(502).json({
        success: false,
        message: smsRes.errorMessage || 'Unable to deliver verification OTP via SMS gateway.',
      });
    }

    return res.json({
      success: true,
      otpSessionId,
      maskedPhone: maskPhone(lookup.delegate.normalizedPhone),
      expiresAt: new Date(expiresAt).toISOString(),
      sandboxMode: smsRes.sandboxMode,
      message: smsRes.sandboxMode
        ? `Verification OTP queued in SMS Sandbox for ${maskPhone(lookup.delegate.normalizedPhone)}.`
        : `A 6-digit verification OTP has been sent to ${maskPhone(lookup.delegate.normalizedPhone)}.`,
    });
  });

  router.post('/delegate-register/verify-otp', (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`del-otp-ver:${ip}`, 20, 10 * 60 * 1000)) {
      return res.status(429).json({ success: false, message: 'Too many OTP verification attempts.' });
    }

    const { otpSessionId, otp } = req.body || {};
    const cleanOtp = String(otp || '').trim();
    const entry = otpStore.get(String(otpSessionId || ''));

    if (!entry) {
      return res.status(400).json({ success: false, message: 'OTP session not found or expired. Request a new OTP.' });
    }
    const delForOtp = memoryStore.communityDelegates.find((d: any) => d.id === entry.delegateId);
    const otpElection =
      (memoryStore.elections || []).find((e: any) => e && String(e.id) === String(delForOtp?.electionId)) ||
      (memoryStore.elections || []).find((e: any) => e && e.status === 'active') ||
      memoryStore.elections?.[0];
    if (otpElection && !isRegisteredVotersMode(otpElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }
    if (entry.expiresAt <= Date.now()) {
      otpStore.delete(entry.id);
      return res.status(400).json({ success: false, message: 'OTP has expired. Please request a new code.' });
    }
    if (entry.attempts >= entry.maxAttempts) {
      return res.status(429).json({ success: false, message: 'Maximum OTP attempts exceeded. Request a new OTP.' });
    }

    const candidateHash = hashSaltedValue(cleanOtp, entry.salt);
    if (!timingSafeHexEqual(candidateHash, entry.otpHash)) {
      entry.attempts += 1;
      return res.status(401).json({
        success: false,
        message: `Invalid OTP code. ${Math.max(0, entry.maxAttempts - entry.attempts)} attempt(s) remaining.`,
      });
    }

    const verifiedToken = crypto.randomBytes(24).toString('hex');
    entry.verified = true;
    entry.verifiedToken = verifiedToken;
    entry.verifiedTokenExpiresAt = Date.now() + 20 * 60 * 1000;

    return res.json({
      success: true,
      otpVerifiedToken: verifiedToken,
      message: 'Mobile phone ownership verified successfully.',
    });
  });

  router.post('/delegate-register/complete', async (req, res) => {
    ensureArrays();
    const {
      code,
      otpSessionId,
      otpVerifiedToken,
      fullName,
      gender,
      dateOfBirth,
      email,
      department,
      address,
      passportPhoto,
      cameraDeviceUsed,
      voterPin,
    } = req.body || {};

    const lookup = resolveValidDelegateCode(code);
    const activeElectionFallback =
      (memoryStore.elections || []).find((e: any) => e && e.status === 'active') || memoryStore.elections?.[0];
    const preCheckElection = lookup.valid ? lookup.electionObj || activeElectionFallback : activeElectionFallback;
    if (preCheckElection && !isRegisteredVotersMode(preCheckElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }

    const regWinCheck = isDelegateVoterRegistrationWindowOpen(preCheckElection);
    if (!regWinCheck.open) {
      return res.status(403).json({
        success: false,
        code: 'VOTER_REGISTRATION_CLOSED',
        error: regWinCheck.reason,
        message: regWinCheck.reason,
      });
    }

    const settings = getRegistrationSettingsRecord(memoryStore);
    if (!settings.communityDelegateRegistrationEnabled) {
      return res.status(403).json({
        success: false,
        message: 'Community Delegate Self-Registration is currently suspended.',
      });
    }

    if (!lookup.valid || !lookup.delegate || !lookup.codeRec) {
      return res.status(400).json({ success: false, message: lookup.message });
    }

    const delegate = lookup.delegate;
    const codeRec = lookup.codeRec;

    if (completingDelegateLocks.has(delegate.id)) {
      return res.status(409).json({ success: false, message: 'Registration already in progress.' });
    }
    completingDelegateLocks.add(delegate.id);

    try {
      // Community Delegate Self-Registration proceeds directly from validated code -> form -> completion without Step 2 Phone OTP.

      const resolvedName = String(fullName || delegate.fullName || '').trim().replace(/\s+/g, ' ');
      if (!resolvedName || resolvedName.length < 2) {
        return res.status(400).json({ success: false, message: 'Full legal name is required.' });
      }

      if (!dateOfBirth) {
        return res.status(400).json({ success: false, message: 'Date of birth is required (minimum 18 years).' });
      }
      const dobCheck = computeAgeYearsServer(String(dateOfBirth));
      if (!dobCheck.valid || dobCheck.age < 18) {
        return res.status(400).json({ success: false, message: 'Voter must be at least 18 years old.' });
      }

      const cleanEmail = String(email || '').trim().toLowerCase();
      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ success: false, message: 'Invalid email address format.' });
      }

      const cleanPhoto = String(passportPhoto || '').trim();
      if (!cleanPhoto) {
        return res.status(400).json({ success: false, message: 'Official voter passport photograph is required.' });
      }

      // Check duplicate voter in same election
      const dupVoter = memoryStore.voters.find((v: any) => {
        if (delegate.electionId && v?.electionId && v.electionId !== delegate.electionId) return false;
        const vp = formatNigerianPhoneServer(v?.phoneNumber || v?.phone || '');
        if (vp && vp === delegate.normalizedPhone) return true;
        if (cleanEmail && v?.email && v.email.trim().toLowerCase() === cleanEmail) return true;
        return false;
      });
      if (dupVoter) {
        return res.status(400).json({
          success: false,
          message: `A voter account already exists for this phone number or email (${dupVoter.voterId}).`,
        });
      }

      const requestedPin = String(voterPin || '').trim();
      if (requestedPin && !isValidGovVotingPinInput(requestedPin)) {
        return res.status(400).json({
          success: false,
          message: 'G-VOX Voting Access Code must be GOV followed by 6 numeric digits (e.g. GOV583921).',
        });
      }
      const effectivePin = requestedPin
        ? formatGovVotingCode(requestedPin, 'VOTING_PIN')
        : generateGovVotingPin();
      const pinHash = hashPassword(effectivePin);
      const registrationPinCiphertext = encryptPinForRetry(effectivePin);

      const assignedVoterId = generateUniqueVoterIdServer(resolvedName, memoryStore.voters);
      const nowIso = new Date().toISOString();
      const voterStatus = settings.requireAdminApprovalForSelfRegisteredVoters ? 'pending_approval' : 'active';
      const targetElection =
        (memoryStore.elections || []).find((e: any) => e?.id === delegate.electionId || e?._id === delegate.electionId) ||
        (memoryStore.elections || []).find((e: any) => e?.status === 'active') ||
        (memoryStore.elections || [])[0] ||
        null;
      if (targetElection && !isRegisteredVotersMode(targetElection.votingAuthMode)) {
        return res.status(403).json({
          success: false,
          code: 'INACTIVE_REGISTRATION_WORKFLOW',
          error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
          message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        });
      }
      const windowState = isElectionVotingActiveNow(targetElection);
      const credentialsActive = voterStatus !== 'pending_approval' && windowState.active;

      const newVoter: any = {
        id: `voter-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        voterId: assignedVoterId,
        electionId: delegate.electionId || targetElection?.id || 'elec-default',
        fullName: resolvedName,
        name: resolvedName,
        voterPassportPhoto: cleanPhoto,
        passportPhoto: cleanPhoto,
        photo: cleanPhoto,
        registrationDate: nowIso,
        registeredAt: nowIso,
        registrationOfficer: `Community Delegate (${delegate.teamLeadName})`,
        registeredByStaffName: `Community Delegate (${delegate.community})`,
        gender: String(gender || 'Not Specified'),
        dateOfBirth: dobCheck.iso,
        phoneNumber: delegate.normalizedPhone,
        phone: delegate.normalizedPhone,
        email: cleanEmail || delegate.email || '',
        constituency: delegate.community,
        department: String(department || delegate.department || delegate.community || 'Community Delegate').trim(),
        address: String(address || '').trim(),
        cameraDeviceUsed: String(cameraDeviceUsed || 'Delegate Camera').trim(),
        cameraType: String(cameraDeviceUsed || 'Delegate Camera').trim(),
        pinHash,
        registrationPinCiphertext,
        credentialsActive,
        credentialStatus: credentialsActive ? 'active' : 'inactive',
        credentialType: 'VOTING_PIN',
        credentialGeneratedAt: nowIso,
        credentialActivatedAt: credentialsActive ? nowIso : null,
        registrationSmsStatus: 'pending',
        registrationSmsAttempts: 0,
        lastAuthenticationMethod: 'pin',
        lastVerificationTime: nowIso,
        verificationAttempts: 0,
        hasVoted: false,
        votedAt: null,
        status: voterStatus,
        votingStatus: 'Not Voted',
        voting_status: 'not_voted',
        registrationSource: 'COMMUNITY_DELEGATE',
        registration_source: 'COMMUNITY_DELEGATE',
        delegateId: delegate.id,
        submissionId: delegate.submissionId,
        submissionReference: delegate.submissionReference,
        isCandidateVoter: false,
      };

      // Consume code & update delegate atomically
      codeRec.isUsed = true;
      codeRec.usedAt = nowIso;

      delegate.codeStatus = 'used';
      delegate.registrationStatus = 'registered';
      delegate.linkedVoterId = newVoter.voterId;
      delegate.linkedVoterRecordId = newVoter.id;
      delegate.registeredAt = nowIso;
      delegate.updatedAt = nowIso;

      memoryStore.voters.unshift(newVoter);

      if (otpSessionId) otpStore.delete(String(otpSessionId));

      await Promise.all([
        persistBatchVotersToSupabase([newVoter]),
        persistToSupabase('delegate_registration_codes', codeRec.id, codeRec),
        persistToSupabase('community_delegates', delegate.id, delegate),
      ]);
      await recomputeSubmissionStats(delegate.submissionId);

      const sysAuditLog = {
        id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName: resolvedName,
        actorRole: 'Voter',
        action: 'COMMUNITY_DELEGATE_VOTER_REGISTERED',
        details: `Community Delegate ${resolvedName} (${delegate.community}) completed self-registration -> Voter ID ${newVoter.voterId} (Ref: ${delegate.submissionReference}).`,
        ipAddress: getClientIp(req),
        timestamp: nowIso,
        type: 'voter',
        status: 'SUCCESS',
      };
      memoryStore.auditLogs.unshift(sysAuditLog);
      await persistToSupabase('audit_logs', sysAuditLog.id, sysAuditLog);

      await recordCredentialAuditLog({
        memoryStore,
        actorName: resolvedName,
        actorRole: 'Delegate',
        action: 'VOTER_CREDENTIAL_GENERATED',
        details: `Generated unique Voter ID (${newVoter.voterId}) and hashed GOV Voting Access Code for delegate ${resolvedName}. Credentials active: ${credentialsActive}.`,
        voterId: newVoter.voterId,
        electionId: newVoter.electionId,
        ipAddress: getClientIp(req),
        broadcastDataChange,
      });

      await recordRegistrationAudit({
        actorName: resolvedName,
        actorRole: 'Delegate',
        actorId: delegate.id,
        action: 'DELEGATE_SELF_REGISTRATION_COMPLETED',
        entityType: 'voter_registration',
        entityId: newVoter.id,
        details: `Delegate ${resolvedName} redeemed code ${codeRec.maskedPrefix} -> Official Voter ID ${newVoter.voterId} (Status: ${voterStatus}).`,
        ipAddress: getClientIp(req),
      });

      const safeVoter = sanitizeVoterForClient(newVoter);
      broadcastDataChange('voter_created', { voter: safeVoter });
      broadcastDataChange('delegate_updated', { delegate });
      broadcastDataChange('audit_log_created', { log: sysAuditLog });

      return res.json({
        success: true,
        voter: safeVoter,
        voterId: newVoter.voterId,
        pin: effectivePin,
        smsStatus: 'pending',
        credentialsActive,
        requiresApproval: settings.requireAdminApprovalForSelfRegisteredVoters,
        electionTitle: resolveElectionTitle(delegate.electionId),
        community: delegate.community,
        message: settings.requireAdminApprovalForSelfRegisteredVoters
          ? `Registration submitted! Your Voter ID is ${newVoter.voterId}. Account is awaiting administrator approval.`
          : `Registration complete! Your Official G-VOX Voter ID is ${newVoter.voterId}. SMS credentials are queued for Administrator dispatch.`,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: error?.message || 'Failed to complete delegate registration.' });
    } finally {
      completingDelegateLocks.delete(delegate.id);
    }
  });

  return router;
}
