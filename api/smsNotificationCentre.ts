import express from 'express';
import crypto from 'crypto';
import {
  clearSmsTelemetryInSupabase,
  persistToSupabase,
  persistBatchToSupabase,
} from './db.js';
import {
  DEFAULT_OFFICIAL_GVOX_SMS_LINK,
  ONE_PAGE_SMS_LIMIT_ERROR,
  calculateSmsSegmentsServer,
  deriveDefaultOfficialSiteLinkServer,
  dispatchBulkSmsChunkViaGateway,
  dispatchSmsViaGateway,
  fetchProviderSenderIds,
  fetchProviderWalletBalance,
  fetchSmsLive247BatchStatus,
  fetchSmsLive247MessagesList,
  fetchSmsLive247MessageStatus,
  getSmsConfigSummary,
  hasSmsPersonalizationTokensServer,
  mapSmsLive247StatusToUnified,
  normalizeNigerianProviderPhone,
  prepareAndValidateOnePageSmsServer,
  requestProviderSenderIdRegistration,
  resolveOfficialSmsLinkFromStore,
  resolvePersonalizedSmsBodyServer,
  sanitizeSmsBaseUrl,
  setActiveOfficialSmsLinkServer,
  setSmsConnectionTelemetryState,
  validateAndNormalizeSmsSiteLinkServer,
  validateBulkMessagesOnePageServer,
  verifySmsLive247WebhookAuth,
  verifyTermiiWebhookSignature,
} from './smsService.js';
import {
  normalizeRegistrationSmsStatus,
  recordCredentialAuditLog,
  sanitizeVoterForClient,
} from './registrationCredentials.js';
import { registerVoterCredentialsSmsCentreRoutes } from './voterCredentialsSmsCentre.js';

export interface SmsCentreDeps {
  memoryStore: any;
  getSessionFromRequest: (
    req: express.Request
  ) => { role: string; userId: string; user: any; expiresAt: number } | null;
  broadcastDataChange: (event: string, payload?: Record<string, any>) => void;
  hashPassword?: (plainText: string) => string;
  verifyPassword?: (plainText: string, storedHashOrPlain: string) => boolean;
}

const activeCampaignLocks = new Set<string>();
const VALID_SENDER_STATUSES = new Set([
  'not_configured',
  'pending_approval',
  'approved',
  'rejected',
]);

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

function getTargetElection(memoryStore: any, requestedElectionId?: string) {
  const elections: any[] = Array.isArray(memoryStore.elections) ? memoryStore.elections : [];
  if (requestedElectionId) {
    const found = elections.find(
      (e) => String(e?.id || '') === String(requestedElectionId) || String(e?._id || '') === String(requestedElectionId)
    );
    if (found) return found;
  }
  return elections.find((e) => e?.status === 'active') || elections[0] || {
    id: 'elec-default',
    title: 'OFFICIAL ELECTION PORTAL',
  };
}

function normalizeStoredBaseUrlForActiveProvider(storedBaseUrl?: string, provider?: string): string | undefined {
  if (!storedBaseUrl) return undefined;
  // Migrate stale default Termii base URL automatically when primary provider is SMSLive247
  if (provider === 'smslive247' && /termii\.com/i.test(String(storedBaseUrl))) {
    return 'https://api.smslive247.com';
  }
  return storedBaseUrl;
}

function getEffectiveSmsProviderConfig(memoryStore: any) {
  if (!Array.isArray(memoryStore.smsProviderConfigs)) {
    memoryStore.smsProviderConfigs = [];
  }
  const stored = memoryStore.smsProviderConfigs.find((c: any) => c?.id === 'default') || null;
  const baseEnvCheck = getSmsConfigSummary(undefined, stored?.senderId);
  const migratedBaseUrl = normalizeStoredBaseUrlForActiveProvider(stored?.baseUrl, baseEnvCheck.provider);
  const envSummary = getSmsConfigSummary(migratedBaseUrl, stored?.senderId);

  const effectiveSender = String(stored?.senderId || envSummary.senderId || '').trim();
  let senderIdStatus = stored?.senderIdStatus;
  if (!VALID_SENDER_STATUSES.has(senderIdStatus)) {
    senderIdStatus = effectiveSender
      ? envSummary.configured
        ? 'approved'
        : 'pending_approval'
      : 'not_configured';
  }
  if (envSummary.provider === 'smslive247' && envSummary.configured && senderIdStatus === 'pending_approval') {
    senderIdStatus = 'approved';
  }

  const defaultSiteLink = deriveDefaultOfficialSiteLinkServer();
  const storedLinkCheck = stored?.officialSiteLink
    ? validateAndNormalizeSmsSiteLinkServer(String(stored.officialSiteLink))
    : null;
  const officialSiteLink =
    storedLinkCheck && storedLinkCheck.valid
      ? storedLinkCheck.value
      : defaultSiteLink || DEFAULT_OFFICIAL_GVOX_SMS_LINK;
  setActiveOfficialSmsLinkServer(officialSiteLink);

  return {
    id: 'default',
    provider: envSummary.provider,
    providerDisplayName: envSummary.providerDisplayName,
    providerMode: envSummary.mode,
    apiConfigured: envSummary.configured,
    apiKeyMasked: envSummary.apiKeyMasked,
    connectionStatus: envSummary.connectionStatus,
    connectionError: envSummary.connectionError,
    lastSuccessfulConnectionAt: envSummary.lastSuccessfulConnectionAt || stored?.lastSuccessfulConnectionAt,
    baseUrl: envSummary.baseUrl,
    senderId: effectiveSender || 'G-VOX',
    senderIdStatus,
    senderIdCompany: stored?.senderIdCompany || 'G-VOX Electoral Commission',
    senderIdUseCase:
      stored?.senderIdUseCase ||
      'Official voter registration credentials, election commencement alerts, and administration reminders.',
    defaultChannel: (stored?.defaultChannel === 'dnd' ? 'dnd' : 'generic') as 'generic' | 'dnd',
    pricePerSegment:
      typeof stored?.pricePerSegment === 'number' && !Number.isNaN(stored.pricePerSegment) && stored.pricePerSegment >= 0
        ? stored.pricePerSegment
        : null,
    currency: String(stored?.currency || (envSummary.provider === 'smslive247' ? 'CREDITS' : 'NGN')).toUpperCase(),
    batchSize: Math.min(1000, Math.max(1, Number(stored?.batchSize || 100))),
    rateLimitPerSecond: Math.min(100, Math.max(1, Number(stored?.rateLimitPerSecond || 20))),
    allowDuplicatePhones: Boolean(stored?.allowDuplicatePhones),
    requireSuperAdminForExport: Boolean(stored?.requireSuperAdminForExport),
    providerUseCaseApproved:
      envSummary.provider === 'smslive247'
        ? true
        : typeof stored?.providerUseCaseApproved === 'boolean'
        ? stored.providerUseCaseApproved
        : false,
    officialSiteLink,
    defaultSiteLink,
    shortLinks: Array.isArray(stored?.shortLinks) ? stored.shortLinks : [],
    updatedBy: stored?.updatedBy || 'System Default',
    updatedAt: stored?.updatedAt || new Date().toISOString(),
  };
}

function requireSmsAdminAuth(
  deps: SmsCentreDeps,
  req: express.Request,
  res: express.Response,
  options?: { requireSuperAdmin?: boolean }
) {
  const session = deps.getSessionFromRequest(req);
  if (!session) {
    res.status(401).json({
      success: false,
      error: 'Authentication required. Please sign in as an Electoral Administrator.',
    });
    return null;
  }
  if (session.role !== 'admin' || !session.user) {
    res.status(403).json({
      success: false,
      error: 'Access denied. Only authorized Administrators can access the SMS Notification Centre.',
    });
    return null;
  }

  const adminSubRole = String(session.user.role || 'admin').toLowerCase();
  if (adminSubRole === 'observer') {
    res.status(403).json({
      success: false,
      error: 'Observers have read-only status and are not permitted to access voter phone exports or SMS dispatch.',
    });
    return null;
  }

  if (options?.requireSuperAdmin && adminSubRole !== 'super_admin') {
    res.status(403).json({
      success: false,
      error: 'Super Administrator authorization is required for this configuration action.',
    });
    return null;
  }

  return session;
}

async function recordSmsAudit(
  memoryStore: any,
  params: {
    actorId?: string;
    actorName: string;
    actorRole: string;
    action: string;
    electionId?: string;
    campaignId?: string;
    details: string;
    metadata?: Record<string, any>;
    ipAddress?: string;
    mirrorToMainAudit?: boolean;
  }
) {
  if (!Array.isArray(memoryStore.smsCentreAuditLogs)) {
    memoryStore.smsCentreAuditLogs = [];
  }
  const entry = {
    id: `sms-aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    actorId: params.actorId || '',
    actorName: params.actorName,
    actorRole: params.actorRole,
    action: params.action,
    electionId: params.electionId || '',
    campaignId: params.campaignId || '',
    details: params.details,
    metadata: params.metadata || {},
    ipAddress: params.ipAddress || '',
    timestamp: new Date().toISOString(),
  };
  memoryStore.smsCentreAuditLogs.unshift(entry);
  if (memoryStore.smsCentreAuditLogs.length > 2000) {
    memoryStore.smsCentreAuditLogs.length = 2000;
  }
  await persistToSupabase('sms_centre_audit_logs', entry.id, entry).catch(() => {});

  if (params.mirrorToMainAudit) {
    if (!Array.isArray(memoryStore.auditLogs)) {
      memoryStore.auditLogs = [];
    }
    const mainAudit = {
      id: `audit-sms-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      actorName: params.actorName,
      actorRole: params.actorRole === 'super_admin' ? 'Super Admin' : 'Admin',
      action: params.action,
      details: params.details,
      ipAddress: params.ipAddress || '',
      timestamp: entry.timestamp,
      type: 'election',
    };
    memoryStore.auditLogs.unshift(mainAudit);
    await persistToSupabase('audit_logs', mainAudit.id, mainAudit).catch(() => {});
  }
  return entry;
}

function getPreferenceForVoter(memoryStore: any, voter: any, normalizedPhone: string) {
  const prefs: any[] = Array.isArray(memoryStore.voterCommunicationPreferences)
    ? memoryStore.voterCommunicationPreferences
    : [];
  const voterId = String(voter?.voterId || '');
  const voterRecordId = String(voter?.id || '');
  return (
    prefs.find(
      (p) =>
        (voterRecordId && String(p?.voterRecordId || '') === voterRecordId) ||
        (voterId && String(p?.voterId || '') === voterId) ||
        (normalizedPhone && String(p?.normalizedPhone || '') === normalizedPhone)
    ) || null
  );
}

function isVoterInactive(voter: any): boolean {
  const st = String(voter?.status || 'active').toLowerCase();
  return st === 'disabled' || st === 'suspended' || st === 'pending_approval';
}

