import { createClient, SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { isScratchCardMode } from './votingModeUtils.js';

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
  'registration_settings',
  'electoral_team_leads',
  'team_lead_access_codes',
  'delegate_submissions',
  'community_delegates',
  'delegate_registration_codes',
  'sms_dispatch_batches',
  'sms_delivery_logs',
  'registration_audit_logs',
  'sms_provider_configs',
  'sms_campaigns',
  'sms_message_records',
  'sms_delivery_reports',
  'voter_communication_preferences',
  'sms_centre_audit_logs',
  'scratch_card_batches',
  'scratch_cards',
  'team_lead_scratch_card_requests',
  'delegate_scratch_card_allocations',
  'scratch_card_sms_logs',
  'election_reports',
  'election_report_versions',
  'certificate_templates',
  'issued_certificates',
  'certificate_verification_logs',
  'report_approval_history',
  'certificate_audit_logs',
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
        registrationSettingsRows,
        electoralTeamLeads,
        teamLeadAccessCodes,
        delegateSubmissions,
        communityDelegates,
        delegateRegistrationCodes,
        smsDispatchBatches,
        smsDeliveryLogs,
        registrationAuditLogs,
        smsProviderConfigs,
        smsCampaigns,
        smsMessageRecords,
        smsDeliveryReports,
        voterCommunicationPreferences,
        smsCentreAuditLogs,
        scratchCardBatches,
        scratchCards,
        teamLeadScratchCardRequests,
        delegateScratchCardAllocations,
        scratchCardSmsLogs,
        electionReports,
        electionReportVersions,
        certificateTemplates,
        issuedCertificates,
        certificateVerificationLogs,
        reportApprovalHistory,
        certificateAuditLogs,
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
        fetchAllFromTable(client, 'registration_settings').catch(() => []),
        fetchAllFromTable(client, 'electoral_team_leads').catch(() => []),
        fetchAllFromTable(client, 'team_lead_access_codes').catch(() => []),
        fetchAllFromTable(client, 'delegate_submissions').catch(() => []),
        fetchAllFromTable(client, 'community_delegates').catch(() => []),
        fetchAllFromTable(client, 'delegate_registration_codes').catch(() => []),
        fetchAllFromTable(client, 'sms_dispatch_batches').catch(() => []),
        fetchAllFromTable(client, 'sms_delivery_logs').catch(() => []),
        fetchAllFromTable(client, 'registration_audit_logs').catch(() => []),
        fetchAllFromTable(client, 'sms_provider_configs').catch(() => []),
        fetchAllFromTable(client, 'sms_campaigns').catch(() => []),
        fetchAllFromTable(client, 'sms_message_records').catch(() => []),
        fetchAllFromTable(client, 'sms_delivery_reports').catch(() => []),
        fetchAllFromTable(client, 'voter_communication_preferences').catch(() => []),
        fetchAllFromTable(client, 'sms_centre_audit_logs').catch(() => []),
        fetchAllFromTable(client, 'scratch_card_batches').catch(() => []),
        fetchAllFromTable(client, 'scratch_cards').catch(() => []),
        fetchAllFromTable(client, 'team_lead_scratch_card_requests').catch(() => []),
        fetchAllFromTable(client, 'delegate_scratch_card_allocations').catch(() => []),
        fetchAllFromTable(client, 'scratch_card_sms_logs').catch(() => []),
        fetchAllFromTable(client, 'election_reports').catch(() => []),
        fetchAllFromTable(client, 'election_report_versions').catch(() => []),
        fetchAllFromTable(client, 'certificate_templates').catch(() => []),
        fetchAllFromTable(client, 'issued_certificates').catch(() => []),
        fetchAllFromTable(client, 'certificate_verification_logs').catch(() => []),
        fetchAllFromTable(client, 'report_approval_history').catch(() => []),
        fetchAllFromTable(client, 'certificate_audit_logs').catch(() => []),
      ]);

      memoryStore.systemMeta = Array.isArray(systemMetaRows) ? systemMetaRows : [];
      const bannerInitMeta = systemMetaRows.find((m: any) => m.id === 'hero_banners_init') || null;
      const lifecycleStateMeta =
        systemMetaRows.find((m: any) => m.id === 'election_lifecycle_state') ||
        (Array.isArray(memoryStore.systemMeta)
          ? memoryStore.systemMeta.find((m: any) => m && m.id === 'election_lifecycle_state')
          : null) ||
        null;
      const isElectionIntentionallyDeleted = Boolean(lifecycleStateMeta?.electionDeleted);

      if (elections.length > 0) {
        const syncedElections = await syncTableData(client, 'elections', elections, memoryStore.elections);
        const migratedElections: any[] = [];
        for (const elec of syncedElections) {
          if (!elec || typeof elec !== 'object') continue;
          let changed = false;
          const updatedElec = { ...elec };
          for (const field of ['organization', 'title', 'description'] as const) {
            if (typeof updatedElec[field] === 'string' && /i-voting/i.test(updatedElec[field])) {
              updatedElec[field] = updatedElec[field].replace(/i-voting/gi, 'G-VOX');
              changed = true;
            }
          }
          if (changed) {
            migratedElections.push(updatedElec);
          }
          elec.organization = updatedElec.organization;
          elec.title = updatedElec.title;
          elec.description = updatedElec.description;
        }
        if (migratedElections.length > 0) {
          await upsertRows(client, 'elections', migratedElections).catch(() => {});
        }
        if (syncedElections.length > 1) {
          const sorted = [...syncedElections].sort((a: any, b: any) => {
            const rank = (e: any) =>
              e?.status === 'active' ? 3 : e?.status === 'upcoming' ? 2 : e?.status === 'draft' ? 1 : 0;
            const rDiff = rank(b) - rank(a);
            if (rDiff !== 0) return rDiff;
            const tA = new Date(a?.updatedAt || a?.createdAt || 0).getTime() || 0;
            const tB = new Date(b?.updatedAt || b?.createdAt || 0).getTime() || 0;
            return tB - tA;
          });
          memoryStore.elections = [sorted[0]];
        } else {
          memoryStore.elections = syncedElections;
        }
      } else if (isElectionIntentionallyDeleted) {
        memoryStore.elections = [];
      } else if (memoryStore.elections && memoryStore.elections.length > 0) {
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
      memoryStore.registrationSettings = await syncTableData(
        client,
        'registration_settings',
        registrationSettingsRows,
        memoryStore.registrationSettings || []
      );
      memoryStore.electoralTeamLeads = await syncTableData(
        client,
        'electoral_team_leads',
        electoralTeamLeads,
        memoryStore.electoralTeamLeads || []
      );
      memoryStore.teamLeadAccessCodes = await syncTableData(
        client,
        'team_lead_access_codes',
        teamLeadAccessCodes,
        memoryStore.teamLeadAccessCodes || []
      );
      memoryStore.delegateSubmissions = await syncTableData(
        client,
        'delegate_submissions',
        delegateSubmissions,
        memoryStore.delegateSubmissions || []
      );
      memoryStore.communityDelegates = await syncTableData(
        client,
        'community_delegates',
        communityDelegates,
        memoryStore.communityDelegates || []
      );
      memoryStore.delegateRegistrationCodes = await syncTableData(
        client,
        'delegate_registration_codes',
        delegateRegistrationCodes,
        memoryStore.delegateRegistrationCodes || []
      );
      memoryStore.smsDispatchBatches = await syncTableData(
        client,
        'sms_dispatch_batches',
        smsDispatchBatches,
        memoryStore.smsDispatchBatches || []
      );
      memoryStore.smsDeliveryLogs = await syncTableData(
        client,
        'sms_delivery_logs',
        smsDeliveryLogs,
        memoryStore.smsDeliveryLogs || []
      );
      memoryStore.registrationAuditLogs = await syncTableData(
        client,
        'registration_audit_logs',
        registrationAuditLogs,
        memoryStore.registrationAuditLogs || []
      );
      memoryStore.smsProviderConfigs = await syncTableData(
        client,
        'sms_provider_configs',
        smsProviderConfigs,
        memoryStore.smsProviderConfigs || []
      );
      memoryStore.smsCampaigns = await syncTableData(
        client,
        'sms_campaigns',
        smsCampaigns,
        memoryStore.smsCampaigns || []
      );
      memoryStore.smsMessageRecords = await syncTableData(
        client,
        'sms_message_records',
        smsMessageRecords,
        memoryStore.smsMessageRecords || []
      );
      memoryStore.smsDeliveryReports = await syncTableData(
        client,
        'sms_delivery_reports',
        smsDeliveryReports,
        memoryStore.smsDeliveryReports || []
      );
      memoryStore.voterCommunicationPreferences = await syncTableData(
        client,
        'voter_communication_preferences',
        voterCommunicationPreferences,
        memoryStore.voterCommunicationPreferences || []
      );
      memoryStore.smsCentreAuditLogs = await syncTableData(
        client,
        'sms_centre_audit_logs',
        smsCentreAuditLogs,
        memoryStore.smsCentreAuditLogs || []
      );
      memoryStore.scratchCardBatches = await syncTableData(
        client,
        'scratch_card_batches',
        scratchCardBatches,
        memoryStore.scratchCardBatches || []
      );
      memoryStore.scratchCards = await syncTableData(
        client,
        'scratch_cards',
        scratchCards,
        memoryStore.scratchCards || []
      );
      memoryStore.teamLeadScratchCardRequests = await syncTableData(
        client,
        'team_lead_scratch_card_requests',
        teamLeadScratchCardRequests,
        memoryStore.teamLeadScratchCardRequests || []
      );
      memoryStore.delegateScratchCardAllocations = await syncTableData(
        client,
        'delegate_scratch_card_allocations',
        delegateScratchCardAllocations,
        memoryStore.delegateScratchCardAllocations || []
      );
      memoryStore.scratchCardSmsLogs = await syncTableData(
        client,
        'scratch_card_sms_logs',
        scratchCardSmsLogs,
        memoryStore.scratchCardSmsLogs || []
      );
      memoryStore.electionReports = await syncTableData(
        client,
        'election_reports',
        electionReports,
        memoryStore.electionReports || []
      );
      memoryStore.electionReportVersions = await syncTableData(
        client,
        'election_report_versions',
        electionReportVersions,
        memoryStore.electionReportVersions || []
      );
      memoryStore.certificateTemplates = await syncTableData(
        client,
        'certificate_templates',
        certificateTemplates,
        memoryStore.certificateTemplates || []
      );
      memoryStore.issuedCertificates = await syncTableData(
        client,
        'issued_certificates',
        issuedCertificates,
        memoryStore.issuedCertificates || []
      );
      memoryStore.certificateVerificationLogs = await syncTableData(
        client,
        'certificate_verification_logs',
        certificateVerificationLogs,
        memoryStore.certificateVerificationLogs || []
      );
      memoryStore.reportApprovalHistory = await syncTableData(
        client,
        'report_approval_history',
        reportApprovalHistory,
        memoryStore.reportApprovalHistory || []
      );
      memoryStore.certificateAuditLogs = await syncTableData(
        client,
        'certificate_audit_logs',
        certificateAuditLogs,
        memoryStore.certificateAuditLogs || []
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
 * Generic chunked batch upsert for high-volume delegate/SMS tables (chunks of 200)
 */
export async function persistBatchToSupabase(tableName: string, items: any[]): Promise<boolean> {
  try {
    const client = await getSupabaseClient();
    if (!client || !Array.isArray(items) || items.length === 0) return false;
    await upsertRows(client, tableName, items);
    lastSyncTimestamp = new Date().toISOString();
    return true;
  } catch (err: any) {
    console.warn(`Supabase ${tableName} bulk persist notice:`, err?.message);
    return false;
  }
}

export async function clearSmsTelemetryInSupabase(): Promise<boolean> {
  try {
    const client = await getSupabaseClient();
    if (!client) return false;
    const smsTables = [
      'sms_delivery_reports',
      'sms_message_records',
      'sms_campaigns',
      'sms_delivery_logs',
      'sms_dispatch_batches',
    ];
    for (const table of smsTables) {
      try {
        await client.from(table).delete().neq('id', '');
      } catch {
        // Ignore empty or non-existent tables during telemetry reset
      }
    }
    lastSyncTimestamp = new Date().toISOString();
    return true;
  } catch (err: any) {
    console.warn('Supabase SMS telemetry clear notice:', err?.message);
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
      'certificate_verification_logs',
      'certificate_audit_logs',
      'report_approval_history',
      'election_report_versions',
      'issued_certificates',
      'election_reports',
      'votes',
      'checkouts',
      'voter_photo_records',
      'audit_logs',
      'voters',
      'candidate_deliveries',
      'candidates',
      'staff',
      'positions',
      'sms_delivery_logs',
      'sms_dispatch_batches',
      'delegate_registration_codes',
      'community_delegates',
      'delegate_submissions',
      'team_lead_access_codes',
      'electoral_team_leads',
      'registration_audit_logs',
      'sms_delivery_reports',
      'sms_message_records',
      'sms_campaigns',
      'voter_communication_preferences',
      'sms_centre_audit_logs',
      'scratch_card_sms_logs',
      'delegate_scratch_card_allocations',
      'team_lead_scratch_card_requests',
      'scratch_cards',
      'scratch_card_batches',
      'elections',
    ];

    for (const table of tablesToClear) {
      try {
        await client.from(table).delete().neq('id', '');
      } catch {
        // Ignore non-existent or empty table errors during wipe
      }
    }

    const resetElec = {
      ...(defaultElection || {}),
      id: `elec-${Date.now()}`,
      title: customTitle || defaultElection?.title || 'OFFICIAL ELECTION PORTAL',
      organization: customOrg || defaultElection?.organization || 'G-VOX APPLICATION',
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
      upsertRows(client, 'registration_settings', memoryStore.registrationSettings || []).catch(() => {}),
      upsertRows(client, 'electoral_team_leads', memoryStore.electoralTeamLeads || []).catch(() => {}),
      upsertRows(client, 'team_lead_access_codes', memoryStore.teamLeadAccessCodes || []).catch(() => {}),
      upsertRows(client, 'delegate_submissions', memoryStore.delegateSubmissions || []).catch(() => {}),
      upsertRows(client, 'community_delegates', memoryStore.communityDelegates || []).catch(() => {}),
      upsertRows(client, 'delegate_registration_codes', memoryStore.delegateRegistrationCodes || []).catch(() => {}),
      upsertRows(client, 'sms_dispatch_batches', memoryStore.smsDispatchBatches || []).catch(() => {}),
      upsertRows(client, 'sms_delivery_logs', memoryStore.smsDeliveryLogs || []).catch(() => {}),
      upsertRows(client, 'registration_audit_logs', memoryStore.registrationAuditLogs || []).catch(() => {}),
      upsertRows(client, 'sms_provider_configs', memoryStore.smsProviderConfigs || []).catch(() => {}),
      upsertRows(client, 'sms_campaigns', memoryStore.smsCampaigns || []).catch(() => {}),
      upsertRows(client, 'sms_message_records', memoryStore.smsMessageRecords || []).catch(() => {}),
      upsertRows(client, 'sms_delivery_reports', memoryStore.smsDeliveryReports || []).catch(() => {}),
      upsertRows(client, 'voter_communication_preferences', memoryStore.voterCommunicationPreferences || []).catch(() => {}),
      upsertRows(client, 'sms_centre_audit_logs', memoryStore.smsCentreAuditLogs || []).catch(() => {}),
      upsertRows(client, 'scratch_card_batches', memoryStore.scratchCardBatches || []).catch(() => {}),
      upsertRows(client, 'scratch_cards', memoryStore.scratchCards || []).catch(() => {}),
      upsertRows(client, 'team_lead_scratch_card_requests', memoryStore.teamLeadScratchCardRequests || []).catch(() => {}),
      upsertRows(client, 'delegate_scratch_card_allocations', memoryStore.delegateScratchCardAllocations || []).catch(() => {}),
      upsertRows(client, 'scratch_card_sms_logs', memoryStore.scratchCardSmsLogs || []).catch(() => {}),
      upsertRows(client, 'election_reports', memoryStore.electionReports || []).catch(() => {}),
      upsertRows(client, 'election_report_versions', memoryStore.electionReportVersions || []).catch(() => {}),
      upsertRows(client, 'certificate_templates', memoryStore.certificateTemplates || []).catch(() => {}),
      upsertRows(client, 'issued_certificates', memoryStore.issuedCertificates || []).catch(() => {}),
      upsertRows(client, 'certificate_verification_logs', memoryStore.certificateVerificationLogs || []).catch(() => {}),
      upsertRows(client, 'report_approval_history', memoryStore.reportApprovalHistory || []).catch(() => {}),
      upsertRows(client, 'certificate_audit_logs', memoryStore.certificateAuditLogs || []).catch(() => {}),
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
    credentialsActive: false,
    credentialStatus: 'used',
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

// =============================================================================
// SCRATCH CARD BATCH PERSISTENCE & ATOMIC ONE-CARD-ONE-VOTE TRANSACTIONS
// =============================================================================

const activeScratchCardVoteLocks = new Set<string>();

function isMissingSupabaseTableError(msg: unknown): boolean {
  const s = String(msg || '').toLowerCase();
  return (
    s.includes('could not find the table') ||
    s.includes('schema cache') ||
    s.includes('does not exist') ||
    s.includes('pgrst205') ||
    s.includes('42p01')
  );
}

export async function persistScratchCardBatchAtomically(
  batch: any,
  cards: any[],
  memoryStore: any
): Promise<{ success: boolean; error?: string }> {
  const client = await getSupabaseClient();
  const insertedCardIds: string[] = [];
  let batchInserted = false;

  if (client) {
    try {
      await upsertRows(client, 'scratch_card_batches', [batch]);
      batchInserted = true;

      const CHUNK_SIZE = 200;
      for (let i = 0; i < cards.length; i += CHUNK_SIZE) {
        const chunk = cards.slice(i, i + CHUNK_SIZE);
        await upsertRows(client, 'scratch_cards', chunk);
        for (const c of chunk) {
          insertedCardIds.push(String(c.id));
        }
      }
      lastSyncTimestamp = new Date().toISOString();
    } catch (err: any) {
      const errMsg = err?.message || '';
      if (isMissingSupabaseTableError(errMsg)) {
        console.warn('Supabase scratch card table missing in schema cache; continuing with in-memory store:', errMsg);
      } else {
        console.error('Scratch card batch persistence failed, rolling back:', errMsg);
        try {
          for (let i = 0; i < insertedCardIds.length; i += 200) {
            const chunkIds = insertedCardIds.slice(i, i + 200);
            await client.from('scratch_cards').delete().in('id', chunkIds);
          }
          if (batchInserted) {
            await client.from('scratch_card_batches').delete().eq('id', batch.id);
          }
        } catch (rollbackErr: any) {
          console.error('Scratch card batch rollback error:', rollbackErr?.message);
        }
        return {
          success: false,
          error: errMsg || 'Database failure while storing scratch card batch. Batch rolled back.',
        };
      }
    }
  }

  if (!Array.isArray(memoryStore.scratchCardBatches)) {
    memoryStore.scratchCardBatches = [];
  }
  if (!Array.isArray(memoryStore.scratchCards)) {
    memoryStore.scratchCards = [];
  }

  memoryStore.scratchCardBatches.unshift(batch);
  memoryStore.scratchCards.unshift(...cards);
  return { success: true };
}

export async function persistTeamLeadScratchRequestAtomically(params: {
  requestRecord: any;
  batchRecord: any;
  allocations: any[];
  cards: any[];
  memoryStore: any;
}): Promise<{ success: boolean; error?: string }> {
  const { requestRecord, batchRecord, allocations, cards, memoryStore } = params;
  const client = await getSupabaseClient();
  const insertedCardIds: string[] = [];
  const insertedAllocationIds: string[] = [];
  let requestInserted = false;
  let batchInserted = false;

  if (client) {
    try {
      await upsertRows(client, 'team_lead_scratch_card_requests', [requestRecord]);
      requestInserted = true;

      if (batchRecord) {
        await upsertRows(client, 'scratch_card_batches', [batchRecord]);
        batchInserted = true;
      }

      const CHUNK_SIZE = 200;
      for (let i = 0; i < cards.length; i += CHUNK_SIZE) {
        const chunk = cards.slice(i, i + CHUNK_SIZE);
        await upsertRows(client, 'scratch_cards', chunk);
        for (const c of chunk) insertedCardIds.push(String(c.id));
      }

      for (let i = 0; i < allocations.length; i += CHUNK_SIZE) {
        const chunk = allocations.slice(i, i + CHUNK_SIZE);
        await upsertRows(client, 'delegate_scratch_card_allocations', chunk);
        for (const a of chunk) insertedAllocationIds.push(String(a.id));
      }

      lastSyncTimestamp = new Date().toISOString();
    } catch (err: any) {
      const errMsg = err?.message || '';
      if (isMissingSupabaseTableError(errMsg)) {
        console.warn('Supabase Team Lead scratch table missing in schema cache; continuing with in-memory store:', errMsg);
      } else {
        console.error('Team Lead scratch request atomic persist failed, rolling back:', errMsg);
        try {
          for (let i = 0; i < insertedAllocationIds.length; i += 200) {
            await client.from('delegate_scratch_card_allocations').delete().in('id', insertedAllocationIds.slice(i, i + 200));
          }
          for (let i = 0; i < insertedCardIds.length; i += 200) {
            await client.from('scratch_cards').delete().in('id', insertedCardIds.slice(i, i + 200));
          }
          if (batchInserted && batchRecord?.id) {
            await client.from('scratch_card_batches').delete().eq('id', batchRecord.id);
          }
          if (requestInserted && requestRecord?.id) {
            await client.from('team_lead_scratch_card_requests').delete().eq('id', requestRecord.id);
          }
        } catch (rollbackErr: any) {
          console.error('Team Lead scratch request rollback error:', rollbackErr?.message);
        }
        return {
          success: false,
          error: errMsg || 'Database failure storing Team Lead scratch card request. Rolled back.',
        };
      }
    }
  }

  if (!Array.isArray(memoryStore.teamLeadScratchCardRequests)) memoryStore.teamLeadScratchCardRequests = [];
  if (!Array.isArray(memoryStore.scratchCardBatches)) memoryStore.scratchCardBatches = [];
  if (!Array.isArray(memoryStore.scratchCards)) memoryStore.scratchCards = [];
  if (!Array.isArray(memoryStore.delegateScratchCardAllocations)) memoryStore.delegateScratchCardAllocations = [];

  memoryStore.teamLeadScratchCardRequests.unshift(requestRecord);
  if (batchRecord) memoryStore.scratchCardBatches.unshift(batchRecord);
  memoryStore.scratchCards.unshift(...cards);
  memoryStore.delegateScratchCardAllocations.unshift(...allocations);
  return { success: true };
}

export interface ScratchCardVoteTransactionInput {
  scratchCardId: string;
  selections: Record<string, string>;
  electionId: string;
  receiptId?: string;
  ipAddress?: string;
}

export async function executeAtomicScratchCardVoteTransaction(
  payload: ScratchCardVoteTransactionInput,
  memoryStore: any
): Promise<{
  success: boolean;
  message: string;
  receiptId?: string;
  timestamp?: string;
  votes?: any[];
  checkout?: any;
  auditLog?: any;
}> {
  const { scratchCardId, selections, electionId, ipAddress } = payload;

  if (!scratchCardId) {
    return { success: false, message: 'Verified scratch card session is required to vote.' };
  }

  if (activeScratchCardVoteLocks.has(scratchCardId)) {
    return {
      success: false,
      message: 'A ballot submission for this scratch card is already in progress. Duplicate vote rejected.',
    };
  }

  activeScratchCardVoteLocks.add(scratchCardId);
  try {
    const timestamp = new Date().toISOString();
    const receiptId =
      payload.receiptId ||
      `VOTE-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const targetElection =
      (memoryStore.elections || []).find(
        (e: any) => e.id === electionId || e._id === electionId
      ) ||
      (memoryStore.elections || []).find((e: any) => e.status === 'active') ||
      (memoryStore.elections || [])[0];

    if (!targetElection) {
      return { success: false, message: 'Active election not found.' };
    }

    const effectiveMode = targetElection.votingAuthMode || 'registered_voters';
    if (!isScratchCardMode(effectiveMode)) {
      return {
        success: false,
        message: 'This election is configured for Registered Voters and does not accept scratch card ballots.',
      };
    }

    const startMs = targetElection.startDate ? new Date(targetElection.startDate).getTime() : 0;
    const endMs = targetElection.endDate ? new Date(targetElection.endDate).getTime() : 0;
    const now = Date.now();
    if (
      targetElection.status !== 'active' ||
      (Number.isFinite(startMs) && startMs > 0 && now < startMs) ||
      (Number.isFinite(endMs) && endMs > 0 && now >= endMs)
    ) {
      return {
        success: false,
        message: 'Voting for this election is not currently open.',
      };
    }

    const targetElectionId = targetElection.id || electionId;
    const targetElectionTitle = targetElection.title || 'Official Election';

    if (!Array.isArray(memoryStore.scratchCards)) {
      memoryStore.scratchCards = [];
    }

    let cardIdx = memoryStore.scratchCards.findIndex((c: any) => c && c.id === scratchCardId);
    let card = cardIdx >= 0 ? memoryStore.scratchCards[cardIdx] : null;

    const client = await getSupabaseClient();
    if (client) {
      const remoteCard = await getFromSupabase('scratch_cards', scratchCardId);
      if (remoteCard) {
        card = remoteCard;
        if (cardIdx >= 0) {
          memoryStore.scratchCards[cardIdx] = remoteCard;
        } else {
          memoryStore.scratchCards.push(remoteCard);
          cardIdx = memoryStore.scratchCards.length - 1;
        }
      }
    }

    if (!card) {
      return { success: false, message: 'Scratch card record not found.' };
    }

    if (card.electionId !== targetElectionId) {
      return {
        success: false,
        message: 'This scratch card is assigned to a different election and cannot be used here.',
      };
    }

    if (effectiveMode === 'scratch_card_only' && (card.normalizedPhone || card.credentialType === 'PHONE_LINKED_SCRATCH_CARD')) {
      return {
        success: false,
        message: 'This card is phone-linked and cannot be used in Scratch Card Only mode.',
      };
    }

    if (effectiveMode === 'scratch_card_phone' && !card.normalizedPhone) {
      return {
        success: false,
        message: 'This election requires a phone-linked delegate scratch card.',
      };
    }

    if (card.status === 'USED') {
      return {
        success: false,
        message: 'This scratch card has already been used to cast a vote.',
      };
    }

    if (card.status === 'REVOKED') {
      return {
        success: false,
        message: 'This scratch card has been revoked and cannot be used to vote.',
      };
    }

    if (card.status === 'PENDING_APPROVAL') {
      return {
        success: false,
        message: 'This scratch card is awaiting administrator approval and has not been activated yet.',
      };
    }

    if (card.status !== 'UNUSED') {
      return { success: false, message: 'This scratch card is not eligible for voting.' };
    }

    if (!selections || typeof selections !== 'object') {
      return { success: false, message: 'Invalid ballot selections payload.' };
    }

    const workingSelections: Record<string, string> = { ...selections };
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
    for (const posId of Object.keys(workingSelections)) {
      if (unopposedIds.has(posId)) {
        delete workingSelections[posId];
      }
    }

    if (contestedPositions.length > 0) {
      const unvotedContested = contestedPositions.filter((pos: any) => !workingSelections[pos.id]);
      if (unvotedContested.length > 0) {
        const missingTitles = unvotedContested
          .map((p: any) => `"${p.title || p.position_name || 'Position'}"`)
          .join(', ');
        return {
          success: false,
          message: `Ballot incomplete: All contested positions require a vote before submission. Missing vote for: ${missingTitles}.`,
        };
      }
    } else if (Object.keys(workingSelections).length === 0 && allPositions.length === 0) {
      return { success: false, message: 'No candidate selections provided for the ballot.' };
    }

    // Generate an unlinkable anonymous ballot token to enforce strict ballot secrecy:
    // NEVER store scratchCardId or serialHash alongside candidate selections in votes/checkouts.
    const anonBallotToken = `ANON-SC-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;

    const newVotes: any[] = [];
    const candidateIncrements: string[] = [];

    for (const [posId, candId] of Object.entries(workingSelections)) {
      const pos = allPositions.find((p: any) => p.id === posId);
      const cand = allCandidates.find((c: any) => c.id === candId);
      if (!cand) {
        return { success: false, message: `Candidate with ID ${candId} not found in database.` };
      }

      newVotes.push({
        id: `vt-${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${posId}`,
        voterId: anonBallotToken,
        electionId: targetElectionId,
        positionId: posId,
        candidateId: candId,
        aspirantId: candId,
        positionTitle: pos?.title || pos?.position_name || '',
        candidateName: cand?.name || cand?.full_name || '',
        timestamp,
        voteTime: timestamp,
        receiptId,
        authType: 'scratch_card',
      });

      candidateIncrements.push(candId);
    }

    // Update scratch card metadata cleanly — zero candidate choices or receiptId stored on card record!
    const updatedCard = {
      ...card,
      status: 'USED',
      usedAt: timestamp,
    };

    const checkoutRecord = {
      id: `chk-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      receiptId,
      voterId: anonBallotToken,
      voterName: 'Verified Scratch Card Voter',
      electionId: targetElectionId,
      electionTitle: targetElectionTitle,
      selections: workingSelections,
      positionsCount: newVotes.length,
      timestamp,
      status: 'confirmed',
      ipAddress: ipAddress || '127.0.0.1',
      deviceType: 'scratch_card_web',
      authType: 'scratch_card',
    };

    const auditLog = {
      id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName: 'Anonymous Scratch Card Voter',
      actorRole: 'Voter',
      action: 'CAST_VOTE',
      details: `Secret ballot cast and counted via verified G-VOX Scratch Card. Anonymized Receipt: ${receiptId}. Positions voted: ${newVotes.length}.`,
      voterId: anonBallotToken,
      authMethod: 'scratch_card',
      loginTime: timestamp,
      ipAddress: ipAddress || '127.0.0.1',
      deviceInfo: 'Voting Terminal',
      verificationResult: 'success',
      votingTime: timestamp,
      timestamp,
      type: 'vote',
      status: 'SUCCESS',
    };

    if (client) {
      const previousCandidateSnapshots = new Map<string, any>();
      let cardLockedInDb = false;
      try {
        // 1. Conditional atomic claim: only transition UNUSED -> USED
        const { data: claimedRows, error: claimError } = await client
          .from('scratch_cards')
          .update({
            data: updatedCard,
            updated_at: timestamp,
          })
          .eq('id', card.id)
          .filter('data->>status', 'eq', 'UNUSED')
          .select('id');

        if (claimError) {
          if (isMissingSupabaseTableError(claimError.message)) {
            console.warn('Supabase scratch_cards claim notice (table not provisioned yet):', claimError.message);
          } else {
            throw new Error(claimError.message);
          }
        } else {
          if (!claimedRows || claimedRows.length === 0) {
            const freshRemote = await getFromSupabase('scratch_cards', card.id);
            if (freshRemote && cardIdx >= 0) {
              memoryStore.scratchCards[cardIdx] = freshRemote;
            }
            return {
              success: false,
              message: 'This scratch card has already been used or revoked.',
            };
          }
          cardLockedInDb = true;
        }

        // 2. Insert anonymized votes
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
        console.error('Supabase scratch card vote write error, executing rollback:', writeErr?.message);
        try {
          for (const v of newVotes) {
            await client.from('votes').delete().eq('id', v.id);
          }
          if (previousCandidateSnapshots.size > 0) {
            await upsertRows(client, 'candidates', Array.from(previousCandidateSnapshots.values()));
          }
          await client.from('checkouts').delete().eq('id', checkoutRecord.id);
          if (cardLockedInDb) {
            await upsertRows(client, 'scratch_cards', [card]);
          }
        } catch (rollbackErr: any) {
          console.error('Supabase scratch card vote rollback error:', rollbackErr?.message);
        }
        return { success: false, message: 'Voting failed. Your scratch card remains unused — please try again.' };
      }
    }

    // Commit in memoryStore only after persistent commit succeeded
    if (cardIdx >= 0) {
      memoryStore.scratchCards[cardIdx] = updatedCard;
    } else {
      memoryStore.scratchCards.push(updatedCard);
    }
    memoryStore.votes.push(...newVotes);
    for (const candId of candidateIncrements) {
      const cand = memoryStore.candidates.find((c: any) => c.id === candId);
      if (cand) {
        cand.voteCount = (cand.voteCount || 0) + 1;
        cand.votesCount = (cand.votesCount || 0) + 1;
      }
    }
    memoryStore.checkouts.unshift(checkoutRecord);
    memoryStore.auditLogs.unshift(auditLog);

    return {
      success: true,
      message: 'Your vote has been recorded successfully.',
      receiptId,
      timestamp,
      votes: newVotes,
      checkout: checkoutRecord,
      auditLog,
    };
  } finally {
    activeScratchCardVoteLocks.delete(scratchCardId);
  }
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
      } else if (previousCandidateSnapshot?.id) {
        try {
          await upsertRows(client, 'candidates', [previousCandidateSnapshot]);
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

export interface CandidateDelegateTransactionInput {
  candidate: any;
  scratchCard?: any | null;
  delegateAllocation?: any | null;
  isNewDelegate?: boolean;
  auditLog?: any | null;
  simulateRollbackError?: boolean;
}

/**
 * Atomic Candidate + Delegate Voting Scratch Card & Allocation Transaction for Supabase & memoryStore
 */
export async function executeCandidateDelegateTransaction(
  payload: CandidateDelegateTransactionInput,
  memoryStore: any
): Promise<{ success: boolean; message?: string }> {
  const {
    candidate,
    scratchCard,
    delegateAllocation,
    isNewDelegate = false,
    auditLog,
    simulateRollbackError = false,
  } = payload;
  if (!candidate || !candidate.id) {
    return { success: false, message: 'Invalid candidate record for delegate transaction.' };
  }

  if (!Array.isArray(memoryStore.scratchCards)) memoryStore.scratchCards = [];
  if (!Array.isArray(memoryStore.delegateScratchCardAllocations)) {
    memoryStore.delegateScratchCardAllocations = [];
  }

  if (simulateRollbackError) {
    return {
      success: false,
      message: 'Simulated atomic transaction failure — all candidate/delegate changes rolled back.',
    };
  }

  const client = await getSupabaseClient();
  if (client) {
    const previousCandidateSnapshot = memoryStore.candidates.find(
      (c: any) => c.id === candidate.id
    );
    const previousCardSnapshot = scratchCard?.id
      ? memoryStore.scratchCards.find((c: any) => c && c.id === scratchCard.id)
      : null;
    const previousAllocSnapshot = delegateAllocation?.id
      ? memoryStore.delegateScratchCardAllocations.find(
          (a: any) => a && a.id === delegateAllocation.id
        )
      : null;

    let cardWritten = false;
    let allocWritten = false;
    let candWritten = false;

    try {
      await upsertRows(client, 'candidates', [candidate]);
      candWritten = true;

      if (scratchCard && scratchCard.id) {
        await upsertRows(client, 'scratch_cards', [scratchCard]);
        cardWritten = true;
      }

      if (delegateAllocation && delegateAllocation.id) {
        await upsertRows(client, 'delegate_scratch_card_allocations', [delegateAllocation]);
        allocWritten = true;
      }

      if (auditLog && auditLog.id) {
        await upsertRows(client, 'audit_logs', [auditLog]);
      }

      lastSyncTimestamp = new Date().toISOString();
    } catch (writeErr: any) {
      const errMsg = String(writeErr?.message || '');
      if (isMissingSupabaseTableError(errMsg) && candWritten) {
        // Optional Supabase scratch table may not be provisioned yet in schema cache; keep memoryStore consistent
        console.warn('Candidate delegate scratch table notice (continuing in memoryStore):', errMsg);
      } else {
        if (allocWritten && delegateAllocation?.id) {
          try {
            if (isNewDelegate && !previousAllocSnapshot) {
              await client
                .from('delegate_scratch_card_allocations')
                .delete()
                .eq('id', delegateAllocation.id);
            } else if (previousAllocSnapshot?.id) {
              await upsertRows(client, 'delegate_scratch_card_allocations', [
                previousAllocSnapshot,
              ]);
            }
          } catch {
            // ignore rollback error
          }
        }
        if (cardWritten && scratchCard?.id) {
          try {
            if (isNewDelegate && !previousCardSnapshot) {
              await client.from('scratch_cards').delete().eq('id', scratchCard.id);
            } else if (previousCardSnapshot?.id) {
              await upsertRows(client, 'scratch_cards', [previousCardSnapshot]);
            }
          } catch {
            // ignore rollback error
          }
        }
        if (candWritten) {
          try {
            if (!previousCandidateSnapshot) {
              await client.from('candidates').delete().eq('id', candidate.id);
            } else {
              await upsertRows(client, 'candidates', [previousCandidateSnapshot]);
            }
          } catch {
            // ignore rollback error
          }
        }
        return {
          success: false,
          message: errMsg || 'Database write failed during candidate-delegate synchronization.',
        };
      }
    }
  }

  const candIdx = memoryStore.candidates.findIndex((c: any) => c.id === candidate.id);
  if (candIdx >= 0) {
    memoryStore.candidates[candIdx] = candidate;
  } else {
    memoryStore.candidates.unshift(candidate);
  }

  if (scratchCard && scratchCard.id) {
    const cardIdx = memoryStore.scratchCards.findIndex((c: any) => c && c.id === scratchCard.id);
    if (cardIdx >= 0) {
      memoryStore.scratchCards[cardIdx] = scratchCard;
    } else {
      memoryStore.scratchCards.unshift(scratchCard);
    }
  }

  if (delegateAllocation && delegateAllocation.id) {
    const allocIdx = memoryStore.delegateScratchCardAllocations.findIndex(
      (a: any) => a && a.id === delegateAllocation.id
    );
    if (allocIdx >= 0) {
      memoryStore.delegateScratchCardAllocations[allocIdx] = delegateAllocation;
    } else {
      memoryStore.delegateScratchCardAllocations.unshift(delegateAllocation);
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

export const BACKUP_EXCLUDED_TABLES: readonly string[] = [
  'admins',
  'audit_logs',
  'registration_audit_logs',
  'sms_centre_audit_logs',
];

const BACKUP_EXCLUDED_TABLE_SET = new Set<string>(BACKUP_EXCLUDED_TABLES);

const TABLE_TO_MEMORY_KEY: Record<string, string> = {
  elections: 'elections',
  staff: 'staff',
  positions: 'positions',
  candidates: 'candidates',
  voters: 'voters',
  votes: 'votes',
  checkouts: 'checkouts',
  hero_banners: 'heroBanners',
  banner_media: 'bannerMedia',
  candidate_deliveries: 'candidateDeliveries',
  voter_photo_records: 'voterPhotoRecords',
  system_meta: 'systemMeta',
  system_events: 'systemEvents',
  registration_settings: 'registrationSettings',
  electoral_team_leads: 'electoralTeamLeads',
  team_lead_access_codes: 'teamLeadAccessCodes',
  delegate_submissions: 'delegateSubmissions',
  community_delegates: 'communityDelegates',
  delegate_registration_codes: 'delegateRegistrationCodes',
  sms_dispatch_batches: 'smsDispatchBatches',
  sms_delivery_logs: 'smsDeliveryLogs',
  sms_provider_configs: 'smsProviderConfigs',
  sms_campaigns: 'smsCampaigns',
  sms_message_records: 'smsMessageRecords',
  sms_delivery_reports: 'smsDeliveryReports',
  voter_communication_preferences: 'voterCommunicationPreferences',
  scratch_card_batches: 'scratchCardBatches',
  scratch_cards: 'scratchCards',
  team_lead_scratch_card_requests: 'teamLeadScratchCardRequests',
  delegate_scratch_card_allocations: 'delegateScratchCardAllocations',
  scratch_card_sms_logs: 'scratchCardSmsLogs',
  election_reports: 'electionReports',
  election_report_versions: 'electionReportVersions',
  certificate_templates: 'certificateTemplates',
  issued_certificates: 'issuedCertificates',
  certificate_verification_logs: 'certificateVerificationLogs',
  report_approval_history: 'reportApprovalHistory',
  certificate_audit_logs: 'certificateAuditLogs',
};

const SENSITIVE_BACKUP_FIELDS = new Set([
  'password',
  'passwordHash',
  'pin',
  'voterPin',
  'pinHash',
  'registrationPinCiphertext',
  'credentialsCiphertext',
  'codeHash',
  'accessCodeHash',
  'otp',
  'otpCode',
  'otpHash',
  'serialHash',
  'serialEncrypted',
  'serialNumber',
  'apiKey',
  'apiKeyEncrypted',
  'secretKey',
  'webhookSecret',
  'authToken',
  'token',
  'sessionToken',
]);

function sanitizeBackupRow(row: any): any {
  if (!row || typeof row !== 'object') return row;
  if (Array.isArray(row)) return row.map(sanitizeBackupRow);
  const cleaned: Record<string, any> = {};
  for (const [key, val] of Object.entries(row)) {
    if (SENSITIVE_BACKUP_FIELDS.has(key)) continue;
    cleaned[key] = val && typeof val === 'object' ? sanitizeBackupRow(val) : val;
  }
  return cleaned;
}

function getMemoryRowsForTable(memoryStore: any, tableName: string): any[] {
  if (!memoryStore) return [];
  const memKey = TABLE_TO_MEMORY_KEY[tableName];
  if (!memKey) return [];
  const rawVal = memoryStore[memKey];
  if (tableName === 'banner_media' && rawVal instanceof Map) {
    const rows: any[] = [];
    for (const [id, entry] of rawVal.entries()) {
      rows.push({
        id,
        contentType: entry?.contentType || 'image/webp',
        sizeBytes: entry?.sizeBytes || 0,
        createdAt: entry?.createdAt || null,
        dataBase64: entry?.buffer ? Buffer.from(entry.buffer).toString('base64') : entry?.dataBase64 || undefined,
      });
    }
    return rows;
  }
  return Array.isArray(rawVal) ? rawVal : [];
}

export interface DatabaseBackupExportResult {
  includedTables: string[];
  excludedTables: string[];
  tables: Record<string, any[]>;
  counts: Record<string, number>;
  source: 'supabase+memory' | 'memory';
}

export async function exportDatabaseBackupTables(
  memoryStore: any
): Promise<DatabaseBackupExportResult> {
  const includedTables = Array.from(VALID_TABLES).filter(
    (tableName) => !BACKUP_EXCLUDED_TABLE_SET.has(tableName)
  );
  const excludedTables = Array.from(VALID_TABLES).filter((tableName) =>
    BACKUP_EXCLUDED_TABLE_SET.has(tableName)
  );

  const client = await getSupabaseClient();
  const tables: Record<string, any[]> = {};
  const counts: Record<string, number> = {};
  let usedSupabase = false;

  await Promise.all(
    includedTables.map(async (tableName) => {
      const memoryRows = getMemoryRowsForTable(memoryStore, tableName);
      let remoteRows: any[] | null = null;

      if (client) {
        try {
          remoteRows = await fetchAllFromTable(client, tableName);
          usedSupabase = true;
        } catch {
          remoteRows = null;
        }
      }

      const combinedRows =
        remoteRows && remoteRows.length > 0
          ? memoryRows.length > 0
            ? deduplicateList([...memoryRows, ...remoteRows])
            : remoteRows
          : memoryRows;

      const sanitizedRows = combinedRows.map(sanitizeBackupRow);
      tables[tableName] = sanitizedRows;
      counts[tableName] = sanitizedRows.length;
    })
  );

  return {
    includedTables,
    excludedTables,
    tables,
    counts,
    source: usedSupabase ? 'supabase+memory' : 'memory',
  };
}

// =============================================================================
// START NEW ELECTION — AUTOMATIC OPERATIONAL RESET (PRESERVING ADMINS & ELECTIONS)
// =============================================================================

export interface OperationalTableSpec {
  tableName: string;
  label: string;
  category: string;
  memoryKey: string;
  order: number;
  optionalKeepFlag?: 'keepPositions' | 'keepStaff';
}

export interface PreservedTableSpec {
  tableName: string;
  label: string;
  memoryKey: string;
  mandatory: boolean;
  reason: string;
}

/**
 * Child-first deletion order across every operational database table in supabase_schema.sql.
 * Admins is NEVER in this list. Previous records in elections ARE cleared after all child tables.
 */
export const NEW_ELECTION_OPERATIONAL_TABLE_SPECS: readonly OperationalTableSpec[] = [
  // Tier 1: Leaf voting, delivery, photo, reports/certificates logs, and operational log children
  { tableName: 'certificate_verification_logs', label: 'Certificate Verification Scan Logs', category: 'Reports & Certificates', memoryKey: 'certificateVerificationLogs', order: 0.1 },
  { tableName: 'certificate_audit_logs', label: 'Certificate Activity Audit Logs', category: 'Reports & Certificates', memoryKey: 'certificateAuditLogs', order: 0.2 },
  { tableName: 'report_approval_history', label: 'Report Approval History Logs', category: 'Reports & Certificates', memoryKey: 'reportApprovalHistory', order: 0.3 },
  { tableName: 'election_report_versions', label: 'Election Report Versions', category: 'Reports & Certificates', memoryKey: 'electionReportVersions', order: 0.4 },
  { tableName: 'issued_certificates', label: 'Issued Election Certificates', category: 'Reports & Certificates', memoryKey: 'issuedCertificates', order: 0.5 },
  { tableName: 'election_reports', label: 'Generated Election Reports', category: 'Reports & Certificates', memoryKey: 'electionReports', order: 0.6 },
  { tableName: 'votes', label: 'Ballots & Vote Tallies', category: 'Balloting & Results', memoryKey: 'votes', order: 1 },
  { tableName: 'checkouts', label: 'Voting Sessions & Checkouts', category: 'Balloting & Results', memoryKey: 'checkouts', order: 2 },
  { tableName: 'voter_photo_records', label: 'Captured Voter Photo Records', category: 'Voter Accreditation', memoryKey: 'voterPhotoRecords', order: 3 },
  { tableName: 'candidate_deliveries', label: 'Candidate Credential Deliveries', category: 'Nominations', memoryKey: 'candidateDeliveries', order: 4 },
  { tableName: 'scratch_card_sms_logs', label: 'Scratch Card SMS Logs', category: 'Scratch Cards & Codes', memoryKey: 'scratchCardSmsLogs', order: 5 },
  { tableName: 'delegate_scratch_card_allocations', label: 'Delegate Scratch Card Allocations', category: 'Scratch Cards & Codes', memoryKey: 'delegateScratchCardAllocations', order: 6 },
  { tableName: 'sms_delivery_reports', label: 'SMS Delivery Reports (DLR)', category: 'Notifications & SMS', memoryKey: 'smsDeliveryReports', order: 7 },
  { tableName: 'sms_message_records', label: 'SMS Campaign Message Records', category: 'Notifications & SMS', memoryKey: 'smsMessageRecords', order: 8 },
  { tableName: 'sms_delivery_logs', label: 'Delegate Registration SMS Logs', category: 'Notifications & SMS', memoryKey: 'smsDeliveryLogs', order: 9 },
  { tableName: 'registration_audit_logs', label: 'Delegate Registration Audit Logs', category: 'Operational Audit Logs', memoryKey: 'registrationAuditLogs', order: 10 },
  { tableName: 'sms_centre_audit_logs', label: 'SMS Centre Activity Logs', category: 'Operational Audit Logs', memoryKey: 'smsCentreAuditLogs', order: 11 },
  { tableName: 'audit_logs', label: 'Electoral Activity Audit Logs', category: 'Operational Audit Logs', memoryKey: 'auditLogs', order: 12 },

  // Tier 2: Mid-level scratch cards, batches, delegate submissions, OTP/access codes & campaigns
  { tableName: 'team_lead_scratch_card_requests', label: 'Team Lead Scratch Card Requests', category: 'Scratch Cards & Codes', memoryKey: 'teamLeadScratchCardRequests', order: 13 },
  { tableName: 'scratch_cards', label: 'Scratch Cards & Voting Access Codes', category: 'Scratch Cards & Codes', memoryKey: 'scratchCards', order: 14 },
  { tableName: 'scratch_card_batches', label: 'Scratch Card Batches', category: 'Scratch Cards & Codes', memoryKey: 'scratchCardBatches', order: 15 },
  { tableName: 'delegate_registration_codes', label: 'Delegate Self-Registration Codes', category: 'Delegate Registration', memoryKey: 'delegateRegistrationCodes', order: 16 },
  { tableName: 'community_delegates', label: 'Community Delegate Records', category: 'Delegate Registration', memoryKey: 'communityDelegates', order: 17 },
  { tableName: 'sms_dispatch_batches', label: 'Delegate SMS Dispatch Batches', category: 'Notifications & SMS', memoryKey: 'smsDispatchBatches', order: 18 },
  { tableName: 'delegate_submissions', label: 'Team Lead Delegate Submissions', category: 'Delegate Registration', memoryKey: 'delegateSubmissions', order: 19 },
  { tableName: 'team_lead_access_codes', label: 'Team Lead Access & OTP Codes', category: 'Delegate Registration', memoryKey: 'teamLeadAccessCodes', order: 20 },
  { tableName: 'sms_campaigns', label: 'Election SMS Campaigns', category: 'Notifications & SMS', memoryKey: 'smsCampaigns', order: 21 },
  { tableName: 'voter_communication_preferences', label: 'Voter SMS Preferences', category: 'Notifications & SMS', memoryKey: 'voterCommunicationPreferences', order: 22 },

  // Tier 3: Top-level operational registries
  { tableName: 'voters', label: 'Registered Voters & Accreditation Roster', category: 'Voter Registry', memoryKey: 'voters', order: 23 },
  { tableName: 'candidates', label: 'Candidate Nominations & Profiles', category: 'Nominations', memoryKey: 'candidates', order: 24 },
  { tableName: 'positions', label: 'Elective Positions', category: 'Ballot Structure', memoryKey: 'positions', order: 25, optionalKeepFlag: 'keepPositions' },
  { tableName: 'electoral_team_leads', label: 'Electoral Team Leads', category: 'Delegate Registration', memoryKey: 'electoralTeamLeads', order: 26 },
  { tableName: 'staff', label: 'Electoral Staff Officers', category: 'Election Operations', memoryKey: 'staff', order: 27, optionalKeepFlag: 'keepStaff' },
  { tableName: 'elections', label: 'Previous & Active Election Configurations', category: 'Election Configuration', memoryKey: 'elections', order: 28 },
];

export const NEW_ELECTION_PRESERVED_TABLE_SPECS: readonly PreservedTableSpec[] = [
  {
    tableName: 'admins',
    label: 'Admins Table (Administrator Accounts & Roles)',
    memoryKey: 'admins',
    mandatory: true,
    reason: 'Administrator authentication credentials, Super Admin roles, and permissions remain completely untouched.',
  },
  {
    tableName: 'certificate_templates',
    label: 'Certificate Design Templates & Branding Assets',
    memoryKey: 'certificateTemplates',
    mandatory: true,
    reason: 'Custom certificate templates, headings, logos, and branding styles remain reusable across elections.',
  },
  {
    tableName: 'system_meta',
    label: 'System Metadata, Keys & Reset Backups',
    memoryKey: 'systemMeta',
    mandatory: true,
    reason: 'Preserves cryptographic secrets and stores the recoverable pre-reset backup archive.',
  },
  {
    tableName: 'system_events',
    label: 'System Reset & Recovery Events',
    memoryKey: 'systemEvents',
    mandatory: true,
    reason: 'Stores permanent Super Admin reset records, timestamps, and affected counts.',
  },
  {
    tableName: 'registration_settings',
    label: 'Platform Registration Policies',
    memoryKey: 'registrationSettings',
    mandatory: true,
    reason: 'Retains platform registration channels, OTP settings, and expiration rules.',
  },
  {
    tableName: 'sms_provider_configs',
    label: 'SMS Gateway & Official Short Link Config',
    memoryKey: 'smsProviderConfigs',
    mandatory: true,
    reason: 'Retains SMSLive247 configuration, sender ID, and official website link.',
  },
  {
    tableName: 'hero_banners',
    label: 'Homepage Banner Slides',
    memoryKey: 'heroBanners',
    mandatory: true,
    reason: 'Platform CMS banners are explicitly preserved and not silently deleted.',
  },
  {
    tableName: 'banner_media',
    label: 'Banner Storage Media Files',
    memoryKey: 'bannerMedia',
    mandatory: true,
    reason: 'Uploaded storage media objects are explicitly preserved and accounted for.',
  },
];

function isMissingRelationError(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  const code = String(err?.code || '').toUpperCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

function getMemoryArrayCount(memoryStore: any, memoryKey: string): number {
  if (!memoryStore || !memoryKey) return 0;
  const val = memoryStore[memoryKey];
  if (val instanceof Map) return val.size;
  return Array.isArray(val) ? val.length : 0;
}

async function getAuthoritativeTableCount(
  client: SupabaseClient | null,
  memoryStore: any,
  tableName: string,
  memoryKey: string
): Promise<{ count: number; existsInSupabase: boolean }> {
  const memCount = getMemoryArrayCount(memoryStore, memoryKey);
  if (!client) {
    return { count: memCount, existsInSupabase: false };
  }
  try {
    const { count, error } = await client
      .from(tableName)
      .select('id', { count: 'exact', head: true });
    if (error) {
      if (isMissingRelationError(error)) {
        return { count: memCount, existsInSupabase: false };
      }
      throw error;
    }
    return {
      count: Math.max(Number(count ?? 0), memCount),
      existsInSupabase: true,
    };
  } catch (err: any) {
    if (isMissingRelationError(err)) {
      return { count: memCount, existsInSupabase: false };
    }
    return { count: memCount, existsInSupabase: false };
  }
}

export interface NewElectionResetPreviewResult {
  affectedTables: Array<{
    tableName: string;
    label: string;
    category: string;
    recordCount: number;
    order: number;
  }>;
  preservedTables: Array<{
    tableName: string;
    label: string;
    recordCount: number;
    mandatory: boolean;
    reason: string;
  }>;
  totalRecordsToDelete: number;
  affectedTableCount: number;
  preservedTableCount: number;
  adminsPreservedCount: number;
  historicalElectionsCount: number;
  databaseConnected: boolean;
}

export async function getNewElectionResetPreview(
  memoryStore: any,
  options: { keepPositions?: boolean; keepStaff?: boolean } = {}
): Promise<NewElectionResetPreviewResult> {
  const client = await getSupabaseClient();
  const keepPositions = Boolean(options.keepPositions);
  const keepStaff = Boolean(options.keepStaff);

  const affectedSpecs: OperationalTableSpec[] = [];
  const retainedOptionalSpecs: PreservedTableSpec[] = [];

  for (const spec of NEW_ELECTION_OPERATIONAL_TABLE_SPECS) {
    if (spec.optionalKeepFlag === 'keepPositions' && keepPositions) {
      retainedOptionalSpecs.push({
        tableName: spec.tableName,
        label: spec.label,
        memoryKey: spec.memoryKey,
        mandatory: false,
        reason: 'Retained by administrator election configuration option.',
      });
      continue;
    }
    if (spec.optionalKeepFlag === 'keepStaff' && keepStaff) {
      retainedOptionalSpecs.push({
        tableName: spec.tableName,
        label: spec.label,
        memoryKey: spec.memoryKey,
        mandatory: false,
        reason: 'Retained by administrator option (registration tallies reset to zero).',
      });
      continue;
    }
    affectedSpecs.push(spec);
  }

  const allPreservedSpecs = [...NEW_ELECTION_PRESERVED_TABLE_SPECS, ...retainedOptionalSpecs];

  const [affectedCounts, preservedCounts] = await Promise.all([
    Promise.all(
      affectedSpecs.map(async (spec) => {
        const res = await getAuthoritativeTableCount(client, memoryStore, spec.tableName, spec.memoryKey);
        return {
          tableName: spec.tableName,
          label: spec.label,
          category: spec.category,
          recordCount: res.count,
          order: spec.order,
        };
      })
    ),
    Promise.all(
      allPreservedSpecs.map(async (spec) => {
        const res = await getAuthoritativeTableCount(client, memoryStore, spec.tableName, spec.memoryKey);
        return {
          tableName: spec.tableName,
          label: spec.label,
          recordCount: res.count,
          mandatory: spec.mandatory,
          reason: spec.reason,
        };
      })
    ),
  ]);

  const totalRecordsToDelete = affectedCounts.reduce((acc, item) => acc + item.recordCount, 0);
  const adminsEntry = preservedCounts.find((p) => p.tableName === 'admins');
  const electionsAffectedEntry = affectedCounts.find((a) => a.tableName === 'elections');

  return {
    affectedTables: affectedCounts,
    preservedTables: preservedCounts,
    totalRecordsToDelete,
    affectedTableCount: affectedCounts.length,
    preservedTableCount: preservedCounts.length,
    adminsPreservedCount: adminsEntry?.recordCount ?? getMemoryArrayCount(memoryStore, 'admins'),
    historicalElectionsCount: electionsAffectedEntry?.recordCount ?? getMemoryArrayCount(memoryStore, 'elections'),
    databaseConnected: Boolean(client),
  };
}

export interface ExecuteNewElectionResetParams {
  memoryStore: any;
  newElection: any;
  keepPositions?: boolean;
  keepStaff?: boolean;
  actor: {
    id?: string;
    name: string;
    email?: string;
    role: string;
    ipAddress?: string;
  };
  onClearTransientCaches?: () => void;
}

export interface ExecuteNewElectionResetResult {
  success: boolean;
  rolledBack?: boolean;
  error?: string;
  election?: any;
  completedAt?: string;
  backupId?: string;
  backupCreatedAt?: string;
  totalRecordsCleared?: number;
  affectedTablesCount?: number;
  affectedTables?: Array<{ tableName: string; label: string; clearedCount: number }>;
  adminsPreservedCount?: number;
  electionsPreservedCount?: number;
  previousElectionsClearedCount?: number;
}

/**
 * Safely prepares and executes operational data reset when a Super Admin starts a new election:
 * 1. Creates and persists a recoverable pre-reset backup in `system_meta` + `system_events` BEFORE deleting anything.
 *    Aborts immediately if backup persistence fails.
 * 2. Deletes all affected tables (including previous records in `elections`) strictly in child-first dependency order (never touching `admins`).
 * 3. Rolls back all deleted rows if any deletion step fails mid-flight.
 * 4. Inserts the newly created election into `elections` and logs the reset operation.
 */
export async function executeNewElectionOperationalReset(
  params: ExecuteNewElectionResetParams
): Promise<ExecuteNewElectionResetResult> {
  const { memoryStore, newElection, keepPositions = false, keepStaff = false, actor, onClearTransientCaches } = params;
  const nowIso = new Date().toISOString();
  const client = await getSupabaseClient();

  const tablesToClear = NEW_ELECTION_OPERATIONAL_TABLE_SPECS.filter((spec) => {
    if (spec.optionalKeepFlag === 'keepPositions' && keepPositions) return false;
    if (spec.optionalKeepFlag === 'keepStaff' && keepStaff) return false;
    return true;
  });

  // Step 1: Snapshot current state for memory rollback
  const previousMemorySnapshot: Record<string, any[]> = {
    elections: JSON.parse(JSON.stringify(memoryStore.elections || [])),
  };
  for (const spec of tablesToClear) {
    const arr = Array.isArray(memoryStore[spec.memoryKey]) ? memoryStore[spec.memoryKey] : [];
    previousMemorySnapshot[spec.tableName] = JSON.parse(JSON.stringify(arr));
  }
  if (keepStaff && Array.isArray(memoryStore.staff)) {
    previousMemorySnapshot['staff_kept'] = JSON.parse(JSON.stringify(memoryStore.staff));
  }

  // Step 2: Fetch authoritative operational rows for BOTH recoverable backup & rollback buffer
  const operationalBackupTables: Record<string, any[]> = {};
  const rollbackTableRows = new Map<string, { rows: any[]; existsInSupabase: boolean }>();
  const backupCounts: Record<string, number> = {};
  let totalRecordsBackedUp = 0;

  for (const spec of tablesToClear) {
    const memRows = Array.isArray(memoryStore[spec.memoryKey]) ? memoryStore[spec.memoryKey] : [];
    let remoteRows: any[] = [];
    let existsInSupabase = false;
    if (client) {
      try {
        remoteRows = await fetchAllFromTable(client, spec.tableName);
        existsInSupabase = true;
      } catch (err: any) {
        if (isMissingRelationError(err)) {
          existsInSupabase = false;
          remoteRows = [];
        } else {
          return {
            success: false,
            error: `Pre-reset backup failed while reading "${spec.tableName}": ${err?.message || 'Read error'}. No records were deleted.`,
          };
        }
      }
    }
    const combinedRows =
      remoteRows.length > 0
        ? memRows.length > 0
          ? deduplicateList([...memRows, ...remoteRows])
          : remoteRows
        : memRows;

    rollbackTableRows.set(spec.tableName, { rows: combinedRows, existsInSupabase });
    const sanitized = combinedRows.map(sanitizeBackupRow);
    operationalBackupTables[spec.tableName] = sanitized;
    backupCounts[spec.tableName] = combinedRows.length;
    totalRecordsBackedUp += combinedRows.length;
  }

  const backupId = `pre_reset_backup_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const backupCreatedAt = nowIso;
  const backupDoc = {
    id: backupId,
    type: 'pre_reset_backup',
    createdAt: backupCreatedAt,
    initiatedBy: actor.name,
    initiatedById: actor.id || '',
    initiatedByEmail: actor.email || '',
    initiatedByRole: actor.role,
    ipAddress: actor.ipAddress || '127.0.0.1',
    targetElectionId: newElection.id,
    targetElectionTitle: newElection.title,
    totalRecordsBackedUp,
    tableCounts: backupCounts,
    tables: operationalBackupTables,
  };

  const preResetEvent = {
    id: `sys-backup-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    action: 'PRE_RESET_BACKUP_CREATED',
    timestamp: backupCreatedAt,
    backupId,
    adminId: actor.id || '',
    adminEmail: actor.email || '',
    adminName: actor.name,
    adminRole: actor.role,
    ipAddress: actor.ipAddress || '127.0.0.1',
    electionId: newElection.id,
    electionTitle: newElection.title,
    totalRecordsBackedUp,
    tableCounts: backupCounts,
    details: `Recoverable backup "${backupId}" (${totalRecordsBackedUp} operational records across ${tablesToClear.length} tables) verified before starting "${newElection.title}".`,
  };

  // Persist recoverable backup BEFORE deleting a single operational record
  if (client) {
    try {
      await upsertRows(client, 'system_meta', [backupDoc]);
      await upsertRows(client, 'system_events', [preResetEvent]);
    } catch (backupErr: any) {
      return {
        success: false,
        error: `Mandatory pre-reset backup could not be persisted (${backupErr?.message || 'backup write failed'}). Database reset aborted; zero records were deleted.`,
      };
    }
  }

  // Step 3: Child-first sequential deletion with full rollback compensation on failure
  const deletedTablesRollback: Array<{ tableName: string; rows: any[] }> = [];
  const clearedSummary: Array<{ tableName: string; label: string; clearedCount: number }> = [];

  try {
    for (const spec of tablesToClear) {
      const snapshot = rollbackTableRows.get(spec.tableName);
      const countCleared = snapshot?.rows?.length ?? 0;

      if (client && snapshot?.existsInSupabase) {
        const { error: delErr } = await client.from(spec.tableName).delete().neq('id', '');
        if (delErr) {
          if (!isMissingRelationError(delErr)) {
            throw new Error(`Failed clearing table "${spec.tableName}": ${delErr.message}`);
          }
        } else if (snapshot.rows.length > 0) {
          deletedTablesRollback.push({ tableName: spec.tableName, rows: snapshot.rows });
        }
      }

      clearedSummary.push({
        tableName: spec.tableName,
        label: spec.label,
        clearedCount: countCleared,
      });
    }

    // Step 4: Insert ONLY the newly created election AFTER clearing all affected tables (including elections)
    const updatedElections = [newElection];
    const previousElectionsClearedCount =
      clearedSummary.find((item) => item.tableName === 'elections')?.clearedCount ?? 0;
    if (client) {
      await upsertRows(client, 'elections', [newElection]);
      if (keepStaff && Array.isArray(memoryStore.staff) && memoryStore.staff.length > 0) {
        const resetStaff = memoryStore.staff.map((s: any) => ({ ...s, registeredCount: 0 }));
        await upsertRows(client, 'staff', resetStaff);
      }
    }

    const completedAt = new Date().toISOString();
    const completionAuditEntry = {
      id: `audit-newelec-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName: actor.name,
      actorRole: 'Super Admin',
      action: 'NEW_ELECTION_STARTED_RESET',
      details: `Super Admin "${actor.name}" started new election "${newElection.title}" and cleared ${totalRecordsBackedUp} records across ${clearedSummary.length} tables including ${previousElectionsClearedCount} previous election record(s) (Backup: ${backupId}). Admins preserved.`,
      ipAddress: actor.ipAddress || '127.0.0.1',
      timestamp: completedAt,
      type: 'election',
    };

    const completionSystemEvent = {
      id: `sys-newelec-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      action: 'NEW_ELECTION_STARTED_RESET_COMPLETED',
      timestamp: completedAt,
      backupId,
      adminId: actor.id || '',
      adminEmail: actor.email || '',
      adminName: actor.name,
      adminRole: actor.role,
      ipAddress: actor.ipAddress || '127.0.0.1',
      electionId: newElection.id,
      electionTitle: newElection.title,
      totalRecordsCleared: totalRecordsBackedUp,
      affectedTablesCount: clearedSummary.length,
      adminsPreservedCount: Array.isArray(memoryStore.admins) ? memoryStore.admins.length : 0,
      electionsPreservedCount: updatedElections.length,
      previousElectionsClearedCount,
      tableBreakdown: clearedSummary,
      details: completionAuditEntry.details,
    };

    if (client) {
      await upsertRows(client, 'system_events', [completionSystemEvent]).catch(() => {});
      await upsertRows(client, 'audit_logs', [completionAuditEntry]).catch(() => {});
    }

    // Update in-memory store atomically only after remote commit succeeded
    for (const spec of tablesToClear) {
      memoryStore[spec.memoryKey] = [];
    }
    if (keepStaff && Array.isArray(memoryStore.staff)) {
      memoryStore.staff = memoryStore.staff.map((s: any) => ({ ...s, registeredCount: 0 }));
    }
    memoryStore.elections = updatedElections;
    if (!Array.isArray(memoryStore.systemMeta)) memoryStore.systemMeta = [];
    memoryStore.systemMeta.unshift(backupDoc);
    if (!Array.isArray(memoryStore.auditLogs)) memoryStore.auditLogs = [];
    memoryStore.auditLogs = [completionAuditEntry];

    if (onClearTransientCaches) {
      onClearTransientCaches();
    }

    lastSyncTimestamp = completedAt;

    return {
      success: true,
      election: newElection,
      completedAt,
      backupId,
      backupCreatedAt,
      totalRecordsCleared: totalRecordsBackedUp,
      affectedTablesCount: clearedSummary.length,
      affectedTables: clearedSummary,
      adminsPreservedCount: Array.isArray(memoryStore.admins) ? memoryStore.admins.length : 0,
      electionsPreservedCount: updatedElections.length,
      previousElectionsClearedCount,
    };
  } catch (err: any) {
    console.error('New election operational reset failed, executing rollback:', err?.message);
    if (client) {
      try {
        // Restore deleted tables in reverse (parent-first, including elections) order
        for (const deleted of [...deletedTablesRollback].reverse()) {
          if (deleted.rows.length > 0) {
            await upsertRows(client, deleted.tableName, deleted.rows);
          }
        }
        await upsertRows(client, 'system_events', [
          {
            id: `sys-reset-rollback-${Date.now()}`,
            action: 'NEW_ELECTION_RESET_ROLLED_BACK',
            timestamp: new Date().toISOString(),
            backupId,
            adminName: actor.name,
            adminEmail: actor.email || '',
            electionTitle: newElection.title,
            error: err?.message || 'Reset error',
          },
        ]).catch(() => {});
      } catch (rollbackErr: any) {
        console.error('Supabase reset rollback warning:', rollbackErr?.message);
      }
    }

    // Restore memoryStore snapshot
    memoryStore.elections = previousMemorySnapshot.elections || [];
    for (const spec of tablesToClear) {
      if (previousMemorySnapshot[spec.tableName]) {
        memoryStore[spec.memoryKey] = previousMemorySnapshot[spec.tableName];
      }
    }
    if (keepStaff && previousMemorySnapshot['staff_kept']) {
      memoryStore.staff = previousMemorySnapshot['staff_kept'];
    }

    return {
      success: false,
      rolledBack: true,
      error: `Database reset failed and was rolled back (${err?.message || 'Unexpected database error'}). Operational data and elections remain intact.`,
    };
  }
}

// =============================================================================
// SINGLE ACTIVE ELECTION LIFECYCLE STATE & COMPLETE ELECTION DELETION
// =============================================================================

export async function setElectionLifecycleDeletedState(
  memoryStore: any,
  deleted: boolean,
  extraMeta: Record<string, any> = {}
): Promise<void> {
  const doc = {
    id: 'election_lifecycle_state',
    electionDeleted: Boolean(deleted),
    updatedAt: new Date().toISOString(),
    ...extraMeta,
  };
  if (!Array.isArray(memoryStore.systemMeta)) {
    memoryStore.systemMeta = [];
  }
  const existingIdx = memoryStore.systemMeta.findIndex((m: any) => m && m.id === 'election_lifecycle_state');
  if (existingIdx >= 0) {
    memoryStore.systemMeta[existingIdx] = { ...memoryStore.systemMeta[existingIdx], ...doc };
  } else {
    memoryStore.systemMeta.unshift(doc);
  }
  const client = await getSupabaseClient();
  if (client) {
    await upsertRows(client, 'system_meta', [doc]).catch(() => {});
  }
}

export async function getElectionDeletionPreview(
  memoryStore: any
): Promise<NewElectionResetPreviewResult & { targetElection: any | null }> {
  const preview = await getNewElectionResetPreview(memoryStore, {
    keepPositions: false,
    keepStaff: false,
  });
  const targetElection =
    (Array.isArray(memoryStore?.elections) &&
      (memoryStore.elections.find((e: any) => e && e.status === 'active') || memoryStore.elections[0])) ||
    null;
  return {
    ...preview,
    targetElection,
  };
}

export interface ExecuteCompleteElectionDeletionParams {
  memoryStore: any;
  targetElection: any;
  actor: {
    id?: string;
    name: string;
    email?: string;
    role: string;
    ipAddress?: string;
  };
  onClearTransientCaches?: () => void;
}

export interface ExecuteCompleteElectionDeletionResult {
  success: boolean;
  rolledBack?: boolean;
  error?: string;
  deletedElectionId?: string;
  deletedElectionTitle?: string;
  deletedAt?: string;
  backupId?: string;
  backupCreatedAt?: string;
  totalRecordsCleared?: number;
  affectedTablesCount?: number;
  affectedTables?: Array<{ tableName: string; label: string; clearedCount: number }>;
  adminsPreservedCount?: number;
  preservedTables?: Array<{ tableName: string; label: string; recordCount: number }>;
}

const PRESERVED_DELETION_AUDIT_ACTIONS = new Set([
  'ELECTION_COMPLETELY_DELETED',
  'NEW_ELECTION_STARTED_RESET',
]);

/**
 * Completely deletes the active/current election and ALL operational election tables in strict
 * child-first dependency order, AFTER persisting a recoverable pre-deletion backup.
 * Strictly preserves `admins`, non-election shared platform configs, and permanent deletion audit records.
 * Leaves `elections` completely empty (`[]`) until an authorized Super Admin creates a new election.
 */
export async function executeCompleteElectionDeletion(
  params: ExecuteCompleteElectionDeletionParams
): Promise<ExecuteCompleteElectionDeletionResult> {
  const { memoryStore, targetElection, actor, onClearTransientCaches } = params;
  const nowIso = new Date().toISOString();
  const client = await getSupabaseClient();
  const targetElectionId = String(targetElection?.id || targetElection?._id || '');
  const targetElectionTitle = String(targetElection?.title || 'Configured Election').trim();

  const tablesToClear = [...NEW_ELECTION_OPERATIONAL_TABLE_SPECS];

  // Snapshot existing preserved administrative deletion audit records (not overwritten)
  const existingAuditLogs = Array.isArray(memoryStore.auditLogs) ? memoryStore.auditLogs : [];
  const preservedDeletionAuditLogs = existingAuditLogs
    .filter((entry: any) => entry && PRESERVED_DELETION_AUDIT_ACTIONS.has(String(entry.action || '')))
    .slice(0, 50);

  // Step 1: Snapshot in-memory state for rollback
  const previousMemorySnapshot: Record<string, any[]> = {
    elections: JSON.parse(JSON.stringify(memoryStore.elections || [])),
  };
  for (const spec of tablesToClear) {
    const arr = Array.isArray(memoryStore[spec.memoryKey]) ? memoryStore[spec.memoryKey] : [];
    previousMemorySnapshot[spec.tableName] = JSON.parse(JSON.stringify(arr));
  }

  // Step 2: Build authoritative pre-deletion backup & rollback snapshot
  const operationalBackupTables: Record<string, any[]> = {};
  const rollbackTableRows = new Map<string, { rows: any[]; existsInSupabase: boolean }>();
  const backupCounts: Record<string, number> = {};
  let totalRecordsBackedUp = 0;

  for (const spec of tablesToClear) {
    const memRows = Array.isArray(memoryStore[spec.memoryKey]) ? memoryStore[spec.memoryKey] : [];
    let remoteRows: any[] = [];
    let existsInSupabase = false;
    if (client) {
      try {
        remoteRows = await fetchAllFromTable(client, spec.tableName);
        existsInSupabase = true;
      } catch (err: any) {
        if (isMissingRelationError(err)) {
          existsInSupabase = false;
          remoteRows = [];
        } else {
          return {
            success: false,
            error: `Pre-deletion backup failed while reading "${spec.tableName}": ${err?.message || 'Read error'}. No records were deleted.`,
          };
        }
      }
    }

    const combinedRows =
      remoteRows.length > 0
        ? memRows.length > 0
          ? deduplicateList([...memRows, ...remoteRows])
          : remoteRows
        : memRows;

    rollbackTableRows.set(spec.tableName, { rows: combinedRows, existsInSupabase });
    operationalBackupTables[spec.tableName] = combinedRows.map(sanitizeBackupRow);
    backupCounts[spec.tableName] = combinedRows.length;
    totalRecordsBackedUp += combinedRows.length;
  }

  const backupId = `pre_deletion_backup_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const backupCreatedAt = nowIso;
  const backupDoc = {
    id: backupId,
    type: 'pre_reset_backup',
    subtype: 'complete_election_deletion',
    createdAt: backupCreatedAt,
    initiatedBy: actor.name,
    initiatedById: actor.id || '',
    initiatedByEmail: actor.email || '',
    initiatedByRole: actor.role,
    ipAddress: actor.ipAddress || '127.0.0.1',
    targetElectionId,
    targetElectionTitle,
    totalRecordsBackedUp,
    tableCounts: backupCounts,
    tables: operationalBackupTables,
  };

  const preDeletionEvent = {
    id: `sys-delbackup-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    action: 'PRE_DELETION_BACKUP_CREATED',
    timestamp: backupCreatedAt,
    backupId,
    adminId: actor.id || '',
    adminEmail: actor.email || '',
    adminName: actor.name,
    adminRole: actor.role,
    ipAddress: actor.ipAddress || '127.0.0.1',
    electionId: targetElectionId,
    electionTitle: targetElectionTitle,
    totalRecordsBackedUp,
    tableCounts: backupCounts,
    details: `Recoverable pre-deletion backup "${backupId}" (${totalRecordsBackedUp} operational records across ${tablesToClear.length} tables) verified before deleting "${targetElectionTitle}".`,
  };

  if (client) {
    try {
      await upsertRows(client, 'system_meta', [backupDoc]);
      await upsertRows(client, 'system_events', [preDeletionEvent]);
    } catch (backupErr: any) {
      return {
        success: false,
        error: `Mandatory pre-deletion backup could not be persisted (${backupErr?.message || 'backup write failed'}). Election deletion aborted; zero records were deleted.`,
      };
    }
  }

  // Step 3: Child-first sequential deletion with full rollback compensation
  const deletedTablesRollback: Array<{ tableName: string; rows: any[] }> = [];
  const clearedSummary: Array<{ tableName: string; label: string; clearedCount: number }> = [];

  try {
    for (const spec of tablesToClear) {
      const snapshot = rollbackTableRows.get(spec.tableName);
      const countCleared = snapshot?.rows?.length ?? 0;

      if (client && snapshot?.existsInSupabase) {
        const { error: delErr } = await client.from(spec.tableName).delete().neq('id', '');
        if (delErr) {
          if (!isMissingRelationError(delErr)) {
            throw new Error(`Failed clearing table "${spec.tableName}": ${delErr.message}`);
          }
        } else if (snapshot.rows.length > 0) {
          deletedTablesRollback.push({ tableName: spec.tableName, rows: snapshot.rows });
        }
      }

      clearedSummary.push({
        tableName: spec.tableName,
        label: spec.label,
        clearedCount: countCleared,
      });
    }

    const deletedAt = new Date().toISOString();
    const deletionAuditEntry = {
      id: `audit-elecdelete-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName: actor.name,
      actorRole: 'Super Admin',
      action: 'ELECTION_COMPLETELY_DELETED',
      details: `Super Admin "${actor.name}" permanently deleted election "${targetElectionTitle}" and cleared ${totalRecordsBackedUp} operational records across ${clearedSummary.length} tables (Backup: ${backupId}). Administrator accounts and platform configs preserved.`,
      electionId: targetElectionId,
      ipAddress: actor.ipAddress || '127.0.0.1',
      timestamp: deletedAt,
      type: 'election',
    };

    const adminsPreservedCount = Array.isArray(memoryStore.admins) ? memoryStore.admins.length : 0;

    const deletionSystemEvent = {
      id: `sys-elecdelete-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      action: 'ELECTION_COMPLETELY_DELETED',
      timestamp: deletedAt,
      backupId,
      adminId: actor.id || '',
      adminEmail: actor.email || '',
      adminName: actor.name,
      adminRole: actor.role,
      ipAddress: actor.ipAddress || '127.0.0.1',
      electionId: targetElectionId,
      electionTitle: targetElectionTitle,
      totalRecordsCleared: totalRecordsBackedUp,
      affectedTablesCount: clearedSummary.length,
      adminsPreservedCount,
      tableBreakdown: clearedSummary,
      details: deletionAuditEntry.details,
    };

    const nextAuditLogs = [deletionAuditEntry, ...preservedDeletionAuditLogs];

    if (client) {
      await upsertRows(client, 'system_events', [deletionSystemEvent]).catch(() => {});
      await upsertRows(client, 'audit_logs', nextAuditLogs).catch(() => {});
    }

    // Update in-memory store atomically (keep elections strictly empty)
    for (const spec of tablesToClear) {
      memoryStore[spec.memoryKey] = [];
    }
    memoryStore.elections = [];
    if (!Array.isArray(memoryStore.systemMeta)) memoryStore.systemMeta = [];
    memoryStore.systemMeta.unshift(backupDoc);
    if (!Array.isArray(memoryStore.systemEvents)) memoryStore.systemEvents = [];
    memoryStore.systemEvents.unshift(preDeletionEvent, deletionSystemEvent);
    memoryStore.auditLogs = nextAuditLogs;

    await setElectionLifecycleDeletedState(memoryStore, true, {
      deletedAt,
      lastDeletedElectionId: targetElectionId,
      lastDeletedElectionTitle: targetElectionTitle,
      lastBackupId: backupId,
    });

    if (onClearTransientCaches) {
      onClearTransientCaches();
    }

    const preservedTables = NEW_ELECTION_PRESERVED_TABLE_SPECS.map((spec) => ({
      tableName: spec.tableName,
      label: spec.label,
      recordCount: getMemoryArrayCount(memoryStore, spec.memoryKey),
    }));

    lastSyncTimestamp = deletedAt;

    return {
      success: true,
      deletedElectionId: targetElectionId,
      deletedElectionTitle: targetElectionTitle,
      deletedAt,
      backupId,
      backupCreatedAt,
      totalRecordsCleared: totalRecordsBackedUp,
      affectedTablesCount: clearedSummary.length,
      affectedTables: clearedSummary,
      adminsPreservedCount,
      preservedTables,
    };
  } catch (err: any) {
    console.error('Complete election deletion failed, executing rollback:', err?.message);
    if (client) {
      try {
        for (const deleted of [...deletedTablesRollback].reverse()) {
          if (deleted.rows.length > 0) {
            await upsertRows(client, deleted.tableName, deleted.rows);
          }
        }
        await upsertRows(client, 'system_events', [
          {
            id: `sys-delrollback-${Date.now()}`,
            action: 'ELECTION_DELETION_ROLLED_BACK',
            timestamp: new Date().toISOString(),
            backupId,
            adminName: actor.name,
            adminEmail: actor.email || '',
            electionTitle: targetElectionTitle,
            error: err?.message || 'Deletion error',
          },
        ]).catch(() => {});
      } catch (rollbackErr: any) {
        console.error('Supabase deletion rollback warning:', rollbackErr?.message);
      }
    }

    memoryStore.elections = previousMemorySnapshot.elections || [];
    for (const spec of tablesToClear) {
      if (previousMemorySnapshot[spec.tableName]) {
        memoryStore[spec.memoryKey] = previousMemorySnapshot[spec.tableName];
      }
    }

    return {
      success: false,
      rolledBack: true,
      error: `Election deletion failed and was rolled back (${err?.message || 'Unexpected database error'}). Operational data and election remain intact.`,
    };
  }
}



