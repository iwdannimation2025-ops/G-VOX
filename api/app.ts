import express from 'express';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import crypto from 'crypto';
import {
  isSupabaseConfigured,
  isSupabaseConnected,
  getFromSupabase,
  getSupabaseDbStatus,
  diagnoseSupabaseConnection,
  hydrateFromSupabase,
  persistToSupabase,
  deleteFromSupabase,
  clearSupabaseTable,
  persistBatchVotesToSupabase,
  persistBatchVotersToSupabase,
  wipeSupabaseDatabase,
  syncMemoryToSupabase,
  executeAtomicVoteTransaction,
  executeAtomicScratchCardVoteTransaction,
  persistBiometricLog,
  getBiometricLogsFromSupabase,
  exportDatabaseBackupTables,
  getNewElectionResetPreview,
  executeNewElectionOperationalReset,
  setElectionLifecycleDeletedState,
  getElectionDeletionPreview,
  executeCompleteElectionDeletion,
} from './db.js';
import {
  createCommunityDelegateRouter,
  getRegistrationSettingsRecord,
} from './communityDelegates.js';
import { createSmsNotificationCentreRouter } from './smsNotificationCentre.js';
import { resolveOfficialSmsLinkFromStore } from './smsService.js';
import {
  createScratchCardRouter,
  isVotingAuthModeLocked,
} from './scratchCards.js';
import {
  createTeamLeadScratchCardRouter,
  decryptScratchCardSerial,
  resolveScratchCardEncryptionKey,
} from './teamLeadScratchCards.js';
import { createCredentialManagementRouter } from './credentialManagement.js';
import { createReportsAndCertificatesRouter } from './reportsAndCertificates.js';
import {
  buildSituationRoomLivePatch,
  clearSituationRoomSessions,
  createSituationRoomRouter,
  invalidateSituationRoomSnapshotCache,
  nextSituationRoomEventId,
} from './situationRoom.js';
import {
  INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
  getExclusiveRegistrationWorkflowConfig,
  getVotingMethodLabel,
  isRegisteredVotersMode,
  isScratchCardMode,
  isValidVotingAuthMode,
} from './votingModeUtils.js';
import {
  acquireRegistrationIdempotencyLock,
  decryptPinForRetry,
  dispatchVoterRegistrationCredentialsSms,
  encryptPinForRetry,
  ensureScheduledVoterActivation,
  findElectionForVoter,
  collectExistingVotingAccessCodes,
  generateUniqueVotingAccessCode,
  generateUniqueVotingAccessCodeForElection,
  generateUniqueVoterIdServer,
  isElectionVotingActiveNow,
  normalizeRegistrationSmsStatus,
  recordCredentialAuditLog,
  releaseRegistrationIdempotencyLock,
  sanitizeVoterForClient,
  syncScheduledElectionLifecycle,
  syncVoterCredentialActivationForElection,
} from './registrationCredentials.js';
import {
  formatGovVotingCode,
  getVotingPinVerificationCandidates,
  isValidGovVotingPinInput,
} from './votingCodeService.js';
import {
  computeElectionScheduleLifecycle,
  formatWat12hDateTime,
  validateElectionSchedule,
} from './scheduleUtils.js';
import {
  computeElectionAnalytics,
  filterRecordsForElection,
} from './electionAnalyticsHelper.js';
import {
  SERVER_CANDIDATE_REG_SOURCE,
  auditCandidateAutomationMismatches,
  computeAgeYearsServer,
  detectElectionCandidateAutomationPolicy,
  dispatchCandidateDelegateScratchCardSms,
  isVoterRegistrationWindowOpenBackend as isVoterRegistrationWindowOpenFromAutomation,
  processCandidateRegistrationByVotingMethod,
  reconcileCandidateAutomationMismatches,
  resolveCandidateElectionRecord as resolveCandidateElectionRecordFromStore,
  type CandidateAutomationDeps,
} from './candidateRegistrationAutomation.js';

dotenv.config();

const app = express();