function buildVoterDirectory(
  memoryStore: any,
  params: {
    electionId?: string;
    mode?: string;
    constituency?: string;
    ward?: string;
    search?: string;
    ids?: string[];
    allowDuplicatePhonesOverride?: boolean;
  }
) {
  const activeElection =
    (memoryStore.elections || []).find((e: any) => e?.status === 'active') ||
    (memoryStore.elections || [])[0];
  const targetElection = getTargetElection(memoryStore, params.electionId);
  const targetElectionId = String(targetElection?.id || 'elec-default');
  const activeElectionId = String(activeElection?.id || '');

  const config = getEffectiveSmsProviderConfig(memoryStore);
  const allowDuplicates =
    typeof params.allowDuplicatePhonesOverride === 'boolean'
      ? params.allowDuplicatePhonesOverride
      : config.allowDuplicatePhones;

  const allVoters: any[] = Array.isArray(memoryStore.voters) ? memoryStore.voters : [];

  // Strict election isolation: exclude voters tied to other elections
  const electionVoters = allVoters.filter((v) => {
    if (!v) return false;
    if (v.electionId) {
      return String(v.electionId) === targetElectionId;
    }
    return targetElectionId === activeElectionId;
  });

  const constituenciesSet = new Set<string>();
  const wardsSet = new Set<string>();

  for (const v of electionVoters) {
    const c = String(v.constituency || '').trim();
    const w = String(v.ward || v.department || '').trim();
    if (c) constituenciesSet.add(c);
    if (w) wardsSet.add(w);
  }

  const mode = String(params.mode || 'all_eligible');
  const filterConstituency = String(params.constituency || '').trim().toLowerCase();
  const filterWard = String(params.ward || '').trim().toLowerCase();
  const search = String(params.search || '').trim().toLowerCase();
  const selectedIdsSet =
    Array.isArray(params.ids) && params.ids.length > 0
      ? new Set(params.ids.map((x) => String(x)))
      : null;

  // Apply scope filters BEFORE dedup so counts reflect the scoped cohort accurately
  const scopedVoters = electionVoters.filter((v) => {
    const cVal = String(v.constituency || v.department || '').trim().toLowerCase();
    const wVal = String(v.ward || v.department || '').trim().toLowerCase();

    if (mode === 'constituency' && filterConstituency && filterConstituency !== 'all') {
      if (cVal !== filterConstituency) return false;
    } else if (filterConstituency && filterConstituency !== 'all') {
      if (cVal !== filterConstituency) return false;
    }

    if (mode === 'ward' && filterWard && filterWard !== 'all') {
      if (wVal !== filterWard) return false;
    } else if (filterWard && filterWard !== 'all') {
      if (wVal !== filterWard) return false;
    }

    if (search) {
      const hay = [
        v.fullName,
        v.name,
        v.voterId,
        v.registrationNumber,
        v.phoneNumber,
        v.phone,
        v.constituency,
        v.department,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(search)) return false;
    }

    return true;
  });

  let totalValidPhones = 0;
  let totalInvalidPhones = 0;
  let totalDuplicatePhones = 0;
  let totalOptedOut = 0;
  let totalInactiveExcluded = 0;

  const seenPhones = new Set<string>();
  const eligibleVoters: any[] = [];
  const excludedVoters: any[] = [];

  for (const v of scopedVoters) {
    const rawPhone = String(v.phoneNumber || v.phone || '').trim();
    const norm = normalizeNigerianProviderPhone(rawPhone);
    const pref = getPreferenceForVoter(memoryStore, v, norm.providerPhone);

    const smsOptOut = Boolean(pref?.smsOptOut);
    const adminConsent = pref ? Boolean(pref.administrativeSmsConsent) : true;
    const dndActive = Boolean(pref?.dndStatus);

    const itemBase = {
      id: String(v.id || v.voterId),
      voterId: String(v.voterId || v.id),
      registrationNumber: v.registrationNumber ? String(v.registrationNumber) : undefined,
      fullName: String(v.fullName || v.name || 'Registered Voter'),
      rawPhone,
      normalizedPhone: norm.providerPhone,
      e164Phone: norm.e164Phone,
      constituency: String(v.constituency || v.department || 'General'),
      ward: String(v.ward || v.department || 'General'),
      electionId: targetElectionId,
      status: String(v.status || 'active'),
      hasVoted: Boolean(v.hasVoted),
      smsOptOut,
      administrativeSmsConsent: adminConsent,
      dndActive,
    };

    if (isVoterInactive(v)) {
      totalInactiveExcluded += 1;
      excludedVoters.push({
        ...itemBase,
        eligible: false,
        exclusionReason: 'inactive_status',
      });
      continue;
    }

    if (!norm.valid) {
      totalInvalidPhones += 1;
      excludedVoters.push({
        ...itemBase,
        eligible: false,
        exclusionReason: 'invalid_phone',
      });
      continue;
    }

    totalValidPhones += 1;

    if (smsOptOut || !adminConsent) {
      totalOptedOut += 1;
      excludedVoters.push({
        ...itemBase,
        eligible: false,
        exclusionReason: 'opted_out',
      });
      continue;
    }

    if (!allowDuplicates && seenPhones.has(norm.providerPhone)) {
      totalDuplicatePhones += 1;
      excludedVoters.push({
        ...itemBase,
        eligible: false,
        exclusionReason: 'duplicate_phone',
      });
      continue;
    }

    seenPhones.add(norm.providerPhone);

    if (selectedIdsSet && !selectedIdsSet.has(itemBase.id) && !selectedIdsSet.has(itemBase.voterId)) {
      continue;
    }

    eligibleVoters.push({
      ...itemBase,
      eligible: true,
      exclusionReason: null,
    });
  }

  return {
    success: true,
    electionId: targetElectionId,
    electionTitle: String(targetElection?.title || 'Official Election'),
    totalVoterRecords: scopedVoters.length,
    totalValidPhones,
    totalInvalidPhones,
    totalDuplicatePhones,
    totalOptedOut,
    totalInactiveExcluded,
    totalExcluded: excludedVoters.length,
    finalEligibleCount: eligibleVoters.length,
    commaSeparatedNumbers: eligibleVoters.map((v) => v.normalizedPhone).join(', '),
    eligibleVoters,
    excludedVoters,
    constituencies: Array.from(constituenciesSet).sort((a, b) => a.localeCompare(b)),
    wards: Array.from(wardsSet).sort((a, b) => a.localeCompare(b)),
  };
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  // Neutralize Excel/Sheets formula injection on leading = + - @ \t \r
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function recomputeCampaignMetrics(memoryStore: any, campaignId: string) {
  const campaign = (memoryStore.smsCampaigns || []).find((c: any) => c?.id === campaignId);
  if (!campaign) return null;

  const records = (memoryStore.smsMessageRecords || []).filter(
    (r: any) => r?.campaignId === campaignId
  );

  let queuedCount = 0;
  let submittedCount = 0;
  let sentCount = 0;
  let deliveredCount = 0;
  let failedCount = 0;
  let rejectedCount = 0;
  let expiredCount = 0;
  let actualCostSum = 0;
  let hasActualCost = false;

  for (const r of records) {
    switch (r.status) {
      case 'queued':
        queuedCount += 1;
        break;
      case 'submitted':
        submittedCount += 1;
        break;
      case 'sent':
        sentCount += 1;
        break;
      case 'delivered':
        deliveredCount += 1;
        break;
      case 'failed':
        failedCount += 1;
        break;
      case 'rejected':
        rejectedCount += 1;
        break;
      case 'expired':
        expiredCount += 1;
        break;
      default:
        submittedCount += 1;
    }
    if (typeof r.cost === 'number' && !Number.isNaN(r.cost)) {
      actualCostSum += r.cost;
      hasActualCost = true;
    }
  }

  campaign.queuedCount = queuedCount;
  campaign.submittedCount = submittedCount;
  campaign.sentCount = sentCount;
  campaign.deliveredCount = deliveredCount;
  campaign.failedCount = failedCount;
  campaign.rejectedCount = rejectedCount;
  campaign.expiredCount = expiredCount;
  if (hasActualCost) {
    campaign.actualCost = Number(actualCostSum.toFixed(4));
  }

  const totalFailedGroup = failedCount + rejectedCount + expiredCount;
  const totalSuccessGroup = submittedCount + sentCount + deliveredCount;

  if (queuedCount > 0) {
    campaign.status = 'processing';
  } else if (records.length > 0 && totalFailedGroup === records.length) {
    campaign.status = 'failed';
    campaign.completedAt = campaign.completedAt || new Date().toISOString();
  } else if (totalFailedGroup > 0 && totalSuccessGroup > 0) {
    campaign.status = 'completed_with_errors';
    campaign.completedAt = campaign.completedAt || new Date().toISOString();
  } else {
    campaign.status = 'completed';
    campaign.completedAt = campaign.completedAt || new Date().toISOString();
  }

  campaign.updatedAt = new Date().toISOString();
  return campaign;
}

function mapProviderDlrStatus(rawStatus: string): {
  mappedStatus: 'pending' | 'submitted' | 'sent' | 'delivered' | 'failed' | 'rejected' | 'expired';
  isDnd: boolean;
} {
  const upper = String(rawStatus || '').trim().toUpperCase();
  if (upper.includes('EXPIRED')) {
    return { mappedStatus: 'expired', isDnd: false };
  }
  const unified = mapSmsLive247StatusToUnified(upper);
  return {
    mappedStatus: unified.mappedStatus,
    isDnd: unified.isDnd,
  };
}

function normalizeUnifiedDeliveryStatus(raw?: string): 'pending' | 'submitted' | 'delivered' | 'failed' | 'rejected' {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'delivered') return 'delivered';
  if (s === 'rejected') return 'rejected';
  if (s === 'failed' || s === 'expired') return 'failed';
  if (s === 'submitted' || s === 'sent') return 'submitted';
  return 'pending';
}

function isSimulatedSandboxTx(tx: { provider?: string; messageReferenceId?: string; providerResponse?: string }): boolean {
  const prov = String(tx?.provider || '').trim().toLowerCase();
  const ref = String(tx?.messageReferenceId || '').trim().toLowerCase();
  const resp = String(tx?.providerResponse || '').trim().toLowerCase();
  return prov === 'sandbox' || ref.startsWith('sbx-') || resp.startsWith('sandbox:');
}

