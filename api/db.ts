import { createClient, SupabaseClient } from '@supabase/supabase-js';

declare global {
  var _supabaseClient: SupabaseClient | undefined;
  var _supabaseClientUrl: string | undefined;
  var _supabaseClientKey: string | undefined;
}

let isConnected = false;
let lastError: string | null = null;
let lastSyncTimestamp: string | null = null;
let isHydratingPromise: Promise<boolean> | null = null;
let lastLoggedHydrationError: string | null = null;

const VALID_TABLES = new Set([
  'elections',
  'admins',
  'staff',
  'positions',
  'candidates',
  'voters',
  'votes',
  'checkouts',
  'audit_logs',
  'hero_banners',
  'banner_media',
  'candidate_deliveries',
  'voter_photo_records',
  'system_meta',
  'system_events',
]);

function normalizeEnvValue(val?: string): string {
  return String(val || '').trim().replace(/^['"]|['"]$/g, '');
}

export function getSupabaseUrl(): string {
  return normalizeEnvValue(process.env.SUPABASE_URL);
}

export function getSupabaseServiceRoleKey(): string {
  return normalizeEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function getDetectedSupabaseEnvVars(): string[] {
  const vars: string[] = [];
  if (getSupabaseUrl()) vars.push('SUPABASE_URL');
  if (getSupabaseServiceRoleKey()) vars.push('SUPABASE_SERVICE_ROLE_KEY');
  return vars;
}

export function isSupabaseConfigured(): boolean {
  const url = getSupabaseUrl();
  const key = getSupabaseServiceRoleKey();
  return Boolean(
    url &&
      key &&
      (url.startsWith('https://') || url.startsWith('http://'))
  );
}

export function isSupabaseConnected(): boolean {
  return isConnected;
}

export function getSupabaseLastError(): string | null {
  return lastError;
}

export function extractSupabaseHostAndMask(rawUrl: string): {
  host: string | null;
  protocol: string | null;
  maskedUrl: string | null;
} {
  if (!rawUrl) return { host: null, protocol: null, maskedUrl: null };
  try {
    const parsed = new URL(rawUrl);
    return {
      host: parsed.hostname,
      protocol: parsed.protocol.replace(':', ''),
      maskedUrl: `${parsed.protocol}//${parsed.hostname}`,
    };
  } catch {
    return { host: null, protocol: null, maskedUrl: null };
  }
}

export function isNonServiceRoleKey(rawKey: string): boolean {
  const key = normalizeEnvValue(rawKey);
  if (!key) return false;
  if (key.startsWith('sb_publishable_')) return true;
  if (key.startsWith('eyJ')) {
    try {
      const parts = key.split('.');
      if (parts.length >= 2) {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        if (payload?.role && payload.role !== 'service_role') {
          return true;
        }
      }
    } catch {
      // ignore malformed JWT check
    }
  }
  return false;
}

/**
 * Lazy singleton Supabase Admin client (server-side Service Role only).
 */
export async function getSupabaseClient(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const url = getSupabaseUrl();
  const key = getSupabaseServiceRoleKey();

  if (isNonServiceRoleKey(key)) {
    isConnected = false;
    lastError =
      'SUPABASE_SERVICE_ROLE_KEY is set to a publishable/anon key. Replace it with your Secret key (sb_secret_...) or legacy service_role key.';
    return null;
  }

  if (
    global._supabaseClient &&
    global._supabaseClientUrl === url &&
    global._supabaseClientKey === key
  ) {
    return global._supabaseClient;
  }

  try {
    const client = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    global._supabaseClient = client;
    global._supabaseClientUrl = url;
    global._supabaseClientKey = key;
    return client;
  } catch (err: any) {
    isConnected = false;
    lastError = 'Unable to initialize Supabase client configuration.';
    console.warn('Supabase client init notice:', err?.message);
    return null;
  }
}

function assertValidTable(tableName: string): string {
  const normalized = String(tableName || '').trim().toLowerCase();
  if (!VALID_TABLES.has(normalized)) {
    throw new Error(`Unsupported table name: ${tableName}`);
  }
  return normalized;
}

function deduplicateList(items: any[]): any[] {
  if (!Array.isArray(items)) return [];
  const seenIds = new Set<string>();
  const result: any[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const { _id, ...clean } = item;
    const docId = clean.id || _id;
    if (!docId || seenIds.has(String(docId))) continue;
    seenIds.add(String(docId));
    result.push({ ...clean, id: String(docId) });
  }
  return result;
}

function toRow(item: any): { id: string; data: any; updated_at: string } {
  const { _id, ...clean } = item;
  const docId = String(clean.id || _id);
  return {
    id: docId,
    data: { ...clean, id: docId },
    updated_at: new Date().toISOString(),
  };
}

async function fetchAllFromTable(
  client: SupabaseClient,
  tableName: string
): Promise<any[]> {
  const table = assertValidTable(tableName);
  const { data, error } = await client
    .from(table)
    .select('id, data');

  if (error) {
    throw new Error(error.message);
  }

  return (data || []).map((row: any) => ({
    ...(row.data || {}),
    id: String(row.data?.id || row.id),
  }));
}

async function upsertRows(
  client: SupabaseClient,
  tableName: string,
  items: any[]
): Promise<void> {
  const table = assertValidTable(tableName);
  const uniqueItems = deduplicateList(items);
  if (uniqueItems.length === 0) return;

  const CHUNK_SIZE = 200;
  for (let i = 0; i < uniqueItems.length; i += CHUNK_SIZE) {
    const chunk = uniqueItems.slice(i, i + CHUNK_SIZE).map(toRow);
    const { error } = await client
      .from(table)
      .upsert(chunk, { onConflict: 'id' });
    if (error) {
      throw new Error(error.message);
    }
  }
}

async function syncTableData(
  client: SupabaseClient,
  tableName: string,
  remoteDocs: any[],
  memoryDocs: any[]
): Promise<any[]> {
  const docMap = new Map<string, any>();

  for (const raw of remoteDocs || []) {
    if (!raw || typeof raw !== 'object') continue;
    const { _id, ...rest } = raw;
    const docId = rest.id || _id;
    if (docId) {
      docMap.set(String(docId), { ...rest, id: String(docId) });
    }
  }

  const missingInDb: any[] = [];
  if (Array.isArray(memoryDocs)) {
    for (const local of memoryDocs) {
      if (!local || typeof local !== 'object') continue;
      const { _id, ...clean } = local;
      const docId = clean.id || _id;
      if (docId) {
        const idStr = String(docId);
        if (!docMap.has(idStr)) {
          const item = { ...clean, id: idStr };
          docMap.set(idStr, item);
          missingInDb.push(item);
        }
      }
    }
  }

  if (missingInDb.length > 0) {
    await upsertRows(client, tableName, missingInDb).catch((err) => {
      console.warn(`Supabase seed notice for ${tableName}:`, err?.message);
    });
  }

  return Array.from(docMap.values());
}

/**
 * Get full Supabase status & diagnostics
 */
export async function getSupabaseDbStatus(memoryStore?: any) {
  const configured = isSupabaseConfigured();
  const client = await getSupabaseClient();
  const { host } = extractSupabaseHostAndMask(getSupabaseUrl());
  const dbName = host ? `supabase (${host})` : 'gvox_local_memory';

  let counts: Record<string, number> = {
    elections: memoryStore?.elections?.length || 0,
    candidates: memoryStore?.candidates?.length || 0,
    positions: memoryStore?.positions?.length || 0,
    voters: memoryStore?.voters?.length || 0,
    votes: memoryStore?.votes?.length || 0,
    checkouts: memoryStore?.checkouts?.length || 0,
    admins: memoryStore?.admins?.length || 0,
    staff: memoryStore?.staff?.length || 0,
    auditLogs: memoryStore?.auditLogs?.length || 0,
    heroBanners: memoryStore?.heroBanners?.length || 0,
  };

  let connected = false;
  if (client) {
    try {
      const tableList = [
        ['elections', 'elections'],
        ['candidates', 'candidates'],
        ['positions', 'positions'],
        ['voters', 'voters'],
        ['votes', 'votes'],
        ['checkouts', 'checkouts'],
        ['admins', 'admins'],
        ['staff', 'staff'],
        ['audit_logs', 'auditLogs'],
        ['hero_banners', 'heroBanners'],
      ] as const;

      const results = await Promise.all(
        tableList.map(async ([table, key]) => {
          const { count, error } = await client
            .from(table)
            .select('id', { count: 'exact', head: true });
          if (error) throw error;
          return [key, count ?? 0] as const;
        })
      );

      for (const [key, count] of results) {
        counts[key] = count;
      }
      connected = true;
      isConnected = true;
      lastError = null;
    } catch (err: any) {
      connected = false;
      isConnected = false;
      const rawMsg = String(err?.message || '').toLowerCase();
      if (rawMsg.includes('permission denied')) {
        lastError =
          'Supabase permission denied: ensure SUPABASE_SERVICE_ROLE_KEY is your Secret (sb_secret_...) or legacy service_role key, and run the latest supabase_schema.sql.';
      } else {
        lastError = 'Supabase tables are unreachable or not initialized yet.';
      }
    }
  }

  let message = 'Operational in local memory store mode.';
  if (connected) {
    message = `Supabase PostgreSQL connected (${host || 'cloud'})`;
  } else if (configured) {
    message = lastError || 'Supabase configured. Run supabase_schema.sql if tables are not created yet.';
  } else {
    message = 'Standalone Mode — configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to enable Supabase persistence.';
  }

  return {
    connected,
    configured,
    message,
    dbName,
    collections: [
      'elections',
      'candidates',
      'voters',
      'admins',
      'staff',
      'positions',
      'votes',
      'checkouts',
      'audit_logs',
      'hero_banners',
    ],
    counts,
    lastSync: lastSyncTimestamp,
    driver: 'supabase',
    error: lastError,
  };
}

/**
 * Hydrate in-memory store from Supabase, or seed Supabase if empty
 */
export async function hydrateFromSupabase(
  memoryStore: any,
  defaultElection: any,
  defaultAdmin: any
): Promise<boolean> {
  if (isHydratingPromise) {
    return isHydratingPromise;
  }

  isHydratingPromise = (async () => {
    try {
      const client = await getSupabaseClient();
      if (!client) return false;

      const [
        elections,
        admins,
        staff,
        positions,
        candidates,
        voters,
        votes,
        checkouts,
        auditLogs,
        heroBanners,
        systemMetaRows,
        bannerMediaDocs,
        candidateDeliveries,
      ] = await Promise.all([
        fetchAllFromTable(client, 'elections'),
        fetchAllFromTable(client, 'admins'),
        fetchAllFromTable(client, 'staff'),
        fetchAllFromTable(client, 'positions'),
        fetchAllFromTable(client, 'candidates'),
        fetchAllFromTable(client, 'voters'),
        fetchAllFromTable(client, 'votes'),
        fetchAllFromTable(client, 'checkouts'),
        fetchAllFromTable(client, 'audit_logs'),
        fetchAllFromTable(client, 'hero_banners'),
        fetchAllFromTable(client, 'system_meta').catch(() => []),
        fetchAllFromTable(client, 'banner_media').catch(() => []),
        fetchAllFromTable(client, 'candidate_deliveries').catch(() => []),
      ]);

      const bannerInitMeta = systemMetaRows.find((m: any) => m.id === 'hero_banners_init') || null;

      if (elections.length > 0 || (memoryStore.elections && memoryStore.elections.length > 0)) {
        memoryStore.elections = await syncTableData(client, 'elections', elections, memoryStore.elections);
      } else if (defaultElection) {
        const cleanElec = { ...defaultElection };
        delete (cleanElec as any)._id;
        await upsertRows(client, 'elections', [cleanElec]);
        memoryStore.elections = [cleanElec];
      }

      if (admins.length > 0 || (memoryStore.admins && memoryStore.admins.length > 0)) {
        memoryStore.admins = await syncTableData(client, 'admins', admins, memoryStore.admins);
      } else if (defaultAdmin) {
        const cleanAdmin = { ...defaultAdmin };
        delete (cleanAdmin as any)._id;
        await upsertRows(client, 'admins', [cleanAdmin]);
        memoryStore.admins = [cleanAdmin];
      }

      memoryStore.staff = await syncTableData(client, 'staff', staff, memoryStore.staff);
      memoryStore.positions = await syncTableData(client, 'positions', positions, memoryStore.positions);
      memoryStore.candidates = await syncTableData(client, 'candidates', candidates, memoryStore.candidates);
      memoryStore.voters = await syncTableData(client, 'voters', voters, memoryStore.voters);
      memoryStore.votes = await syncTableData(client, 'votes', votes, memoryStore.votes);
      memoryStore.checkouts = await syncTableData(client, 'checkouts', checkouts, memoryStore.checkouts);
      memoryStore.auditLogs = await syncTableData(client, 'audit_logs', auditLogs, memoryStore.auditLogs);
      memoryStore.candidateDeliveries = await syncTableData(
        client,
        'candidate_deliveries',
        candidateDeliveries,
        memoryStore.candidateDeliveries || []
      );

      if (heroBanners.length > 0) {
        memoryStore.heroBanners = deduplicateList(heroBanners).sort(
          (a: any, b: any) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)
        );
        if (!bannerInitMeta) {
          await upsertRows(client, 'system_meta', [
            { id: 'hero_banners_init', initialized: true, updatedAt: new Date().toISOString() },
          ]);
        }
      } else if (bannerInitMeta) {
        memoryStore.heroBanners = [];
      } else if (Array.isArray(memoryStore.heroBanners) && memoryStore.heroBanners.length > 0) {
        await upsertRows(client, 'hero_banners', memoryStore.heroBanners);
        await upsertRows(client, 'system_meta', [
          { id: 'hero_banners_init', initialized: true, updatedAt: new Date().toISOString() },
        ]);
      }

      if (Array.isArray(bannerMediaDocs) && memoryStore.bannerMedia instanceof Map) {
        for (const doc of bannerMediaDocs) {
          if (doc && doc.id && doc.dataBase64 && !memoryStore.bannerMedia.has(doc.id)) {
            memoryStore.bannerMedia.set(doc.id, {
              buffer: Buffer.from(doc.dataBase64, 'base64'),
              contentType: doc.contentType || 'image/webp',
              sizeBytes: doc.sizeBytes || 0,
              createdAt: doc.createdAt || new Date().toISOString(),
            });
          }
        }
      }

      (memoryStore as any).biometricLogs = [];
      isConnected = true;
      lastError = null;
      lastLoggedHydrationError = null;
      lastSyncTimestamp = new Date().toISOString();
      return true;
    } catch (err: any) {
      isConnected = false;
      const errMsg = String(err?.message || 'Unknown error');
      const isPermDenied = errMsg.toLowerCase().includes('permission denied');
      lastError = isPermDenied
        ? 'Supabase permission denied: use your Secret (sb_secret_...) or legacy service_role key and run the updated supabase_schema.sql.'
        : 'Supabase hydration skipped: check schema initialization and connection settings.';
      if (lastLoggedHydrationError !== errMsg) {
        lastLoggedHydrationError = errMsg;
        console.info('Supabase hydration notice:', lastError);
      }
      return false;
    } finally {
      isHydratingPromise = null;
    }
  })();

  return isHydratingPromise;
}

/**
 * Biometric storage stubs retained for API interface stability.
 */
export async function persistBiometricLog(_logData: any): Promise<any> {
  return null;
}

export async function getBiometricLogsFromSupabase(_limit: number = 100): Promise<any[]> {
  return [];
}

/**
 * Fetch a single document from a Supabase table by ID
 */
export async function getFromSupabase(tableName: string, id: string): Promise<any | null> {
  try {
    const client = await getSupabaseClient();
    if (!client) return null;
    const table = assertValidTable(tableName);
    const { data, error } = await client
      .from(table)
      .select('id, data')
      .eq('id', String(id))
      .maybeSingle();

    if (error || !data) return null;
    return { ...(data.data || {}), id: String(data.id) };
  } catch {
    return null;
  }
}

/**
 * Upsert a single document into a Supabase table
 */
export async function persistToSupabase(
  tableName: string,
  id: string,
  data: any
): Promise<boolean> {
  try {
    const client = await getSupabaseClient();
    if (!client) return false;
    const table = assertValidTable(tableName);
    const { _id, ...cleanData } = data || {};
    const docId = String(id || cleanData.id);

    const { error } = await client.from(table).upsert(
      {
        id: docId,
        data: { ...cleanData, id: docId },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (error) {
      throw new Error(error.message);
    }

    isConnected = true;
    lastError = null;
    lastSyncTimestamp = new Date().toISOString();
    return true;
  } catch (err: any) {
    console.warn(`Supabase ${tableName} persist notice:`, err?.message);
    return false;
  }
}

/**
 * Delete document from a Supabase table by primary ID or known identifier fields
 */
export async function deleteFromSupabase(
  tableName: string,
  id: string
): Promise<boolean> {
  try {
    const client = await getSupabaseClient();
    if (!client) return false;
    const table = assertValidTable(tableName);
    const target = String(id);

    const { error } = await client
      .from(table)
      .delete()
      .or(
        `id.eq.${target},data->>id.eq.${target},data->>voterId.eq.${target},data->>staffId.eq.${target},data->>receiptId.eq.${target}`
      );

    if (error) {
      // Fallback exact primary key delete if JSON filter isn't supported for specific format
      const fallback = await client.from(table).delete().eq('id', target);
      if (fallback.error) throw new Error(fallback.error.message);
    }

    lastSyncTimestamp = new Date().toISOString();
    return true;
  } catch (err: any) {
    console.warn(`Supabase ${tableName} delete notice:`, err?.message);
    return false;
  }
}

/**
 * Clear all rows in a Supabase table
 */
export async function clearSupabaseTable(tableName: string): Promise<boolean> {
  try {
    const client = await getSupabaseClient();
    if (!client) return false;
    const table = assertValidTable(tableName);
    const { error } = await client.from(table).delete().neq('id', '');
    if (error) throw new Error(error.message);
    lastSyncTimestamp = new Date().toISOString();
    return true;
  } catch (err: any) {
    console.warn(`Supabase clear table ${tableName} notice:`, err?.message);
    return false;
  }
}

/**
 * Batch upsert votes to Supabase
 */
export async function persistBatchVotesToSupabase(votesList: any[]): Promise<boolean> {
  try {
    const client = await getSupabaseClient();
    if (!client || !votesList || votesList.length === 0) return false;
    await upsertRows(client, 'votes', votesList);
    lastSyncTimestamp = new Date().toISOString();
    return true;
  } catch (err: any) {
    console.warn('Supabase votes bulk persist notice:', err?.message);
    return false;
  }
}

/**
 * Batch upsert voters to Supabase
 */
export async function persistBatchVotersToSupabase(votersList: any[]): Promise<boolean> {
  try {
    const client = await getSupabaseClient();
    if (!client || !votersList || votersList.length === 0) return false;
    await upsertRows(client, 'voters', votersList);
    lastSyncTimestamp = new Date().toISOString();
    return true;
  } catch (err: any) {
    console.warn('Supabase voters bulk persist notice:', err?.message);
    return false;
  }
}

/**
 * Wipe all election data in Supabase in child-first order and re-seed clean election configuration
 */
export async function wipeSupabaseDatabase(
  customTitle?: string,
  customOrg?: string,
  defaultElection?: any,
  _defaultAdmin?: any,
  resetMetadata?: {
    adminEmail?: string;
    adminName?: string;
    adminRole?: string;
    ipAddress?: string;
  }
): Promise<boolean> {
  try {
    const client = await getSupabaseClient();
    if (!client) return false;

    const resetLogEntry = {
      id: `sys-reset-${Date.now()}`,
      action: 'SYSTEM_FULL_RESET_INITIATED',
      timestamp: new Date().toISOString(),
      adminEmail: resetMetadata?.adminEmail || 'superadmin@ivoting.gov',
      adminName: resetMetadata?.adminName || 'Super Administrator',
      adminRole: resetMetadata?.adminRole || 'super_admin',
      ipAddress: resetMetadata?.ipAddress || '127.0.0.1',
      details:
        'Full system database reset executed by Super Administrator. All election data, voters, staff, votes, checkouts, and positions purged.',
    };

    await upsertRows(client, 'system_events', [resetLogEntry]).catch(() => {});

    const tablesToClear = [
      'votes',
      'checkouts',
      'audit_logs',
      'voters',
      'candidate_deliveries',
      'candidates',
      'staff',
      'positions',
      'elections',
    ];

    for (const table of tablesToClear) {
      await client.from(table).delete().neq('id', '');
    }

    const resetElec = {
      ...(defaultElection || {}),
      id: `elec-${Date.now()}`,
      title: customTitle || defaultElection?.title || 'OFFICIAL ELECTION PORTAL',
      organization: customOrg || defaultElection?.organization || 'I-VOTING APPLICATION',
      description: 'OFFICIAL DEMOCRATIC ELECTRONIC BALLOT PORTAL',
      status: 'active',
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      voterRegistrationStartDate: new Date().toISOString(),
      voterRegistrationEndDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date().toISOString(),
    };
    delete (resetElec as any)._id;
    await upsertRows(client, 'elections', [resetElec]);

    const initialLog = {
      id: `audit-${Date.now()}`,
      action: 'SYSTEM_RESET_COMPLETED',
      details: `System reset completed successfully by ${resetMetadata?.adminName || 'Super Administrator'}. Database initialized with clean counters.`,
      user: resetMetadata?.adminName || 'Super Administrator',
      role: 'Super Administrator',
      target: 'system',
      timestamp: new Date().toISOString(),
    };
    await upsertRows(client, 'audit_logs', [initialLog]).catch(() => {});

    lastSyncTimestamp = new Date().toISOString();
    return true;
  } catch (err: any) {
    console.warn('Supabase wipe execution notice:', err?.message);
    return false;
  }
}

/**
 * Full push sync from memoryStore to Supabase
 */
export async function syncMemoryToSupabase(memoryStore: any): Promise<boolean> {
  try {
    const client = await getSupabaseClient();
    if (!client) return false;

    await Promise.all([
      upsertRows(client, 'elections', memoryStore.elections || []),
      upsertRows(client, 'admins', memoryStore.admins || []),
      upsertRows(client, 'staff', memoryStore.staff || []),
      upsertRows(client, 'positions', memoryStore.positions || []),
      upsertRows(client, 'candidates', memoryStore.candidates || []),
      upsertRows(client, 'voters', memoryStore.voters || []),
      upsertRows(client, 'votes', memoryStore.votes || []),
      upsertRows(client, 'checkouts', memoryStore.checkouts || []),
      upsertRows(client, 'audit_logs', memoryStore.auditLogs || []),
      upsertRows(client, 'hero_banners', memoryStore.heroBanners || []),
      upsertRows(client, 'candidate_deliveries', memoryStore.candidateDeliveries || []),
    ]);

    isConnected = true;
    lastError = null;
    lastSyncTimestamp = new Date().toISOString();
    return true;
  } catch (err: any) {
    console.warn('Supabase full sync notice:', err?.message);
    return false;
  }
}

export interface VoteTransactionInput {
  voterId: string;
  selections: Record<string, string>;
  electionId?: string;
  receiptId?: string;
  checkout?: any;
  biometricData?: any;
  ipAddress?: string;
}

/**
 * Atomic Vote Transaction across Supabase & memoryStore with automatic rollback on partial write failure.
 */
export async function executeAtomicVoteTransaction(
  payload: VoteTransactionInput,
  memoryStore: any
): Promise<{
  success: boolean;
  message: string;
  receiptId?: string;
  timestamp?: string;
  voter?: any;
  votes?: any[];
  checkout?: any;
  auditLog?: any;
}> {
  const { voterId, selections, electionId, ipAddress } = payload;
  const timestamp = new Date().toISOString();
  const receiptId =
    payload.receiptId ||
    `VOTE-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;

  const voterIdx = memoryStore.voters.findIndex(
    (v: any) =>
      v &&
      (v.id === voterId ||
        v.voterId === voterId ||
        (v.email && v.email.toLowerCase() === voterId.toLowerCase()))
  );

  if (voterIdx === -1) {
    return { success: false, message: 'Voter profile not found in election database.' };
  }

  const voter = memoryStore.voters[voterIdx];

  if (voter.status === 'disabled') {
    return {
      success: false,
      message: 'Your voter account has been disabled. Please contact the election administrator.',
    };
  }

  if (voter.hasVoted || voter.votingStatus === 'Voted' || voter.voting_status === 'voted') {
    return {
      success: false,
      message:
        'You have already voted in this election. Multiple voting is strictly prohibited and prevented by the electoral security engine.',
    };
  }

  if (!selections || typeof selections !== 'object') {
    return { success: false, message: 'Invalid ballot selections payload.' };
  }

  const allPositions = Array.isArray(memoryStore.positions) ? memoryStore.positions : [];
  const allCandidates = Array.isArray(memoryStore.candidates) ? memoryStore.candidates : [];

  const contestedPositions = allPositions.filter((pos: any) => {
    if (pos.status === 'inactive') return false;
    const posCandidates = allCandidates.filter(
      (c: any) =>
        (c.positionId === pos.id || c.position_id === pos.id) &&
        c.status !== 'rejected' &&
        c.status !== 'disqualified'
    );
    return posCandidates.length > 1;
  });

  const unopposedPositions = allPositions.filter((pos: any) => {
    if (pos.status === 'inactive') return false;
    const posCandidates = allCandidates.filter(
      (c: any) =>
        (c.positionId === pos.id || c.position_id === pos.id) &&
        c.status !== 'rejected' &&
        c.status !== 'disqualified'
    );
    return posCandidates.length === 1;
  });

  const unopposedIds = new Set(unopposedPositions.map((p: any) => p.id));
  for (const posId of Object.keys(selections)) {
    if (unopposedIds.has(posId)) {
      delete selections[posId];
    }
  }

  if (contestedPositions.length > 0) {
    const unvotedContested = contestedPositions.filter((pos: any) => !selections[pos.id]);
    if (unvotedContested.length > 0) {
      const missingTitles = unvotedContested
        .map((p: any) => `"${p.title || p.position_name || 'Position'}"`)
        .join(', ');
      return {
        success: false,
        message: `Ballot incomplete: All contested positions require a vote before submission. Missing vote for: ${missingTitles}.`,
      };
    }
  } else if (Object.keys(selections).length === 0 && allPositions.length === 0) {
    return { success: false, message: 'No candidate selections provided for the ballot.' };
  }

  const targetElectionId =
    electionId ||
    memoryStore.elections.find((e: any) => e.status === 'active')?.id ||
    memoryStore.elections[0]?.id ||
    'elec-default';
  const targetElectionTitle =
    memoryStore.elections.find((e: any) => e.id === targetElectionId)?.title ||
    memoryStore.elections[0]?.title ||
    'Official Election';

  const newVotes: any[] = [];
  const candidateIncrements: string[] = [];

  for (const [posId, candId] of Object.entries(selections)) {
    const pos = memoryStore.positions.find((p: any) => p.id === posId);
    const cand = memoryStore.candidates.find((c: any) => c.id === candId);
    if (!cand) {
      return { success: false, message: `Candidate with ID ${candId} not found in database.` };
    }

    newVotes.push({
      id: `vt-${Date.now()}-${Math.floor(Math.random() * 100000)}-${posId}`,
      voterId: voter.voterId || voter.id,
      electionId: targetElectionId,
      positionId: posId,
      candidateId: candId,
      aspirantId: candId,
      positionTitle: pos?.title || pos?.position_name || '',
      candidateName: cand?.name || cand?.full_name || '',
      timestamp,
      voteTime: timestamp,
      receiptId,
    });

    candidateIncrements.push(candId);
  }

  const updatedVoter = {
    ...voter,
    hasVoted: true,
    votingStatus: 'Voted',
    voting_status: 'voted',
    votedAt: timestamp,
    votedReceiptId: receiptId,
  };

  const auditLog = {
    id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    actorName: `Voter (${voter.voterId})`,
    actorRole: 'Voter',
    action: 'CAST_VOTE',
    details: `Secret ballot cast and counted. Authenticated via Voter ID & Secure PIN. Vote Ref: ${receiptId}. Positions voted: ${newVotes.length}.`,
    voterId: voter.voterId || voter.id,
    authMethod: 'pin',
    loginTime: timestamp,
    ipAddress: ipAddress || '127.0.0.1',
    deviceInfo: 'Voting Terminal',
    verificationResult: 'success',
    votingTime: timestamp,
    timestamp,
    type: 'vote',
    status: 'SUCCESS',
  };

  const checkoutRecord = payload.checkout || {
    id: `chk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    receiptId,
    voterId: voter.voterId || voter.id,
    voterName: voter.name,
    electionId: targetElectionId,
    electionTitle: targetElectionTitle,
    selections,
    positionsCount: newVotes.length,
    timestamp,
    status: 'confirmed',
    ipAddress: ipAddress || '127.0.0.1',
    deviceType: 'standard_web',
  };

  const client = await getSupabaseClient();
  if (client) {
    const previousCandidateSnapshots = new Map<string, any>();
    try {
      // 1. Update voter
      await upsertRows(client, 'voters', [updatedVoter]);

      // 2. Insert votes
      if (newVotes.length > 0) {
        await upsertRows(client, 'votes', newVotes);
      }

      // 3. Increment candidate vote counts
      const updatedCandidates: any[] = [];
      for (const candId of candidateIncrements) {
        const cand = memoryStore.candidates.find((c: any) => c.id === candId);
        if (cand) {
          previousCandidateSnapshots.set(cand.id, { ...cand });
          updatedCandidates.push({
            ...cand,
            voteCount: (cand.voteCount || 0) + 1,
            votesCount: (cand.votesCount || 0) + 1,
          });
        }
      }
      if (updatedCandidates.length > 0) {
        await upsertRows(client, 'candidates', updatedCandidates);
      }

      // 4. Insert checkout & audit log
      await upsertRows(client, 'checkouts', [checkoutRecord]);
      await upsertRows(client, 'audit_logs', [auditLog]);

      lastSyncTimestamp = new Date().toISOString();
    } catch (writeErr: any) {
      console.error('Supabase vote write error, executing rollback:', writeErr?.message);
      try {
        for (const v of newVotes) {
          await client.from('votes').delete().eq('id', v.id);
        }
        if (previousCandidateSnapshots.size > 0) {
          await upsertRows(client, 'candidates', Array.from(previousCandidateSnapshots.values()));
        }
        await upsertRows(client, 'voters', [voter]);
        await client.from('checkouts').delete().eq('id', checkoutRecord.id);
      } catch (rollbackErr: any) {
        console.error('Supabase rollback error:', rollbackErr?.message);
      }
      return { success: false, message: 'Voting failed. Please try again.' };
    }
  }

  memoryStore.votes.push(...newVotes);
  for (const candId of candidateIncrements) {
    const cand = memoryStore.candidates.find((c: any) => c.id === candId);
    if (cand) {
      cand.voteCount = (cand.voteCount || 0) + 1;
      cand.votesCount = (cand.votesCount || 0) + 1;
    }
  }
  memoryStore.voters[voterIdx] = updatedVoter;
  memoryStore.checkouts.unshift(checkoutRecord);
  memoryStore.auditLogs.unshift(auditLog);

  return {
    success: true,
    message: 'Your vote has been recorded successfully.',
    receiptId,
    timestamp,
    voter: updatedVoter,
    votes: newVotes,
    checkout: checkoutRecord,
    auditLog,
  };
}

export interface CandidateVoterTransactionInput {
  candidate: any;
  voter?: any | null;
  isNewVoter?: boolean;
  auditLog?: any | null;
}

/**
 * Atomic Candidate + Automatic Voter Registration Transaction for Supabase & memoryStore
 */
export async function executeCandidateVoterTransaction(
  payload: CandidateVoterTransactionInput,
  memoryStore: any
): Promise<{ success: boolean; message?: string }> {
  const { candidate, voter, isNewVoter = false, auditLog } = payload;
  if (!candidate || !candidate.id) {
    return { success: false, message: 'Invalid candidate record for transaction.' };
  }

  const client = await getSupabaseClient();
  if (client) {
    const previousVoterSnapshot = voter
      ? memoryStore.voters.find(
          (v: any) => v.id === voter.id || (voter.voterId && v.voterId === voter.voterId)
        )
      : null;
    const previousCandidateSnapshot = memoryStore.candidates.find(
      (c: any) => c.id === candidate.id
    );

    try {
      await upsertRows(client, 'candidates', [candidate]);
      if (voter && voter.id) {
        await upsertRows(client, 'voters', [voter]);
      }
      if (auditLog && auditLog.id) {
        await upsertRows(client, 'audit_logs', [auditLog]);
      }
      lastSyncTimestamp = new Date().toISOString();
    } catch (writeErr: any) {
      if (isNewVoter && voter?.id && !previousVoterSnapshot) {
        try {
          await client.from('voters').delete().eq('id', voter.id);
        } catch {
          // ignore rollback failure
        }
      } else if (previousVoterSnapshot?.id) {
        try {
          await upsertRows(client, 'voters', [previousVoterSnapshot]);
        } catch {
          // ignore rollback failure
        }
      }
      if (!previousCandidateSnapshot) {
        try {
          await client.from('candidates').delete().eq('id', candidate.id);
        } catch {
          // ignore rollback failure
        }
      }
      return {
        success: false,
        message: 'Database write failed during candidate-voter synchronization.',
      };
    }
  }

  const candIdx = memoryStore.candidates.findIndex((c: any) => c.id === candidate.id);
  if (candIdx >= 0) {
    memoryStore.candidates[candIdx] = candidate;
  } else {
    memoryStore.candidates.unshift(candidate);
  }

  if (voter && voter.id) {
    const voterIdx = memoryStore.voters.findIndex(
      (v: any) => v.id === voter.id || (voter.voterId && v.voterId === voter.voterId)
    );
    if (voterIdx >= 0) {
      memoryStore.voters[voterIdx] = voter;
    } else {
      memoryStore.voters.unshift(voter);
    }
  }

  if (auditLog && auditLog.id) {
    const existsLog = memoryStore.auditLogs.some((l: any) => l.id === auditLog.id);
    if (!existsLog) {
      memoryStore.auditLogs.unshift(auditLog);
    }
  }

  return { success: true };
}

/**
 * Diagnostic test that explicitly tests Supabase connection and returns diagnostic details
 */
export async function diagnoseSupabaseConnection() {
  const rawUrl = getSupabaseUrl();
  const isConfigured = isSupabaseConfigured();
  const envVarsDetected = getDetectedSupabaseEnvVars();
  const { host, protocol, maskedUrl } = extractSupabaseHostAndMask(rawUrl);

  const timestamp = new Date().toISOString();
  const environment = {
    nodeVersion: process.version,
    isVercel: Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME),
    runtime: process.env.VERCEL ? 'Vercel Serverless Function' : 'Node.js Container/Server',
  };

  if (!isConfigured) {
    return {
      isConfigured: false,
      configuredEnvVars: envVarsDetected,
      host: null,
      protocol: null,
      dbName: 'gvox_local_memory',
      connected: false,
      pingMs: null,
      connectionError: 'Supabase credentials are not configured in environment variables.',
      errorDetails: null,
      sanitizedUrlMasked: null,
      recommendations: [
        'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your server environment variables.',
        'Run supabase_schema.sql inside your Supabase SQL Editor to create all electoral tables.',
      ],
      timestamp,
      environment,
    };
  }

  const startTime = Date.now();
  try {
    if (isNonServiceRoleKey(getSupabaseServiceRoleKey())) {
      isConnected = false;
      lastError =
        'SUPABASE_SERVICE_ROLE_KEY is a publishable/anon key instead of a Secret (sb_secret_...) or legacy service_role key.';
      return {
        isConfigured: true,
        configuredEnvVars: envVarsDetected,
        host,
        protocol,
        dbName: `supabase (${host || 'cloud'})`,
        connected: false,
        pingMs: null,
        connectionError: lastError,
        errorDetails: {
          name: 'InvalidKeyType',
          message: 'Publishable/anon keys cannot bypass Row Level Security. Use your Secret key.',
        },
        sanitizedUrlMasked: maskedUrl,
        recommendations: [
          'Replace SUPABASE_SERVICE_ROLE_KEY with your Secret key (sb_secret_...) or legacy service_role key.',
          'Run supabase_schema.sql in your Supabase Dashboard -> SQL Editor.',
        ],
        timestamp,
        environment,
      };
    }

    const client = await getSupabaseClient();
    if (!client) {
      throw new Error('Failed to create Supabase client.');
    }

    const { error } = await client
      .from('elections')
      .select('id', { count: 'exact', head: true });

    const pingMs = Date.now() - startTime;

    if (error) {
      throw new Error(error.message);
    }

    isConnected = true;
    lastError = null;

    return {
      isConfigured: true,
      configuredEnvVars: envVarsDetected,
      host,
      protocol,
      dbName: `supabase (${host || 'cloud'})`,
      connected: true,
      pingMs,
      connectionError: null,
      errorDetails: null,
      sanitizedUrlMasked: maskedUrl,
      recommendations: [
        'Supabase PostgreSQL connection is active, responsive, and properly authenticated.',
        'All electoral records synchronize across sessions and deployments.',
      ],
      timestamp,
      environment,
    };
  } catch (err: any) {
    isConnected = false;
    const rawMsg = String(err?.message || '').toLowerCase();
    const isPermDenied = rawMsg.includes('permission denied');
    lastError = isPermDenied
      ? 'Supabase permission denied: verify SUPABASE_SERVICE_ROLE_KEY is your Secret (sb_secret_...) or legacy service_role key, and run the updated supabase_schema.sql.'
      : 'Supabase connection failed or schema tables are not initialized.';
    return {
      isConfigured: true,
      configuredEnvVars: envVarsDetected,
      host,
      protocol,
      dbName: `supabase (${host || 'cloud'})`,
      connected: false,
      pingMs: null,
      connectionError: lastError,
      errorDetails: {
        name: err?.name || 'SupabaseError',
        message: isPermDenied
          ? 'PostgreSQL returned permission denied (42501). Ensure Secret key + GRANT privileges in supabase_schema.sql are applied.'
          : 'Check SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and run supabase_schema.sql.',
      },
      sanitizedUrlMasked: maskedUrl,
      recommendations: [
        'Verify SUPABASE_URL starts with https://<project-ref>.supabase.co.',
        'Verify SUPABASE_SERVICE_ROLE_KEY is your Secret key (sb_secret_...) or legacy service_role key.',
        'Run the updated supabase_schema.sql in your Supabase Dashboard -> SQL Editor.',
      ],
      timestamp,
      environment,
    };
  }
}