app.use(
  express.json({
    limit: '10mb',
    verify: (req, _res, buf) => {
      (req as any).rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// Initial Default Dataset for In-Memory Storage
const DEFAULT_ELECTION = {
  id: 'elec-default',
  title: 'OFFICIAL ELECTION PORTAL',
  organization: 'G-VOX APPLICATION',
  description: 'OFFICIAL DEMOCRATIC ELECTRONIC BALLOT PORTAL',
  startDate: new Date().toISOString(),
  endDate: new Date(Date.now() + 3600000 * 24 * 7).toISOString(),
  voterRegistrationStartDate: new Date().toISOString(),
  voterRegistrationEndDate: new Date(Date.now() + 3600000 * 24 * 5).toISOString(),
  status: 'active' as const,
  allowPublicResults: true,
  showResultsAfterCloseOnly: false,
  allowLiveSituationRoomResults: true,
  logoUrl: '',
  heroImageUrl: '/voting_people_background.jpg',
  imageUrl: '/voting_people_background.jpg',
  heroImageBrightness: 130,
  heroImageOpacity: 45,
  themeColor: '#0B5D56',
  ballotInstructions: 'PLEASE CAREFULLY REVIEW ALL CANDIDATES AND CAST YOUR VOTE. YOU MAY SELECT ONLY ONE CANDIDATE FOR EACH POSITION. ALL POSITIONS MUST BE VOTED FOR BEFORE SUBMITTING YOUR BALLOT. ONCE SUBMITTED, YOUR VOTE CANNOT BE CHANGED.',
  enforceOnePersonOneVote: true,
  restrictVoterLogin: true,
  enablePinVerification: true,
  maxLoginAttempts: 3,
  votingAuthMode: 'registered_voters' as const,
  isWorkClosed: false,
};

const DEFAULT_ADMIN = {
  id: 'admin-1',
  name: 'SYSTEM ADMINISTRATOR',
  email: 'admin@ivoting.org',
  username: 'admin',
  password: 'admin123',
  phone: '+2348010192831',
  department: 'ELECTORAL COMMISSION BOARD',
  role: 'super_admin' as const,
  status: 'active' as const,
  createdAt: new Date().toISOString(),
  lastLogin: new Date().toISOString(),
};

const DEFAULT_STAFF: any[] = [];
const DEFAULT_POSITIONS: any[] = [];
const DEFAULT_CANDIDATES: any[] = [];
const DEFAULT_VOTERS: any[] = [];
const DEFAULT_AUDIT_LOGS: any[] = [];

const DEFAULT_HERO_BANNERS: any[] = [
  {
    id: 'banner-gvox-civic-hall',
    title: 'Your Vote. Your Voice. Your Future.',
    description:
      'G-VOX empowers modern digital elections with clear schedules, transparent participation, and verified institutional balloting.',
    imageUrl: '/banners/gvox-civic-hall.jpg',
    imageMimeType: 'image/jpeg',
    buttonLabel: 'CAST YOUR VOTE',
    buttonDestination: 'cast-vote',
    displayDurationSeconds: 6,
    displayOrder: 0,
    isActive: true,
    startAt: null,
    expiresAt: null,
    overlayStrength: 'medium',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'SYSTEM ADMINISTRATOR',
  },
  {
    id: 'banner-gvox-broadcast-stage',
    title: 'Live Certified Coverage. Zero Disruption.',
    description:
      'Follow real-time constituency standings, verified voter turnout telemetry, and official election updates seamlessly.',
    imageUrl: '/banners/gvox-broadcast-stage.jpg',
    imageMimeType: 'image/jpeg',
    buttonLabel: 'HOW IT WORKS',
    buttonDestination: 'how-it-works',
    displayDurationSeconds: 6,
    displayOrder: 1,
    isActive: true,
    startAt: null,
    expiresAt: null,
    overlayStrength: 'medium',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'SYSTEM ADMINISTRATOR',
  },
  {
    id: 'banner-gvox-voter-kiosk',
    title: 'Every Vote Matters. Every Ballot Protected.',
    description:
      'Protected with confidential Voter ID & Voting Access Code verification and immutable audit receipts across all polling stations.',
    imageUrl: '/banners/gvox-voter-kiosk.jpg',
    imageMimeType: 'image/jpeg',
    buttonLabel: '',
    buttonDestination: '',
    displayDurationSeconds: 6,
    displayOrder: 2,
    isActive: true,
    startAt: null,
    expiresAt: null,
    overlayStrength: 'medium',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'SYSTEM ADMINISTRATOR',
  },
];

interface StoredBannerMedia {
  buffer: Buffer;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

interface StoredCandidatePdfToken {
  candidateId: string;
  buffer: Buffer;
  filename: string;
  expiresAt: number;
  createdAt: string;
  createdBy: string;
}

// In-Memory Database Store with Local Database Cloud Synchronization
interface InMemoryDB {
  elections: any[];
  admins: any[];
  staff: any[];
  positions: any[];
  candidates: any[];
  voters: any[];
  votes: any[];
  checkouts: any[];
  auditLogs: any[];
  heroBanners: any[];
  bannerMedia: Map<string, StoredBannerMedia>;
  candidateDeliveries: any[];
  candidatePdfTokens: Map<string, StoredCandidatePdfToken>;
  registrationSettings: any[];
  electoralTeamLeads: any[];
  teamLeadAccessCodes: any[];
  delegateSubmissions: any[];
  communityDelegates: any[];
  delegateRegistrationCodes: any[];
  smsDispatchBatches: any[];
  smsDeliveryLogs: any[];
  registrationAuditLogs: any[];
  smsProviderConfigs: any[];
  smsCampaigns: any[];
  smsMessageRecords: any[];
  smsDeliveryReports: any[];
  voterCommunicationPreferences: any[];
  smsCentreAuditLogs: any[];
  systemMeta: any[];
  systemEvents?: any[];
  scratchCardBatches: any[];
  scratchCards: any[];
  teamLeadScratchCardRequests: any[];
  delegateScratchCardAllocations: any[];
  scratchCardSmsLogs: any[];
  electionReports: any[];
  electionReportVersions: any[];
  certificateTemplates: any[];
  issuedCertificates: any[];
  certificateVerificationLogs: any[];
  reportApprovalHistory: any[];
  certificateAuditLogs: any[];
}

export const memoryStore: InMemoryDB = {
  elections: [JSON.parse(JSON.stringify(DEFAULT_ELECTION))],
  admins: [JSON.parse(JSON.stringify(DEFAULT_ADMIN))],
  staff: [],
  positions: [],
  candidates: [],
  voters: [],
  votes: [],
  checkouts: [],
  auditLogs: [],
  heroBanners: JSON.parse(JSON.stringify(DEFAULT_HERO_BANNERS)),
  bannerMedia: new Map<string, StoredBannerMedia>(),
  candidateDeliveries: [],
  candidatePdfTokens: new Map<string, StoredCandidatePdfToken>(),
  registrationSettings: [],
  electoralTeamLeads: [],
  teamLeadAccessCodes: [],
  delegateSubmissions: [],
  communityDelegates: [],
  delegateRegistrationCodes: [],
  smsDispatchBatches: [],
  smsDeliveryLogs: [],
  registrationAuditLogs: [],
  smsProviderConfigs: [],
  smsCampaigns: [],
  smsMessageRecords: [],
  smsDeliveryReports: [],
  voterCommunicationPreferences: [],
  smsCentreAuditLogs: [],
  systemMeta: [],
  systemEvents: [],
  scratchCardBatches: [],
  scratchCards: [],
  teamLeadScratchCardRequests: [],
  delegateScratchCardAllocations: [],
  scratchCardSmsLogs: [],
  electionReports: [],
  electionReportVersions: [],
  certificateTemplates: [],
  issuedCertificates: [],
  certificateVerificationLogs: [],
  reportApprovalHistory: [],
  certificateAuditLogs: [],
};

// Nigerian Phone Number Formatter
function formatNigerianPhoneServer(rawInput?: string | null): string {
  if (!rawInput) return '';
  const trimmed = String(rawInput).trim();
  if (!trimmed || trimmed === 'N/A') return trimmed;

  let cleaned = trimmed.replace(/[\s\-\(\)\.\,\/]/g, '');

  if (cleaned.startsWith('+234')) {
    const digitsAfter = cleaned.substring(4).replace(/\D/g, '');
    const normalizedDigits = digitsAfter.startsWith('0') ? digitsAfter.substring(1) : digitsAfter;
    return `+234${normalizedDigits}`;
  }

  if (cleaned.startsWith('234')) {
    const digitsAfter = cleaned.substring(3).replace(/\D/g, '');
    const normalizedDigits = digitsAfter.startsWith('0') ? digitsAfter.substring(1) : digitsAfter;
    return `+234${normalizedDigits}`;
  }

  if (cleaned.startsWith('0')) {
    const digitsAfter = cleaned.substring(1).replace(/\D/g, '');
    return `+234${digitsAfter}`;
  }

  const onlyDigits = cleaned.replace(/\D/g, '');
  if (onlyDigits.length === 10 && ['7', '8', '9'].includes(onlyDigits[0])) {
    return `+234${onlyDigits}`;
  }

  if (onlyDigits.length === 11 && onlyDigits.startsWith('0')) {
    return `+234${onlyDigits.substring(1)}`;
  } else if (onlyDigits.length === 10) {
    return `+234${onlyDigits}`;
  } else if (onlyDigits.length === 13 && onlyDigits.startsWith('234')) {
    return `+${onlyDigits}`;
  }

  return cleaned;
}

// Password Security Helpers
export function hashPassword(plainText: string): string {
  if (!plainText) return '';
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(plainText, salt, 1000, 64, 'sha512').toString('hex');
  return `pbkdf2$${salt}$${hash}`;
}

export function verifyPassword(plainText: string, storedHashOrPlain: string): boolean {
  if (!plainText || !storedHashOrPlain) return false;
  if (storedHashOrPlain.startsWith('pbkdf2$')) {
    const parts = storedHashOrPlain.split('$');
    if (parts.length === 3) {
      const salt = parts[1];
      const originalHash = parts[2];
      const computedHash = crypto.pbkdf2Sync(plainText, salt, 1000, 64, 'sha512').toString('hex');
      try {
        return crypto.timingSafeEqual(Buffer.from(computedHash, 'hex'), Buffer.from(originalHash, 'hex'));
      } catch {
        return false;
      }
    }
  }
  return plainText === storedHashOrPlain;
}

// Biometric Template Encryption Helpers
export function encryptBiometricTemplate(templateData: string): string {
  if (!templateData) return '';
  if (templateData.startsWith('ENC-BIO$')) return templateData;
  const salt = 'ELECTORAL_BIO_KEY_2026';
  const hash = crypto.createHmac('sha256', salt).update(templateData).digest('hex');
  return `ENC-BIO$${hash}`;
}

export function verifyBiometricTemplate(incomingData: string, storedTemplate: string): boolean {
  if (!incomingData || !storedTemplate) return false;
  if (storedTemplate.startsWith('ENC-BIO$')) {
    const computed = encryptBiometricTemplate(incomingData);
    return computed === storedTemplate;
  }
  return incomingData === storedTemplate;
}

// Uppercase Storage Sanitizer
function isExcludedFieldKey(key: string): boolean {
  if (!key) return false;
  const k = key.toLowerCase().replace(/[-_]/g, '');
  const excluded = new Set([
    'id',
    '_id',
    'email',
    'emailaddress',
    'mail',
    'username',
    'user',
    'voterid',
    'staffid',
    'pin',
    'voterpin',
    'pinhash',
    'credentialtype',
    'password',
    'token',
    'url',
    'logourl',
    'photourl',
    'themecolor',
    'phone',
    'startdate',
    'enddate',
    'voterregistrationstartdate',
    'voterregistrationenddate',
    'registrationdate',
    'dateofbirth',
    'gender',
    'constituency',
    'department',
    'voterregistrationstatus',
    'voterregistrationsource',
    'linkedvoterid',
    'linkedvoterrecordid',
    'voterregistrationmissingfields',
    'voterregistrationerror',
    'voterregisteredat',
    'registrationsource',
    'linkedcandidateid',
    'linkedcandidatename',
    'iscandidatevoter',
    'electionid',
    'createdat',
    'updatedat',
    'registeredat',
    'timestamp',
    'lastlogin',
    'votedat',
    'receiptid',
    'status',
    'votingstatus',
    'role',
    'displayorder',
    'votecount',
    'votescount',
    'registeredcount',
    'hasvoted',
    'allowpublicresults',
    'showresultsaftercloseonly',
    'enforceonepersononevote',
    'restrictvoterlogin',
    'isworkclosed',
    'heroimageurl',
    'imageurl',
    'bannerurl',
    'image',
    'heroimagebrightness',
    'heroimageopacity',
    'backgroundbrightness',
    'backgroundopacity',
    'brightness',
    'opacity',
  ]);

  if (excluded.has(k)) return true;
  if (
    k.includes('password') ||
    k.includes('email') ||
    k.includes('pin') ||
    k.includes('token') ||
    k.includes('url') ||
    k.includes('image') ||
    k.includes('voterid') ||
    k.includes('username') ||
    k.includes('phone')
  ) {
    return true;
  }
  return false;
}

function sanitizeForUppercaseStorage<T>(data: T): T {
  if (!data || typeof data !== 'object') return data;
  if (Array.isArray(data)) {
    return data.map((item) => sanitizeForUppercaseStorage(item)) as unknown as T;
  }

  const sanitized: Record<string, any> = {};
  for (const [key, value] of Object.entries(data as Record<string, any>)) {
    if (value === null || value === undefined) {
      sanitized[key] = value;
    } else if (typeof value === 'object' && !Array.isArray(value)) {
      sanitized[key] = sanitizeForUppercaseStorage(value);
    } else if (Array.isArray(value)) {
      sanitized[key] = value.map((item) =>
        typeof item === 'object' && item !== null ? sanitizeForUppercaseStorage(item) : item
      );
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized as T;
}

// Real-Time SSE Broadcasting
const sseClients = new Set<express.Response>();

// Session Cache for fast authentication and token validation
interface CachedSession {
  role: string;
  userId: string;
  user: any;
  expiresAt: number;
}
const sessionCache = new Map<string, CachedSession>();

export function createSessionToken(role: string, user: any): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessionCache.set(token, {
    role,
    userId: user.id || user.voterId || user.staffId || user.username || 'user',
    user,
    expiresAt: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  });
  // Housekeeping: remove expired tokens if cache exceeds 1000
  if (sessionCache.size > 1000) {
    const now = Date.now();
    for (const [key, val] of sessionCache.entries()) {
      if (val.expiresAt < now) sessionCache.delete(key);
    }
  }
  return token;
}

export function getSessionFromRequest(req: express.Request): CachedSession | null {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.substring(7).trim() : '';
  if (!token) return null;
  const session = sessionCache.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (session) sessionCache.delete(token);
    return null;
  }
  return session;
}

export function revokeSessionsByUserId(userId: string): void {
  if (!userId) return;
  for (const [key, sess] of sessionCache.entries()) {
    if (
      String(sess.userId) === String(userId) ||
      String(sess.user?.id || '') === String(userId) ||
      String(sess.user?.voterId || '') === String(userId) ||
      String(sess.user?.staffId || '') === String(userId)
    ) {
      sessionCache.delete(key);
    }
  }
}

export function getActiveVoterSessionsCount(electionId?: string): number {
  const now = Date.now();
  const seenActors = new Set<string>();
  const targetId = String(electionId || '').trim();
  for (const [key, sess] of sessionCache.entries()) {
    if (!sess || sess.expiresAt < now) {
      if (sess) sessionCache.delete(key);
      continue;
    }
    if (sess.role !== 'voter') continue;
    const sessElecId = String(sess.user?.electionId || '').trim();
    if (targetId && sessElecId && sessElecId !== targetId) continue;
    const actorKey = String(
      sess.user?.scratchCardId || sess.user?.voterId || sess.user?.id || sess.userId || key
    );
    seenActors.add(actorKey);
  }
  return seenActors.size;
}

// In-Memory Statistics Cache with TTL
interface CachedStats {
  data: any;
  timestamp: number;
}
let cachedStats: CachedStats | null = null;
const STATS_CACHE_TTL_MS = 2500;

export function invalidateStatsCache() {
  cachedStats = null;
}

export function broadcastDataChange(event: string, payload: Record<string, any> = {}) {
  invalidateStatsCache();
  invalidateSituationRoomSnapshotCache();
  const eventId = payload.eventId || nextSituationRoomEventId();
  const messageData = `id: ${eventId}\nevent: ${event}\ndata: ${JSON.stringify({ ...payload, eventId, timestamp: new Date().toISOString() })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(messageData);
    } catch {
      sseClients.delete(client);
    }
  }
}

// Serverless Auto-Hydration Middleware
let hydrationPromise: Promise<boolean> | null = null;
let lastHydratedAt = 0;
let lastHydrationAttemptAt = 0;
const HYDRATION_TTL_MS = 10000; // 10s freshness window for serverless / multi-instance sync
const HYDRATION_RETRY_BACKOFF_MS = 30000; // 30s cooldown after failed hydration

export async function ensureDatabaseHydrated(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const now = Date.now();
  if (hydrationPromise) {
    if (lastHydratedAt > 0 && now - lastHydratedAt < HYDRATION_TTL_MS) {
      return hydrationPromise;
    }
    if (lastHydrationAttemptAt > 0 && now - lastHydrationAttemptAt < HYDRATION_RETRY_BACKOFF_MS) {
      return hydrationPromise;
    }
  }

  lastHydrationAttemptAt = now;
  hydrationPromise = (async () => {
    try {
      const success = await hydrateFromSupabase(memoryStore, DEFAULT_ELECTION, DEFAULT_ADMIN);
      if (success) {
        lastHydratedAt = Date.now();
        resolveOfficialSmsLinkFromStore(memoryStore);
        await syncScheduledElectionLifecycle(memoryStore, broadcastDataChange).catch(() => {});
      }
      return success;
    } catch {
      return false;
    }
  })();

  return hydrationPromise;
}

// Background scheduler to automatically advance election lifecycle statuses and activate/deactivate voter credentials
let credentialActivationSchedulerStarted = false;
function startCredentialActivationScheduler() {
  if (credentialActivationSchedulerStarted) return;
  credentialActivationSchedulerStarted = true;
  setInterval(() => {
    void syncScheduledElectionLifecycle(memoryStore, broadcastDataChange).catch(() => {});
  }, 15000);
}
startCredentialActivationScheduler();

app.use(async (req, res, next) => {
  // Prevent browser/proxy caching on all dynamic API GET responses (SSE & immutable media set their own headers)
  if (req.path.startsWith('/api') && req.path !== '/api/events' && !req.path.startsWith('/api/banners/media/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  // Ensure the database is fully connected and synchronized before answering any API route
  if (req.path.startsWith('/api') && req.path !== '/api/events') {
    try {
      await ensureDatabaseHydrated();
    } catch (e: any) {
      console.warn('Hydration middleware note:', e?.message);
    }
  }
  next();
});

// SSE Live Stream Endpoint
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  sseClients.add(res);

  res.write(`event: connected\ndata: ${JSON.stringify({ message: 'Connected to Live Event Stream.', timestamp: new Date().toISOString() })}\n\n`);

  const keepAliveTimer = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(keepAliveTimer);
      sseClients.delete(res);
    }
  }, 15000);

  req.on('close', () => {
    clearInterval(keepAliveTimer);
    sseClients.delete(res);
  });
});

// Database Diagnostics Endpoint - Explicit live test with detailed error isolation
app.get('/api/db/diagnostics', async (_req, res) => {
  try {
    const diagnostic = await diagnoseSupabaseConnection();
    res.json(diagnostic);
  } catch (error: any) {
    res.status(500).json({
      isConfigured: isSupabaseConfigured(),
      host: null,
      protocol: null,
      dbName: 'supabase_postgresql',
      connected: false,
      pingMs: null,
      connectionError: error?.message || 'Diagnostic execution failed',
      errorDetails: {
        name: error?.name,
        message: error?.message,
      },
      sanitizedUriMasked: null,
      recommendations: ['Check server execution logs for unhandled diagnostic faults.'],
      timestamp: new Date().toISOString(),
      environment: {
        nodeVersion: process.version,
        isVercel: Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME),
        runtime: process.env.VERCEL ? 'Vercel Serverless Function' : 'Node.js Container/Server',
      },
    });
  }
});

app.post('/api/db/diagnostics', async (_req, res) => {
  try {
    const diagnostic = await diagnoseSupabaseConnection();
    res.json(diagnostic);
  } catch (error: any) {
    res.status(500).json({
      isConfigured: isSupabaseConfigured(),
      host: null,
      protocol: null,
      dbName: 'supabase_postgresql',
      connected: false,
      pingMs: null,
      connectionError: error?.message || 'Diagnostic execution failed',
      errorDetails: {
        name: error?.name,
        message: error?.message,
      },
      sanitizedUriMasked: null,
      recommendations: ['Check server execution logs for unhandled diagnostic faults.'],
      timestamp: new Date().toISOString(),
      environment: {
        nodeVersion: process.version,
        isVercel: Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME),
        runtime: process.env.VERCEL ? 'Vercel Serverless Function' : 'Node.js Container/Server',
      },
    });
  }
});

// Database Status Endpoint
app.get('/api/db/status', async (_req, res) => {
  try {
    const status = await getSupabaseDbStatus(memoryStore);
    res.json(status);
  } catch (error: any) {
    res.json({
      connected: false,
      configured: isSupabaseConfigured(),
      message: error.message || 'Database status query error',
      dbName: 'supabase_postgresql',
      collections: ['elections', 'candidates', 'voters', 'admins', 'staff', 'positions', 'votes', 'checkouts', 'audit_logs'],
    });
  }
});

// Database Force Sync Endpoint
app.post('/api/db/sync', async (_req, res) => {
  try {
    const success = await syncMemoryToSupabase(memoryStore);
    const status = await getSupabaseDbStatus(memoryStore);
    res.json({
      success,
      status,
      message: success ? 'Synchronized dataset with Supabase.' : 'Memory database operational.',
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Real-Time Asynchronous Statistics Endpoint (Cached)
app.get('/api/stats', (_req, res) => {
  const now = Date.now();
  if (cachedStats && now - cachedStats.timestamp < STATS_CACHE_TTL_MS) {
    return res.json({ success: true, cached: true, ...cachedStats.data });
  }

  const activeElection = memoryStore.elections.find((e) => e.status === 'active') || memoryStore.elections[0];
  const totalVoters = memoryStore.voters.length;
  let activeVoters = 0;
  let disabledVoters = 0;
  let votedCount = 0;

  for (const v of memoryStore.voters) {
    if (v.status === 'disabled') disabledVoters++;
    else activeVoters++;
    if (v.hasVoted || v.votingStatus === 'Voted' || v.voting_status === 'voted') votedCount++;
  }

  const pendingCount = Math.max(0, totalVoters - votedCount);
  const turnoutPercentage = totalVoters > 0 ? Math.round((votedCount / totalVoters) * 1000) / 10 : 0;

  const totalPositions = memoryStore.positions.length;
  const totalCandidates = memoryStore.candidates.length;
  const totalVotesCast = memoryStore.votes.length;
  const totalStaff = memoryStore.staff.length;
  const activeStaff = memoryStore.staff.filter((s) => s.status !== 'disabled').length;
  const totalAdmins = memoryStore.admins.length;

  const statsPayload = {
    election: {
      id: activeElection?.id,
      title: activeElection?.title,
      organization: activeElection?.organization,
      status: activeElection?.status,
    },
    voters: {
      total: totalVoters,
      active: activeVoters,
      disabled: disabledVoters,
      voted: votedCount,
      pending: pendingCount,
      turnoutPercentage,
    },
    positions: {
      total: totalPositions,
    },
    candidates: {
      total: totalCandidates,
    },
    staff: {
      total: totalStaff,
      active: activeStaff,
    },
    admins: {
      total: totalAdmins,
    },
    votes: {
      totalCast: totalVotesCast,
    },
    timestamp: new Date().toISOString(),
  };

  cachedStats = { data: statsPayload, timestamp: now };
  res.json({ success: true, cached: false, ...statsPayload });
});

// Session Token Verification Endpoint
app.get('/api/auth/session', (req, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : (req.query.token as string);
  if (!token) {
    return res.status(401).json({ success: false, message: 'No authorization token provided.' });
  }

  const session = sessionCache.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (session) sessionCache.delete(token);
    return res.status(401).json({ success: false, message: 'Session expired. Please log in again.' });
  }

  res.setHeader('Cache-Control', 'private, no-cache');
  res.json({
    success: true,
    role: session.role,
    user: session.user,
  });
});

// Session Revocation / Logout Endpoint
app.post('/api/auth/logout', (req, res) => {
  try {
    let rawBody = req.body;
    if (typeof rawBody === 'string') {
      try {
        rawBody = JSON.parse(rawBody);
      } catch {}
    }

    let token = '';
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.substring(7);
    }

    const { token: bodyToken, sessionId, userId, role, reason, userName } = rawBody || {};
    token = token || bodyToken || (req.query.token as string) || '';

    let session: CachedSession | undefined;
    if (token && sessionCache.has(token)) {
      session = sessionCache.get(token);
      sessionCache.delete(token);
    }

    // Also clean any cached sessions matching this user id or username
    if (userId) {
      for (const [key, sess] of sessionCache.entries()) {
        if ((sess.user as any)?.id === userId || (sess.user as any)?.voterId === userId || (sess.user as any)?.staffId === userId) {
          sessionCache.delete(key);
        }
      }
    }

    const actorName = userName || session?.user?.name || session?.user?.fullName || (userId ? `User (${userId})` : 'User');
    const actorRole = role || session?.role || 'user';
    const isAppClose = reason === 'application_closed';

    const log = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      actorName,
      actorRole: actorRole === 'admin' ? 'Admin' : actorRole === 'staff' ? 'Staff' : actorRole === 'voter' ? 'Voter' : 'User',
      action: isAppClose ? 'SESSION_TERMINATED_APP_CLOSED' : 'USER_LOGOUT',
      details: isAppClose
        ? `Application closed without manual logout. Active session automatically terminated and logged out for ${actorName} (${actorRole}).`
        : `Active session explicitly closed for ${actorName} (${actorRole}).`,
      timestamp: new Date().toISOString(),
      type: 'auth',
    };
    memoryStore.auditLogs.unshift(log as any);

    res.json({
      success: true,
      message: 'Session successfully revoked and closed.',
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error?.message || 'Logout error' });
  }
});

// Remote Phone Camera Photo Synchronization Store
interface PhonePhotoSyncPayload {
  sessionId: string;
  photo?: string;
  device?: string;
  timestamp: number;
}
const phonePhotoSyncMap = new Map<string, PhonePhotoSyncPayload>();

// Periodic cleanup of stale sync sessions (> 30 mins)
setInterval(() => {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, sess] of phonePhotoSyncMap.entries()) {
    if (sess.timestamp < cutoff) {
      phonePhotoSyncMap.delete(id);
    }
  }
}, 10 * 60 * 1000);

// 1. Create or register a phone photo sync session
app.post('/api/photo-sync/session', (req, res) => {
  const sessionId = req.body?.sessionId || `sync-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  phonePhotoSyncMap.set(sessionId, {
    sessionId,
    timestamp: Date.now(),
  });
  res.json({ success: true, sessionId });
});

// 2. Mobile Phone uploads captured voter photograph to the active session
app.post('/api/photo-sync/upload', (req, res) => {
  const { sessionId, photo, deviceInfo } = req.body || {};
  if (!sessionId || !photo) {
    return res.status(400).json({ success: false, message: 'Missing sessionId or photo payload.' });
  }

  phonePhotoSyncMap.set(sessionId, {
    sessionId,
    photo,
    device: deviceInfo || 'Mobile Phone Camera',
    timestamp: Date.now(),
  });

  res.json({ success: true, message: 'Photograph successfully synchronized.' });
});

// 3. Desktop / Form checks if photo has been uploaded by phone
app.get('/api/photo-sync/check/:sessionId', (req, res) => {
  const { sessionId } = req.params;
  const syncData = phonePhotoSyncMap.get(sessionId);

  if (!syncData) {
    return res.json({ success: true, hasPhoto: false });
  }

  if (syncData.photo) {
    res.json({
      success: true,
      hasPhoto: true,
      photo: syncData.photo,
      device: syncData.device || 'Mobile Phone Camera',
    });
  } else {
    res.json({ success: true, hasPhoto: false });
  }
});

// Comprehensive Data Fetch (Combined & Cached for Reduced Roundtrips)
app.get('/api/db/data', async (req, res) => {
  await syncScheduledElectionLifecycle(memoryStore, broadcastDataChange).catch(() => {});
  const elections = Array.isArray(memoryStore.elections) ? memoryStore.elections : [];
  const activeElection =
    elections.find((e) => e.status === 'active') || elections[0] || null;
  const nowMs = Date.now();
  const activeHeroBanners = (memoryStore.heroBanners || [])
    .filter((b) => isBannerCurrentlyScheduled(b, nowMs))
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  const session = getSessionFromRequest(req);
  const fullRegSettings = getRegistrationSettingsRecord(memoryStore);
  const safeRegSettings =
    session?.role === 'admin'
      ? fullRegSettings
      : {
          id: fullRegSettings.id,
          staffRegistrationEnabled: fullRegSettings.staffRegistrationEnabled,
          communityDelegateRegistrationEnabled: fullRegSettings.communityDelegateRegistrationEnabled,
          requireAdminApprovalForSelfRegisteredVoters: fullRegSettings.requireAdminApprovalForSelfRegisteredVoters,
          maxDelegatesPerSubmission: fullRegSettings.maxDelegatesPerSubmission,
          updatedAt: fullRegSettings.updatedAt,
        };

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({
    success: true,
    data: {
      hasConfiguredElection: elections.length > 0,
      election: activeElection,
      elections,
      candidates: memoryStore.candidates,
      voters: memoryStore.voters.map((v) => sanitizeVoterForClient(v)),
      admins: memoryStore.admins,
      staff: memoryStore.staff,
      positions: memoryStore.positions,
      votes: memoryStore.votes,
      checkouts: memoryStore.checkouts,
      auditLogs: memoryStore.auditLogs,
      activeHeroBanners,
      registrationSettings: safeRegSettings,
    },
  });
});

// Bulk Save Endpoint
app.post('/api/db/save', async (req, res) => {
  try {
    const { election, candidates, voters, admins, staff, positions, votes, auditLogs } = req.body;
    let savedElection: any = null;

    if (election) {
      const clean = sanitizeForUppercaseStorage(election);
      const idx = memoryStore.elections.findIndex((e) => e.id === clean.id || e._id === clean._id);
      if (idx >= 0) {
        memoryStore.elections[idx] = { ...memoryStore.elections[idx], ...clean };
        savedElection = memoryStore.elections[idx];
      } else {
        memoryStore.elections = [clean];
        savedElection = clean;
      }
    }

    if (Array.isArray(candidates)) {
      memoryStore.candidates = sanitizeForUppercaseStorage(candidates);
    }

    if (Array.isArray(voters)) {
      const existingById = new Map(memoryStore.voters.map((ev: any) => [String(ev.id || ev.voterId), ev]));
      memoryStore.voters = sanitizeForUppercaseStorage(voters).map((v: any) => {
        const existing = existingById.get(String(v.id || v.voterId));
        if (existing) {
          const { pin: _p, voterPin: _vp, ...rest } = v;
          return {
            ...rest,
            pinHash: existing.pinHash || v.pinHash,
            registrationPinCiphertext: existing.registrationPinCiphertext,
            credentialsActive: existing.credentialsActive,
            credentialStatus: existing.credentialStatus,
          };
        }
        return v;
      });
    }

    if (Array.isArray(admins)) {
      memoryStore.admins = sanitizeForUppercaseStorage(admins);
    }

    if (Array.isArray(staff)) {
      memoryStore.staff = sanitizeForUppercaseStorage(staff);
    }

    if (Array.isArray(positions)) {
      memoryStore.positions = sanitizeForUppercaseStorage(positions);
    }

    if (Array.isArray(votes)) {
      memoryStore.votes = votes;
    }

    if (Array.isArray(auditLogs)) {
      memoryStore.auditLogs = auditLogs;
    }

    if (savedElection) {
      await syncVoterCredentialActivationForElection({
        election: savedElection,
        memoryStore,
        actorName: 'Administrator',
        actorRole: 'Admin',
        ipAddress: (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1',
        broadcastDataChange,
      });
    }

    await syncMemoryToSupabase(memoryStore);
    broadcastDataChange('data_changed', { entity: 'all', action: 'save' });
    res.json({ success: true, message: 'Saved and persisted successfully.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Unified Staff & Administrator Authentication Endpoint (Automatic Server-Side Role Detection)
app.post('/api/auth/personnel-login', (req, res) => {
  try {
    const body = req.body || {};
    const rawIdentifier = typeof body.identifier === 'string' ? body.identifier : '';
    const rawPassword = typeof body.password === 'string' ? body.password : '';
    const inputId = rawIdentifier.trim();

    if (!inputId || !rawPassword) {
      res.status(400).json({
        success: false,
        message: 'Invalid Account ID or password. Please verify your credentials and try again.',
      });
      return;
    }

    const lowerId = inputId.toLowerCase();
    const upperId = inputId.toUpperCase();

    // 1. Check Administrator accounts from trusted server store
    const admin = memoryStore.admins.find(
      (a) =>
        (a.email && a.email.toLowerCase() === lowerId) ||
        (a.username && a.username.toLowerCase() === lowerId) ||
        a.id === inputId
    );

    if (admin && verifyPassword(rawPassword, admin.password || '')) {
      if (admin.status === 'disabled' || admin.status === 'suspended') {
        memoryStore.auditLogs.unshift({
          id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          actorName: admin.name || 'Administrator',
          actorRole: 'Admin',
          action: 'ADMIN_LOGIN_BLOCKED',
          details: `Restricted administrator account (${admin.username || admin.email}) attempted sign-in.`,
          timestamp: new Date().toISOString(),
          type: 'auth',
        });
        res.status(403).json({
          success: false,
          message: 'Your account is currently restricted or disabled. Please contact the system administrator.',
        });
        return;
      }

      admin.lastLogin = new Date().toISOString();

      memoryStore.auditLogs.unshift({
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: admin.name || `Admin (${admin.username || admin.email})`,
        actorRole: 'Admin',
        action: 'ADMIN_AUTHENTICATION_SUCCESS',
        details: `Administrator "${admin.name}" (${admin.username || admin.email}) authenticated via unified secure access.`,
        timestamp: new Date().toISOString(),
        type: 'auth',
      });

      const { password: _pw, ...safeAdmin } = admin;
      const resolvedAdminUser = { ...safeAdmin, role: safeAdmin.role || 'admin' };
      const token = createSessionToken('admin', resolvedAdminUser);

      res.json({
        success: true,
        message: 'Secure authentication successful. Opening workspace...',
        role: 'admin',
        token,
        sessionToken: token,
        user: resolvedAdminUser,
      });
      return;
    }

    // 2. Check Electoral Staff accounts from trusted server store
    const staff = memoryStore.staff.find(
      (s) =>
        (s.email && s.email.toLowerCase() === lowerId) ||
        (s.username && s.username.toLowerCase() === lowerId) ||
        (s.staffId && s.staffId.toUpperCase() === upperId) ||
        s.id === inputId
    );

    if (staff && verifyPassword(rawPassword, staff.password || '')) {
      if (staff.status === 'disabled' || staff.status === 'suspended') {
        memoryStore.auditLogs.unshift({
          id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          actorName: staff.name || 'Staff Officer',
          actorRole: 'Staff',
          action: 'STAFF_LOGIN_BLOCKED',
          details: `Restricted staff account (${staff.staffId || staff.email}) attempted sign-in.`,
          timestamp: new Date().toISOString(),
          type: 'auth',
        });
        res.status(403).json({
          success: false,
          message: 'Your account is currently restricted or disabled. Please contact the administrator.',
        });
        return;
      }

      const activeElection =
        memoryStore.elections.find((e: any) => e.status === 'active') || memoryStore.elections[0];
      if (activeElection?.isWorkClosed) {
        memoryStore.auditLogs.unshift({
          id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          actorName: staff.name || 'Staff Officer',
          actorRole: 'Staff',
          action: 'STAFF_LOGIN_BLOCKED',
          details: `Staff Officer "${staff.name}" attempted sign-in while electoral operations are closed.`,
          timestamp: new Date().toISOString(),
          type: 'auth',
        });
        res.status(403).json({
          success: false,
          message: 'Electoral operations are currently closed by the administrator.',
        });
        return;
      }

      memoryStore.auditLogs.unshift({
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: staff.name || `Staff (${staff.staffId || staff.id})`,
        actorRole: 'Staff',
        action: 'STAFF_AUTHENTICATION_SUCCESS',
        details: `Staff Officer "${staff.name}" (${staff.staffId || staff.id}) authenticated via unified secure access.`,
        timestamp: new Date().toISOString(),
        type: 'auth',
      });

      const { password: _pw, ...safeStaff } = staff;
      const resolvedStaffUser = { ...safeStaff, role: 'staff' };
      const token = createSessionToken('staff', resolvedStaffUser);

      res.json({
        success: true,
        message: 'Secure authentication successful. Opening workspace...',
        role: 'staff',
        token,
        sessionToken: token,
        user: resolvedStaffUser,
      });
      return;
    }

    // 3. Generic failure response — never reveal whether an account exists
    memoryStore.auditLogs.unshift({
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      actorName: 'Security System',
      actorRole: 'System',
      action: 'PERSONNEL_AUTHENTICATION_FAILED',
      details: 'Failed personnel secure login attempt.',
      timestamp: new Date().toISOString(),
      type: 'auth',
    });

    res.status(401).json({
      success: false,
      message: 'Invalid Account ID or password. Please verify your credentials and try again.',
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: 'Unable to complete authentication right now. Please try again.',
    });
  }
});

// Authentication Endpoint
app.post('/api/auth/login', async (req, res) => {
  try {
    const { role, identifier, username, email, voterId, password, pin } = req.body || {};
    const inputId = (identifier || voterId || username || email || '').toString().trim();
    const inputSecret = typeof password === 'string' ? password : (pin || '').toString();

    if (!inputId || !inputSecret) {
      res.status(400).json({
        success: false,
        message: '❌ Invalid username/email, Voter ID, Voting Access Code, or password.',
      });
      return;
    }

    // Voter Login
    if (role === 'voter' || (!role && (inputId.toUpperCase().startsWith('VTR-') || inputId.toUpperCase().startsWith('VTR')))) {
      const voter = memoryStore.voters.find(
        (v) =>
          v.voterId?.toUpperCase() === inputId.toUpperCase() ||
          v.id === inputId ||
          v.email?.toLowerCase() === inputId.toLowerCase()
      );

      if (!voter) {
        res.status(401).json({
          success: false,
          message: '❌ Invalid username/email, Voter ID, Voting Access Code, or password.',
        });
        return;
      }

      if (voter.status === 'disabled') {
        res.status(403).json({
          success: false,
          message: '❌ Your account has been disabled. Please contact the administrator.',
        });
        return;
      }

      if (voter.status === 'pending_approval') {
        res.status(403).json({
          success: false,
          message: '⏳ Your delegate voter registration is currently awaiting administrator approval.',
        });
        return;
      }

      if (voter.status === 'suspended') {
        res.status(403).json({
          success: false,
          message: '❌ Your voter account has been suspended. Please contact the administrator.',
        });
        return;
      }

      await ensureScheduledVoterActivation(memoryStore, broadcastDataChange);
      const voterElection = findElectionForVoter(memoryStore, voter);
      const windowState = isElectionVotingActiveNow(voterElection);
      if (!windowState.active || !voter.credentialsActive || voter.credentialStatus === 'inactive') {
        res.status(403).json({
          success: false,
          inactiveCredentials: true,
          message: `⏳ ${windowState.reason || 'Your login credentials are not yet active. Access opens automatically on the official voting date.'}`,
        });
        return;
      }

      const pinCandidates = getVotingPinVerificationCandidates(inputSecret);
      const isValid = pinCandidates.some((candidate) =>
        verifyPassword(candidate, voter.pinHash || voter.pin)
      );
      if (!isValid) {
        res.status(401).json({
          success: false,
          message: '❌ Invalid username/email, Voter ID, Voting Access Code, or password.',
        });
        return;
      }

      const log = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: voter.name || `Voter (${voter.voterId || voter.id})`,
        actorRole: 'Voter',
        action: 'VOTER_AUTHENTICATION_SUCCESS',
        details: `Voter "${voter.name}" (${voter.voterId || voter.id}) logged in.`,
        timestamp: new Date().toISOString(),
        type: 'auth',
      };
      memoryStore.auditLogs.unshift(log);

      const safeVoter = sanitizeVoterForClient(voter);
      const token = createSessionToken('voter', safeVoter);
      res.json({
        success: true,
        message: '✅ Login successful. Redirecting...',
        role: 'voter',
        token,
        sessionToken: token,
        user: { ...safeVoter, role: 'voter' },
      });
      return;
    }

    // Staff Login
    if (role === 'staff' || (!role && (inputId.toUpperCase().startsWith('STF-') || inputId.toUpperCase().startsWith('STF')))) {
      const staff = memoryStore.staff.find(
        (s) =>
          s.email?.toLowerCase() === inputId.toLowerCase() ||
          s.username?.toLowerCase() === inputId.toLowerCase() ||
          s.staffId?.toUpperCase() === inputId.toUpperCase() ||
          s.id === inputId
      );

      if (!staff) {
        res.status(401).json({
          success: false,
          message: '❌ Invalid username/email, Voter ID, Voting Access Code, or password.',
        });
        return;
      }

      if (staff.status === 'disabled') {
        res.status(403).json({
          success: false,
          message: '❌ Your account has been disabled. Please contact the administrator.',
        });
        return;
      }

      const isValid = verifyPassword(inputSecret, staff.password || '');
      if (!isValid) {
        res.status(401).json({
          success: false,
          message: '❌ Invalid username/email, Voter ID, Voting Access Code, or password.',
        });
        return;
      }

      const log = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: staff.name || `Staff (${staff.staffId || staff.id})`,
        actorRole: 'Staff',
        action: 'STAFF_AUTHENTICATION_SUCCESS',
        details: `Staff Officer "${staff.name}" (${staff.staffId || staff.id}) logged in.`,
        timestamp: new Date().toISOString(),
        type: 'auth',
      };
      memoryStore.auditLogs.unshift(log);

      const { password: _pw, ...safeStaff } = staff;
      const token = createSessionToken('staff', safeStaff);
      res.json({
        success: true,
        message: '✅ Login successful. Redirecting...',
        role: 'staff',
        token,
        sessionToken: token,
        user: { ...safeStaff, role: 'staff' },
      });
      return;
    }

    // Admin Login
    const admin = memoryStore.admins.find(
      (a) =>
        a.email?.toLowerCase() === inputId.toLowerCase() ||
        a.username?.toLowerCase() === inputId.toLowerCase() ||
        a.id === inputId
    );

    if (admin) {
      if (admin.status === 'disabled') {
        res.status(403).json({
          success: false,
          message: '❌ Your account has been disabled. Please contact the administrator.',
        });
        return;
      }

      const isValid = verifyPassword(inputSecret, admin.password || '');
      if (!isValid) {
        res.status(401).json({
          success: false,
          message: '❌ Invalid username/email, Voter ID, Voting Access Code, or password.',
        });
        return;
      }

      admin.lastLogin = new Date().toISOString();

      const log = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: admin.name || `Admin (${admin.username || admin.email})`,
        actorRole: 'Admin',
        action: 'ADMIN_AUTHENTICATION_SUCCESS',
        details: `Administrator "${admin.name}" (${admin.username || admin.email}) logged in.`,
        timestamp: new Date().toISOString(),
        type: 'auth',
      };
      memoryStore.auditLogs.unshift(log);

      const { password: _pw, ...safeAdmin } = admin;
      const resolvedAdminUser = { ...safeAdmin, role: safeAdmin.role || 'admin' };
      const token = createSessionToken('admin', resolvedAdminUser);
      res.json({
        success: true,
        message: '✅ Login successful. Redirecting...',
        role: 'admin',
        token,
        sessionToken: token,
        user: resolvedAdminUser,
      });
      return;
    }

    res.status(401).json({
      success: false,
      message: '❌ Invalid username/email, Voter ID, Voting Access Code, or password.',
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Dedicated Voter Authentication Endpoint
app.post('/api/auth/voter-login', async (req, res) => {
  try {
    const { voterId, pin } = req.body || {};
    const inputId = (voterId || '').toString().trim();
    const inputPin = (pin || '').toString().trim();

    if (!inputId || !inputPin) {
      return res.status(400).json({
        success: false,
        message: '❌ Voter ID and G-VOX Voting Access Code are required.',
      });
    }

    const voter = memoryStore.voters.find(
      (v) =>
        v.voterId?.toUpperCase() === inputId.toUpperCase() ||
        v.id === inputId ||
        v.email?.toLowerCase() === inputId.toLowerCase()
    );

    if (!voter) {
      return res.status(401).json({
        success: false,
        message: '❌ Invalid Voter ID or G-VOX Voting Access Code.',
      });
    }

    if (voter.status === 'disabled') {
      return res.status(403).json({
        success: false,
        message: '❌ Your account has been disabled. Please contact the administrator.',
      });
    }

    if (voter.status === 'pending_approval') {
      return res.status(403).json({
        success: false,
        message: '⏳ Your delegate voter registration is currently awaiting administrator approval.',
      });
    }

    if (voter.status === 'suspended') {
      return res.status(403).json({
        success: false,
        message: '❌ Your voter account has been suspended. Please contact the administrator.',
      });
    }

    await ensureScheduledVoterActivation(memoryStore, broadcastDataChange);
    const voterElection = findElectionForVoter(memoryStore, voter);
    if (isScratchCardMode(voterElection?.votingAuthMode || 'registered_voters')) {
      return res.status(403).json({
        success: false,
        message:
          'This election is configured for Scratch Card Voting. Please click "Cast Your Vote" and enter your G-VOX scratch card credentials.',
      });
    }
    const windowState = isElectionVotingActiveNow(voterElection);
    if (!windowState.active || !voter.credentialsActive || voter.credentialStatus === 'inactive') {
      return res.status(403).json({
        success: false,
        inactiveCredentials: true,
        message: `⏳ ${windowState.reason || 'Your login credentials are not yet active. Access opens automatically on the official voting date.'}`,
      });
    }

    const pinCandidates = getVotingPinVerificationCandidates(inputPin);
    const isValid = pinCandidates.some((candidate) =>
      verifyPassword(candidate, voter.pinHash || voter.pin)
    );
    if (!isValid) {
      const failLog = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: voter.name || `Voter (${voter.voterId || voter.id})`,
        actorRole: 'Voter',
        action: 'VOTER_PIN_FAILED',
        details: `Invalid login credential entered for voter (${voter.voterId || voter.id}).`,
        voterId: voter.voterId || voter.id,
        electionId: voterElection?.id || voter.electionId || '',
        verificationResult: 'failed',
        timestamp: new Date().toISOString(),
        type: 'auth',
      };
      memoryStore.auditLogs.unshift(failLog);
      persistToSupabase('audit_logs', failLog.id, failLog).catch(() => {});
      broadcastDataChange('situation_room_event', {
        eventType: 'VOTER_PIN_FAILED',
        electionId: voterElection?.id || voter.electionId || '',
      });
      return res.status(401).json({
        success: false,
        message: '❌ Invalid Voter ID or G-VOX Voting Access Code.',
      });
    }

    voter.lastVerificationTime = new Date().toISOString();
    voter.lastVerificationMethod = 'pin';
    const log = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      actorName: voter.name || `Voter (${voter.voterId || voter.id})`,
      actorRole: 'Voter',
      action: 'VOTER_AUTHENTICATION_SUCCESS',
      details: `Voter "${voter.name}" (${voter.voterId || voter.id}) logged in successfully.`,
      voterId: voter.voterId || voter.id,
      electionId: voterElection?.id || voter.electionId || '',
      verificationResult: 'success',
      timestamp: new Date().toISOString(),
      type: 'auth',
    };
    memoryStore.auditLogs.unshift(log);
    persistToSupabase('audit_logs', log.id, log).catch(() => {});

    const safeVoter = sanitizeVoterForClient(voter);
    const token = createSessionToken('voter', safeVoter);
    broadcastDataChange('situation_room_event', {
      eventType: 'VOTER_AUTHENTICATION_SUCCESS',
      electionId: voterElection?.id || voter.electionId || '',
    });
    res.json({
      success: true,
      message: '✅ Login successful. Redirecting...',
      role: 'voter',
      token,
      sessionToken: token,
      user: { ...safeVoter, role: 'voter' },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==========================================
// VOTER AUTHENTICATION SETTINGS
// Authentication via Voter ID and G-VOX Voting Access Code
// ==========================================

// Helper: Resolve Active Election Authentication Settings
function getElectionAuthSettings() {
  const activeElection =
    memoryStore.elections.find((e: any) => e.status === 'active') ||
    memoryStore.elections[0] ||
    null;

  return {
    electionId: activeElection?.id || '',
    authOption: 'Voting Access Code',
    authMode: 'pin_only',
    enablePinVerification: true,
    maxLoginAttempts: Number(activeElection?.maxLoginAttempts ?? 3),
  };
}

// 3. Voting Access Code Verification Endpoint
app.post('/api/auth/voter-pin-verify', async (req, res) => {
  try {
    const { voterId, pin, deviceInfo } = req.body || {};
    const inputId = (voterId || '').toString().trim();
    const inputPin = (pin || '').toString().trim();
    const settings = getElectionAuthSettings();
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const clientDevice = (deviceInfo || req.headers['user-agent'] || 'Web Portal').toString();
    const timestamp = new Date().toISOString();

    if (!settings.enablePinVerification) {
      return res.status(403).json({
        success: false,
        message: 'G-VOX Voting Access Code verification is currently disabled by the election administrator.',
      });
    }

    if (!inputId || !inputPin) {
      return res.status(400).json({
        success: false,
        message: 'Voter ID and G-VOX Voting Access Code are required.',
      });
    }

    const voter = memoryStore.voters.find(
      (v: any) =>
        v &&
        (v.voterId?.toUpperCase() === inputId.toUpperCase() ||
          v.id === inputId ||
          v.email?.toLowerCase() === inputId.toLowerCase())
    );

    if (!voter) {
      return res.status(404).json({
        success: false,
        message: `Voter profile "${inputId}" not found in electoral database.`,
      });
    }

    if (voter.isLocked || voter.status === 'disabled') {
      return res.status(403).json({
        success: false,
        locked: true,
        message: 'Your voter account has been locked due to exceeded failed verification attempts. Please contact the election administrator.',
      });
    }

    if (voter.status === 'pending_approval') {
      return res.status(403).json({
        success: false,
        message: 'Your delegate voter registration is currently awaiting administrator approval before voting is enabled.',
      });
    }

    if (voter.status === 'suspended') {
      return res.status(403).json({
        success: false,
        message: 'Your voter account has been suspended. Please contact the election administrator.',
      });
    }

    await ensureScheduledVoterActivation(memoryStore, broadcastDataChange);
    const voterElection = findElectionForVoter(memoryStore, voter);
    if (isScratchCardMode(voterElection?.votingAuthMode || 'registered_voters')) {
      return res.status(403).json({
        success: false,
        message:
          'This election uses Scratch Card Voting. Please click "Cast Your Vote" and verify your G-VOX scratch card credentials.',
      });
    }
    const windowState = isElectionVotingActiveNow(voterElection);
    if (!windowState.active || !voter.credentialsActive || voter.credentialStatus === 'inactive') {
      return res.status(403).json({
        success: false,
        inactiveCredentials: true,
        message: windowState.reason || 'Your login credentials are not yet active. Access will automatically unlock on the official voting schedule.',
      });
    }

    // Security Rule: A voter can vote only once. Block all future logins once voted.
    if (voter.hasVoted || voter.votingStatus === 'Voted' || voter.voting_status === 'voted') {
      const dupLog = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: voter.name || `Voter (${voter.voterId || voter.id})`,
        actorRole: 'Voter',
        action: 'VOTER_DUPLICATE_LOGIN_PREVENTED',
        details: `Voter ${voter.name} (${voter.voterId || voter.id}) attempted to authenticate with Voting Access Code after already voting. Multiple voting blocked.`,
        voterId: voter.voterId || voter.id,
        electionId: voterElection?.id || voter.electionId || '',
        authMethod: 'pin',
        loginTime: timestamp,
        ipAddress: clientIp,
        deviceInfo: clientDevice,
        verificationResult: 'failed',
        votingTime: voter.votedAt || 'Already Cast',
        timestamp,
        type: 'auth' as const,
      };
      memoryStore.auditLogs.unshift(dupLog);
      await persistToSupabase('audit_logs', dupLog.id, dupLog);
      broadcastDataChange('situation_room_event', {
        eventType: 'VOTER_DUPLICATE_LOGIN_PREVENTED',
        electionId: voterElection?.id || voter.electionId || '',
      });

      return res.status(403).json({
        success: false,
        hasVoted: true,
        message: 'Ballot Already Cast. Under Electoral Anti-Impersonation Protocol, multiple voting is strictly prohibited.',
      });
    }

    const maxAttempts = settings.maxLoginAttempts;
    const pinCandidates = getVotingPinVerificationCandidates(inputPin);
    const isValidPin = pinCandidates.some((candidate) =>
      verifyPassword(candidate, voter.pinHash || voter.pin)
    );

    if (isValidPin) {
      // SUCCESSFUL PIN VERIFICATION
      voter.loginAttempts = 0;
      voter.isLocked = false;
      voter.lastVerificationMethod = 'pin';
      voter.lastVerificationTime = timestamp;

      const log = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: voter.name || `Voter (${voter.voterId || voter.id})`,
        actorRole: 'Voter',
        action: 'VOTER_PIN_SUCCESS',
        details: `Voting Access Code verified for ${voter.name} (${voter.voterId || voter.id}). Credential validated against stored hash.`,
        voterId: voter.voterId || voter.id,
        electionId: voterElection?.id || voter.electionId || '',
        authMethod: 'pin',
        loginTime: timestamp,
        ipAddress: clientIp,
        deviceInfo: clientDevice,
        verificationResult: 'success',
        votingTime: voter.votedAt || 'Not Voted Yet',
        timestamp,
        type: 'auth' as const,
      };
      memoryStore.auditLogs.unshift(log);
      await persistToSupabase('audit_logs', log.id, log);
      await persistToSupabase('voters', voter.id, voter);
      const safeVoter = sanitizeVoterForClient(voter);
      broadcastDataChange('voter_updated', { voter: safeVoter });
      broadcastDataChange('audit_log_created', { log });
      broadcastDataChange('situation_room_event', {
        eventType: 'VOTER_PIN_SUCCESS',
        electionId: voterElection?.id || voter.electionId || '',
      });

      const token = createSessionToken('voter', safeVoter);
      return res.json({
        success: true,
        message: '✅ Voting Access Code verified. Access granted.',
        role: 'voter',
        token,
        sessionToken: token,
        user: { ...safeVoter, role: 'voter' },
      });
    } else {
      // FAILED PIN VERIFICATION
      voter.loginAttempts = (voter.loginAttempts || 0) + 1;
      const attemptsRemaining = Math.max(0, maxAttempts - voter.loginAttempts);
      const isLocked = attemptsRemaining === 0;
      if (isLocked) {
        voter.isLocked = true;
        voter.status = 'disabled';
      }

      const failLog = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: voter.name || `Voter (${voter.voterId || voter.id})`,
        actorRole: 'Voter',
        action: isLocked ? 'VOTER_ACCOUNT_LOCKED' : 'VOTER_PIN_FAILED',
        details: `Invalid Voting Access Code entered for voter ${voter.name} (${voter.voterId || voter.id}). ${attemptsRemaining} attempt(s) remaining.${isLocked ? ' Account is now LOCKED.' : ''}`,
        voterId: voter.voterId || voter.id,
        electionId: voterElection?.id || voter.electionId || '',
        authMethod: 'pin',
        loginTime: timestamp,
        ipAddress: clientIp,
        deviceInfo: clientDevice,
        verificationResult: isLocked ? 'locked' : 'failed',
        votingTime: voter.votedAt || 'Not Voted Yet',
        timestamp,
        type: 'auth' as const,
      };
      memoryStore.auditLogs.unshift(failLog);
      await persistToSupabase('audit_logs', failLog.id, failLog);
      await persistToSupabase('voters', voter.id, voter);
      broadcastDataChange('voter_updated', { voter });
      broadcastDataChange('audit_log_created', { log: failLog });
      broadcastDataChange('situation_room_event', {
        eventType: failLog.action,
        electionId: voterElection?.id || voter.electionId || '',
      });

      return res.status(401).json({
        success: false,
        message: isLocked
          ? `Account locked after ${maxAttempts} failed attempts. Please contact the election administrator.`
          : 'Invalid Voting Access Code',
        attemptsRemaining,
        maxAttempts,
        locked: isLocked,
      });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Admin Unlock Voter Account Endpoint
app.post('/api/voters/:id/unlock', async (req, res) => {
  try {
    const id = req.params.id;
    const voter = memoryStore.voters.find((v: any) => v.id === id || v.voterId === id);

    if (!voter) {
      return res.status(404).json({ success: false, message: 'Voter not found.' });
    }

    voter.loginAttempts = 0;
    voter.isLocked = false;
    voter.status = 'active';

    const log = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      actorName: 'System Administrator',
      actorRole: 'Admin',
      action: 'VOTER_ACCOUNT_UNLOCKED',
      details: `Voter account for ${voter.name} (${voter.voterId || voter.id}) was unlocked by the Administrator. Failed login attempt counter reset to 0.`,
      voterId: voter.voterId || voter.id,
      timestamp: new Date().toISOString(),
      type: 'voter' as const,
    };
    memoryStore.auditLogs.unshift(log);
    await persistToSupabase('audit_logs', log.id, log);
    await persistToSupabase('voters', voter.id, voter);
    broadcastDataChange('voter_updated', { voter });
    broadcastDataChange('audit_log_created', { log });

    const { pin: _p, pinHash: _ph, ...safeVoter } = voter;
    res.json({
      success: true,
      message: `Voter account for "${voter.name}" (${voter.voterId}) has been successfully unlocked.`,
      voter: safeVoter,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Authentication Audit Trail & Summary Report Endpoint
app.get('/api/audit-logs/voter-auth-report', async (req, res) => {
  try {
    const logs = memoryStore.auditLogs.filter(
      (l: any) =>
        l.type === 'auth' ||
        l.authMethod ||
        (l.action && l.action.startsWith('VOTER_'))
    );

    let totalAttempts = 0;
    let pinSuccess = 0;
    let pinFailed = 0;
    let lockedCount = 0;
    let duplicatesBlocked = 0;

    const records = logs.map((l: any) => {
      const isAuthAttempt =
        l.action?.includes('PIN') ||
        l.action?.includes('AUTHENTICATION') ||
        l.action?.includes('LOGIN');

      if (isAuthAttempt) totalAttempts++;
      if (l.action?.includes('PIN') || l.action?.includes('LOGIN')) {
        if (l.action?.includes('SUCCESS')) pinSuccess++;
        else pinFailed++;
      }

      if (l.action === 'VOTER_ACCOUNT_LOCKED') lockedCount++;
      if (l.action === 'VOTER_DUPLICATE_LOGIN_PREVENTED') duplicatesBlocked++;

      return {
        id: l.id,
        voterId: l.voterId || (l.actorRole === 'Voter' ? l.actorName : 'N/A'),
        actorName: l.actorName,
        authMethod: l.authMethod || 'pin',
        loginTime: l.loginTime || l.timestamp,
        ipAddress: l.ipAddress || '127.0.0.1',
        deviceInfo: l.deviceInfo || 'Secure Client Terminal',
        verificationResult: l.verificationResult || (l.action?.includes('SUCCESS') ? 'success' : l.action?.includes('LOCKED') ? 'locked' : 'failed'),
        votingTime: l.votingTime || 'Not Voted Yet',
        action: l.action,
        details: l.details,
        timestamp: l.timestamp,
      };
    });

    const summary = {
      totalAttempts,
      pinVerification: {
        total: pinSuccess + pinFailed,
        success: pinSuccess,
        failed: pinFailed,
        successRate: pinSuccess + pinFailed > 0 ? Math.round((pinSuccess / (pinSuccess + pinFailed)) * 100) : 100,
      },
      lockedAccountsCount: lockedCount,
      duplicatesBlocked,
      activeSettings: getElectionAuthSettings(),
    };

    res.json({
      success: true,
      summary,
      records,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Admin Management Endpoints
app.get('/api/admins', (_req, res) => {
  const safeAdmins = memoryStore.admins.map(({ password: _pw, ...a }) => a);
  res.json({ success: true, admins: safeAdmins, data: safeAdmins });
});

app.get('/api/admins/:id', (req, res) => {
  const id = req.params.id;
  const admin = memoryStore.admins.find((a) => a.id === id || a.email.toLowerCase() === id.toLowerCase());
  if (admin) {
    const { password: _pw, ...safeAdmin } = admin;
    res.json({ success: true, admin: safeAdmin, data: safeAdmin });
  } else {
    res.status(404).json({ success: false, message: 'Admin not found.' });
  }
});

app.post('/api/admins', async (req, res) => {
  try {
    const { name, email, username, password, phone, department, role, status } = req.body || {};
    if (!name || !email) {
      res.status(400).json({ success: false, message: 'Name and email are required.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = (username?.trim() || email.trim().split('@')[0]).toLowerCase();

    // Check whether email already exists in the admin table
    const existingAdminByEmail = memoryStore.admins.find(
      (a) => a.email && a.email.trim().toLowerCase() === cleanEmail
    );
    if (existingAdminByEmail) {
      res.status(400).json({
        success: false,
        message: 'This email address is already registered to an administrator account.',
        error: 'This email address is already registered to an administrator account.',
      });
      return;
    }

    // Check whether email already exists in the staff table (Cross-system validation)
    const existingStaffByEmail = memoryStore.staff.find(
      (s) => s.email && s.email.trim().toLowerCase() === cleanEmail
    );
    if (existingStaffByEmail) {
      res.status(400).json({
        success: false,
        message: 'This email address is already in use within the system and cannot be registered again.',
        error: 'This email address is already registered to a staff account.',
      });
      return;
    }

    const existingUsername = memoryStore.admins.find(
      (a) => a.username && a.username.trim().toLowerCase() === cleanUsername
    );
    if (existingUsername) {
      res.status(400).json({
        success: false,
        message: `Username "@${cleanUsername}" is already assigned to another administrator.`,
        error: `Username "@${cleanUsername}" is already assigned to another administrator.`,
      });
      return;
    }

    const newAdmin = sanitizeForUppercaseStorage({
      id: req.body.id || `admin-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: name.trim(),
      email: email.trim(),
      username: (username || email.split('@')[0]).trim(),
      password: hashPassword(password || 'admin123'),
      phone: phone ? formatNigerianPhoneServer(phone) : '+2348000000000',
      department: (department || 'ELECTORAL COMMISSION').trim(),
      role: role || 'admin',
      status: status || 'active',
      avatarUrl: (req.body?.avatarUrl || req.body?.photoUrl || '').trim(),
      createdAt: req.body.createdAt || new Date().toISOString(),
      lastLogin: new Date().toISOString(),
    });

    memoryStore.admins.push(newAdmin);
    await persistToSupabase('admins', newAdmin.id, newAdmin);
    broadcastDataChange('admin_created', { admin: newAdmin });

    const { password: _pw, ...safeAdmin } = newAdmin;
    res.json({ success: true, message: 'Account created successfully.', admin: safeAdmin, data: safeAdmin });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

app.put('/api/admins/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const updates = sanitizeForUppercaseStorage(req.body);
    const idx = memoryStore.admins.findIndex((a) => a.id === id || a.email === id);
    if (idx >= 0) {
      if (updates.email) {
        const cleanEmail = updates.email.trim().toLowerCase();
        const duplicateAdmin = memoryStore.admins.some(
          (a) => a.id !== id && a.email?.trim().toLowerCase() === cleanEmail
        );
        if (duplicateAdmin) {
          res.status(400).json({
            success: false,
            message: 'This email address is already registered to an administrator account.',
            error: 'This email address is already registered to an administrator account.',
          });
          return;
        }

        const duplicateStaff = memoryStore.staff.some(
          (s) => s.email?.trim().toLowerCase() === cleanEmail
        );
        if (duplicateStaff) {
          res.status(400).json({
            success: false,
            message: 'This email address is already in use within the system and cannot be registered again.',
            error: 'This email address is already registered to a staff account.',
          });
          return;
        }
      }

      if (updates.password) {
        updates.password = hashPassword(updates.password);
      }
      memoryStore.admins[idx] = { ...memoryStore.admins[idx], ...updates };
      const canonicalId = memoryStore.admins[idx].id || id;
      await persistToSupabase('admins', canonicalId, memoryStore.admins[idx]);
      broadcastDataChange('admin_updated', { admin: memoryStore.admins[idx] });
      const { password: _pw, ...safeAdmin } = memoryStore.admins[idx];
      res.json({ success: true, admin: safeAdmin, data: safeAdmin });
    } else {
      res.status(404).json({ success: false, message: 'Admin not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.patch('/api/admins/:id/status', async (req, res) => {
  try {
    const id = req.params.id;
    const { status } = req.body;
    const idx = memoryStore.admins.findIndex((a) => a.id === id || a.email === id);
    if (idx >= 0) {
      memoryStore.admins[idx].status = status || (memoryStore.admins[idx].status === 'active' ? 'disabled' : 'active');
      const canonicalId = memoryStore.admins[idx].id || id;
      await persistToSupabase('admins', canonicalId, memoryStore.admins[idx]);
      broadcastDataChange('admin_status_changed', { id: canonicalId, status: memoryStore.admins[idx].status });
      const { password: _pw, ...safeAdmin } = memoryStore.admins[idx];
      res.json({ success: true, admin: safeAdmin });
    } else {
      res.status(404).json({ success: false, message: 'Admin not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/admins/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const target = memoryStore.admins.find((a) => a.id === id || a.email === id);
    if (target) {
      const canonicalId = target.id || id;
      memoryStore.admins = memoryStore.admins.filter((a) => a.id !== canonicalId && a.email !== id);
      await deleteFromSupabase('admins', canonicalId);
      broadcastDataChange('admin_deleted', { id: canonicalId });
      res.json({ success: true, message: 'Admin deleted.' });
    } else {
      res.status(404).json({ success: false, message: 'Admin not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Admin Registration
app.post('/api/auth/register-admin', async (req, res) => {
  try {
    const { name, email, username, password, phone, department, role, status, avatarUrl } = req.body || {};
    if (!name || !email || !password) {
      res.status(400).json({ success: false, message: 'Name, email, and password are required.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = (username?.trim() || email.trim().split('@')[0]).toLowerCase();

    // Check whether email already exists in admin table
    const existingAdminByEmail = memoryStore.admins.find(
      (a) => a.email && a.email.trim().toLowerCase() === cleanEmail
    );
    if (existingAdminByEmail) {
      res.status(400).json({
        success: false,
        message: 'This email address is already registered to an administrator account.',
        error: 'This email address is already registered to an administrator account.',
      });
      return;
    }

    // Check whether email already exists in staff table
    const existingStaffByEmail = memoryStore.staff.find(
      (s) => s.email && s.email.trim().toLowerCase() === cleanEmail
    );
    if (existingStaffByEmail) {
      res.status(400).json({
        success: false,
        message: 'This email address is already in use within the system and cannot be registered again.',
        error: 'This email address is already registered to a staff account.',
      });
      return;
    }

    const existingUsername = memoryStore.admins.find(
      (a) => a.username && a.username.trim().toLowerCase() === cleanUsername
    );
    if (existingUsername) {
      res.status(400).json({
        success: false,
        message: `Username "@${cleanUsername}" is already assigned to another administrator.`,
        error: `Username "@${cleanUsername}" is already assigned to another administrator.`,
      });
      return;
    }

    const newAdmin = sanitizeForUppercaseStorage({
      id: `admin-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: name.trim(),
      email: email.trim(),
      username: (username || email.split('@')[0]).trim(),
      password: hashPassword(password),
      phone: phone ? formatNigerianPhoneServer(phone) : '+2348000000000',
      department: (department || 'ELECTORAL COMMISSION').trim(),
      role: role || 'admin',
      status: status || 'active',
      avatarUrl: (avatarUrl || req.body?.photoUrl || '').trim(),
      createdAt: new Date().toISOString(),
      lastLogin: new Date().toISOString(),
    });

    memoryStore.admins.push(newAdmin);
    await persistToSupabase('admins', newAdmin.id, newAdmin);
    broadcastDataChange('admin_created', { admin: newAdmin });

    const { password: _pw, ...safeAdmin } = newAdmin;
    res.json({ success: true, message: 'Account created successfully.', admin: safeAdmin });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Staff Management Endpoints
app.get('/api/staff', (_req, res) => {
  const safeStaff = memoryStore.staff.map(({ password: _pw, ...s }) => s);
  res.json({ success: true, staff: safeStaff, data: safeStaff });
});

app.get('/api/staff/:id', (req, res) => {
  const id = req.params.id;
  const member = memoryStore.staff.find((s) => s.id === id || s.staffId === id || s.email?.toLowerCase() === id.toLowerCase());
  if (member) {
    const { password: _pw, ...safeStaff } = member;
    res.json({ success: true, staff: safeStaff, data: safeStaff });
  } else {
    res.status(404).json({ success: false, message: 'Staff member not found.' });
  }
});

app.post('/api/staff', async (req, res) => {
  try {
    const data = sanitizeForUppercaseStorage(req.body);
    const rawEmail = (data.email || '').trim();
    if (!rawEmail) {
      res.status(400).json({ success: false, message: 'Staff email address is required.' });
      return;
    }

    const cleanEmail = rawEmail.toLowerCase();

    // 1. Check whether email already exists in the staff table
    const existingStaffByEmail = memoryStore.staff.find(
      (s) => s.email && s.email.trim().toLowerCase() === cleanEmail
    );
    if (existingStaffByEmail) {
      res.status(400).json({
        success: false,
        message: 'This email address is already registered to a staff account.',
        error: 'This email address is already registered to a staff account.',
      });
      return;
    }

    // 2. Check whether email already exists in the admin table (Cross-system validation)
    const existingAdminByEmail = memoryStore.admins.find(
      (a) => a.email && a.email.trim().toLowerCase() === cleanEmail
    );
    if (existingAdminByEmail) {
      res.status(400).json({
        success: false,
        message: 'This email address is already in use within the system and cannot be registered again.',
        error: 'This email address is already registered to an administrator account.',
      });
      return;
    }

    const newStaff = {
      id: data.id || `staff-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      staffId: data.staffId || `STF-${Math.floor(10000 + Math.random() * 90000)}`,
      name: data.name,
      email: data.email,
      username: data.username || data.email?.split('@')[0] || 'staff',
      password: data.password ? hashPassword(data.password) : hashPassword('staff123'),
      phone: data.phone || '+2348000000000',
      department: data.department || 'REGISTRATION DESK',
      role: data.role || 'Electoral Officer',
      registeredCount: data.registeredCount || 0,
      createdAt: data.createdAt || new Date().toISOString(),
      status: data.status || 'active',
      avatarUrl: (data.avatarUrl || data.photoUrl || '').trim(),
    };

    memoryStore.staff.push(newStaff);
    await persistToSupabase('staff', newStaff.id, newStaff);
    broadcastDataChange('staff_created', { staff: newStaff });
    res.json({ success: true, message: 'Account created successfully.', staff: newStaff, data: newStaff });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/staff/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const updates = sanitizeForUppercaseStorage(req.body);
    const idx = memoryStore.staff.findIndex((s) => s.id === id || s.staffId === id);
    if (idx >= 0) {
      if (updates.email) {
        const cleanEmail = updates.email.trim().toLowerCase();
        // Check other staff members
        const duplicateStaff = memoryStore.staff.some(
          (s) => s.id !== id && s.staffId !== id && s.email?.trim().toLowerCase() === cleanEmail
        );
        if (duplicateStaff) {
          res.status(400).json({
            success: false,
            message: 'This email address is already registered to a staff account.',
            error: 'This email address is already registered to a staff account.',
          });
          return;
        }

        // Check admins (cross-system)
        const duplicateAdmin = memoryStore.admins.some(
          (a) => a.email?.trim().toLowerCase() === cleanEmail
        );
        if (duplicateAdmin) {
          res.status(400).json({
            success: false,
            message: 'This email address is already in use within the system and cannot be registered again.',
            error: 'This email address is already registered to an administrator account.',
          });
          return;
        }
      }

      if (updates.password) {
        updates.password = hashPassword(updates.password);
      }
      memoryStore.staff[idx] = { ...memoryStore.staff[idx], ...updates };
      const canonicalId = memoryStore.staff[idx].id || id;
      await persistToSupabase('staff', canonicalId, memoryStore.staff[idx]);
      broadcastDataChange('staff_updated', { staff: memoryStore.staff[idx] });
      res.json({ success: true, staff: memoryStore.staff[idx], data: memoryStore.staff[idx] });
    } else {
      res.status(404).json({ success: false, message: 'Staff member not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.patch('/api/staff/:id/status', async (req, res) => {
  try {
    const id = req.params.id;
    const { status } = req.body;
    const idx = memoryStore.staff.findIndex((s) => s.id === id || s.staffId === id);
    if (idx >= 0) {
      memoryStore.staff[idx].status = status || (memoryStore.staff[idx].status === 'active' ? 'disabled' : 'active');
      const canonicalId = memoryStore.staff[idx].id || id;
      await persistToSupabase('staff', canonicalId, memoryStore.staff[idx]);
      broadcastDataChange('staff_status_changed', { id: canonicalId, status: memoryStore.staff[idx].status });
      res.json({ success: true, staff: memoryStore.staff[idx] });
    } else {
      res.status(404).json({ success: false, message: 'Staff member not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/staff/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const target = memoryStore.staff.find((s) => s.id === id || s.staffId === id);
    if (target) {
      const canonicalId = target.id || id;
      memoryStore.staff = memoryStore.staff.filter((s) => s.id !== canonicalId && s.staffId !== id);
      await deleteFromSupabase('staff', canonicalId);
      broadcastDataChange('staff_deleted', { id: canonicalId });
      res.json({ success: true, message: 'Staff member deleted.' });
    } else {
      res.status(404).json({ success: false, message: 'Staff member not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Election Management Endpoints
app.get('/api/elections', async (_req, res) => {
  await syncScheduledElectionLifecycle(memoryStore, broadcastDataChange).catch(() => {});
  res.json({ success: true, elections: memoryStore.elections, data: memoryStore.elections });
});

// Active Election Endpoints
app.get('/api/elections/active', async (_req, res) => {
  await syncScheduledElectionLifecycle(memoryStore, broadcastDataChange).catch(() => {});
  const active = memoryStore.elections.find((e) => e.status === 'active') || memoryStore.elections[0] || null;
  res.json(active);
});

app.get('/api/election/active', async (_req, res) => {
  await syncScheduledElectionLifecycle(memoryStore, broadcastDataChange).catch(() => {});
  const active = memoryStore.elections.find((e) => e.status === 'active') || memoryStore.elections[0] || null;
  res.json(active);
});

app.get('/api/election', async (_req, res) => {
  await syncScheduledElectionLifecycle(memoryStore, broadcastDataChange).catch(() => {});
  const active = memoryStore.elections.find((e) => e.status === 'active') || memoryStore.elections[0] || null;
  res.json({
    success: true,
    hasConfiguredElection: Boolean(active),
    election: active,
    data: active,
  });
});

// Full Database Backup Export (All tables EXCEPT Admin table and Audit Log tables)
app.get('/api/elections/backup-all', async (req, res) => {
  try {
    const session = getSessionFromRequest(req);
    if (!session || session.role !== 'admin') {
      return res.status(401).json({
        success: false,
        message: 'Administrator authentication is required to download full database backups.',
      });
    }

    const adminRole = String((session.user as any)?.role || 'admin').toLowerCase();
    if (adminRole === 'observer') {
      return res.status(403).json({
        success: false,
        message: 'Observer accounts do not have permission to export full election database backups.',
      });
    }

    const backup = await exportDatabaseBackupTables(memoryStore);
    const exportedAt = new Date().toISOString();

    const auditEntry = {
      id: `log-backup-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      actorName: (session.user as any)?.name || (session.user as any)?.email || 'Administrator',
      actorRole: adminRole === 'super_admin' ? 'Super Admin' : 'Admin',
      action: 'FULL_ELECTION_BACKUP_EXPORTED',
      details: `Exported ${backup.includedTables.length} database tables (excluded ${backup.excludedTables.join(', ')}).`,
      timestamp: exportedAt,
      type: 'admin',
    };
    memoryStore.auditLogs.unshift(auditEntry as any);
    persistToSupabase('audit_logs', auditEntry.id, auditEntry).catch(() => {});

    return res.json({
      success: true,
      exportedAt,
      source: backup.source,
      excludedTables: backup.excludedTables,
      includedTables: backup.includedTables,
      counts: backup.counts,
      tables: backup.tables,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: error?.message || 'Failed to generate database backup package.',
    });
  }
});

function requireSuperAdminSession(req: express.Request, res: express.Response) {
  const session = getSessionFromRequest(req);
  if (!session || session.role !== 'admin') {
    res.status(401).json({
      success: false,
      error: 'Administrator authentication is required.',
      message: 'Administrator authentication is required.',
    });
    return null;
  }
  const callerRole = String((session.user as any)?.role || '').toLowerCase();
  if (callerRole !== 'super_admin') {
    res.status(403).json({
      success: false,
      error: 'Access denied: Only an authorized Super Admin may execute Start New Election database resets.',
      message: 'Access denied: Only an authorized Super Admin may execute Start New Election database resets.',
    });
    return null;
  }
  return session;
}

app.get('/api/elections/start-new/preview', async (req, res) => {
  try {
    const session = requireSuperAdminSession(req, res);
    if (!session) return;

    await ensureDatabaseHydrated().catch(() => false);
    const keepPositions = String(req.query.keepPositions || '').toLowerCase() === 'true';
    const keepStaff = String(req.query.keepStaff || '').toLowerCase() === 'true';

    const preview = await getNewElectionResetPreview(memoryStore, {
      keepPositions,
      keepStaff,
    });

    return res.json({
      success: true,
      ...preview,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      error: error?.message || 'Failed to compute database reset preview.',
      message: error?.message || 'Failed to compute database reset preview.',
    });
  }
});

app.get('/api/elections/reset-backups', async (req, res) => {
  try {
    const session = requireSuperAdminSession(req, res);
    if (!session) return;
    await ensureDatabaseHydrated().catch(() => false);

    const backups = (memoryStore.systemMeta || [])
      .filter((m: any) => m && m.type === 'pre_reset_backup')
      .map((m: any) => ({
        id: m.id,
        createdAt: m.createdAt,
        initiatedBy: m.initiatedBy,
        initiatedByEmail: m.initiatedByEmail,
        targetElectionId: m.targetElectionId,
        targetElectionTitle: m.targetElectionTitle,
        totalRecordsBackedUp: m.totalRecordsBackedUp || 0,
        tableCounts: m.tableCounts || {},
      }))
      .sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    return res.json({ success: true, backups });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error?.message || 'Failed to load reset backups.' });
  }
});

app.get('/api/elections/reset-backups/:backupId', async (req, res) => {
  try {
    const session = requireSuperAdminSession(req, res);
    if (!session) return;
    await ensureDatabaseHydrated().catch(() => false);

    const backupId = String(req.params.backupId || '').trim();
    const record = (memoryStore.systemMeta || []).find(
      (m: any) => m && m.id === backupId && m.type === 'pre_reset_backup'
    );
    if (!record) {
      return res.status(404).json({ success: false, message: 'Recoverable backup not found.' });
    }
    return res.json({ success: true, backup: record });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error?.message || 'Failed to load reset backup.' });
  }
});

// Rate limiting & mutex for Complete Election Deletion (Super Admin password re-verification)
const DELETION_MAX_FAILED_ATTEMPTS = 5;
const DELETION_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const DELETION_LOCKOUT_MS = 15 * 60 * 1000;
const electionDeletionFailedAttempts = new Map<
  string,
  { count: number; firstAttemptAt: number; lockedUntil: number }
>();
let isCompleteElectionDeletionInProgress = false;

app.get('/api/elections/delete-preview', async (req, res) => {
  try {
    const session = requireSuperAdminSession(req, res);
    if (!session) return;

    await ensureDatabaseHydrated().catch(() => false);
    const preview = await getElectionDeletionPreview(memoryStore);
    return res.json({
      success: true,
      hasConfiguredElection: Array.isArray(memoryStore.elections) && memoryStore.elections.length > 0,
      ...preview,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      error: error?.message || 'Failed to compute election deletion preview.',
      message: error?.message || 'Failed to compute election deletion preview.',
    });
  }
});

async function handleCompleteElectionDeletionRequest(
  req: express.Request,
  res: express.Response,
  explicitElectionId?: string
) {
  const session = requireSuperAdminSession(req, res);
  if (!session) return;

  if (isCompleteElectionDeletionInProgress) {
    return res.status(429).json({
      success: false,
      error: 'An election deletion operation is already in progress. Please wait for completion.',
      message: 'An election deletion operation is already in progress. Please wait for completion.',
    });
  }

  await ensureDatabaseHydrated().catch(() => false);

  const elections = Array.isArray(memoryStore.elections) ? memoryStore.elections : [];
  if (elections.length === 0) {
    return res.status(404).json({
      success: false,
      code: 'NO_ELECTION_CONFIGURED',
      error: 'No configured election exists to delete.',
      message: 'No configured election exists to delete.',
    });
  }

  const requestedId = String(explicitElectionId || req.body?.electionId || '').trim();
  const targetElection =
    (requestedId
      ? elections.find((e: any) => e && (String(e.id) === requestedId || String(e._id) === requestedId))
      : null) ||
    elections.find((e: any) => e && e.status === 'active') ||
    elections[0];

  if (!targetElection) {
    return res.status(404).json({
      success: false,
      error: 'Target election could not be found.',
      message: 'Target election could not be found.',
    });
  }

  const { confirmChecked, confirmTitle, password } = req.body || {};
  if (confirmChecked !== true) {
    return res.status(400).json({
      success: false,
      error: 'You must tick the confirmation checkbox acknowledging permanent election deletion.',
      message: 'You must tick the confirmation checkbox acknowledging permanent election deletion.',
    });
  }

  const expectedTitle = String(targetElection.title || '').trim();
  const submittedTitle = String(confirmTitle || '').trim();
  if (!submittedTitle || submittedTitle !== expectedTitle) {
    return res.status(400).json({
      success: false,
      error: `Confirmation election name does not match "${expectedTitle}" exactly.`,
      message: `Confirmation election name does not match "${expectedTitle}" exactly.`,
    });
  }

  const callerUser = (session.user as any) || {};
  const adminRecord = (memoryStore.admins || []).find(
    (a: any) =>
      a &&
      ((callerUser.id && String(a.id) === String(callerUser.id)) ||
        (callerUser.email && String(a.email || '').toLowerCase() === String(callerUser.email).toLowerCase()) ||
        (callerUser.username && String(a.username || '').toLowerCase() === String(callerUser.username).toLowerCase()))
  );

  if (!adminRecord) {
    return res.status(401).json({
      success: false,
      error: 'Administrator account could not be verified.',
      message: 'Administrator account could not be verified.',
    });
  }

  const clientIp =
    ((req.headers['x-forwarded-for'] as string) || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    '127.0.0.1';
  const attemptKeys = [`del:${adminRecord.id}:${clientIp}`, `del:${adminRecord.id}`];
  const now = Date.now();

  for (const key of attemptKeys) {
    const existing = electionDeletionFailedAttempts.get(key);
    if (existing && existing.lockedUntil > now) {
      const retryAfterSeconds = Math.ceil((existing.lockedUntil - now) / 1000);
      return res.status(429).json({
        success: false,
        locked: true,
        retryAfterSeconds,
        message: `Too many failed password verification attempts. Election deletion is locked for ${Math.ceil(
          retryAfterSeconds / 60
        )} minute(s).`,
      });
    }
  }

  const rawPassword = typeof password === 'string' ? password : '';
  if (!rawPassword) {
    return res.status(400).json({
      success: false,
      error: 'Administrator password verification is required.',
      message: 'Administrator password verification is required.',
    });
  }

  const isPasswordValid = verifyPassword(rawPassword, adminRecord.password || '');
  const actorName = String(adminRecord.name || callerUser.name || callerUser.username || 'Super Admin');

  if (!isPasswordValid) {
    let highestCount = 0;
    let lockedUntil = 0;

    for (const key of attemptKeys) {
      const current = electionDeletionFailedAttempts.get(key);
      const freshWindow = !current || now - current.firstAttemptAt > DELETION_ATTEMPT_WINDOW_MS;
      const nextCount = freshWindow ? 1 : current.count + 1;
      const nextLockedUntil = nextCount >= DELETION_MAX_FAILED_ATTEMPTS ? now + DELETION_LOCKOUT_MS : 0;
      electionDeletionFailedAttempts.set(key, {
        count: nextCount,
        firstAttemptAt: freshWindow ? now : current.firstAttemptAt,
        lockedUntil: nextLockedUntil,
      });
      if (nextCount > highestCount) highestCount = nextCount;
      if (nextLockedUntil > lockedUntil) lockedUntil = nextLockedUntil;
    }

    const isNowLocked = lockedUntil > now;
    const attemptsRemaining = Math.max(0, DELETION_MAX_FAILED_ATTEMPTS - highestCount);

    const failAudit = {
      id: `log-elecdelfail-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName,
      actorRole: 'Super Admin',
      action: isNowLocked ? 'ELECTION_DELETION_AUTH_LOCKED' : 'ELECTION_DELETION_AUTH_FAILED',
      details: isNowLocked
        ? `Election deletion verification locked for "${actorName}" after ${DELETION_MAX_FAILED_ATTEMPTS} failed password attempts.`
        : `Failed Super Admin password verification attempt during election deletion for "${expectedTitle}". ${attemptsRemaining} attempt(s) remaining.`,
      electionId: String(targetElection.id || ''),
      ipAddress: clientIp,
      timestamp: new Date().toISOString(),
      type: 'security' as const,
    };
    memoryStore.auditLogs.unshift(failAudit);
    persistToSupabase('audit_logs', failAudit.id, failAudit).catch(() => {});

    if (isNowLocked) {
      const retryAfterSeconds = Math.ceil((lockedUntil - now) / 1000);
      return res.status(429).json({
        success: false,
        locked: true,
        retryAfterSeconds,
        attemptsRemaining: 0,
        message: `Election deletion locked after ${DELETION_MAX_FAILED_ATTEMPTS} failed password attempts. Try again in 15 minutes.`,
      });
    }

    return res.status(401).json({
      success: false,
      locked: false,
      attemptsRemaining,
      message: `Invalid administrator password. ${attemptsRemaining} attempt(s) remaining before temporary lockout.`,
    });
  }

  for (const key of attemptKeys) {
    electionDeletionFailedAttempts.delete(key);
  }

  isCompleteElectionDeletionInProgress = true;
  try {
    const delResult = await executeCompleteElectionDeletion({
      memoryStore,
      targetElection,
      actor: {
        id: String(adminRecord.id || callerUser.id || ''),
        name: actorName,
        email: String(adminRecord.email || callerUser.email || ''),
        role: String(adminRecord.role || 'super_admin'),
        ipAddress: String(clientIp),
      },
      onClearTransientCaches: () => {
        for (const [token, sess] of sessionCache.entries()) {
          if (sess.role === 'admin') continue;
          sessionCache.delete(token);
        }
        phonePhotoSyncMap.clear();
        voterPdfStore.clear();
        memoryStore.candidatePdfTokens.clear();
        recentStartNewElectionKeys.clear();
        clearSituationRoomSessions();
      },
    });

    if (!delResult.success) {
      return res.status(500).json({
        success: false,
        rolledBack: Boolean(delResult.rolledBack),
        error: delResult.error || 'Election deletion failed and was rolled back.',
        message: delResult.error || 'Election deletion failed and was rolled back.',
      });
    }

    broadcastDataChange('election_deleted', {
      id: delResult.deletedElectionId,
      deletedElectionTitle: delResult.deletedElectionTitle,
      activeElection: null,
      hasConfiguredElection: false,
    });
    broadcastDataChange('db_reset', {
      electionDeleted: true,
      totalRecordsCleared: delResult.totalRecordsCleared,
      affectedTablesCount: delResult.affectedTablesCount,
    });
    broadcastDataChange('data_changed', { entity: 'all', action: 'complete_election_deletion' });

    return res.json({
      success: true,
      message: 'ELECTION DELETED SUCCESSFULLY',
      hasConfiguredElection: false,
      activeElection: null,
      ...delResult,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      error: error?.message || 'Complete election deletion failed.',
      message: error?.message || 'Complete election deletion failed.',
    });
  } finally {
    isCompleteElectionDeletionInProgress = false;
  }
}

app.post('/api/elections/delete-complete', async (req, res) => {
  return handleCompleteElectionDeletionRequest(req, res);
});

app.post('/api/elections/:id/delete-complete', async (req, res) => {
  return handleCompleteElectionDeletionRequest(req, res, req.params.id);
});

app.get('/api/elections/:id', (req, res) => {
  const id = req.params.id;
  if (id === 'active') {
    const active = memoryStore.elections.find((e) => e.status === 'active') || memoryStore.elections[0] || null;
    return res.json(active);
  }
  const elec = memoryStore.elections.find((e) => e.id === id || e._id === id);
  if (elec) {
    res.json({ success: true, election: elec, data: elec });
  } else {
    res.status(404).json({ success: false, message: 'Election not found.' });
  }
});

app.post('/api/elections', async (req, res) => {
  try {
    const session = requireSuperAdminSession(req, res);
    if (!session) return;

    await ensureDatabaseHydrated().catch(() => false);

    // STRICT SINGLE ACTIVE ELECTION RULE
    if (Array.isArray(memoryStore.elections) && memoryStore.elections.length > 0) {
      const existing =
        memoryStore.elections.find((e: any) => e && e.status === 'active') || memoryStore.elections[0];
      return res.status(409).json({
        success: false,
        code: 'SINGLE_ELECTION_EXISTS',
        existingElection: {
          id: existing?.id,
          title: existing?.title,
          status: existing?.status,
        },
        error: `An election ("${existing?.title || 'Current Election'}") is already configured. G-VOX operates with only one election at a time — delete or reset the existing election before creating a new one.`,
        message: `An election ("${existing?.title || 'Current Election'}") is already configured. G-VOX operates with only one election at a time — delete or reset the existing election before creating a new one.`,
      });
    }

    const rawBody = req.body || {};
    const data = sanitizeForUppercaseStorage(rawBody);
    const cleanTitle = String(data.title || '').trim();
    const cleanOrg = String(data.organization || '').trim();
    if (!cleanTitle || !cleanOrg) {
      return res.status(400).json({
        success: false,
        error: 'Election title and organization are required.',
        message: 'Election title and organization are required.',
      });
    }

    const requestedMode = String(data.votingAuthMode || 'registered_voters').trim();
    if (!isValidVotingAuthMode(requestedMode)) {
      return res.status(400).json({
        success: false,
        message:
          'Invalid voting authentication method. Select "scratch_card_only", "scratch_card_phone", or "registered_voters".',
      });
    }
    const schedCheck = validateElectionSchedule({
      startDate: data.startDate,
      endDate: data.endDate,
      voterRegistrationStartDate:
        requestedMode === 'scratch_card_only' ? '' : data.voterRegistrationStartDate,
      voterRegistrationEndDate:
        requestedMode === 'scratch_card_only' ? '' : data.voterRegistrationEndDate,
      votingAuthMode: requestedMode,
    });
    if (!schedCheck.valid) {
      return res.status(400).json({
        success: false,
        error: schedCheck.error,
        message: schedCheck.error,
      });
    }

    const hasVotingDates = Boolean(schedCheck.normalized.startDate && schedCheck.normalized.endDate);
    const requestedStatus = String(data.status || '').trim().toLowerCase();
    const resolvedStatus = !hasVotingDates
      ? 'draft'
      : requestedStatus === 'active'
      ? 'active'
      : 'upcoming';

    const { superAdminOverride: _ignored1, overrideReason: _ignored2, ...cleanData } = data;
    const {
      startDate: _d1,
      endDate: _d2,
      voterRegistrationStartDate: _d3,
      voterRegistrationEndDate: _d4,
      status: _ds,
      id: _di,
      ...baseCosmeticDefaults
    } = DEFAULT_ELECTION;

    const newElec = {
      ...baseCosmeticDefaults,
      ...cleanData,
      id: cleanData.id || `elec-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: cleanTitle.toUpperCase(),
      organization: cleanOrg.toUpperCase(),
      timeZone: 'Africa/Lagos',
      startDate: schedCheck.normalized.startDate || null,
      endDate: schedCheck.normalized.endDate || null,
      voterRegistrationStartDate: schedCheck.normalized.voterRegistrationStartDate || null,
      voterRegistrationEndDate: schedCheck.normalized.voterRegistrationEndDate || null,
      votingAuthMode: requestedMode,
      status: resolvedStatus,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    memoryStore.elections = [newElec];
    await persistToSupabase('elections', newElec.id, newElec);
    await setElectionLifecycleDeletedState(memoryStore, false, {
      createdAt: newElec.createdAt,
      currentElectionId: newElec.id,
      currentElectionTitle: newElec.title,
    });

    const workflowCfg = getExclusiveRegistrationWorkflowConfig(requestedMode);
    const actorName = (session.user as any)?.name || (session.user as any)?.username || 'Super Admin';
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const creationAudit = {
      id: `log-eleccreate-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName,
      actorRole: 'Super Admin',
      action: 'ELECTION_CREATED_WITH_VOTING_METHOD',
      details: `Created election "${newElec.title || newElec.id}" with voting method "${getVotingMethodLabel(requestedMode)}" (${hasVotingDates ? 'schedule configured' : 'schedule not configured yet'}). Active registration workflow: ${workflowCfg.activeWorkflowTitle}.`,
      electionId: newElec.id,
      ipAddress: clientIp,
      timestamp: new Date().toISOString(),
      type: 'election',
    };
    memoryStore.auditLogs.unshift(creationAudit);
    await persistToSupabase('audit_logs', creationAudit.id, creationAudit).catch(() => false);
    await syncVoterCredentialActivationForElection({
      election: newElec,
      memoryStore,
      actorName,
      actorRole: 'Admin',
      ipAddress: clientIp,
      broadcastDataChange,
    });
    broadcastDataChange('election_created', { election: newElec, hasConfiguredElection: true });
    res.json({ success: true, election: newElec, data: newElec });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

async function handleVotingModeChangeGuard(
  req: express.Request,
  existing: any,
  nextMode: string
): Promise<
  | { allowed: true; overrideMeta?: Record<string, any> }
  | { allowed: false; status: number; payload: Record<string, any> }
> {
  const currentMode = existing?.votingAuthMode || 'registered_voters';
  if (nextMode === currentMode) {
    return { allowed: true };
  }

  const callerSession = getSessionFromRequest(req);
  const callerRoleCheck = String((callerSession?.user as any)?.role || '').toLowerCase();
  if (!callerSession || callerSession.role !== 'admin' || callerRoleCheck !== 'super_admin') {
    return {
      allowed: false,
      status: 403,
      payload: {
        success: false,
        error: 'Only an authorized Super Admin may change the voting method of an election.',
        message: 'Only an authorized Super Admin may change the voting method of an election.',
      },
    };
  }

  const lockCheck = isVotingAuthModeLocked(memoryStore, existing);
  if (!lockCheck.locked) {
    const nowIso = new Date().toISOString();
    const actorName = (callerSession.user as any)?.name || (callerSession.user as any)?.username || 'Super Admin';
    const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const wfCfg = getExclusiveRegistrationWorkflowConfig(nextMode);
    const auditEntry = {
      id: `log-modechg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName,
      actorRole: 'Super Admin',
      action: 'ELECTION_VOTING_MODE_CHANGED',
      details: `Super Admin changed voting method for "${existing?.title || existing?.id}" from ${getVotingMethodLabel(currentMode)} to ${getVotingMethodLabel(nextMode)}. Active workflow: ${wfCfg.activeWorkflowTitle}. Existing records preserved.`,
      ipAddress,
      timestamp: nowIso,
      type: 'election',
    };
    memoryStore.auditLogs.unshift(auditEntry);
    await persistToSupabase('audit_logs', auditEntry.id, auditEntry).catch(() => false);
    return { allowed: true };
  }

  if (lockCheck.hardBallotLock || !lockCheck.canSuperAdminOverride) {
    return {
      allowed: false,
      status: 409,
      payload: {
        success: false,
        locked: true,
        hardBallotLock: true,
        canSuperAdminOverride: false,
        error: lockCheck.reason,
        message: lockCheck.reason,
      },
    };
  }

  const requestedOverride = req.body?.superAdminOverride === true;
  if (!requestedOverride) {
    return {
      allowed: false,
      status: 409,
      payload: {
        success: false,
        locked: true,
        canSuperAdminOverride: true,
        error: lockCheck.reason,
        message: lockCheck.reason,
      },
    };
  }

  const session = getSessionFromRequest(req);
  const callerRole = String((session?.user as any)?.role || '').toLowerCase();
  if (!session || session.role !== 'admin' || callerRole !== 'super_admin') {
    return {
      allowed: false,
      status: 403,
      payload: {
        success: false,
        error: 'Only an authorized Super Admin may override a locked election voting method before votes exist.',
        message: 'Only an authorized Super Admin may override a locked election voting method before votes exist.',
      },
    };
  }

  const reason = String(req.body?.overrideReason || '').trim();
  if (reason.length < 5) {
    return {
      allowed: false,
      status: 400,
      payload: {
        success: false,
        error: 'Please enter a brief audit reason (at least 5 characters) for the Super Admin override.',
        message: 'Please enter a brief audit reason (at least 5 characters) for the Super Admin override.',
      },
    };
  }

  const nowIso = new Date().toISOString();
  const actorName = (session.user as any)?.name || (session.user as any)?.username || 'Super Admin';
  const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
  const auditEntry = {
    id: `log-modeovr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    actorName,
    actorRole: 'Super Admin',
    action: 'SUPER_ADMIN_VOTING_MODE_OVERRIDE',
    details: `Super Admin overrode voting method for "${existing.title}" from ${getVotingMethodLabel(currentMode)} to ${getVotingMethodLabel(nextMode)}. Reason: ${reason}`,
    ipAddress,
    timestamp: nowIso,
    type: 'election',
  };
  memoryStore.auditLogs.unshift(auditEntry);
  await persistToSupabase('audit_logs', auditEntry.id, auditEntry).catch(() => false);

  return {
    allowed: true,
    overrideMeta: {
      lastModeOverrideBy: actorName,
      lastModeOverrideAt: nowIso,
      lastModeOverrideReason: reason,
    },
  };
}

app.put('/api/elections/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const data = sanitizeForUppercaseStorage(req.body);
    const { superAdminOverride: _so, overrideReason: _or, ...cleanData } = data;
    const idx = memoryStore.elections.findIndex((e) => e.id === id || e._id === id);
    if (idx >= 0) {
      const existing = memoryStore.elections[idx];
      let overrideMeta: Record<string, any> | undefined;
      if (cleanData.votingAuthMode !== undefined) {
        const nextMode = String(cleanData.votingAuthMode).trim();
        if (!isValidVotingAuthMode(nextMode)) {
          return res.status(400).json({
            success: false,
            error: 'Invalid voting authentication mode.',
            message: 'Invalid voting authentication mode.',
          });
        }
        const guard = await handleVotingModeChangeGuard(req, existing, nextMode);
        if ('status' in guard) {
          return res.status(guard.status).json(guard.payload);
        }
        overrideMeta = guard.overrideMeta;
        cleanData.votingAuthMode = nextMode;
      }

      const mergedForSchedule = { ...existing, ...cleanData };
      const schedCheck = validateElectionSchedule({
        startDate: mergedForSchedule.startDate,
        endDate: mergedForSchedule.endDate,
        voterRegistrationStartDate: mergedForSchedule.voterRegistrationStartDate,
        voterRegistrationEndDate: mergedForSchedule.voterRegistrationEndDate,
        votingAuthMode: mergedForSchedule.votingAuthMode,
      });
      if (!schedCheck.valid) {
        return res.status(400).json({
          success: false,
          error: schedCheck.error,
          message: schedCheck.error,
        });
      }

      memoryStore.elections[idx] = {
        ...existing,
        ...cleanData,
        ...(overrideMeta || {}),
        timeZone: 'Africa/Lagos',
        ...(cleanData.startDate !== undefined ? { startDate: schedCheck.normalized.startDate || null } : {}),
        ...(cleanData.endDate !== undefined ? { endDate: schedCheck.normalized.endDate || null } : {}),
        ...(cleanData.voterRegistrationStartDate !== undefined
          ? { voterRegistrationStartDate: schedCheck.normalized.voterRegistrationStartDate || null }
          : {}),
        ...(cleanData.voterRegistrationEndDate !== undefined
          ? { voterRegistrationEndDate: schedCheck.normalized.voterRegistrationEndDate || null }
          : {}),
      };
      const updatedElecRef = memoryStore.elections[idx];
      if (!updatedElecRef.startDate || !updatedElecRef.endDate) {
        if (updatedElecRef.status === 'active') {
          updatedElecRef.status = 'draft';
        }
      } else if (cleanData.status === 'active') {
        memoryStore.elections.forEach((e) => {
          if (e.id !== id && e._id !== id) {
            e.status = 'closed';
          }
        });
      }
      await persistToSupabase('elections', id, memoryStore.elections[idx]);
      const activationSummary = await syncVoterCredentialActivationForElection({
        election: memoryStore.elections[idx],
        memoryStore,
        actorName: 'Administrator',
        actorRole: 'Admin',
        ipAddress: (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1',
        broadcastDataChange,
      });
      broadcastDataChange('election_updated', { election: memoryStore.elections[idx] });
      res.json({
        success: true,
        election: memoryStore.elections[idx],
        data: memoryStore.elections[idx],
        activationSummary,
      });
    } else {
      res.status(404).json({ success: false, message: 'Election not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/election', async (req, res) => {
  try {
    if (!Array.isArray(memoryStore.elections) || memoryStore.elections.length === 0) {
      return res.status(404).json({
        success: false,
        code: 'NO_ELECTION_CONFIGURED',
        error: 'No election is currently configured. Create a new election first.',
        message: 'No election is currently configured. Create a new election first.',
      });
    }

    const data = sanitizeForUppercaseStorage(req.body);
    const { superAdminOverride: _so, overrideReason: _or, ...cleanData } = data;
    const targetId = (req.query.id as string) || cleanData.id || cleanData._id;
    let updated: any = null;
    const idx = memoryStore.elections.findIndex((e) => e.id === targetId || e._id === targetId);
    const existing = idx >= 0 ? memoryStore.elections[idx] : memoryStore.elections[0];
    let overrideMeta: Record<string, any> | undefined;
    if (existing && cleanData.votingAuthMode !== undefined) {
      const nextMode = String(cleanData.votingAuthMode).trim();
      if (!isValidVotingAuthMode(nextMode)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid voting authentication mode.',
          message: 'Invalid voting authentication mode.',
        });
      }
      const guard = await handleVotingModeChangeGuard(req, existing, nextMode);
      if ('status' in guard) {
        return res.status(guard.status).json(guard.payload);
      }
      overrideMeta = guard.overrideMeta;
      cleanData.votingAuthMode = nextMode;
    }

    const mergedForSchedule = { ...existing, ...cleanData };
    const schedCheck = validateElectionSchedule({
      startDate: mergedForSchedule.startDate,
      endDate: mergedForSchedule.endDate,
      voterRegistrationStartDate: mergedForSchedule.voterRegistrationStartDate,
      voterRegistrationEndDate: mergedForSchedule.voterRegistrationEndDate,
      votingAuthMode: mergedForSchedule.votingAuthMode,
    });
    if (!schedCheck.valid) {
      return res.status(400).json({
        success: false,
        error: schedCheck.error,
        message: schedCheck.error,
      });
    }

    const normalizedSchedulePatch = {
      timeZone: 'Africa/Lagos',
      ...(cleanData.startDate !== undefined ? { startDate: schedCheck.normalized.startDate || null } : {}),
      ...(cleanData.endDate !== undefined ? { endDate: schedCheck.normalized.endDate || null } : {}),
      ...(cleanData.voterRegistrationStartDate !== undefined
        ? { voterRegistrationStartDate: schedCheck.normalized.voterRegistrationStartDate || null }
        : {}),
      ...(cleanData.voterRegistrationEndDate !== undefined
        ? { voterRegistrationEndDate: schedCheck.normalized.voterRegistrationEndDate || null }
        : {}),
    };

    const targetIndex = idx >= 0 ? idx : 0;
    memoryStore.elections[targetIndex] = {
      ...memoryStore.elections[targetIndex],
      ...cleanData,
      ...normalizedSchedulePatch,
      ...(overrideMeta || {}),
    };
    updated = memoryStore.elections[targetIndex];
    if (!updated.startDate || !updated.endDate) {
      if (updated.status === 'active') {
        updated.status = 'draft';
      }
    }

    await persistToSupabase('elections', updated.id, updated);
    const activationSummary = await syncVoterCredentialActivationForElection({
      election: updated,
      memoryStore,
      actorName: 'Administrator',
      actorRole: 'Admin',
      ipAddress: (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1',
      broadcastDataChange,
    });
    broadcastDataChange('election_updated', { election: updated });
    res.json({ success: true, election: updated, data: updated, activationSummary });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/elections/:id/activate', async (req, res) => {
  try {
    const id = req.params.id;
    const target = memoryStore.elections.find((e) => e.id === id || e._id === id);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Election not found to activate.' });
    }
    const effectiveMode = target.votingAuthMode || 'registered_voters';
    if (!isValidVotingAuthMode(effectiveMode)) {
      return res.status(400).json({
        success: false,
        error: 'Please select a valid voting authentication method before activating this election.',
        message: 'Please select a valid voting authentication method before activating this election.',
      });
    }

    const startMs = target.startDate ? new Date(target.startDate).getTime() : NaN;
    const endMs = target.endDate ? new Date(target.endDate).getTime() : NaN;
    if (!String(target.title || '').trim() || !String(target.organization || '').trim()) {
      return res.status(400).json({
        success: false,
        error: 'Election configuration is incomplete: Election title and organization are required before activation.',
        message: 'Election configuration is incomplete: Election title and organization are required before activation.',
      });
    }
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      return res.status(400).json({
        success: false,
        error: 'Election configuration is incomplete: Valid election opening and closing dates are required before activation.',
        message: 'Election configuration is incomplete: Valid election opening and closing dates are required before activation.',
      });
    }
    if (endMs <= Date.now()) {
      return res.status(400).json({
        success: false,
        error: `Cannot activate election because Voting Closing Date & Time (${formatWat12hDateTime(new Date(endMs).toISOString())}) has already passed.`,
        message: `Cannot activate election because Voting Closing Date & Time (${formatWat12hDateTime(new Date(endMs).toISOString())}) has already passed.`,
      });
    }

    let activated: any = null;
    memoryStore.elections.forEach((e) => {
      if (e.id === id || e._id === id) {
        e.status = 'active';
        e.votingAuthMode = effectiveMode;
        activated = e;
      } else {
        e.status = 'closed';
      }
    });

    if (activated) {
      await persistToSupabase('elections', activated.id, activated);
      const activationSummary = await syncVoterCredentialActivationForElection({
        election: activated,
        memoryStore,
        actorName: 'Administrator',
        actorRole: 'Admin',
        ipAddress: (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1',
        broadcastDataChange,
      });
      broadcastDataChange('election_activated', { election: activated });
      res.json({ success: true, election: activated, data: activated, activationSummary });
    } else {
      res.status(404).json({ success: false, message: 'Election not found to activate.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/election/reset', async (req, res) => {
  const session = requireSuperAdminSession(req, res);
  if (!session) return;
  try {
    const resetElec = {
      ...JSON.parse(JSON.stringify(DEFAULT_ELECTION)),
      startDate: null,
      endDate: null,
      voterRegistrationStartDate: null,
      voterRegistrationEndDate: null,
      status: 'draft',
    };
    memoryStore.elections = [resetElec];
    await persistToSupabase('elections', resetElec.id, resetElec);
    await setElectionLifecycleDeletedState(memoryStore, false, { currentElectionId: resetElec.id });
    broadcastDataChange('election_reset', { election: resetElec });
    res.json({ success: true, election: resetElec, data: resetElec, message: 'Election reset cleanly.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/elections/reset', async (req, res) => {
  const session = requireSuperAdminSession(req, res);
  if (!session) return;
  try {
    const resetElec = {
      ...JSON.parse(JSON.stringify(DEFAULT_ELECTION)),
      startDate: null,
      endDate: null,
      voterRegistrationStartDate: null,
      voterRegistrationEndDate: null,
      status: 'draft',
    };
    memoryStore.elections = [resetElec];
    await persistToSupabase('elections', resetElec.id, resetElec);
    await setElectionLifecycleDeletedState(memoryStore, false, { currentElectionId: resetElec.id });
    broadcastDataChange('election_reset', { election: resetElec });
    res.json({ success: true, election: resetElec, data: resetElec, message: 'Election reset cleanly.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Mutex & idempotency guards to prevent simultaneous or duplicate Start New Election resets
let isStartNewElectionResetInProgress = false;
const recentStartNewElectionKeys = new Map<string, number>();

// Super Admin reset guards & routes registered above /api/elections/:id to avoid route parameter shadowing.

app.post('/api/elections/start-new', async (req, res) => {
  const session = requireSuperAdminSession(req, res);
  if (!session) return;

  if (isStartNewElectionResetInProgress) {
    return res.status(429).json({
      success: false,
      error: 'A Start New Election database reset is already in progress. Please wait for completion.',
      message: 'A Start New Election database reset is already in progress. Please wait for completion.',
    });
  }

  const {
    title,
    organization,
    description,
    electionType,
    startDate,
    endDate,
    voterRegistrationStartDate,
    voterRegistrationEndDate,
    status,
    keepStaff,
    keepPositions,
    votingAuthMode,
    confirmChecked,
    confirmationPhrase,
    idempotencyKey,
  } = req.body || {};

  if (confirmChecked !== true) {
    return res.status(400).json({
      success: false,
      error: 'You must confirm the checkbox acknowledging that operational records will be permanently cleared.',
      message: 'You must confirm the checkbox acknowledging that operational records will be permanently cleared.',
    });
  }

  if (String(confirmationPhrase || '').trim() !== 'RESET ELECTION DATA') {
    return res.status(400).json({
      success: false,
      error: 'Confirmation phrase must match "RESET ELECTION DATA" exactly.',
      message: 'Confirmation phrase must match "RESET ELECTION DATA" exactly.',
    });
  }

  const cleanTitle = String(title || '').trim();
  const cleanOrg = String(organization || '').trim();
  if (!cleanTitle || !cleanOrg) {
    return res.status(400).json({
      success: false,
      error: 'Election title and organization are required.',
      message: 'Election title and organization are required.',
    });
  }

  const resolvedMode = votingAuthMode ? String(votingAuthMode).trim() : 'registered_voters';
  if (!isValidVotingAuthMode(resolvedMode)) {
    return res.status(400).json({
      success: false,
      error: 'Invalid voting authentication mode selected.',
      message: 'Invalid voting authentication mode selected.',
    });
  }

  const cleanIdempotencyKey = String(idempotencyKey || '').trim();
  if (cleanIdempotencyKey) {
    const now = Date.now();
    for (const [k, ts] of recentStartNewElectionKeys.entries()) {
      if (now - ts > 5 * 60 * 1000) recentStartNewElectionKeys.delete(k);
    }
    if (recentStartNewElectionKeys.has(cleanIdempotencyKey)) {
      return res.status(409).json({
        success: false,
        duplicate: true,
        error: 'Duplicate reset request blocked: this Start New Election operation has already been executed.',
        message: 'Duplicate reset request blocked: this Start New Election operation has already been executed.',
      });
    }
  }

  const schedValidation = validateElectionSchedule({
    startDate: typeof startDate === 'string' ? startDate : '',
    endDate: typeof endDate === 'string' ? endDate : '',
    voterRegistrationStartDate:
      resolvedMode === 'scratch_card_only' || typeof voterRegistrationStartDate !== 'string'
        ? ''
        : voterRegistrationStartDate,
    voterRegistrationEndDate:
      resolvedMode === 'scratch_card_only' || typeof voterRegistrationEndDate !== 'string'
        ? ''
        : voterRegistrationEndDate,
    votingAuthMode: resolvedMode,
  });

  if (!schedValidation.valid) {
    return res.status(400).json({
      success: false,
      error: schedValidation.error,
      message: schedValidation.error,
    });
  }

  const resolvedStartDate = schedValidation.normalized.startDate || null;
  const resolvedEndDate = schedValidation.normalized.endDate || null;
  const resolvedRegStartDate = schedValidation.normalized.voterRegistrationStartDate || null;
  const resolvedRegEndDate = schedValidation.normalized.voterRegistrationEndDate || null;
  const hasCompleteVotingDates = Boolean(resolvedStartDate && resolvedEndDate);
  const requestedStatus = !hasCompleteVotingDates
    ? 'draft'
    : String(status || 'upcoming').trim().toLowerCase() === 'active'
    ? 'active'
    : 'upcoming';

  isStartNewElectionResetInProgress = true;
  try {
    await ensureDatabaseHydrated().catch(() => false);

    const newElectionId = `elec-${Date.now()}`;
    const {
      startDate: _d1,
      endDate: _d2,
      voterRegistrationStartDate: _d3,
      voterRegistrationEndDate: _d4,
      status: _ds,
      id: _di,
      ...baseCosmeticDefaults
    } = DEFAULT_ELECTION;
    const newElec: any = {
      ...baseCosmeticDefaults,
      id: newElectionId,
      _id: newElectionId,
      title: cleanTitle.toUpperCase(),
      organization: cleanOrg.toUpperCase(),
      electionType: String(electionType || 'General Election').trim() || 'General Election',
      description: description ? String(description).trim() : 'Official electoral process.',
      timeZone: 'Africa/Lagos',
      startDate: resolvedStartDate,
      endDate: resolvedEndDate,
      voterRegistrationStartDate: resolvedRegStartDate,
      voterRegistrationEndDate: resolvedRegEndDate,
      votingAuthMode: resolvedMode,
      status: requestedStatus,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const ipAddress =
      (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const actorUser = (session.user as any) || {};

    const resetResult = await executeNewElectionOperationalReset({
      memoryStore,
      newElection: newElec,
      keepPositions: Boolean(keepPositions),
      keepStaff: Boolean(keepStaff),
      actor: {
        id: String(actorUser.id || ''),
        name: String(actorUser.name || actorUser.username || 'Super Administrator'),
        email: String(actorUser.email || ''),
        role: String(actorUser.role || 'super_admin'),
        ipAddress: String(ipAddress),
      },
      onClearTransientCaches: () => {
        for (const [token, sess] of sessionCache.entries()) {
          if (sess.role === 'admin') continue;
          if (sess.role === 'staff' && Boolean(keepStaff)) continue;
          sessionCache.delete(token);
        }
        phonePhotoSyncMap.clear();
        voterPdfStore.clear();
        memoryStore.candidatePdfTokens.clear();
        clearSituationRoomSessions();
      },
    });

    if (!resetResult.success) {
      return res.status(500).json({
        success: false,
        rolledBack: Boolean(resetResult.rolledBack),
        error: resetResult.error || 'Database reset failed and was rolled back.',
        message: resetResult.error || 'Database reset failed and was rolled back.',
      });
    }

    await setElectionLifecycleDeletedState(memoryStore, false, {
      startedAt: newElec.createdAt,
      currentElectionId: newElec.id,
      currentElectionTitle: newElec.title,
    });

    if (cleanIdempotencyKey) {
      recentStartNewElectionKeys.set(cleanIdempotencyKey, Date.now());
    }

    broadcastDataChange('db_reset', {
      electionId: newElec.id,
      totalRecordsCleared: resetResult.totalRecordsCleared,
      affectedTablesCount: resetResult.affectedTablesCount,
    });
    broadcastDataChange('election_created', { election: resetResult.election, hasConfiguredElection: true });
    broadcastDataChange('data_changed', { entity: 'all', action: 'start_new_election_reset' });

    return res.json({
      success: true,
      election: resetResult.election,
      completedAt: resetResult.completedAt,
      backupId: resetResult.backupId,
      backupCreatedAt: resetResult.backupCreatedAt,
      totalRecordsCleared: resetResult.totalRecordsCleared,
      affectedTablesCount: resetResult.affectedTablesCount,
      affectedTables: resetResult.affectedTables,
      adminsPreservedCount: resetResult.adminsPreservedCount,
      electionsPreservedCount: resetResult.electionsPreservedCount,
      previousElectionsClearedCount: resetResult.previousElectionsClearedCount,
      message: 'New Election Started Successfully',
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      error: error?.message || 'Failed to start new election.',
      message: error?.message || 'Failed to start new election.',
    });
  } finally {
    isStartNewElectionResetInProgress = false;
  }
});

// Mutex guard to prevent simultaneous multiple reset requests
let isSystemResetInProgress = false;

// Full Complete System Wipe & Reset Endpoint (Super Admin only)
app.post('/api/system/reset', async (req, res) => {
  const session = requireSuperAdminSession(req, res);
  if (!session) return;

  if (isSystemResetInProgress) {
    return res.status(429).json({
      success: false,
      error: 'A system reset operation is already in progress. Please wait for completion.',
    });
  }

  isSystemResetInProgress = true;
  try {
    const { title, organization, description, adminEmail, adminName, adminRole, backupConfirmed } = req.body || {};

    if (backupConfirmed !== true) {
      isSystemResetInProgress = false;
      return res.status(400).json({
        success: false,
        error: 'Backup confirmation is mandatory before executing a full system reset.',
      });
    }

    const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
    const finalTitle = (title || 'OFFICIAL ELECTION PORTAL').trim().toUpperCase();
    const finalOrg = (organization || 'G-VOX APPLICATION').trim().toUpperCase();

    const newElectionId = `elec-${Date.now()}`;
    const cleanElec: any = {
      ...DEFAULT_ELECTION,
      id: newElectionId,
      _id: newElectionId,
      title: finalTitle,
      organization: finalOrg,
      description: description ? description.trim() : 'OFFICIAL DEMOCRATIC ELECTRONIC BALLOT PORTAL',
      startDate: null,
      endDate: null,
      voterRegistrationStartDate: null,
      voterRegistrationEndDate: null,
      status: 'draft',
      updatedAt: new Date().toISOString(),
    };

    await wipeSupabaseDatabase(cleanElec.title, cleanElec.organization, cleanElec, DEFAULT_ADMIN, {
      adminEmail: adminEmail || (session.user as any)?.email || 'superadmin@ivoting.gov',
      adminName: adminName || (session.user as any)?.name || 'Super Administrator',
      adminRole: adminRole || 'super_admin',
      ipAddress: String(ipAddress),
    });

    memoryStore.auditLogs = [
      {
        id: `audit-${Date.now()}`,
        action: 'SYSTEM_RESET_COMPLETED',
        details: `System reset completed successfully by ${adminName || (session.user as any)?.name || 'Super Administrator'}. All counters reset to zero.`,
        user: adminName || (session.user as any)?.name || 'Super Administrator',
        role: 'Super Administrator',
        target: 'system',
        timestamp: new Date().toISOString(),
      },
    ];
    memoryStore.candidates = [];
    memoryStore.checkouts = [];
    memoryStore.elections = [cleanElec];
    memoryStore.positions = [];
    memoryStore.staff = [];
    memoryStore.voters = [];
    memoryStore.votes = [];
    memoryStore.electoralTeamLeads = [];
    memoryStore.teamLeadAccessCodes = [];
    memoryStore.delegateSubmissions = [];
    memoryStore.communityDelegates = [];
    memoryStore.delegateRegistrationCodes = [];
    memoryStore.smsDispatchBatches = [];
    memoryStore.smsDeliveryLogs = [];
    memoryStore.registrationAuditLogs = [];
    memoryStore.smsCampaigns = [];
    memoryStore.smsMessageRecords = [];
    memoryStore.smsDeliveryReports = [];
    memoryStore.voterCommunicationPreferences = [];
    memoryStore.smsCentreAuditLogs = [];
    memoryStore.scratchCardBatches = [];
    memoryStore.scratchCards = [];
    memoryStore.teamLeadScratchCardRequests = [];
    memoryStore.delegateScratchCardAllocations = [];
    memoryStore.scratchCardSmsLogs = [];
    memoryStore.electionReports = [];
    memoryStore.electionReportVersions = [];
    memoryStore.issuedCertificates = [];
    memoryStore.certificateVerificationLogs = [];
    memoryStore.reportApprovalHistory = [];
    memoryStore.certificateAuditLogs = [];
    clearSituationRoomSessions();
    await setElectionLifecycleDeletedState(memoryStore, false, { currentElectionId: cleanElec.id });

    broadcastDataChange('db_reset', {});
    broadcastDataChange('election_created', { election: cleanElec });
    broadcastDataChange('data_changed', { entity: 'all', action: 'system_reset' });

    res.json({
      success: true,
      message: 'System Reset Completed Successfully.',
      election: cleanElec,
      tablesWiped: [
        'audit_logs',
        'checkout',
        'elections',
        'positions',
        'staff',
        'voters',
        'votes',
        'candidates',
      ],
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'System reset execution failed.' });
  } finally {
    isSystemResetInProgress = false;
  }
});

// Full Complete System Wipe & Reset for New Election (Super Admin only)
app.post('/api/elections/wipe', async (req, res) => {
  const session = requireSuperAdminSession(req, res);
  if (!session) return;
  try {
    const { title, organization, customTitle, customOrg, description, adminEmail, adminName, adminRole } = req.body || {};
    const finalTitle = (title || customTitle || 'OFFICIAL ELECTION PORTAL').trim().toUpperCase();
    const finalOrg = (organization || customOrg || 'G-VOX APPLICATION').trim().toUpperCase();
    const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';

    const newElectionId = `elec-${Date.now()}`;
    const cleanElec: any = {
      ...DEFAULT_ELECTION,
      id: newElectionId,
      _id: newElectionId,
      title: finalTitle,
      organization: finalOrg,
      description: description ? description.trim() : 'OFFICIAL DEMOCRATIC ELECTRONIC BALLOT PORTAL',
      startDate: null,
      endDate: null,
      voterRegistrationStartDate: null,
      voterRegistrationEndDate: null,
      status: 'draft',
      updatedAt: new Date().toISOString(),
    };

    await wipeSupabaseDatabase(cleanElec.title, cleanElec.organization, cleanElec, DEFAULT_ADMIN, {
      adminEmail: adminEmail || (session.user as any)?.email,
      adminName: adminName || (session.user as any)?.name,
      adminRole: adminRole || 'super_admin',
      ipAddress: String(ipAddress),
    });
    memoryStore.auditLogs = [];
    memoryStore.candidates = [];
    memoryStore.checkouts = [];
    memoryStore.elections = [cleanElec];
    memoryStore.positions = [];
    memoryStore.staff = [];
    memoryStore.voters = [];
    memoryStore.votes = [];
    memoryStore.electoralTeamLeads = [];
    memoryStore.teamLeadAccessCodes = [];
    memoryStore.delegateSubmissions = [];
    memoryStore.communityDelegates = [];
    memoryStore.delegateRegistrationCodes = [];
    memoryStore.smsDispatchBatches = [];
    memoryStore.smsDeliveryLogs = [];
    memoryStore.registrationAuditLogs = [];
    memoryStore.smsCampaigns = [];
    memoryStore.smsMessageRecords = [];
    memoryStore.smsDeliveryReports = [];
    memoryStore.voterCommunicationPreferences = [];
    memoryStore.smsCentreAuditLogs = [];
    memoryStore.scratchCardBatches = [];
    memoryStore.scratchCards = [];
    memoryStore.teamLeadScratchCardRequests = [];
    memoryStore.delegateScratchCardAllocations = [];
    memoryStore.scratchCardSmsLogs = [];
    memoryStore.electionReports = [];
    memoryStore.electionReportVersions = [];
    memoryStore.issuedCertificates = [];
    memoryStore.certificateVerificationLogs = [];
    memoryStore.reportApprovalHistory = [];
    memoryStore.certificateAuditLogs = [];
    clearSituationRoomSessions();
    await setElectionLifecycleDeletedState(memoryStore, false, { currentElectionId: cleanElec.id });

    broadcastDataChange('db_reset', {});
    broadcastDataChange('election_created', { election: cleanElec });

    res.json({
      success: true,
      message: 'System Reset Completed Successfully.',
      election: cleanElec,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/elections/wipe-and-reset', async (req, res) => {
  const session = requireSuperAdminSession(req, res);
  if (!session) return;
  try {
    const { title, organization, description, adminEmail, adminName, adminRole } = req.body || {};
    const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
    const newElectionId = `elec-${Date.now()}`;
    const cleanElec: any = {
      ...DEFAULT_ELECTION,
      id: newElectionId,
      _id: newElectionId,
      title: (title || 'OFFICIAL ELECTION PORTAL').trim().toUpperCase(),
      organization: (organization || 'G-VOX APPLICATION').trim().toUpperCase(),
      description: description ? description.trim() : 'OFFICIAL DEMOCRATIC ELECTRONIC BALLOT PORTAL',
      startDate: null,
      endDate: null,
      voterRegistrationStartDate: null,
      voterRegistrationEndDate: null,
      status: 'draft',
      updatedAt: new Date().toISOString(),
    };

    await wipeSupabaseDatabase(cleanElec.title, cleanElec.organization, cleanElec, DEFAULT_ADMIN, {
      adminEmail: adminEmail || (session.user as any)?.email,
      adminName: adminName || (session.user as any)?.name,
      adminRole: adminRole || 'super_admin',
      ipAddress: String(ipAddress),
    });
    memoryStore.auditLogs = [];
    memoryStore.candidates = [];
    memoryStore.checkouts = [];
    memoryStore.elections = [cleanElec];
    memoryStore.positions = [];
    memoryStore.staff = [];
    memoryStore.voters = [];
    memoryStore.votes = [];
    memoryStore.electoralTeamLeads = [];
    memoryStore.teamLeadAccessCodes = [];
    memoryStore.delegateSubmissions = [];
    memoryStore.communityDelegates = [];
    memoryStore.delegateRegistrationCodes = [];
    memoryStore.smsDispatchBatches = [];
    memoryStore.smsDeliveryLogs = [];
    memoryStore.registrationAuditLogs = [];
    memoryStore.smsCampaigns = [];
    memoryStore.smsMessageRecords = [];
    memoryStore.smsDeliveryReports = [];
    memoryStore.voterCommunicationPreferences = [];
    memoryStore.smsCentreAuditLogs = [];
    memoryStore.scratchCardBatches = [];
    memoryStore.scratchCards = [];
    memoryStore.teamLeadScratchCardRequests = [];
    memoryStore.delegateScratchCardAllocations = [];
    memoryStore.scratchCardSmsLogs = [];
    memoryStore.electionReports = [];
    memoryStore.electionReportVersions = [];
    memoryStore.issuedCertificates = [];
    memoryStore.certificateVerificationLogs = [];
    memoryStore.reportApprovalHistory = [];
    memoryStore.certificateAuditLogs = [];
    clearSituationRoomSessions();
    await setElectionLifecycleDeletedState(memoryStore, false, { currentElectionId: cleanElec.id });

    broadcastDataChange('db_reset', {});
    broadcastDataChange('election_created', { election: cleanElec });

    res.json({
      success: true,
      message: 'System Reset Completed Successfully.',
      election: cleanElec,
      tablesWiped: [
        'audit_logs',
        'checkout',
        'elections',
        'positions',
        'staff',
        'voters',
        'votes',
        'candidates',
      ],
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/elections/:id', async (req, res) => {
  const session = requireSuperAdminSession(req, res);
  if (!session) return;

  if (req.body && (req.body.password || req.body.confirmChecked || req.body.confirmTitle)) {
    return handleCompleteElectionDeletionRequest(req, res, req.params.id);
  }

  return res.status(400).json({
    success: false,
    code: 'COMPLETE_DELETION_CONFIRMATION_REQUIRED',
    error:
      'Election deletion requires the Election Deletion Warning confirmation checklist, exact election name, and Super Admin password verification.',
    message:
      'Election deletion requires the Election Deletion Warning confirmation checklist, exact election name, and Super Admin password verification.',
  });
});

// Candidates Endpoints
app.get('/api/candidates', (_req, res) => {
  res.json({ success: true, candidates: memoryStore.candidates, data: memoryStore.candidates });
});

app.get('/api/candidates/automation-audit', (req, res) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  try {
    const electionIdFilter = req.query.electionId ? String(req.query.electionId).trim() : undefined;
    const report = auditCandidateAutomationMismatches(memoryStore, electionIdFilter);
    return res.json({
      success: true,
      ...report,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: error?.message || 'Failed to audit candidate voting-method synchronization.',
    });
  }
});

app.post('/api/candidates/automation-reconcile', async (req, res) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  const adminId = String(session.user?.id || session.userId || '');
  const adminEmail = String(session.user?.email || '').toLowerCase();
  const adminRecord = memoryStore.admins.find(
    (a) =>
      (adminId && String(a.id) === adminId) ||
      (adminEmail && String(a.email || '').toLowerCase() === adminEmail)
  );
  const callerRole = String(adminRecord?.role || session.user?.role || '').toLowerCase();
  if (callerRole !== 'super_admin') {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: Only Super Administrators can execute candidate-mode reconciliation.',
    });
  }

  if (req.body?.confirmReconcile !== true) {
    return res.status(400).json({
      success: false,
      message: 'Explicit Super Admin confirmation (confirmReconcile: true) is required before reconciling records.',
    });
  }

  try {
    const actorName = session.user?.name || session.user?.username || 'Super Admin';
    const clientIp =
      (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const electionId = req.body?.electionId ? String(req.body.electionId).trim() : undefined;
    const candidateIds = Array.isArray(req.body?.candidateIds)
      ? req.body.candidateIds.map((x: any) => String(x))
      : undefined;

    const result = await reconcileCandidateAutomationMismatches(getCandidateAutomationDeps(), {
      electionId,
      candidateIds,
      actorName,
      ipAddress: clientIp,
    });

    return res.json({
      success: true,
      ...result,
      message: `Reconciled ${result.reconciledCount} candidate record(s)${
        result.skippedProtectedCount > 0
          ? ` (${result.skippedProtectedCount} record(s) with cast ballots safely preserved)`
          : ''
      }.`,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: error?.message || 'Failed to reconcile candidate automation records.',
    });
  }
});

app.get('/api/candidates/:id', (req, res) => {
  const id = req.params.id;
  const cand = memoryStore.candidates.find(
    (c) => c.id === id || String(c.candidateNumber) === id || String(c.candidate_number) === id
  );
  if (cand) {
    res.json({ success: true, candidate: cand, data: cand });
  } else {
    res.status(404).json({ success: false, message: 'Candidate not found.' });
  }
});

function phonesMatch(phone1?: string, phone2?: string): boolean {
  if (!phone1 || !phone2) return false;
  const p1 = String(phone1).replace(/\D/g, '');
  const p2 = String(phone2).replace(/\D/g, '');
  if (!p1 || !p2) return false;
  if (p1 === p2) return true;
  if (p1.length >= 10 && p2.length >= 10 && p1.slice(-10) === p2.slice(-10)) {
    return true;
  }
  return false;
}

function emailsMatch(email1?: string, email2?: string): boolean {
  if (!email1 || !email2) return false;
  const e1 = String(email1).trim().toLowerCase();
  const e2 = String(email2).trim().toLowerCase();
  if (!e1 || !e2) return false;
  return e1 === e2;
}

function namesMatch(name1?: string, name2?: string): boolean {
  if (!name1 || !name2) return false;
  const n1 = String(name1).trim().toLowerCase().replace(/\s+/g, ' ');
  const n2 = String(name2).trim().toLowerCase().replace(/\s+/g, ' ');
  if (!n1 || !n2) return false;
  return n1 === n2;
}

export function validateCandidateAspirantBackend(
  newCandidate: any,
  existingCandidates: any[],
  positions: any[],
  excludeId?: string
): { isValid: boolean; error?: string; code?: string } {
  const trimmedName = String(newCandidate.name || newCandidate.full_name || '').trim();
  const email = String(newCandidate.email || '').trim();
  const phone = String(newCandidate.phone || '').trim();
  const targetPosId = String(newCandidate.positionId || newCandidate.position_id || '').trim();

  const getPosTitle = (posId: string, fallback?: string) => {
    if (fallback && String(fallback).trim()) return String(fallback).trim();
    const found = positions.find((p) => String(p.id) === String(posId));
    return found ? found.title : 'Elective Office';
  };

  const targetPosTitle = getPosTitle(targetPosId, newCandidate.positionTitle || newCandidate.position_title);

  for (const existing of existingCandidates) {
    if (!existing) continue;
    const existingId = String(existing.id || existing._id || '');
    if (excludeId && existingId === String(excludeId)) continue;
    if (newCandidate.id && existingId === String(newCandidate.id)) continue;

    const existingName = String(existing.name || existing.full_name || '').trim();
    const existingEmail = String(existing.email || '').trim();
    const existingPhone = String(existing.phone || '').trim();
    const existingPosId = String(existing.positionId || existing.position_id || '').trim();
    const existingPosTitle = getPosTitle(existingPosId, existing.positionTitle || existing.position_title);

    const isSamePosition = Boolean(targetPosId && existingPosId && targetPosId === existingPosId);
    const isNameMatch = namesMatch(trimmedName, existingName);
    const isPhoneMatch = phonesMatch(phone, existingPhone);
    const isEmailMatch = emailsMatch(email, existingEmail);

    const matchedCredentials: string[] = [];
    if (isPhoneMatch) matchedCredentials.push(`phone number "${phone}"`);
    if (isEmailMatch) matchedCredentials.push(`email "${email}"`);

    // Matching unique identifiers (Phone or Email)
    // As per user specification: "Aspirant can have the same name but not the same phone number or email. So the checking criteria should be unique"
    if (isPhoneMatch || isEmailMatch) {
      if (isNameMatch || (!trimmedName && !existingName)) {
        if (isSamePosition) {
          // Rule 1: Don't allow a particular aspirant to register for a particular position twice
          return {
            isValid: false,
            code: 'SAME_POSITION_TWICE',
            error: `❌ Duplicate Registration: Candidate aspirant "${existingName || trimmedName}" is already registered for this position ("${existingPosTitle}"). An aspirant cannot register for a particular position twice. (Matched unique ${matchedCredentials.join(' and ')}).`,
          };
        } else {
          // Rule 2: Don't allow a particular aspirant to register for more than one position
          return {
            isValid: false,
            code: 'MULTIPLE_POSITIONS',
            error: `❌ Dual Candidacy Prohibited: Candidate aspirant "${existingName || trimmedName}" is already registered for another elective office ("${existingPosTitle}"). An aspirant is strictly not allowed to register for more than one position. (Matched unique ${matchedCredentials.join(' and ')}).`,
          };
        }
      } else {
        // Name differs, but phone number or email is already registered to another aspirant
        return {
          isValid: false,
          code: 'UNIQUE_CREDENTIAL_CONFLICT',
          error: `❌ Unique Credential Conflict: The ${matchedCredentials.join(' and ')} is already registered to candidate aspirant "${existingName}" contesting for "${existingPosTitle}". Aspirants can share names, but phone numbers and emails must be unique.`,
        };
      }
    }

    // Matching Name, but neither candidate has any Phone or Email to distinguish them
    if (isNameMatch && !phone && !existingPhone && !email && !existingEmail) {
      if (isSamePosition) {
        return {
          isValid: false,
          code: 'SAME_POSITION_TWICE',
          error: `❌ Duplicate Candidate: A candidate named "${trimmedName}" is already registered for "${existingPosTitle}". To register a different individual with the same name, please provide their unique phone number or email address.`,
        };
      } else {
        return {
          isValid: false,
          code: 'MULTIPLE_POSITIONS',
          error: `❌ Dual Candidacy Prohibited: A candidate named "${trimmedName}" is already registered for "${existingPosTitle}". If this is a different individual with the same name, please provide their unique phone number or email address to verify they are not the same aspirant.`,
        };
      }
    }
  }

  return { isValid: true };
}

function resolveCandidateElectionRecord(candidate?: any): any {
  return resolveCandidateElectionRecordFromStore(memoryStore, candidate);
}

function generateNextShortVoterIdServer(fullName: string, voters: any[]): string {
  let maxSeq = 1000;
  const usedIds = new Set<string>();
  for (const v of voters || []) {
    if (!v?.voterId) continue;
    usedIds.add(String(v.voterId).trim().toUpperCase());
    const m = String(v.voterId).match(/VTR-(\d+)/i);
    if (m && m[1]) {
      const num = parseInt(m[1], 10);
      if (!Number.isNaN(num) && num > maxSeq && num < 100000) {
        maxSeq = num;
      }
    }
  }
  const cleanName = String(fullName || '').trim();
  const initial = (cleanName ? cleanName.charAt(0).toUpperCase() : 'D').replace(/[^A-Z]/g, '') || 'D';
  let candidateSeq = maxSeq + 1;
  let generated = `VTR-${candidateSeq}${initial}`;
  while (usedIds.has(generated.toUpperCase())) {
    candidateSeq++;
    generated = `VTR-${candidateSeq}${initial}`;
  }
  return generated;
}

function getCandidateAutomationDeps(): CandidateAutomationDeps {
  return {
    memoryStore,
    broadcastDataChange,
    hashPassword,
    findElectionForVoter,
    normalizeE164PhoneServer,
    isValidEmailFormat,
    phonesMatch,
    emailsMatch,
  };
}

function isVoterRegistrationWindowOpenBackend(election?: any): {
  open: boolean;
  reason?: string;
} {
  return isVoterRegistrationWindowOpenFromAutomation(election ?? resolveCandidateElectionRecord());
}

function formatAutoRegResponse(autoReg: Awaited<ReturnType<typeof processCandidateRegistrationByVotingMethod>>) {
  return {
    status: autoReg.status,
    votingMode: autoReg.votingMode,
    votingMethodLabel: autoReg.votingMethodLabel || getVotingMethodLabel(autoReg.votingMode),
    isNewVoter: autoReg.isNewVoter,
    voter: autoReg.voter,
    plainPin: autoReg.plainPin,
    voterCardGenerated: Boolean(autoReg.voterCardGenerated),
    isNewDelegate: Boolean(autoReg.isNewDelegate),
    delegateAllocation: autoReg.delegateAllocation || null,
    scratchCard: autoReg.scratchCard || null,
    smsStatus: autoReg.smsStatus,
    message: autoReg.message,
  };
}

app.post('/api/candidates', async (req, res) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  try {
    const data = sanitizeForUppercaseStorage(req.body);

    const validation = validateCandidateAspirantBackend(
      data,
      memoryStore.candidates,
      memoryStore.positions
    );

    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        error: validation.error,
        code: validation.code,
      });
    }

    const targetId = data.id || `cand-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nowIso = new Date().toISOString();
    const resolvedRegDate =
      data.registrationDate && !Number.isNaN(new Date(data.registrationDate).getTime())
        ? new Date(data.registrationDate).toISOString()
        : data.createdAt && !Number.isNaN(new Date(data.createdAt).getTime())
        ? new Date(data.createdAt).toISOString()
        : nowIso;
    const electionObj = resolveCandidateElectionRecord(data);

    const newCand = {
      ...data,
      id: targetId,
      electionId: data.electionId || String(electionObj?.id || 'elec-default'),
      votesCount: data.votesCount || 0,
      voteCount: data.voteCount || 0,
      registrationDate: resolvedRegDate,
      createdAt: data.createdAt || resolvedRegDate,
    };

    const actorName = session.user?.name || session.user?.username || 'Administrator';
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const simulateDelegateTransactionFailure = Boolean(
      req.body?.simulateDelegateTransactionFailure &&
        String(session.user?.role || '').toLowerCase() === 'super_admin'
    );

    const autoReg = await processCandidateRegistrationByVotingMethod(getCandidateAutomationDeps(), {
      candidate: newCand,
      actorName,
      ipAddress: clientIp,
      simulateDelegateTransactionFailure,
    });

    if (autoReg.transactionFailed && !memoryStore.candidates.some((c) => c.id === targetId)) {
      return res.status(500).json({
        success: false,
        error: autoReg.message,
        message: autoReg.message,
        autoVoterRegistration: formatAutoRegResponse(autoReg),
      });
    }

    broadcastDataChange('candidate_created', { candidate: autoReg.candidate });
    res.json({
      success: true,
      candidate: autoReg.candidate,
      data: autoReg.candidate,
      autoVoterRegistration: formatAutoRegResponse(autoReg),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/candidates/:id', async (req, res) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  try {
    const id = req.params.id;
    const updates = sanitizeForUppercaseStorage(req.body);
    const idx = memoryStore.candidates.findIndex((c) => c.id === id);
    if (idx < 0) {
      return res.status(404).json({ success: false, message: 'Candidate not found.' });
    }

    // Do not allow client payloads to tamper with server-derived voter, card, or delegate linkage fields directly
    delete updates.voterRegistrationStatus;
    delete updates.voterRegistrationSource;
    delete updates.linkedVoterId;
    delete updates.linkedVoterRecordId;
    delete updates.voterRegistrationMissingFields;
    delete updates.voterRegistrationError;
    delete updates.voterRegisteredAt;
    delete updates.voterCardGenerated;
    delete updates.voterCardGeneratedAt;
    delete updates.voterCardNumber;
    delete updates.voterCardStatus;
    delete updates.candidateAutomationMode;
    delete updates.candidateDelegateStatus;
    delete updates.linkedDelegateAllocationId;
    delete updates.linkedScratchCardId;
    delete updates.linkedDelegateMaskedSerial;
    delete updates.linkedDelegatePhone;
    delete updates.delegateRegisteredAt;

    const existingCand = memoryStore.candidates[idx];
    const resolvedRegDate =
      updates.registrationDate && !Number.isNaN(new Date(updates.registrationDate).getTime())
        ? new Date(updates.registrationDate).toISOString()
        : existingCand.registrationDate || existingCand.createdAt;

    const merged = {
      ...existingCand,
      ...updates,
      id,
      registrationDate: resolvedRegDate,
    };

    // Validate updates against other candidates
    const validation = validateCandidateAspirantBackend(
      merged,
      memoryStore.candidates,
      memoryStore.positions,
      id
    );

    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        error: validation.error,
        code: validation.code,
      });
    }

    const actorName = session.user?.name || session.user?.username || 'Administrator';
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const simulateDelegateTransactionFailure = Boolean(
      req.body?.simulateDelegateTransactionFailure &&
        String(session.user?.role || '').toLowerCase() === 'super_admin'
    );

    const autoReg = await processCandidateRegistrationByVotingMethod(getCandidateAutomationDeps(), {
      candidate: merged,
      actorName,
      ipAddress: clientIp,
      simulateDelegateTransactionFailure,
    });

    res.json({
      success: true,
      candidate: autoReg.candidate,
      data: autoReg.candidate,
      autoVoterRegistration: formatAutoRegResponse(autoReg),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Complete Missing Mandatory Voter or Delegate Details & Trigger Mode-Aware Enrollment (Admin / Super Admin Only)
app.post('/api/candidates/:id/voter-registration/complete', async (req, res) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  try {
    const candidate = findCandidateByIdentifier(req.params.id);
    if (!candidate) {
      return res.status(404).json({ success: false, message: 'Candidate record not found.' });
    }

    const policy = detectElectionCandidateAutomationPolicy(memoryStore, candidate);
    if (policy.canonicalVotingMode === 'scratch_card_only') {
      return res.status(400).json({
        success: false,
        message: 'Voter registration and Voter Cards are not used in Vote with Scratch Card Only mode.',
      });
    }

    const body = sanitizeForUppercaseStorage(req.body || {});
    const merged = {
      ...candidate,
      name: body.fullName || body.name || candidate.name,
      email: body.email !== undefined ? String(body.email).trim().toLowerCase() : candidate.email,
      phone: body.phone !== undefined ? String(body.phone).trim() : candidate.phone,
      dateOfBirth: body.dateOfBirth !== undefined ? body.dateOfBirth : candidate.dateOfBirth,
      gender: body.gender !== undefined ? body.gender : candidate.gender,
      constituency: body.constituency !== undefined ? body.constituency : candidate.constituency,
      department: body.constituency !== undefined ? body.constituency : candidate.department,
      address: body.address !== undefined ? body.address : candidate.address,
      photoUrl: body.photoUrl !== undefined ? body.photoUrl : candidate.photoUrl,
    };

    const actorName = session.user?.name || session.user?.username || 'Administrator';
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const autoReg = await processCandidateRegistrationByVotingMethod(getCandidateAutomationDeps(), {
      candidate: merged,
      actorName,
      ipAddress: clientIp,
    });

    const isSuccess =
      autoReg.status === 'automatically_registered' || autoReg.status === 'already_registered';
    return res.status(isSuccess ? 200 : 400).json({
      success: isSuccess,
      candidate: autoReg.candidate,
      autoVoterRegistration: formatAutoRegResponse(autoReg),
      message: autoReg.message,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error?.message || 'Failed to complete voter enrollment.' });
  }
});

// Retry Automatic Mode-Aware Enrollment for Candidate (Admin / Super Admin Only)
app.post('/api/candidates/:id/voter-registration/retry', async (req, res) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  try {
    const candidate = findCandidateByIdentifier(req.params.id);
    if (!candidate) {
      return res.status(404).json({ success: false, message: 'Candidate record not found.' });
    }

    const policy = detectElectionCandidateAutomationPolicy(memoryStore, candidate);
    if (policy.canonicalVotingMode === 'scratch_card_only') {
      return res.status(400).json({
        success: false,
        message: 'Automatic voter or delegate enrollment does not apply in Vote with Scratch Card Only mode.',
      });
    }

    const actorName = session.user?.name || session.user?.username || 'Administrator';
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const autoReg = await processCandidateRegistrationByVotingMethod(getCandidateAutomationDeps(), {
      candidate,
      actorName,
      ipAddress: clientIp,
    });

    return res.json({
      success: autoReg.status === 'automatically_registered' || autoReg.status === 'already_registered',
      candidate: autoReg.candidate,
      autoVoterRegistration: formatAutoRegResponse(autoReg),
      message: autoReg.message,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error?.message || 'Retry failed.' });
  }
});

// View / Print Candidate Official Voter Card (Normal Registered Voters Mode Only)
app.get('/api/candidates/:id/voter-card', async (req, res) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  try {
    const candidate = findCandidateByIdentifier(req.params.id);
    if (!candidate) {
      return res.status(404).json({ success: false, message: 'Candidate record not found.' });
    }

    const policy = detectElectionCandidateAutomationPolicy(memoryStore, candidate);
    if (policy.canonicalVotingMode !== 'registered_voters') {
      return res.status(400).json({
        success: false,
        message: `Voter Cards are only generated and issued in Normal Registered Voters mode (Current election mode: ${policy.votingMethodLabel}).`,
      });
    }

    const linkedVoter =
      memoryStore.voters.find(
        (v: any) =>
          v &&
          ((candidate.linkedVoterRecordId && String(v.id) === String(candidate.linkedVoterRecordId)) ||
            (candidate.linkedVoterId &&
              String(v.voterId || '').toUpperCase() === String(candidate.linkedVoterId).toUpperCase()) ||
            (v.linkedCandidateId && String(v.linkedCandidateId) === String(candidate.id)))
      ) || null;

    if (!linkedVoter) {
      return res.status(404).json({
        success: false,
        message: 'No linked Normal Voter record was found for this candidate yet.',
      });
    }

    const plainPin = decryptPinForRetry(linkedVoter.registrationPinCiphertext) || '';
    const nowIso = new Date().toISOString();

    let updatedCand = candidate;
    if (!candidate.voterCardGenerated || !candidate.voterCardNumber) {
      updatedCand = {
        ...candidate,
        voterCardGenerated: true,
        voterCardGeneratedAt: candidate.voterCardGeneratedAt || nowIso,
        voterCardNumber: candidate.voterCardNumber || `VCRD-${linkedVoter.voterId}`,
        voterCardStatus: 'generated',
      };
      memoryStore.candidates = memoryStore.candidates.map((c) =>
        c.id === updatedCand.id ? updatedCand : c
      );
      await persistToSupabase('candidates', updatedCand.id, updatedCand).catch(() => false);
      broadcastDataChange('candidate_updated', { candidate: updatedCand });
    }

    const actorName = session.user?.name || session.user?.username || 'Administrator';
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const viewLog = {
      id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName,
      actorRole: 'Admin',
      action: 'CANDIDATE_VOTER_CARD_VIEWED',
      details: `Accessed official Voter Card (${updatedCand.voterCardNumber || linkedVoter.voterId}) for candidate "${updatedCand.name}".`,
      candidateId: updatedCand.id,
      voterId: linkedVoter.voterId,
      electionId: policy.electionId,
      ipAddress: clientIp,
      timestamp: nowIso,
      type: 'candidate',
    };
    memoryStore.auditLogs.unshift(viewLog);
    await persistToSupabase('audit_logs', viewLog.id, viewLog).catch(() => false);

    return res.json({
      success: true,
      candidate: updatedCand,
      voter: sanitizeVoterForClient(linkedVoter),
      plainPin,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: error?.message || 'Unable to load candidate Voter Card.',
    });
  }
});

// Admin Manual Dispatch of Candidate Delegate Scratch Card SMS
app.post('/api/candidates/:id/delegate-sms/send', async (req, res) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  try {
    const candidate = findCandidateByIdentifier(req.params.id);
    if (!candidate) {
      return res.status(404).json({ success: false, message: 'Candidate record not found.' });
    }

    const policy = detectElectionCandidateAutomationPolicy(memoryStore, candidate);
    if (policy.canonicalVotingMode !== 'scratch_card_phone') {
      return res.status(400).json({
        success: false,
        message: 'Delegate scratch card SMS dispatch is only applicable in Delegate Voting mode.',
      });
    }

    const scratchCard = (memoryStore.scratchCards || []).find(
      (c: any) =>
        c &&
        ((candidate.linkedScratchCardId && String(c.id) === String(candidate.linkedScratchCardId)) ||
          (c.linkedCandidateId && String(c.linkedCandidateId) === String(candidate.id)))
    );
    const allocation = (memoryStore.delegateScratchCardAllocations || []).find(
      (a: any) =>
        a &&
        ((candidate.linkedDelegateAllocationId && String(a.id) === String(candidate.linkedDelegateAllocationId)) ||
          (scratchCard?.allocationId && String(a.id) === String(scratchCard.allocationId)) ||
          (a.linkedCandidateId && String(a.linkedCandidateId) === String(candidate.id)))
    );

    if (!scratchCard || !allocation) {
      return res.status(404).json({
        success: false,
        message: 'No linked delegate scratch card credential was found for this candidate.',
      });
    }

    const cardStatus = String(scratchCard.status || '').toUpperCase();
    if (cardStatus === 'REVOKED' || cardStatus === 'USED') {
      return res.status(400).json({
        success: false,
        message: `Cannot dispatch SMS for a scratch card with status ${cardStatus}.`,
      });
    }

    const encKey = await resolveScratchCardEncryptionKey(memoryStore);
    const plainSerial = decryptScratchCardSerial(String(scratchCard.serialEncrypted || ''), encKey);
    if (!plainSerial) {
      return res.status(500).json({
        success: false,
        message: 'Unable to recover delegate scratch card serial for SMS dispatch.',
      });
    }

    const actorName = session.user?.name || session.user?.username || 'Administrator';
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const smsRes = await dispatchCandidateDelegateScratchCardSms({
      memoryStore,
      allocation,
      scratchCard,
      serialNumber: plainSerial,
      election: policy.election,
      actorName,
      ipAddress: clientIp,
      broadcastDataChange,
    });

    const failedOutcome = smsRes.status === 'failed' || smsRes.status === 'rejected' || smsRes.status === 'not_sent';
    return res.status(failedOutcome ? 400 : 200).json({
      success: !failedOutcome,
      status: smsRes.status,
      error: smsRes.error,
      message: failedOutcome
        ? smsRes.error || 'Failed to dispatch delegate scratch card SMS.'
        : `Delegate voting credential SMS (${smsRes.status.toUpperCase()}) sent to ${allocation.delegateName || candidate.name}.`,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: error?.message || 'Unable to send delegate scratch card SMS.',
    });
  }
});

app.delete('/api/candidates/:id', async (req, res) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  try {
    const id = req.params.id;
    const initialLen = memoryStore.candidates.length;
    memoryStore.candidates = memoryStore.candidates.filter((c) => c.id !== id);
    if (memoryStore.candidates.length < initialLen) {
      await deleteFromSupabase('candidates', id);
      broadcastDataChange('candidate_deleted', { id });
      res.json({ success: true, message: 'Candidate deleted.' });
    } else {
      res.status(404).json({ success: false, message: 'Candidate not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Positions Endpoints
app.get('/api/positions', (_req, res) => {
  res.json({ success: true, positions: memoryStore.positions, data: memoryStore.positions });
});

app.get('/api/positions/:id', (req, res) => {
  const id = req.params.id;
  const pos = memoryStore.positions.find((p) => p.id === id);
  if (pos) {
    res.json({ success: true, position: pos, data: pos });
  } else {
    res.status(404).json({ success: false, message: 'Position not found.' });
  }
});

app.post('/api/positions', async (req, res) => {
  try {
    const rawTitle = String(req.body.title || req.body.position_name || '').trim();
    if (!rawTitle) {
      return res.status(400).json({
        success: false,
        error: 'Position title is required.',
        message: 'Please enter a valid position name.',
      });
    }

    const normalizedNewTitle = rawTitle.replace(/\s+/g, ' ').toLowerCase();

    // 1. Case-insensitive and trimmed duplicate check
    const existingPos = memoryStore.positions.find((p) => {
      const pTitle = String(p.title || p.position_name || '').trim().replace(/\s+/g, ' ').toLowerCase();
      return pTitle === normalizedNewTitle;
    });

    if (existingPos) {
      return res.status(400).json({
        success: false,
        error: `The position "${rawTitle}" already exists and cannot be registered again.`,
        message: 'Position already exists in the system. Please enter a different position name.',
      });
    }

    const data = sanitizeForUppercaseStorage(req.body);
    const newPos = {
      ...data,
      title: rawTitle,
      position_name: rawTitle,
      id: data.id || `pos-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      displayOrder: data.displayOrder !== undefined ? Number(data.displayOrder) : memoryStore.positions.length + 1,
      createdAt: data.createdAt || new Date().toISOString(),
    };

    memoryStore.positions.push(newPos);
    await persistToSupabase('positions', newPos.id, newPos);
    broadcastDataChange('position_created', { position: newPos });
    res.json({
      success: true,
      position: newPos,
      data: newPos,
      message: 'Elective position registered successfully.',
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/positions/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const idx = memoryStore.positions.findIndex((p) => p.id === id || (p as any)._id === id);
    if (idx < 0) {
      return res.status(404).json({ success: false, message: 'Position not found in the database.' });
    }

    const assignedCandidates = memoryStore.candidates.filter((c) => c.positionId === id || c.position_id === id);
    if (assignedCandidates.length > 0) {
      return res.status(400).json({
        success: false,
        error: 'Cannot update position. Candidates are already assigned to this position.',
      });
    }

    const updates = sanitizeForUppercaseStorage(req.body);
    if (updates.title !== undefined || updates.position_name !== undefined) {
      const trimmedTitle = String(updates.title || updates.position_name || '').trim();
      if (!trimmedTitle) {
        return res.status(400).json({ success: false, error: 'Position title cannot be empty.' });
      }
      const normalizedTitle = trimmedTitle.replace(/\s+/g, ' ').toLowerCase();

      const duplicate = memoryStore.positions.some((p) => {
        if (p.id === id || (p as any)._id === id) return false;
        const pTitle = String(p.title || p.position_name || '').trim().replace(/\s+/g, ' ').toLowerCase();
        return pTitle === normalizedTitle;
      });

      if (duplicate) {
        return res.status(400).json({
          success: false,
          error: `The position "${trimmedTitle}" already exists and cannot be registered again.`,
          message: 'Position already exists in the system. Please enter a different position name.',
        });
      }
      updates.title = trimmedTitle;
      updates.position_name = trimmedTitle;
    }

    memoryStore.positions[idx] = { ...memoryStore.positions[idx], ...updates };
    await persistToSupabase('positions', id, memoryStore.positions[idx]);
    broadcastDataChange('position_updated', { position: memoryStore.positions[idx] });
    res.json({
      success: true,
      position: memoryStore.positions[idx],
      data: memoryStore.positions[idx],
      message: 'Position updated successfully.',
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/positions/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const { adminId, adminName, adminRole, forceDelete } = req.body || {};

    const idx = memoryStore.positions.findIndex((p) => p.id === id || (p as any)._id === id);
    const posRecord = idx !== -1 ? memoryStore.positions[idx] : null;

    if (!posRecord && idx === -1) {
      return res.status(404).json({ success: false, error: 'Position not found in system database.' });
    }

    const posTitle = posRecord?.title || posRecord?.position_name || id;

    // Foreign key validation: check if position is associated with candidates or votes
    const associatedCandidates = memoryStore.candidates.filter(
      (c) => c.positionId === id || c.position_id === id || c.positionTitle?.toLowerCase() === posTitle.toLowerCase()
    );
    const associatedVotes = memoryStore.votes.filter(
      (v) => (v.selections && (v.selections[id] || (posTitle && v.selections[posTitle]))) ||
             (associatedCandidates.length > 0 && associatedCandidates.some((c) => c.id === v.candidateId))
    );

    if ((associatedCandidates.length > 0 || associatedVotes.length > 0) && !forceDelete) {
      return res.status(400).json({
        success: false,
        error: 'This position cannot be deleted because it is currently associated with existing election records.',
        details: {
          candidateCount: associatedCandidates.length,
          voteCount: associatedVotes.length,
        },
      });
    }

    // 1. Audit Logging in Database before permanent deletion
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
    const auditEntry = {
      id: `audit-${Date.now()}`,
      action: 'DELETE_POSITION',
      details: `Elective position "${posTitle}" (ID: ${id}) was permanently deleted by ${adminName || 'Super Administrator'}.`,
      user: adminName || 'Super Administrator',
      userId: adminId || 'admin',
      role: adminRole || 'Super Administrator',
      target: 'position',
      positionId: id,
      positionTitle: posTitle,
      ipAddress: clientIp,
      timestamp: new Date().toISOString(),
    };

    await persistToSupabase('audit_logs', auditEntry.id, auditEntry);
    await deleteFromSupabase('positions', id);

    memoryStore.auditLogs.unshift(auditEntry as any);

    // Remove from in-memory store
    if (idx !== -1) {
      memoryStore.positions.splice(idx, 1);
    }

    broadcastDataChange('position_deleted', { id, title: posTitle });
    res.json({
      success: true,
      message: 'Elective position deleted successfully.',
      position: posRecord,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Unable to delete elective position. Please try again.' });
  }
});

// Voters Endpoints with High-Performance Server-Side Pagination and Filtering
app.get('/api/voters', (req, res) => {
  const { page, limit, search, status, votingStatus, sort, order, summaryOnly } = req.query as Record<string, string>;

  // Fast-path: If no pagination, search, or filtering parameters are passed, return full list (strictly sanitized of PINs)
  if (!page && !limit && !search && !status && !votingStatus) {
    const safeList = memoryStore.voters.map((v) => sanitizeVoterForClient(v));
    return res.json({
      success: true,
      voters: safeList,
      data: safeList,
      total: safeList.length,
    });
  }

  let result = memoryStore.voters;

  // 1. Search Query
  if (search && search.trim()) {
    const term = search.trim().toLowerCase();
    result = result.filter((v) => {
      if (!v) return false;
      return (
        (v.name && v.name.toLowerCase().includes(term)) ||
        (v.fullName && v.fullName.toLowerCase().includes(term)) ||
        (v.voterId && v.voterId.toLowerCase().includes(term)) ||
        (v.email && v.email.toLowerCase().includes(term)) ||
        (v.phone && v.phone.toLowerCase().includes(term)) ||
        (v.department && v.department.toLowerCase().includes(term))
      );
    });
  }

  // 2. Account Status Filter
  if (status && status !== 'all') {
    if (status === 'disabled') {
      result = result.filter((v) => v.status === 'disabled');
    } else if (status === 'active') {
      result = result.filter((v) => v.status !== 'disabled');
    }
  }

  // 3. Voting Status Filter
  if (votingStatus && votingStatus !== 'all') {
    if (votingStatus === 'voted') {
      result = result.filter((v) => v.hasVoted || v.votingStatus === 'Voted' || v.voting_status === 'voted');
    } else if (votingStatus === 'unvoted') {
      result = result.filter((v) => !v.hasVoted && v.votingStatus !== 'Voted' && v.voting_status !== 'voted');
    }
  }

  // 4. Sorting
  const sortKey = sort || 'registeredAt';
  const sortDir = order === 'asc' ? 1 : -1;
  result = [...result].sort((a, b) => {
    const valA = a[sortKey] || '';
    const valB = b[sortKey] || '';
    if (typeof valA === 'string' && typeof valB === 'string') {
      return sortDir * valA.localeCompare(valB);
    }
    return sortDir * ((valA > valB ? 1 : -1) as number);
  });

  const totalFiltered = result.length;

  // 5. Pagination Calculation
  const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
  const limitNum = limit === 'all' ? totalFiltered : Math.max(1, parseInt(limit as string, 10) || 25);
  const totalPages = Math.ceil(totalFiltered / limitNum) || 1;
  const startIndex = (pageNum - 1) * limitNum;
  const paginatedSlice = limit === 'all' ? result : result.slice(startIndex, startIndex + limitNum);

  // 6. Payload Optimization & Credential Sanitization: never return plaintext PINs or hashes
  const formattedVoters = paginatedSlice.map((v) => {
    const safe = sanitizeVoterForClient(v);
    if (summaryOnly === 'true') {
      return {
        ...safe,
        passportPhoto: safe.photoThumbnail || (safe.passportPhoto ? 'has_photo' : ''),
        photo: safe.photoThumbnail || (safe.photo ? 'has_photo' : ''),
      };
    }
    return safe;
  });

  // Calculate global summary counters
  let activeCount = 0;
  let disabledCount = 0;
  let votedCount = 0;
  for (const v of memoryStore.voters) {
    if (v.status === 'disabled') disabledCount++;
    else activeCount++;
    if (v.hasVoted || v.votingStatus === 'Voted' || v.voting_status === 'voted') votedCount++;
  }

  res.json({
    success: true,
    voters: formattedVoters,
    data: formattedVoters,
    total: totalFiltered,
    totalVoters: memoryStore.voters.length,
    page: pageNum,
    limit: limitNum,
    totalPages,
    counts: {
      total: memoryStore.voters.length,
      active: activeCount,
      disabled: disabledCount,
      voted: votedCount,
      pending: Math.max(0, memoryStore.voters.length - votedCount),
    },
  });
});

app.get('/api/voters/:id', (req, res) => {
  const id = req.params.id;
  const voter = memoryStore.voters.find((v) => v.id === id || v.voterId === id || v.email?.toLowerCase() === id.toLowerCase());
  if (voter) {
    const safeVoter = sanitizeVoterForClient(voter);
    res.json({ success: true, voter: safeVoter, data: safeVoter });
  } else {
    res.status(404).json({ success: false, message: 'Voter not found.' });
  }
});

// Batch Voters Registration Endpoint (Strictly enforces ordinary voter registration schedule)
app.post('/api/voters/batch', async (req, res) => {
  try {
    const callerSession = getSessionFromRequest(req);
    if (!callerSession || (callerSession.role !== 'admin' && callerSession.role !== 'staff')) {
      return res.status(401).json({
        success: false,
        error: 'Authorized Administrator or Office Staff authentication is required to register voters.',
        message: 'Authorized Administrator or Office Staff authentication is required to register voters.',
      });
    }
    if (
      callerSession.role === 'admin' &&
      String((callerSession.user as any)?.role || 'admin').toLowerCase() === 'observer'
    ) {
      return res.status(403).json({
        success: false,
        error: 'Observer accounts do not have permission to register voters.',
        message: 'Observer accounts do not have permission to register voters.',
      });
    }

    const activeElection = resolveCandidateElectionRecord();
    if (!isRegisteredVotersMode(activeElection?.votingAuthMode || 'registered_voters')) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }

    const regSettings = getRegistrationSettingsRecord(memoryStore);
    if (!regSettings.staffRegistrationEnabled) {
      return res.status(403).json({
        success: false,
        error: 'Staff-Assisted Voter Registration is currently disabled by the Super Administrator.',
        message: 'Staff-Assisted Voter Registration is currently disabled by the Super Administrator.',
      });
    }

    const windowCheck = isVoterRegistrationWindowOpenBackend();
    if (!windowCheck.open) {
      return res.status(403).json({
        success: false,
        error: windowCheck.reason || 'Ordinary voter registration window is currently closed.',
        message: windowCheck.reason || 'Ordinary voter registration window is currently closed.',
      });
    }

    const { voters, staffId } = req.body || {};
    const rawVotersList = Array.isArray(voters) ? voters : [];

    if (rawVotersList.length === 0) {
      return res.status(400).json({ success: false, message: 'No voter records supplied for batch import.' });
    }

    for (const item of rawVotersList) {
      const requestedSource = String(item?.registrationSource || item?.registration_source || '').trim().toUpperCase();
      if (requestedSource === SERVER_CANDIDATE_REG_SOURCE || item?.isCandidateVoter || item?.linkedCandidateId) {
        return res.status(403).json({
          success: false,
          error: 'Privileged candidate registration flags cannot be supplied via ordinary voter batch registration.',
          message: 'Privileged candidate registration flags cannot be supplied via ordinary voter batch registration.',
        });
      }
    }

    const windowState = isElectionVotingActiveNow(activeElection);
    const processedVoters: any[] = [];
    const pinPairs: Array<{ voter: any; plainPin: string }> = [];
    const existingCodesForElection = collectExistingVotingAccessCodes(
      memoryStore.voters,
      String(activeElection?.id || 'elec-default')
    );

    for (const item of rawVotersList) {
      const sanitized = sanitizeForUppercaseStorage(item);
      const name = (sanitized.fullName || sanitized.name || '').trim();
      const assignedVoterId =
        sanitized.voterId &&
        !memoryStore.voters.some((v) => v?.voterId?.toUpperCase() === String(sanitized.voterId).toUpperCase())
          ? String(sanitized.voterId).trim()
          : generateUniqueVoterIdServer(name, [...memoryStore.voters, ...processedVoters]);

      const rawPinCandidate = String(sanitized.voterPin || sanitized.pin || '').trim();
      const plainPin = isValidGovVotingPinInput(rawPinCandidate)
        ? formatGovVotingCode(rawPinCandidate, 'VOTING_PIN')
        : generateUniqueVotingAccessCode(existingCodesForElection);
      const nowIso = sanitized.registeredAt || new Date().toISOString();
      const statusVal = sanitized.status || 'registered';
      const credentialsActive = statusVal !== 'pending_approval' && statusVal !== 'disabled' && windowState.active;

      const { pin: _p, voterPin: _vp, ...cleanFields } = sanitized;
      const newVoter: any = {
        ...cleanFields,
        id: cleanFields.id || `voter-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        voterId: assignedVoterId,
        electionId: cleanFields.electionId || String(activeElection?.id || 'elec-default'),
        status: statusVal,
        hasVoted: Boolean(cleanFields.hasVoted),
        registeredAt: nowIso,
        registrationSource: 'BATCH_IMPORT',
        registration_source: 'BATCH_IMPORT',
        pinHash: hashPassword(plainPin),
        registrationPinCiphertext: encryptPinForRetry(plainPin),
        credentialsActive,
        credentialStatus: credentialsActive ? 'active' : 'inactive',
        credentialType: 'VOTING_PIN',
        credentialGeneratedAt: nowIso,
        credentialActivatedAt: credentialsActive ? nowIso : null,
        registrationSmsStatus: 'pending',
        registrationSmsAttempts: 0,
      };

      if (newVoter.phone) {
        newVoter.phone = formatNigerianPhoneServer(newVoter.phone);
        newVoter.phoneNumber = newVoter.phone;
      }

      processedVoters.push(newVoter);
      pinPairs.push({ voter: newVoter, plainPin });
    }

    memoryStore.voters.push(...processedVoters);
    await persistBatchVotersToSupabase(processedVoters);

    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    for (const pair of pinPairs) {
      await recordCredentialAuditLog({
        memoryStore,
        actorName: 'Batch Registration Officer',
        actorRole: 'Staff',
        action: 'VOTER_CREDENTIAL_GENERATED',
        details: `Generated unique Voter ID (${pair.voter.voterId}) and hashed G-VOX Voting Access Code during batch registration (SMS awaiting Administrator dispatch).`,
        voterId: pair.voter.voterId,
        electionId: pair.voter.electionId,
        ipAddress: clientIp,
        broadcastDataChange,
      });
    }

    // Increment staff registration count if staffId is provided
    if (staffId && memoryStore.staff) {
      const staffMember = memoryStore.staff.find((s) => s.id === staffId || s.staffId === staffId);
      if (staffMember) {
        staffMember.registeredCount = (staffMember.registeredCount || 0) + processedVoters.length;
        await persistToSupabase('staff', staffMember.id, staffMember);
      }
    }

    const safeVoters = processedVoters.map((v) => sanitizeVoterForClient(v));
    broadcastDataChange('voters_batch_created', {
      count: safeVoters.length,
      voters: safeVoters,
    });
    res.json({
      success: true,
      count: safeVoters.length,
      voters: safeVoters,
      message: `Successfully processed and persisted ${safeVoters.length} voter records. SMS credentials queued for Administrator dispatch.`,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Voting Access Code Regeneration & Update Endpoints (PATCH/POST/PUT)
const handleVoterPinUpdate = async (req: express.Request, res: express.Response) => {
  try {
    const callerSession = getSessionFromRequest(req);
    if (!callerSession || callerSession.role !== 'admin') {
      return res.status(401).json({
        success: false,
        message: 'Administrator authentication is required to regenerate voter credentials.',
      });
    }
    if (String((callerSession.user as any)?.role || 'admin').toLowerCase() === 'observer') {
      return res.status(403).json({
        success: false,
        message: 'Observer accounts cannot regenerate voter credentials.',
      });
    }

    const id = req.params.id;
    const { pin, pinHash } = req.body || {};
    const idx = memoryStore.voters.findIndex((v) => v.id === id || v.voterId === id);

    if (idx >= 0) {
      const voter = memoryStore.voters[idx];
      const voterElection = findElectionForVoter(memoryStore, voter) || resolveCandidateElectionRecord();
      if (!isRegisteredVotersMode(voterElection?.votingAuthMode || 'registered_voters')) {
        return res.status(403).json({
          success: false,
          code: 'INACTIVE_REGISTRATION_WORKFLOW',
          error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
          message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        });
      }
      const requested = String(pin || '').trim();
      const updatedPin = isValidGovVotingPinInput(requested)
        ? formatGovVotingCode(requested, 'VOTING_PIN')
        : generateUniqueVotingAccessCodeForElection(
            memoryStore.voters.filter((x: any) => x.id !== voter.id && x.voterId !== voter.voterId),
            voter.electionId
          );
      const updatedHash = pinHash || hashPassword(updatedPin);

      delete voter.pin;
      delete voter.voterPin;
      voter.pinHash = updatedHash;
      voter.registrationPinCiphertext = encryptPinForRetry(updatedPin);
      voter.credentialType = 'VOTING_PIN';
      voter.credentialGeneratedAt = new Date().toISOString();
      voter.registrationSmsStatus = 'pending';
      voter.registrationSmsSentAt = undefined;
      voter.registrationSmsDeliveredAt = undefined;
      voter.registrationSmsError = undefined;
      voter.registrationSmsProviderMessageId = undefined;
      await persistToSupabase('voters', voter.id, voter);

      const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
      const actorName = (callerSession.user as any)?.name || (callerSession.user as any)?.username || 'Administrator';
      const actorRoleLabel = String((callerSession.user as any)?.role || '').toLowerCase() === 'super_admin' ? 'Super Admin' : 'Admin';
      await recordCredentialAuditLog({
        memoryStore,
        actorName,
        actorRole: actorRoleLabel,
        action: 'VOTER_CREDENTIAL_GENERATED',
        details: `Regenerated G-VOX Voting Access Code for voter ${voter.voterId} (stored securely hashed; queued for Administrator SMS dispatch).`,
        voterId: voter.voterId,
        electionId: voter.electionId,
        ipAddress: clientIp,
        broadcastDataChange,
      });

      const safeVoter = sanitizeVoterForClient(voter);
      broadcastDataChange('voter_updated', { voter: safeVoter });

      res.json({
        success: true,
        voter: safeVoter,
        smsStatus: 'pending',
        message: 'Voter Voters Code regenerated securely and queued for Administrator SMS dispatch.',
      });
    } else {
      res.status(404).json({ success: false, message: 'Voter record not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

app.patch('/api/voters/:id/pin', handleVoterPinUpdate);
app.post('/api/voters/:id/pin', handleVoterPinUpdate);
app.put('/api/voters/:id/pin', handleVoterPinUpdate);

app.post('/api/voters', async (req, res) => {
  try {
    const rawData = req.body || {};

    // Strictly reject spoofed privileged candidate registration source on ordinary voter registration endpoint
    const requestedSource = String(rawData.registrationSource || rawData.registration_source || '')
      .trim()
      .toUpperCase();
    if (
      requestedSource === SERVER_CANDIDATE_REG_SOURCE ||
      rawData.isCandidateVoter ||
      rawData.linkedCandidateId
    ) {
      return res.status(403).json({
        success: false,
        error: 'Privileged candidate registration source cannot be invoked on ordinary voter registration endpoints.',
        message: 'Privileged candidate registration source cannot be invoked on ordinary voter registration endpoints.',
      });
    }

    // Enforce Staff-Assisted Registration channel toggle & caller authorization server-side
    const callerSession = getSessionFromRequest(req);
    if (!callerSession || (callerSession.role !== 'admin' && callerSession.role !== 'staff')) {
      return res.status(401).json({
        success: false,
        error: 'Authorized Administrator or Office Staff authentication is required to register voters at the office.',
        message: 'Authorized Administrator or Office Staff authentication is required to register voters at the office.',
      });
    }

    let verifiedStaffOfficer: any = null;
    if (callerSession.role === 'staff') {
      const staffUserId = String((callerSession.user as any)?.id || (callerSession.user as any)?.staffId || '');
      verifiedStaffOfficer = (memoryStore.staff || []).find(
        (s: any) => s && (s.id === staffUserId || s.staffId === staffUserId)
      );
      if (!verifiedStaffOfficer || verifiedStaffOfficer.status === 'disabled') {
        return res.status(403).json({
          success: false,
          error: 'Your staff account is inactive or unauthorized for office voter registration.',
          message: 'Your staff account is inactive or unauthorized for office voter registration.',
        });
      }
    } else {
      const adminRole = String((callerSession.user as any)?.role || 'admin').toLowerCase();
      if (adminRole === 'observer') {
        return res.status(403).json({
          success: false,
          error: 'Observer accounts do not have permission to register voters.',
          message: 'Observer accounts do not have permission to register voters.',
        });
      }
    }

    const regSettings = getRegistrationSettingsRecord(memoryStore);
    if (!regSettings.staffRegistrationEnabled) {
      return res.status(403).json({
        success: false,
        error: 'Staff-Assisted Voter Registration is currently disabled by the Super Administrator.',
        message: 'Staff-Assisted Voter Registration is currently disabled by the Super Administrator.',
      });
    }

    const activeElectionFallback = resolveCandidateElectionRecord();
    const requestedElectionId = String(rawData.electionId || activeElectionFallback?.id || 'elec-default').trim();
    const targetElection =
      (memoryStore.elections || []).find(
        (e: any) => e && (e.id === requestedElectionId || e._id === requestedElectionId)
      ) || activeElectionFallback;

    if (!targetElection) {
      return res.status(404).json({
        success: false,
        error: 'Selected election not found.',
        message: 'Selected election not found.',
      });
    }

    if (!isRegisteredVotersMode(targetElection.votingAuthMode || 'registered_voters')) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }

    if (
      verifiedStaffOfficer?.assignedElectionId &&
      String(verifiedStaffOfficer.assignedElectionId) !== String(targetElection.id)
    ) {
      return res.status(403).json({
        success: false,
        error: 'Staff authorization denied: you are not assigned to register voters for this election.',
        message: 'Staff authorization denied: you are not assigned to register voters for this election.',
      });
    }

    // Strictly enforce ordinary voter registration schedule server-side for the target election
    const windowCheck = isVoterRegistrationWindowOpenBackend(targetElection);
    if (!windowCheck.open) {
      return res.status(403).json({
        success: false,
        error: windowCheck.reason || 'Voter registration window is currently closed according to the election schedule.',
        message: windowCheck.reason || 'Voter registration window is currently closed according to the election schedule.',
      });
    }

    // Validate minimum age 18 whenever dateOfBirth is provided
    if (rawData.dateOfBirth) {
      const dobCheck = computeAgeYearsServer(String(rawData.dateOfBirth));
      if (!dobCheck.valid || dobCheck.age < 18) {
        return res.status(400).json({
          success: false,
          error: 'Voter must be at least 18 years old with a valid Date of Birth.',
          message: 'Voter must be at least 18 years old with a valid Date of Birth.',
        });
      }
    }

    const rawIdempotencyKey = String(
      rawData.idempotencyKey || rawData.registrationIdempotencyKey || req.get('X-Idempotency-Key') || ''
    ).trim();

    if (rawIdempotencyKey) {
      const existingByKey = memoryStore.voters.find(
        (v: any) => v?.registrationIdempotencyKey && v.registrationIdempotencyKey === rawIdempotencyKey
      );
      if (existingByKey) {
        const safeExisting = sanitizeVoterForClient(existingByKey);
        return res.json({
          success: true,
          duplicatePrevented: true,
          voter: safeExisting,
          data: safeExisting,
          smsStatus: normalizeRegistrationSmsStatus(existingByKey.registrationSmsStatus),
          credentialsActive: Boolean(existingByKey.credentialsActive),
          registrationReceiptRef: existingByKey.registrationReceiptRef,
        });
      }
      if (!acquireRegistrationIdempotencyLock(rawIdempotencyKey)) {
        return res.status(409).json({
          success: false,
          error: 'Registration request is already being processed. Please wait.',
          message: 'Registration request is already being processed. Please wait.',
        });
      }
    }

    try {
      const resolvedElectionId = String(targetElection.id || requestedElectionId);
      const inTargetElection = (v: any) =>
        Boolean(v) && (!v.electionId || v.electionId === resolvedElectionId);

      const voterId = (rawData.voterId || '').trim();
      const email = (rawData.email || '').trim().toLowerCase();
      const rawPhone = (rawData.phoneNumber || rawData.phone || '').trim();
      const formattedPhone = rawPhone ? formatNigerianPhoneServer(rawPhone) : '';

      // 1. Check for duplicate Voter ID
      if (voterId) {
        const duplicateId = memoryStore.voters.some(
          (v) => v && v.voterId && v.voterId.trim().toLowerCase() === voterId.toLowerCase()
        );
        if (duplicateId) {
          return res.status(400).json({
            success: false,
            error: 'Voter ID already exists in the system.',
            message: 'Voter ID already exists in the system.',
          });
        }
      }

      // 2. Check for duplicate email address within election scope
      if (email) {
        const duplicateEmail = memoryStore.voters.some(
          (v) => inTargetElection(v) && v.email && v.email.trim().toLowerCase() === email
        );
        if (duplicateEmail) {
          return res.status(400).json({
            success: false,
            error: 'A voter with this email address is already registered for this election.',
            message: 'A voter with this email address is already registered for this election.',
          });
        }
      }

      // 3. Check for duplicate phone number within election scope
      if (formattedPhone && formattedPhone !== 'N/A') {
        const duplicatePhone = memoryStore.voters.some((v) => {
          if (!inTargetElection(v)) return false;
          const p = v?.phoneNumber || v?.phone;
          return p && formatNigerianPhoneServer(p) === formattedPhone;
        });
        if (duplicatePhone) {
          return res.status(400).json({
            success: false,
            error: 'A voter with this phone number is already registered for this election.',
            message: 'A voter with this phone number is already registered for this election.',
          });
        }
      }

      const data = sanitizeForUppercaseStorage(rawData);
      const assignedFullName = (data.fullName || data.name || rawData.fullName || rawData.name || '').trim();
      let assignedVoterId = (voterId || '').trim();
      if (
        !assignedVoterId ||
        memoryStore.voters.some((v) => v?.voterId?.toUpperCase() === assignedVoterId.toUpperCase())
      ) {
        assignedVoterId = generateUniqueVoterIdServer(assignedFullName, memoryStore.voters);
      }

      const suppliedPin = String(data.voterPin || data.pin || '').trim();
      const effectivePin = isValidGovVotingPinInput(suppliedPin)
        ? formatGovVotingCode(suppliedPin, 'VOTING_PIN')
        : generateUniqueVotingAccessCodeForElection(memoryStore.voters, resolvedElectionId);
      const pinHash = hashPassword(effectivePin);
      const registrationPinCiphertext = encryptPinForRetry(effectivePin);

      const passportPhoto = data.voterPassportPhoto || data.passportPhoto || data.photo || data.facialPhotoUrl || rawData.voterPassportPhoto || rawData.passportPhoto || rawData.photo || '';
      const dateOfBirth = data.dateOfBirth ? new Date(data.dateOfBirth).toISOString() : null;
      const registrationDate = data.registrationDate ? new Date(data.registrationDate).toISOString() : new Date().toISOString();
      const registrationOfficer =
        verifiedStaffOfficer?.name ||
        (callerSession.user as any)?.name ||
        (data.registrationOfficer || data.registeredByStaffName || data.staffName || 'Registration Officer').toString();
      const activationWindow = isElectionVotingActiveNow(targetElection);
      const voterStatus = data.status || 'registered';
      const credentialsActive =
        voterStatus !== 'pending_approval' && voterStatus !== 'disabled' && voterStatus !== 'suspended' && activationWindow.active;
      const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
      const registrationReceiptRef = `REG-OFF-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

      const newVoter: any = {
        // Supabase voter fields:
        electionId: resolvedElectionId,
        voterId: assignedVoterId,
        fullName: assignedFullName,
        voterPassportPhoto: passportPhoto,
        registrationDate: registrationDate,
        registrationOfficer: registrationOfficer,
        gender: data.gender || 'Not Specified',
        dateOfBirth: dateOfBirth,
        phoneNumber: formattedPhone || rawPhone,
        email: email,
        constituency: data.constituency || data.department || '',
        department: data.department || data.constituency || 'General Electoral Roll',
        address: data.address || '',
        passportPhoto: passportPhoto,
        cameraDeviceUsed: (data.cameraDeviceUsed || data.cameraType || 'Device Camera').toString(),

        pinHash,
        registrationPinCiphertext,
        credentialsActive,
        credentialStatus: credentialsActive ? 'active' : 'inactive',
        credentialType: 'VOTING_PIN',
        registrationReceiptRef,
        credentialGeneratedAt: registrationDate,
        credentialActivatedAt: credentialsActive ? registrationDate : null,
        registrationIdempotencyKey: rawIdempotencyKey || undefined,
        registrationSmsStatus: 'pending',
        registrationSmsAttempts: 0,

        lastAuthenticationMethod: 'pin',
        lastVerificationTime: data.lastVerificationTime ? new Date(data.lastVerificationTime) : new Date(),
        verificationAttempts: Number(data.verificationAttempts || 0),

        hasVoted: false,
        votedAt: null,
        status: voterStatus,
        registrationSource: 'STAFF_DESK',
        registration_source: 'STAFF_DESK',
        isCandidateVoter: false,

        // Compatibility fields:
        cameraType: (data.cameraDeviceUsed || data.cameraType || 'Device Camera').toString(),
        id: data.id || `voter-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        name: assignedFullName,
        phone: formattedPhone || rawPhone,
        photo: passportPhoto,
        registeredAt: registrationDate,
        votingStatus: 'Not Voted',
        voting_status: 'not_voted',
        registeredByStaffId: verifiedStaffOfficer?.id || (callerSession.user as any)?.id || data.staffId || data.registeredByStaffId,
        registeredByStaffName: registrationOfficer,
      };

      memoryStore.voters.unshift(newVoter);
      await persistToSupabase('voters', newVoter.id, newVoter);

      // Update staff officer's counter if registered by staff
      if (verifiedStaffOfficer) {
        verifiedStaffOfficer.registeredCount = (verifiedStaffOfficer.registeredCount || 0) + 1;
        await persistToSupabase('staff', verifiedStaffOfficer.id, verifiedStaffOfficer).catch(() => false);
      }

      // Add Audit Logs (Registration + Credential Generation)
      const auditLog = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: newVoter.registeredByStaffName || 'Registration Officer',
        actorRole: callerSession.role === 'admin' ? 'Admin' : 'Staff',
        action: 'VOTER_REGISTRATION',
        details: `Office registration completed (${registrationReceiptRef}) for ${newVoter.fullName} (${newVoter.voterId}) in "${targetElection.title}" with camera photograph and hashed G-VOX Voting Access Code.`,
        ipAddress: clientIp,
        timestamp: new Date().toISOString(),
        type: 'voter',
        status: 'SUCCESS',
      };
      memoryStore.auditLogs.unshift(auditLog);
      await persistToSupabase('audit_logs', auditLog.id, auditLog);

      await recordCredentialAuditLog({
        memoryStore,
        actorName: newVoter.registeredByStaffName || 'Registration Officer',
        actorRole: callerSession.role === 'admin' ? 'Admin' : 'Staff',
        action: 'VOTER_CREDENTIAL_GENERATED',
        details: `Assigned unique Voter ID (${newVoter.voterId}) and hashed G-VOX Voting Access Code for ${newVoter.fullName} (${registrationReceiptRef}). Credentials active: ${credentialsActive}.`,
        voterId: newVoter.voterId,
        electionId: newVoter.electionId,
        ipAddress: clientIp,
        broadcastDataChange,
      });

      const safeVoter = sanitizeVoterForClient(newVoter);
      broadcastDataChange('voter_created', { voter: safeVoter });
      res.json({
        success: true,
        voter: safeVoter,
        data: safeVoter,
        registrationReceiptRef,
        smsStatus: newVoter.registrationSmsStatus || 'pending',
        credentialsActive,
      });
    } finally {
      if (rawIdempotencyKey) releaseRegistrationIdempotencyLock(rawIdempotencyKey);
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/voters/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const updates = sanitizeForUppercaseStorage(req.body);
    const idx = memoryStore.voters.findIndex((v) => v.id === id || v.voterId === id);
    if (idx >= 0) {
      const existingVoter = memoryStore.voters[idx];
      // Security PIN is readonly and strictly immutable once registered: cannot be edited
      delete updates.pin;
      delete updates.voterPin;
      delete updates.pinHash;
      delete updates.registrationPinCiphertext;
      if (updates.phone) {
        updates.phone = formatNigerianPhoneServer(updates.phone);
      }
      const photoToPersist = req.body.passportPhoto || req.body.photo || updates.passportPhoto || updates.photo || existingVoter.passportPhoto || existingVoter.photo;
      if (photoToPersist) {
        updates.passportPhoto = photoToPersist;
        updates.photo = photoToPersist;
      }
      memoryStore.voters[idx] = { ...existingVoter, ...updates };
      const canonicalId = memoryStore.voters[idx].id || id;
      await persistToSupabase('voters', canonicalId, memoryStore.voters[idx]);
      const safeVoter = sanitizeVoterForClient(memoryStore.voters[idx]);
      broadcastDataChange('voter_updated', { voter: safeVoter });
      res.json({ success: true, voter: safeVoter, data: safeVoter });
    } else {
      res.status(404).json({ success: false, message: 'Voter not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.patch('/api/voters/:id/status', async (req, res) => {
  try {
    const id = req.params.id;
    const { status } = req.body;
    const idx = memoryStore.voters.findIndex((v) => v.id === id || v.voterId === id);
    if (idx >= 0) {
      const voter = memoryStore.voters[idx];
      const nextStatus = status || (voter.status === 'registered' ? 'disabled' : 'registered');
      voter.status = nextStatus;

      const elec = findElectionForVoter(memoryStore, voter);
      const windowState = isElectionVotingActiveNow(elec);
      if (nextStatus === 'disabled' || nextStatus === 'suspended' || nextStatus === 'pending_approval') {
        voter.credentialsActive = false;
        voter.credentialStatus = nextStatus === 'pending_approval' ? 'inactive' : 'disabled';
      } else if (!voter.hasVoted && windowState.active) {
        voter.credentialsActive = true;
        voter.credentialStatus = 'active';
        voter.credentialActivatedAt = new Date().toISOString();
      } else if (!voter.hasVoted) {
        voter.credentialsActive = false;
        voter.credentialStatus = 'inactive';
      }

      const canonicalId = voter.id || id;
      await persistToSupabase('voters', canonicalId, voter);
      const safeVoter = sanitizeVoterForClient(voter);
      broadcastDataChange('voter_status_changed', {
        id: canonicalId,
        status: voter.status,
        credentialsActive: voter.credentialsActive,
        credentialStatus: voter.credentialStatus,
      });
      broadcastDataChange('voter_updated', { voter: safeVoter });
      res.json({ success: true, voter: safeVoter });
    } else {
      res.status(404).json({ success: false, message: 'Voter not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/voters/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const target = memoryStore.voters.find((v) => v.id === id || v.voterId === id);
    if (target) {
      const canonicalId = target.id || id;
      memoryStore.voters = memoryStore.voters.filter((v) => v.id !== canonicalId && v.voterId !== id);
      await deleteFromSupabase('voters', canonicalId);
      broadcastDataChange('voter_deleted', { id: canonicalId });
      res.json({ success: true, message: 'Voter deleted.' });
    } else {
      res.status(404).json({ success: false, message: 'Voter not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

    // Voter Biometric Enrollment and Accreditation Endpoint
app.post('/api/voters/:id/biometrics', async (req, res) => {
  try {
    const id = req.params.id;
    const { biometricType, credentialId, facialPhotoUrl, enrolledBy } = req.body || {};
    const idx = memoryStore.voters.findIndex((v) => v.id === id || v.voterId === id);

    if (idx >= 0) {
      const existing = memoryStore.voters[idx];
      const updatedVoter = {
        ...existing,
        biometricEnrolled: true,
        biometricType: biometricType || 'fingerprint',
        fingerprintEnrolled: biometricType === 'fingerprint' || biometricType === 'both' ? true : existing.fingerprintEnrolled,
        fingerprintCredentialId: credentialId || existing.fingerprintCredentialId,
        facialVerificationRequired: biometricType === 'facial' || biometricType === 'both' ? true : existing.facialVerificationRequired,
        facialPhotoUrl: facialPhotoUrl || existing.facialPhotoUrl,
        lastBiometricVerifiedAt: new Date().toISOString(),
      };

      memoryStore.voters[idx] = updatedVoter;
      await persistToSupabase('voters', updatedVoter.id, updatedVoter);
      broadcastDataChange('voter_updated', { voter: updatedVoter });

      // Add audit log
      const auditLog = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: enrolledBy || 'Accreditation Officer',
        actorRole: 'Staff',
        action: 'BIOMETRIC_ENROLLED',
        details: `Biometric credentials enrolled for voter ${updatedVoter.name} (${updatedVoter.voterId}). Method: ${biometricType}. Impersonation protection active.`,
        ipAddress: (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1',
        timestamp: new Date().toISOString(),
        type: 'voter',
        status: 'SUCCESS',
      };
      memoryStore.auditLogs.unshift(auditLog);
      await persistToSupabase('audit_logs', auditLog.id, auditLog);
      broadcastDataChange('audit_log_created', { log: auditLog });

      res.json({
        success: true,
        message: 'Voter biometric credentials enrolled and persisted successfully.',
        voter: updatedVoter,
      });
    } else {
      res.status(404).json({ success: false, message: 'Voter record not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Professional Voter Photo Capture & Biometric Template Storage Endpoint
// Saves Voter ID, Full Name, Passport Photo, Capture Date, Capture Time, Device Info, Officer ID, and 128-D Face Embedding
const handleVoterPhotoCaptureSave = async (req: express.Request, res: express.Response) => {
  try {
    const {
      voterId,
      fullName,
      passportPhoto,
      captureDate,
      captureTime,
      deviceInformation,
      registrationOfficerId,
      faceTemplate,
      faceEmbedding,
      qualityValidation,
    } = req.body || {};

    const targetVoterId = (voterId || req.params.id || '').trim();
    const targetFullName = (fullName || '').trim();
    const effectivePhoto = passportPhoto || '';
    const effectiveCaptureDate = captureDate || new Date().toISOString().split('T')[0];
    const effectiveCaptureTime = captureTime || new Date().toTimeString().split(' ')[0];
    const effectiveDeviceInfo = (deviceInformation || 'HD WebRTC Camera 720p').toString();
    const effectiveOfficerId = (registrationOfficerId || 'OFFICER-SYS').toString();
    const effectiveFaceTemplate = (faceTemplate || `BIO-FCE-128D-${Date.now()}`).toString();
    const effectiveFaceEmbedding = Array.isArray(faceEmbedding) ? faceEmbedding : [];

    if (!effectivePhoto) {
      return res.status(400).json({
        success: false,
        error: 'Passport photograph data is required.',
        message: 'Passport photograph data is required.',
      });
    }

    // Archival record for Supabase table 'voter_photo_records'
    const photoRecord = {
      id: `vphoto-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      voterId: targetVoterId,
      fullName: targetFullName,
      passportPhoto: effectivePhoto,
      captureDate: effectiveCaptureDate,
      captureTime: effectiveCaptureTime,
      deviceInformation: effectiveDeviceInfo,
      registrationOfficerId: effectiveOfficerId,
      createdAt: new Date().toISOString(),
    };

    await persistToSupabase('voter_photo_records', photoRecord.id, photoRecord);

    // If matching voter already exists in database, update voter profile
    let updatedVoter: any = null;
    if (targetVoterId) {
      const idx = memoryStore.voters.findIndex(
        (v: any) =>
          v &&
          (v.id === targetVoterId ||
            (v.voterId && v.voterId.toUpperCase() === targetVoterId.toUpperCase()))
      );

      if (idx >= 0) {
        const existing = memoryStore.voters[idx];
        updatedVoter = {
          ...existing,
          passportPhoto: effectivePhoto,
          photo: effectivePhoto,
          facialPhotoUrl: effectivePhoto,
          captureDate: effectiveCaptureDate,
          captureTime: effectiveCaptureTime,
          deviceInformation: effectiveDeviceInfo,
          cameraDeviceUsed: effectiveDeviceInfo,
          cameraType: effectiveDeviceInfo,
          registrationOfficerId: effectiveOfficerId,
        };

        memoryStore.voters[idx] = updatedVoter;
        await persistToSupabase('voters', updatedVoter.id, updatedVoter);
        broadcastDataChange('voter_updated', { voter: updatedVoter });
      }
    }

    // Add Audit Log
    const auditLog = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      actorName: effectiveOfficerId,
      actorRole: 'Registration Officer',
      action: 'VOTER_PHOTO_CAPTURE',
      details: `Live camera passport photo captured for ${targetFullName || targetVoterId}. Officer: ${effectiveOfficerId}. Device: ${effectiveDeviceInfo}.`,
      ipAddress: (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1',
      timestamp: new Date().toISOString(),
      type: 'voter',
      status: 'SUCCESS',
    };
    memoryStore.auditLogs.unshift(auditLog);
    await persistToSupabase('audit_logs', auditLog.id, auditLog);
    broadcastDataChange('audit_log_created', { log: auditLog });

    return res.json({
      success: true,
      message: 'Voter passport photograph saved successfully to database.',
      photoRecord,
      voter: updatedVoter,
    });
  } catch (error: any) {
    console.error('Error saving voter photo capture:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

app.post('/api/voter-photo-capture', handleVoterPhotoCaptureSave);
app.post('/api/voters/photo-capture', handleVoterPhotoCaptureSave);
app.post('/api/voters/:id/photo-capture', handleVoterPhotoCaptureSave);
app.post('/api/voters/:id/photo', handleVoterPhotoCaptureSave);
app.put('/api/voters/:id/photo', handleVoterPhotoCaptureSave);

// In-memory cache for generated Voter Accreditation PDF documents
const voterPdfStore = new Map<string, { buffer: Buffer; filename: string; contentType: string; createdAt: number }>();

app.post('/api/voters/:id/pdf', (req, res) => {
  try {
    const rawId = req.params.id;
    const { pdfBase64, filename } = req.body || {};
    if (!pdfBase64) {
      return res.status(400).json({ success: false, message: 'pdfBase64 is required' });
    }
    const cleanBase64 = pdfBase64.replace(/^data:application\/pdf;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    const safeFilename = filename || `VOTER_ACCREDITATION_${rawId}.pdf`;
    const record = { buffer, filename: safeFilename, contentType: 'application/pdf', createdAt: Date.now() };

    voterPdfStore.set(rawId, record);
    voterPdfStore.set(rawId.toUpperCase(), record);
    voterPdfStore.set(rawId.toLowerCase(), record);

    return res.json({
      success: true,
      filename: safeFilename,
      url: `/api/voters/${encodeURIComponent(rawId)}/pdf`,
      sizeBytes: buffer.length,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/voters/:id/pdf', (req, res) => {
  const rawId = req.params.id;
  const record =
    voterPdfStore.get(rawId) ||
    voterPdfStore.get(rawId.toUpperCase()) ||
    voterPdfStore.get(rawId.toLowerCase());
  if (!record) {
    return res
      .status(404)
      .send('Voter Accreditation PDF not found or has expired. Please re-generate from the Voter Directory.');
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${record.filename}"`);
  res.setHeader('Content-Length', record.buffer.length);
  return res.send(record.buffer);
});

// Votes Endpoints
app.get('/api/votes', (_req, res) => {
  res.json({ success: true, votes: memoryStore.votes, data: memoryStore.votes });
});

app.post('/api/votes', async (req, res) => {
  try {
    const data = req.body;
    let voterId = data?.voterId;
    let selections: Record<string, string> = data?.selections;
    const electionId = data?.electionId;
    const receiptId = data?.receiptId;
    const checkout = data?.checkout;
    const biometricData = data?.biometricData;
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';

    // If an array of vote objects was sent
    if (Array.isArray(data)) {
      if (data.length > 0 && !voterId) {
        voterId = data[0].voterId;
      }
      selections = {};
      data.forEach((v) => {
        if (v.positionId && (v.candidateId || v.aspirantId)) {
          selections[v.positionId] = v.candidateId || v.aspirantId;
        }
      });
    } else if (data?.positionId && (data?.candidateId || data?.aspirantId)) {
      // Single vote payload
      if (!selections) {
        selections = { [data.positionId]: data.candidateId || data.aspirantId };
      }
    }

    if (!selections || typeof selections !== 'object') {
      return res.status(400).json({ success: false, message: 'Invalid candidate selections format.' });
    }

    // Check if there are contested positions requiring selection
    const activePositions = (memoryStore.positions || []).filter((p: any) => p.status !== 'inactive');
    const contested = activePositions.filter((pos: any) => {
      const pCands = (memoryStore.candidates || []).filter(
        (c: any) => (c.positionId === pos.id || c.position_id === pos.id) && c.status !== 'rejected' && c.status !== 'disqualified'
      );
      return pCands.length > 1;
    });

    if (contested.length > 0 && Object.keys(selections).length === 0) {
      return res.status(400).json({ success: false, message: 'No candidate selections provided for contested positions.' });
    }

    const targetElection =
      (memoryStore.elections || []).find(
        (e: any) => e && (e.id === electionId || e._id === electionId)
      ) ||
      (memoryStore.elections || []).find((e: any) => e && e.status === 'active') ||
      (memoryStore.elections || [])[0];
    const votingWindowCheck = isElectionVotingActiveNow(targetElection);
    if (!votingWindowCheck.active) {
      return res.status(403).json({
        success: false,
        code: 'VOTING_WINDOW_CLOSED',
        error: votingWindowCheck.reason,
        message: votingWindowCheck.reason,
      });
    }
    const effectiveVotingMode = targetElection?.votingAuthMode || 'registered_voters';
    const session = getSessionFromRequest(req);

    if (isScratchCardMode(effectiveVotingMode)) {
      const sessionUser = session?.user as any;
      if (
        !session ||
        session.role !== 'voter' ||
        sessionUser?.authType !== 'scratch_card' ||
        !sessionUser?.scratchCardId
      ) {
        return res.status(401).json({
          success: false,
          message: 'Valid scratch card verification session is required to cast a vote in this election.',
        });
      }

      const targetElectionId = targetElection?.id || targetElection?._id || electionId;
      if (targetElectionId && sessionUser.electionId !== targetElectionId) {
        return res.status(403).json({
          success: false,
          message: 'Your scratch card session is not valid for this election.',
        });
      }

      const result = await executeAtomicScratchCardVoteTransaction(
        {
          scratchCardId: sessionUser.scratchCardId,
          selections,
          electionId: targetElectionId,
          receiptId,
          ipAddress: clientIp,
        },
        memoryStore
      );

      if (!result.success) {
        const alreadyUsed = /already been used|already in progress|revoked/i.test(result.message || '');
        if (alreadyUsed) {
          const dupScLog = {
            id: `log-dupsc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            actorName: `Scratch Card (${sessionUser.maskedSerial || 'GVOX••••'})`,
            actorRole: 'Voter',
            action: 'DUPLICATE_VOTE_BLOCKED',
            details: `Blocked duplicate scratch card ballot submission attempt.`,
            electionId: targetElectionId,
            ipAddress: clientIp,
            timestamp: new Date().toISOString(),
            type: 'security' as const,
          };
          memoryStore.auditLogs.unshift(dupScLog);
          persistToSupabase('audit_logs', dupScLog.id, dupScLog).catch(() => {});
          broadcastDataChange('situation_room_event', {
            eventType: 'DUPLICATE_VOTE_BLOCKED',
            electionId: targetElectionId,
          });
        }
        return res.status(alreadyUsed ? 409 : 400).json({
          success: false,
          message: result.message,
          error: result.message,
        });
      }

      sessionUser.hasVoted = true;
      sessionUser.votingStatus = 'Voted';
      sessionUser.voting_status = 'voted';

      // Broadcast vote updates without leaking scratchCardId or card identity alongside selections
      broadcastDataChange('vote_cast', {
        receiptId: result.receiptId,
        timestamp: result.timestamp,
        count: result.votes?.length || 0,
        votes: result.votes || [],
        checkout: result.checkout || null,
        authType: 'scratch_card',
      });
      broadcastDataChange('scratch_card_updated', {
        electionId: targetElectionId,
        cardId: sessionUser.scratchCardId,
        status: 'USED',
        usedAt: result.timestamp,
      });
      broadcastDataChange('data_changed', { type: 'VOTE_SUBMITTED', receiptId: result.receiptId });
      const scBallotEventId = String(result.receiptId || `sc-vote-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      const scLivePatch = buildSituationRoomLivePatch(
        memoryStore,
        getActiveVoterSessionsCount,
        targetElectionId,
        scBallotEventId
      );
      broadcastDataChange('situation_room_event', {
        eventType: 'CAST_VOTE',
        ballotEventId: scBallotEventId,
        electionId: targetElectionId,
        livePatch: scLivePatch,
      });

      return res.json({
        success: true,
        message: 'Your vote has been recorded successfully.',
        receiptId: result.receiptId,
        timestamp: result.timestamp,
        votes: result.votes,
        checkout: result.checkout,
        data: result.votes,
        authType: 'scratch_card',
      });
    }

    // Registered Voters Mode (Option B)
    if (session?.user && (session.user as any).authType === 'scratch_card') {
      return res.status(403).json({
        success: false,
        message: 'Scratch card voting is disabled for this election. Please authenticate as a registered voter.',
      });
    }

    if (!voterId) {
      return res.status(400).json({ success: false, message: 'Voter ID is required to record ballot.' });
    }

    // Execute atomic transaction in Supabase & memoryStore
    const result = await executeAtomicVoteTransaction(
      {
        voterId,
        selections,
        electionId,
        receiptId,
        checkout,
        biometricData,
        ipAddress: clientIp,
      },
      memoryStore
    );

    if (!result.success) {
      if (/already voted|duplicate/i.test(result.message || '')) {
        const dupVoteLog = {
          id: `log-dupv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          actorName: `Voter (${voterId})`,
          actorRole: 'Voter',
          action: 'DUPLICATE_VOTE_BLOCKED',
          details: `Blocked duplicate ballot submission for voter ${voterId}.`,
          voterId,
          electionId: targetElection?.id || targetElection?._id || electionId || '',
          ipAddress: clientIp,
          timestamp: new Date().toISOString(),
          type: 'security' as const,
        };
        memoryStore.auditLogs.unshift(dupVoteLog);
        persistToSupabase('audit_logs', dupVoteLog.id, dupVoteLog).catch(() => {});
        broadcastDataChange('situation_room_event', {
          eventType: 'DUPLICATE_VOTE_BLOCKED',
          electionId: targetElection?.id || targetElection?._id || electionId || '',
        });
      }
      return res.status(400).json({
        success: false,
        message: result.message,
        error: result.message,
      });
    }

    // Real-time broadcast to all connected dashboards, voter portals, and report screens
    broadcastDataChange('vote_cast', {
      receiptId: result.receiptId,
      voterId: result.voter?.voterId || voterId,
      timestamp: result.timestamp,
      count: result.votes?.length || 0,
      votes: result.votes || [],
      checkout: result.checkout || null,
    });
    broadcastDataChange('voter_status_changed', {
      id: result.voter?.id || voterId,
      voterId: result.voter?.voterId,
      votingStatus: 'Voted',
      voting_status: 'voted',
      hasVoted: true,
    });
    broadcastDataChange('data_changed', { type: 'VOTE_SUBMITTED', receiptId: result.receiptId });
    const resolvedElecId = targetElection?.id || targetElection?._id || electionId || '';
    const ballotEventId = String(result.receiptId || `vote-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const livePatch = buildSituationRoomLivePatch(
      memoryStore,
      getActiveVoterSessionsCount,
      resolvedElecId,
      ballotEventId
    );
    broadcastDataChange('situation_room_event', {
      eventType: 'CAST_VOTE',
      ballotEventId,
      electionId: resolvedElecId,
      livePatch,
    });

    return res.json({
      success: true,
      message: 'Your vote has been recorded successfully.',
      receiptId: result.receiptId,
      timestamp: result.timestamp,
      voter: result.voter,
      votes: result.votes,
      checkout: result.checkout,
      data: result.votes,
    });
  } catch (error: any) {
    console.error('API /api/votes fatal error:', error);
    res.status(500).json({ success: false, error: error.message, message: 'Voting transaction failed.' });
  }
});

// Checkouts Endpoints
app.get('/api/checkouts', (_req, res) => {
  res.json({ success: true, checkouts: memoryStore.checkouts, data: memoryStore.checkouts });
});

app.post('/api/checkouts', async (req, res) => {
  try {
    const data = req.body;
    const newCheckout = {
      ...data,
      id: data.id || `chk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: data.timestamp || new Date().toISOString(),
    };

    memoryStore.checkouts.push(newCheckout);
    await persistToSupabase('checkouts', newCheckout.id, newCheckout);
    broadcastDataChange('checkout_created', { checkout: newCheckout });
    res.json({ success: true, checkout: newCheckout, data: newCheckout });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Audit Logs Endpoints
app.get('/api/audit-logs', (_req, res) => {
  res.json({ success: true, auditLogs: memoryStore.auditLogs, data: memoryStore.auditLogs });
});

// Dedicated Biometric Logs Endpoint (Biometrics removed)
app.get('/api/biometric-logs', async (_req, res) => {
  res.json({ success: true, logs: [], data: [] });
});

app.post('/api/audit-logs', async (req, res) => {
  try {
    const requestedId = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    const logId = requestedId || `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    // Protect existing immutable audit trail records from overwrite
    if (memoryStore.auditLogs.some((existing) => existing.id === logId)) {
      return res.status(409).json({
        success: false,
        error: 'Audit log record already exists and cannot be overwritten.',
      });
    }

    const log = {
      ...req.body,
      id: logId,
      timestamp: req.body?.timestamp || new Date().toISOString(),
    };
    memoryStore.auditLogs.unshift(log);
    await persistToSupabase('audit_logs', log.id, log);
    broadcastDataChange('audit_log_created', { log });
    res.json({ success: true, log, data: log });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

const handleProtectedClearAuditLogs = async (req: express.Request, res: express.Response) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  try {
    await clearSupabaseTable('audit_logs');

    // Permanently clear memory store
    memoryStore.auditLogs = [];

    broadcastDataChange('audit_logs_cleared', {});
    res.json({
      success: true,
      message: 'All audit logs have been cleared successfully.',
      detail: 'The audit trail is now empty. All previous security activity records have been permanently removed.',
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Unable to clear audit logs. Please try again.' });
  }
};

app.delete('/api/audit-logs', handleProtectedClearAuditLogs);
app.delete('/api/audit_logs', handleProtectedClearAuditLogs);

// Reset Demo / DB Endpoints (Super Admin only)
app.post('/api/db/reset', async (req, res) => {
  const session = requireSuperAdminSession(req, res);
  if (!session) return;
  try {
    memoryStore.elections = [
      {
        ...JSON.parse(JSON.stringify(DEFAULT_ELECTION)),
        startDate: null,
        endDate: null,
        voterRegistrationStartDate: null,
        voterRegistrationEndDate: null,
        status: 'draft',
      },
    ];
    memoryStore.admins = [JSON.parse(JSON.stringify(DEFAULT_ADMIN))];
    memoryStore.staff = JSON.parse(JSON.stringify(DEFAULT_STAFF));
    memoryStore.positions = JSON.parse(JSON.stringify(DEFAULT_POSITIONS));
    memoryStore.candidates = JSON.parse(JSON.stringify(DEFAULT_CANDIDATES));
    memoryStore.voters = JSON.parse(JSON.stringify(DEFAULT_VOTERS));
    memoryStore.votes = [];
    memoryStore.checkouts = [];
    memoryStore.auditLogs = JSON.parse(JSON.stringify(DEFAULT_AUDIT_LOGS));

    await setElectionLifecycleDeletedState(memoryStore, false);
    await syncMemoryToSupabase(memoryStore);
    broadcastDataChange('db_reset', {});
    res.json({ success: true, message: 'Database reset to default data complete.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/reset-demo', async (req, res) => {
  const session = requireSuperAdminSession(req, res);
  if (!session) return;
  try {
    memoryStore.elections = [
      {
        ...JSON.parse(JSON.stringify(DEFAULT_ELECTION)),
        startDate: null,
        endDate: null,
        voterRegistrationStartDate: null,
        voterRegistrationEndDate: null,
        status: 'draft',
      },
    ];
    memoryStore.admins = [JSON.parse(JSON.stringify(DEFAULT_ADMIN))];
    memoryStore.staff = JSON.parse(JSON.stringify(DEFAULT_STAFF));
    memoryStore.positions = JSON.parse(JSON.stringify(DEFAULT_POSITIONS));
    memoryStore.candidates = JSON.parse(JSON.stringify(DEFAULT_CANDIDATES));
    memoryStore.voters = JSON.parse(JSON.stringify(DEFAULT_VOTERS));
    memoryStore.votes = [];
    memoryStore.checkouts = [];
    memoryStore.auditLogs = JSON.parse(JSON.stringify(DEFAULT_AUDIT_LOGS));

    await setElectionLifecycleDeletedState(memoryStore, false);
    await syncMemoryToSupabase(memoryStore);
    broadcastDataChange('db_reset', {});
    res.json({ success: true, message: 'Reset to default data complete.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =========================================================================
// HERO BANNER MANAGEMENT SYSTEM (Shared Homepage & Live Results Banners)
// =========================================================================

const BANNER_MEDIA_DIR = path.resolve(process.cwd(), '.gvox_media', 'banners');

function ensureBannerMediaDir() {
  try {
    if (!fs.existsSync(BANNER_MEDIA_DIR)) {
      fs.mkdirSync(BANNER_MEDIA_DIR, { recursive: true });
    }
  } catch {
    // Non-fatal in read-only serverless filesystems; memory + Supabase remain authoritative
  }
}

function isBannerCurrentlyScheduled(banner: any, nowMs: number = Date.now()): boolean {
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

function getSortedHeroBanners(onlyActive: boolean): any[] {
  const nowMs = Date.now();
  const list = Array.isArray(memoryStore.heroBanners) ? memoryStore.heroBanners : [];
  return [...list]
    .filter((b) => (!onlyActive ? Boolean(b) : isBannerCurrentlyScheduled(b, nowMs)))
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
}

function requireAdminSession(req: express.Request, res: express.Response): CachedSession | null {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.substring(7).trim() : '';
  if (!token) {
    res.status(401).json({
      success: false,
      message: 'Authentication required. Please log in as an Administrator.',
    });
    return null;
  }

  const session = sessionCache.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (session) sessionCache.delete(token);
    res.status(401).json({
      success: false,
      message: 'Your administrator session has expired. Please sign in again.',
    });
    return null;
  }

  if (session.role !== 'admin') {
    res.status(403).json({
      success: false,
      message: 'Forbidden: Only authorized Administrators may manage hero banners.',
    });
    return null;
  }

  return session;
}

function isSafeBannerImageUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (trimmed.startsWith('/banners/') || trimmed.startsWith('/api/banners/media/')) {
    return !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeBannerDestination(raw: unknown): { valid: boolean; value: string } {
  if (raw === undefined || raw === null || raw === '') return { valid: true, value: '' };
  if (typeof raw !== 'string') return { valid: false, value: '' };
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: '' };
  if (trimmed.length > 512) return { valid: false, value: '' };
  if (['cast-vote', 'results', 'how-it-works', 'dashboard'].includes(trimmed)) {
    return { valid: true, value: trimmed };
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.includes('..')) {
    return { valid: true, value: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return { valid: true, value: parsed.toString() };
    }
  } catch {
    // fallthrough
  }
  return { valid: false, value: '' };
}

function validateImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function parseOptionalIsoDate(raw: unknown): { valid: boolean; iso: string | null } {
  if (raw === undefined || raw === null || raw === '') {
    return { valid: true, iso: null };
  }
  if (typeof raw !== 'string') {
    return { valid: false, iso: null };
  }
  const date = new Date(raw.trim());
  if (Number.isNaN(date.getTime())) {
    return { valid: false, iso: null };
  }
  return { valid: true, iso: date.toISOString() };
}

async function markHeroBannersInitializedInSupabase() {
  try {
    await persistToSupabase('system_meta', 'hero_banners_init', {
      id: 'hero_banners_init',
      initialized: true,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Non-fatal
  }
}

async function recordBannerAuditLog(session: CachedSession, action: string, details: string) {
  const actorName = session.user?.name || session.user?.username || 'Administrator';
  const log = {
    id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    actorName,
    actorRole: 'Admin',
    action,
    details,
    timestamp: new Date().toISOString(),
    type: 'election',
  };
  memoryStore.auditLogs.unshift(log);
  await persistToSupabase('audit_logs', log.id, log);
  broadcastDataChange('audit_log_created', { log });
}

// Public active banners endpoint (consumed by Homepage & Live Results heroes)
app.get('/api/banners/active', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const active = getSortedHeroBanners(true);
  res.json({ success: true, banners: active });
});

// Serve uploaded banner media safely
app.get('/api/banners/media/:filename', async (req, res) => {
  const rawName = String(req.params.filename || '').trim();
  if (!/^[a-zA-Z0-9_-]+\.(webp|jpg|jpeg|png)$/.test(rawName)) {
    return res.status(400).send('Invalid media filename.');
  }

  let media = memoryStore.bannerMedia.get(rawName);

  if (!media) {
    const candidatePath = path.resolve(BANNER_MEDIA_DIR, rawName);
    if (candidatePath.startsWith(BANNER_MEDIA_DIR + path.sep) && fs.existsSync(candidatePath)) {
      const ext = path.extname(rawName).toLowerCase();
      const contentType =
        ext === '.webp' ? 'image/webp' : ext === '.png' ? 'image/png' : 'image/jpeg';
      const buffer = fs.readFileSync(candidatePath);
      media = {
        buffer,
        contentType,
        sizeBytes: buffer.length,
        createdAt: new Date().toISOString(),
      };
      memoryStore.bannerMedia.set(rawName, media);
    }
  }

  if (!media) {
    try {
      const doc = await getFromSupabase('banner_media', rawName);
      if (doc && doc.dataBase64) {
        const buffer = Buffer.from(doc.dataBase64, 'base64');
        media = {
          buffer,
          contentType: doc.contentType || 'image/webp',
          sizeBytes: buffer.length,
          createdAt: doc.createdAt || new Date().toISOString(),
        };
        memoryStore.bannerMedia.set(rawName, media);
      }
    } catch {
      // ignore lookup error
    }
  }

  if (!media) {
    return res.status(404).send('Banner image not found.');
  }

  res.setHeader('Content-Type', media.contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('Content-Length', String(media.buffer.length));
  return res.send(media.buffer);
});

// Admin-only: List ALL banners (active, inactive, scheduled, expired)
app.get('/api/banners', (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;
  res.setHeader('Cache-Control', 'private, no-cache');
  const all = getSortedHeroBanners(false);
  return res.json({ success: true, banners: all });
});

// Admin-only: Upload banner image safely (JPEG / PNG / WebP, verified magic bytes, <= 2.5MB)
app.post('/api/banners/upload', async (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;

  try {
    const { imageBase64, mimeType } = req.body || {};
    if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
      return res.status(400).json({ success: false, message: 'No banner image data provided.' });
    }

    let resolvedMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : '';
    let base64Payload = imageBase64.trim();

    const dataUriMatch = base64Payload.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
    if (dataUriMatch) {
      resolvedMime = dataUriMatch[1].toLowerCase();
      base64Payload = dataUriMatch[2];
    }

    if (resolvedMime === 'image/jpg') resolvedMime = 'image/jpeg';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(resolvedMime)) {
      return res.status(400).json({
        success: false,
        message: 'Unsupported image format. Only JPEG, PNG, and WebP images are permitted.',
      });
    }

    const buffer = Buffer.from(base64Payload, 'base64');
    if (buffer.length < 32 || buffer.length > 2.5 * 1024 * 1024) {
      return res.status(400).json({
        success: false,
        message: 'Banner image must be between 32 bytes and 2.5 MB after optimization.',
      });
    }

    if (!validateImageMagicBytes(buffer, resolvedMime)) {
      return res.status(400).json({
        success: false,
        message: 'Uploaded file signature does not match the declared image type.',
      });
    }

    const ext = resolvedMime === 'image/webp' ? 'webp' : resolvedMime === 'image/png' ? 'png' : 'jpg';
    const filename = `banner-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const createdAt = new Date().toISOString();

    ensureBannerMediaDir();
    const diskPath = path.resolve(BANNER_MEDIA_DIR, filename);
    if (diskPath.startsWith(BANNER_MEDIA_DIR + path.sep)) {
      try {
        fs.writeFileSync(diskPath, buffer);
      } catch {
        // Ignore read-only FS error in serverless runtime
      }
    }

    memoryStore.bannerMedia.set(filename, {
      buffer,
      contentType: resolvedMime,
      sizeBytes: buffer.length,
      createdAt,
    });

    await persistToSupabase('banner_media', filename, {
      id: filename,
      contentType: resolvedMime,
      sizeBytes: buffer.length,
      dataBase64: buffer.toString('base64'),
      createdAt,
    });

    return res.json({
      success: true,
      imageUrl: `/api/banners/media/${filename}`,
      mimeType: resolvedMime,
      sizeBytes: buffer.length,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error?.message || 'Banner image upload failed.' });
  }
});

// Admin-only: Create a new hero banner
app.post('/api/banners', async (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;

  try {
    const body = req.body || {};
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    if (!isSafeBannerImageUrl(imageUrl)) {
      return res.status(400).json({
        success: false,
        message: 'A valid banner image must be uploaded before publishing.',
      });
    }

    const destCheck = sanitizeBannerDestination(body.buttonDestination);
    if (!destCheck.valid) {
      return res.status(400).json({
        success: false,
        message: 'Invalid CTA destination URL or route.',
      });
    }

    const startParsed = parseOptionalIsoDate(body.startAt);
    const expiresParsed = parseOptionalIsoDate(body.expiresAt);
    if (!startParsed.valid || !expiresParsed.valid) {
      return res.status(400).json({
        success: false,
        message: 'Invalid schedule start or expiration timestamp.',
      });
    }
    if (
      startParsed.iso &&
      expiresParsed.iso &&
      new Date(expiresParsed.iso).getTime() <= new Date(startParsed.iso).getTime()
    ) {
      return res.status(400).json({
        success: false,
        message: 'Banner expiration time must be later than its scheduled start time.',
      });
    }

    const rawDuration = Number(body.displayDurationSeconds);
    const displayDurationSeconds = Number.isFinite(rawDuration)
      ? Math.min(60, Math.max(3, Math.round(rawDuration)))
      : 6;

    const currentMaxOrder = (memoryStore.heroBanners || []).reduce(
      (max, b) => Math.max(max, Number(b.displayOrder ?? 0)),
      -1
    );
    const requestedOrder = Number(body.displayOrder);
    const displayOrder = Number.isFinite(requestedOrder) && requestedOrder >= 0
      ? Math.round(requestedOrder)
      : currentMaxOrder + 1;

    const overlayStrength =
      body.overlayStrength === 'soft' || body.overlayStrength === 'rich'
        ? body.overlayStrength
        : 'medium';

    const nowIso = new Date().toISOString();
    const createdBanner = {
      id: `banner-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      title: typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '',
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 320) : '',
      imageUrl,
      imageMimeType: typeof body.imageMimeType === 'string' ? body.imageMimeType : undefined,
      imageSizeBytes: Number.isFinite(Number(body.imageSizeBytes)) ? Number(body.imageSizeBytes) : undefined,
      buttonLabel: typeof body.buttonLabel === 'string' ? body.buttonLabel.trim().slice(0, 48) : '',
      buttonDestination: destCheck.value,
      displayDurationSeconds,
      displayOrder,
      isActive: body.isActive !== false,
      startAt: startParsed.iso,
      expiresAt: expiresParsed.iso,
      overlayStrength,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: session.user?.name || session.user?.username || 'Administrator',
    };

    memoryStore.heroBanners.push(createdBanner);
    memoryStore.heroBanners.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

    await persistToSupabase('hero_banners', createdBanner.id, createdBanner);
    await markHeroBannersInitializedInSupabase();
    await recordBannerAuditLog(
      session,
      'HERO_BANNER_CREATED',
      `Published hero banner "${createdBanner.title || createdBanner.id}" (Order #${createdBanner.displayOrder + 1}, ${createdBanner.displayDurationSeconds}s).`
    );

    broadcastDataChange('banner_created', { banner: createdBanner });
    return res.json({ success: true, banner: createdBanner });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error?.message || 'Failed to create banner.' });
  }
});

// Admin-only: Reorder banners sequentially (placed BEFORE /:id routes)
app.patch('/api/banners/reorder', async (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;

  try {
    const orderedIds = req.body?.orderedIds;
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return res.status(400).json({ success: false, message: 'orderedIds array is required.' });
    }

    const orderMap = new Map<string, number>();
    orderedIds.forEach((id: unknown, index: number) => {
      if (typeof id === 'string' && !orderMap.has(id)) {
        orderMap.set(id, index);
      }
    });

    const nowIso = new Date().toISOString();
    let nextTail = orderMap.size;

    memoryStore.heroBanners = (memoryStore.heroBanners || []).map((banner) => {
      const assigned = orderMap.has(banner.id) ? orderMap.get(banner.id)! : nextTail++;
      return {
        ...banner,
        displayOrder: assigned,
        updatedAt: nowIso,
      };
    });

    memoryStore.heroBanners.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

    await Promise.all(
      memoryStore.heroBanners.map((b) => persistToSupabase('hero_banners', b.id, b))
    );
    await markHeroBannersInitializedInSupabase();
    await recordBannerAuditLog(
      session,
      'HERO_BANNERS_REORDERED',
      `Updated hero banner display order (${memoryStore.heroBanners.length} banners).`
    );

    broadcastDataChange('banner_reordered', { orderedIds });
    return res.json({ success: true, banners: getSortedHeroBanners(false) });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error?.message || 'Failed to reorder banners.' });
  }
});

// Admin-only: Toggle or update banner activation status
app.patch('/api/banners/:id/status', async (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;

  try {
    const id = req.params.id;
    const idx = (memoryStore.heroBanners || []).findIndex((b) => b.id === id);
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Hero banner not found.' });
    }

    const current = memoryStore.heroBanners[idx];
    const nextActive =
      typeof req.body?.isActive === 'boolean' ? req.body.isActive : !current.isActive;

    const updated = {
      ...current,
      isActive: nextActive,
      updatedAt: new Date().toISOString(),
    };
    memoryStore.heroBanners[idx] = updated;

    await persistToSupabase('hero_banners', updated.id, updated);
    await markHeroBannersInitializedInSupabase();
    await recordBannerAuditLog(
      session,
      'HERO_BANNER_STATUS_CHANGED',
      `${nextActive ? 'Activated' : 'Deactivated'} hero banner "${updated.title || updated.id}".`
    );

    broadcastDataChange('banner_updated', { banner: updated });
    return res.json({ success: true, banner: updated });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error?.message || 'Failed to update banner status.' });
  }
});

// Admin-only: Update an existing hero banner
app.put('/api/banners/:id', async (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;

  try {
    const id = req.params.id;
    const idx = (memoryStore.heroBanners || []).findIndex((b) => b.id === id);
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Hero banner not found.' });
    }

    const current = memoryStore.heroBanners[idx];
    const body = req.body || {};

    const nextImageUrl =
      body.imageUrl !== undefined ? String(body.imageUrl).trim() : current.imageUrl;
    if (!isSafeBannerImageUrl(nextImageUrl)) {
      return res.status(400).json({ success: false, message: 'Invalid banner image URL.' });
    }

    const destCheck = sanitizeBannerDestination(
      body.buttonDestination !== undefined ? body.buttonDestination : current.buttonDestination
    );
    if (!destCheck.valid) {
      return res.status(400).json({ success: false, message: 'Invalid CTA destination URL or route.' });
    }

    const startParsed =
      body.startAt !== undefined
        ? parseOptionalIsoDate(body.startAt)
        : { valid: true, iso: current.startAt ?? null };
    const expiresParsed =
      body.expiresAt !== undefined
        ? parseOptionalIsoDate(body.expiresAt)
        : { valid: true, iso: current.expiresAt ?? null };

    if (!startParsed.valid || !expiresParsed.valid) {
      return res.status(400).json({ success: false, message: 'Invalid schedule timestamp.' });
    }

    if (
      startParsed.iso &&
      expiresParsed.iso &&
      new Date(expiresParsed.iso).getTime() <= new Date(startParsed.iso).getTime()
    ) {
      return res.status(400).json({
        success: false,
        message: 'Banner expiration time must be later than its scheduled start time.',
      });
    }

    const rawDuration =
      body.displayDurationSeconds !== undefined
        ? Number(body.displayDurationSeconds)
        : Number(current.displayDurationSeconds);
    const displayDurationSeconds = Number.isFinite(rawDuration)
      ? Math.min(60, Math.max(3, Math.round(rawDuration)))
      : 6;

    const rawOrder =
      body.displayOrder !== undefined ? Number(body.displayOrder) : Number(current.displayOrder);
    const displayOrder =
      Number.isFinite(rawOrder) && rawOrder >= 0 ? Math.round(rawOrder) : current.displayOrder ?? 0;

    const overlayStrength =
      body.overlayStrength === 'soft' || body.overlayStrength === 'rich' || body.overlayStrength === 'medium'
        ? body.overlayStrength
        : current.overlayStrength || 'medium';

    const updated = {
      ...current,
      title:
        body.title !== undefined
          ? String(body.title).trim().slice(0, 140)
          : current.title || '',
      description:
        body.description !== undefined
          ? String(body.description).trim().slice(0, 320)
          : current.description || '',
      imageUrl: nextImageUrl,
      imageMimeType:
        body.imageMimeType !== undefined ? body.imageMimeType : current.imageMimeType,
      imageSizeBytes:
        body.imageSizeBytes !== undefined ? body.imageSizeBytes : current.imageSizeBytes,
      buttonLabel:
        body.buttonLabel !== undefined
          ? String(body.buttonLabel).trim().slice(0, 48)
          : current.buttonLabel || '',
      buttonDestination: destCheck.value,
      displayDurationSeconds,
      displayOrder,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : current.isActive,
      startAt: startParsed.iso,
      expiresAt: expiresParsed.iso,
      overlayStrength,
      updatedAt: new Date().toISOString(),
    };

    memoryStore.heroBanners[idx] = updated;
    memoryStore.heroBanners.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

    await persistToSupabase('hero_banners', updated.id, updated);
    await markHeroBannersInitializedInSupabase();
    await recordBannerAuditLog(
      session,
      'HERO_BANNER_UPDATED',
      `Updated hero banner "${updated.title || updated.id}".`
    );

    broadcastDataChange('banner_updated', { banner: updated });
    return res.json({ success: true, banner: updated });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error?.message || 'Failed to update banner.' });
  }
});

// Admin-only: Delete a hero banner
app.delete('/api/banners/:id', async (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;

  try {
    const id = req.params.id;
    const target = (memoryStore.heroBanners || []).find((b) => b.id === id);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Hero banner not found.' });
    }

    memoryStore.heroBanners = (memoryStore.heroBanners || [])
      .filter((b) => b.id !== id)
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      .map((b, idx) => ({ ...b, displayOrder: idx }));

    await deleteFromSupabase('hero_banners', id);
    await markHeroBannersInitializedInSupabase();
    await Promise.all(
      memoryStore.heroBanners.map((b) => persistToSupabase('hero_banners', b.id, b))
    );

    await recordBannerAuditLog(
      session,
      'HERO_BANNER_DELETED',
      `Deleted hero banner "${target.title || target.id}".`
    );

    broadcastDataChange('banner_deleted', { id });
    return res.json({ success: true, message: 'Hero banner removed.', banners: getSortedHeroBanners(false) });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error?.message || 'Failed to delete banner.' });
  }
});

// ============================================================================
// CANDIDATE REGISTRATION PDF DELIVERY ENDPOINTS
// ============================================================================

const CANDIDATE_PDF_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes short-lived access
const MAX_CANDIDATE_PDF_BYTES = 12 * 1024 * 1024; // 12 MB safety ceiling

function requireCandidateAdminAuth(req: express.Request, res: express.Response): CachedSession | null {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.substring(7).trim() : '';
  if (!token) {
    res.status(401).json({
      success: false,
      message: 'Authentication required. Please log in as an Admin or Super Admin.',
    });
    return null;
  }

  const session = sessionCache.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (session) sessionCache.delete(token);
    res.status(401).json({
      success: false,
      message: 'Your administrator session has expired. Please sign in again.',
    });
    return null;
  }

  if (session.role !== 'admin') {
    res.status(403).json({
      success: false,
      message: 'Forbidden: Only authorized Administrators or Super Administrators can access candidate registration controls.',
    });
    return null;
  }

  const adminId = String(session.user?.id || session.userId || '');
  const adminEmail = String(session.user?.email || '').toLowerCase();
  const adminRecord = memoryStore.admins.find(
    (a) =>
      (adminId && String(a.id) === adminId) ||
      (adminEmail && String(a.email || '').toLowerCase() === adminEmail)
  );

  if (adminRecord) {
    if (adminRecord.status === 'disabled') {
      res.status(403).json({
        success: false,
        message: 'Forbidden: This administrator account is disabled.',
      });
      return null;
    }
    const adminSubRole = String(adminRecord.role || 'admin').toLowerCase();
    if (adminSubRole !== 'admin' && adminSubRole !== 'super_admin') {
      res.status(403).json({
        success: false,
        message: 'Forbidden: Insufficient administrative privileges.',
      });
      return null;
    }
  }

  return session;
}

function findCandidateByIdentifier(rawId: string): any | null {
  const target = String(rawId || '').trim();
  if (!target) return null;
  return (
    memoryStore.candidates.find(
      (c) =>
        String(c.id || '') === target ||
        String(c.candidateNumber || '') === target ||
        String(c.candidate_number || '') === target
    ) || null
  );
}

function isValidEmailFormat(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function normalizeE164PhoneServer(rawPhone: unknown): { valid: boolean; digits: string; e164: string } {
  if (typeof rawPhone !== 'string' || !rawPhone.trim()) {
    return { valid: false, digits: '', e164: '' };
  }
  const formatted = formatNigerianPhoneServer(rawPhone.trim());
  const digits = formatted.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return { valid: false, digits: '', e164: '' };
  }
  return {
    valid: true,
    digits,
    e164: `+${digits}`,
  };
}

function sanitizePdfFilenameServer(rawFilename: unknown, candidateName: string, candidateNumber?: unknown): string {
  if (typeof rawFilename === 'string' && rawFilename.trim()) {
    const cleaned = rawFilename
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/_{2,}/g, '_');
    const safeBase = cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
    return safeBase.slice(0, 120);
  }
  const namePart = String(candidateName || 'Candidate')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Candidate';
  const numPart = candidateNumber ? `_${String(candidateNumber).replace(/[^a-zA-Z0-9_-]/g, '')}` : '';
  return `Candidate_Registration_${namePart}${numPart}.pdf`;
}

function parsePdfBase64Payload(raw: unknown): { valid: boolean; buffer?: Buffer; error?: string } {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { valid: false, error: 'Registration PDF payload is required.' };
  }
  const cleanB64 = raw.trim().replace(/^data:application\/pdf[^,]*,/, '');
  let buffer: Buffer;
  try {
    buffer = Buffer.from(cleanB64, 'base64');
  } catch {
    return { valid: false, error: 'Malformed base64 PDF payload.' };
  }
  if (!buffer || buffer.length < 32) {
    return { valid: false, error: 'Generated PDF file is empty or incomplete.' };
  }
  if (buffer.length > MAX_CANDIDATE_PDF_BYTES) {
    return { valid: false, error: 'Generated PDF exceeds maximum allowed size (12 MB).' };
  }
  if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    return { valid: false, error: 'Invalid PDF document signature.' };
  }
  return { valid: true, buffer };
}

function pruneExpiredCandidatePdfTokens() {
  const now = Date.now();
  for (const [key, entry] of memoryStore.candidatePdfTokens.entries()) {
    if (entry.expiresAt <= now) {
      memoryStore.candidatePdfTokens.delete(key);
    }
  }
  if (memoryStore.candidatePdfTokens.size > 150) {
    const oldestFirst = Array.from(memoryStore.candidatePdfTokens.entries()).sort(
      (a, b) => a[1].expiresAt - b[1].expiresAt
    );
    const removeCount = memoryStore.candidatePdfTokens.size - 150;
    for (let i = 0; i < removeCount; i++) {
      memoryStore.candidatePdfTokens.delete(oldestFirst[i][0]);
    }
  }
}

function issueCandidatePdfAccessToken(
  candidateId: string,
  buffer: Buffer,
  filename: string,
  createdBy: string
): { token: string; expiresAt: number } {
  pruneExpiredCandidatePdfTokens();
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + CANDIDATE_PDF_TOKEN_TTL_MS;
  memoryStore.candidatePdfTokens.set(token, {
    candidateId,
    buffer,
    filename,
    expiresAt,
    createdAt: new Date().toISOString(),
    createdBy,
  });
  return { token, expiresAt };
}

function resolveCandidateElectionTitle(candidate: any): string {
  const matched =
    (candidate?.electionId && memoryStore.elections.find((e) => e.id === candidate.electionId)) ||
    memoryStore.elections.find((e) => e.status === 'active') ||
    memoryStore.elections[0];
  return String(matched?.title || matched?.organization || 'Official Election').trim();
}

async function recordCandidateDeliveryAndAudit(params: {
  session: CachedSession;
  candidate: any;
  channel: 'pdf' | 'print';
  deliveryMode: string;
  recipient: string;
  status: 'completed' | 'sent' | 'opened' | 'failed';
  auditAction: string;
  auditDetails: string;
  errorMessage?: string;
  providerMessageId?: string;
}) {
  const {
    session,
    candidate,
    channel,
    deliveryMode,
    recipient,
    status,
    auditAction,
    auditDetails,
    errorMessage,
    providerMessageId,
  } = params;

  const actorName = session.user?.name || session.user?.username || 'Administrator';
  const actorSubRole = String((session.user as any)?.role || 'admin');
  const nowIso = new Date().toISOString();

  const deliveryRecord = {
    id: `cdel-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    candidateId: String(candidate.id),
    candidateName: String(candidate.name || candidate.full_name || 'Candidate'),
    candidateNumber: candidate.candidateNumber || candidate.candidate_number || '',
    channel,
    deliveryMode,
    recipient,
    status,
    errorMessage: errorMessage || undefined,
    providerMessageId: providerMessageId || undefined,
    initiatedBy: actorName,
    initiatedByRole: actorSubRole,
    timestamp: nowIso,
  };

  if (!Array.isArray(memoryStore.candidateDeliveries)) {
    memoryStore.candidateDeliveries = [];
  }
  memoryStore.candidateDeliveries.unshift(deliveryRecord);
  await persistToSupabase('candidate_deliveries', deliveryRecord.id, deliveryRecord);

  const auditLog = {
    id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    actorName,
    actorRole: 'Admin',
    action: auditAction,
    details: auditDetails,
    timestamp: nowIso,
    type: 'candidate',
  };
  memoryStore.auditLogs.unshift(auditLog);
  await persistToSupabase('audit_logs', auditLog.id, auditLog);

  broadcastDataChange('audit_log_created', { log: auditLog });
  broadcastDataChange('candidate_delivery_logged', { delivery: deliveryRecord });

  return deliveryRecord;
}

// Get Candidate Delivery History & Provider Capabilities (Admin / Super Admin Only)
app.get('/api/candidates/:id/delivery-history', (req, res) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  const candidate = findCandidateByIdentifier(req.params.id);
  if (!candidate) {
    return res.status(404).json({ success: false, message: 'Candidate record not found.' });
  }

  const deliveries = (memoryStore.candidateDeliveries || [])
    .filter((d) => String(d.candidateId) === String(candidate.id))
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 50);

  return res.json({
    success: true,
    deliveries,
  });
});

// Store Temporary Tokenized PDF & Log PDF Download / Print Action (Admin / Super Admin Only)
app.post('/api/candidates/:id/registration-pdf', async (req, res) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  try {
    const candidate = findCandidateByIdentifier(req.params.id);
    if (!candidate) {
      return res.status(404).json({ success: false, message: 'Candidate record not found.' });
    }

    const parsedPdf = parsePdfBase64Payload(req.body?.pdfBase64);
    if (!parsedPdf.valid || !parsedPdf.buffer) {
      return res.status(400).json({ success: false, message: parsedPdf.error || 'Invalid PDF payload.' });
    }

    const candName = String(candidate.name || candidate.full_name || 'Candidate');
    const candNum = candidate.candidateNumber || candidate.candidate_number;
    const filename = sanitizePdfFilenameServer(req.body?.filename, candName, candNum);
    const actorName = session.user?.name || session.user?.username || 'Administrator';

    const { token, expiresAt } = issueCandidatePdfAccessToken(
      String(candidate.id),
      parsedPdf.buffer,
      filename,
      actorName
    );

    const relativeUrl = `/api/candidates/${encodeURIComponent(String(candidate.id))}/registration-pdf?token=${token}`;
    const action = req.body?.action;
    let record: any = null;

    if (action === 'download' || action === 'print') {
      const isPrint = action === 'print';
      record = await recordCandidateDeliveryAndAudit({
        session,
        candidate,
        channel: isPrint ? 'print' : 'pdf',
        deliveryMode: isPrint ? 'print' : 'download',
        recipient: filename,
        status: 'completed',
        auditAction: isPrint ? 'CANDIDATE_REGISTRATION_PDF_PRINTED' : 'CANDIDATE_REGISTRATION_PDF_DOWNLOADED',
        auditDetails: `${isPrint ? 'Printed' : 'Downloaded'} official Candidate Registration Details PDF (${filename}) for "${candName}"${candNum ? ` (#${candNum})` : ''}.`,
      });
    }

    return res.json({
      success: true,
      tokenUrl: relativeUrl,
      expiresAt: new Date(expiresAt).toISOString(),
      record,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: error?.message || 'Failed to prepare registration PDF.',
    });
  }
});

// Serve Candidate Registration PDF (Short-Lived Token OR Authenticated Admin)
app.get('/api/candidates/:id/registration-pdf', (req, res) => {
  pruneExpiredCandidatePdfTokens();
  const candidate = findCandidateByIdentifier(req.params.id);
  if (!candidate) {
    return res.status(404).json({ success: false, message: 'Candidate record not found.' });
  }

  const rawToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  if (rawToken) {
    const stored = memoryStore.candidatePdfTokens.get(rawToken);
    if (!stored || stored.expiresAt <= Date.now()) {
      if (stored) memoryStore.candidatePdfTokens.delete(rawToken);
      return res.status(403).json({
        success: false,
        message: 'This temporary document access link has expired or is invalid.',
      });
    }

    const tokenBuf = Buffer.from(rawToken, 'utf8');
    const matchedKey = Array.from(memoryStore.candidatePdfTokens.keys()).find((k) => {
      const kBuf = Buffer.from(k, 'utf8');
      return kBuf.length === tokenBuf.length && crypto.timingSafeEqual(kBuf, tokenBuf);
    });

    if (!matchedKey || stored.candidateId !== String(candidate.id)) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized temporary document token.',
      });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${stored.filename}"`);
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return res.send(stored.buffer);
  }

  // Fallback: require Admin Bearer session if no short-lived token supplied
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  const matchingEntry = Array.from(memoryStore.candidatePdfTokens.values())
    .filter((item) => item.candidateId === String(candidate.id) && item.expiresAt > Date.now())
    .sort((a, b) => b.expiresAt - a.expiresAt)[0];

  if (!matchingEntry) {
    return res.status(404).json({
      success: false,
      message: 'No recently generated PDF cached for this candidate. Please regenerate from the Admin Dashboard.',
    });
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${matchingEntry.filename}"`);
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  return res.send(matchingEntry.buffer);
});

// =========================================================================
// REGISTRATION SMS NOTIFICATION TRACKING & ADMIN RESEND ENDPOINTS
// =========================================================================
app.get('/api/admin/registration-sms-notifications', (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session || session.role !== 'admin') {
    return res.status(401).json({
      success: false,
      message: 'Administrator authentication is required.',
    });
  }

  const statusFilter = String(req.query.status || 'all').toLowerCase();
  const electionFilter = String(req.query.electionId || '').trim();
  const search = String(req.query.search || '').trim().toLowerCase();

  let list = (memoryStore.voters || []).filter((v: any) => Boolean(v));
  if (electionFilter && electionFilter !== 'all') {
    list = list.filter(
      (v: any) =>
        !v.electionId || v.electionId === 'elec-default' || v.electionId === electionFilter
    );
  }

  const counts = {
    total: list.length,
    submitted: 0,
    sent: 0,
    delivered: 0,
    failed: 0,
    rejected: 0,
    pending: 0,
  };

  for (const v of list) {
    const st = normalizeRegistrationSmsStatus(v.registrationSmsStatus);
    counts[st] = (counts[st] || 0) + 1;
  }

  let filtered = list.filter((v: any) => {
    const st = normalizeRegistrationSmsStatus(v.registrationSmsStatus);
    if (statusFilter !== 'all' && st !== statusFilter) return false;
    if (search) {
      const hay = `${v.fullName || v.name || ''} ${v.voterId || ''} ${v.phoneNumber || v.phone || ''} ${v.constituency || v.department || ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  filtered = filtered
    .sort((a: any, b: any) => new Date(b.registeredAt || 0).getTime() - new Date(a.registeredAt || 0).getTime())
    .map((v: any) => {
      const safe = sanitizeVoterForClient(v);
      const matchedLog = safe.registrationSmsLogId
        ? (memoryStore.smsDeliveryLogs || []).find((l: any) => l?.id === safe.registrationSmsLogId)
        : null;
      return {
        id: safe.id,
        voterId: safe.voterId,
        fullName: safe.fullName || safe.name,
        phone: safe.phoneNumber || safe.phone || '',
        constituency: safe.constituency || safe.department || 'General Electoral Roll',
        electionId: safe.electionId,
        status: safe.status,
        credentialsActive: Boolean(safe.credentialsActive),
        credentialStatus: safe.credentialStatus,
        registrationSmsStatus: safe.registrationSmsStatus,
        registrationSmsSentAt: safe.registrationSmsSentAt,
        registrationSmsDeliveredAt: safe.registrationSmsDeliveredAt,
        registrationSmsAttempts: safe.registrationSmsAttempts || 0,
        registrationSmsError: safe.registrationSmsError || null,
        providerMessageId: matchedLog?.providerMessageId || safe.registrationSmsProviderMessageId || null,
        providerBatchId: matchedLog?.providerBatchId || null,
        providerResponse: matchedLog?.providerResponse || null,
        errorDescription: matchedLog?.errorDescription || safe.registrationSmsError || null,
        registeredAt: safe.registeredAt,
      };
    });

  return res.json({
    success: true,
    counts,
    notifications: filtered,
  });
});

app.post('/api/admin/registration-sms-notifications/:voterRecordId/resend', async (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session || session.role !== 'admin') {
    return res.status(401).json({ success: false, message: 'Administrator authentication is required.' });
  }
  const adminRole = String((session.user as any)?.role || 'admin').toLowerCase();
  if (adminRole === 'observer') {
    return res.status(403).json({
      success: false,
      message: 'Observer accounts cannot trigger registration SMS resends.',
    });
  }

  const targetId = req.params.voterRecordId;
  const voter = (memoryStore.voters || []).find(
    (v: any) => v && (String(v.id) === String(targetId) || String(v.voterId) === String(targetId))
  );
  if (!voter) {
    return res.status(404).json({ success: false, message: 'Voter record not found.' });
  }

  const targetElection = findElectionForVoter(memoryStore, voter) || resolveCandidateElectionRecord();
  if (!isRegisteredVotersMode(targetElection?.votingAuthMode || 'registered_voters')) {
    return res.status(403).json({
      success: false,
      code: 'INACTIVE_REGISTRATION_WORKFLOW',
      error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
    });
  }

  const currentSmsStatus = normalizeRegistrationSmsStatus(voter.registrationSmsStatus);
  const forceRetry = req.query.force === 'true' || req.body?.force === true;
  if (
    currentSmsStatus !== 'failed' &&
    currentSmsStatus !== 'rejected' &&
    currentSmsStatus !== 'pending' &&
    !forceRetry
  ) {
    return res.status(400).json({
      success: false,
      message: `Duplicate SMS prevented: registration notification is already marked as ${currentSmsStatus.toUpperCase()}. Only failed, rejected, or pending deliveries can be resent.`,
    });
  }

  const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
  const actorName = (session.user as any)?.name || (session.user as any)?.username || 'Administrator';
  const actorRoleLabel = adminRole === 'super_admin' ? 'Super Admin' : 'Admin';

  let plainPin = decryptPinForRetry(voter.registrationPinCiphertext);
  if (!plainPin) {
    // Only if no recoverable encrypted credential exists (e.g. legacy voter), mint a fresh G-VOX Voting Access Code and rotate hash
    plainPin = generateUniqueVotingAccessCodeForElection(memoryStore.voters, voter.electionId);
    delete voter.pin;
    delete voter.voterPin;
    voter.pinHash = hashPassword(plainPin);
    voter.registrationPinCiphertext = encryptPinForRetry(plainPin);
    voter.credentialType = 'VOTING_PIN';
    await persistToSupabase('voters', voter.id, voter);
    await recordCredentialAuditLog({
      memoryStore,
      actorName,
      actorRole: actorRoleLabel,
      action: 'VOTER_CREDENTIAL_GENERATED',
      details: `Issued refreshed G-VOX Voting Access Code for ${voter.voterId} during failed SMS recovery (stored securely hashed).`,
      voterId: voter.voterId,
      electionId: voter.electionId,
      ipAddress: clientIp,
      broadcastDataChange,
    });
  }

  const election = findElectionForVoter(memoryStore, voter);
  const dispatchRes = await dispatchVoterRegistrationCredentialsSms({
    voter,
    plainPin,
    election,
    memoryStore,
    actorName,
    actorRole: actorRoleLabel,
    ipAddress: clientIp,
    isResend: true,
    broadcastDataChange,
  });

  const failedOutcome = dispatchRes.status === 'failed' || dispatchRes.status === 'rejected';
  const wasInitialSend = currentSmsStatus === 'pending';
  return res.json({
    success: !failedOutcome,
    status: dispatchRes.status,
    error: dispatchRes.error,
    voter: sanitizeVoterForClient(voter),
    message: failedOutcome
      ? dispatchRes.error || 'Failed to send registration SMS.'
      : `Registration confirmation SMS (${dispatchRes.status}) ${wasInitialSend ? 'sent' : 'resent'} to ${voter.fullName || voter.name} (${voter.voterId}).`,
  });
});

app.post('/api/admin/registration-sms-notifications/send-all-pending', async (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session || session.role !== 'admin') {
    return res.status(401).json({ success: false, message: 'Administrator authentication is required.' });
  }
  const adminRole = String((session.user as any)?.role || 'admin').toLowerCase();
  if (adminRole === 'observer') {
    return res.status(403).json({
      success: false,
      message: 'Observer accounts cannot dispatch registration SMS notifications.',
    });
  }

  const electionId = String(req.body?.electionId || '').trim();
  if (electionId && electionId !== 'all') {
    const requestedElection = (memoryStore.elections || []).find(
      (e: any) => e && (String(e.id) === electionId || String(e._id) === electionId)
    );
    if (requestedElection && !isRegisteredVotersMode(requestedElection.votingAuthMode || 'registered_voters')) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }
  } else {
    const activeElection = resolveCandidateElectionRecord();
    if (activeElection && !isRegisteredVotersMode(activeElection.votingAuthMode || 'registered_voters')) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }
  }

  const pendingVoters = (memoryStore.voters || []).filter((v: any) => {
    if (!v) return false;
    const acctStatus = String(v.status || '').toLowerCase();
    if (acctStatus === 'disabled' || acctStatus === 'pending_approval') return false;
    if (electionId && electionId !== 'all' && v.electionId && v.electionId !== 'elec-default' && v.electionId !== electionId) {
      return false;
    }
    const vElec = findElectionForVoter(memoryStore, v);
    if (vElec && !isRegisteredVotersMode(vElec.votingAuthMode || 'registered_voters')) {
      return false;
    }
    const st = normalizeRegistrationSmsStatus(v.registrationSmsStatus);
    return st === 'pending' && !v.registrationSmsSentAt;
  });

  if (pendingVoters.length === 0) {
    return res.json({
      success: true,
      attempted: 0,
      sent: 0,
      failed: 0,
      message: 'No pending registration SMS notifications awaiting dispatch.',
    });
  }

  const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
  const actorName = (session.user as any)?.name || (session.user as any)?.username || 'Administrator';
  const actorRoleLabel = adminRole === 'super_admin' ? 'Super Admin' : 'Admin';

  let sentCount = 0;
  let failedCount = 0;

  for (const voter of pendingVoters) {
    let plainPin = decryptPinForRetry(voter.registrationPinCiphertext);
    if (!plainPin) {
      plainPin = generateUniqueVotingAccessCodeForElection(memoryStore.voters, voter.electionId);
      delete voter.pin;
      delete voter.voterPin;
      voter.pinHash = hashPassword(plainPin);
      voter.registrationPinCiphertext = encryptPinForRetry(plainPin);
      voter.credentialType = 'VOTING_PIN';
      await persistToSupabase('voters', voter.id, voter);
    }
    const election = findElectionForVoter(memoryStore, voter);
    const dispatchRes = await dispatchVoterRegistrationCredentialsSms({
      voter,
      plainPin,
      election,
      memoryStore,
      actorName,
      actorRole: actorRoleLabel,
      ipAddress: clientIp,
      isResend: false,
      broadcastDataChange,
    });
    if (dispatchRes.status === 'failed' || dispatchRes.status === 'rejected') failedCount++;
    else sentCount++;
  }

  return res.json({
    success: true,
    attempted: pendingVoters.length,
    sent: sentCount,
    failed: failedCount,
    message: `Dispatched ${pendingVoters.length} pending registration SMS notification(s): ${sentCount} sent, ${failedCount} failed.`,
  });
});

app.post('/api/admin/registration-sms-notifications/resend-all-failed', async (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session || session.role !== 'admin') {
    return res.status(401).json({ success: false, message: 'Administrator authentication is required.' });
  }
  const adminRole = String((session.user as any)?.role || 'admin').toLowerCase();
  if (adminRole === 'observer') {
    return res.status(403).json({
      success: false,
      message: 'Observer accounts cannot trigger registration SMS resends.',
    });
  }

  const electionId = String(req.body?.electionId || '').trim();
  if (electionId && electionId !== 'all') {
    const requestedElection = (memoryStore.elections || []).find(
      (e: any) => e && (String(e.id) === electionId || String(e._id) === electionId)
    );
    if (requestedElection && !isRegisteredVotersMode(requestedElection.votingAuthMode || 'registered_voters')) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }
  } else {
    const activeElection = resolveCandidateElectionRecord();
    if (activeElection && !isRegisteredVotersMode(activeElection.votingAuthMode || 'registered_voters')) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }
  }

  const failedVoters = (memoryStore.voters || []).filter((v: any) => {
    if (!v) return false;
    if (electionId && electionId !== 'all' && v.electionId && v.electionId !== 'elec-default' && v.electionId !== electionId) {
      return false;
    }
    const vElec = findElectionForVoter(memoryStore, v);
    if (vElec && !isRegisteredVotersMode(vElec.votingAuthMode || 'registered_voters')) {
      return false;
    }
    const st = normalizeRegistrationSmsStatus(v.registrationSmsStatus);
    return st === 'failed' || st === 'rejected';
  });

  if (failedVoters.length === 0) {
    return res.json({
      success: true,
      attempted: 0,
      sent: 0,
      failed: 0,
      message: 'No failed registration SMS notifications found.',
    });
  }

  const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
  const actorName = (session.user as any)?.name || (session.user as any)?.username || 'Administrator';
  const actorRoleLabel = adminRole === 'super_admin' ? 'Super Admin' : 'Admin';

  let sentCount = 0;
  let failedCount = 0;

  for (const voter of failedVoters) {
    let plainPin = decryptPinForRetry(voter.registrationPinCiphertext);
    if (!plainPin) {
      plainPin = generateUniqueVotingAccessCodeForElection(memoryStore.voters, voter.electionId);
      delete voter.pin;
      delete voter.voterPin;
      voter.pinHash = hashPassword(plainPin);
      voter.registrationPinCiphertext = encryptPinForRetry(plainPin);
      voter.credentialType = 'VOTING_PIN';
      await persistToSupabase('voters', voter.id, voter);
    }
    const election = findElectionForVoter(memoryStore, voter);
    const dispatchRes = await dispatchVoterRegistrationCredentialsSms({
      voter,
      plainPin,
      election,
      memoryStore,
      actorName,
      actorRole: actorRoleLabel,
      ipAddress: clientIp,
      isResend: true,
      broadcastDataChange,
    });
    if (dispatchRes.status === 'failed' || dispatchRes.status === 'rejected') failedCount++;
    else sentCount++;
  }

  return res.json({
    success: true,
    attempted: failedVoters.length,
    sent: sentCount,
    failed: failedCount,
    message: `Processed ${failedVoters.length} failed notification(s): ${sentCount} sent, ${failedCount} failed.`,
  });
});

// Mount Community Delegate Self-Registration & Electoral Team Lead Router
app.use(
  '/api',
  createCommunityDelegateRouter({
    memoryStore,
    getSessionFromRequest,
    createSessionToken,
    revokeSessionsByUserId,
    broadcastDataChange,
    formatNigerianPhoneServer,
    hashPassword,
    generateNextShortVoterIdServer,
    computeAgeYearsServer,
  })
);

// Mount SMS Notification Centre & Bulk Voter Messaging Router
app.use(
  '/api',
  createSmsNotificationCentreRouter({
    memoryStore,
    getSessionFromRequest,
    broadcastDataChange,
    hashPassword,
    verifyPassword,
  })
);

// Mount Scratch Card Voting Management & Authentication Router
app.use(
  '/api',
  createScratchCardRouter({
    memoryStore,
    getSessionFromRequest,
    createSessionToken,
    broadcastDataChange,
    ensureDatabaseHydrated,
  })
);

// Mount Team Lead Scratch Card Allocation, Approval, SMS Distribution & Reporting Router
app.use(
  '/api',
  createTeamLeadScratchCardRouter({
    memoryStore,
    getSessionFromRequest,
    broadcastDataChange,
    ensureDatabaseHydrated,
    formatNigerianPhoneServer,
  })
);

// Mount Central Voter Registration & Credential Management Overview Router
app.use(
  '/api',
  createCredentialManagementRouter({
    memoryStore,
    getSessionFromRequest,
    ensureDatabaseHydrated,
  })
);

// Mount Election Reports, Results & Certificate Management Centre Router
app.use(
  '/api',
  createReportsAndCertificatesRouter({
    memoryStore,
    getSessionFromRequest,
    broadcastDataChange,
    ensureDatabaseHydrated,
  })
);

// Mount Live Election Situation Room Monitoring & Command Centre Router
app.use(
  '/api',
  createSituationRoomRouter({
    memoryStore,
    getSessionFromRequest,
    verifyPassword,
    broadcastDataChange,
    ensureDatabaseHydrated,
    getActiveVoterSessionsCount,
  })
);

// Live Admin Command Centre Summary (Metrics, Smart Tasks, System Status)
app.get('/api/admin/command-summary', async (req, res) => {
  await ensureDatabaseHydrated().catch(() => false);
  const session = getSessionFromRequest(req);
  if (!session || session.role !== 'admin') {
    return res.status(401).json({
      success: false,
      message: 'Administrator authentication is required.',
    });
  }

  try {
    const elections = Array.isArray(memoryStore.elections) ? memoryStore.elections : [];
    const hasConfiguredElection = elections.length > 0;
    const activeElection =
      elections.find((e: any) => e && e.status === 'active') ||
      elections.find((e: any) => e && e.status === 'upcoming') ||
      elections[0] ||
      null;
    const electionId = String(activeElection?.id || activeElection?._id || '');
    const electionTitle = hasConfiguredElection
      ? String(activeElection?.title || activeElection?.electionTitle || 'Official Election')
      : 'No Election Configured';
    const mode = String(activeElection?.votingAuthMode || 'registered_voters').trim();
    const isScratchOnly = mode === 'scratch_card_only';
    const isScratchPhone = mode === 'scratch_card_phone' || mode === 'scratch_card';

    const scopedVoters = hasConfiguredElection
      ? filterRecordsForElection(memoryStore.voters || [], activeElection, elections.length)
      : [];
    const scopedCandidates = hasConfiguredElection
      ? filterRecordsForElection(memoryStore.candidates || [], activeElection, elections.length)
      : [];
    const scopedPositions = hasConfiguredElection
      ? filterRecordsForElection(memoryStore.positions || [], activeElection, elections.length)
      : [];
    const scopedVotes = hasConfiguredElection
      ? filterRecordsForElection(memoryStore.votes || [], activeElection, elections.length)
      : [];

    // 1. Pending Voters Awaiting Approval
    const pendingSelfRegVoters = scopedVoters.filter(
      (v: any) => v && String(v.status || '').toLowerCase() === 'pending_approval'
    );
    const pendingDelegateRows = (Array.isArray(memoryStore.communityDelegates) ? memoryStore.communityDelegates : []).filter(
      (d: any) =>
        d &&
        (!d.electionId || String(d.electionId) === electionId || elections.length <= 1) &&
        String(d.approvalStatus || '').toLowerCase() === 'pending' &&
        !d.voterId
    );
    const pendingScratchRequests = (
      Array.isArray(memoryStore.teamLeadScratchCardRequests) ? memoryStore.teamLeadScratchCardRequests : []
    ).filter(
      (r: any) =>
        r &&
        (!r.electionId || String(r.electionId) === electionId || elections.length <= 1) &&
        String(r.status || '') === 'PENDING_ADMIN_APPROVAL'
    );
    const pendingScratchDelegateRowsCount = pendingScratchRequests.reduce(
      (sum: number, r: any) => sum + Number(r.requestedQuantity || 0),
      0
    );

    const pendingVoterApprovals =
      pendingSelfRegVoters.length +
      (isScratchOnly ? 0 : pendingDelegateRows.length);

    // 2. Pending Candidates Awaiting Approval
    const pendingCandidates = scopedCandidates.filter((c: any) => {
      if (!c || c.deleted || c.disqualified) return false;
      const st = String(c.status || c.approvalStatus || '').toLowerCase();
      return st === 'pending' || st === 'pending_approval' || st === 'awaiting_approval';
    });
    const pendingCandidateApprovals = pendingCandidates.length;

    // 3. Voter Codes Awaiting Admin SMS
    const votersAwaitingSms = isScratchOnly
      ? []
      : scopedVoters.filter((v: any) => {
          if (!v) return false;
          const st = String(v.status || '').toLowerCase();
          if (st === 'disabled' || st === 'pending_approval') return false;
          const smsSt = String(v.registrationSmsStatus || '').toLowerCase();
          return (!smsSt || smsSt === 'pending' || smsSt === 'failed' || smsSt === 'not_sent') && !v.registrationSmsSentAt;
        });

    const delegateCodesAwaitingSms = isScratchOnly
      ? []
      : (Array.isArray(memoryStore.delegateRegistrationCodes) ? memoryStore.delegateRegistrationCodes : []).filter(
          (c: any) =>
            c &&
            (!c.electionId || String(c.electionId) === electionId || elections.length <= 1) &&
            !c.isRevoked &&
            !c.isUsed &&
            !['sent', 'delivered'].includes(String(c.smsStatus || '').toLowerCase())
        );

    const scratchCards = Array.isArray(memoryStore.scratchCards) ? memoryStore.scratchCards : [];
    const cardStatusMap = new Map<string, string>();
    for (const c of scratchCards) {
      if (c?.id) cardStatusMap.set(String(c.id), String(c.status || ''));
    }
    const scratchAllocationsAwaitingSms = isScratchPhone
      ? (Array.isArray(memoryStore.delegateScratchCardAllocations)
          ? memoryStore.delegateScratchCardAllocations
          : []
        ).filter((a: any) => {
          if (!a) return false;
          if (a.electionId && String(a.electionId) !== electionId && elections.length > 1) return false;
          const cardState = cardStatusMap.get(String(a.cardId)) || '';
          if (cardState === 'REVOKED' || cardState === 'USED') return false;
          const smsSt = String(a.smsStatus || 'not_sent').toLowerCase();
          return !['submitted', 'sent', 'delivered'].includes(smsSt);
        })
      : [];

    const voterCodesAwaitingSms =
      votersAwaitingSms.length + delegateCodesAwaitingSms.length + scratchAllocationsAwaitingSms.length;

    // 4. Certificates Pending Issuance
    const analytics = computeElectionAnalytics(memoryStore, electionId);
    const issuedCerts = Array.isArray(memoryStore.issuedCertificates) ? memoryStore.issuedCertificates : [];
    const validWinnerCertsCount = issuedCerts.filter(
      (c: any) =>
        String(c.electionId) === electionId &&
        c.category === 'WINNER' &&
        String(c.verificationStatus).toUpperCase() === 'VALID'
    ).length;
    const eligibleWinnerCount = analytics
      ? analytics.positions.filter((p) => Boolean(p.winnerCandidateId) && !p.isTie).length
      : 0;
    const certificatesPendingIssuance = Math.max(0, eligibleWinnerCount - validWinnerCertsCount);

    // 5. Incomplete Election Configuration
    const missingConfigItems: string[] = [];
    if (!activeElection?.startDate || !activeElection?.endDate) {
      missingConfigItems.push('voting dates & times');
    }
    if (!isScratchOnly && (!activeElection?.voterRegistrationStartDate || !activeElection?.voterRegistrationEndDate)) {
      missingConfigItems.push('voter registration dates');
    }
    if (scopedPositions.length === 0) {
      missingConfigItems.push('elective positions');
    }
    if (scopedCandidates.length === 0) {
      missingConfigItems.push('candidate aspirants');
    }

    // 6. Real Smart Tasks List
    const nowIso = new Date().toISOString();
    const assignedAdminName = String(session.user?.name || session.user?.username || 'Administrator');
    const tasks: Array<{
      id: string;
      category: 'voters' | 'candidates' | 'sms' | 'scratch' | 'config' | 'certificates' | 'schedule';
      title: string;
      description: string;
      priority: 'High' | 'Normal' | 'Info';
      status: 'pending' | 'completed';
      electionId: string;
      electionTitle: string;
      createdAt: string;
      assignedTo: string;
      targetTab: string;
      count: number;
    }> = [];

    if (pendingVoterApprovals > 0) {
      const oldestPending =
        pendingSelfRegVoters[0]?.registeredAt ||
        pendingDelegateRows[0]?.createdAt ||
        activeElection?.updatedAt ||
        nowIso;
      tasks.push({
        id: 'pending_voter_approvals',
        category: 'voters',
        title: 'Pending Voter Approvals',
        description: `${pendingVoterApprovals} voter${pendingVoterApprovals === 1 ? '' : 's'} awaiting approval for ${electionTitle}.`,
        priority: 'High',
        status: 'pending',
        electionId,
        electionTitle,
        createdAt: String(oldestPending),
        assignedTo: assignedAdminName,
        targetTab: pendingSelfRegVoters.length > 0 ? 'voters' : 'approval_centre',
        count: pendingVoterApprovals,
      });
    } else if (scopedVoters.length > 0) {
      tasks.push({
        id: 'completed_voter_approvals',
        category: 'voters',
        title: 'Voter Approvals Cleared',
        description: `All ${scopedVoters.length} registered voters have been reviewed for ${electionTitle}.`,
        priority: 'Info',
        status: 'completed',
        electionId,
        electionTitle,
        createdAt: String(scopedVoters[0]?.registeredAt || nowIso),
        assignedTo: assignedAdminName,
        targetTab: 'voters',
        count: scopedVoters.length,
      });
    }

    if (pendingCandidateApprovals > 0) {
      tasks.push({
        id: 'pending_candidate_approvals',
        category: 'candidates',
        title: 'Candidate Approvals',
        description: `${pendingCandidateApprovals} candidate${pendingCandidateApprovals === 1 ? '' : 's'} require approval.`,
        priority: pendingCandidateApprovals >= 3 ? 'High' : 'Normal',
        status: 'pending',
        electionId,
        electionTitle,
        createdAt: String(pendingCandidates[0]?.createdAt || nowIso),
        assignedTo: assignedAdminName,
        targetTab: 'candidates',
        count: pendingCandidateApprovals,
      });
    } else if (scopedCandidates.length > 0) {
      tasks.push({
        id: 'completed_candidate_approvals',
        category: 'candidates',
        title: 'Candidate Nominations Cleared',
        description: `${scopedCandidates.length} candidate${scopedCandidates.length === 1 ? '' : 's'} approved and active on the ballot.`,
        priority: 'Info',
        status: 'completed',
        electionId,
        electionTitle,
        createdAt: String(scopedCandidates[0]?.createdAt || nowIso),
        assignedTo: assignedAdminName,
        targetTab: 'candidates',
        count: scopedCandidates.length,
      });
    }

    if (voterCodesAwaitingSms > 0) {
      const targetSmsTab =
        scratchAllocationsAwaitingSms.length > 0 && votersAwaitingSms.length === 0
          ? 'team_lead_scratch_requests'
          : delegateCodesAwaitingSms.length > 0 && votersAwaitingSms.length === 0
          ? 'delegates'
          : 'sms_centre';
      tasks.push({
        id: 'voter_codes_awaiting_sms',
        category: 'sms',
        title: 'Send Voter Codes',
        description: `${voterCodesAwaitingSms} voter code${voterCodesAwaitingSms === 1 ? '' : 's'} pending SMS delivery.`,
        priority: String(activeElection?.status || '') === 'active' ? 'High' : 'Normal',
        status: 'pending',
        electionId,
        electionTitle,
        createdAt: String(
          votersAwaitingSms[0]?.registeredAt ||
            scratchAllocationsAwaitingSms[0]?.createdAt ||
            delegateCodesAwaitingSms[0]?.createdAt ||
            nowIso
        ),
        assignedTo: assignedAdminName,
        targetTab: targetSmsTab,
        count: voterCodesAwaitingSms,
      });
    } else if (scopedVoters.some((v: any) => Boolean(v?.registrationSmsSentAt))) {
      tasks.push({
        id: 'completed_voter_sms',
        category: 'sms',
        title: 'Voter Codes Delivered',
        description: `Credential SMS dispatches are up to date for ${electionTitle}.`,
        priority: 'Info',
        status: 'completed',
        electionId,
        electionTitle,
        createdAt: nowIso,
        assignedTo: assignedAdminName,
        targetTab: 'sms_centre',
        count: scopedVoters.filter((v: any) => Boolean(v?.registrationSmsSentAt)).length,
      });
    }

    if (pendingScratchRequests.length > 0) {
      tasks.push({
        id: 'pending_scratch_requests',
        category: 'scratch',
        title: 'Scratch Card Requests',
        description: `${pendingScratchRequests.length} Team Lead request${pendingScratchRequests.length === 1 ? '' : 's'} (${pendingScratchDelegateRowsCount} cards) awaiting review.`,
        priority: 'High',
        status: 'pending',
        electionId,
        electionTitle,
        createdAt: String(pendingScratchRequests[0]?.submittedAt || nowIso),
        assignedTo: assignedAdminName,
        targetTab: 'team_lead_scratch_requests',
        count: pendingScratchRequests.length,
      });
    }

    if (!hasConfiguredElection) {
      tasks.push({
        id: 'create_first_election',
        category: 'config',
        title: 'Start New Election',
        description: 'No active election is currently configured. Open Election Management to create one.',
        priority: 'High',
        status: 'pending',
        electionId: '',
        electionTitle: 'No Election Configured',
        createdAt: nowIso,
        assignedTo: assignedAdminName,
        targetTab: 'election',
        count: 1,
      });
    } else if (missingConfigItems.length > 0) {
      tasks.push({
        id: 'election_configuration_review',
        category: 'config',
        title: 'Election Configuration',
        description: `Review election settings for ${electionTitle} (missing ${missingConfigItems.join(', ')}).`,
        priority: 'Info',
        status: 'pending',
        electionId,
        electionTitle,
        createdAt: String(activeElection?.updatedAt || nowIso),
        assignedTo: assignedAdminName,
        targetTab: scopedPositions.length === 0 ? 'positions' : 'election',
        count: missingConfigItems.length,
      });
    } else {
      tasks.push({
        id: 'completed_election_config',
        category: 'config',
        title: 'Election Schedule Configured',
        description: `Schedule, positions (${scopedPositions.length}), and ballot setup complete for ${electionTitle}.`,
        priority: 'Info',
        status: 'completed',
        electionId,
        electionTitle,
        createdAt: String(activeElection?.updatedAt || nowIso),
        assignedTo: assignedAdminName,
        targetTab: 'election',
        count: scopedPositions.length,
      });
    }

    if (certificatesPendingIssuance > 0) {
      tasks.push({
        id: 'certificates_pending_issuance',
        category: 'certificates',
        title: 'Certificates Pending',
        description: `${certificatesPendingIssuance} winner certificate${certificatesPendingIssuance === 1 ? '' : 's'} awaiting issuance.`,
        priority: String(activeElection?.status || '') === 'closed' ? 'High' : 'Normal',
        status: 'pending',
        electionId,
        electionTitle,
        createdAt: String(activeElection?.endDate || nowIso),
        assignedTo: assignedAdminName,
        targetTab: 'certificates',
        count: certificatesPendingIssuance,
      });
    } else if (validWinnerCertsCount > 0) {
      tasks.push({
        id: 'completed_certificates',
        category: 'certificates',
        title: 'Winner Certificates Issued',
        description: `${validWinnerCertsCount} official winner certificate${validWinnerCertsCount === 1 ? '' : 's'} issued and verifiable.`,
        priority: 'Info',
        status: 'completed',
        electionId,
        electionTitle,
        createdAt: String(issuedCerts[0]?.issuedAt || nowIso),
        assignedTo: assignedAdminName,
        targetTab: 'certificates',
        count: validWinnerCertsCount,
      });
    }

    // 7. System Status & Last Verified Backup
    const dbStatus = await getSupabaseDbStatus(memoryStore).catch(() => ({
      connected: false,
      configured: isSupabaseConfigured(),
      message: 'In-memory database active',
    }));

    const backupCandidates: string[] = [];
    for (const meta of Array.isArray(memoryStore.systemMeta) ? memoryStore.systemMeta : []) {
      if (meta?.type === 'pre_reset_backup' && meta?.createdAt) {
        backupCandidates.push(String(meta.createdAt));
      }
    }
    for (const ev of Array.isArray(memoryStore.systemEvents) ? memoryStore.systemEvents : []) {
      if (
        (ev?.action === 'PRE_RESET_BACKUP_CREATED' ||
          ev?.action === 'PRE_DELETION_BACKUP_CREATED' ||
          ev?.action === 'FULL_ELECTION_BACKUP_EXPORTED') &&
        ev?.timestamp
      ) {
        backupCandidates.push(String(ev.timestamp));
      }
    }
    for (const log of Array.isArray(memoryStore.auditLogs) ? memoryStore.auditLogs : []) {
      if (
        (log?.action === 'FULL_ELECTION_BACKUP_EXPORTED' ||
          log?.action === 'PRE_RESET_BACKUP_CREATED' ||
          log?.action === 'PRE_DELETION_BACKUP_CREATED' ||
          log?.action === 'SYSTEM_RESET_CHILD_FIRST_TRANSACTION') &&
        log?.timestamp
      ) {
        backupCandidates.push(String(log.timestamp));
      }
    }
    backupCandidates.sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
    const lastBackupAt = backupCandidates[0] || null;

    // 8. Registration Completion Progress (honest real metric)
    let registrationCompletionPercent = 0;
    if (hasConfiguredElection && isScratchOnly) {
      const generatedCards = scratchCards.filter(
        (c: any) => !c.electionId || String(c.electionId) === electionId || elections.length <= 1
      );
      const usedOrActive = generatedCards.filter(
        (c: any) => c.status === 'ACTIVE' || c.status === 'USED' || c.status === 'ALLOCATED'
      ).length;
      registrationCompletionPercent =
        generatedCards.length > 0 ? Math.round((usedOrActive / generatedCards.length) * 100) : 0;
    } else if (hasConfiguredElection && scopedVoters.length > 0) {
      const accreditedReadyCount = scopedVoters.filter(
        (v: any) =>
          v &&
          String(v.status || '').toLowerCase() !== 'pending_approval' &&
          String(v.status || '').toLowerCase() !== 'disabled'
      ).length;
      registrationCompletionPercent = Math.round((accreditedReadyCount / scopedVoters.length) * 100);
    }

    const scheduleLifecycle = computeElectionScheduleLifecycle(activeElection);

    return res.json({
      success: true,
      hasConfiguredElection,
      electionId,
      electionTitle,
      metrics: {
        pendingVoterApprovals,
        pendingSelfRegVotersCount: pendingSelfRegVoters.length,
        pendingDelegateRowsCount: pendingDelegateRows.length,
        pendingCandidateApprovals,
        voterCodesAwaitingSms,
        pendingScratchRequestsCount: pendingScratchRequests.length,
        certificatesPendingIssuance,
        totalVoters: scopedVoters.length,
        totalCandidates: scopedCandidates.length,
        totalPositions: scopedPositions.length,
        totalVotes: scopedVotes.length,
        registrationCompletionPercent,
      },
      tasks,
      scheduleLifecycle,
      systemStatus: {
        operational: true,
        databaseMode: dbStatus.configured
          ? dbStatus.connected
            ? 'Supabase PostgreSQL Connected'
            : 'In-Memory Fallback Active'
          : 'Local Database Operational',
        databaseConnected: Boolean(dbStatus.connected || !dbStatus.configured),
        lastBackupAt,
        uptimeSeconds: Math.floor(process.uptime()),
        serverTimestamp: nowIso,
      },
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: error?.message || 'Unable to compute admin command summary.',
    });
  }
});

// Built-in G-VOX Short Link Redirect Handler (e.g. /s/vote -> /)
app.get('/s/:slug', async (req, res) => {
  await ensureDatabaseHydrated().catch(() => false);
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const cfg = Array.isArray(memoryStore.smsProviderConfigs)
    ? memoryStore.smsProviderConfigs.find((c: any) => c?.id === 'default')
    : null;
  const shortLinks = Array.isArray(cfg?.shortLinks) ? cfg.shortLinks : [];
  const matched = shortLinks.find((item: any) => String(item?.slug || '').toLowerCase() === slug);
  const rawTarget = String(matched?.targetPath || '/').trim();
  const safeTarget = rawTarget.startsWith('/') && !rawTarget.startsWith('//') ? rawTarget : '/';
  return res.redirect(302, safeTarget);
});

export default app;