function buildUnifiedTransactionHistory(
  memoryStore: any,
  electionId?: string,
  options?: { includeSandbox?: boolean }
) {
  const includeSandbox = Boolean(options?.includeSandbox);
  const campaignsById = new Map<string, any>();
  for (const c of memoryStore.smsCampaigns || []) {
    if (c?.id) campaignsById.set(String(c.id), c);
  }

  const transactions: any[] = [];

  for (const r of memoryStore.smsMessageRecords || []) {
    if (!r) continue;
    if (electionId && r.electionId && String(r.electionId) !== String(electionId)) continue;
    const cmp = r.campaignId ? campaignsById.get(String(r.campaignId)) : null;
    const category = r.messageCategory || cmp?.templateId || 'bulk_campaign';
    const tx = {
      id: String(r.id),
      recipientPhone: String(r.recipientPhone || ''),
      recipientName: r.voterName || undefined,
      messageReferenceId: String(r.providerMessageId || r.internalReference || r.id),
      providerBatchId: r.providerBatchId,
      messageCategory: String(category),
      timestamp: String(r.updatedAt || r.submittedAt || r.createdAt || new Date().toISOString()),
      providerResponse: String(
        r.providerResponse || r.providerStatusRaw || (r.provider ? `${r.provider}: ${r.status}` : r.status || '')
      ),
      deliveryStatus: normalizeUnifiedDeliveryStatus(r.status),
      errorDescription: r.errorDescription || r.errorMessage || undefined,
      provider: String(r.provider || 'smslive247'),
    };
    if (!includeSandbox && isSimulatedSandboxTx(tx)) continue;
    transactions.push(tx);
  }

  for (const l of memoryStore.smsDeliveryLogs || []) {
    if (!l) continue;
    if (electionId && l.electionId && l.electionId !== 'elec-default' && String(l.electionId) !== String(electionId)) {
      continue;
    }
    const tx = {
      id: String(l.id),
      recipientPhone: String(l.recipientPhone || l.phone || ''),
      recipientName: l.recipientName || undefined,
      messageReferenceId: String(l.providerMessageId || l.id),
      providerBatchId: l.providerBatchId,
      messageCategory: String(l.messageCategory || l.messageType || 'administrative_notification'),
      timestamp: String(l.updatedAt || l.sentAt || l.createdAt || new Date().toISOString()),
      providerResponse: String(
        l.providerResponse || (l.provider ? `${l.provider}: ${l.status}` : l.status || '')
      ),
      deliveryStatus: normalizeUnifiedDeliveryStatus(l.status),
      errorDescription: l.errorDescription || l.errorMessage || undefined,
      provider: String(l.provider || 'smslive247'),
    };
    if (!includeSandbox && isSimulatedSandboxTx(tx)) continue;
    transactions.push(tx);
  }

  return transactions.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

async function processSmsCampaignQueue(deps: SmsCentreDeps, campaignId: string) {
  if (activeCampaignLocks.has(campaignId)) return;
  activeCampaignLocks.add(campaignId);

  const { memoryStore, broadcastDataChange } = deps;
  try {
    const campaign = (memoryStore.smsCampaigns || []).find((c: any) => c?.id === campaignId);
    if (!campaign) return;

    const config = getEffectiveSmsProviderConfig(memoryStore);
    resolveOfficialSmsLinkFromStore(memoryStore);
    const batchSize = Math.min(1000, Math.max(1, Number(config.batchSize || 100)));
    const delayMs = Math.max(
      120,
      Math.ceil((1000 / Math.max(1, Number(config.rateLimitPerSecond || 20))) * Math.min(5, batchSize))
    );

    campaign.status = 'processing';
    campaign.updatedAt = new Date().toISOString();
    await persistToSupabase('sms_campaigns', campaign.id, campaign).catch(() => {});
    broadcastDataChange('sms_campaign_updated', { campaign });

    const queuedRecords: any[] = (memoryStore.smsMessageRecords || []).filter(
      (r: any) => r?.campaignId === campaignId && r?.status === 'queued'
    );

    const isPersonalizedDispatch =
      Boolean(campaign.isPersonalized) || hasSmsPersonalizationTokensServer(campaign.messageContent);
    const segCalc = calculateSmsSegmentsServer(campaign.messageContent);
    let balanceHaltedError: string | null = null;

    if (isPersonalizedDispatch) {
      for (let i = 0; i < queuedRecords.length; i += batchSize) {
        const chunk = queuedRecords.slice(i, i + batchSize);

        if (config.providerMode === 'live' && config.provider === 'smslive247') {
          const preBal = await fetchProviderWalletBalance(config.baseUrl);
          const requiredCredits =
            typeof config.pricePerSegment === 'number' && config.pricePerSegment > 0
              ? chunk.length * config.pricePerSegment
              : chunk.length;
          if (preBal.available && preBal.balance !== null && preBal.balance < requiredCredits) {
            balanceHaltedError = `Insufficient SMSLive247 account balance (${preBal.balance} credits remaining; ${requiredCredits} needed for next batch). Remaining recipients halted cleanly.`;
            const nowIso = new Date().toISOString();
            for (const rem of queuedRecords.slice(i)) {
              rem.status = 'failed';
              rem.providerStatusRaw = 'INSUFFICIENT_BALANCE';
              rem.providerResponse = 'PRE_DISPATCH_BALANCE_HALT';
              rem.errorMessage = balanceHaltedError;
              rem.errorDescription = balanceHaltedError;
              rem.failedAt = nowIso;
              rem.updatedAt = nowIso;
            }
            await persistBatchToSupabase('sms_message_records', queuedRecords.slice(i)).catch(() => {});
            break;
          }
        }

        for (let j = 0; j < chunk.length; j++) {
          const rec = chunk[j];
          const recipientMessage = String(rec.resolvedMessage || campaign.messageContent || '');
          const recSeg = calculateSmsSegmentsServer(recipientMessage);
          const dispatchRes = await dispatchSmsViaGateway(
            {
              to: rec.recipientPhone,
              message: recipientMessage,
              senderIdOverride: campaign.senderId,
              channel: campaign.channel,
              type: recSeg.providerType,
              referenceId: rec.internalReference || rec.id,
              baseUrlOverride: config.baseUrl,
            },
            { recipientName: rec.voterName, messageType: 'bulk_sms_campaign' }
          );

          const nowIso = new Date().toISOString();
          rec.attempts = Number(rec.attempts || 0) + 1;
          rec.provider = dispatchRes.provider;
          rec.updatedAt = nowIso;
          if (dispatchRes.success) {
            rec.providerBatchId = dispatchRes.providerBatchId ?? dispatchRes.providerMessageId;
            rec.providerMessageId = dispatchRes.providerMessageId;
            rec.providerResponse = dispatchRes.providerResponseRaw || dispatchRes.providerResponseCode || 'SUBMITTED';
            rec.providerStatusRaw = dispatchRes.sandboxMode ? 'SANDBOX_SENT' : 'SUBMITTED';
            rec.status = dispatchRes.sandboxMode ? 'sent' : 'submitted';
            rec.submittedAt = nowIso;
            if (dispatchRes.sandboxMode) rec.sentAt = nowIso;
            rec.errorMessage = undefined;
            rec.errorDescription = undefined;
          } else {
            rec.status = dispatchRes.status === 'rejected' ? 'rejected' : 'failed';
            rec.providerResponse = dispatchRes.providerResponseRaw || dispatchRes.providerResponseCode || 'DISPATCH_FAILED';
            rec.providerStatusRaw = dispatchRes.providerResponseCode || 'DISPATCH_FAILED';
            rec.errorMessage = dispatchRes.errorMessage || 'Provider failed to accept SMS.';
            rec.errorDescription = rec.errorMessage;
            rec.failedAt = nowIso;
          }

          if (dispatchRes.insufficientBalance) {
            balanceHaltedError = dispatchRes.errorMessage || 'Insufficient SMSLive247 credit balance.';
            const remaining = [
              ...chunk.slice(j + 1),
              ...queuedRecords.slice(i + batchSize),
            ];
            for (const rem of remaining) {
              rem.status = 'failed';
              rem.providerStatusRaw = 'INSUFFICIENT_BALANCE';
              rem.providerResponse = 'HALTED_INSUFFICIENT_BALANCE';
              rem.errorMessage = balanceHaltedError;
              rem.errorDescription = balanceHaltedError;
              rem.failedAt = nowIso;
              rem.updatedAt = nowIso;
            }
            if (remaining.length > 0) {
              await persistBatchToSupabase('sms_message_records', remaining).catch(() => {});
            }
            break;
          }
        }

        await persistBatchToSupabase('sms_message_records', chunk).catch(() => {});
        recomputeCampaignMetrics(memoryStore, campaignId);
        await persistToSupabase('sms_campaigns', campaign.id, campaign).catch(() => {});
        broadcastDataChange('sms_campaign_updated', { campaign });

        if (balanceHaltedError) break;
        if (i + batchSize < queuedRecords.length) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
      }
    } else {
      for (let i = 0; i < queuedRecords.length; i += batchSize) {
        const chunk = queuedRecords.slice(i, i + batchSize);
        const phones = chunk.map((r) => r.recipientPhone);

        // Balance safeguard before sending next chunk in live mode
        if (config.providerMode === 'live' && config.provider === 'smslive247') {
          const preBal = await fetchProviderWalletBalance(config.baseUrl);
          const requiredCredits =
            typeof config.pricePerSegment === 'number' && config.pricePerSegment > 0
              ? chunk.length * segCalc.segmentsPerRecipient * config.pricePerSegment
              : chunk.length * segCalc.segmentsPerRecipient;
          if (preBal.available && preBal.balance !== null && preBal.balance < requiredCredits) {
            balanceHaltedError = `Insufficient SMSLive247 account balance (${preBal.balance} credits remaining; ${requiredCredits} needed for next batch). Remaining recipients halted cleanly.`;
            const nowIso = new Date().toISOString();
            for (const rem of queuedRecords.slice(i)) {
              rem.status = 'failed';
              rem.providerStatusRaw = 'INSUFFICIENT_BALANCE';
              rem.providerResponse = 'PRE_DISPATCH_BALANCE_HALT';
              rem.errorMessage = balanceHaltedError;
              rem.errorDescription = balanceHaltedError;
              rem.failedAt = nowIso;
              rem.updatedAt = nowIso;
            }
            await persistBatchToSupabase('sms_message_records', queuedRecords.slice(i)).catch(() => {});
            break;
          }
        }

        const dispatchStartedAt = new Date(Date.now() - 5000).toISOString();
        let dispatchRes = await dispatchBulkSmsChunkViaGateway({
          to: phones,
          message: campaign.messageContent,
          senderId: campaign.senderId,
          channel: campaign.channel,
          type: segCalc.providerType,
          referenceId: `${campaignId}-B${Math.floor(i / batchSize) + 1}`,
          baseUrlOverride: config.baseUrl,
        });

        // If network error was NOT a timeout-uncertain or auth/balance error, check provider recent messages before retrying once
        if (
          !dispatchRes.success &&
          !dispatchRes.insufficientBalance &&
          dispatchRes.providerResponseCode !== '400' &&
          dispatchRes.providerResponseCode !== '401' &&
          dispatchRes.providerResponseCode !== '403' &&
          dispatchRes.providerResponseCode !== 'NOT_CONFIGURED' &&
          dispatchRes.providerResponseCode !== 'ONE_PAGE_LIMIT_EXCEEDED'
        ) {
          let alreadyAcceptedBatchId: string | undefined;
          if (config.provider === 'smslive247' && dispatchRes.uncertainDeliveryStatus) {
            const recentCheck = await fetchSmsLive247MessagesList(
              { pageNumber: 1, pageSize: 50, dateFrom: dispatchStartedAt },
              config.baseUrl
            );
            if (recentCheck.success) {
              const firstTargetDigits = String(phones[0] || '').replace(/\D/g, '');
              const matchedMsg = recentCheck.items.find((m) => {
                const mDigits = String(m?.mobileNumber || '').replace(/\D/g, '');
                return (
                  (mDigits === firstTargetDigits || mDigits.endsWith(firstTargetDigits.slice(-10))) &&
                  String(m?.messageText || '').trim() === campaign.messageContent.trim()
                );
              });
              if (matchedMsg?.batchID) {
                alreadyAcceptedBatchId = String(matchedMsg.batchID);
              }
            }
          }

          if (alreadyAcceptedBatchId) {
            dispatchRes = {
              success: true,
              status: 'submitted',
              provider: 'smslive247',
              providerMessageId: alreadyAcceptedBatchId,
              providerBatchId: alreadyAcceptedBatchId,
              providerResponseCode: 'VERIFIED_AFTER_TIMEOUT',
              providerResponseRaw: `Recovered batchID=${alreadyAcceptedBatchId}`,
              sandboxMode: false,
            };
          } else if (!dispatchRes.uncertainDeliveryStatus) {
            await new Promise((r) => setTimeout(r, 400));
            dispatchRes = await dispatchBulkSmsChunkViaGateway({
              to: phones,
              message: campaign.messageContent,
              senderId: campaign.senderId,
              channel: campaign.channel,
              type: segCalc.providerType,
              referenceId: `${campaignId}-B${Math.floor(i / batchSize) + 1}`,
              baseUrlOverride: config.baseUrl,
            });
          }
        }

        const nowIso = new Date().toISOString();
        for (const rec of chunk) {
          rec.attempts = Number(rec.attempts || 0) + 1;
          rec.provider = dispatchRes.provider;
          rec.updatedAt = nowIso;
          if (dispatchRes.success) {
            rec.providerBatchId = dispatchRes.providerBatchId ?? dispatchRes.providerMessageId;
            rec.providerMessageId = dispatchRes.providerMessageId;
            rec.providerResponse = dispatchRes.providerResponseRaw || dispatchRes.providerResponseCode || 'SUBMITTED';
            rec.providerStatusRaw = dispatchRes.sandboxMode ? 'SANDBOX_SENT' : 'SUBMITTED';
            // Live provider submission -> 'submitted', awaiting DLR / delivery status verification for 'delivered'
            rec.status = dispatchRes.sandboxMode ? 'sent' : 'submitted';
            rec.submittedAt = nowIso;
            if (dispatchRes.sandboxMode) rec.sentAt = nowIso;
            rec.errorMessage = undefined;
            rec.errorDescription = undefined;
          } else {
            rec.status = dispatchRes.status === 'rejected' ? 'rejected' : 'failed';
            rec.providerResponse = dispatchRes.providerResponseRaw || dispatchRes.providerResponseCode || 'DISPATCH_FAILED';
            rec.providerStatusRaw = dispatchRes.providerResponseCode || 'DISPATCH_FAILED';
            rec.errorMessage = dispatchRes.errorMessage || 'Provider failed to accept SMS batch.';
            rec.errorDescription = rec.errorMessage;
            rec.failedAt = nowIso;
          }
        }

        // If SMSLive247 batch returned a numeric/string batchID, fetch recent message list once to attach per-recipient messageIDs if already indexed
        if (dispatchRes.success && !dispatchRes.sandboxMode && config.provider === 'smslive247' && dispatchRes.providerBatchId) {
          const msgList = await fetchSmsLive247MessagesList(
            { pageNumber: 1, pageSize: Math.min(500, Math.max(5, chunk.length)) },
            config.baseUrl
          );
          if (msgList.success && msgList.items.length > 0) {
            const targetBatch = String(dispatchRes.providerBatchId);
            for (const rec of chunk) {
              const digits = String(rec.recipientPhone || '').replace(/\D/g, '');
              const matched = msgList.items.find((m) => {
                const sameBatch = m.batchID !== undefined && String(m.batchID) === targetBatch;
                const mDigits = String(m.mobileNumber || '').replace(/\D/g, '');
                return sameBatch && (mDigits === digits || mDigits.endsWith(digits.slice(-10)));
              });
              if (matched?.messageID) {
                rec.providerMessageId = String(matched.messageID);
                const reports = Array.isArray(matched.reports) ? matched.reports : [];
                if (reports.length > 0) {
                  const rawSt = String(reports[reports.length - 1]?.status || 'SUBMITTED');
                  const { mappedStatus } = mapProviderDlrStatus(rawSt);
                  rec.providerStatusRaw = rawSt;
                  if (mappedStatus === 'delivered') {
                    rec.status = 'delivered';
                    rec.deliveredAt = nowIso;
                  } else if (mappedStatus === 'failed' || mappedStatus === 'rejected') {
                    rec.status = mappedStatus;
                    rec.errorMessage = rawSt;
                    rec.errorDescription = rawSt;
                  }
                }
              }
            }
          }
        }

        await persistBatchToSupabase('sms_message_records', chunk).catch(() => {});
        recomputeCampaignMetrics(memoryStore, campaignId);
        await persistToSupabase('sms_campaigns', campaign.id, campaign).catch(() => {});
        broadcastDataChange('sms_campaign_updated', { campaign });

        if (dispatchRes.insufficientBalance) {
          balanceHaltedError = dispatchRes.errorMessage || 'Insufficient SMSLive247 credit balance.';
          const remaining = queuedRecords.slice(i + batchSize);
          if (remaining.length > 0) {
            for (const rem of remaining) {
              rem.status = 'failed';
              rem.providerStatusRaw = 'INSUFFICIENT_BALANCE';
              rem.providerResponse = 'HALTED_INSUFFICIENT_BALANCE';
              rem.errorMessage = balanceHaltedError;
              rem.errorDescription = balanceHaltedError;
              rem.failedAt = nowIso;
              rem.updatedAt = nowIso;
            }
            await persistBatchToSupabase('sms_message_records', remaining).catch(() => {});
          }
          break;
        }

        if (i + batchSize < queuedRecords.length) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
      }
    }

    recomputeCampaignMetrics(memoryStore, campaignId);
    campaign.completedAt = new Date().toISOString();
    campaign.updatedAt = new Date().toISOString();
    if (balanceHaltedError) {
      campaign.haltReason = balanceHaltedError;
    }
    await persistToSupabase('sms_campaigns', campaign.id, campaign).catch(() => {});
    broadcastDataChange('sms_campaign_completed', { campaign });
  } finally {
    activeCampaignLocks.delete(campaignId);
  }
}

export function createSmsNotificationCentreRouter(deps: SmsCentreDeps): express.Router {
  const router = express.Router();
  const { memoryStore, broadcastDataChange } = deps;

  const ensureArrays = () => {
    if (!Array.isArray(memoryStore.smsProviderConfigs)) memoryStore.smsProviderConfigs = [];
    if (!Array.isArray(memoryStore.smsCampaigns)) memoryStore.smsCampaigns = [];
    if (!Array.isArray(memoryStore.smsMessageRecords)) memoryStore.smsMessageRecords = [];
    if (!Array.isArray(memoryStore.smsDeliveryReports)) memoryStore.smsDeliveryReports = [];
    if (!Array.isArray(memoryStore.voterCommunicationPreferences)) {
      memoryStore.voterCommunicationPreferences = [];
    }
    if (!Array.isArray(memoryStore.smsCentreAuditLogs)) memoryStore.smsCentreAuditLogs = [];
  };

  registerVoterCredentialsSmsCentreRoutes(router, {
    memoryStore,
    getSessionFromRequest: deps.getSessionFromRequest,
    broadcastDataChange,
    hashPassword: deps.hashPassword,
    verifyPassword: deps.verifyPassword,
    getEffectiveSmsProviderConfig,
    recordSmsAudit,
  });

  // =========================================================================
  // 1. OVERVIEW METRICS & PROVIDER STATUS
  // =========================================================================
  router.get('/sms-centre/overview', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const electionId = req.query.electionId ? String(req.query.electionId) : undefined;
    const directory = buildVoterDirectory(memoryStore, {
      electionId,
      mode: 'all_eligible',
    });

    let config = getEffectiveSmsProviderConfig(memoryStore);
    const balance = await fetchProviderWalletBalance(config.baseUrl);

    // Sync connection status and lastSuccessfulConnectionAt into config
    config = {
      ...config,
      connectionStatus: balance.connectionStatus,
      connectionError: balance.error,
      lastSuccessfulConnectionAt:
        balance.lastSuccessfulConnectionAt || config.lastSuccessfulConnectionAt,
    };

    if (balance.connectionStatus === 'connected' && balance.lastSuccessfulConnectionAt) {
      const existingIdx = memoryStore.smsProviderConfigs.findIndex((c: any) => c?.id === 'default');
      if (existingIdx >= 0) {
        memoryStore.smsProviderConfigs[existingIdx] = {
          ...memoryStore.smsProviderConfigs[existingIdx],
          lastSuccessfulConnectionAt: balance.lastSuccessfulConnectionAt,
          connectionStatus: 'connected',
          updatedAt: new Date().toISOString(),
        };
      } else {
        memoryStore.smsProviderConfigs.push(config);
      }
      await persistToSupabase('sms_provider_configs', config.id, config).catch(() => {});
    }

    const campaignsForElection = (memoryStore.smsCampaigns || []).filter(
      (c: any) =>
        (!electionId || String(c?.electionId || '') === String(directory.electionId)) &&
        !c?.sandboxMode &&
        String(c?.provider || '').toLowerCase() !== 'sandbox'
    );
    const unifiedTransactions = buildUnifiedTransactionHistory(
      memoryStore,
      electionId ? directory.electionId : undefined,
      { includeSandbox: false }
    );

    const messagesSubmitted = unifiedTransactions.filter((t) => t.deliveryStatus === 'submitted').length;
    const messagesDelivered = unifiedTransactions.filter((t) => t.deliveryStatus === 'delivered').length;
    const messagesFailed = unifiedTransactions.filter((t) => t.deliveryStatus === 'failed').length;
    const messagesRejected = unifiedTransactions.filter((t) => t.deliveryStatus === 'rejected').length;
    const messagesPending = unifiedTransactions.filter((t) => t.deliveryStatus === 'pending').length;
    const messagesTotalSent = messagesSubmitted + messagesDelivered + messagesFailed + messagesRejected;

    const totalBillableSegments = campaignsForElection.reduce(
      (acc: number, c: any) => acc + Number(c?.totalBillableSegments || 0),
      0
    );
    const estimatedExpenditure = Number(
      campaignsForElection
        .reduce((acc: number, c: any) => acc + Number(c?.estimatedCost || 0), 0)
        .toFixed(2)
    );
    const actualExpenditure = Number(
      campaignsForElection
        .reduce((acc: number, c: any) => acc + Number(c?.actualCost || 0), 0)
        .toFixed(2)
    );

    return res.json({
      success: true,
      overview: {
        totalRegisteredVoters: directory.totalVoterRecords,
        eligibleSmsRecipients: directory.finalEligibleCount,
        optedOutCount: directory.totalOptedOut,
        invalidPhoneCount: directory.totalInvalidPhones,
        messagesTotalSent,
        messagesSubmitted,
        messagesSent: messagesSubmitted + messagesDelivered,
        messagesDelivered,
        messagesFailed,
        messagesRejected,
        messagesPending,
        totalBillableSegments,
        estimatedExpenditure,
        actualExpenditure,
        currency: config.currency,
        balance,
        config,
        recentCampaigns: [...campaignsForElection]
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .slice(0, 10),
        recentAuditLogs: [...(memoryStore.smsCentreAuditLogs || [])].slice(0, 25),
        recentDeliveryReports: [...(memoryStore.smsDeliveryReports || [])].slice(0, 25),
        recentTransactions: unifiedTransactions.slice(0, 100),
      },
    });
  });

  // =========================================================================
  // 2. BULK VOTER PHONE NUMBER DIRECTORY
  // =========================================================================
  router.get('/sms-centre/directory', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const electionId = req.query.electionId ? String(req.query.electionId) : undefined;
    const mode = req.query.mode ? String(req.query.mode) : 'all_eligible';
    const constituency = req.query.constituency ? String(req.query.constituency) : undefined;
    const ward = req.query.ward ? String(req.query.ward) : undefined;
    const search = req.query.search ? String(req.query.search) : undefined;
    const idsParam = req.query.ids ? String(req.query.ids) : '';
    const ids = idsParam
      ? idsParam
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

    const directory = buildVoterDirectory(memoryStore, {
      electionId,
      mode,
      constituency,
      ward,
      search,
      ids,
    });

    if (req.query.auditAction === 'view') {
      await recordSmsAudit(memoryStore, {
        actorId: session.userId,
        actorName: session.user?.name || 'Administrator',
        actorRole: session.user?.role || 'admin',
        action: 'VIEW_BULK_VOTER_PHONE_DIRECTORY',
        electionId: directory.electionId,
        details: `Loaded ${directory.finalEligibleCount} eligible voter phone numbers (mode=${mode}, total=${directory.totalVoterRecords}).`,
        ipAddress: getClientIp(req),
      });
    }

    return res.json(directory);
  });

  // Parse and normalize manually imported phone list (cross-referencing opted-out voter preferences)
  router.post('/sms-centre/directory/import', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const rawText = String(req.body?.rawNumbers || '').trim();
    const electionId = req.body?.electionId ? String(req.body.electionId) : undefined;
    const targetElection = getTargetElection(memoryStore, electionId);
    const config = getEffectiveSmsProviderConfig(memoryStore);

    if (!rawText) {
      return res.status(400).json({
        success: false,
        error: 'Paste or upload at least one phone number to import.',
      });
    }

    const tokens = rawText
      .split(/[\s,;\n\r]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const seen = new Set<string>();
    const eligibleRecipients: any[] = [];
    const invalidTokens: string[] = [];
    const duplicateTokens: string[] = [];
    const optedOutTokens: string[] = [];

    for (const raw of tokens) {
      const norm = normalizeNigerianProviderPhone(raw);
      if (!norm.valid) {
        invalidTokens.push(raw);
        continue;
      }

      const matchedVoter = (memoryStore.voters || []).find((v: any) => {
        if (!v) return false;
        const p = normalizeNigerianProviderPhone(v.phoneNumber || v.phone);
        return p.valid && p.providerPhone === norm.providerPhone;
      });

      const pref = getPreferenceForVoter(memoryStore, matchedVoter || {}, norm.providerPhone);
      if (pref && (pref.smsOptOut || !pref.administrativeSmsConsent)) {
        optedOutTokens.push(norm.providerPhone);
        continue;
      }

      if (!config.allowDuplicatePhones && seen.has(norm.providerPhone)) {
        duplicateTokens.push(norm.providerPhone);
        continue;
      }

      seen.add(norm.providerPhone);
      eligibleRecipients.push({
        id: matchedVoter?.id || `imp-${norm.providerPhone}`,
        voterId: matchedVoter?.voterId || 'IMPORTED',
        fullName: matchedVoter?.fullName || matchedVoter?.name || 'Imported Recipient',
        rawPhone: raw,
        normalizedPhone: norm.providerPhone,
        e164Phone: norm.e164Phone,
        constituency: matchedVoter?.constituency || 'Imported List',
        ward: matchedVoter?.ward || matchedVoter?.department || 'Imported List',
        electionId: String(targetElection.id),
        status: matchedVoter?.status || 'imported',
        hasVoted: Boolean(matchedVoter?.hasVoted),
        eligible: true,
        exclusionReason: null,
        smsOptOut: false,
        administrativeSmsConsent: true,
      });
    }

    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Administrator',
      actorRole: session.user?.role || 'admin',
      action: 'IMPORT_PHONE_LIST_PARSED',
      electionId: String(targetElection.id),
      details: `Parsed ${tokens.length} imported entries: ${eligibleRecipients.length} eligible, ${invalidTokens.length} invalid, ${duplicateTokens.length} duplicate, ${optedOutTokens.length} opted-out.`,
      ipAddress: getClientIp(req),
    });

    return res.json({
      success: true,
      electionId: String(targetElection.id),
      totalTokens: tokens.length,
      validCount: eligibleRecipients.length + duplicateTokens.length,
      invalidCount: invalidTokens.length,
      duplicateCount: duplicateTokens.length,
      optedOutCount: optedOutTokens.length,
      finalEligibleCount: eligibleRecipients.length,
      commaSeparatedNumbers: eligibleRecipients.map((r) => r.normalizedPhone).join(', '),
      eligibleVoters: eligibleRecipients,
      invalidTokens: invalidTokens.slice(0, 50),
    });
  });

  // Record explicit Copy / TXT Export audit actions
  router.post('/sms-centre/directory/audit-export', async (req, res) => {
    const config = getEffectiveSmsProviderConfig(memoryStore);
    const session = requireSmsAdminAuth(deps, req, res, {
      requireSuperAdmin: config.requireSuperAdminForExport,
    });
    if (!session) return;
    ensureArrays();

    const exportType = String(req.body?.exportType || 'COPY').toUpperCase();
    const count = Math.max(0, Number(req.body?.count || 0));
    const electionId = String(req.body?.electionId || '');
    const mode = String(req.body?.mode || 'all_eligible');

    const auditEntry = await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Administrator',
      actorRole: session.user?.role || 'admin',
      action: `VOTER_PHONE_NUMBERS_${exportType}`,
      electionId,
      details: `${session.user?.name || 'Administrator'} executed ${exportType} of ${count} eligible voter phone numbers (scope=${mode}).`,
      metadata: { exportType, count, mode },
      ipAddress: getClientIp(req),
      mirrorToMainAudit: true,
    });

    broadcastDataChange('sms_centre_audit_created', { auditEntry });
    return res.json({ success: true, auditEntry });
  });

  // Server-generated CSV export (safe formula neutralization + audit log)
  router.post('/sms-centre/directory/export-csv', async (req, res) => {
    const config = getEffectiveSmsProviderConfig(memoryStore);
    const session = requireSmsAdminAuth(deps, req, res, {
      requireSuperAdmin: config.requireSuperAdminForExport,
    });
    if (!session) return;
    ensureArrays();

    const directory = buildVoterDirectory(memoryStore, {
      electionId: req.body?.electionId,
      mode: req.body?.mode || 'all_eligible',
      constituency: req.body?.constituency,
      ward: req.body?.ward,
      search: req.body?.search,
      ids: Array.isArray(req.body?.ids) ? req.body.ids : undefined,
    });

    const headers = ['Voter Name', 'Voter ID', 'Phone Number', 'Constituency', 'Ward'];
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...directory.eligibleVoters.map((v) =>
        [v.fullName, v.voterId, v.normalizedPhone, v.constituency, v.ward]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];

    const auditEntry = await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Administrator',
      actorRole: session.user?.role || 'admin',
      action: 'VOTER_PHONE_NUMBERS_CSV_EXPORT',
      electionId: directory.electionId,
      details: `Exported structured CSV containing ${directory.finalEligibleCount} eligible voter records.`,
      metadata: { count: directory.finalEligibleCount, mode: req.body?.mode || 'all_eligible' },
      ipAddress: getClientIp(req),
      mirrorToMainAudit: true,
    });

    broadcastDataChange('sms_centre_audit_created', { auditEntry });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="gvox_voter_phone_numbers_${Date.now()}.csv"`
    );
    res.setHeader('Cache-Control', 'no-store, private');
    return res.send(lines.join('\r\n'));
  });

  // =========================================================================
  // 3. SUPER ADMIN SENDER ID & GATEWAY CONFIGURATION
  // =========================================================================
  router.put('/sms-centre/config', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res, { requireSuperAdmin: true });
    if (!session) return;
    ensureArrays();

    const current = getEffectiveSmsProviderConfig(memoryStore);
    const body = req.body || {};

    const nextSenderId =
      typeof body.senderId === 'string' && body.senderId.trim()
        ? body.senderId.trim().slice(0, 11)
        : current.senderId;

    const nextStatus = VALID_SENDER_STATUSES.has(body.senderIdStatus)
      ? body.senderIdStatus
      : nextSenderId !== current.senderId
      ? 'pending_approval'
      : current.senderIdStatus;

    let nextPricePerSegment: number | null = current.pricePerSegment;
    if (body.pricePerSegment === null || body.pricePerSegment === '') {
      nextPricePerSegment = null;
    } else if (typeof body.pricePerSegment !== 'undefined') {
      const num = Number(body.pricePerSegment);
      if (Number.isNaN(num) || num < 0) {
        return res.status(400).json({
          success: false,
          error: 'Unit price per SMS segment must be a non-negative number or blank.',
        });
      }
      nextPricePerSegment = Number(num.toFixed(4));
    }

    let nextOfficialSiteLink = current.officialSiteLink;
    if (typeof body.officialSiteLink === 'string' && body.officialSiteLink.trim()) {
      const checked = validateAndNormalizeSmsSiteLinkServer(body.officialSiteLink);
      if (!checked.valid) {
        return res.status(400).json({
          success: false,
          error: checked.error || 'Invalid short site link.',
        });
      }
      nextOfficialSiteLink = checked.value;
    }

    const updated = {
      ...current,
      baseUrl: body.baseUrl ? sanitizeSmsBaseUrl(body.baseUrl) : current.baseUrl,
      senderId: nextSenderId,
      senderIdStatus: nextStatus,
      senderIdCompany:
        typeof body.senderIdCompany === 'string'
          ? body.senderIdCompany.trim().slice(0, 120)
          : current.senderIdCompany,
      senderIdUseCase:
        typeof body.senderIdUseCase === 'string'
          ? body.senderIdUseCase.trim().slice(0, 500)
          : current.senderIdUseCase,
      defaultChannel: (body.defaultChannel === 'dnd' ? 'dnd' : 'generic') as 'generic' | 'dnd',
      pricePerSegment: nextPricePerSegment,
      currency:
        typeof body.currency === 'string' && body.currency.trim()
          ? body.currency.trim().toUpperCase().slice(0, 6)
          : current.currency,
      batchSize: Math.min(10000, Math.max(1, Number(body.batchSize || current.batchSize))),
      rateLimitPerSecond: Math.min(
        100,
        Math.max(1, Number(body.rateLimitPerSecond || current.rateLimitPerSecond))
      ),
      allowDuplicatePhones:
        typeof body.allowDuplicatePhones === 'boolean'
          ? body.allowDuplicatePhones
          : current.allowDuplicatePhones,
      requireSuperAdminForExport:
        typeof body.requireSuperAdminForExport === 'boolean'
          ? body.requireSuperAdminForExport
          : current.requireSuperAdminForExport,
      providerUseCaseApproved:
        typeof body.providerUseCaseApproved === 'boolean'
          ? body.providerUseCaseApproved
          : current.providerUseCaseApproved,
      officialSiteLink: nextOfficialSiteLink,
      defaultSiteLink: current.defaultSiteLink || deriveDefaultOfficialSiteLinkServer(),
      shortLinks: Array.isArray(current.shortLinks) ? current.shortLinks : [],
      updatedBy: session.user?.name || 'Super Administrator',
      updatedAt: new Date().toISOString(),
    };

    setActiveOfficialSmsLinkServer(updated.officialSiteLink);

    const idx = memoryStore.smsProviderConfigs.findIndex((c: any) => c?.id === 'default');
    if (idx >= 0) memoryStore.smsProviderConfigs[idx] = updated;
    else memoryStore.smsProviderConfigs.push(updated);

    await persistToSupabase('sms_provider_configs', updated.id, updated).catch(() => {});
    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Super Administrator',
      actorRole: session.user?.role || 'super_admin',
      action: 'UPDATE_SMS_GATEWAY_CONFIG',
      details: `Updated SMS configuration (Sender ID: ${updated.senderId} [${updated.senderIdStatus}], channel=${updated.defaultChannel}, batchSize=${updated.batchSize}, siteLink=${updated.officialSiteLink}).`,
      ipAddress: getClientIp(req),
      mirrorToMainAudit: true,
    });

    broadcastDataChange('sms_config_updated', { config: updated });
    return res.json({ success: true, config: updated });
  });

  // =========================================================================
  // 3A. ADMIN SMS SHORT SITE LINK & CUSTOM /s/:slug SHORT LINK MANAGEMENT
  // =========================================================================
  router.get('/sms-centre/short-link', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const cfg = getEffectiveSmsProviderConfig(memoryStore);
    return res.json({
      success: true,
      officialSiteLink: cfg.officialSiteLink,
      defaultSiteLink: cfg.defaultSiteLink,
      shortLinks: cfg.shortLinks || [],
    });
  });

  router.put('/sms-centre/short-link', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const current = getEffectiveSmsProviderConfig(memoryStore);
    const defaultSiteLink = current.defaultSiteLink || deriveDefaultOfficialSiteLinkServer();
    let nextLink = defaultSiteLink;

    if (req.body?.resetToDefault !== true) {
      const checked = validateAndNormalizeSmsSiteLinkServer(String(req.body?.officialSiteLink || ''));
      if (!checked.valid) {
        return res.status(400).json({
          success: false,
          error: checked.error || 'Enter a valid short site link (4-45 GSM-7 characters, no spaces).',
        });
      }
      nextLink = checked.value;
    }

    const updated = {
      ...current,
      officialSiteLink: nextLink,
      defaultSiteLink,
      shortLinks: Array.isArray(current.shortLinks) ? current.shortLinks : [],
      updatedBy: session.user?.name || 'Administrator',
      updatedAt: new Date().toISOString(),
    };
    setActiveOfficialSmsLinkServer(nextLink);

    const idx = memoryStore.smsProviderConfigs.findIndex((c: any) => c?.id === 'default');
    if (idx >= 0) memoryStore.smsProviderConfigs[idx] = updated;
    else memoryStore.smsProviderConfigs.push(updated);

    await persistToSupabase('sms_provider_configs', updated.id, updated).catch(() => {});
    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Administrator',
      actorRole: session.user?.role || 'admin',
      action: 'UPDATE_SMS_SHORT_LINK',
      details: `Updated official outgoing SMS site link to "${nextLink}".`,
      ipAddress: getClientIp(req),
      mirrorToMainAudit: true,
    });

    broadcastDataChange('sms_config_updated', { config: updated });
    return res.json({
      success: true,
      officialSiteLink: nextLink,
      defaultSiteLink,
      shortLinks: updated.shortLinks,
      config: updated,
    });
  });

  router.post('/sms-centre/short-links', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const rawSlug = String(req.body?.slug || '')
      .trim()
      .toLowerCase()
      .replace(/^\/+|\/+$/g, '')
      .replace(/^s\//, '');
    if (!/^[a-z0-9][a-z0-9-]{1,23}$/.test(rawSlug)) {
      return res.status(400).json({
        success: false,
        error: 'Short link slug must be 2–24 lowercase letters, digits, or hyphens (e.g. vote or reg26).',
      });
    }
    if (/^(api|assets|src|node_modules|s)$/i.test(rawSlug)) {
      return res.status(400).json({
        success: false,
        error: `Slug "${rawSlug}" is reserved. Choose another short code.`,
      });
    }

    const rawTarget = String(req.body?.targetPath || '/').trim() || '/';
    if (!rawTarget.startsWith('/') || rawTarget.startsWith('//') || /[\s\r\n<>]/.test(rawTarget)) {
      return res.status(400).json({
        success: false,
        error: 'Target destination must be a safe internal portal path starting with / (e.g. / or /?delegateRegister=1).',
      });
    }

    const current = getEffectiveSmsProviderConfig(memoryStore);
    const defaultSiteLink = current.defaultSiteLink || deriveDefaultOfficialSiteLinkServer();
    const fallbackHost = String(current.officialSiteLink || defaultSiteLink)
      .split('/')[0]
      .trim() || defaultSiteLink;
    const rawDomain = String(req.body?.domain || fallbackHost)
      .trim()
      .replace(/^https?:\/\//i, '')
      .split('/')[0]
      .trim();

    const fullCandidate = `${rawDomain}/s/${rawSlug}`;
    const checked = validateAndNormalizeSmsSiteLinkServer(fullCandidate);
    if (!checked.valid) {
      return res.status(400).json({
        success: false,
        error: checked.error || 'Short link exceeds 45-character SMS limit or contains invalid characters.',
      });
    }

    const existingList = Array.isArray(current.shortLinks) ? [...current.shortLinks] : [];
    const existingIdx = existingList.findIndex(
      (item: any) => String(item?.slug || '').toLowerCase() === rawSlug
    );
    const nowIso = new Date().toISOString();
    const record = {
      id: existingIdx >= 0 ? existingList[existingIdx].id : `slink-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      slug: rawSlug,
      targetPath: rawTarget,
      shortUrl: checked.value,
      label: req.body?.label ? String(req.body.label).trim().slice(0, 60) : undefined,
      createdBy: session.user?.name || 'Administrator',
      createdAt: nowIso,
    };

    if (existingIdx >= 0) existingList[existingIdx] = record;
    else existingList.unshift(record);

    const setActive = req.body?.setActive !== false;
    const nextOfficialSiteLink = setActive ? record.shortUrl : current.officialSiteLink;

    const updated = {
      ...current,
      officialSiteLink: nextOfficialSiteLink,
      defaultSiteLink,
      shortLinks: existingList.slice(0, 30),
      updatedBy: session.user?.name || 'Administrator',
      updatedAt: nowIso,
    };
    setActiveOfficialSmsLinkServer(nextOfficialSiteLink);

    const idx = memoryStore.smsProviderConfigs.findIndex((c: any) => c?.id === 'default');
    if (idx >= 0) memoryStore.smsProviderConfigs[idx] = updated;
    else memoryStore.smsProviderConfigs.push(updated);

    await persistToSupabase('sms_provider_configs', updated.id, updated).catch(() => {});
    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Administrator',
      actorRole: session.user?.role || 'admin',
      action: 'CREATE_SMS_SHORT_LINK',
      details: `Saved short SMS link "${record.shortUrl}" -> "${record.targetPath}" (active=${setActive}).`,
      ipAddress: getClientIp(req),
      mirrorToMainAudit: true,
    });

    broadcastDataChange('sms_config_updated', { config: updated });
    return res.json({
      success: true,
      shortLink: record,
      officialSiteLink: nextOfficialSiteLink,
      shortLinks: updated.shortLinks,
      config: updated,
    });
  });

  router.delete('/sms-centre/short-links/:id', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const targetId = String(req.params.id || '').trim();
    const current = getEffectiveSmsProviderConfig(memoryStore);
    const defaultSiteLink = current.defaultSiteLink || deriveDefaultOfficialSiteLinkServer();
    const existingList = Array.isArray(current.shortLinks) ? [...current.shortLinks] : [];
    const targetItem = existingList.find((item: any) => String(item?.id || '') === targetId);

    if (!targetItem) {
      return res.status(404).json({ success: false, error: 'Short link not found.' });
    }

    const nextList = existingList.filter((item: any) => String(item?.id || '') !== targetId);
    const nextOfficialSiteLink =
      String(current.officialSiteLink || '').toLowerCase() === String(targetItem.shortUrl || '').toLowerCase()
        ? defaultSiteLink
        : current.officialSiteLink;

    const updated = {
      ...current,
      officialSiteLink: nextOfficialSiteLink,
      defaultSiteLink,
      shortLinks: nextList,
      updatedBy: session.user?.name || 'Administrator',
      updatedAt: new Date().toISOString(),
    };
    setActiveOfficialSmsLinkServer(nextOfficialSiteLink);

    const idx = memoryStore.smsProviderConfigs.findIndex((c: any) => c?.id === 'default');
    if (idx >= 0) memoryStore.smsProviderConfigs[idx] = updated;
    else memoryStore.smsProviderConfigs.push(updated);

    await persistToSupabase('sms_provider_configs', updated.id, updated).catch(() => {});
    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Administrator',
      actorRole: session.user?.role || 'admin',
      action: 'DELETE_SMS_SHORT_LINK',
      details: `Removed short SMS link "${targetItem.shortUrl}".`,
      ipAddress: getClientIp(req),
    });

    broadcastDataChange('sms_config_updated', { config: updated });
    return res.json({
      success: true,
      officialSiteLink: nextOfficialSiteLink,
      shortLinks: nextList,
      config: updated,
    });
  });

  router.post('/sms-centre/sender-id/sync', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res, { requireSuperAdmin: true });
    if (!session) return;
    ensureArrays();

    const config = getEffectiveSmsProviderConfig(memoryStore);
    const providerResult = await fetchProviderSenderIds(config.baseUrl);
    if (!providerResult.supported) {
      return res.json({
        success: true,
        supported: false,
        message: 'Provider is currently in Sandbox Mode; no remote Sender IDs to sync.',
        items: [],
        config,
      });
    }

    const match = providerResult.items.find(
      (i) => i.sender_id.toLowerCase() === config.senderId.toLowerCase()
    );
    if (match) {
      const st = match.status.toLowerCase();
      config.senderIdStatus =
        st === 'active' || st === 'approved'
          ? 'approved'
          : st === 'blocked' || st === 'rejected'
          ? 'rejected'
          : 'pending_approval';
      config.updatedAt = new Date().toISOString();
      config.updatedBy = session.user?.name || 'Termii Sync';
      const idx = memoryStore.smsProviderConfigs.findIndex((c: any) => c?.id === 'default');
      if (idx >= 0) memoryStore.smsProviderConfigs[idx] = config;
      else memoryStore.smsProviderConfigs.push(config);
      await persistToSupabase('sms_provider_configs', config.id, config).catch(() => {});
    }

    return res.json({
      success: !providerResult.error,
      supported: true,
      items: providerResult.items,
      error: providerResult.error,
      config,
    });
  });

  router.post('/sms-centre/sender-id/request', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res, { requireSuperAdmin: true });
    if (!session) return;
    ensureArrays();

    const config = getEffectiveSmsProviderConfig(memoryStore);
    const senderId = String(req.body?.senderId || config.senderId || '').trim().slice(0, 11);
    const company = String(req.body?.company || config.senderIdCompany || '').trim();
    const useCase = String(req.body?.useCase || config.senderIdUseCase || '').trim();

    if (!senderId || senderId.length < 3 || !company || !useCase) {
      return res.status(400).json({
        success: false,
        error: 'Sender ID (3–11 chars), Organization/Company name, and Election Administration Use Case are required.',
      });
    }

    const reqRes = await requestProviderSenderIdRegistration({
      senderId,
      company,
      useCase,
      overrideBaseUrl: config.baseUrl,
    });

    const updated = {
      ...config,
      senderId,
      senderIdCompany: company,
      senderIdUseCase: useCase,
      senderIdStatus: VALID_SENDER_STATUSES.has(reqRes.status) ? reqRes.status : 'pending_approval',
      updatedBy: session.user?.name || 'Super Administrator',
      updatedAt: new Date().toISOString(),
    };
    const idx = memoryStore.smsProviderConfigs.findIndex((c: any) => c?.id === 'default');
    if (idx >= 0) memoryStore.smsProviderConfigs[idx] = updated;
    else memoryStore.smsProviderConfigs.push(updated);
    await persistToSupabase('sms_provider_configs', updated.id, updated).catch(() => {});

    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Super Administrator',
      actorRole: session.user?.role || 'super_admin',
      action: 'REQUEST_SENDER_ID_APPROVAL',
      details: `Submitted Sender ID "${senderId}" for provider approval (${reqRes.message}).`,
      ipAddress: getClientIp(req),
      mirrorToMainAudit: true,
    });

    return res.status(reqRes.success ? 200 : 400).json({
      success: reqRes.success,
      message: reqRes.message,
      sandboxMode: reqRes.sandboxMode,
      config: updated,
    });
  });

  // =========================================================================
  // 4. VOTER COMMUNICATION PREFERENCES / OPT-OUT COMPLIANCE
  // =========================================================================
  router.put('/sms-centre/preferences/:voterId', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const voterKey = String(req.params.voterId || '');
    const voter = (memoryStore.voters || []).find(
      (v: any) => v && (String(v.id) === voterKey || String(v.voterId) === voterKey)
    );
    if (!voter) {
      return res.status(404).json({ success: false, error: 'Voter record not found.' });
    }

    const norm = normalizeNigerianProviderPhone(voter.phoneNumber || voter.phone);
    const existingIdx = memoryStore.voterCommunicationPreferences.findIndex(
      (p: any) =>
        String(p?.voterRecordId || '') === String(voter.id) ||
        String(p?.voterId || '') === String(voter.voterId)
    );
    const existing = existingIdx >= 0 ? memoryStore.voterCommunicationPreferences[existingIdx] : null;

    const smsOptOut =
      typeof req.body?.smsOptOut === 'boolean' ? req.body.smsOptOut : Boolean(existing?.smsOptOut);
    const administrativeSmsConsent =
      typeof req.body?.administrativeSmsConsent === 'boolean'
        ? req.body.administrativeSmsConsent
        : !smsOptOut;
    const dndStatus =
      typeof req.body?.dndStatus === 'boolean' ? req.body.dndStatus : Boolean(existing?.dndStatus);

    const record = {
      id: existing?.id || `vcp-${voter.id}`,
      voterId: String(voter.voterId || voter.id),
      voterRecordId: String(voter.id),
      normalizedPhone: norm.providerPhone || String(voter.phoneNumber || voter.phone || ''),
      smsOptOut,
      administrativeSmsConsent,
      dndStatus,
      optOutReason: req.body?.optOutReason ? String(req.body.optOutReason).trim() : existing?.optOutReason || '',
      updatedBy: session.user?.name || 'Administrator',
      updatedAt: new Date().toISOString(),
    };

    if (existingIdx >= 0) memoryStore.voterCommunicationPreferences[existingIdx] = record;
    else memoryStore.voterCommunicationPreferences.unshift(record);

    await persistToSupabase('voter_communication_preferences', record.id, record).catch(() => {});
    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Administrator',
      actorRole: session.user?.role || 'admin',
      action: smsOptOut ? 'VOTER_SMS_OPT_OUT' : 'VOTER_SMS_OPT_IN',
      electionId: String(voter.electionId || ''),
      details: `Updated SMS preference for ${voter.fullName || voter.name} (${voter.voterId}): optOut=${smsOptOut}, dnd=${dndStatus}.`,
      ipAddress: getClientIp(req),
    });

    return res.json({ success: true, preference: record });
  });

  // =========================================================================
  // 5. SUPER ADMIN TEST SMS CONNECTION & SINGLE-SMS VERIFICATION
  // =========================================================================
  router.post('/sms-centre/test-connection', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res, { requireSuperAdmin: true });
    if (!session) return;
    ensureArrays();

    const phone = String(req.body?.to || '').trim();
    const customMsg = String(req.body?.message || '').trim();
    const norm = normalizeNigerianProviderPhone(phone);

    if (!norm.valid) {
      return res.status(400).json({
        success: false,
        error: 'Enter an authorized Nigerian phone number (e.g. 08012345678 or 2348012345678) to send a test SMS.',
      });
    }

    const config = getEffectiveSmsProviderConfig(memoryStore);
    const balance = await fetchProviderWalletBalance(config.baseUrl);
    if (config.provider === 'smslive247' && config.providerMode === 'live' && balance.connectionStatus !== 'connected') {
      await recordSmsAudit(memoryStore, {
        actorId: session.userId,
        actorName: session.user?.name || 'Super Administrator',
        actorRole: session.user?.role || 'super_admin',
        action: 'TEST_SMS_CONNECTION_FAILED',
        details: `SMSLive247 API connection test failed: ${balance.error || balance.connectionStatus}`,
        ipAddress: getClientIp(req),
        mirrorToMainAudit: true,
      });

      return res.status(balance.connectionStatus === 'invalid_credentials' ? 401 : 502).json({
        success: false,
        connectionVerified: false,
        balance,
        error: balance.error || 'Unable to authenticate with SMSLive247 API.',
      });
    }

    const activeSiteLink = resolveOfficialSmsLinkFromStore(memoryStore);
    const rawTestBody =
      customMsg ||
      `G-VOX System Test: SMSLive247 gateway verified at ${new Intl.DateTimeFormat('en-US', {
        timeZone: 'Africa/Lagos',
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }).format(new Date())} WAT.\n${activeSiteLink}`;

    const onePageTest = prepareAndValidateOnePageSmsServer(rawTestBody, activeSiteLink);
    if (!onePageTest.valid) {
      return res.status(400).json({
        success: false,
        code: 'ONE_PAGE_LIMIT_EXCEEDED',
        error: onePageTest.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
        segments: onePageTest.segments,
      });
    }

    const testBody = onePageTest.finalMessage;
    const refId = `test-conn-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

    const sendRes = await dispatchSmsViaGateway(
      {
        to: norm.providerPhone,
        message: testBody,
        referenceId: refId,
        senderIdOverride: config.senderId,
        baseUrlOverride: config.baseUrl,
        type: onePageTest.segments.providerType,
      },
      { recipientName: 'Super Admin Connection Test', messageType: 'gateway_connection_test' }
    );

    const nowIso = new Date().toISOString();
    const txLog = {
      id: refId,
      recipientName: 'Super Admin Connection Test',
      recipientPhone: norm.e164Phone,
      messageType: 'gateway_connection_test',
      messageCategory: 'gateway_connection_test',
      status: sendRes.success ? sendRes.status : sendRes.status === 'rejected' ? 'rejected' : 'failed',
      provider: sendRes.provider,
      providerMessageId: sendRes.providerMessageId,
      providerBatchId: sendRes.providerBatchId,
      providerResponse: sendRes.providerResponseRaw || sendRes.providerResponseCode || 'HTTP',
      errorMessage: sendRes.errorMessage,
      errorDescription: sendRes.errorMessage,
      attempts: 1,
      sentAt: sendRes.success ? nowIso : undefined,
      deliveredAt: sendRes.status === 'delivered' ? nowIso : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    memoryStore.smsDeliveryLogs.unshift(txLog);
    await persistToSupabase('sms_delivery_logs', txLog.id, txLog).catch(() => {});

    if (sendRes.success) {
      setSmsConnectionTelemetryState({
        status: 'connected',
        lastSuccessfulConnectionAt: nowIso,
      });
      const idx = memoryStore.smsProviderConfigs.findIndex((c: any) => c?.id === 'default');
      if (idx >= 0) {
        memoryStore.smsProviderConfigs[idx] = {
          ...memoryStore.smsProviderConfigs[idx],
          lastSuccessfulConnectionAt: nowIso,
          connectionStatus: 'connected',
          updatedAt: nowIso,
        };
        await persistToSupabase(
          'sms_provider_configs',
          memoryStore.smsProviderConfigs[idx].id,
          memoryStore.smsProviderConfigs[idx]
        ).catch(() => {});
      }
    }

    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Super Administrator',
      actorRole: session.user?.role || 'super_admin',
      action: sendRes.success ? 'TEST_SMS_CONNECTION_PASSED' : 'TEST_SMS_CONNECTION_FAILED',
      details: `Super Admin SMSLive247 connection test to ${norm.e164Phone} via ${sendRes.provider}: ${sendRes.status}${
        sendRes.errorMessage ? ` (${sendRes.errorMessage})` : ''
      }. Ref: ${sendRes.providerMessageId || refId}.`,
      ipAddress: getClientIp(req),
      mirrorToMainAudit: true,
    });

    broadcastDataChange('sms_dlr_received', { transaction: txLog });

    return res.status(sendRes.success ? 200 : 400).json({
      success: sendRes.success,
      connectionVerified: balance.connectionStatus === 'connected',
      balance,
      result: sendRes,
      transaction: txLog,
      segments: onePageTest.segments,
      finalMessage: testBody,
      normalizedPhone: norm.providerPhone,
    });
  });

  router.post('/sms-centre/test-single', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const phone = String(req.body?.to || '').trim();
    const rawMessage = String(req.body?.message || '').trim();
    const channel = req.body?.channel === 'dnd' ? 'dnd' : undefined;
    const norm = normalizeNigerianProviderPhone(phone);

    if (!norm.valid) {
      return res.status(400).json({
        success: false,
        error: 'Enter a valid Nigerian phone number (e.g. 08012345678 or 2348012345678).',
      });
    }
    if (!rawMessage) {
      return res.status(400).json({ success: false, error: 'Test SMS message cannot be empty.' });
    }

    const activeSiteLink = resolveOfficialSmsLinkFromStore(memoryStore);
    const onePageSingle = prepareAndValidateOnePageSmsServer(rawMessage, activeSiteLink);
    if (!onePageSingle.valid) {
      return res.status(400).json({
        success: false,
        code: 'ONE_PAGE_LIMIT_EXCEEDED',
        error: onePageSingle.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
        segments: onePageSingle.segments,
      });
    }
    const message = onePageSingle.finalMessage;

    const config = getEffectiveSmsProviderConfig(memoryStore);
    if (
      config.provider !== 'smslive247' &&
      config.providerMode === 'live' &&
      config.senderIdStatus !== 'approved'
    ) {
      return res.status(400).json({
        success: false,
        error: `Live single-SMS test blocked: Sender ID "${config.senderId}" status is "${config.senderIdStatus}". Approve or sync an approved Sender ID first.`,
      });
    }

    const seg = onePageSingle.segments;
    const refId = `test-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const sendRes = await dispatchSmsViaGateway(
      {
        to: norm.providerPhone,
        message,
        referenceId: refId,
        channel: channel || config.defaultChannel,
        type: seg.providerType,
        senderIdOverride: config.senderId,
        baseUrlOverride: config.baseUrl,
      },
      { recipientName: 'Single Test Recipient', messageType: 'sms_centre_single_test' }
    );

    const nowIso = new Date().toISOString();
    const txLog = {
      id: refId,
      recipientName: 'Single Test Recipient',
      recipientPhone: norm.e164Phone,
      messageType: 'sms_centre_single_test',
      messageCategory: 'single_sms_test',
      status: sendRes.success ? sendRes.status : sendRes.status === 'rejected' ? 'rejected' : 'failed',
      provider: sendRes.provider,
      providerMessageId: sendRes.providerMessageId,
      providerBatchId: sendRes.providerBatchId,
      providerResponse: sendRes.providerResponseRaw || sendRes.providerResponseCode || 'HTTP',
      errorMessage: sendRes.errorMessage,
      errorDescription: sendRes.errorMessage,
      attempts: 1,
      sentAt: sendRes.success ? nowIso : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    memoryStore.smsDeliveryLogs.unshift(txLog);
    await persistToSupabase('sms_delivery_logs', txLog.id, txLog).catch(() => {});

    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Administrator',
      actorRole: session.user?.role || 'admin',
      action: 'SINGLE_SMS_ENDPOINT_TEST',
      details: `Single-SMS test to ${norm.providerPhone} via ${sendRes.provider} (${sendRes.status}${sendRes.errorMessage ? `: ${sendRes.errorMessage}` : ''}).`,
      ipAddress: getClientIp(req),
    });

    return res.status(sendRes.success ? 200 : 400).json({
      success: sendRes.success,
      result: sendRes,
      transaction: txLog,
      segments: seg,
      finalMessage: message,
      normalizedPhone: norm.providerPhone,
    });
  });

  // =========================================================================
  // 6. COST ESTIMATION & CAMPAIGN DISPATCH (IDEMPOTENT + BATCHED QUEUE)
  // =========================================================================
  router.post('/sms-centre/campaigns/estimate', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const body = req.body || {};
    const message = String(body.message || '');
    const config = getEffectiveSmsProviderConfig(memoryStore);
    const activeSiteLink = resolveOfficialSmsLinkFromStore(memoryStore);
    const onePageTemplate = prepareAndValidateOnePageSmsServer(message, activeSiteLink);
    const segCalc = onePageTemplate.segments;
    const isPersonalized = hasSmsPersonalizationTokensServer(message);

    let recipientCount = Math.max(0, Number(body.recipientCount || 0));
    let resolvedRecipients: Array<{
      fullName?: string;
      voterId?: string;
      constituency?: string;
      ward?: string;
      normalizedPhone?: string;
    }> = [];

    if (Array.isArray(body.recipients) && body.recipients.length > 0) {
      resolvedRecipients = body.recipients;
      recipientCount = resolvedRecipients.length;
    } else if (Array.isArray(body.recipientIds) && body.recipientIds.length > 0) {
      const targetElection = getTargetElection(memoryStore, body.electionId);
      const directory = buildVoterDirectory(memoryStore, {
        electionId: String(targetElection.id),
        mode: String(body.selectionCriteria || 'individual'),
        ids: body.recipientIds,
      });
      resolvedRecipients = directory.eligibleVoters;
      recipientCount = resolvedRecipients.length;
    } else if (Array.isArray(body.recipientPhones)) {
      const validUnique = new Set(
        body.recipientPhones
          .map((p: any) => normalizeNigerianProviderPhone(p))
          .filter((r: any) => r.valid)
          .map((r: any) => r.providerPhone)
      );
      recipientCount = validUnique.size;
      resolvedRecipients = Array.from(validUnique).map((phone) => ({
        fullName: 'Recipient',
        normalizedPhone: String(phone),
      }));
    }

    let validCount = 0;
    let blockedCount = 0;
    let blockedRecipients: any[] = [];

    if (!onePageTemplate.empty) {
      if (isPersonalized && resolvedRecipients.length > 0) {
        const bulkCheck = validateBulkMessagesOnePageServer(
          resolvedRecipients.map((r) => ({
            recipientName: r.fullName || 'Recipient',
            phone: r.normalizedPhone || '',
            rawMessage: resolvePersonalizedSmsBodyServer(message, r),
          })),
          activeSiteLink
        );
        validCount = bulkCheck.validCount;
        blockedCount = bulkCheck.blockedCount;
        blockedRecipients = bulkCheck.blockedRecipients;
      } else {
        validCount = onePageTemplate.valid ? recipientCount : 0;
        blockedCount = onePageTemplate.valid ? 0 : recipientCount;
      }
    }

    const totalBillableSegments = recipientCount * segCalc.segmentsPerRecipient;
    const unitPrice = config.pricePerSegment;
    const estimatedCost =
      typeof unitPrice === 'number' ? Number((totalBillableSegments * unitPrice).toFixed(4)) : null;

    const balance = await fetchProviderWalletBalance(config.baseUrl);
    const insufficientBalance = Boolean(
      balance.available &&
        balance.balance !== null &&
        estimatedCost !== null &&
        balance.balance < estimatedCost
    );

    const senderReady = config.providerMode === 'sandbox' || config.senderIdStatus === 'approved';
    const useCaseReady = config.providerMode === 'sandbox' || config.providerUseCaseApproved;
    const onePageValid = !onePageTemplate.empty && onePageTemplate.valid && blockedCount === 0;
    const exceedsOnePage = !onePageTemplate.empty && (onePageTemplate.exceedsOnePage || blockedCount > 0);

    return res.json({
      success: true,
      segments: segCalc,
      finalMessage: onePageTemplate.finalMessage,
      exceedsOnePage,
      onePageValid,
      onePageValidationError: exceedsOnePage ? ONE_PAGE_SMS_LIMIT_ERROR : null,
      validCount,
      blockedCount,
      blockedRecipients,
      recipientCount,
      totalBillableSegments,
      unitPricePerSegment: unitPrice,
      estimatedCost,
      currency: config.currency,
      balance,
      insufficientBalance,
      senderId: config.senderId,
      senderIdStatus: config.senderIdStatus,
      senderReady,
      useCaseReady,
      providerMode: config.providerMode,
    });
  });

  router.post('/sms-centre/campaigns/send', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const body = req.body || {};
    if (body.confirmed !== true) {
      return res.status(400).json({
        success: false,
        error: 'Explicit administrator confirmation is required before submitting a bulk SMS campaign.',
      });
    }

    const idempotencyKey = String(body.idempotencyKey || '').trim();
    if (!idempotencyKey || idempotencyKey.length < 8) {
      return res.status(400).json({
        success: false,
        error: 'Missing unique idempotencyKey to guard against duplicate campaign submission.',
      });
    }

    const targetElection = getTargetElection(memoryStore, body.electionId);
    const targetElectionId = String(targetElection.id);

    // Idempotency guard: prevent accidental double-click duplicate campaigns
    const existingCampaign = memoryStore.smsCampaigns.find(
      (c: any) =>
        String(c?.idempotencyKey || '') === idempotencyKey &&
        String(c?.electionId || '') === targetElectionId
    );
    if (existingCampaign) {
      return res.json({
        success: true,
        duplicatePrevented: true,
        campaign: existingCampaign,
        message: 'Duplicate submission prevented; returning existing SMS campaign.',
      });
    }

    const campaignName = String(body.campaignName || '').trim();
    const rawMessageContent = String(body.messageContent || '').trim();
    const selectionCriteria = String(body.selectionCriteria || 'all_eligible');
    const channel = body.channel === 'dnd' ? 'dnd' : 'generic';

    if (!campaignName) {
      return res.status(400).json({ success: false, error: 'Campaign Name / Subject is required.' });
    }
    if (!rawMessageContent) {
      return res.status(400).json({ success: false, error: 'SMS message body cannot be empty.' });
    }

    const config = getEffectiveSmsProviderConfig(memoryStore);
    if (config.provider !== 'smslive247' && config.providerMode === 'live') {
      if (!config.senderId || config.senderIdStatus !== 'approved') {
        return res.status(400).json({
          success: false,
          error: `Live bulk SMS blocked: Sender ID "${config.senderId}" is "${config.senderIdStatus}". An approved Sender ID is required for live sending.`,
        });
      }
      if (!config.providerUseCaseApproved) {
        return res.status(400).json({
          success: false,
          error: 'Live bulk SMS blocked: Confirm provider election-administration use case approval in SMS Centre Settings before live dispatch.',
        });
      }
    }
    if (config.providerMode === 'live' && !config.apiConfigured) {
      return res.status(400).json({
        success: false,
        code: 'SMS_NOT_CONFIGURED',
        error: 'SMSLive247 API credentials (SMS_API_KEY) are not configured on the server.',
      });
    }

    // Recompute eligible recipients strictly server-side
    let eligibleList: any[] = [];
    if (selectionCriteria === 'imported' && Array.isArray(body.importedPhones)) {
      const seen = new Set<string>();
      for (const raw of body.importedPhones) {
        const norm = normalizeNigerianProviderPhone(raw);
        if (!norm.valid) continue;
        const matchedVoter = (memoryStore.voters || []).find((v: any) => {
          const p = normalizeNigerianProviderPhone(v?.phoneNumber || v?.phone);
          return p.valid && p.providerPhone === norm.providerPhone;
        });
        const pref = getPreferenceForVoter(memoryStore, matchedVoter || {}, norm.providerPhone);
        if (pref && (pref.smsOptOut || !pref.administrativeSmsConsent)) continue;
        if (!config.allowDuplicatePhones && seen.has(norm.providerPhone)) continue;
        seen.add(norm.providerPhone);
        eligibleList.push({
          id: matchedVoter?.id || `imp-${norm.providerPhone}`,
          voterId: matchedVoter?.voterId || 'IMPORTED',
          fullName: matchedVoter?.fullName || matchedVoter?.name || 'Imported Recipient',
          normalizedPhone: norm.providerPhone,
          constituency: matchedVoter?.constituency || 'Imported List',
          ward: matchedVoter?.ward || matchedVoter?.department || 'Imported List',
        });
      }
    } else {
      const directory = buildVoterDirectory(memoryStore, {
        electionId: targetElectionId,
        mode: selectionCriteria,
        constituency: body.constituency,
        ward: body.ward,
        search: body.search,
        ids: Array.isArray(body.recipientIds) && body.recipientIds.length > 0 ? body.recipientIds : undefined,
      });
      eligibleList = directory.eligibleVoters;
    }

    if (eligibleList.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Zero eligible SMS recipients remain after phone validation, election isolation, deduplication, and opt-out filtering.',
      });
    }

    // Strict per-recipient one-page validation + mandatory active official site link check
    const activeSiteLink = resolveOfficialSmsLinkFromStore(memoryStore);
    const isPersonalized = hasSmsPersonalizationTokensServer(rawMessageContent);
    const perRecipientRaw = eligibleList.map((recipient) => ({
      recipientName: recipient.fullName,
      phone: recipient.normalizedPhone,
      rawMessage: isPersonalized
        ? resolvePersonalizedSmsBodyServer(rawMessageContent, recipient)
        : rawMessageContent,
    }));

    const bulkValidation = validateBulkMessagesOnePageServer(perRecipientRaw, activeSiteLink);
    if (!bulkValidation.allValid) {
      return res.status(400).json({
        success: false,
        code: 'ONE_PAGE_LIMIT_EXCEEDED',
        error: bulkValidation.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
        validCount: bulkValidation.validCount,
        blockedCount: bulkValidation.blockedCount,
        totalRecipients: bulkValidation.totalRecipients,
        blockedRecipients: bulkValidation.blockedRecipients,
      });
    }

    const templateCheck = prepareAndValidateOnePageSmsServer(rawMessageContent, activeSiteLink);
    const messageContent = templateCheck.finalMessage;
    const segCalc = templateCheck.segments;
    const recipientCount = eligibleList.length;
    const totalBillableSegments = recipientCount;
    const unitPrice = config.pricePerSegment;
    const estimatedCost =
      typeof unitPrice === 'number' ? Number((totalBillableSegments * unitPrice).toFixed(4)) : null;

    // Balance guard in live mode (covers both creditBalance < totalBillableSegments and configured unit pricing)
    const balance = await fetchProviderWalletBalance(config.baseUrl);
    if (balance.connectionStatus === 'invalid_credentials') {
      return res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        error: balance.error || 'Invalid SMSLive247 API credentials.',
      });
    }
    const requiredThreshold =
      estimatedCost !== null && estimatedCost > 0 ? estimatedCost : totalBillableSegments;
    if (
      balance.available &&
      balance.balance !== null &&
      balance.balance < requiredThreshold
    ) {
      return res.status(400).json({
        success: false,
        code: 'INSUFFICIENT_BALANCE',
        error: `Insufficient ${config.providerDisplayName} balance (${balance.balance} ${balance.currency}) for ${totalBillableSegments} message part(s).`,
      });
    }

    const nowIso = new Date().toISOString();
    const campaignId = `cmp-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const campaign = {
      id: campaignId,
      idempotencyKey,
      campaignName,
      electionId: targetElectionId,
      electionTitle: String(targetElection.title || 'Official Election'),
      templateId: body.templateId ? String(body.templateId) : undefined,
      senderId: config.senderId,
      channel,
      messageContent,
      isPersonalized,
      encoding: segCalc.encoding,
      characterCount: segCalc.characterCount,
      segmentsPerRecipient: 1,
      recipientCount,
      totalBillableSegments,
      unitPricePerSegment: unitPrice,
      estimatedCost,
      actualCost: null,
      currency: config.currency,
      selectionCriteria,
      selectionSummary: String(body.selectionSummary || `${selectionCriteria} (${recipientCount} voters)`),
      status: 'queued',
      queuedCount: recipientCount,
      submittedCount: 0,
      sentCount: 0,
      deliveredCount: 0,
      failedCount: 0,
      rejectedCount: 0,
      expiredCount: 0,
      provider: config.provider,
      sandboxMode: config.providerMode === 'sandbox',
      initiatedById: session.userId,
      initiatedByName: session.user?.name || 'Administrator',
      initiatedByRole: session.user?.role || 'admin',
      confirmedAt: nowIso,
      startedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const messageRecords = eligibleList.map((recipient, idx) => ({
      id: `smsg-${Date.now()}-${idx}-${crypto.randomBytes(2).toString('hex')}`,
      campaignId,
      internalReference: `${campaignId}-R${idx + 1}`,
      electionId: targetElectionId,
      voterId: recipient.voterId,
      voterRecordId: recipient.id,
      voterName: recipient.fullName,
      constituency: recipient.constituency,
      ward: recipient.ward,
      recipientPhone: recipient.normalizedPhone,
      resolvedMessage: bulkValidation.validatedTasks[idx]?.finalMessage || messageContent,
      segments: 1,
      cost: null,
      status: 'queued',
      provider: config.provider,
      attempts: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    }));

    memoryStore.smsCampaigns.unshift(campaign);
    memoryStore.smsMessageRecords.unshift(...messageRecords);

    await persistToSupabase('sms_campaigns', campaign.id, campaign).catch(() => {});
    await persistBatchToSupabase('sms_message_records', messageRecords).catch(() => {});

    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Administrator',
      actorRole: session.user?.role || 'admin',
      action: 'SUBMIT_BULK_SMS_CAMPAIGN',
      electionId: targetElectionId,
      campaignId,
      details: `Initiated campaign "${campaignName}" to ${recipientCount} voters (${totalBillableSegments} total segments, sender=${config.senderId}, mode=${config.providerMode}).`,
      metadata: {
        recipientCount,
        segmentsPerRecipient: 1,
        totalBillableSegments,
        estimatedCost,
      },
      ipAddress: getClientIp(req),
      mirrorToMainAudit: true,
    });

    broadcastDataChange('sms_campaign_updated', { campaign });

    // Kick off controlled background queue dispatch
    void processSmsCampaignQueue(deps, campaignId);

    return res.status(202).json({
      success: true,
      campaign,
      queuedCount: recipientCount,
      validCount: bulkValidation.validCount,
      blockedCount: 0,
      message: `Bulk SMS campaign "${campaignName}" queued for ${recipientCount} recipients.`,
    });
  });

  // =========================================================================
  // 7. CAMPAIGN HISTORY, RECIPIENT DETAILS & FAILED RETRY
  // =========================================================================
  router.get('/sms-centre/campaigns', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const electionId = req.query.electionId ? String(req.query.electionId) : '';
    const status = req.query.status ? String(req.query.status) : '';
    const search = req.query.search ? String(req.query.search).trim().toLowerCase() : '';

    const items = (memoryStore.smsCampaigns || [])
      .filter((c: any) => {
        if (electionId && String(c?.electionId || '') !== electionId) return false;
        if (status && status !== 'all' && String(c?.status || '') !== status) return false;
        if (search) {
          const hay = `${c.campaignName || ''} ${c.messageContent || ''} ${c.initiatedByName || ''} ${c.senderId || ''}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return res.json({ success: true, campaigns: items });
  });

  router.get('/sms-centre/campaigns/:id', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const id = String(req.params.id || '');
    const campaign = (memoryStore.smsCampaigns || []).find((c: any) => c?.id === id);
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'SMS campaign not found.' });
    }

    const messageRecords = (memoryStore.smsMessageRecords || []).filter(
      (r: any) => r?.campaignId === id
    );
    const deliveryReports = (memoryStore.smsDeliveryReports || []).filter(
      (d: any) => d?.campaignId === id
    );

    return res.json({
      success: true,
      campaign,
      messageRecords,
      deliveryReports,
    });
  });

  router.post('/sms-centre/campaigns/:id/retry-failed', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const id = String(req.params.id || '');
    const campaign = (memoryStore.smsCampaigns || []).find((c: any) => c?.id === id);
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'SMS campaign not found.' });
    }

    const failedRecords = (memoryStore.smsMessageRecords || []).filter(
      (r: any) =>
        r?.campaignId === id &&
        (r.status === 'failed' || r.status === 'rejected' || r.status === 'expired')
    );
    if (failedRecords.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'There are no failed, rejected, or expired recipients in this campaign to retry.',
      });
    }

    const activeSiteLink = resolveOfficialSmsLinkFromStore(memoryStore);
    const retryCheck = validateBulkMessagesOnePageServer(
      failedRecords.map((rec: any) => ({
        recipientName: rec.voterName || 'Recipient',
        phone: rec.recipientPhone || '',
        rawMessage: String(rec.resolvedMessage || campaign.messageContent || ''),
      })),
      activeSiteLink
    );
    if (!retryCheck.allValid) {
      return res.status(400).json({
        success: false,
        code: 'ONE_PAGE_LIMIT_EXCEEDED',
        error: retryCheck.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
        validCount: retryCheck.validCount,
        blockedCount: retryCheck.blockedCount,
        totalRecipients: retryCheck.totalRecipients,
        blockedRecipients: retryCheck.blockedRecipients,
      });
    }

    const nowIso = new Date().toISOString();
    failedRecords.forEach((rec: any, idx: number) => {
      rec.status = 'queued';
      rec.resolvedMessage = retryCheck.validatedTasks[idx]?.finalMessage || rec.resolvedMessage;
      rec.segments = 1;
      rec.errorMessage = undefined;
      rec.errorDescription = undefined;
      rec.updatedAt = nowIso;
    });

    await persistBatchToSupabase('sms_message_records', failedRecords).catch(() => {});
    recomputeCampaignMetrics(memoryStore, id);
    await persistToSupabase('sms_campaigns', campaign.id, campaign).catch(() => {});

    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Administrator',
      actorRole: session.user?.role || 'admin',
      action: 'RETRY_FAILED_CAMPAIGN_RECIPIENTS',
      electionId: campaign.electionId,
      campaignId: id,
      details: `Re-queued ${failedRecords.length} failed recipients for campaign "${campaign.campaignName}".`,
      ipAddress: getClientIp(req),
    });

    void processSmsCampaignQueue(deps, id);

    return res.json({
      success: true,
      requeuedCount: failedRecords.length,
      validCount: retryCheck.validCount,
      blockedCount: 0,
      campaign,
    });
  });

  // =========================================================================
  // 8. VERIFIED TERMII DELIVERY REPORT WEBHOOK + SANDBOX DLR HELPER
  // =========================================================================
  const handleDeliveryReportUpdate = async (
    payload: any,
    verifiedSignature: boolean
  ): Promise<{ matchedCount: number; report: any }> => {
    ensureArrays();

    const providerMessageId = String(
      payload?.message_id || payload?.message_id_str || payload?.msgId || payload?.id || ''
    ).trim();
    const receiverRaw = String(payload?.receiver || payload?.msisdn || payload?.to || '').trim();
    const normReceiver = normalizeNigerianProviderPhone(receiverRaw);
    const receiverPhone = normReceiver.valid ? normReceiver.providerPhone : receiverRaw.replace(/^\+/, '');
    const rawStatus = String(payload?.status || payload?.dlr_status || 'DELIVERED').trim();
    const { mappedStatus, isDnd } = mapProviderDlrStatus(rawStatus);
    const costVal =
      typeof payload?.cost === 'number'
        ? payload.cost
        : typeof payload?.cost === 'string' && payload.cost.trim() && !Number.isNaN(Number(payload.cost))
        ? Number(payload.cost)
        : null;

    const nowIso = new Date().toISOString();
    let matchedRecords = (memoryStore.smsMessageRecords || []).filter((r: any) => {
      if (providerMessageId && String(r?.providerMessageId || '') === providerMessageId) {
        if (!receiverPhone || String(r?.recipientPhone || '') === receiverPhone) return true;
      }
      return false;
    });

    // Fallback: only if DLR omitted receiver phone number, match by providerMessageId alone
    if (matchedRecords.length === 0 && !receiverPhone && providerMessageId) {
      matchedRecords = (memoryStore.smsMessageRecords || []).filter(
        (r: any) => String(r?.providerMessageId || '') === providerMessageId
      );
    }

    const touchedCampaignIds = new Set<string>();
    for (const rec of matchedRecords) {
      rec.status = mappedStatus;
      rec.providerStatusRaw = rawStatus;
      if (costVal !== null) rec.cost = costVal;
      rec.updatedAt = nowIso;
      if (mappedStatus === 'delivered') rec.deliveredAt = nowIso;
      if (mappedStatus === 'sent' && !rec.sentAt) rec.sentAt = nowIso;
      if (mappedStatus === 'failed' || mappedStatus === 'rejected' || mappedStatus === 'expired') {
        rec.failedAt = nowIso;
        rec.errorMessage = rawStatus;
      }
      if (rec.campaignId) touchedCampaignIds.add(rec.campaignId);
    }

    if (matchedRecords.length > 0) {
      await persistBatchToSupabase('sms_message_records', matchedRecords).catch(() => {});
    }

    // Reconcile single/registration/admin SMS logs as well
    let delegateLogsMatched = 0;
    if (providerMessageId && Array.isArray(memoryStore.smsDeliveryLogs)) {
      const delegateLogs = memoryStore.smsDeliveryLogs.filter(
        (d: any) => String(d?.providerMessageId || '') === providerMessageId
      );
      delegateLogsMatched = delegateLogs.length;
      const updatedRegVoters: any[] = [];
      for (const d of delegateLogs) {
        const nextStatus =
          mappedStatus === 'delivered'
            ? 'delivered'
            : mappedStatus === 'rejected'
            ? 'rejected'
            : mappedStatus === 'failed' || mappedStatus === 'expired'
            ? 'failed'
            : 'submitted';
        d.status = nextStatus;
        d.providerResponse = `${rawStatus}`;
        if (mappedStatus === 'delivered') d.deliveredAt = nowIso;
        if (nextStatus === 'failed' || nextStatus === 'rejected') {
          d.errorDescription = rawStatus;
          d.errorMessage = rawStatus;
        }
        d.updatedAt = nowIso;

        if (d.messageType === 'voter_registration_credentials' && (d.voterRecordId || d.voterId)) {
          const matchedVoter = (memoryStore.voters || []).find(
            (v: any) =>
              (d.voterRecordId && String(v?.id || '') === String(d.voterRecordId)) ||
              (d.voterId && String(v?.voterId || '') === String(d.voterId))
          );
          if (matchedVoter) {
            matchedVoter.registrationSmsStatus = nextStatus;
            if (nextStatus === 'delivered') {
              matchedVoter.registrationSmsDeliveredAt = nowIso;
              matchedVoter.registrationSmsError = undefined;
              delete matchedVoter.registrationPinCiphertext;
            } else if (nextStatus === 'failed' || nextStatus === 'rejected') {
              matchedVoter.registrationSmsError = rawStatus || 'Provider delivery failed';
            }
            updatedRegVoters.push(matchedVoter);

            await recordCredentialAuditLog({
              memoryStore,
              actorName: 'SMSLive247 DLR Sync',
              actorRole: 'System',
              action:
                nextStatus === 'delivered'
                  ? 'REGISTRATION_SMS_DELIVERED'
                  : nextStatus === 'rejected'
                  ? 'REGISTRATION_SMS_REJECTED'
                  : nextStatus === 'failed'
                  ? 'REGISTRATION_SMS_FAILED'
                  : 'REGISTRATION_SMS_SUBMITTED',
              details: `Delivery report update for ${matchedVoter.fullName || matchedVoter.name} (${matchedVoter.voterId}): ${nextStatus.toUpperCase()} (${rawStatus}).`,
              voterId: matchedVoter.voterId,
              electionId: matchedVoter.electionId,
              status: nextStatus === 'failed' || nextStatus === 'rejected' ? 'FAILED' : 'SUCCESS',
              broadcastDataChange,
            });
            broadcastDataChange('voter_updated', {
              voter: sanitizeVoterForClient(matchedVoter),
            });
          }
        }
      }
      if (delegateLogs.length > 0) {
        await persistBatchToSupabase('sms_delivery_logs', delegateLogs).catch(() => {});
      }
      if (updatedRegVoters.length > 0) {
        await persistBatchToSupabase('voters', updatedRegVoters).catch(() => {});
      }
    }

    // If carrier reports DND Active on a number, record DND flag automatically on communication preferences
    if (isDnd && receiverPhone) {
      const voter = (memoryStore.voters || []).find((v: any) => {
        const p = normalizeNigerianProviderPhone(v?.phoneNumber || v?.phone);
        return p.valid && p.providerPhone === receiverPhone;
      });
      if (voter) {
        const idx = memoryStore.voterCommunicationPreferences.findIndex(
          (p: any) => String(p?.voterRecordId || '') === String(voter.id)
        );
        const existing = idx >= 0 ? memoryStore.voterCommunicationPreferences[idx] : null;
        const pref = {
          id: existing?.id || `vcp-${voter.id}`,
          voterId: String(voter.voterId || voter.id),
          voterRecordId: String(voter.id),
          normalizedPhone: receiverPhone,
          smsOptOut: Boolean(existing?.smsOptOut),
          administrativeSmsConsent: existing ? Boolean(existing.administrativeSmsConsent) : true,
          dndStatus: true,
          optOutReason: existing?.optOutReason || 'Carrier DND reported via DLR',
          updatedBy: 'SMSLive247 DLR Sync',
          updatedAt: nowIso,
        };
        if (idx >= 0) memoryStore.voterCommunicationPreferences[idx] = pref;
        else memoryStore.voterCommunicationPreferences.unshift(pref);
        await persistToSupabase('voter_communication_preferences', pref.id, pref).catch(() => {});
      }
    }

    const report = {
      id: `dlr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      campaignId: matchedRecords[0]?.campaignId,
      messageRecordId: matchedRecords[0]?.id,
      providerMessageId: providerMessageId || undefined,
      internalReference: matchedRecords[0]?.internalReference,
      receiver: receiverPhone,
      rawStatus,
      mappedStatus,
      cost: costVal,
      channel: payload?.channel ? String(payload.channel) : undefined,
      verifiedSignature,
      receivedAt: nowIso,
    };
    memoryStore.smsDeliveryReports.unshift(report);
    if (memoryStore.smsDeliveryReports.length > 2000) {
      memoryStore.smsDeliveryReports.length = 2000;
    }
    await persistToSupabase('sms_delivery_reports', report.id, report).catch(() => {});

    for (const cId of touchedCampaignIds) {
      const updatedCampaign = recomputeCampaignMetrics(memoryStore, cId);
      if (updatedCampaign) {
        await persistToSupabase('sms_campaigns', updatedCampaign.id, updatedCampaign).catch(() => {});
        broadcastDataChange('sms_campaign_updated', { campaign: updatedCampaign });
      }
    }

    broadcastDataChange('sms_dlr_received', { report });
    return { matchedCount: matchedRecords.length + delegateLogsMatched, report };
  };

  // =========================================================================
  // 8A. SMS TRANSACTION HISTORY & LIVE SMSLIVE247 DELIVERY REPORT SYNC
  // =========================================================================
  router.get('/sms-centre/transactions', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const electionId = req.query.electionId ? String(req.query.electionId) : undefined;
    const status = req.query.status ? String(req.query.status).toLowerCase() : 'all';
    const search = req.query.search ? String(req.query.search).trim().toLowerCase() : '';

    let transactions = buildUnifiedTransactionHistory(memoryStore, electionId, {
      includeSandbox: false,
    });
    if (status && status !== 'all') {
      transactions = transactions.filter((t) => t.deliveryStatus === status);
    }
    if (search) {
      transactions = transactions.filter((t) =>
        `${t.recipientPhone} ${t.recipientName || ''} ${t.messageReferenceId} ${t.messageCategory} ${t.errorDescription || ''}`
          .toLowerCase()
          .includes(search)
      );
    }

    return res.json({
      success: true,
      transactions: transactions.slice(0, 250),
    });
  });

  router.post('/sms-centre/transactions/reset', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res, { requireSuperAdmin: true });
    if (!session) return;
    ensureArrays();

    const clearedLogsCount =
      (memoryStore.smsDeliveryLogs?.length || 0) +
      (memoryStore.smsMessageRecords?.length || 0) +
      (memoryStore.smsCampaigns?.length || 0);

    memoryStore.smsDeliveryLogs = [];
    memoryStore.smsCampaigns = [];
    memoryStore.smsMessageRecords = [];
    memoryStore.smsDeliveryReports = [];
    memoryStore.smsDispatchBatches = [];

    const updatedVoters: any[] = [];
    for (const v of memoryStore.voters || []) {
      if (!v) continue;
      if (v.registrationSmsStatus && v.registrationSmsStatus !== 'pending') {
        v.registrationSmsStatus = 'pending';
        v.registrationSmsAttempts = 0;
        v.registrationSmsSentAt = undefined;
        v.registrationSmsDeliveredAt = undefined;
        v.registrationSmsError = undefined;
        v.registrationSmsLogId = undefined;
        v.registrationSmsProviderMessageId = undefined;
        updatedVoters.push(v);
      }
    }

    const updatedDelegates: any[] = [];
    for (const d of memoryStore.communityDelegates || []) {
      if (!d) continue;
      if (d.smsStatus && d.smsStatus !== 'not_sent') {
        d.smsStatus = 'not_sent';
        d.smsError = undefined;
        if (d.codeStatus === 'sent') d.codeStatus = 'generated';
        d.updatedAt = new Date().toISOString();
        updatedDelegates.push(d);
      }
    }

    const updatedSubmissions: any[] = [];
    for (const sub of memoryStore.delegateSubmissions || []) {
      if (!sub) continue;
      sub.smsSentCount = 0;
      sub.smsDeliveredCount = 0;
      sub.smsFailedCount = 0;
      sub.latestBatchId = undefined;
      sub.updatedAt = new Date().toISOString();
      updatedSubmissions.push(sub);
    }

    await clearSmsTelemetryInSupabase().catch(() => {});
    if (updatedVoters.length > 0) {
      await persistBatchToSupabase('voters', updatedVoters).catch(() => {});
    }
    if (updatedDelegates.length > 0) {
      await persistBatchToSupabase('community_delegates', updatedDelegates).catch(() => {});
    }
    if (updatedSubmissions.length > 0) {
      await persistBatchToSupabase('delegate_submissions', updatedSubmissions).catch(() => {});
    }

    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Super Administrator',
      actorRole: session.user?.role || 'super_admin',
      action: 'RESET_SMS_TELEMETRY_COUNTERS',
      details: `Reset SMS counters and cleared ${clearedLogsCount} pre-existing SMS telemetry record(s) so Total SMS Sent starts at 0.`,
      ipAddress: getClientIp(req),
      mirrorToMainAudit: true,
    });

    broadcastDataChange('sms_centre_audit_created', { reset: true });
    return res.json({
      success: true,
      clearedCount: clearedLogsCount,
      message: 'SMS sent counters and transaction history have been reset to 0.',
    });
  });

  router.post('/sms-centre/transactions/sync', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;
    ensureArrays();

    const config = getEffectiveSmsProviderConfig(memoryStore);
    if (config.provider !== 'smslive247' || !config.apiConfigured) {
      return res.status(400).json({
        success: false,
        error: 'Live SMSLive247 API key (SMS_API_KEY) is required to query provider delivery reports.',
      });
    }

    let syncedCount = 0;
    const listRes = await fetchSmsLive247MessagesList({ pageNumber: 1, pageSize: 200 }, config.baseUrl);
    if (!listRes.success) {
      return res.status(502).json({
        success: false,
        error: listRes.error || 'Failed to retrieve SMSLive247 delivery reports.',
      });
    }

    for (const item of listRes.items) {
      const msgId = String(item.messageID || '').trim();
      const reports = Array.isArray(item.reports) ? item.reports : [];
      const latestRaw = reports.length > 0 ? String(reports[reports.length - 1]?.status || 'SUBMITTED') : 'SUBMITTED';
      const itemDigits = String(item.mobileNumber || '').replace(/\D/g, '');

      // Also match campaign message records submitted under a batchID where individual messageID wasn't yet attached
      if (item.batchID !== undefined && msgId) {
        const batchMatches = (memoryStore.smsMessageRecords || []).filter((r: any) => {
          const rDigits = String(r?.recipientPhone || '').replace(/\D/g, '');
          return (
            String(r?.providerBatchId || r?.providerMessageId || '') === String(item.batchID) &&
            (rDigits === itemDigits || (itemDigits.length >= 10 && rDigits.endsWith(itemDigits.slice(-10))))
          );
        });
        for (const bm of batchMatches) {
          if (bm.providerMessageId !== msgId) {
            bm.providerMessageId = msgId;
          }
        }
      }

      if (msgId) {
        const { matchedCount } = await handleDeliveryReportUpdate(
          {
            message_id: msgId,
            receiver: item.mobileNumber,
            status: latestRaw,
            cost: item.charged,
          },
          true
        );
        syncedCount += matchedCount;
      }
    }

    // Explicitly check any remaining submitted individual message records / registration SMS logs
    const pendingRegVoters = (memoryStore.voters || []).filter(
      (v: any) =>
        v &&
        v.registrationSmsProviderMessageId &&
        normalizeRegistrationSmsStatus(v.registrationSmsStatus) === 'submitted'
    );
    for (const v of pendingRegVoters.slice(0, 25)) {
      const msgStatus = await fetchSmsLive247MessageStatus(String(v.registrationSmsProviderMessageId), config.baseUrl);
      if (msgStatus.found) {
        const { matchedCount } = await handleDeliveryReportUpdate(
          {
            message_id: msgStatus.messageID,
            receiver: msgStatus.mobileNumber || v.phoneNumber || v.phone,
            status: msgStatus.rawStatus,
            cost: msgStatus.charged,
          },
          true
        );
        syncedCount += matchedCount;
      }
    }

    // Also poll batch endpoints for processing/submitted campaigns
    const activeBatches = new Set<string>();
    for (const r of memoryStore.smsMessageRecords || []) {
      if (r?.providerBatchId && (r.status === 'submitted' || r.status === 'queued')) {
        activeBatches.add(String(r.providerBatchId));
      }
    }
    for (const bId of Array.from(activeBatches).slice(0, 10)) {
      await fetchSmsLive247BatchStatus(bId, config.baseUrl);
    }

    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName: session.user?.name || 'Administrator',
      actorRole: session.user?.role || 'admin',
      action: 'SYNC_SMSLIVE247_DELIVERY_REPORTS',
      details: `Synchronized delivery reports from SMSLive247 (${listRes.items.length} provider records checked, ${syncedCount} local record(s) updated).`,
      ipAddress: getClientIp(req),
    });

    return res.json({
      success: true,
      providerRecordsChecked: listRes.items.length,
      syncedCount,
    });
  });

  router.post('/sms-centre/webhooks/smslive247', async (req, res) => {
    const authHeader =
      req.get('Authorization')?.replace(/^Bearer\s+/i, '') ||
      req.get('X-Webhook-Secret') ||
      req.get('x-smslive247-secret');
    const authCheck = verifySmsLive247WebhookAuth(authHeader);
    if (!authCheck.valid) {
      return res.status(401).json({
        success: false,
        error: authCheck.reason || 'Unauthorized SMSLive247 delivery webhook request.',
      });
    }

    const { matchedCount, report } = await handleDeliveryReportUpdate(req.body || {}, true);
    return res.json({ success: true, matchedCount, reportId: report.id });
  });

  router.post('/sms-centre/webhooks/termii', async (req, res) => {
    const rawBody: Buffer | string = (req as any).rawBody || JSON.stringify(req.body || {});
    const signatureHeader = req.get('X-Termii-Signature') || req.get('x-termii-signature');
    const sigCheck = verifyTermiiWebhookSignature(rawBody, signatureHeader);

    if (!sigCheck.valid) {
      return res.status(401).json({
        success: false,
        error: sigCheck.reason || 'Unauthorized webhook signature.',
      });
    }

    const { matchedCount, report } = await handleDeliveryReportUpdate(req.body || {}, true);
    return res.json({ success: true, matchedCount, reportId: report.id });
  });

  // Sandbox-only DLR simulator so administrators can verify DLR tracking safely before going live
  router.post('/sms-centre/webhooks/simulate-dlr', async (req, res) => {
    const session = requireSmsAdminAuth(deps, req, res);
    if (!session) return;

    const config = getEffectiveSmsProviderConfig(memoryStore);
    if (config.providerMode === 'live' || process.env.NODE_ENV === 'production') {
      return res.status(403).json({
        success: false,
        error: 'Simulated delivery reports are disabled in Live/Production Mode. Use SMSLive247 Delivery Report Sync or webhook.',
      });
    }

    const campaignId = String(req.body?.campaignId || '').trim();
    const targetStatus = String(req.body?.status || 'DELIVERED').trim();
    const targetRecords = (memoryStore.smsMessageRecords || []).filter(
      (r: any) => r?.campaignId === campaignId && (r.status === 'sent' || r.status === 'submitted')
    );

    if (targetRecords.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'No sent/submitted messages available in this campaign to simulate a delivery report.',
      });
    }

    let updatedCount = 0;
    for (const rec of targetRecords) {
      const { matchedCount } = await handleDeliveryReportUpdate(
        {
          message_id: rec.providerMessageId,
          receiver: rec.recipientPhone,
          status: targetStatus,
          channel: 'generic',
        },
        false
      );
      updatedCount += matchedCount;
    }

    return res.json({ success: true, updatedCount });
  });

  return router;
}
