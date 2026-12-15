import express from 'express';
import crypto from 'crypto';
import {
  getSupabaseClient,
  persistBatchToSupabase,
  persistTeamLeadScratchRequestAtomically,
  persistToSupabase,
} from './db.js';
import {
  generateCryptographicScratchSerial,
  hashScratchCardSerial,
  maskScratchCardSerial,
  resolveScratchCardHmacSecret,
} from './scratchCards.js';
import {
  ONE_PAGE_SMS_LIMIT_ERROR,
  dispatchSmsViaGateway,
  fetchSmsLive247MessageStatus,
  getSmsConfigSummary,
  normalizeNigerianProviderPhone,
  prepareAndValidateOnePageSmsServer,
  resolveOfficialSmsLinkFromStore,
} from './smsService.js';
import { getRegistrationSettingsRecord } from './communityDelegates.js';
import {
  INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
  supportsTeamLeadScratchCardRequests,
} from './votingModeUtils.js';

export interface TeamLeadScratchRouterDeps {
  memoryStore: any;
  getSessionFromRequest: (req: express.Request) => any;
  broadcastDataChange: (event: string, payload?: Record<string, any>) => void;
  ensureDatabaseHydrated: () => Promise<boolean>;
  formatNigerianPhoneServer: (rawInput?: string | null) => string;
}

const DEFAULT_DELEGATE_CARD_SMS_TEMPLATE =
  'G-VOX VOTING: {{delegateName}} ({{electionName}}) Card:{{cardCode}} Private. Vote w/ phone+card';

const activeDistributionLocks = new Set<string>();

function isValidNigerianPhoneServer(normalizedPhone: string): boolean {
  if (!normalizedPhone) return false;
  return /^\+234[789]\d{9}$/.test(normalizedPhone);
}

export async function resolveScratchCardEncryptionKey(memoryStore: any): Promise<Buffer> {
  const envEnc = String(process.env.SCRATCH_CARD_ENCRYPTION_KEY || '').trim();
  const fallbackSecret = await resolveScratchCardHmacSecret(memoryStore);
  const seed = envEnc || `gvox-sc-aes-v1:${fallbackSecret}`;
  return crypto.createHash('sha256').update(seed).digest();
}

