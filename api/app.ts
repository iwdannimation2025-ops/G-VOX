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
  executeCandidateVoterTransaction,
  persistBiometricLog,
  getBiometricLogsFromSupabase,
} from './db.js';

dotenv.config();

const app = express();

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// Initial Default Dataset for In-Memory Storage
const DEFAULT_ELECTION = {
  id: 'elec-default',
  title: 'OFFICIAL ELECTION PORTAL',
  organization: 'I-VOTING APPLICATION',
  description: 'OFFICIAL DEMOCRATIC ELECTRONIC BALLOT PORTAL',
  startDate: new Date().toISOString(),
  endDate: new Date(Date.now() + 3600000 * 24 * 7).toISOString(),
  voterRegistrationStartDate: new Date().toISOString(),
  voterRegistrationEndDate: new Date(Date.now() + 3600000 * 24 * 5).toISOString(),
  status: 'active' as const,
  allowPublicResults: true,
  showResultsAfterCloseOnly: false,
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
      'Protected with confidential Voter ID & PIN verification and immutable audit receipts across all polling stations.',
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
    'pinhash',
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
  const messageData = `event: ${event}\ndata: ${JSON.stringify({ ...payload, timestamp: new Date().toISOString() })}\n\n`;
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
      }
      return success;
    } catch {
      return false;
    }
  })();

  return hydrationPromise;
}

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
app.get('/api/db/data', (_req, res) => {
  const activeElection = memoryStore.elections.find((e) => e.status === 'active') || memoryStore.elections[0];
  const nowMs = Date.now();
  const activeHeroBanners = (memoryStore.heroBanners || [])
    .filter((b) => isBannerCurrentlyScheduled(b, nowMs))
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({
    success: true,
    data: {
      election: activeElection,
      elections: memoryStore.elections,
      candidates: memoryStore.candidates,
      voters: memoryStore.voters,
      admins: memoryStore.admins,
      staff: memoryStore.staff,
      positions: memoryStore.positions,
      votes: memoryStore.votes,
      checkouts: memoryStore.checkouts,
      auditLogs: memoryStore.auditLogs,
      activeHeroBanners,
    },
  });
});