export function encryptScratchCardSerial(serialNumber: string, keyBuf: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, iv);
  const encrypted = Buffer.concat([cipher.update(serialNumber, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptScratchCardSerial(payload: string, keyBuf: Buffer): string | null {
  const raw = String(payload || '').trim();
  if (!raw.startsWith('v1:')) return null;
  const parts = raw.split(':');
  if (parts.length !== 4) return null;
  try {
    const iv = Buffer.from(parts[1], 'hex');
    const tag = Buffer.from(parts[2], 'hex');
    const ciphertext = Buffer.from(parts[3], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

function buildDelegateSmsBody(params: {
  template?: string;
  delegateName: string;
  electionName: string;
  cardCode: string;
}): string {
  const tpl = String(params.template || '').trim() || DEFAULT_DELEGATE_CARD_SMS_TEMPLATE;
  return tpl
    .replace(/\{\{\s*delegateName\s*\}\}/gi, params.delegateName)
    .replace(/\{\{\s*electionName\s*\}\}/gi, params.electionName)
    .replace(/\{\{\s*cardCode\s*\}\}/gi, params.cardCode);
}

function resolveElectionRecord(memoryStore: any, electionId?: string) {
  const list = Array.isArray(memoryStore.elections) ? memoryStore.elections : [];
  if (electionId) {
    const found = list.find((e: any) => e && (e.id === electionId || e._id === electionId));
    if (found) return found;
  }
  return list.find((e: any) => e && e.status === 'active') || list[0] || null;
}

function sanitizeAllocationForTeamLead(alloc: any) {
  // CONFIDENTIALITY GUARANTEE: NEVER include cardId, serialNumber, serialHash, serialEncrypted, or maskedSerial
  return {
    id: String(alloc.id),
    requestId: String(alloc.requestId),
    electionId: String(alloc.electionId),
    teamLeadId: String(alloc.teamLeadId),
    serialOrder: Number(alloc.serialOrder || 0),
    delegateName: String(alloc.delegateName || ''),
    phone: String(alloc.phone || ''),
    normalizedPhone: String(alloc.normalizedPhone || ''),
    smsStatus: alloc.smsStatus || 'not_sent',
    smsAttempts: Number(alloc.smsAttempts || 0),
    lastSmsSentAt: alloc.lastSmsSentAt || null,
    lastSmsDeliveredAt: alloc.lastSmsDeliveredAt || null,
    createdAt: alloc.createdAt,
    updatedAt: alloc.updatedAt,
  };
}

function sanitizeAllocationForAdmin(alloc: any, cardMap: Map<string, any>) {
  const linkedCard = alloc.cardId ? cardMap.get(String(alloc.cardId)) : null;
  const derivedApproval =
    alloc.approvalStatus ||
    (linkedCard?.status === 'UNUSED' || linkedCard?.status === 'USED'
      ? 'approved'
      : linkedCard?.status === 'REVOKED'
      ? 'rejected'
      : 'pending');
  return {
    id: String(alloc.id),
    requestId: String(alloc.requestId),
    electionId: String(alloc.electionId),
    teamLeadId: String(alloc.teamLeadId),
    serialOrder: Number(alloc.serialOrder || 0),
    delegateName: String(alloc.delegateName || ''),
    phone: String(alloc.phone || ''),
    normalizedPhone: String(alloc.normalizedPhone || ''),
    cardId: String(alloc.cardId || ''),
    cardStatus: linkedCard?.status || 'PENDING_APPROVAL',
    approvalStatus: derivedApproval,
    rejectionReason: alloc.rejectionReason || null,
    credentialType: linkedCard?.credentialType || alloc.credentialType || 'PHONE_LINKED_SCRATCH_CARD',
    maskedSerial: linkedCard?.maskedSerial || 'GVOX••••••',
    smsStatus: alloc.smsStatus || 'not_sent',
    smsAttempts: Number(alloc.smsAttempts || 0),
    lastSmsSentAt: alloc.lastSmsSentAt || null,
    lastSmsDeliveredAt: alloc.lastSmsDeliveredAt || null,
    lastSmsError: alloc.lastSmsError || null,
    smsCost: typeof alloc.smsCost === 'number' ? alloc.smsCost : 0,
    editedBy: alloc.editedBy || null,
    editedAt: alloc.editedAt || null,
    createdAt: alloc.createdAt,
    updatedAt: alloc.updatedAt,
  };
}

function computeRequestStats(requestId: string, memoryStore: any, includeCardStates: boolean) {
  const allocs = (memoryStore.delegateScratchCardAllocations || []).filter(
    (a: any) => a && a.requestId === requestId
  );
  const cards = (memoryStore.scratchCards || []).filter(
    (c: any) => c && c.requestId === requestId
  );
  const logs = (memoryStore.scratchCardSmsLogs || []).filter(
    (l: any) => l && l.requestId === requestId
  );

  const cardById = new Map<string, any>(cards.map((c: any) => [String(c.id), c]));
  let approvedAllocationsCount = 0;
  let rejectedAllocationsCount = 0;
  let pendingAllocationsCount = 0;
  for (const a of allocs) {
    const linked = a.cardId ? cardById.get(String(a.cardId)) : null;
    const appStatus =
      a.approvalStatus ||
      (linked?.status === 'UNUSED' || linked?.status === 'USED'
        ? 'approved'
        : linked?.status === 'REVOKED'
        ? 'rejected'
        : 'pending');
    if (appStatus === 'approved') approvedAllocationsCount += 1;
    else if (appStatus === 'rejected') rejectedAllocationsCount += 1;
    else pendingAllocationsCount += 1;
  }

  const smsSent = allocs.filter((a: any) =>
    ['submitted', 'sent', 'delivered'].includes(String(a.smsStatus || '').toLowerCase())
  ).length;
  const smsDelivered = allocs.filter((a: any) => a.smsStatus === 'delivered').length;
  const smsFailed = allocs.filter((a: any) => a.smsStatus === 'failed' || a.smsStatus === 'rejected').length;
  const smsPending = allocs.filter((a: any) => a.smsStatus === 'pending' || a.smsStatus === 'submitted').length;
  const smsNotSent = allocs.filter((a: any) => {
    const linked = a.cardId ? cardById.get(String(a.cardId)) : null;
    if (linked && (linked.status === 'REVOKED' || linked.status === 'PENDING_APPROVAL')) return false;
    return !a.smsStatus || a.smsStatus === 'not_sent';
  }).length;
  const totalSmsCost = logs.reduce(
    (sum: number, log: any) => sum + (typeof log.charged === 'number' ? log.charged : 0),
    0
  );

  return {
    totalDelegates: allocs.length,
    approvedAllocationsCount,
    rejectedAllocationsCount,
    pendingAllocationsCount,
    pendingApprovalCards: includeCardStates
      ? cards.filter((c: any) => c.status === 'PENDING_APPROVAL').length
      : 0,
    unusedCards: includeCardStates ? cards.filter((c: any) => c.status === 'UNUSED').length : 0,
    usedCards: includeCardStates ? cards.filter((c: any) => c.status === 'USED').length : 0,
    revokedCards: includeCardStates ? cards.filter((c: any) => c.status === 'REVOKED').length : 0,
    smsNotSent,
    smsPending,
    smsSent,
    smsDelivered,
    smsFailed,
    totalSmsCost,
  };
}

function generateUniqueScratchSerialWithSet(usedHashes: Set<string>, hmacSecret: string): {
  serialNumber: string;
  serialHash: string;
  maskedSerial: string;
} {
  for (let attempts = 0; attempts < 60; attempts++) {
    const candidate = generateCryptographicScratchSerial();
    const hash = hashScratchCardSerial(candidate, hmacSecret);
    if (!usedHashes.has(hash)) {
      usedHashes.add(hash);
      return {
        serialNumber: candidate,
        serialHash: hash,
        maskedSerial: maskScratchCardSerial(candidate),
      };
    }
  }
  throw new Error('Unable to generate globally unique scratch card serial number. Please retry.');
}

export function createTeamLeadScratchCardRouter(deps: TeamLeadScratchRouterDeps): express.Router {
  const router = express.Router();
  const {
    memoryStore,
    getSessionFromRequest,
    broadcastDataChange,
    ensureDatabaseHydrated,
    formatNigerianPhoneServer,
  } = deps;

  const ensureArrays = () => {
    if (!Array.isArray(memoryStore.teamLeadScratchCardRequests)) {
      memoryStore.teamLeadScratchCardRequests = [];
    }
    if (!Array.isArray(memoryStore.delegateScratchCardAllocations)) {
      memoryStore.delegateScratchCardAllocations = [];
    }
    if (!Array.isArray(memoryStore.scratchCardSmsLogs)) {
      memoryStore.scratchCardSmsLogs = [];
    }
    if (!Array.isArray(memoryStore.scratchCardBatches)) {
      memoryStore.scratchCardBatches = [];
    }
    if (!Array.isArray(memoryStore.scratchCards)) {
      memoryStore.scratchCards = [];
    }
    if (!Array.isArray(memoryStore.auditLogs)) {
      memoryStore.auditLogs = [];
    }
  };

  const recordAudit = async (params: {
    actorName: string;
    actorRole: string;
    action: string;
    details: string;
    ipAddress?: string;
  }) => {
    ensureArrays();
    const entry = {
      id: `log-tlsc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: params.action,
      details: params.details,
      ipAddress: params.ipAddress || '127.0.0.1',
      timestamp: new Date().toISOString(),
      type: 'scratch_card_allocation',
    };
    memoryStore.auditLogs.unshift(entry);
    await persistToSupabase('audit_logs', entry.id, entry).catch(() => false);
    broadcastDataChange('audit_log_created', { log: entry });
    return entry;
  };

  function requireTeamLeadScratchAuth(req: express.Request, res: express.Response) {
    const session = getSessionFromRequest(req);
    if (!session) {
      res.status(401).json({ success: false, message: 'Electoral Team Lead authentication required.' });
      return null;
    }
    if (session.role !== 'team_lead') {
      res.status(403).json({ success: false, message: 'Forbidden: Team Lead access only.' });
      return null;
    }
    ensureArrays();
    const lead = (memoryStore.electoralTeamLeads || []).find(
      (t: any) => String(t.id) === String(session.user?.id || session.userId)
    );
    if (!lead || lead.status !== 'active') {
      res.status(403).json({
        success: false,
        message: 'Your Electoral Team Lead authorization is suspended or revoked.',
      });
      return null;
    }
    return { session, teamLead: lead };
  }

  function requireAdminReadAuth(req: express.Request, res: express.Response) {
    const session = getSessionFromRequest(req);
    if (!session || session.role !== 'admin') {
      res.status(401).json({ success: false, message: 'Administrator authentication is required.' });
      return null;
    }
    const adminRec = (memoryStore.admins || []).find(
      (a: any) => String(a.id) === String(session.user?.id || session.userId)
    );
    if (adminRec && adminRec.status === 'disabled') {
      res.status(403).json({ success: false, message: 'Administrator account is disabled.' });
      return null;
    }
    return session;
  }

  function requireAdminWriteAuth(req: express.Request, res: express.Response) {
    const session = requireAdminReadAuth(req, res);
    if (!session) return null;
    const role = String((session.user as any)?.role || 'admin').toLowerCase();
    if (role === 'observer') {
      res.status(403).json({
        success: false,
        message: 'Observer accounts do not have permission to modify scratch card allocations.',
      });
      return null;
    }
    return session;
  }

  function validateDelegateAllocationRows(
    rowsInput: Array<{ fullName?: string; delegateName?: string; phone?: string }>,
    electionId: string,
    allowDuplicateException: boolean = false,
    excludeRequestId?: string
  ) {
    ensureArrays();
    const activePhoneInElection = new Map<string, { delegateName: string; requestId: string }>();

    const activeCardsById = new Map<string, any>();
    for (const c of memoryStore.scratchCards) {
      if (c) activeCardsById.set(String(c.id), c);
    }
    const reqStatusById = new Map<string, string>();
    for (const r of memoryStore.teamLeadScratchCardRequests) {
      if (r) reqStatusById.set(String(r.id), String(r.status || ''));
    }

    for (const alloc of memoryStore.delegateScratchCardAllocations) {
      if (!alloc || alloc.electionId !== electionId) continue;
      if (excludeRequestId && alloc.requestId === excludeRequestId) continue;
      const reqStatus = reqStatusById.get(String(alloc.requestId || ''));
      if (reqStatus === 'REJECTED') continue;
      const linkedCard = alloc.cardId ? activeCardsById.get(String(alloc.cardId)) : null;
      if (linkedCard && linkedCard.status === 'REVOKED') continue;
      if (alloc.normalizedPhone && !activePhoneInElection.has(alloc.normalizedPhone)) {
        activePhoneInElection.set(alloc.normalizedPhone, {
          delegateName: alloc.delegateName,
          requestId: alloc.requestId,
        });
      }
    }

    const seenPhonesInList = new Set<string>();
    const validatedRows: Array<{
      serialOrder: number;
      fullName: string;
      phone: string;
      normalizedPhone: string;
      validationStatus: 'valid' | 'invalid' | 'duplicate_in_list' | 'duplicate_in_election';
      validationMessage: string;
    }> = [];

    let validCount = 0;
    let invalidCount = 0;
    let duplicateCount = 0;

    rowsInput.forEach((raw, idx) => {
      const serialOrder = idx + 1;
      const fullName = String(raw?.fullName ?? raw?.delegateName ?? '').trim();
      const rawPhone = String(raw?.phone || '').trim();
      const normalized = formatNigerianPhoneServer(rawPhone);
      const validPhone = isValidNigerianPhoneServer(normalized);

      if (!fullName || fullName.length < 2) {
        invalidCount += 1;
        validatedRows.push({
          serialOrder,
          fullName,
          phone: rawPhone,
          normalizedPhone: normalized,
          validationStatus: 'invalid',
          validationMessage: 'Delegate full name is required (at least 2 characters).',
        });
        return;
      }

      if (!validPhone) {
        invalidCount += 1;
        validatedRows.push({
          serialOrder,
          fullName,
          phone: rawPhone,
          normalizedPhone: normalized,
          validationStatus: 'invalid',
          validationMessage: 'Invalid Nigerian mobile phone number (expected 080XXXXXXXX / +234XXXXXXXXXX).',
        });
        return;
      }

      if (!allowDuplicateException && seenPhonesInList.has(normalized)) {
        duplicateCount += 1;
        validatedRows.push({
          serialOrder,
          fullName,
          phone: rawPhone,
          normalizedPhone: normalized,
          validationStatus: 'duplicate_in_list',
          validationMessage: 'Duplicate phone number within this scratch card request list.',
        });
        return;
      }

      if (!allowDuplicateException && activePhoneInElection.has(normalized)) {
        duplicateCount += 1;
        validatedRows.push({
          serialOrder,
          fullName,
          phone: rawPhone,
          normalizedPhone: normalized,
          validationStatus: 'duplicate_in_election',
          validationMessage: 'This phone number is already assigned to a scratch card in this election.',
        });
        return;
      }

      seenPhonesInList.add(normalized);
      validCount += 1;
      validatedRows.push({
        serialOrder,
        fullName,
        phone: normalized,
        normalizedPhone: normalized,
        validationStatus: 'valid',
        validationMessage: 'Valid delegate entry ready for card allocation.',
      });
    });

    return {
      totalSubmitted: rowsInput.length,
      validCount,
      invalidCount,
      duplicateCount,
      rows: validatedRows,
    };
  }

  // ===========================================================================
  // TEAM LEAD PORTAL ROUTES (CONFIDENTIAL — ZERO CARD CODES EXPOSED)
  // ===========================================================================

  router.get('/team-lead-portal/scratch-card-requests', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireTeamLeadScratchAuth(req, res);
    if (!auth) return;
    ensureArrays();

    const { teamLead } = auth;
    const assignedElection = resolveElectionRecord(memoryStore, teamLead.electionId);
    const votingAuthMode = assignedElection?.votingAuthMode || 'registered_voters';
    const settings = getRegistrationSettingsRecord(memoryStore);

    const ownRequests = memoryStore.teamLeadScratchCardRequests
      .filter((r: any) => r && r.teamLeadId === teamLead.id)
      .sort(
        (a: any, b: any) =>
          new Date(b.submittedAt || b.createdAt || 0).getTime() -
          new Date(a.submittedAt || a.createdAt || 0).getTime()
      )
      .map((r: any) => ({
        id: r.id,
        requestReference: r.requestReference,
        electionId: r.electionId,
        electionTitle: r.electionTitle,
        teamLeadId: r.teamLeadId,
        teamLeadName: r.teamLeadName,
        teamLeadPhone: r.teamLeadPhone,
        community: r.community,
        requestedQuantity: Number(r.requestedQuantity || 0),
        totalGenerated: Number(r.totalGenerated || 0),
        status: r.status,
        submittedAt: r.submittedAt,
        approvedAt: r.approvedAt || null,
        rejectedAt: r.rejectedAt || null,
        rejectionReason: r.rejectionReason || null,
        distributionCompletedAt: r.distributionCompletedAt || null,
        updatedAt: r.updatedAt,
        stats: computeRequestStats(r.id, memoryStore, false),
      }));

    const ownAllocations = memoryStore.delegateScratchCardAllocations
      .filter((a: any) => a && a.teamLeadId === teamLead.id)
      .sort((a: any, b: any) => Number(a.serialOrder || 0) - Number(b.serialOrder || 0))
      .map(sanitizeAllocationForTeamLead);

    return res.json({
      success: true,
      election: assignedElection
        ? {
            id: assignedElection.id,
            title: assignedElection.title,
            organization: assignedElection.organization,
            status: assignedElection.status,
            votingAuthMode,
          }
        : null,
      teamLead: {
        id: teamLead.id,
        fullName: teamLead.fullName,
        phone: teamLead.phone,
        normalizedPhone: teamLead.normalizedPhone,
        community: teamLead.community,
        electionId: teamLead.electionId,
        electionTitle: assignedElection?.title || teamLead.electionTitle || '',
      },
      limits: {
        maxDelegatesPerSubmission: settings.maxDelegatesPerSubmission || 5000,
      },
      requests: ownRequests,
      allocations: ownAllocations,
    });
  });

  router.post('/team-lead-portal/scratch-card-requests/validate', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireTeamLeadScratchAuth(req, res);
    if (!auth) return;

    const { teamLead } = auth;
    const assignedElection = resolveElectionRecord(memoryStore, teamLead.electionId);
    if (!assignedElection) {
      return res.status(404).json({ success: false, message: 'Assigned election not found.' });
    }
    if (!supportsTeamLeadScratchCardRequests(assignedElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }

    const { delegates } = req.body || {};
    if (!Array.isArray(delegates) || delegates.length === 0) {
      return res.status(400).json({ success: false, message: 'Delegate entries are required.' });
    }

    const report = validateDelegateAllocationRows(delegates, assignedElection.id, false);
    return res.json({ success: true, report });
  });

  router.post('/team-lead-portal/scratch-card-requests', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireTeamLeadScratchAuth(req, res);
    if (!auth) return;
    ensureArrays();

    const { teamLead } = auth;
    const ipAddress =
      (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const settings = getRegistrationSettingsRecord(memoryStore);
    const maxLimit = Number(settings.maxDelegatesPerSubmission || 5000);

    const assignedElection = resolveElectionRecord(memoryStore, teamLead.electionId);
    if (!assignedElection) {
      return res.status(404).json({ success: false, message: 'Assigned election not found.' });
    }

    if (!supportsTeamLeadScratchCardRequests(assignedElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }

    const { quantity, delegates } = req.body || {};
    const parsedQty = Math.floor(Number(quantity));
    if (!Number.isFinite(parsedQty) || parsedQty < 1 || parsedQty > maxLimit) {
      return res.status(400).json({
        success: false,
        message: `Quantity must be a whole number between 1 and ${maxLimit.toLocaleString()}.`,
      });
    }

    if (!Array.isArray(delegates) || delegates.length !== parsedQty) {
      return res.status(400).json({
        success: false,
        message: `Exact delegate count mismatch: expected ${parsedQty} entries, received ${Array.isArray(delegates) ? delegates.length : 0}.`,
      });
    }

    const report = validateDelegateAllocationRows(delegates, assignedElection.id, false);
    if (report.invalidCount > 0 || report.duplicateCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Please fix ${report.invalidCount} invalid and ${report.duplicateCount} duplicate delegate entries before submitting.`,
        report,
      });
    }

    try {
      const hmacSecret = await resolveScratchCardHmacSecret(memoryStore);
      const aesKey = await resolveScratchCardEncryptionKey(memoryStore);

      const usedHashes = new Set<string>(
        (memoryStore.scratchCards || [])
          .map((c: any) => String(c?.serialHash || ''))
          .filter(Boolean)
      );

      // Double check remote DB serial hashes if connected so uniqueness is global across all tables/batches
      const client = await getSupabaseClient();
      if (client) {
        try {
          const { data: existingRows } = await client.from('scratch_cards').select('data');
          for (const row of existingRows || []) {
            if (row?.data?.serialHash) {
              usedHashes.add(String(row.data.serialHash));
            }
          }
        } catch {
          // Proceed with hydrated store hashes + unique index guard
        }
      }

      const nowIso = new Date().toISOString();
      const requestId = `screq-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      const batchId = `scbatch-tl-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const requestReference = `SC-REQ-${Date.now().toString(36).toUpperCase()}-${crypto
        .randomBytes(2)
        .toString('hex')
        .toUpperCase()}`;

      const requestRecord = {
        id: requestId,
        requestReference,
        electionId: assignedElection.id,
        electionTitle: assignedElection.title || 'Official Election',
        teamLeadId: teamLead.id,
        teamLeadName: teamLead.fullName,
        teamLeadPhone: teamLead.normalizedPhone || teamLead.phone,
        community: teamLead.community || 'Assigned Community',
        requestedQuantity: parsedQty,
        totalGenerated: parsedQty,
        allowDuplicatePhonesException: false,
        status: 'PENDING_ADMIN_APPROVAL',
        distributionStatus: 'pending_approval',
        submittedAt: nowIso,
        approvedAt: null,
        approvedBy: null,
        rejectedAt: null,
        rejectedBy: null,
        rejectionReason: null,
        distributionCompletedAt: null,
        distributionStartedAt: null,
        lastDistributionBy: null,
        totalSmsCost: 0,
        batchId,
        updatedAt: nowIso,
      };

      const batchRecord = {
        id: batchId,
        electionId: assignedElection.id,
        electionTitle: assignedElection.title || 'Official Election',
        batchName: `Team Lead Request: ${teamLead.fullName} (${requestReference})`,
        description: `Auto-generated for ${parsedQty} delegate(s) under ${teamLead.community || 'Team Lead'} allocation`,
        totalRequested: parsedQty,
        totalGenerated: parsedQty,
        createdBy: teamLead.fullName,
        createdById: teamLead.id,
        createdAt: nowIso,
        sourceType: 'team_lead_allocation',
        credentialType: 'PHONE_LINKED_SCRATCH_CARD',
        requestId,
        teamLeadId: teamLead.id,
      };

      const cardsToInsert: any[] = [];
      const allocationsToInsert: any[] = [];

      for (const row of report.rows) {
        const allocationId = `scalloc-${Date.now()}-${row.serialOrder}-${crypto.randomBytes(3).toString('hex')}`;
        const cardId = `sc-${Date.now()}-${row.serialOrder}-${crypto.randomBytes(4).toString('hex')}`;
        const { serialNumber, serialHash, maskedSerial } = generateUniqueScratchSerialWithSet(
          usedHashes,
          hmacSecret
        );
        const serialEncrypted = encryptScratchCardSerial(serialNumber, aesKey);

        cardsToInsert.push({
          id: cardId,
          electionId: assignedElection.id,
          batchId,
          requestId,
          allocationId,
          teamLeadId: teamLead.id,
          teamLeadName: teamLead.fullName,
          assignedDelegateName: row.fullName,
          assignedPhone: row.phone,
          normalizedPhone: row.normalizedPhone,
          credentialType: 'PHONE_LINKED_SCRATCH_CARD',
          serialHash,
          serialEncrypted,
          maskedSerial,
          status: 'PENDING_APPROVAL',
          createdAt: nowIso,
          activatedAt: null,
          usedAt: null,
          revokedAt: null,
          revokedBy: null,
          revokeReason: null,
        });

        allocationsToInsert.push({
          id: allocationId,
          requestId,
          electionId: assignedElection.id,
          teamLeadId: teamLead.id,
          serialOrder: row.serialOrder,
          delegateName: row.fullName,
          phone: row.phone,
          normalizedPhone: row.normalizedPhone,
          cardId,
          credentialType: 'PHONE_LINKED_SCRATCH_CARD',
          approvalStatus: 'pending',
          rejectionReason: null,
          smsStatus: 'not_sent',
          smsAttempts: 0,
          lastSmsSentAt: null,
          lastSmsDeliveredAt: null,
          lastSmsError: null,
          smsCost: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      const persistResult = await persistTeamLeadScratchRequestAtomically({
        requestRecord,
        batchRecord,
        allocations: allocationsToInsert,
        cards: cardsToInsert,
        memoryStore,
      });

      if (!persistResult.success) {
        return res.status(500).json({
          success: false,
          message: persistResult.error || 'Failed to save scratch card allocation request.',
        });
      }

      await recordAudit({
        actorName: teamLead.fullName,
        actorRole: 'Team Lead',
        action: 'TEAM_LEAD_SCRATCH_REQUEST_SUBMITTED',
        details: `Team Lead ${teamLead.fullName} (${teamLead.community}) submitted scratch card request ${requestReference} for ${parsedQty} delegate(s) in "${assignedElection.title}". ${parsedQty} cryptographic G-VOX cards generated in PENDING_APPROVAL state (codes withheld from Team Lead).`,
        ipAddress,
      });

      broadcastDataChange('team_lead_scratch_request_created', {
        requestId,
        electionId: assignedElection.id,
      });
      broadcastDataChange('scratch_cards_generated', {
        electionId: assignedElection.id,
        batchId,
        totalGenerated: parsedQty,
      });

      return res.status(201).json({
        success: true,
        message: `Scratch card request ${requestReference} submitted for Super Admin approval (${parsedQty} cards generated and queued).`,
        request: {
          ...requestRecord,
          stats: computeRequestStats(requestId, memoryStore, false),
        },
        allocations: allocationsToInsert.map(sanitizeAllocationForTeamLead),
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Unable to submit Team Lead scratch card request.',
      });
    }
  });

  // ===========================================================================
  // ADMIN & SUPER ADMIN MANAGEMENT, APPROVAL, SMS DISTRIBUTION & REPORTING
  // ===========================================================================

  router.get('/admin/team-lead-scratch-requests', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const session = requireAdminReadAuth(req, res);
    if (!session) return;
    ensureArrays();

    const activeElection = resolveElectionRecord(memoryStore, req.query.electionId ? String(req.query.electionId) : undefined);
    const electionId = activeElection?.id || '';
    const statusFilter = String(req.query.status || 'all').trim().toUpperCase();
    const searchFilter = String(req.query.search || '').trim().toLowerCase();

    const cardMap = new Map<string, any>();
    for (const c of memoryStore.scratchCards) {
      if (c) cardMap.set(String(c.id), c);
    }

    const allElectionRequests = memoryStore.teamLeadScratchCardRequests.filter((r: any) =>
      electionId ? r && r.electionId === electionId : Boolean(r)
    );

    const pendingRequestsCount = memoryStore.teamLeadScratchCardRequests.filter(
      (r: any) =>
        r && (r.status === 'PENDING_ADMIN_APPROVAL' || r.status === 'PARTIALLY_APPROVED')
    ).length;

    let filteredRequests = [...allElectionRequests].sort(
      (a: any, b: any) =>
        new Date(b.submittedAt || b.createdAt || 0).getTime() -
        new Date(a.submittedAt || a.createdAt || 0).getTime()
    );

    if (statusFilter && statusFilter !== 'ALL') {
      filteredRequests = filteredRequests.filter((r: any) => {
        const s = String(r.status || '').toUpperCase();
        if (statusFilter === 'APPROVED' || statusFilter === 'APPROVED_PENDING_SMS') {
          return s === 'APPROVED' || s === 'APPROVED_PENDING_SMS';
        }
        return s === statusFilter;
      });
    }
    if (searchFilter) {
      filteredRequests = filteredRequests.filter(
        (r: any) =>
          String(r.requestReference || '').toLowerCase().includes(searchFilter) ||
          String(r.teamLeadName || '').toLowerCase().includes(searchFilter) ||
          String(r.community || '').toLowerCase().includes(searchFilter) ||
          String(r.teamLeadPhone || '').toLowerCase().includes(searchFilter)
      );
    }

    const enrichedRequests = filteredRequests.map((r: any) => ({
      ...r,
      stats: computeRequestStats(r.id, memoryStore, true),
    }));

    const requestIds = new Set(enrichedRequests.map((r: any) => String(r.id)));
    const allocations = memoryStore.delegateScratchCardAllocations
      .filter((a: any) => a && requestIds.has(String(a.requestId)))
      .sort((a: any, b: any) => Number(a.serialOrder || 0) - Number(b.serialOrder || 0))
      .map((a: any) => sanitizeAllocationForAdmin(a, cardMap));

    const smsLogs = memoryStore.scratchCardSmsLogs
      .filter((l: any) => l && (electionId ? l.electionId === electionId : true))
      .sort(
        (a: any, b: any) =>
          new Date(b.sentAt || b.updatedAt || 0).getTime() -
          new Date(a.sentAt || a.updatedAt || 0).getTime()
      );

    // Build comprehensive election-level Allocation & Distribution Report summary
    const elecCards = memoryStore.scratchCards.filter((c: any) =>
      electionId ? c && c.electionId === electionId : Boolean(c)
    );
    const elecAllocations = memoryStore.delegateScratchCardAllocations.filter((a: any) =>
      electionId ? a && a.electionId === electionId : Boolean(a)
    );
    const elecReqIdsApproved = new Set(
      allElectionRequests
        .filter((r: any) =>
          ['APPROVED', 'APPROVED_PENDING_SMS', 'PARTIALLY_APPROVED', 'SMS_DISTRIBUTION_COMPLETED'].includes(
            String(r.status || '')
          )
        )
        .map((r: any) => String(r.id))
    );

    const reportSummary = {
      electionId,
      totalGenerated: elecCards.length,
      totalAllocatedToDelegates: elecAllocations.length,
      approvedAllocations: elecAllocations.filter((a: any) => elecReqIdsApproved.has(String(a.requestId))).length,
      pendingRequestsCount: allElectionRequests.filter(
        (r: any) => r.status === 'PENDING_ADMIN_APPROVAL' || r.status === 'PARTIALLY_APPROVED'
      ).length,
      approvedRequestsCount: allElectionRequests.filter(
        (r: any) => r.status === 'APPROVED' || r.status === 'APPROVED_PENDING_SMS'
      ).length,
      rejectedRequestsCount: allElectionRequests.filter((r: any) => r.status === 'REJECTED').length,
      completedDistributionsCount: allElectionRequests.filter((r: any) => r.status === 'SMS_DISTRIBUTION_COMPLETED').length,
      distributedViaSmsCount: elecAllocations.filter((a: any) =>
        ['submitted', 'sent', 'delivered'].includes(String(a.smsStatus || '').toLowerCase())
      ).length,
      deliveredSmsCount: elecAllocations.filter((a: any) => a.smsStatus === 'delivered').length,
      failedSmsCount: elecAllocations.filter(
        (a: any) => a.smsStatus === 'failed' || a.smsStatus === 'rejected'
      ).length,
      pendingDlrSmsCount: elecAllocations.filter(
        (a: any) => a.smsStatus === 'pending' || a.smsStatus === 'submitted'
      ).length,
      unusedCardsCount: elecCards.filter((c: any) => c.status === 'UNUSED').length,
      usedCardsCount: elecCards.filter((c: any) => c.status === 'USED').length,
      revokedCardsCount: elecCards.filter((c: any) => c.status === 'REVOKED').length,
      pendingApprovalCardsCount: elecCards.filter((c: any) => c.status === 'PENDING_APPROVAL').length,
      totalSmsCost: smsLogs.reduce(
        (sum: number, l: any) => sum + (typeof l.charged === 'number' ? l.charged : 0),
        0
      ),
    };

    const smsConfig = getSmsConfigSummary();
    const officialSmsLink = resolveOfficialSmsLinkFromStore(memoryStore);

    return res.json({
      success: true,
      electionId,
      electionTitle: activeElection?.title || '',
      votingAuthMode: activeElection?.votingAuthMode || 'registered_voters',
      pendingRequestsCount,
      requests: enrichedRequests,
      allocations,
      smsLogs: smsLogs.slice(0, 500),
      reportSummary,
      smsEnvironment: {
        provider: smsConfig.provider,
        providerDisplayName: smsConfig.providerDisplayName,
        configured: smsConfig.configured,
        senderId: smsConfig.senderId,
        mode: smsConfig.mode,
        officialLink: officialSmsLink,
        defaultTemplate: DEFAULT_DELEGATE_CARD_SMS_TEMPLATE,
      },
    });
  });

  // Admin Edit / Correct Delegate Entry (Before Approval or Before Used)
  router.put('/admin/team-lead-scratch-requests/:id/allocations/:allocationId', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const session = requireAdminWriteAuth(req, res);
    if (!session) return;
    ensureArrays();

    const requestId = String(req.params.id || '').trim();
    const allocationId = String(req.params.allocationId || '').trim();
    const ipAddress =
      (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';

    const requestRec = memoryStore.teamLeadScratchCardRequests.find((r: any) => r.id === requestId);
    if (!requestRec) {
      return res.status(404).json({ success: false, message: 'Team Lead request not found.' });
    }
    const reqElection = resolveElectionRecord(memoryStore, requestRec.electionId);
    if (reqElection && !supportsTeamLeadScratchCardRequests(reqElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }
    if (requestRec.status === 'REJECTED') {
      return res.status(409).json({ success: false, message: 'Rejected requests cannot be modified.' });
    }

    const allocIdx = memoryStore.delegateScratchCardAllocations.findIndex(
      (a: any) => a.id === allocationId && a.requestId === requestId
    );
    if (allocIdx === -1) {
      return res.status(404).json({ success: false, message: 'Delegate allocation entry not found.' });
    }

    const alloc = memoryStore.delegateScratchCardAllocations[allocIdx];
    const cardIdx = memoryStore.scratchCards.findIndex((c: any) => c.id === alloc.cardId);
    const linkedCard = cardIdx >= 0 ? memoryStore.scratchCards[cardIdx] : null;
    if (linkedCard && (linkedCard.status === 'USED' || linkedCard.status === 'REVOKED')) {
      return res.status(409).json({
        success: false,
        message: `Cannot edit delegate details: linked card is already ${linkedCard.status}.`,
      });
    }

    const { fullName, phone, allowDuplicateException } = req.body || {};
    const nextName = String(fullName ?? alloc.delegateName).trim();
    const nextRawPhone = String(phone ?? alloc.phone).trim();
    const nextNormPhone = formatNigerianPhoneServer(nextRawPhone);

    if (!nextName || nextName.length < 2) {
      return res.status(400).json({ success: false, message: 'Delegate full name is required.' });
    }
    if (!isValidNigerianPhoneServer(nextNormPhone)) {
      return res.status(400).json({ success: false, message: 'Valid Nigerian mobile phone number required.' });
    }

    const allowDup = Boolean(allowDuplicateException || requestRec.allowDuplicatePhonesException);
    if (!allowDup && nextNormPhone !== alloc.normalizedPhone) {
      const conflict = memoryStore.delegateScratchCardAllocations.find((other: any) => {
        if (!other || other.id === alloc.id || other.electionId !== alloc.electionId) return false;
        const otherReq = memoryStore.teamLeadScratchCardRequests.find((r: any) => r.id === other.requestId);
        if (otherReq?.status === 'REJECTED') return false;
        const otherCard = memoryStore.scratchCards.find((c: any) => c.id === other.cardId);
        if (otherCard?.status === 'REVOKED') return false;
        return other.normalizedPhone === nextNormPhone;
      });
      if (conflict) {
        return res.status(409).json({
          success: false,
          message: `Phone number ${nextNormPhone} is already bound to "${conflict.delegateName}" in this election. Enable duplicate exception if authorized.`,
        });
      }
    }

    const beforeSnapshot = { delegateName: alloc.delegateName, phone: alloc.normalizedPhone };
    const nowIso = new Date().toISOString();
    const actorName = session.user?.name || 'Administrator';

    const updatedAlloc = {
      ...alloc,
      delegateName: nextName,
      phone: nextNormPhone,
      normalizedPhone: nextNormPhone,
      editedBy: actorName,
      editedAt: nowIso,
      updatedAt: nowIso,
    };

    memoryStore.delegateScratchCardAllocations[allocIdx] = updatedAlloc;
    await persistToSupabase('delegate_scratch_card_allocations', updatedAlloc.id, updatedAlloc);

    if (linkedCard && cardIdx >= 0) {
      const updatedCard = {
        ...linkedCard,
        assignedDelegateName: nextName,
        assignedPhone: nextNormPhone,
        normalizedPhone: nextNormPhone,
      };
      memoryStore.scratchCards[cardIdx] = updatedCard;
      await persistToSupabase('scratch_cards', updatedCard.id, updatedCard);
    }

    await recordAudit({
      actorName,
      actorRole: 'Admin',
      action: 'ADMIN_EDITED_SCRATCH_DELEGATE',
      details: `Edited delegate #${alloc.serialOrder} in request ${requestRec.requestReference}: Name "${beforeSnapshot.delegateName}" -> "${nextName}", Phone "${beforeSnapshot.phone}" -> "${nextNormPhone}".`,
      ipAddress,
    });

    broadcastDataChange('team_lead_scratch_request_updated', { requestId });
    return res.json({
      success: true,
      message: 'Delegate allocation updated.',
      allocation: updatedAlloc,
    });
  });

  // Approve Request (Full or Partial) -> Transition linked PENDING_APPROVAL cards to UNUSED (does NOT send SMS yet)
  router.post('/admin/team-lead-scratch-requests/:id/approve', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const session = requireAdminWriteAuth(req, res);
    if (!session) return;
    ensureArrays();

    const requestId = String(req.params.id || '').trim();
    const ipAddress =
      (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const {
      allowDuplicatePhonesException,
      selectedAllocationIds,
      rejectedAllocationIds,
      rejectionReason,
    } = req.body || {};

    const reqIdx = memoryStore.teamLeadScratchCardRequests.findIndex((r: any) => r.id === requestId);
    if (reqIdx === -1) {
      return res.status(404).json({ success: false, message: 'Team Lead scratch card request not found.' });
    }

    const requestRec = memoryStore.teamLeadScratchCardRequests[reqIdx];
    const reqElection = resolveElectionRecord(memoryStore, requestRec.electionId);
    if (reqElection && !supportsTeamLeadScratchCardRequests(reqElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }
    if (
      requestRec.status !== 'PENDING_ADMIN_APPROVAL' &&
      requestRec.status !== 'PARTIALLY_APPROVED'
    ) {
      return res.status(409).json({
        success: false,
        message: `Request ${requestRec.requestReference} is already ${requestRec.status}.`,
      });
    }

    const allocs = memoryStore.delegateScratchCardAllocations.filter(
      (a: any) => a && a.requestId === requestId
    );
    if (allocs.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No delegate allocation entries found under this request.',
      });
    }

    const hasPartialSelection = Array.isArray(selectedAllocationIds);
    const selectedSet = new Set(
      hasPartialSelection ? selectedAllocationIds.map((id: any) => String(id)) : []
    );
    const rejectedSet = new Set(
      Array.isArray(rejectedAllocationIds) ? rejectedAllocationIds.map((id: any) => String(id)) : []
    );

    if (hasPartialSelection && selectedSet.size === 0 && rejectedSet.size === 0) {
      return res.status(400).json({
        success: false,
        message: 'Select at least one delegate entry to approve.',
      });
    }

    const nowIso = new Date().toISOString();
    const actorName = session.user?.name || 'Super Administrator';
    const partialRejectReason = String(rejectionReason || 'Excluded during partial approval').trim();

    const updatedCards: any[] = [];
    const updatedAllocs: any[] = [];

    for (let i = 0; i < memoryStore.delegateScratchCardAllocations.length; i++) {
      const alloc = memoryStore.delegateScratchCardAllocations[i];
      if (!alloc || alloc.requestId !== requestId) continue;

      const cardIdx = memoryStore.scratchCards.findIndex((c: any) => c && c.id === alloc.cardId);
      const card = cardIdx >= 0 ? memoryStore.scratchCards[cardIdx] : null;
      const currentApproval =
        alloc.approvalStatus ||
        (card?.status === 'UNUSED' || card?.status === 'USED'
          ? 'approved'
          : card?.status === 'REVOKED'
          ? 'rejected'
          : 'pending');

      const shouldApprove = hasPartialSelection
        ? selectedSet.has(String(alloc.id))
        : currentApproval === 'pending';
      const shouldReject = rejectedSet.has(String(alloc.id)) && !shouldApprove;

      if (shouldApprove && currentApproval === 'pending') {
        if (card && cardIdx >= 0 && card.status === 'PENDING_APPROVAL') {
          const nextCard = {
            ...card,
            status: 'UNUSED',
            credentialType: card.credentialType || 'PHONE_LINKED_SCRATCH_CARD',
            activatedAt: nowIso,
            approvedBy: actorName,
          };
          memoryStore.scratchCards[cardIdx] = nextCard;
          updatedCards.push(nextCard);
        }
        const nextAlloc = {
          ...alloc,
          approvalStatus: 'approved',
          rejectionReason: null,
          credentialType: alloc.credentialType || 'PHONE_LINKED_SCRATCH_CARD',
          updatedAt: nowIso,
        };
        memoryStore.delegateScratchCardAllocations[i] = nextAlloc;
        updatedAllocs.push(nextAlloc);
      } else if (shouldReject && currentApproval === 'pending') {
        if (card && cardIdx >= 0 && card.status !== 'USED' && card.status !== 'REVOKED') {
          const nextCard = {
            ...card,
            status: 'REVOKED',
            revokedAt: nowIso,
            revokedBy: actorName,
            revokeReason: partialRejectReason,
          };
          memoryStore.scratchCards[cardIdx] = nextCard;
          updatedCards.push(nextCard);
        }
        const nextAlloc = {
          ...alloc,
          approvalStatus: 'rejected',
          rejectionReason: partialRejectReason,
          updatedAt: nowIso,
        };
        memoryStore.delegateScratchCardAllocations[i] = nextAlloc;
        updatedAllocs.push(nextAlloc);
      }
    }

    const updatedStats = computeRequestStats(requestId, memoryStore, true);
    const nextRequestStatus =
      updatedStats.pendingAllocationsCount > 0 && updatedStats.approvedAllocationsCount > 0
        ? 'PARTIALLY_APPROVED'
        : updatedStats.approvedAllocationsCount > 0
        ? 'APPROVED_PENDING_SMS'
        : 'REJECTED';

    const updatedRequest = {
      ...requestRec,
      status: nextRequestStatus,
      distributionStatus: updatedStats.approvedAllocationsCount > 0 ? 'pending_sms' : 'none',
      allowDuplicatePhonesException: Boolean(allowDuplicatePhonesException ?? requestRec.allowDuplicatePhonesException),
      approvedAt: requestRec.approvedAt || nowIso,
      approvedBy: actorName,
      updatedAt: nowIso,
    };

    memoryStore.teamLeadScratchCardRequests[reqIdx] = updatedRequest;

    await Promise.all([
      persistToSupabase('team_lead_scratch_card_requests', updatedRequest.id, updatedRequest),
      updatedCards.length > 0 ? persistBatchToSupabase('scratch_cards', updatedCards) : Promise.resolve(true),
      updatedAllocs.length > 0
        ? persistBatchToSupabase('delegate_scratch_card_allocations', updatedAllocs)
        : Promise.resolve(true),
    ]);

    await recordAudit({
      actorName,
      actorRole: 'Super Admin',
      action:
        nextRequestStatus === 'PARTIALLY_APPROVED'
          ? 'TEAM_LEAD_SCRATCH_REQUEST_PARTIALLY_APPROVED'
          : 'TEAM_LEAD_SCRATCH_REQUEST_APPROVED',
      details: `${nextRequestStatus === 'PARTIALLY_APPROVED' ? 'Partially approved' : 'Approved'} Team Lead scratch card request ${updatedRequest.requestReference} (${updatedRequest.teamLeadName}, ${updatedRequest.community}). ${updatedStats.approvedAllocationsCount} approved (UNUSED), ${updatedStats.pendingAllocationsCount} pending, ${updatedStats.rejectedAllocationsCount} rejected. Ready for explicit SMS distribution.`,
      ipAddress,
    });

    broadcastDataChange('team_lead_scratch_request_updated', { requestId, status: nextRequestStatus });
    broadcastDataChange('scratch_card_updated', { electionId: updatedRequest.electionId });

    return res.json({
      success: true,
      approvalStateLabel: 'SCRATCH CARD APPROVED – READY FOR SMS DISTRIBUTION',
      message:
        nextRequestStatus === 'PARTIALLY_APPROVED'
          ? `Partially approved ${updatedRequest.requestReference}: ${updatedStats.approvedAllocationsCount} card(s) UNUSED and ready for SMS distribution (${updatedStats.pendingAllocationsCount} pending).`
          : `SCRATCH CARD APPROVED – READY FOR SMS DISTRIBUTION. ${updatedStats.approvedAllocationsCount} scratch card(s) activated to UNUSED.`,
      request: {
        ...updatedRequest,
        stats: updatedStats,
      },
    });
  });

  // Reject Request -> Requires mandatory reason & revokes linked cards
  router.post('/admin/team-lead-scratch-requests/:id/reject', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const session = requireAdminWriteAuth(req, res);
    if (!session) return;
    ensureArrays();

    const requestId = String(req.params.id || '').trim();
    const reason = String(req.body?.reason || '').trim();
    const ipAddress =
      (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';

    if (!reason || reason.length < 3) {
      return res.status(400).json({
        success: false,
        message: 'A clear rejection reason is required when rejecting a Team Lead request.',
      });
    }

    const reqIdx = memoryStore.teamLeadScratchCardRequests.findIndex((r: any) => r.id === requestId);
    if (reqIdx === -1) {
      return res.status(404).json({ success: false, message: 'Team Lead scratch card request not found.' });
    }

    const requestRec = memoryStore.teamLeadScratchCardRequests[reqIdx];
    const reqElection = resolveElectionRecord(memoryStore, requestRec.electionId);
    if (reqElection && !supportsTeamLeadScratchCardRequests(reqElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }
    if (requestRec.status === 'REJECTED') {
      return res.status(409).json({ success: false, message: 'This request is already rejected.' });
    }

    const hasUsedCards = memoryStore.scratchCards.some(
      (c: any) => c && c.requestId === requestId && c.status === 'USED'
    );
    if (hasUsedCards) {
      return res.status(409).json({
        success: false,
        message: 'Cannot reject this request because one or more cards have already been used to vote.',
      });
    }

    const nowIso = new Date().toISOString();
    const actorName = session.user?.name || 'Super Administrator';

    const updatedCards: any[] = [];
    for (let i = 0; i < memoryStore.scratchCards.length; i++) {
      const c = memoryStore.scratchCards[i];
      if (c && c.requestId === requestId && c.status !== 'REVOKED' && c.status !== 'USED') {
        const nextCard = {
          ...c,
          status: 'REVOKED',
          revokedAt: nowIso,
          revokedBy: actorName,
          revokeReason: `Request rejected: ${reason}`,
        };
        memoryStore.scratchCards[i] = nextCard;
        updatedCards.push(nextCard);
      }
    }

    const updatedRequest = {
      ...requestRec,
      status: 'REJECTED',
      rejectedAt: nowIso,
      rejectedBy: actorName,
      rejectionReason: reason,
      updatedAt: nowIso,
    };
    memoryStore.teamLeadScratchCardRequests[reqIdx] = updatedRequest;

    await Promise.all([
      persistToSupabase('team_lead_scratch_card_requests', updatedRequest.id, updatedRequest),
      updatedCards.length > 0 ? persistBatchToSupabase('scratch_cards', updatedCards) : Promise.resolve(true),
    ]);

    await recordAudit({
      actorName,
      actorRole: 'Super Admin',
      action: 'TEAM_LEAD_SCRATCH_REQUEST_REJECTED',
      details: `Rejected request ${updatedRequest.requestReference} (${updatedRequest.teamLeadName}). Reason: ${reason}. Revoked ${updatedCards.length} linked card(s).`,
      ipAddress,
    });

    broadcastDataChange('team_lead_scratch_request_updated', { requestId, status: 'REJECTED' });
    broadcastDataChange('scratch_card_revoked', { electionId: updatedRequest.electionId });

    return res.json({
      success: true,
      message: `Request ${updatedRequest.requestReference} rejected and ${updatedCards.length} card(s) permanently revoked.`,
      request: {
        ...updatedRequest,
        stats: computeRequestStats(requestId, memoryStore, true),
      },
    });
  });

  // Admin-Only Decrypted Print / View Allocation Details List
  router.get('/admin/team-lead-scratch-requests/:id/print-list', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const session = requireAdminReadAuth(req, res);
    if (!session) return;
    ensureArrays();

    const requestId = String(req.params.id || '').trim();
    const requestRec = memoryStore.teamLeadScratchCardRequests.find((r: any) => r.id === requestId);
    if (!requestRec) {
      return res.status(404).json({ success: false, message: 'Team Lead scratch card request not found.' });
    }

    if (requestRec.status === 'PENDING_ADMIN_APPROVAL' || requestRec.status === 'REJECTED') {
      return res.status(403).json({
        success: false,
        message: 'Card codes can only be printed or viewed after administrator approval.',
      });
    }

    const aesKey = await resolveScratchCardEncryptionKey(memoryStore);
    const cardMap = new Map<string, any>();
    for (const c of memoryStore.scratchCards) {
      if (c && c.requestId === requestId) cardMap.set(String(c.id), c);
    }

    const allocs = memoryStore.delegateScratchCardAllocations
      .filter((a: any) => a && a.requestId === requestId)
      .sort((a: any, b: any) => Number(a.serialOrder || 0) - Number(b.serialOrder || 0));

    const items = allocs.map((a: any) => {
      const card = a.cardId ? cardMap.get(String(a.cardId)) : null;
      const decryptedSerial = card?.serialEncrypted
        ? decryptScratchCardSerial(card.serialEncrypted, aesKey)
        : null;
      return {
        serialOrder: a.serialOrder,
        allocationId: a.id,
        delegateName: a.delegateName,
        phone: a.phone,
        normalizedPhone: a.normalizedPhone,
        cardId: a.cardId,
        serialNumber: decryptedSerial || card?.maskedSerial || 'UNAVAILABLE',
        maskedSerial: card?.maskedSerial || 'GVOX••••••',
        cardStatus: card?.status || 'UNKNOWN',
        smsStatus: a.smsStatus || 'not_sent',
        activatedAt: card?.activatedAt || null,
        usedAt: card?.usedAt || null,
      };
    });

    await recordAudit({
      actorName: session.user?.name || 'Administrator',
      actorRole: 'Admin',
      action: 'ADMIN_VIEWED_SCRATCH_CARD_PRINT_LIST',
      details: `Authorized Administrator accessed printable delegate scratch card code list for ${requestRec.requestReference} (${items.length} entries).`,
      ipAddress: (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1',
    });

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      request: requestRec,
      items,
    });
  });

  // Revoke an UNUSED card & issue a single fresh unique replacement card bound to the same delegate/phone
  router.post('/admin/scratch-cards/:cardId/replace', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const session = requireAdminWriteAuth(req, res);
    if (!session) return;
    ensureArrays();

    const cardId = String(req.params.cardId || '').trim();
    const reason = String(req.body?.reason || 'Replaced by Administrator').trim();
    const ipAddress =
      (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';

    const cardIdx = memoryStore.scratchCards.findIndex((c: any) => c && c.id === cardId);
    if (cardIdx === -1) {
      return res.status(404).json({ success: false, message: 'Scratch card not found.' });
    }

    const oldCard = memoryStore.scratchCards[cardIdx];
    const cardElection = resolveElectionRecord(memoryStore, oldCard.electionId);
    if (cardElection && !supportsTeamLeadScratchCardRequests(cardElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }
    if (oldCard.status !== 'UNUSED') {
      return res.status(409).json({
        success: false,
        message: `Only UNUSED cards can be replaced. Current status is ${oldCard.status}.`,
      });
    }

    if (!oldCard.allocationId || !oldCard.requestId) {
      return res.status(400).json({
        success: false,
        message: 'Only delegate-allocated cards can use delegate replacement.',
      });
    }

    const allocIdx = memoryStore.delegateScratchCardAllocations.findIndex(
      (a: any) => a && a.id === oldCard.allocationId
    );
    if (allocIdx === -1) {
      return res.status(404).json({ success: false, message: 'Linked delegate allocation not found.' });
    }

    const hmacSecret = await resolveScratchCardHmacSecret(memoryStore);
    const aesKey = await resolveScratchCardEncryptionKey(memoryStore);
    const usedHashes = new Set<string>(
      memoryStore.scratchCards.map((c: any) => String(c?.serialHash || '')).filter(Boolean)
    );

    const nowIso = new Date().toISOString();
    const actorName = session.user?.name || 'Administrator';
    const { serialNumber, serialHash, maskedSerial } = generateUniqueScratchSerialWithSet(
      usedHashes,
      hmacSecret
    );
    const serialEncrypted = encryptScratchCardSerial(serialNumber, aesKey);
    const newCardId = `sc-rep-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

    const revokedOld = {
      ...oldCard,
      status: 'REVOKED',
      revokedAt: nowIso,
      revokedBy: actorName,
      revokeReason: reason,
    };

    const replacementCard = {
      id: newCardId,
      electionId: oldCard.electionId,
      batchId: oldCard.batchId,
      requestId: oldCard.requestId,
      allocationId: oldCard.allocationId,
      teamLeadId: oldCard.teamLeadId,
      teamLeadName: oldCard.teamLeadName,
      assignedDelegateName: oldCard.assignedDelegateName,
      assignedPhone: oldCard.assignedPhone,
      normalizedPhone: oldCard.normalizedPhone,
      credentialType: oldCard.credentialType || 'PHONE_LINKED_SCRATCH_CARD',
      serialHash,
      serialEncrypted,
      maskedSerial,
      status: 'UNUSED',
      createdAt: nowIso,
      activatedAt: nowIso,
      approvedBy: actorName,
      replacedFromCardId: oldCard.id,
      usedAt: null,
      revokedAt: null,
      revokedBy: null,
      revokeReason: null,
    };

    const updatedAlloc = {
      ...memoryStore.delegateScratchCardAllocations[allocIdx],
      cardId: newCardId,
      approvalStatus: 'approved',
      credentialType: 'PHONE_LINKED_SCRATCH_CARD',
      smsStatus: 'not_sent',
      lastSmsError: null,
      updatedAt: nowIso,
    };

    memoryStore.scratchCards[cardIdx] = revokedOld;
    memoryStore.scratchCards.unshift(replacementCard);
    memoryStore.delegateScratchCardAllocations[allocIdx] = updatedAlloc;

    await Promise.all([
      persistToSupabase('scratch_cards', revokedOld.id, revokedOld),
      persistToSupabase('scratch_cards', replacementCard.id, replacementCard),
      persistToSupabase('delegate_scratch_card_allocations', updatedAlloc.id, updatedAlloc),
    ]);

    await recordAudit({
      actorName,
      actorRole: 'Admin',
      action: 'ADMIN_REPLACED_DELEGATE_SCRATCH_CARD',
      details: `Revoked ${oldCard.maskedSerial} for delegate "${updatedAlloc.delegateName}" and issued replacement card ${maskedSerial}. Reason: ${reason}.`,
      ipAddress,
    });

    broadcastDataChange('team_lead_scratch_request_updated', { requestId: oldCard.requestId });
    broadcastDataChange('scratch_card_updated', { electionId: oldCard.electionId });

    return res.json({
      success: true,
      message: `Previous card ${oldCard.maskedSerial} revoked and replacement card ${maskedSerial} assigned to ${updatedAlloc.delegateName}.`,
      allocation: sanitizeAllocationForAdmin(updatedAlloc, new Map([[newCardId, replacementCard]])),
    });
  });

  // Preview SMS 1-page validation before sending bulk delegate card codes
  router.post('/admin/team-lead-scratch-requests/:id/preview-sms', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const session = requireAdminReadAuth(req, res);
    if (!session) return;
    ensureArrays();

    const requestId = String(req.params.id || '').trim();
    const requestRec = memoryStore.teamLeadScratchCardRequests.find((r: any) => r.id === requestId);
    if (!requestRec) {
      return res.status(404).json({ success: false, message: 'Team Lead request not found.' });
    }
    const reqElection = resolveElectionRecord(memoryStore, requestRec.electionId);
    if (reqElection && !supportsTeamLeadScratchCardRequests(reqElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }

    const electionLabel = String(req.body?.electionDisplayName || requestRec.electionTitle || 'Election').trim();
    const customTemplate = String(req.body?.customTemplate || '').trim() || DEFAULT_DELEGATE_CARD_SMS_TEMPLATE;
    const onlyFailed = Boolean(req.body?.onlyFailed);

    const aesKey = await resolveScratchCardEncryptionKey(memoryStore);
    const cardMap = new Map<string, any>();
    for (const c of memoryStore.scratchCards) {
      if (c && c.requestId === requestId) cardMap.set(String(c.id), c);
    }

    const targets = memoryStore.delegateScratchCardAllocations.filter((a: any) => {
      if (!a || a.requestId !== requestId) return false;
      const card = cardMap.get(String(a.cardId));
      if (!card || card.status !== 'UNUSED') return false;
      if (onlyFailed) {
        return a.smsStatus === 'failed' || a.smsStatus === 'rejected';
      }
      return !a.smsStatus || a.smsStatus === 'not_sent' || a.smsStatus === 'failed' || a.smsStatus === 'rejected';
    });

    const officialLink = resolveOfficialSmsLinkFromStore(memoryStore);
    let validCount = 0;
    let blockedCount = 0;
    const blockedRecipients: any[] = [];
    let sampleMessage = '';
    let maxUnitsObserved = 0;

    for (const alloc of targets) {
      const card = cardMap.get(String(alloc.cardId));
      const realCode = card?.serialEncrypted
        ? decryptScratchCardSerial(card.serialEncrypted, aesKey) || 'GVOX0000XXXX'
        : 'GVOX0000XXXX';
      const rawBody = buildDelegateSmsBody({
        template: customTemplate,
        delegateName: alloc.delegateName,
        electionName: electionLabel,
        cardCode: realCode,
      });
      const check = prepareAndValidateOnePageSmsServer(rawBody, officialLink);
      if (!sampleMessage) {
        sampleMessage = buildDelegateSmsBody({
          template: customTemplate,
          delegateName: alloc.delegateName,
          electionName: electionLabel,
          cardCode: card?.maskedSerial || 'GVOX••••XX',
        }) + ` ${officialLink}`;
      }
      maxUnitsObserved = Math.max(maxUnitsObserved, check.segments.septetOrUnitCount);
      if (check.valid) {
        validCount += 1;
      } else {
        blockedCount += 1;
        if (blockedRecipients.length < 30) {
          blockedRecipients.push({
            serialOrder: alloc.serialOrder,
            delegateName: alloc.delegateName,
            phone: alloc.normalizedPhone,
            lengthUnits: check.segments.septetOrUnitCount,
            maxUnits: check.segments.maxCharsFirstSegment,
            segments: check.segments.segmentsPerRecipient,
            encoding: check.segments.encoding,
          });
        }
      }
    }

    return res.json({
      success: true,
      totalRecipients: targets.length,
      validCount,
      blockedCount,
      allValid: targets.length > 0 && blockedCount === 0,
      maxUnitsObserved,
      officialLink,
      sampleMessage,
      errorMessage: blockedCount > 0 ? ONE_PAGE_SMS_LIMIT_ERROR : undefined,
      blockedRecipients,
    });
  });

  // Shared helper for initial send and retry-only-failed
  async function executeControlledDelegateSmsDispatch(params: {
    req: express.Request;
    res: express.Response;
    onlyFailed: boolean;
  }) {
    const { req, res, onlyFailed } = params;
    await ensureDatabaseHydrated().catch(() => false);
    const session = requireAdminWriteAuth(req, res);
    if (!session) return;
    ensureArrays();

    const requestId = String(req.params.id || '').trim();
    const ipAddress =
      (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
    const actorName = session.user?.name || 'Super Administrator';

    if (activeDistributionLocks.has(requestId)) {
      return res.status(409).json({
        success: false,
        message: 'SMS distribution is already running for this request. Please wait for it to finish.',
      });
    }

    const reqIdx = memoryStore.teamLeadScratchCardRequests.findIndex((r: any) => r.id === requestId);
    if (reqIdx === -1) {
      return res.status(404).json({ success: false, message: 'Team Lead scratch card request not found.' });
    }

    const requestRec = memoryStore.teamLeadScratchCardRequests[reqIdx];
    const reqElection = resolveElectionRecord(memoryStore, requestRec.electionId);
    if (reqElection && !supportsTeamLeadScratchCardRequests(reqElection.votingAuthMode)) {
      return res.status(403).json({
        success: false,
        code: 'INACTIVE_REGISTRATION_WORKFLOW',
        error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
      });
    }
    if (requestRec.status === 'PENDING_ADMIN_APPROVAL') {
      return res.status(403).json({
        success: false,
        message: 'This request must be APPROVED by an administrator before scratch card SMS codes can be sent.',
      });
    }
    if (requestRec.status === 'REJECTED') {
      return res.status(403).json({
        success: false,
        message: 'Rejected requests cannot send scratch card SMS messages.',
      });
    }

    const electionLabel = String(
      req.body?.electionDisplayName || requestRec.electionTitle || 'Election'
    ).trim();
    const customTemplate =
      String(req.body?.customTemplate || '').trim() || DEFAULT_DELEGATE_CARD_SMS_TEMPLATE;
    const officialLink = resolveOfficialSmsLinkFromStore(memoryStore);

    const cardMap = new Map<string, any>();
    for (const c of memoryStore.scratchCards) {
      if (c && c.requestId === requestId) cardMap.set(String(c.id), c);
    }

    const targets = memoryStore.delegateScratchCardAllocations.filter((a: any) => {
      if (!a || a.requestId !== requestId) return false;
      const card = cardMap.get(String(a.cardId));
      if (!card || card.status !== 'UNUSED') return false;
      if (onlyFailed) {
        return a.smsStatus === 'failed' || a.smsStatus === 'rejected';
      }
      return (
        !a.smsStatus ||
        a.smsStatus === 'not_sent' ||
        a.smsStatus === 'failed' ||
        a.smsStatus === 'rejected'
      );
    });

    if (targets.length === 0) {
      return res.status(400).json({
        success: false,
        message: onlyFailed
          ? 'No failed or rejected UNUSED delegate SMS entries require retrying.'
          : 'All eligible UNUSED delegate cards in this request have already been dispatched.',
      });
    }

    const aesKey = await resolveScratchCardEncryptionKey(memoryStore);
    const preparedMessages: Array<{
      alloc: any;
      card: any;
      finalMessage: string;
    }> = [];
    const blockedRecipients: any[] = [];

    // Strict One-Page Validation Pass across EVERY recipient BEFORE submitting any SMS
    for (const alloc of targets) {
      const card = cardMap.get(String(alloc.cardId));
      const realCode = card?.serialEncrypted
        ? decryptScratchCardSerial(card.serialEncrypted, aesKey)
        : null;
      if (!realCode) {
        return res.status(500).json({
          success: false,
          message: `Unable to decrypt bound card code for delegate ${alloc.delegateName}.`,
        });
      }

      const rawBody = buildDelegateSmsBody({
        template: customTemplate,
        delegateName: alloc.delegateName,
        electionName: electionLabel,
        cardCode: realCode,
      });

      const onePageCheck = prepareAndValidateOnePageSmsServer(rawBody, officialLink);
      if (!onePageCheck.valid) {
        blockedRecipients.push({
          serialOrder: alloc.serialOrder,
          delegateName: alloc.delegateName,
          phone: alloc.normalizedPhone,
          lengthUnits: onePageCheck.segments.septetOrUnitCount,
          maxUnits: onePageCheck.segments.maxCharsFirstSegment,
          segments: onePageCheck.segments.segmentsPerRecipient,
          encoding: onePageCheck.segments.encoding,
        });
      } else {
        preparedMessages.push({
          alloc,
          card,
          finalMessage: onePageCheck.finalMessage,
        });
      }
    }

    if (blockedRecipients.length > 0) {
      return res.status(400).json({
        success: false,
        code: 'ONE_PAGE_SMS_LIMIT_EXCEEDED',
        message: ONE_PAGE_SMS_LIMIT_ERROR,
        totalRecipients: targets.length,
        validCount: preparedMessages.length,
        blockedCount: blockedRecipients.length,
        blockedRecipients: blockedRecipients.slice(0, 50),
      });
    }

    activeDistributionLocks.add(requestId);
    try {
      const nowStart = new Date().toISOString();
      memoryStore.teamLeadScratchCardRequests[reqIdx] = {
        ...requestRec,
        distributionStartedAt: requestRec.distributionStartedAt || nowStart,
        lastDistributionBy: actorName,
        updatedAt: nowStart,
      };

      let sentCount = 0;
      let deliveredCount = 0;
      let failedCount = 0;
      let totalCostRun = 0;
      const updatedAllocs: any[] = [];
      const savedLogs: any[] = [];

      for (const item of preparedMessages) {
        const { alloc, card, finalMessage } = item;
        const attemptNum = Number(alloc.smsAttempts || 0) + 1;
        const attemptRef = `sc-alloc-${alloc.id}-att-${attemptNum}`;
        const sendTime = new Date().toISOString();

        const providerRes = await dispatchSmsViaGateway(
          {
            to: alloc.normalizedPhone,
            message: finalMessage,
            channel: 'generic',
            referenceId: attemptRef,
          },
          {
            recipientName: alloc.delegateName,
            messageType: onlyFailed ? 'scratch_card_retry' : 'scratch_card_allocation',
          }
        );

        const nextDeliveryStatus = providerRes.success
          ? providerRes.status === 'delivered'
            ? 'delivered'
            : providerRes.status === 'sent'
            ? 'sent'
            : 'submitted'
          : providerRes.status === 'rejected'
          ? 'rejected'
          : 'failed';

        const chargedAmount = typeof providerRes.charged === 'number' ? providerRes.charged : 0;
        totalCostRun += chargedAmount;

        if (providerRes.success) {
          sentCount += 1;
          if (nextDeliveryStatus === 'delivered') deliveredCount += 1;
        } else {
          failedCount += 1;
        }

        // Update or create SMS log
        const existingLogIdx = memoryStore.scratchCardSmsLogs.findIndex(
          (l: any) => l && l.allocationId === alloc.id && l.cardId === card.id
        );
        const existingLog = existingLogIdx >= 0 ? memoryStore.scratchCardSmsLogs[existingLogIdx] : null;
        const retryHistory = Array.isArray(existingLog?.retryHistory)
          ? [...existingLog.retryHistory]
          : [];
        retryHistory.push({
          attempt: attemptNum,
          timestamp: sendTime,
          status: nextDeliveryStatus,
          providerMessageId: providerRes.providerMessageId || null,
          error: providerRes.errorMessage || null,
        });

        const logRecord = {
          id: existingLog?.id || `scsms-${Date.now()}-${alloc.serialOrder}-${crypto.randomBytes(3).toString('hex')}`,
          cardId: card.id,
          allocationId: alloc.id,
          requestId,
          electionId: requestRec.electionId,
          recipientName: alloc.delegateName,
          recipientPhone: alloc.normalizedPhone,
          provider: providerRes.provider,
          providerMessageId: providerRes.providerMessageId || existingLog?.providerMessageId || null,
          providerBatchId: providerRes.providerBatchId ?? existingLog?.providerBatchId ?? null,
          submissionStatus: providerRes.success ? 'submitted' : 'failed',
          deliveryStatus: nextDeliveryStatus,
          charged: chargedAmount > 0 ? chargedAmount : existingLog?.charged ?? 0,
          sentAt: sendTime,
          deliveryConfirmedAt: nextDeliveryStatus === 'delivered' ? sendTime : existingLog?.deliveryConfirmedAt || null,
          errorDescription: providerRes.success ? null : providerRes.errorMessage || 'SMS dispatch failed',
          providerResponseRaw: providerRes.providerResponseRaw || null,
          retryHistory,
          updatedAt: sendTime,
        };

        if (existingLogIdx >= 0) {
          memoryStore.scratchCardSmsLogs[existingLogIdx] = logRecord;
        } else {
          memoryStore.scratchCardSmsLogs.unshift(logRecord);
        }
        savedLogs.push(logRecord);

        const globalAllocIdx = memoryStore.delegateScratchCardAllocations.findIndex(
          (a: any) => a && a.id === alloc.id
        );
        const nextAlloc = {
          ...alloc,
          smsStatus: nextDeliveryStatus,
          smsAttempts: attemptNum,
          lastSmsSentAt: sendTime,
          lastSmsDeliveredAt: nextDeliveryStatus === 'delivered' ? sendTime : alloc.lastSmsDeliveredAt || null,
          lastSmsError: providerRes.success ? null : providerRes.errorMessage || 'Dispatch failed',
          smsCost: Number(alloc.smsCost || 0) + chargedAmount,
          updatedAt: sendTime,
        };
        if (globalAllocIdx >= 0) {
          memoryStore.delegateScratchCardAllocations[globalAllocIdx] = nextAlloc;
        }
        updatedAllocs.push(nextAlloc);
      }

      const endTime = new Date().toISOString();
      const updatedStats = computeRequestStats(requestId, memoryStore, true);
      const nextRequestStatus =
        updatedStats.pendingAllocationsCount > 0
          ? 'PARTIALLY_APPROVED'
          : updatedStats.smsNotSent === 0 && updatedStats.smsFailed === 0
          ? 'SMS_DISTRIBUTION_COMPLETED'
          : updatedStats.smsNotSent === 0
          ? 'SMS_DISTRIBUTION_COMPLETED'
          : 'APPROVED_PENDING_SMS';
      const nextDistStatus =
        updatedStats.smsNotSent === 0 && updatedStats.pendingAllocationsCount === 0
          ? 'completed'
          : updatedStats.smsSent > 0
          ? 'partial'
          : 'pending_sms';

      const finalRequestRec = {
        ...memoryStore.teamLeadScratchCardRequests[reqIdx],
        status: nextRequestStatus,
        distributionStatus: nextDistStatus,
        distributionCompletedAt:
          nextRequestStatus === 'SMS_DISTRIBUTION_COMPLETED'
            ? endTime
            : memoryStore.teamLeadScratchCardRequests[reqIdx].distributionCompletedAt || null,
        totalSmsCost: updatedStats.totalSmsCost,
        updatedAt: endTime,
      };
      memoryStore.teamLeadScratchCardRequests[reqIdx] = finalRequestRec;

      await Promise.all([
        persistToSupabase('team_lead_scratch_card_requests', finalRequestRec.id, finalRequestRec),
        persistBatchToSupabase('delegate_scratch_card_allocations', updatedAllocs),
        persistBatchToSupabase('scratch_card_sms_logs', savedLogs),
      ]);

      await recordAudit({
        actorName,
        actorRole: 'Super Admin',
        action: onlyFailed
          ? 'ADMIN_RETRIED_SCRATCH_CARD_SMS'
          : 'ADMIN_SENT_SCRATCH_CARD_BULK_SMS',
        details: `${onlyFailed ? 'Retried failed' : 'Dispatched'} individual G-VOX scratch card SMS messages for request ${finalRequestRec.requestReference}: ${sentCount} accepted/sent, ${deliveredCount} confirmed delivered, ${failedCount} failed (cost this run: ${totalCostRun}).`,
        ipAddress,
      });

      broadcastDataChange('team_lead_scratch_request_updated', {
        requestId,
        status: nextRequestStatus,
      });

      return res.json({
        success: true,
        message: `Processed ${preparedMessages.length} delegate SMS notification(s): ${sentCount} submitted/sent, ${failedCount} failed.`,
        sentCount,
        deliveredCount,
        failedCount,
        totalCostRun,
        request: {
          ...finalRequestRec,
          stats: updatedStats,
        },
      });
    } finally {
      activeDistributionLocks.delete(requestId);
    }
  }

  router.post('/admin/team-lead-scratch-requests/:id/send-sms', (req, res) =>
    executeControlledDelegateSmsDispatch({ req, res, onlyFailed: false })
  );

  router.post('/admin/team-lead-scratch-requests/:id/retry-sms', (req, res) =>
    executeControlledDelegateSmsDispatch({ req, res, onlyFailed: true })
  );

  // Refresh SMSLive247 DLR delivery status for submitted/pending logs on a request
  router.post('/admin/team-lead-scratch-requests/:id/refresh-dlr', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const session = requireAdminReadAuth(req, res);
    if (!session) return;
    ensureArrays();

    const requestId = String(req.params.id || '').trim();
    const requestRec = memoryStore.teamLeadScratchCardRequests.find((r: any) => r.id === requestId);
    if (!requestRec) {
      return res.status(404).json({ success: false, message: 'Team Lead request not found.' });
    }

    const pendingLogs = memoryStore.scratchCardSmsLogs.filter(
      (l: any) =>
        l &&
        l.requestId === requestId &&
        l.providerMessageId &&
        l.provider === 'smslive247' &&
        ['submitted', 'pending', 'sent'].includes(String(l.deliveryStatus || '').toLowerCase())
    );

    let updatedCount = 0;
    const touchedLogs: any[] = [];
    const touchedAllocs: any[] = [];

    for (const log of pendingLogs.slice(0, 100)) {
      const statusRes = await fetchSmsLive247MessageStatus(String(log.providerMessageId));
      if (!statusRes.found) continue;

      const nowIso = new Date().toISOString();
      const logIdx = memoryStore.scratchCardSmsLogs.findIndex((x: any) => x.id === log.id);
      if (logIdx >= 0) {
        const nextLog = {
          ...log,
          deliveryStatus: statusRes.mappedStatus,
          charged: typeof statusRes.charged === 'number' ? statusRes.charged : log.charged,
          deliveryConfirmedAt:
            statusRes.mappedStatus === 'delivered' ? nowIso : log.deliveryConfirmedAt || null,
          errorDescription: statusRes.errorDescription || log.errorDescription || null,
          providerResponseRaw: statusRes.rawResponse || log.providerResponseRaw || null,
          updatedAt: nowIso,
        };
        memoryStore.scratchCardSmsLogs[logIdx] = nextLog;
        touchedLogs.push(nextLog);
      }

      const allocIdx = memoryStore.delegateScratchCardAllocations.findIndex(
        (a: any) => a.id === log.allocationId
      );
      if (allocIdx >= 0) {
        const alloc = memoryStore.delegateScratchCardAllocations[allocIdx];
        const nextAlloc = {
          ...alloc,
          smsStatus: statusRes.mappedStatus,
          lastSmsDeliveredAt:
            statusRes.mappedStatus === 'delivered' ? nowIso : alloc.lastSmsDeliveredAt || null,
          lastSmsError: statusRes.errorDescription || alloc.lastSmsError || null,
          updatedAt: nowIso,
        };
        memoryStore.delegateScratchCardAllocations[allocIdx] = nextAlloc;
        touchedAllocs.push(nextAlloc);
      }

      updatedCount += 1;
    }

    if (touchedLogs.length > 0) {
      await persistBatchToSupabase('scratch_card_sms_logs', touchedLogs);
    }
    if (touchedAllocs.length > 0) {
      await persistBatchToSupabase('delegate_scratch_card_allocations', touchedAllocs);
    }

    return res.json({
      success: true,
      checkedCount: pendingLogs.length,
      updatedCount,
      stats: computeRequestStats(requestId, memoryStore, true),
    });
  });

  return router;
}