// Bulk Save Endpoint
app.post('/api/db/save', async (req, res) => {
  try {
    const { election, candidates, voters, admins, staff, positions, votes, auditLogs } = req.body;

    if (election) {
      const clean = sanitizeForUppercaseStorage(election);
      const idx = memoryStore.elections.findIndex((e) => e.id === clean.id || e._id === clean._id);
      if (idx >= 0) {
        memoryStore.elections[idx] = { ...memoryStore.elections[idx], ...clean };
      } else {
        memoryStore.elections = [clean];
      }
    }

    if (Array.isArray(candidates)) {
      memoryStore.candidates = sanitizeForUppercaseStorage(candidates);
    }

    if (Array.isArray(voters)) {
      memoryStore.voters = sanitizeForUppercaseStorage(voters);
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
app.post('/api/auth/login', (req, res) => {
  try {
    const { role, identifier, username, email, voterId, password, pin } = req.body || {};
    const inputId = (identifier || voterId || username || email || '').toString().trim();
    const inputSecret = typeof password === 'string' ? password : (pin || '').toString();

    if (!inputId || !inputSecret) {
      res.status(400).json({
        success: false,
        message: '❌ Invalid username/email, voter ID, PIN, or password.',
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
          message: '❌ Invalid username/email, voter ID, PIN, or password.',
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

      const isValid = verifyPassword(inputSecret.trim(), voter.pinHash || voter.pin);
      if (!isValid) {
        res.status(401).json({
          success: false,
          message: '❌ Invalid username/email, voter ID, PIN, or password.',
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

      const { pin: _p, pinHash: _ph, ...safeVoter } = voter;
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
          message: '❌ Invalid username/email, voter ID, PIN, or password.',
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
          message: '❌ Invalid username/email, voter ID, PIN, or password.',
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
          message: '❌ Invalid username/email, voter ID, PIN, or password.',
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
      message: '❌ Invalid username/email, voter ID, PIN, or password.',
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
        message: '❌ Voter ID and Security PIN are required.',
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
        message: '❌ Invalid Voter ID or Security PIN.',
      });
    }

    if (voter.status === 'disabled') {
      return res.status(403).json({
        success: false,
        message: '❌ Your account has been disabled. Please contact the administrator.',
      });
    }

    const isValid = verifyPassword(inputPin, voter.pinHash || voter.pin);
    if (!isValid) {
      return res.status(401).json({
        success: false,
        message: '❌ Invalid Voter ID or Security PIN.',
      });
    }

    const log = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      actorName: voter.name || `Voter (${voter.voterId || voter.id})`,
      actorRole: 'Voter',
      action: 'VOTER_AUTHENTICATION_SUCCESS',
      details: `Voter "${voter.name}" (${voter.voterId || voter.id}) logged in successfully.`,
      timestamp: new Date().toISOString(),
      type: 'auth',
    };
    memoryStore.auditLogs.unshift(log);

    const { pin: _p, pinHash: _ph, ...safeVoter } = voter;
    const token = createSessionToken('voter', safeVoter);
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
// Authentication via Voter ID and Secret PIN
// ==========================================

// Helper: Resolve Active Election Authentication Settings
function getElectionAuthSettings() {
  const activeElection =
    memoryStore.elections.find((e: any) => e.status === 'active') ||
    memoryStore.elections[0] ||
    DEFAULT_ELECTION;

  return {
    electionId: activeElection.id,
    authOption: 'Voter PIN',
    authMode: 'pin_only',
    enablePinVerification: true,
    maxLoginAttempts: Number(activeElection.maxLoginAttempts ?? 3),
  };
}

// 3. Voter PIN Verification Endpoint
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
        message: 'Voter PIN Verification is currently disabled by the election administrator.',
      });
    }

    if (!inputId || !inputPin) {
      return res.status(400).json({
        success: false,
        message: 'Voter ID and 6-digit PIN are required.',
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

    // Security Rule: A voter can vote only once. Block all future logins once voted.
    if (voter.hasVoted || voter.votingStatus === 'Voted' || voter.voting_status === 'voted') {
      const dupLog = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: voter.name || `Voter (${voter.voterId || voter.id})`,
        actorRole: 'Voter',
        action: 'VOTER_DUPLICATE_LOGIN_PREVENTED',
        details: `Voter ${voter.name} (${voter.voterId || voter.id}) attempted to authenticate with PIN after already voting. Multiple voting blocked.`,
        voterId: voter.voterId || voter.id,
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

      return res.status(403).json({
        success: false,
        hasVoted: true,
        message: 'Ballot Already Cast. Under Electoral Anti-Impersonation Protocol, multiple voting is strictly prohibited.',
      });
    }

    const maxAttempts = settings.maxLoginAttempts;
    const isValidPin = verifyPassword(inputPin, voter.pinHash || voter.pin);

    if (isValidPin) {
      // SUCCESSFUL PIN VERIFICATION
      voter.loginAttempts = 0;
      voter.isLocked = false;
      voter.lastVerificationMethod = 'pin';

      const log = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: voter.name || `Voter (${voter.voterId || voter.id})`,
        actorRole: 'Voter',
        action: 'VOTER_PIN_SUCCESS',
        details: `Voter PIN verified for ${voter.name} (${voter.voterId || voter.id}). Security PIN validated against encrypted credential.`,
        voterId: voter.voterId || voter.id,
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
      broadcastDataChange('voter_updated', { voter });
      broadcastDataChange('audit_log_created', { log });

      const { pin: _p, pinHash: _ph, ...safeVoter } = voter;
      const token = createSessionToken('voter', safeVoter);
      return res.json({
        success: true,
        message: '✅ PIN verified. Access granted.',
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
        details: `Invalid PIN entered for voter ${voter.name} (${voter.voterId || voter.id}). ${attemptsRemaining} attempt(s) remaining.${isLocked ? ' Account is now LOCKED.' : ''}`,
        voterId: voter.voterId || voter.id,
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

      return res.status(401).json({
        success: false,
        message: isLocked
          ? `Account locked after ${maxAttempts} failed attempts. Please contact the election administrator.`
          : 'Invalid PIN',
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
    const { name, email, username, password, phone, department, role, status } = req.body || {};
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
app.get('/api/elections', (_req, res) => {
  res.json({ success: true, elections: memoryStore.elections, data: memoryStore.elections });
});

// Active Election Endpoints
app.get('/api/elections/active', (_req, res) => {
  const active = memoryStore.elections.find((e) => e.status === 'active') || memoryStore.elections[0] || DEFAULT_ELECTION;
  res.json(active);
});

app.get('/api/election/active', (_req, res) => {
  const active = memoryStore.elections.find((e) => e.status === 'active') || memoryStore.elections[0] || DEFAULT_ELECTION;
  res.json(active);
});

app.get('/api/election', (_req, res) => {
  const active = memoryStore.elections.find((e) => e.status === 'active') || memoryStore.elections[0] || DEFAULT_ELECTION;
  res.json({ success: true, election: active, data: active });
});

app.get('/api/elections/:id', (req, res) => {
  const id = req.params.id;
  if (id === 'active') {
    const active = memoryStore.elections.find((e) => e.status === 'active') || memoryStore.elections[0] || DEFAULT_ELECTION;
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
    const data = sanitizeForUppercaseStorage(req.body);
    const newElec = {
      ...data,
      id: data.id || `elec-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    };
    if (newElec.status === 'active') {
      memoryStore.elections.forEach((e) => {
        if (e.id !== newElec.id) {
          e.status = 'closed';
        }
      });
    }
    memoryStore.elections.unshift(newElec);
    await persistToSupabase('elections', newElec.id, newElec);
    broadcastDataChange('election_created', { election: newElec });
    res.json({ success: true, election: newElec, data: newElec });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/elections/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const data = sanitizeForUppercaseStorage(req.body);
    const idx = memoryStore.elections.findIndex((e) => e.id === id || e._id === id);
    if (idx >= 0) {
      memoryStore.elections[idx] = { ...memoryStore.elections[idx], ...data };
      if (data.status === 'active') {
        memoryStore.elections.forEach((e) => {
          if (e.id !== id && e._id !== id) {
            e.status = 'closed';
          }
        });
      }
      await persistToSupabase('elections', id, memoryStore.elections[idx]);
      broadcastDataChange('election_updated', { election: memoryStore.elections[idx] });
      res.json({ success: true, election: memoryStore.elections[idx], data: memoryStore.elections[idx] });
    } else {
      res.status(404).json({ success: false, message: 'Election not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/election', async (req, res) => {
  try {
    const data = sanitizeForUppercaseStorage(req.body);
    const targetId = (req.query.id as string) || data.id || data._id;
    let updated: any = null;
    const idx = memoryStore.elections.findIndex((e) => e.id === targetId || e._id === targetId);
    if (idx >= 0) {
      memoryStore.elections[idx] = { ...memoryStore.elections[idx], ...data };
      updated = memoryStore.elections[idx];
    } else if (memoryStore.elections.length > 0) {
      memoryStore.elections[0] = { ...memoryStore.elections[0], ...data };
      updated = memoryStore.elections[0];
    } else {
      updated = { ...DEFAULT_ELECTION, ...data, id: data.id || `elec-${Date.now()}` };
      memoryStore.elections.push(updated);
    }
    await persistToSupabase('elections', updated.id, updated);
    broadcastDataChange('election_updated', { election: updated });
    res.json({ success: true, election: updated, data: updated });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/elections/:id/activate', async (req, res) => {
  try {
    const id = req.params.id;
    let activated: any = null;
    memoryStore.elections.forEach((e) => {
      if (e.id === id || e._id === id) {
        e.status = 'active';
        activated = e;
      } else {
        e.status = 'closed';
      }
    });

    if (activated) {
      await persistToSupabase('elections', activated.id, activated);
      broadcastDataChange('election_activated', { election: activated });
      res.json({ success: true, election: activated, data: activated });
    } else {
      res.status(404).json({ success: false, message: 'Election not found to activate.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/election/reset', async (req, res) => {
  try {
    const resetElec = JSON.parse(JSON.stringify(DEFAULT_ELECTION));
    memoryStore.elections = [resetElec];
    await persistToSupabase('elections', resetElec.id, resetElec);
    broadcastDataChange('election_reset', { election: resetElec });
    res.json({ success: true, election: resetElec, data: resetElec, message: 'Election reset to factory settings.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/elections/reset', async (req, res) => {
  try {
    const resetElec = JSON.parse(JSON.stringify(DEFAULT_ELECTION));
    memoryStore.elections = [resetElec];
    await persistToSupabase('elections', resetElec.id, resetElec);
    broadcastDataChange('election_reset', { election: resetElec });
    res.json({ success: true, election: resetElec, data: resetElec, message: 'Election reset to factory settings.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/elections/start-new', async (req, res) => {
  try {
    const { title, organization, description, startDate, endDate, keepStaff, keepPositions } = req.body || {};
    
    // Create new election
    const newElectionId = `elec-${Date.now()}`;
    const newElec: any = {
      ...DEFAULT_ELECTION,
      id: newElectionId,
      _id: newElectionId,
      title: (title || 'NEW GENERAL ELECTION').trim().toUpperCase(),
      organization: (organization || 'ELECTORAL COMMISSION').trim().toUpperCase(),
      description: description ? description.trim() : 'Official electoral process.',
      startDate: startDate || new Date().toISOString(),
      endDate: endDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      status: 'upcoming',
      updatedAt: new Date().toISOString(),
    };

    // Set old elections to closed
    memoryStore.elections.forEach((e) => {
      e.status = 'closed';
    });
    memoryStore.elections.unshift(newElec);

    // Clear previous votes and reset voter status or clear roster
    memoryStore.votes = [];
    memoryStore.voters = [];
    memoryStore.candidates = [];
    if (!keepPositions) {
      memoryStore.positions = [];
    }

    if (memoryStore.staff) {
      memoryStore.staff.forEach((s) => {
        s.registeredCount = 0;
      });
    }

    await syncMemoryToSupabase(memoryStore);
    broadcastDataChange('db_reset', {});
    broadcastDataChange('election_created', { election: newElec });

    res.json({
      success: true,
      election: newElec,
      message: 'New election initialized successfully! Old voter roster and candidates reset.',
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Mutex guard to prevent simultaneous multiple reset requests
let isSystemResetInProgress = false;

// Full Complete System Wipe & Reset Endpoint
app.post('/api/system/reset', async (req, res) => {
  if (isSystemResetInProgress) {
    return res.status(429).json({
      success: false,
      error: 'A system reset operation is already in progress. Please wait for completion.',
    });
  }

  isSystemResetInProgress = true;
  try {
    const { title, organization, description, adminEmail, adminName, adminRole, backupConfirmed } = req.body || {};
    
    // Security check: require backup confirmation
    if (backupConfirmed !== true) {
      isSystemResetInProgress = false;
      return res.status(400).json({
        success: false,
        error: 'Backup confirmation is mandatory before executing a full system reset.',
      });
    }

    const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
    const finalTitle = (title || 'OFFICIAL ELECTION PORTAL').trim().toUpperCase();
    const finalOrg = (organization || 'I-VOTING APPLICATION').trim().toUpperCase();
    
    const newElectionId = `elec-${Date.now()}`;
    const cleanElec: any = {
      ...DEFAULT_ELECTION,
      id: newElectionId,
      _id: newElectionId,
      title: finalTitle,
      organization: finalOrg,
      description: description ? description.trim() : 'OFFICIAL DEMOCRATIC ELECTRONIC BALLOT PORTAL',
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      voterRegistrationStartDate: new Date().toISOString(),
      voterRegistrationEndDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      status: 'active',
      updatedAt: new Date().toISOString(),
    };

    // Execute deletion inside database in child-first sequence
    await wipeSupabaseDatabase(cleanElec.title, cleanElec.organization, cleanElec, DEFAULT_ADMIN, {
      adminEmail: adminEmail || 'superadmin@ivoting.gov',
      adminName: adminName || 'Super Administrator',
      adminRole: adminRole || 'super_admin',
      ipAddress: String(ipAddress),
    });

    // Wipe in-memory records from all 7 tables (+ candidates & checkouts)
    memoryStore.auditLogs = [
      {
        id: `audit-${Date.now()}`,
        action: 'SYSTEM_RESET_COMPLETED',
        details: `System reset completed successfully by ${adminName || 'Super Administrator'}. All counters reset to zero.`,
        user: adminName || 'Super Administrator',
        role: 'Super Administrator',
        target: 'system',
        timestamp: new Date().toISOString(),
      }
    ];
    memoryStore.candidates = [];
    memoryStore.checkouts = [];
    memoryStore.elections = [cleanElec];
    memoryStore.positions = [];
    memoryStore.staff = [];
    memoryStore.voters = [];
    memoryStore.votes = [];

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
        'candidates'
      ]
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'System reset execution failed.' });
  } finally {
    isSystemResetInProgress = false;
  }
});

// Full Complete System Wipe & Reset for New Election (Legacy & Alternate route)
app.post('/api/elections/wipe', async (req, res) => {
  try {
    const { title, organization, customTitle, customOrg, description, adminEmail, adminName, adminRole } = req.body || {};
    const finalTitle = (title || customTitle || 'OFFICIAL ELECTION PORTAL').trim().toUpperCase();
    const finalOrg = (organization || customOrg || 'I-VOTING APPLICATION').trim().toUpperCase();
    const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
    
    const newElectionId = `elec-${Date.now()}`;
    const cleanElec: any = {
      ...DEFAULT_ELECTION,
      id: newElectionId,
      _id: newElectionId,
      title: finalTitle,
      organization: finalOrg,
      description: description ? description.trim() : 'OFFICIAL DEMOCRATIC ELECTRONIC BALLOT PORTAL',
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      voterRegistrationStartDate: new Date().toISOString(),
      voterRegistrationEndDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      status: 'active',
      updatedAt: new Date().toISOString(),
    };

    await wipeSupabaseDatabase(cleanElec.title, cleanElec.organization, cleanElec, DEFAULT_ADMIN, {
      adminEmail,
      adminName,
      adminRole,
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
  try {
    const { title, organization, description, adminEmail, adminName, adminRole } = req.body || {};
    const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
    const newElectionId = `elec-${Date.now()}`;
    const cleanElec: any = {
      ...DEFAULT_ELECTION,
      id: newElectionId,
      _id: newElectionId,
      title: (title || 'OFFICIAL ELECTION PORTAL').trim().toUpperCase(),
      organization: (organization || 'I-VOTING APPLICATION').trim().toUpperCase(),
      description: description ? description.trim() : 'OFFICIAL DEMOCRATIC ELECTRONIC BALLOT PORTAL',
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      voterRegistrationStartDate: new Date().toISOString(),
      voterRegistrationEndDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      status: 'active',
      updatedAt: new Date().toISOString(),
    };

    await wipeSupabaseDatabase(cleanElec.title, cleanElec.organization, cleanElec, DEFAULT_ADMIN, {
      adminEmail,
      adminName,
      adminRole,
      ipAddress: String(ipAddress),
    });
    // Wipe in-memory records from all tables except admins
    memoryStore.auditLogs = [];
    memoryStore.candidates = [];
    memoryStore.checkouts = [];
    memoryStore.elections = [cleanElec];
    memoryStore.positions = [];
    memoryStore.staff = [];
    memoryStore.voters = [];
    memoryStore.votes = [];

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
        'candidates'
      ]
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/elections/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const initialLen = memoryStore.elections.length;
    memoryStore.elections = memoryStore.elections.filter((e) => e.id !== id && e._id !== id);
    if (memoryStore.elections.length < initialLen) {
      await deleteFromSupabase('elections', id);
      const nextActive = memoryStore.elections.find((e) => e.status === 'active') || memoryStore.elections[0] || null;
      broadcastDataChange('election_deleted', { id, activeElection: nextActive });
      res.json({ success: true, message: 'Election deleted.', activeElection: nextActive });
    } else {
      res.status(404).json({ success: false, message: 'Election not found.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Candidates Endpoints
app.get('/api/candidates', (_req, res) => {
  res.json({ success: true, candidates: memoryStore.candidates, data: memoryStore.candidates });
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

const SERVER_CANDIDATE_REG_SOURCE = 'CANDIDATE_REGISTRATION' as const;

function resolveCandidateElectionRecord(candidate?: any): any {
  return (
    (candidate?.electionId && memoryStore.elections.find((e) => String(e.id) === String(candidate.electionId))) ||
    memoryStore.elections.find((e) => e.status === 'active') ||
    memoryStore.elections[0] ||
    DEFAULT_ELECTION
  );
}

function isVoterRegistrationWindowOpenBackend(election?: any): { open: boolean; reason?: string } {
  const target = election || resolveCandidateElectionRecord();
  if (target?.isWorkClosed) {
    return {
      open: false,
      reason: 'Electoral Operations are currently CLOSED by the Administrator.',
    };
  }
  const nowMs = Date.now();
  const startMs = target?.voterRegistrationStartDate ? new Date(target.voterRegistrationStartDate).getTime() : 0;
  const endMs = target?.voterRegistrationEndDate
    ? new Date(target.voterRegistrationEndDate).getTime()
    : Number.MAX_SAFE_INTEGER;

  if (Number.isFinite(startMs) && startMs > 0 && nowMs < startMs) {
    return {
      open: false,
      reason: 'Ordinary voter registration has not opened yet according to the election schedule.',
    };
  }
  if (Number.isFinite(endMs) && nowMs > endMs) {
    return {
      open: false,
      reason: 'Ordinary voter registration window is currently closed according to the election schedule.',
    };
  }
  return { open: true };
}

function computeAgeYearsServer(dobRaw: unknown): { valid: boolean; age: number; iso?: string } {
  if (!dobRaw || typeof dobRaw !== 'string') {
    return { valid: false, age: 0 };
  }
  const trimmed = dobRaw.trim();
  if (!trimmed) return { valid: false, age: 0 };
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return { valid: false, age: 0 };
  }
  const today = new Date();
  if (parsed.getTime() > today.getTime()) {
    return { valid: false, age: -1 };
  }
  let age = today.getFullYear() - parsed.getFullYear();
  const m = today.getMonth() - parsed.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < parsed.getDate())) {
    age--;
  }
  return { valid: true, age, iso: parsed.toISOString() };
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

function normalizeCandidateApprovalStatus(candidate: any): 'cleared' | 'pending' | 'rejected' {
  const raw = String(candidate?.status || candidate?.approvalStatus || 'cleared').trim().toLowerCase();
  if (raw === 'rejected' || raw === 'disqualified' || raw === 'suspended') {
    return 'rejected';
  }
  if (raw === 'pending' || raw === 'unapproved' || raw === 'submitted') {
    return 'pending';
  }
  return 'cleared';
}

function normalizeGenderValue(rawGender: unknown): string {
  const val = String(rawGender || '').trim().toLowerCase();
  if (val === 'male' || val === 'm') return 'Male';
  if (val === 'female' || val === 'f') return 'Female';
  if (val === 'other' || val === 'non-binary') return 'Other';
  return '';
}

function isVoterInTargetElection(voter: any, electionId: string): boolean {
  if (!voter?.electionId || !electionId) return true;
  return String(voter.electionId) === String(electionId);
}

function findMatchingExistingVoterForCandidate(
  candidate: any,
  electionId: string
): { voter: any | null; conflictError?: string } {
  const voters = memoryStore.voters || [];

  // 1. Direct linkage by record ID / Voter ID / linkedCandidateId
  if (candidate?.linkedVoterRecordId) {
    const byRecId = voters.find((v) => String(v.id) === String(candidate.linkedVoterRecordId));
    if (byRecId) return { voter: byRecId };
  }
  if (candidate?.linkedVoterId) {
    const byVoterId = voters.find(
      (v) => v.voterId && String(v.voterId).toUpperCase() === String(candidate.linkedVoterId).toUpperCase()
    );
    if (byVoterId) return { voter: byVoterId };
  }
  if (candidate?.id) {
    const byCandId = voters.find((v) => v.linkedCandidateId && String(v.linkedCandidateId) === String(candidate.id));
    if (byCandId) return { voter: byCandId };
  }

  // 2. Identity match within the same election by email or phone (never create duplicate voter)
  const candEmail = String(candidate?.email || '').trim().toLowerCase();
  const candPhone = String(candidate?.phone || '').trim();

  const emailMatch = candEmail
    ? voters.find((v) => isVoterInTargetElection(v, electionId) && emailsMatch(v.email, candEmail))
    : null;
  const phoneMatch = candPhone
    ? voters.find(
        (v) =>
          isVoterInTargetElection(v, electionId) &&
          phonesMatch(v.phoneNumber || v.phone, candPhone)
      )
    : null;

  if (emailMatch && phoneMatch && String(emailMatch.id) !== String(phoneMatch.id)) {
    return {
      voter: null,
      conflictError: `Candidate email (${candEmail}) matches voter ${emailMatch.voterId} while phone (${candPhone}) matches a different voter (${phoneMatch.voterId}). Resolve voter identity conflict before enrolling.`,
    };
  }

  return { voter: emailMatch || phoneMatch || null };
}

function validateMandatoryVoterFieldsForCandidate(candidate: any): {
  valid: boolean;
  underage?: boolean;
  missingFields: string[];
  normalized: {
    fullName: string;
    email: string;
    phone: string;
    dateOfBirthIso: string;
    gender: string;
    constituency: string;
    photoUrl: string;
  };
  errorMessage?: string;
} {
  const fullName = String(candidate?.name || candidate?.full_name || '').trim();
  const email = String(candidate?.email || '').trim().toLowerCase();
  const phoneCheck = normalizeWhatsAppPhone(candidate?.phone);
  const dobCheck = computeAgeYearsServer(candidate?.dateOfBirth);
  const gender = normalizeGenderValue(candidate?.gender);
  const constituency = String(candidate?.constituency || candidate?.department || '').trim();
  const photoUrl = String(candidate?.photoUrl || candidate?.photo || candidate?.passportPhoto || '').trim();

  if (dobCheck.valid && dobCheck.age < 18) {
    return {
      valid: false,
      underage: true,
      missingFields: [],
      normalized: {
        fullName,
        email,
        phone: phoneCheck.e164,
        dateOfBirthIso: dobCheck.iso || '',
        gender,
        constituency,
        photoUrl,
      },
      errorMessage: `Candidate is ${dobCheck.age} years old and does not meet the minimum mandatory voting age (18 years).`,
    };
  }

  const missingFields: string[] = [];
  if (fullName.length < 3) missingFields.push('fullName');
  if (!isValidEmailFormat(email)) missingFields.push('email');
  if (!phoneCheck.valid) missingFields.push('phone');
  if (!dobCheck.valid) missingFields.push('dateOfBirth');
  if (!gender) missingFields.push('gender');
  if (!constituency) missingFields.push('constituency');
  if (!photoUrl) missingFields.push('photoUrl');

  const fieldLabels: Record<string, string> = {
    fullName: 'Full Legal Name',
    email: 'Valid Email Address',
    phone: 'Valid Phone Number',
    dateOfBirth: 'Date of Birth (18+)',
    gender: 'Gender',
    constituency: 'Constituency / Voting Area',
    photoUrl: 'Candidate Photograph',
  };

  return {
    valid: missingFields.length === 0,
    missingFields,
    normalized: {
      fullName,
      email,
      phone: phoneCheck.e164,
      dateOfBirthIso: dobCheck.iso || '',
      gender,
      constituency,
      photoUrl,
    },
    errorMessage:
      missingFields.length > 0
        ? `Missing mandatory voter eligibility fields: ${missingFields.map((f) => fieldLabels[f] || f).join(', ')}.`
        : undefined,
  };
}

async function processCandidateAutomaticVoterRegistration(params: {
  candidate: any;
  actorName: string;
  ipAddress?: string;
}): Promise<{
  candidate: any;
  voter: any | null;
  status: NonNullable<any>;
  isNewVoter: boolean;
  plainPin?: string;
  message: string;
}> {
  const { candidate, actorName, ipAddress = '127.0.0.1' } = params;
  const nowIso = new Date().toISOString();
  const electionObj = resolveCandidateElectionRecord(candidate);
  const electionId = String(electionObj?.id || 'elec-default');
  const windowState = isVoterRegistrationWindowOpenBackend(electionObj);
  const approvalStatus = normalizeCandidateApprovalStatus(candidate);
  const candName = String(candidate?.name || candidate?.full_name || 'Candidate').trim();

  // 1. Rejected / Disqualified candidates must NEVER be enrolled
  if (approvalStatus === 'rejected') {
    const updatedCand = {
      ...candidate,
      electionId,
      voterRegistrationStatus: 'not_eligible',
      voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
      voterRegistrationMissingFields: [],
      voterRegistrationError: 'Disqualified or rejected candidates are not eligible for automatic voter registration.',
    };
    const auditLog = {
      id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName,
      actorRole: 'Admin',
      action: 'CANDIDATE_AUTO_VOTER_REG_NOT_ELIGIBLE',
      details: `Automatic voter registration withheld for "${candName}" (Candidate ID: ${candidate.id}) — status is ${String(candidate.status || 'rejected').toUpperCase()}.`,
      candidateId: candidate.id,
      electionId,
      registrationSource: SERVER_CANDIDATE_REG_SOURCE,
      ordinaryWindowOpen: windowState.open,
      result: 'NOT_ELIGIBLE',
      ipAddress,
      timestamp: nowIso,
      type: 'candidate',
    };
    await executeCandidateVoterTransaction({ candidate: updatedCand, voter: null, auditLog }, memoryStore);
    broadcastDataChange('candidate_updated', { candidate: updatedCand });
    broadcastDataChange('audit_log_created', { log: auditLog });
    return {
      candidate: updatedCand,
      voter: null,
      status: 'not_eligible',
      isNewVoter: false,
      message: updatedCand.voterRegistrationError,
    };
  }

  // 2. Unapproved / Pending candidates wait for explicit approval/clearance
  if (approvalStatus === 'pending') {
    const updatedCand = {
      ...candidate,
      electionId,
      voterRegistrationStatus: 'pending_candidate_approval',
      voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
      voterRegistrationMissingFields: [],
      voterRegistrationError: 'Voter enrollment is queued and will execute automatically upon candidate approval/clearance.',
    };
    const auditLog = {
      id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName,
      actorRole: 'Admin',
      action: 'CANDIDATE_AUTO_VOTER_REG_PENDING',
      details: `Candidate "${candName}" (ID: ${candidate.id}) saved as Pending. Automatic voter enrollment deferred until cleared/approved.`,
      candidateId: candidate.id,
      electionId,
      registrationSource: SERVER_CANDIDATE_REG_SOURCE,
      ordinaryWindowOpen: windowState.open,
      result: 'PENDING_APPROVAL',
      ipAddress,
      timestamp: nowIso,
      type: 'candidate',
    };
    await executeCandidateVoterTransaction({ candidate: updatedCand, voter: null, auditLog }, memoryStore);
    broadcastDataChange('candidate_updated', { candidate: updatedCand });
    broadcastDataChange('audit_log_created', { log: auditLog });
    return {
      candidate: updatedCand,
      voter: null,
      status: 'pending_candidate_approval',
      isNewVoter: false,
      message: updatedCand.voterRegistrationError,
    };
  }

  // 3. Cleared / Approved Candidate — Enforce age eligibility if DOB is supplied
  if (candidate?.dateOfBirth) {
    const dobCheck = computeAgeYearsServer(candidate.dateOfBirth);
    if (dobCheck.valid && dobCheck.age < 18) {
      const updatedCand = {
        ...candidate,
        electionId,
        voterRegistrationStatus: 'not_eligible',
        voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
        voterRegistrationMissingFields: [],
        voterRegistrationError: `Candidate (${dobCheck.age} yrs) does not meet the mandatory minimum voting age of 18 years.`,
      };
      const auditLog = {
        id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName,
        actorRole: 'Admin',
        action: 'CANDIDATE_AUTO_VOTER_REG_NOT_ELIGIBLE',
        details: `Automatic voter registration denied for "${candName}" (ID: ${candidate.id}): minimum age 18 requirement not met (${dobCheck.age} yrs).`,
        candidateId: candidate.id,
        electionId,
        registrationSource: SERVER_CANDIDATE_REG_SOURCE,
        ordinaryWindowOpen: windowState.open,
        result: 'AGE_INELIGIBLE',
        ipAddress,
        timestamp: nowIso,
        type: 'candidate',
      };
      await executeCandidateVoterTransaction({ candidate: updatedCand, voter: null, auditLog }, memoryStore);
      broadcastDataChange('candidate_updated', { candidate: updatedCand });
      broadcastDataChange('audit_log_created', { log: auditLog });
      return {
        candidate: updatedCand,
        voter: null,
        status: 'not_eligible',
        isNewVoter: false,
        message: updatedCand.voterRegistrationError,
      };
    }
  }

  // 4. Deduplication Check: Check if candidate is already registered as a voter in this election
  const existingMatch = findMatchingExistingVoterForCandidate(candidate, electionId);
  if (existingMatch.conflictError) {
    const updatedCand = {
      ...candidate,
      electionId,
      voterRegistrationStatus: 'failed',
      voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
      voterRegistrationMissingFields: [],
      voterRegistrationError: existingMatch.conflictError,
    };
    const auditLog = {
      id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName,
      actorRole: 'Admin',
      action: 'CANDIDATE_AUTO_VOTER_REG_FAILED',
      details: `Automatic voter registration failed for "${candName}" (ID: ${candidate.id}): ${existingMatch.conflictError}`,
      candidateId: candidate.id,
      electionId,
      registrationSource: SERVER_CANDIDATE_REG_SOURCE,
      result: 'FAILED_CONFLICT',
      ipAddress,
      timestamp: nowIso,
      type: 'candidate',
    };
    await executeCandidateVoterTransaction({ candidate: updatedCand, voter: null, auditLog }, memoryStore);
    broadcastDataChange('candidate_updated', { candidate: updatedCand });
    broadcastDataChange('audit_log_created', { log: auditLog });
    return {
      candidate: updatedCand,
      voter: null,
      status: 'failed',
      isNewVoter: false,
      message: existingMatch.conflictError,
    };
  }

  if (existingMatch.voter) {
    const existingVoter = existingMatch.voter;
    const phoneCheck = normalizeWhatsAppPhone(candidate?.phone);
    const dobCheck = computeAgeYearsServer(candidate?.dateOfBirth);
    const normGender = normalizeGenderValue(candidate?.gender);
    const candConstituency = String(candidate?.constituency || candidate?.department || '').trim();
    const candPhoto = String(candidate?.photoUrl || candidate?.photo || candidate?.passportPhoto || '').trim();
    const candEmail = String(candidate?.email || '').trim().toLowerCase();

    // Preserve existing Voter ID, PIN, hasVoted, and status; backfill only missing fields
    const updatedVoter = {
      ...existingVoter,
      electionId: existingVoter.electionId || electionId,
      fullName: existingVoter.fullName || existingVoter.name || candName,
      name: existingVoter.name || existingVoter.fullName || candName,
      email: existingVoter.email || candEmail,
      phone: existingVoter.phone || (phoneCheck.valid ? phoneCheck.e164 : existingVoter.phoneNumber || ''),
      phoneNumber: existingVoter.phoneNumber || existingVoter.phone || (phoneCheck.valid ? phoneCheck.e164 : ''),
      dateOfBirth: existingVoter.dateOfBirth || (dobCheck.valid ? dobCheck.iso : undefined),
      gender:
        existingVoter.gender && existingVoter.gender !== 'Not Specified'
          ? existingVoter.gender
          : normGender || existingVoter.gender || 'Not Specified',
      constituency: existingVoter.constituency || candConstituency || existingVoter.department || '',
      department: existingVoter.department || candConstituency || 'General Electoral Roll',
      address: existingVoter.address || candidate?.address || '',
      passportPhoto: existingVoter.passportPhoto || existingVoter.photo || candPhoto,
      photo: existingVoter.photo || existingVoter.passportPhoto || candPhoto,
      voterPassportPhoto: existingVoter.voterPassportPhoto || existingVoter.passportPhoto || candPhoto,
      registrationSource: existingVoter.registrationSource || 'STAFF_DESK',
      registration_source: existingVoter.registration_source || existingVoter.registrationSource || 'STAFF_DESK',
      linkedCandidateId: candidate.id,
      linkedCandidateName: candName,
      isCandidateVoter: true,
    };

    const wasAlreadyAutoCreated =
      existingVoter.registrationSource === SERVER_CANDIDATE_REG_SOURCE &&
      candidate?.voterRegistrationStatus === 'automatically_registered';

    const resolvedStatus = wasAlreadyAutoCreated ? 'automatically_registered' : 'already_registered';
    const updatedCand = {
      ...candidate,
      electionId,
      voterRegistrationStatus: resolvedStatus,
      voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
      linkedVoterId: existingVoter.voterId,
      linkedVoterRecordId: existingVoter.id,
      voterRegistrationMissingFields: [],
      voterRegistrationError: undefined,
      voterRegisteredAt: candidate?.voterRegisteredAt || existingVoter.registeredAt || nowIso,
    };

    const auditLog = {
      id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName,
      actorRole: 'Admin',
      action: 'CANDIDATE_EXISTING_VOTER_LINKED',
      details: `Candidate "${candName}" (${candidate.id}) linked to existing voter ${existingVoter.voterId} (Election: ${electionId}, Source: ${SERVER_CANDIDATE_REG_SOURCE}, Ordinary Window Open: ${windowState.open}). Existing Voter ID & PIN preserved with zero duplicates.`,
      candidateId: candidate.id,
      voterId: existingVoter.voterId,
      electionId,
      registrationDateTime: nowIso,
      registrationSource: SERVER_CANDIDATE_REG_SOURCE,
      linkageMode: 'EXISTING_VOTER_LINKED',
      ordinaryWindowOpen: windowState.open,
      result: 'SUCCESS',
      ipAddress,
      timestamp: nowIso,
      type: 'candidate',
    };

    const txnRes = await executeCandidateVoterTransaction(
      { candidate: updatedCand, voter: updatedVoter, isNewVoter: false, auditLog },
      memoryStore
    );

    if (!txnRes.success) {
      const failedCand = {
        ...candidate,
        electionId,
        voterRegistrationStatus: 'failed',
        voterRegistrationError: txnRes.message || 'Failed to link existing voter record.',
      };
      memoryStore.candidates = memoryStore.candidates.map((c) => (c.id === failedCand.id ? failedCand : c));
      await persistToSupabase('candidates', failedCand.id, failedCand);
      broadcastDataChange('candidate_updated', { candidate: failedCand });
      return {
        candidate: failedCand,
        voter: null,
        status: 'failed',
        isNewVoter: false,
        message: failedCand.voterRegistrationError,
      };
    }

    broadcastDataChange('candidate_updated', { candidate: updatedCand });
    broadcastDataChange('voter_updated', { voter: updatedVoter });
    broadcastDataChange('audit_log_created', { log: auditLog });

    return {
      candidate: updatedCand,
      voter: updatedVoter,
      status: resolvedStatus,
      isNewVoter: false,
      message: `Linked to existing registered voter ${existingVoter.voterId} without creating duplicates.`,
    };
  }

  // 5. New Voter Enrollment — Validate all mandatory voter eligibility fields strictly (no fabricated data)
  const fieldCheck = validateMandatoryVoterFieldsForCandidate(candidate);
  if (fieldCheck.underage) {
    const updatedCand = {
      ...candidate,
      electionId,
      voterRegistrationStatus: 'not_eligible',
      voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
      voterRegistrationMissingFields: [],
      voterRegistrationError: fieldCheck.errorMessage,
    };
    const auditLog = {
      id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName,
      actorRole: 'Admin',
      action: 'CANDIDATE_AUTO_VOTER_REG_NOT_ELIGIBLE',
      details: `Automatic voter registration denied for "${candName}" (${candidate.id}): ${fieldCheck.errorMessage}`,
      candidateId: candidate.id,
      electionId,
      registrationSource: SERVER_CANDIDATE_REG_SOURCE,
      result: 'AGE_INELIGIBLE',
      ipAddress,
      timestamp: nowIso,
      type: 'candidate',
    };
    await executeCandidateVoterTransaction({ candidate: updatedCand, voter: null, auditLog }, memoryStore);
    broadcastDataChange('candidate_updated', { candidate: updatedCand });
    broadcastDataChange('audit_log_created', { log: auditLog });
    return {
      candidate: updatedCand,
      voter: null,
      status: 'not_eligible',
      isNewVoter: false,
      message: fieldCheck.errorMessage || 'Not eligible.',
    };
  }

  if (!fieldCheck.valid) {
    const updatedCand = {
      ...candidate,
      electionId,
      voterRegistrationStatus: 'incomplete',
      voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
      voterRegistrationMissingFields: fieldCheck.missingFields,
      voterRegistrationError: fieldCheck.errorMessage,
    };
    const auditLog = {
      id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName,
      actorRole: 'Admin',
      action: 'CANDIDATE_AUTO_VOTER_REG_INCOMPLETE',
      details: `Candidate "${candName}" (${candidate.id}) registered, but automatic voter enrollment is INCOMPLETE. Missing mandatory voter fields: ${fieldCheck.missingFields.join(', ')}.`,
      candidateId: candidate.id,
      electionId,
      missingFields: fieldCheck.missingFields,
      registrationSource: SERVER_CANDIDATE_REG_SOURCE,
      ordinaryWindowOpen: windowState.open,
      result: 'INCOMPLETE',
      ipAddress,
      timestamp: nowIso,
      type: 'candidate',
    };
    await executeCandidateVoterTransaction({ candidate: updatedCand, voter: null, auditLog }, memoryStore);
    broadcastDataChange('candidate_updated', { candidate: updatedCand });
    broadcastDataChange('audit_log_created', { log: auditLog });
    return {
      candidate: updatedCand,
      voter: null,
      status: 'incomplete',
      isNewVoter: false,
      message: fieldCheck.errorMessage || 'Voter registration incomplete.',
    };
  }

  // 6. All mandatory fields verified -> Create genuine Voter record using official VTR-ID & 6-digit PIN mechanism
  // Bypasses ONLY ordinary voter registration open/closed date restriction via trusted server constant
  const assignedVoterId = generateNextShortVoterIdServer(fieldCheck.normalized.fullName, memoryStore.voters);
  const plainPin = String(Math.floor(100000 + Math.random() * 900000));
  const pinHash = hashPassword(plainPin);
  const voterRecordId = `vtr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const officerLabel = actorName || 'Candidate Auto-Enrollment';

  const newVoter = {
    id: voterRecordId,
    voterId: assignedVoterId,
    electionId,
    fullName: fieldCheck.normalized.fullName,
    name: fieldCheck.normalized.fullName,
    voterPassportPhoto: fieldCheck.normalized.photoUrl,
    passportPhoto: fieldCheck.normalized.photoUrl,
    photo: fieldCheck.normalized.photoUrl,
    registrationDate: nowIso,
    registeredAt: nowIso,
    registrationOfficer: officerLabel,
    registeredByStaffName: officerLabel,
    gender: fieldCheck.normalized.gender,
    dateOfBirth: fieldCheck.normalized.dateOfBirthIso,
    phoneNumber: fieldCheck.normalized.phone,
    phone: fieldCheck.normalized.phone,
    email: fieldCheck.normalized.email,
    constituency: fieldCheck.normalized.constituency,
    department: fieldCheck.normalized.constituency,
    address: String(candidate?.address || '').trim(),
    cameraDeviceUsed: 'Candidate Profile Portrait',
    cameraType: 'Candidate Profile Portrait',
    voterPin: plainPin,
    pin: plainPin,
    pinHash,
    lastAuthenticationMethod: 'pin',
    lastVerificationTime: nowIso,
    verificationAttempts: 0,
    hasVoted: false,
    votedAt: null,
    status: 'registered',
    votingStatus: 'Not Voted',
    voting_status: 'not_voted',
    registrationSource: SERVER_CANDIDATE_REG_SOURCE,
    registration_source: SERVER_CANDIDATE_REG_SOURCE,
    linkedCandidateId: candidate.id,
    linkedCandidateName: fieldCheck.normalized.fullName,
    isCandidateVoter: true,
  };

  const updatedCand = {
    ...candidate,
    electionId,
    voterRegistrationStatus: 'automatically_registered',
    voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
    linkedVoterId: newVoter.voterId,
    linkedVoterRecordId: newVoter.id,
    voterRegistrationMissingFields: [],
    voterRegistrationError: undefined,
    voterRegisteredAt: nowIso,
  };

  const auditLog = {
    id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    actorName: officerLabel,
    actorRole: 'Admin',
    action: 'CANDIDATE_AUTO_VOTER_REGISTERED',
    details: `Candidate "${fieldCheck.normalized.fullName}" (${candidate.id}) automatically enrolled in official voter register as ${newVoter.voterId} (Election: ${electionId}, Source: ${SERVER_CANDIDATE_REG_SOURCE}, Ordinary Registration Window Open: ${windowState.open}).`,
    candidateId: candidate.id,
    voterId: newVoter.voterId,
    electionId,
    registrationDateTime: nowIso,
    registrationSource: SERVER_CANDIDATE_REG_SOURCE,
    linkageMode: 'NEW_VOTER_CREATED',
    ordinaryWindowOpen: windowState.open,
    result: 'SUCCESS',
    ipAddress,
    timestamp: nowIso,
    type: 'candidate',
  };

  const txnRes = await executeCandidateVoterTransaction(
    { candidate: updatedCand, voter: newVoter, isNewVoter: true, auditLog },
    memoryStore
  );

  if (!txnRes.success) {
    const failedCand = {
      ...candidate,
      electionId,
      voterRegistrationStatus: 'failed',
      voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
      voterRegistrationError: txnRes.message || 'Atomic database transaction failed while enrolling voter.',
    };
    const failLog = {
      id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName: officerLabel,
      actorRole: 'Admin',
      action: 'CANDIDATE_AUTO_VOTER_REG_FAILED',
      details: `Automatic voter registration failed for "${fieldCheck.normalized.fullName}" (${candidate.id}): ${failedCand.voterRegistrationError}`,
      candidateId: candidate.id,
      electionId,
      registrationSource: SERVER_CANDIDATE_REG_SOURCE,
      result: 'FAILED',
      ipAddress,
      timestamp: new Date().toISOString(),
      type: 'candidate',
    };
    memoryStore.candidates = memoryStore.candidates.map((c) => (c.id === failedCand.id ? failedCand : c));
    memoryStore.auditLogs.unshift(failLog);
    await persistToSupabase('candidates', failedCand.id, failedCand);
    await persistToSupabase('audit_logs', failLog.id, failLog);
    broadcastDataChange('candidate_updated', { candidate: failedCand });
    broadcastDataChange('audit_log_created', { log: failLog });
    return {
      candidate: failedCand,
      voter: null,
      status: 'failed',
      isNewVoter: false,
      message: failedCand.voterRegistrationError,
    };
  }

  broadcastDataChange('candidate_updated', { candidate: updatedCand });
  broadcastDataChange('voter_created', { voter: newVoter });
  broadcastDataChange('audit_log_created', { log: auditLog });

  return {
    candidate: updatedCand,
    voter: newVoter,
    status: 'automatically_registered',
    isNewVoter: true,
    plainPin,
    message: `Automatically registered as voter ${newVoter.voterId} (Ordinary voter registration window ${windowState.open ? 'open' : 'overridden exclusively for candidate'}).`,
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

    const autoReg = await processCandidateAutomaticVoterRegistration({
      candidate: newCand,
      actorName,
      ipAddress: clientIp,
    });

    broadcastDataChange('candidate_created', { candidate: autoReg.candidate });
    res.json({
      success: true,
      candidate: autoReg.candidate,
      data: autoReg.candidate,
      autoVoterRegistration: {
        status: autoReg.status,
        isNewVoter: autoReg.isNewVoter,
        voter: autoReg.voter,
        plainPin: autoReg.plainPin,
        message: autoReg.message,
      },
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

    // Do not allow client payloads to tamper with server-derived voter linkage fields directly
    delete updates.voterRegistrationStatus;
    delete updates.voterRegistrationSource;
    delete updates.linkedVoterId;
    delete updates.linkedVoterRecordId;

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

    const autoReg = await processCandidateAutomaticVoterRegistration({
      candidate: merged,
      actorName,
      ipAddress: clientIp,
    });

    res.json({
      success: true,
      candidate: autoReg.candidate,
      data: autoReg.candidate,
      autoVoterRegistration: {
        status: autoReg.status,
        isNewVoter: autoReg.isNewVoter,
        voter: autoReg.voter,
        plainPin: autoReg.plainPin,
        message: autoReg.message,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Complete Missing Mandatory Voter Details & Trigger Automatic Enrollment for Candidate (Admin / Super Admin Only)
app.post('/api/candidates/:id/voter-registration/complete', async (req, res) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  try {
    const candidate = findCandidateByIdentifier(req.params.id);
    if (!candidate) {
      return res.status(404).json({ success: false, message: 'Candidate record not found.' });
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
    const autoReg = await processCandidateAutomaticVoterRegistration({
      candidate: merged,
      actorName,
      ipAddress: clientIp,
    });

    const isSuccess =
      autoReg.status === 'automatically_registered' || autoReg.status === 'already_registered';
    return res.status(isSuccess ? 200 : 400).json({
      success: isSuccess,
      candidate: autoReg.candidate,
      autoVoterRegistration: {
        status: autoReg.status,
        isNewVoter: autoReg.isNewVoter,
        voter: autoReg.voter,
        plainPin: autoReg.plainPin,
        message: autoReg.message,
      },
      message: autoReg.message,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error?.message || 'Failed to complete voter enrollment.' });
  }
});

// Retry Automatic Voter Registration for Candidate (Admin / Super Admin Only)
app.post('/api/candidates/:id/voter-registration/retry', async (req, res) => {
  const session = requireCandidateAdminAuth(req, res);
  if (!session) return;

  try {
    const candidate = findCandidateByIdentifier(req.params.id);
    if (!candidate) {
      return res.status(404).json({ success: false, message: 'Candidate record not found.' });
    }

    const actorName = session.user?.name || session.user?.username || 'Administrator';
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const autoReg = await processCandidateAutomaticVoterRegistration({
      candidate,
      actorName,
      ipAddress: clientIp,
    });

    return res.json({
      success: autoReg.status === 'automatically_registered' || autoReg.status === 'already_registered',
      candidate: autoReg.candidate,
      autoVoterRegistration: {
        status: autoReg.status,
        isNewVoter: autoReg.isNewVoter,
        voter: autoReg.voter,
        plainPin: autoReg.plainPin,
        message: autoReg.message,
      },
      message: autoReg.message,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error?.message || 'Retry failed.' });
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

  // Fast-path: If no pagination, search, or filtering parameters are passed, return full list for backward compatibility
  if (!page && !limit && !search && !status && !votingStatus) {
    return res.json({
      success: true,
      voters: memoryStore.voters,
      data: memoryStore.voters,
      total: memoryStore.voters.length,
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

  // 6. Payload Optimization: Strip raw 5MB photo blobs in summary mode to drastically boost network speed
  const formattedVoters = paginatedSlice.map((v) => {
    const { pin: _p, pinHash: _ph, ...safe } = v;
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
    const { pin: _p, pinHash: _ph, ...safeVoter } = voter;
    res.json({ success: true, voter: safeVoter, data: safeVoter });
  } else {
    res.status(404).json({ success: false, message: 'Voter not found.' });
  }
});

// Batch Voters Registration Endpoint (Strictly enforces ordinary voter registration schedule)
app.post('/api/voters/batch', async (req, res) => {
  try {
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

    let maxSeq = 1000;
    for (const v of memoryStore.voters) {
      const m = (v?.voterId || '').match(/VTR-(\d+)/i);
      if (m && m[1]) {
        const num = parseInt(m[1], 10);
        if (!isNaN(num) && num > maxSeq && num < 100000) maxSeq = num;
      }
    }

    const processedVoters: any[] = [];
    for (const item of rawVotersList) {
      const sanitized = sanitizeForUppercaseStorage(item);
      maxSeq++;
      const name = (sanitized.fullName || sanitized.name || '').trim();
      const initial = (name ? name.charAt(0).toUpperCase() : 'D') || 'D';
      const newVoter = {
        ...sanitized,
        id: sanitized.id || `voter-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        voterId: sanitized.voterId || `VTR-${maxSeq}${initial}`,
        status: sanitized.status || 'registered',
        hasVoted: Boolean(sanitized.hasVoted),
        registeredAt: sanitized.registeredAt || new Date().toISOString(),
        registrationSource: 'BATCH_IMPORT',
        registration_source: 'BATCH_IMPORT',
      };

      if (newVoter.pin) {
        newVoter.pinHash = hashPassword(newVoter.pin);
      }
      if (newVoter.phone) {
        newVoter.phone = formatNigerianPhoneServer(newVoter.phone);
      }

      processedVoters.push(newVoter);
    }

    memoryStore.voters.push(...processedVoters);
    await persistBatchVotersToSupabase(processedVoters);

    // Increment staff registration count if staffId is provided
    if (staffId && memoryStore.staff) {
      const staffMember = memoryStore.staff.find((s) => s.id === staffId || s.staffId === staffId);
      if (staffMember) {
        staffMember.registeredCount = (staffMember.registeredCount || 0) + processedVoters.length;
        await persistToSupabase('staff', staffMember.id, staffMember);
      }
    }

    broadcastDataChange('voters_batch_created', {
      count: processedVoters.length,
      voters: processedVoters,
    });
    res.json({
      success: true,
      count: processedVoters.length,
      voters: processedVoters,
      message: `Successfully processed and persisted ${processedVoters.length} voter records.`,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Voter PIN Regeneration & Update Endpoints (PATCH/POST/PUT)
const handleVoterPinUpdate = async (req: express.Request, res: express.Response) => {
  try {
    const id = req.params.id;
    const { pin, pinHash } = req.body || {};
    const idx = memoryStore.voters.findIndex((v) => v.id === id || v.voterId === id);

    if (idx >= 0) {
      const updatedPin = pin || Math.floor(100000 + Math.random() * 900000).toString();
      const updatedHash = pinHash || hashPassword(updatedPin);

      memoryStore.voters[idx].pin = updatedPin;
      memoryStore.voters[idx].pinHash = updatedHash;
      await persistToSupabase('voters', memoryStore.voters[idx].id, memoryStore.voters[idx]);
      broadcastDataChange('voter_updated', { voter: memoryStore.voters[idx] });

      res.json({
        success: true,
        message: 'Voter security PIN updated successfully.',
        pin: updatedPin,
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

    // Strictly enforce ordinary voter registration schedule server-side
    const windowCheck = isVoterRegistrationWindowOpenBackend();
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
          error: 'Voter already exists in the system.',
          message: 'Voter already exists in the system.',
        });
      }
    }

    // 2. Check for duplicate email address
    if (email) {
      const duplicateEmail = memoryStore.voters.some(
        (v) => v && v.email && v.email.trim().toLowerCase() === email
      );
      if (duplicateEmail) {
        return res.status(400).json({
          success: false,
          error: 'Voter already exists in the system.',
          message: 'Voter already exists in the system.',
        });
      }
    }

    // 3. Check for duplicate phone number
    if (formattedPhone && formattedPhone !== 'N/A') {
      const duplicatePhone = memoryStore.voters.some((v) => {
        const p = v?.phoneNumber || v?.phone;
        return p && formatNigerianPhoneServer(p) === formattedPhone;
      });
      if (duplicatePhone) {
        return res.status(400).json({
          success: false,
          error: 'Voter already exists in the system.',
          message: 'Voter already exists in the system.',
        });
      }
    }

    const data = sanitizeForUppercaseStorage(rawData);
    const assignedFullName = (data.fullName || data.name || rawData.fullName || rawData.name || '').trim();
    const nameInitial = (assignedFullName ? assignedFullName.charAt(0).toUpperCase() : 'D') || 'D';

    let assignedVoterId = (voterId || '').trim();
    if (!assignedVoterId) {
      let maxSeq = 1000;
      for (const v of memoryStore.voters) {
        const m = (v?.voterId || '').match(/VTR-(\d+)/i);
        if (m && m[1]) {
          const num = parseInt(m[1], 10);
          if (!isNaN(num) && num > maxSeq && num < 100000) maxSeq = num;
        }
      }
      assignedVoterId = `VTR-${maxSeq + 1}${nameInitial}`;
    }

    const effectivePin = (data.voterPin || data.pin || String(Math.floor(100000 + Math.random() * 900000))).trim();
    const passportPhoto = data.voterPassportPhoto || data.passportPhoto || data.photo || data.facialPhotoUrl || rawData.voterPassportPhoto || rawData.passportPhoto || rawData.photo || '';
    const dateOfBirth = data.dateOfBirth ? new Date(data.dateOfBirth).toISOString() : null;
    const registrationDate = data.registrationDate ? new Date(data.registrationDate).toISOString() : new Date().toISOString();
    const registrationOfficer = (data.registrationOfficer || data.registeredByStaffName || data.staffName || 'Registration Officer').toString();
    const activeElection = resolveCandidateElectionRecord();

    const newVoter = {
      // Supabase voter fields:
      electionId: data.electionId || String(activeElection?.id || 'elec-default'),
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

      voterPin: effectivePin,
      lastAuthenticationMethod: 'pin',
      lastVerificationTime: data.lastVerificationTime ? new Date(data.lastVerificationTime) : new Date(),
      verificationAttempts: Number(data.verificationAttempts || 0),

      hasVoted: false,
      votedAt: null,
      status: data.status || 'registered',
      registrationSource: 'STAFF_DESK',
      registration_source: 'STAFF_DESK',
      isCandidateVoter: false,

      // Compatibility fields:
      cameraType: (data.cameraDeviceUsed || data.cameraType || 'Device Camera').toString(),
      id: data.id || `voter-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: assignedFullName,
      phone: formattedPhone || rawPhone,
      pin: effectivePin,
      pinHash: hashPassword(effectivePin),
      photo: passportPhoto,
      registeredAt: registrationDate,
      votingStatus: 'Not Voted',
      voting_status: 'not_voted',
      registeredByStaffId: data.staffId || data.registeredByStaffId,
      registeredByStaffName: registrationOfficer,
    };

    memoryStore.voters.unshift(newVoter);
    await persistToSupabase('voters', newVoter.id, newVoter);

    // Add Audit Log
    const auditLog = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      actorName: newVoter.registeredByStaffName || 'Registration Officer',
      actorRole: 'Staff',
      action: 'VOTER_REGISTRATION',
      details: `Voter ${newVoter.fullName} (${newVoter.voterId}) registered with camera photograph and secure 6-digit Voting PIN.`,
      ipAddress: (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1',
      timestamp: new Date().toISOString(),
      type: 'voter',
      status: 'SUCCESS',
    };
    memoryStore.auditLogs.unshift(auditLog);
    await persistToSupabase('audit_logs', auditLog.id, auditLog);

    broadcastDataChange('voter_created', { voter: newVoter });
    res.json({ success: true, voter: newVoter, data: newVoter, plainPin: effectivePin });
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
      delete updates.pinHash;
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
      broadcastDataChange('voter_updated', { voter: memoryStore.voters[idx] });
      res.json({ success: true, voter: memoryStore.voters[idx], data: memoryStore.voters[idx] });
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
      memoryStore.voters[idx].status = status || (memoryStore.voters[idx].status === 'registered' ? 'disabled' : 'registered');
      const canonicalId = memoryStore.voters[idx].id || id;
      await persistToSupabase('voters', canonicalId, memoryStore.voters[idx]);
      broadcastDataChange('voter_status_changed', { id: canonicalId, status: memoryStore.voters[idx].status });
      res.json({ success: true, voter: memoryStore.voters[idx] });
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
    let voterId = data.voterId;
    let selections: Record<string, string> = data.selections;
    const electionId = data.electionId;
    const receiptId = data.receiptId;
    const checkout = data.checkout;
    const biometricData = data.biometricData;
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
    } else if (data.positionId && (data.candidateId || data.aspirantId)) {
      // Single vote payload
      if (!selections) {
        selections = { [data.positionId]: data.candidateId || data.aspirantId };
      }
    }

    if (!voterId) {
      return res.status(400).json({ success: false, message: 'Voter ID is required to record ballot.' });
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

// Reset Demo / DB Endpoints
app.post('/api/db/reset', async (_req, res) => {
  try {
    memoryStore.elections = [JSON.parse(JSON.stringify(DEFAULT_ELECTION))];
    memoryStore.admins = [JSON.parse(JSON.stringify(DEFAULT_ADMIN))];
    memoryStore.staff = JSON.parse(JSON.stringify(DEFAULT_STAFF));
    memoryStore.positions = JSON.parse(JSON.stringify(DEFAULT_POSITIONS));
    memoryStore.candidates = JSON.parse(JSON.stringify(DEFAULT_CANDIDATES));
    memoryStore.voters = JSON.parse(JSON.stringify(DEFAULT_VOTERS));
    memoryStore.votes = [];
    memoryStore.checkouts = [];
    memoryStore.auditLogs = JSON.parse(JSON.stringify(DEFAULT_AUDIT_LOGS));

    await syncMemoryToSupabase(memoryStore);
    broadcastDataChange('db_reset', {});
    res.json({ success: true, message: 'Database reset to default data complete.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/reset-demo', async (_req, res) => {
  try {
    memoryStore.elections = [JSON.parse(JSON.stringify(DEFAULT_ELECTION))];
    memoryStore.admins = [JSON.parse(JSON.stringify(DEFAULT_ADMIN))];
    memoryStore.staff = JSON.parse(JSON.stringify(DEFAULT_STAFF));
    memoryStore.positions = JSON.parse(JSON.stringify(DEFAULT_POSITIONS));
    memoryStore.candidates = JSON.parse(JSON.stringify(DEFAULT_CANDIDATES));
    memoryStore.voters = JSON.parse(JSON.stringify(DEFAULT_VOTERS));
    memoryStore.votes = [];
    memoryStore.checkouts = [];
    memoryStore.auditLogs = JSON.parse(JSON.stringify(DEFAULT_AUDIT_LOGS));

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
// CANDIDATE REGISTRATION PDF & WHATSAPP DELIVERY ENDPOINTS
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

function normalizeWhatsAppPhone(rawPhone: unknown): { valid: boolean; digits: string; e164: string } {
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

export default app;
