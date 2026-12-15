import express from 'express';
import crypto from 'crypto';
import { persistToSupabase, persistBatchToSupabase } from './db.js';
import {
  calculateSmsSegmentsServer,
  getSmsConfigSummary,
  normalizeNigerianProviderPhone,
} from './smsService.js';
import {
  buildOfficialVoterCredentialsSmsMessage,
  decryptPinForRetry,
  dispatchVoterRegistrationCredentialsSms,
  encryptPinForRetry,
  findElectionForVoter,
  generateUniqueVotingAccessCodeForElection,
  recordCredentialAuditLog,
  sanitizeVoterForClient,
} from './registrationCredentials.js';
import {
  buildOfficialDelegateCredentialsSmsMessage,
  dispatchCandidateDelegateScratchCardSms,
} from './candidateRegistrationAutomation.js';
import {
  decryptScratchCardSerial,
  resolveScratchCardEncryptionKey,
} from './teamLeadScratchCards.js';
import { getVotingPinVerificationCandidates } from './votingCodeService.js';
import {
  getVotingMethodLabel,
  normalizeCanonicalVotingMode,
} from './votingModeUtils.js';

export type CanonicalCredentialSmsStatus =
  | 'not_sent'
  | 'queued'
  | 'processing'
  | 'sent_to_provider'
  | 'delivered'
  | 'failed'
  | 'retry_required';

export const CREDENTIAL_SMS_STATUS_LABELS: Record<CanonicalCredentialSmsStatus, string> = {
  not_sent: 'Not Sent',
  queued: 'Queued',
  processing: 'Processing',
  sent_to_provider: 'Sent to Provider',
  delivered: 'Delivered',
  failed: 'Failed',
  retry_required: 'Retry Required',
};

export interface VoterCredentialsSmsCentreDeps {
  memoryStore: any;
  getSessionFromRequest: (
    req: express.Request
  ) => { role: string; userId: string; user: any; expiresAt: number } | null;
  broadcastDataChange: (event: string, payload?: Record<string, any>) => void;
  hashPassword?: (plainText: string) => string;
  verifyPassword?: (plainText: string, storedHashOrPlain: string) => boolean;
  getEffectiveSmsProviderConfig: (memoryStore: any) => any;
  recordSmsAudit: (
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
  ) => Promise<any>;
}

interface CredentialDispatchBatchState {
  id: string;
  electionId: string;
  electionTitle: string;
  votingMode: string;
  totalSelected: number;
  queuedCount: number;
  processingCount: number;
  sentToProviderCount: number;
  deliveredCount: number;
  failedCount: number;
  retryRequiredCount: number;
  skippedDuplicateCount: number;
  status: 'queued' | 'processing' | 'completed' | 'completed_with_errors';
  initiatedBy: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

const credentialDispatchBatches = new Map<string, CredentialDispatchBatchState>();

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

function requireAuthorizedAdmin(
  deps: VoterCredentialsSmsCentreDeps,
  req: express.Request,
  res: express.Response,
  options?: { requireSuperAdmin?: boolean }
) {
  const session = deps.getSessionFromRequest(req);
  if (!session) {
    res.status(401).json({
      success: false,
      error: 'Authentication required. Please sign in as an Electoral Administrator.',
      message: 'Authentication required. Please sign in as an Electoral Administrator.',
    });
    return null;
  }
  if (session.role !== 'admin' || !session.user) {
    res.status(403).json({
      success: false,
      error: 'Access denied. Only Super Admin and authorized Admin roles can access the Voter Credentials & SMS Centre.',
      message: 'Access denied. Only Super Admin and authorized Admin roles can access the Voter Credentials & SMS Centre.',
    });
    return null;
  }
  const adminRole = String(session.user.role || 'admin').toLowerCase();
  if (adminRole === 'observer') {
    res.status(403).json({
      success: false,
      error: 'Observers are not permitted to access Voter Credentials & SMS dispatch.',
      message: 'Observers are not permitted to access Voter Credentials & SMS dispatch.',
    });
    return null;
  }
  if (options?.requireSuperAdmin && adminRole !== 'super_admin') {
    res.status(403).json({
      success: false,
      error: 'Super Administrator authorization is required for this privileged export.',
      message: 'Super Administrator authorization is required for this privileged export.',
    });
    return null;
  }
  return session;
}

export function mapRawSmsStatusToCanonical(raw?: string | null): CanonicalCredentialSmsStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'delivered') return 'delivered';
  if (s === 'queued') return 'queued';
  if (s === 'processing') return 'processing';
  if (s === 'submitted' || s === 'sent' || s === 'sent_to_provider') return 'sent_to_provider';
  if (s === 'rejected' || s === 'retry_required' || s === 'pending_retry' || s === 'expired') {
    return 'retry_required';
  }
  if (s === 'failed') return 'failed';
  return 'not_sent';
}

function resolveTargetElection(memoryStore: any, requestedElectionId?: string) {
  const elections: any[] = Array.isArray(memoryStore?.elections) ? memoryStore.elections : [];
  if (requestedElectionId && requestedElectionId !== 'all') {
    const found = elections.find(
      (e) =>
        e &&
        (String(e.id || '') === String(requestedElectionId) ||
          String(e._id || '') === String(requestedElectionId))
    );
    if (found) return found;
  }
  return (
    elections.find((e) => e?.status === 'active') ||
    elections[0] || {
      id: 'elec-default',
      title: 'G-VOX Official Election',
      votingAuthMode: 'registered_voters',
    }
  );
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildExcelSpreadsheetXml(sheetName: string, headers: string[], rows: unknown[][]): string {
  const cleanSheet = escapeXml(sheetName.slice(0, 31) || 'Report');
  const headerCells = headers
    .map(
      (h) =>
        `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`
    )
    .join('');
  const bodyRows = rows
    .map((r) => {
      const cells = r
        .map((cell) => {
          const val = String(cell ?? '');
          const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
          return `<Cell><Data ss:Type="String">${escapeXml(safe)}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('\n');

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Header">
   <Font ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#F36B14" ss:Pattern="Solid"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="${cleanSheet}">
  <Table>
   <Row>${headerCells}</Row>
   ${bodyRows}
  </Table>
 </Worksheet>
</Workbook>`;
}

function resolveElectionTitleById(memoryStore: any, electionId?: string): string {
  const elections: any[] = Array.isArray(memoryStore?.elections) ? memoryStore.elections : [];
  if (electionId) {
    const matched = elections.find(
      (e) => e && (String(e.id || '') === String(electionId) || String(e._id || '') === String(electionId))
    );
    if (matched) return String(matched.title || matched.organization || 'G-VOX Election');
  }
  const primary = elections.find((e) => e?.status === 'active') || elections[0];
  return String(primary?.title || primary?.organization || 'G-VOX Election');
}

function matchDateRange(isoDate: string | undefined, fromDate?: string, toDate?: string): boolean {
  if (!fromDate && !toDate) return true;
  if (!isoDate) return false;
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return false;
  if (fromDate) {
    const fromMs = new Date(`${fromDate}T00:00:00.000Z`).getTime();
    if (!Number.isNaN(fromMs) && ts < fromMs) return false;
  }
  if (toDate) {
    const toMs = new Date(`${toDate}T23:59:59.999Z`).getTime();
    if (!Number.isNaN(toMs) && ts > toMs) return false;
  }
  return true;
}

export function registerVoterCredentialsSmsCentreRoutes(
  router: express.Router,
  deps: VoterCredentialsSmsCentreDeps
): void {
  const { memoryStore, broadcastDataChange, getEffectiveSmsProviderConfig, recordSmsAudit } = deps;

  const ensureArrays = () => {
    if (!Array.isArray(memoryStore.voters)) memoryStore.voters = [];
    if (!Array.isArray(memoryStore.elections)) memoryStore.elections = [];
    if (!Array.isArray(memoryStore.smsDeliveryLogs)) memoryStore.smsDeliveryLogs = [];
    if (!Array.isArray(memoryStore.scratchCardSmsLogs)) memoryStore.scratchCardSmsLogs = [];
    if (!Array.isArray(memoryStore.delegateScratchCardAllocations)) {
      memoryStore.delegateScratchCardAllocations = [];
    }
    if (!Array.isArray(memoryStore.scratchCards)) memoryStore.scratchCards = [];
  };

  function getScopedNormalVoters(targetElectionId: string, allElections: any[]) {
    return (memoryStore.voters || []).filter((v: any) => {
      if (!v) return false;
      const vElecId = String(v.electionId || '').trim();
      if (!targetElectionId || targetElectionId === 'all') return true;
      if (!vElecId || vElecId === 'elec-default') {
        return allElections.length <= 1 || String(allElections[0]?.id || '') === targetElectionId;
      }
      return vElecId === targetElectionId;
    });
  }

  function getScopedDelegateAllocations(targetElectionId: string) {
    const cardMap = new Map<string, any>();
    for (const c of memoryStore.scratchCards || []) {
      if (c?.id) cardMap.set(String(c.id), c);
    }
    return (memoryStore.delegateScratchCardAllocations || [])
      .filter((a: any) => {
        if (!a) return false;
        if (targetElectionId && targetElectionId !== 'all' && a.electionId && String(a.electionId) !== targetElectionId) {
          return false;
        }
        const linkedCard = a.cardId ? cardMap.get(String(a.cardId)) : null;
        if (linkedCard && linkedCard.status === 'REVOKED') return false;
        if (String(a.approvalStatus || '').toLowerCase() === 'rejected') return false;
        return true;
      })
      .map((a: any) => ({
        allocation: a,
        card: a.cardId ? cardMap.get(String(a.cardId)) || null : null,
      }));
  }

  function buildNormalVoterRow(v: any, electionObj: any) {
    const safe = sanitizeVoterForClient(v);
    const rawPhone = String(v.phoneNumber || v.phone || '').trim();
    const phoneCheck = normalizeNigerianProviderPhone(rawPhone);
    const hasVoterId = Boolean(String(v.voterId || '').trim());
    const hasVotersCode = Boolean(v.pinHash || v.registrationPinCiphertext);
    const canonicalSmsStatus = mapRawSmsStatusToCanonical(v.registrationSmsStatus);
    const latestLog = v.registrationSmsLogId
      ? (memoryStore.smsDeliveryLogs || []).find((l: any) => l?.id === v.registrationSmsLogId)
      : (memoryStore.smsDeliveryLogs || []).find(
          (l: any) =>
            (l?.voterRecordId && String(l.voterRecordId) === String(v.id)) ||
            (l?.voterId && String(l.voterId) === String(v.voterId))
        );

    return {
      id: String(v.id || v.voterId),
      recipientType: 'voter' as const,
      fullName: String(v.fullName || v.name || 'Registered Voter'),
      phoneNumber: phoneCheck.valid ? phoneCheck.e164Phone : rawPhone,
      providerPhone: phoneCheck.providerPhone,
      phoneValid: phoneCheck.valid,
      voterId: String(v.voterId || ''),
      hasVoterId,
      hasVotersCode,
      votersCodeMasked: hasVotersCode ? 'GVOX-••••-••••' : 'Not Generated',
      credentialsComplete: hasVoterId && hasVotersCode,
      electionId: String(electionObj?.id || v.electionId || 'elec-default'),
      electionName: String(electionObj?.title || electionObj?.organization || 'G-VOX Election'),
      registrationStatus: String(v.status || 'registered'),
      isCandidateVoter: Boolean(v.isCandidateVoter),
      canonicalSmsStatus,
      smsStatusLabel: CREDENTIAL_SMS_STATUS_LABELS[canonicalSmsStatus],
      rawSmsStatus: String(v.registrationSmsStatus || 'pending'),
      attempts: Number(v.registrationSmsAttempts || latestLog?.attempts || 0),
      sentAt: v.registrationSmsSentAt || latestLog?.sentAt || null,
      deliveredAt: v.registrationSmsDeliveredAt || latestLog?.deliveredAt || null,
      providerMessageId: v.registrationSmsProviderMessageId || latestLog?.providerMessageId || null,
      errorMessage: v.registrationSmsError || latestLog?.errorMessage || null,
      initiatedBy: v.registrationSmsInitiatedBy || latestLog?.initiatedBy || null,
      registeredAt: v.registeredAt || safe.registeredAt || null,
    };
  }

  function buildDelegateRow(item: { allocation: any; card: any }, electionObj: any) {
    const { allocation, card } = item;
    const rawPhone = String(allocation.normalizedPhone || allocation.phone || '').trim();
    const phoneCheck = normalizeNigerianProviderPhone(rawPhone);
    const hasCardCode = Boolean(card?.serialEncrypted);
    const approval = String(
      allocation.approvalStatus ||
        (card?.status === 'UNUSED' || card?.status === 'USED' ? 'approved' : 'pending')
    ).toLowerCase();
    const canonicalSmsStatus = mapRawSmsStatusToCanonical(allocation.smsStatus);

    return {
      id: String(allocation.id),
      recipientType: 'delegate' as const,
      fullName: String(allocation.delegateName || 'Delegate'),
      phoneNumber: phoneCheck.valid ? phoneCheck.e164Phone : rawPhone,
      providerPhone: phoneCheck.providerPhone,
      phoneValid: phoneCheck.valid,
      voterId: String(card?.maskedSerial || 'DELEGATE-CARD'),
      hasVoterId: Boolean(card?.maskedSerial),
      hasVotersCode: hasCardCode,
      votersCodeMasked: card?.maskedSerial || 'GVOX••••••',
      credentialsComplete: hasCardCode && approval === 'approved',
      electionId: String(electionObj?.id || allocation.electionId || 'elec-default'),
      electionName: String(electionObj?.title || electionObj?.organization || 'G-VOX Election'),
      registrationStatus: approval,
      isCandidateVoter: Boolean(allocation.linkedCandidateId),
      canonicalSmsStatus,
      smsStatusLabel: CREDENTIAL_SMS_STATUS_LABELS[canonicalSmsStatus],
      rawSmsStatus: String(allocation.smsStatus || 'not_sent'),
      attempts: Number(allocation.smsAttempts || 0),
      sentAt: allocation.lastSmsSentAt || null,
      deliveredAt: allocation.lastSmsDeliveredAt || null,
      providerMessageId: allocation.lastSmsProviderMessageId || null,
      errorMessage: allocation.lastSmsError || null,
      initiatedBy: allocation.lastSmsInitiatedBy || null,
      registeredAt: allocation.createdAt || null,
    };
  }

  async function ensureRecoverableVoterPin(voter: any): Promise<string> {
    const existing = decryptPinForRetry(voter.registrationPinCiphertext);
    if (existing) return existing;
    const freshPin = generateUniqueVotingAccessCodeForElection(memoryStore.voters, voter.electionId);
    delete voter.pin;
    delete voter.voterPin;
    voter.pinHash = deps.hashPassword ? deps.hashPassword(freshPin) : freshPin;
    voter.registrationPinCiphertext = encryptPinForRetry(freshPin);
    voter.credentialType = 'VOTING_PIN';
    await persistToSupabase('voters', voter.id, voter).catch(() => {});
    return freshPin;
  }

  function matchesVoterSearch(v: any, row: ReturnType<typeof buildNormalVoterRow>, q: string): boolean {
    if (!q) return true;
    const ql = q.toLowerCase();
    const hay = `${row.fullName} ${row.phoneNumber} ${v.phone || ''} ${row.voterId} ${row.electionName}`.toLowerCase();
    if (hay.includes(ql)) return true;

    // Also allow Admin search by G-VOX Voting Access Code safely on backend without exposing plaintext codes in list responses
    const normalizedCodeInput = q.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (normalizedCodeInput.length >= 4) {
      const recovered = decryptPinForRetry(v.registrationPinCiphertext);
      if (recovered && recovered.toUpperCase().replace(/[^A-Z0-9]/g, '') === normalizedCodeInput) {
        return true;
      }
      if (deps.verifyPassword && v.pinHash) {
        const codeCandidates = getVotingPinVerificationCandidates(q);
        if (codeCandidates.some((candidate) => deps.verifyPassword!(candidate, v.pinHash))) {
          return true;
        }
      }
    }
    return false;
  }

  // =========================================================================
  // 1. OVERVIEW KPI CARDS & VOTER CREDENTIALS TABLE
  // =========================================================================
  router.get('/sms-centre/credentials/overview-list', async (req, res) => {
    const session = requireAuthorizedAdmin(deps, req, res);
    if (!session) return;
    ensureArrays();

    const requestedElectionId = req.query.electionId ? String(req.query.electionId) : undefined;
    const registrationStatusFilter = String(req.query.registrationStatus || 'all').toLowerCase();
    const smsStatusFilter = String(req.query.smsStatus || 'all').toLowerCase();
    const search = String(req.query.search || '').trim();

    const targetElection = resolveTargetElection(memoryStore, requestedElectionId);
    const targetElectionId = String(targetElection?.id || 'elec-default');
    const canonicalMode = normalizeCanonicalVotingMode(targetElection?.votingAuthMode || 'registered_voters');
    const votingMethodLabel = getVotingMethodLabel(targetElection?.votingAuthMode || 'registered_voters');

    if (canonicalMode === 'scratch_card_only') {
      return res.json({
        success: true,
        votingMode: canonicalMode,
        votingMethodLabel,
        supportedForSmsDispatch: false,
        modeNotice:
          'Scratch Card Voting mode is active. Physical scratch cards remain separate — Voter IDs and Voters Codes are not generated or dispatched via SMS in this mode.',
        election: {
          id: targetElectionId,
          title: String(targetElection?.title || 'Official Election'),
          votingAuthMode: targetElection?.votingAuthMode || 'scratch_card_only',
        },
        stats: {
          totalRegisteredVoters: 0,
          totalWithVoterIds: 0,
          totalWithVotersCodes: 0,
          credentialsSuccessfullySent: 0,
          credentialsNotYetSent: 0,
          failedSmsDeliveries: 0,
        },
        records: [],
      });
    }

    if (canonicalMode === 'scratch_card_phone') {
      const allocItems = getScopedDelegateAllocations(targetElectionId);
      const allRows = allocItems.map((item) =>
        buildDelegateRow(item, resolveTargetElection(memoryStore, item.allocation.electionId || targetElectionId))
      );

      const stats = {
        totalRegisteredVoters: allRows.length,
        totalWithVoterIds: allRows.filter((r) => r.hasVoterId).length,
        totalWithVotersCodes: allRows.filter((r) => r.hasVotersCode).length,
        credentialsSuccessfullySent: allRows.filter(
          (r) => r.canonicalSmsStatus === 'sent_to_provider' || r.canonicalSmsStatus === 'delivered'
        ).length,
        credentialsNotYetSent: allRows.filter((r) => r.canonicalSmsStatus === 'not_sent').length,
        failedSmsDeliveries: allRows.filter(
          (r) => r.canonicalSmsStatus === 'failed' || r.canonicalSmsStatus === 'retry_required'
        ).length,
      };

      const filtered = allRows.filter((r) => {
        if (registrationStatusFilter !== 'all' && r.registrationStatus.toLowerCase() !== registrationStatusFilter) {
          return false;
        }
        if (smsStatusFilter !== 'all' && r.canonicalSmsStatus !== smsStatusFilter) {
          return false;
        }
        if (search) {
          const hay = `${r.fullName} ${r.phoneNumber} ${r.voterId} ${r.electionName}`.toLowerCase();
          if (!hay.includes(search.toLowerCase())) return false;
        }
        return true;
      });

      return res.json({
        success: true,
        votingMode: canonicalMode,
        votingMethodLabel,
        supportedForSmsDispatch: true,
        modeNotice:
          'Delegate Voting mode is active. Credentials shown belong to approved phone-linked delegate scratch card allocations.',
        election: {
          id: targetElectionId,
          title: String(targetElection?.title || 'Official Election'),
          votingAuthMode: targetElection?.votingAuthMode || 'scratch_card_phone',
        },
        stats,
        records: filtered,
      });
    }

    // Normal Voting ('registered_voters')
    const scopedVoters = getScopedNormalVoters(
      requestedElectionId === 'all' ? 'all' : targetElectionId,
      memoryStore.elections
    );
    const enriched = scopedVoters.map((v: any) => {
      const vElec = findElectionForVoter(memoryStore, v) || targetElection;
      return { raw: v, row: buildNormalVoterRow(v, vElec) };
    });

    const stats = {
      totalRegisteredVoters: enriched.length,
      totalWithVoterIds: enriched.filter((e) => e.row.hasVoterId).length,
      totalWithVotersCodes: enriched.filter((e) => e.row.hasVotersCode).length,
      credentialsSuccessfullySent: enriched.filter(
        (e) =>
          e.row.canonicalSmsStatus === 'sent_to_provider' ||
          e.row.canonicalSmsStatus === 'delivered'
      ).length,
      credentialsNotYetSent: enriched.filter((e) => e.row.canonicalSmsStatus === 'not_sent').length,
      failedSmsDeliveries: enriched.filter(
        (e) =>
          e.row.canonicalSmsStatus === 'failed' ||
          e.row.canonicalSmsStatus === 'retry_required'
      ).length,
    };

    const filteredRows = enriched
      .filter(({ raw, row }) => {
        if (registrationStatusFilter !== 'all') {
          const st = row.registrationStatus.toLowerCase();
          if (registrationStatusFilter === 'active') {
            if (st !== 'active' && st !== 'registered' && st !== 'approved') return false;
          } else if (st !== registrationStatusFilter) {
            return false;
          }
        }
        if (smsStatusFilter !== 'all' && row.canonicalSmsStatus !== smsStatusFilter) {
          return false;
        }
        if (search && !matchesVoterSearch(raw, row, search)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.row.registeredAt || 0).getTime() - new Date(a.row.registeredAt || 0).getTime())
      .map((e) => e.row);

    return res.json({
      success: true,
      votingMode: canonicalMode,
      votingMethodLabel,
      supportedForSmsDispatch: true,
      modeNotice:
        'Normal Voting mode is active. Authorized Administrators control when Voter ID and Voters Code credentials are sent via SMS.',
      election: {
        id: targetElectionId,
        title: String(targetElection?.title || 'Official Election'),
        votingAuthMode: targetElection?.votingAuthMode || 'registered_voters',
      },
      stats,
      records: filteredRows,
    });
  });

  // =========================================================================
  // 2. PREVIEW INDIVIDUAL OR BULK CREDENTIAL DISPATCH (SERVER-VALIDATED)
  // =========================================================================
  router.post('/sms-centre/credentials/preview', async (req, res) => {
    const session = requireAuthorizedAdmin(deps, req, res);
    if (!session) return;
    ensureArrays();

    const recipientIds: string[] = Array.isArray(req.body?.recipientIds)
      ? req.body.recipientIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      : [];
    const requestedElectionId = req.body?.electionId ? String(req.body.electionId) : undefined;
    const allowResend = Boolean(req.body?.allowResend);

    if (recipientIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Select at least one recipient to preview credentials.',
      });
    }

    const targetElection = resolveTargetElection(memoryStore, requestedElectionId);
    const canonicalMode = normalizeCanonicalVotingMode(targetElection?.votingAuthMode || 'registered_voters');
    if (canonicalMode === 'scratch_card_only') {
      return res.status(403).json({
        success: false,
        message:
          'Credential SMS dispatch is disabled in Scratch Card Voting mode. Physical scratch cards remain separate.',
      });
    }

    const config = getEffectiveSmsProviderConfig(memoryStore);
    const unitPrice = typeof config.pricePerSegment === 'number' ? config.pricePerSegment : null;

    if (canonicalMode === 'scratch_card_phone') {
      const encKey = await resolveScratchCardEncryptionKey(memoryStore);
      const cardMap = new Map<string, any>();
      for (const c of memoryStore.scratchCards || []) {
        if (c?.id) cardMap.set(String(c.id), c);
      }

      const validRecipients: any[] = [];
      const invalidRecipients: any[] = [];
      const alreadySentRecipients: any[] = [];
      let totalSegments = 0;
      let sampleRenderedMessage = '';

      for (const rid of recipientIds) {
        const alloc = (memoryStore.delegateScratchCardAllocations || []).find(
          (a: any) => a && String(a.id) === rid
        );
        if (!alloc) continue;
        const card = alloc.cardId ? cardMap.get(String(alloc.cardId)) : null;
        const row = buildDelegateRow({ allocation: alloc, card }, targetElection);
        const plainSerial = card?.serialEncrypted
          ? decryptScratchCardSerial(String(card.serialEncrypted), encKey)
          : null;

        if (!row.phoneValid || !plainSerial || row.registrationStatus !== 'approved') {
          invalidRecipients.push({
            id: row.id,
            fullName: row.fullName,
            phoneNumber: row.phoneNumber,
            reason: !row.phoneValid
              ? 'Invalid or missing registered phone number'
              : row.registrationStatus !== 'approved'
              ? 'Delegate allocation is not approved'
              : 'Scratch card credential missing',
          });
          continue;
        }

        const rendered = buildOfficialDelegateCredentialsSmsMessage({
          delegateName: row.fullName,
          electionName: row.electionName,
          cardSerial: plainSerial,
        });
        const seg = calculateSmsSegmentsServer(rendered);
        totalSegments += seg.segmentsPerRecipient;
        if (!sampleRenderedMessage) sampleRenderedMessage = rendered;

        if (row.canonicalSmsStatus === 'sent_to_provider' || row.canonicalSmsStatus === 'delivered') {
          alreadySentRecipients.push({
            id: row.id,
            fullName: row.fullName,
            voterId: row.voterId,
            smsStatusLabel: row.smsStatusLabel,
          });
        }
        validRecipients.push({
          ...row,
          votersCode: plainSerial,
          renderedMessage: rendered,
          segments: seg.segmentsPerRecipient,
        });
      }

      const effectiveSendCount = allowResend
        ? validRecipients.length
        : validRecipients.filter(
            (r) => r.canonicalSmsStatus !== 'sent_to_provider' && r.canonicalSmsStatus !== 'delivered'
          ).length;
      const estimatedSegments = allowResend
        ? totalSegments
        : validRecipients
            .filter((r) => r.canonicalSmsStatus !== 'sent_to_provider' && r.canonicalSmsStatus !== 'delivered')
            .reduce((acc, r) => acc + Number(r.segments || 1), 0);

      return res.json({
        success: true,
        votingMode: canonicalMode,
        isIndividual: recipientIds.length === 1,
        individualPreview: recipientIds.length === 1 ? validRecipients[0] || null : null,
        summary: {
          selectedCount: recipientIds.length,
          validPhoneCount: validRecipients.length,
          completeCredentialsCount: validRecipients.length,
          invalidCount: invalidRecipients.length,
          alreadySentCount: alreadySentRecipients.length,
          effectiveSendCount,
          estimatedSegments,
          estimatedCost: unitPrice !== null ? Number((estimatedSegments * unitPrice).toFixed(2)) : null,
          currency: config.currency || 'CREDITS',
          templateFormat: buildOfficialDelegateCredentialsSmsMessage({
            delegateName: '[Delegate Name]',
            electionName: String(targetElection?.title || '[Election Name]'),
            cardSerial: '[Scratch Card Code]',
          }),
          sampleRenderedMessage,
          invalidRecipients,
          alreadySentRecipients,
        },
      });
    }

    // Normal Voting ('registered_voters')
    const validRecipients: any[] = [];
    const invalidRecipients: any[] = [];
    const alreadySentRecipients: any[] = [];
    let totalSegments = 0;
    let sampleRenderedMessage = '';

    for (const rid of recipientIds) {
      const voter = (memoryStore.voters || []).find(
        (v: any) => v && (String(v.id) === rid || String(v.voterId) === rid)
      );
      if (!voter) continue;
      const vElec = findElectionForVoter(memoryStore, voter) || targetElection;
      const row = buildNormalVoterRow(voter, vElec);
      const acctStatus = String(voter.status || '').toLowerCase();
      if (acctStatus === 'disabled' || acctStatus === 'suspended') {
        invalidRecipients.push({
          id: row.id,
          fullName: row.fullName,
          phoneNumber: row.phoneNumber,
          reason: `Voter account is ${acctStatus}`,
        });
        continue;
      }
      if (!row.phoneValid || !row.hasVoterId) {
        invalidRecipients.push({
          id: row.id,
          fullName: row.fullName,
          phoneNumber: row.phoneNumber,
          reason: !row.phoneValid ? 'Invalid or missing registered phone number' : 'Missing Voter ID',
        });
        continue;
      }

      const plainCode = await ensureRecoverableVoterPin(voter);
      const rendered = buildOfficialVoterCredentialsSmsMessage({
        fullName: row.fullName,
        voterId: row.voterId,
        votersCode: plainCode,
        electionName: row.electionName,
      });
      const seg = calculateSmsSegmentsServer(rendered);
      totalSegments += seg.segmentsPerRecipient;
      if (!sampleRenderedMessage) sampleRenderedMessage = rendered;

      if (row.canonicalSmsStatus === 'sent_to_provider' || row.canonicalSmsStatus === 'delivered') {
        alreadySentRecipients.push({
          id: row.id,
          fullName: row.fullName,
          voterId: row.voterId,
          smsStatusLabel: row.smsStatusLabel,
        });
      }

      validRecipients.push({
        ...row,
        hasVotersCode: true,
        credentialsComplete: true,
        votersCode: plainCode,
        renderedMessage: rendered,
        segments: seg.segmentsPerRecipient,
      });
    }

    const effectiveSendCount = allowResend
      ? validRecipients.length
      : validRecipients.filter(
          (r) => r.canonicalSmsStatus !== 'sent_to_provider' && r.canonicalSmsStatus !== 'delivered'
        ).length;
    const estimatedSegments = allowResend
      ? totalSegments
      : validRecipients
          .filter((r) => r.canonicalSmsStatus !== 'sent_to_provider' && r.canonicalSmsStatus !== 'delivered')
          .reduce((acc, r) => acc + Number(r.segments || 1), 0);

    return res.json({
      success: true,
      votingMode: canonicalMode,
      isIndividual: recipientIds.length === 1,
      individualPreview: recipientIds.length === 1 ? validRecipients[0] || null : null,
      summary: {
        selectedCount: recipientIds.length,
        validPhoneCount: validRecipients.length,
        completeCredentialsCount: validRecipients.length,
        invalidCount: invalidRecipients.length,
        alreadySentCount: alreadySentRecipients.length,
        effectiveSendCount,
        estimatedSegments,
        estimatedCost: unitPrice !== null ? Number((estimatedSegments * unitPrice).toFixed(2)) : null,
        currency: config.currency || 'CREDITS',
        templateFormat: buildOfficialVoterCredentialsSmsMessage({
          fullName: '[Voter Name]',
          voterId: '[Voter ID]',
          votersCode: '[GVOX CODE]',
          electionName: '[Election Name]',
        }),
        sampleRenderedMessage,
        invalidRecipients,
        alreadySentRecipients,
      },
    });
  });

  // Helper to dispatch 1 recipient cleanly in either Normal or Delegate mode
  async function dispatchSingleCredentialRecipient(params: {
    recipientId: string;
    targetElection: any;
    canonicalMode: string;
    allowResend: boolean;
    actorName: string;
    actorId: string;
    actorRoleLabel: string;
    ipAddress: string;
  }): Promise<{
    ok: boolean;
    skippedDuplicate?: boolean;
    status: CanonicalCredentialSmsStatus;
    providerMessageId?: string;
    error?: string;
  }> {
    const {
      recipientId,
      targetElection,
      canonicalMode,
      allowResend,
      actorName,
      actorId,
      actorRoleLabel,
      ipAddress,
    } = params;

    if (canonicalMode === 'scratch_card_phone') {
      const alloc = (memoryStore.delegateScratchCardAllocations || []).find(
        (a: any) => a && String(a.id) === recipientId
      );
      if (!alloc) return { ok: false, status: 'failed', error: 'Delegate allocation record not found.' };
      const card = (memoryStore.scratchCards || []).find(
        (c: any) => c && String(c.id) === String(alloc.cardId)
      );
      if (!card || card.status === 'REVOKED' || card.status === 'PENDING_APPROVAL') {
        return { ok: false, status: 'failed', error: 'Delegate scratch card is not approved/active.' };
      }
      const currentSt = mapRawSmsStatusToCanonical(alloc.smsStatus);
      if (!allowResend && (currentSt === 'sent_to_provider' || currentSt === 'delivered')) {
        return { ok: true, skippedDuplicate: true, status: currentSt };
      }

      alloc.smsStatus = 'processing';
      alloc.updatedAt = new Date().toISOString();
      broadcastDataChange('scratch_card_updated', { electionId: targetElection?.id, processingId: alloc.id });

      const encKey = await resolveScratchCardEncryptionKey(memoryStore);
      const plainSerial = decryptScratchCardSerial(String(card.serialEncrypted || ''), encKey);
      if (!plainSerial) {
        alloc.smsStatus = 'failed';
        alloc.lastSmsError = 'Unable to decrypt delegate scratch card serial.';
        await persistToSupabase('delegate_scratch_card_allocations', alloc.id, alloc).catch(() => {});
        return { ok: false, status: 'failed', error: alloc.lastSmsError };
      }

      const res = await dispatchCandidateDelegateScratchCardSms({
        memoryStore,
        allocation: alloc,
        scratchCard: card,
        serialNumber: plainSerial,
        election: resolveTargetElection(memoryStore, alloc.electionId || targetElection?.id),
        actorName,
        actorId,
        actorRole: actorRoleLabel,
        allowResend,
        ipAddress,
        broadcastDataChange,
      });
      const canonicalOut = mapRawSmsStatusToCanonical(res.status);
      return {
        ok: canonicalOut !== 'failed' && canonicalOut !== 'retry_required' && canonicalOut !== 'not_sent',
        status: canonicalOut,
        providerMessageId: res.providerMessageId,
        error: res.error,
      };
    }

    // Normal Voting ('registered_voters')
    const voter = (memoryStore.voters || []).find(
      (v: any) => v && (String(v.id) === recipientId || String(v.voterId) === recipientId)
    );
    if (!voter) {
      return { ok: false, status: 'failed', error: 'Voter record not found.' };
    }
    const acctStatus = String(voter.status || '').toLowerCase();
    if (acctStatus === 'disabled' || acctStatus === 'suspended') {
      return { ok: false, status: 'failed', error: `Voter account is ${acctStatus}.` };
    }

    const currentSt = mapRawSmsStatusToCanonical(voter.registrationSmsStatus);
    if (!allowResend && (currentSt === 'sent_to_provider' || currentSt === 'delivered')) {
      return { ok: true, skippedDuplicate: true, status: currentSt };
    }

    voter.registrationSmsStatus = 'processing';
    broadcastDataChange('voter_updated', { voter: sanitizeVoterForClient(voter) });

    const plainPin = await ensureRecoverableVoterPin(voter);
    const elec = findElectionForVoter(memoryStore, voter) || targetElection;
    const dispatchRes = await dispatchVoterRegistrationCredentialsSms({
      voter,
      plainPin,
      election: elec,
      memoryStore,
      actorName,
      actorRole: actorRoleLabel,
      actorId,
      ipAddress,
      isResend: allowResend || currentSt === 'failed' || currentSt === 'retry_required',
      broadcastDataChange,
    });

    const canonicalOut = mapRawSmsStatusToCanonical(dispatchRes.status);
    return {
      ok: canonicalOut !== 'failed' && canonicalOut !== 'retry_required',
      skippedDuplicate: dispatchRes.duplicatePrevented,
      status: canonicalOut,
      providerMessageId: dispatchRes.providerMessageId,
      error: dispatchRes.error,
    };
  }

  // =========================================================================
  // 3. INDIVIDUAL CREDENTIAL SMS DISPATCH (EXPLICIT CONFIRMATION REQUIRED)
  // =========================================================================
  router.post('/sms-centre/credentials/send-individual', async (req, res) => {
    const session = requireAuthorizedAdmin(deps, req, res);
    if (!session) return;
    ensureArrays();

    const recipientId = String(req.body?.recipientId || '').trim();
    const confirmSend = req.body?.confirmSend === true;
    const allowResend = Boolean(req.body?.allowResend);
    const requestedElectionId = req.body?.electionId ? String(req.body.electionId) : undefined;

    if (!recipientId) {
      return res.status(400).json({ success: false, message: 'Recipient ID is required.' });
    }
    if (!confirmSend) {
      return res.status(400).json({
        success: false,
        message: 'Explicit Administrator confirmation is required before sending voter credentials.',
      });
    }

    const targetElection = resolveTargetElection(memoryStore, requestedElectionId);
    const canonicalMode = normalizeCanonicalVotingMode(targetElection?.votingAuthMode || 'registered_voters');
    if (canonicalMode === 'scratch_card_only') {
      return res.status(403).json({
        success: false,
        message: 'Credential SMS dispatch is disabled in Scratch Card Voting mode.',
      });
    }

    const actorName = String(session.user?.name || session.user?.username || 'Administrator');
    const actorRoleLabel = String(session.user?.role || '').toLowerCase() === 'super_admin' ? 'Super Admin' : 'Admin';
    const ipAddress = getClientIp(req);

    const outcome = await dispatchSingleCredentialRecipient({
      recipientId,
      targetElection,
      canonicalMode,
      allowResend,
      actorName,
      actorId: session.userId,
      actorRoleLabel,
      ipAddress,
    });

    if (outcome.skippedDuplicate) {
      return res.status(409).json({
        success: false,
        duplicatePrevented: true,
        status: outcome.status,
        message: `Credentials were already marked as ${CREDENTIAL_SMS_STATUS_LABELS[outcome.status]}. Confirm resend explicitly if you intend to resend.`,
      });
    }

    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName,
      actorRole: String(session.user?.role || 'admin'),
      action: outcome.ok ? 'INDIVIDUAL_CREDENTIAL_SMS_SENT' : 'INDIVIDUAL_CREDENTIAL_SMS_FAILED',
      electionId: String(targetElection?.id || ''),
      details: `Individual credential SMS ${outcome.ok ? 'dispatched' : 'failed'} for recipient ${recipientId} (${CREDENTIAL_SMS_STATUS_LABELS[outcome.status]}).`,
      ipAddress,
      mirrorToMainAudit: true,
    });

    return res.status(outcome.ok ? 200 : 400).json({
      success: outcome.ok,
      status: outcome.status,
      statusLabel: CREDENTIAL_SMS_STATUS_LABELS[outcome.status],
      providerMessageId: outcome.providerMessageId,
      error: outcome.error,
      message: outcome.ok
        ? `Voter credentials SMS (${CREDENTIAL_SMS_STATUS_LABELS[outcome.status]}) dispatched to registered phone.`
        : outcome.error || 'Failed to dispatch voter credentials SMS.',
    });
  });

  async function processBulkCredentialQueue(params: {
    batchId: string;
    recipientIds: string[];
    targetElection: any;
    canonicalMode: string;
    allowResend: boolean;
    actorName: string;
    actorId: string;
    actorRoleLabel: string;
    ipAddress: string;
  }) {
    const batch = credentialDispatchBatches.get(params.batchId);
    if (!batch) return;
    const config = getEffectiveSmsProviderConfig(memoryStore);
    const ratePerSec = Math.min(50, Math.max(1, Number(config.rateLimitPerSecond || 20)));
    const chunkSize = 10;
    const delayMs = getSmsConfigSummary().mode === 'sandbox' ? 10 : Math.max(80, Math.ceil((1000 / ratePerSec) * 2));

    batch.status = 'processing';
    batch.updatedAt = new Date().toISOString();

    for (let i = 0; i < params.recipientIds.length; i += chunkSize) {
      const chunk = params.recipientIds.slice(i, i + chunkSize);
      for (const rid of chunk) {
        const res = await dispatchSingleCredentialRecipient({
          recipientId: rid,
          targetElection: params.targetElection,
          canonicalMode: params.canonicalMode,
          allowResend: params.allowResend,
          actorName: params.actorName,
          actorId: params.actorId,
          actorRoleLabel: params.actorRoleLabel,
          ipAddress: params.ipAddress,
        });
        if (batch.queuedCount > 0) batch.queuedCount -= 1;
        if (res.skippedDuplicate) batch.skippedDuplicateCount += 1;
        else if (res.status === 'delivered') batch.deliveredCount += 1;
        else if (res.status === 'sent_to_provider') batch.sentToProviderCount += 1;
        else if (res.status === 'retry_required') batch.retryRequiredCount += 1;
        else batch.failedCount += 1;
      }
      batch.updatedAt = new Date().toISOString();
      broadcastDataChange('sms_centre_audit_created', { batchId: batch.id });
      if (i + chunkSize < params.recipientIds.length) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    batch.completedAt = new Date().toISOString();
    batch.updatedAt = batch.completedAt;
    batch.status =
      batch.failedCount + batch.retryRequiredCount > 0 ? 'completed_with_errors' : 'completed';

    await recordSmsAudit(memoryStore, {
      actorId: params.actorId,
      actorName: params.actorName,
      actorRole: params.actorRoleLabel,
      action: 'BULK_CREDENTIAL_SMS_DISPATCH',
      electionId: batch.electionId,
      details: `Bulk credential SMS batch ${batch.id} completed: ${batch.sentToProviderCount + batch.deliveredCount} sent to provider, ${batch.failedCount + batch.retryRequiredCount} failed, ${batch.skippedDuplicateCount} skipped duplicates.`,
      ipAddress: params.ipAddress,
      mirrorToMainAudit: true,
    });
    broadcastDataChange('sms_centre_audit_created', { batchCompleted: batch.id });
  }

  // =========================================================================
  // 4. BULK CREDENTIAL SMS DISPATCH (CONTROLLED CHUNKS & CONFIRMATION)
  // =========================================================================
  router.post('/sms-centre/credentials/send-bulk', async (req, res) => {
    const session = requireAuthorizedAdmin(deps, req, res);
    if (!session) return;
    ensureArrays();

    const recipientIds: string[] = Array.from(
      new Set(
        (Array.isArray(req.body?.recipientIds) ? req.body.recipientIds : [])
          .map((x: unknown) => String(x || '').trim())
          .filter(Boolean)
      )
    );
    const confirmSend = req.body?.confirmSend === true;
    const allowResend = Boolean(req.body?.allowResend);
    const requestedElectionId = req.body?.electionId ? String(req.body.electionId) : undefined;

    if (!confirmSend) {
      return res.status(400).json({
        success: false,
        message: 'Explicit Administrator confirmation is required before sending bulk credentials.',
      });
    }
    if (recipientIds.length === 0) {
      return res.status(400).json({ success: false, message: 'No recipients selected.' });
    }

    const targetElection = resolveTargetElection(memoryStore, requestedElectionId);
    const canonicalMode = normalizeCanonicalVotingMode(targetElection?.votingAuthMode || 'registered_voters');
    if (canonicalMode === 'scratch_card_only') {
      return res.status(403).json({
        success: false,
        message: 'Bulk credential SMS dispatch is disabled in Scratch Card Voting mode.',
      });
    }

    // Mark eligible recipients as 'queued' upfront so live status immediately reflects Queued
    const queuedAt = new Date().toISOString();
    const updatedVoters: any[] = [];
    const updatedAllocs: any[] = [];
    for (const rid of recipientIds) {
      if (canonicalMode === 'scratch_card_phone') {
        const alloc = (memoryStore.delegateScratchCardAllocations || []).find(
          (a: any) => a && String(a.id) === rid
        );
        if (!alloc) continue;
        const st = mapRawSmsStatusToCanonical(alloc.smsStatus);
        if (!allowResend && (st === 'sent_to_provider' || st === 'delivered')) continue;
        alloc.smsStatus = 'queued';
        alloc.updatedAt = queuedAt;
        updatedAllocs.push(alloc);
      } else {
        const voter = (memoryStore.voters || []).find(
          (v: any) => v && (String(v.id) === rid || String(v.voterId) === rid)
        );
        if (!voter) continue;
        const st = mapRawSmsStatusToCanonical(voter.registrationSmsStatus);
        if (!allowResend && (st === 'sent_to_provider' || st === 'delivered')) continue;
        voter.registrationSmsStatus = 'queued';
        updatedVoters.push(voter);
      }
    }
    if (updatedVoters.length > 0) {
      await persistBatchToSupabase('voters', updatedVoters).catch(() => {});
    }
    if (updatedAllocs.length > 0) {
      await persistBatchToSupabase('delegate_scratch_card_allocations', updatedAllocs).catch(() => {});
    }

    const actorName = String(session.user?.name || session.user?.username || 'Administrator');
    const actorRoleLabel = String(session.user?.role || '').toLowerCase() === 'super_admin' ? 'Super Admin' : 'Admin';
    const ipAddress = getClientIp(req);
    const batchId = `credbatch-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    const batchState: CredentialDispatchBatchState = {
      id: batchId,
      electionId: String(targetElection?.id || 'elec-default'),
      electionTitle: String(targetElection?.title || 'Official Election'),
      votingMode: canonicalMode,
      totalSelected: recipientIds.length,
      queuedCount: recipientIds.length,
      processingCount: 0,
      sentToProviderCount: 0,
      deliveredCount: 0,
      failedCount: 0,
      retryRequiredCount: 0,
      skippedDuplicateCount: 0,
      status: 'queued',
      initiatedBy: actorName,
      createdAt: queuedAt,
      updatedAt: queuedAt,
    };
    credentialDispatchBatches.set(batchId, batchState);

    if (recipientIds.length <= 25) {
      await processBulkCredentialQueue({
        batchId,
        recipientIds,
        targetElection,
        canonicalMode,
        allowResend,
        actorName,
        actorId: session.userId,
        actorRoleLabel,
        ipAddress,
      });
      return res.json({
        success: true,
        async: false,
        batch: credentialDispatchBatches.get(batchId),
        message: `Processed ${recipientIds.length} recipient(s): ${batchState.sentToProviderCount + batchState.deliveredCount} sent to provider, ${batchState.failedCount + batchState.retryRequiredCount} failed, ${batchState.skippedDuplicateCount} skipped.`,
      });
    }

    setImmediate(() => {
      void processBulkCredentialQueue({
        batchId,
        recipientIds,
        targetElection,
        canonicalMode,
        allowResend,
        actorName,
        actorId: session.userId,
        actorRoleLabel,
        ipAddress,
      });
    });

    return res.status(202).json({
      success: true,
      async: true,
      batch: batchState,
      message: `Queued ${recipientIds.length} voter credential SMS messages for controlled batch delivery.`,
    });
  });

  router.get('/sms-centre/credentials/batches/:batchId', (req, res) => {
    const session = requireAuthorizedAdmin(deps, req, res);
    if (!session) return;
    const batch = credentialDispatchBatches.get(String(req.params.batchId || ''));
    if (!batch) {
      return res.status(404).json({ success: false, message: 'Batch job not found.' });
    }
    return res.json({ success: true, batch });
  });

  // =========================================================================
  // 5. RETRY FAILED CREDENTIALS (INDIVIDUAL OR BULK)
  // =========================================================================
  router.post('/sms-centre/credentials/retry-failed', async (req, res) => {
    const session = requireAuthorizedAdmin(deps, req, res);
    if (!session) return;
    ensureArrays();

    const requestedElectionId = req.body?.electionId ? String(req.body.electionId) : undefined;
    const targetElection = resolveTargetElection(memoryStore, requestedElectionId);
    const targetElectionId = String(targetElection?.id || 'elec-default');
    const canonicalMode = normalizeCanonicalVotingMode(targetElection?.votingAuthMode || 'registered_voters');
    if (canonicalMode === 'scratch_card_only') {
      return res.status(403).json({
        success: false,
        message: 'Credential SMS retry is disabled in Scratch Card Voting mode.',
      });
    }

    let recipientIds: string[] = Array.isArray(req.body?.recipientIds)
      ? req.body.recipientIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      : [];

    if (recipientIds.length === 0) {
      if (canonicalMode === 'scratch_card_phone') {
        recipientIds = getScopedDelegateAllocations(targetElectionId)
          .filter((item) => {
            const st = mapRawSmsStatusToCanonical(item.allocation.smsStatus);
            return st === 'failed' || st === 'retry_required';
          })
          .map((item) => String(item.allocation.id));
      } else {
        recipientIds = getScopedNormalVoters(targetElectionId, memoryStore.elections)
          .filter((v: any) => {
            const st = mapRawSmsStatusToCanonical(v.registrationSmsStatus);
            return st === 'failed' || st === 'retry_required';
          })
          .map((v: any) => String(v.id));
      }
    }

    if (recipientIds.length === 0) {
      return res.json({
        success: true,
        retried: 0,
        sent: 0,
        failed: 0,
        message: 'No failed or retry-required credential deliveries found.',
      });
    }

    const actorName = String(session.user?.name || session.user?.username || 'Administrator');
    const actorRoleLabel = String(session.user?.role || '').toLowerCase() === 'super_admin' ? 'Super Admin' : 'Admin';
    const ipAddress = getClientIp(req);

    let sent = 0;
    let failed = 0;
    for (const rid of recipientIds) {
      const r = await dispatchSingleCredentialRecipient({
        recipientId: rid,
        targetElection,
        canonicalMode,
        allowResend: true,
        actorName,
        actorId: session.userId,
        actorRoleLabel,
        ipAddress,
      });
      if (r.ok) sent++;
      else failed++;
    }

    return res.json({
      success: true,
      retried: recipientIds.length,
      sent,
      failed,
      message: `Retried ${recipientIds.length} failed credential delivery(s): ${sent} sent to provider, ${failed} failed.`,
    });
  });

  // =========================================================================
  // 6. LIVE SMS DELIVERY HISTORY (GLOBAL & PER-VOTER)
  // =========================================================================
  function buildCredentialDeliveryHistory(filters: {
    electionId?: string;
    status?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
    recipientId?: string;
  }) {
    const items: any[] = [];
    const seenIds = new Set<string>();

    const allLogs = [
      ...(memoryStore.smsDeliveryLogs || []),
      ...(memoryStore.scratchCardSmsLogs || []),
    ];

    for (const l of allLogs) {
      if (!l || !l.id || seenIds.has(String(l.id))) continue;
      const msgType = String(l.messageType || l.messageCategory || '').toLowerCase();
      const isCredLog =
        msgType.includes('voter_registration') ||
        msgType.includes('voting_pin') ||
        msgType.includes('delegate_scratch_card') ||
        msgType.includes('credential') ||
        Boolean(l.voterId || l.voterRecordId || l.allocationId);
      if (!isCredLog) continue;
      seenIds.add(String(l.id));

      const elecId = String(l.electionId || 'elec-default');
      if (filters.electionId && filters.electionId !== 'all' && elecId !== 'elec-default' && elecId !== filters.electionId) {
        continue;
      }

      if (filters.recipientId) {
        const rid = filters.recipientId;
        const matchesRec =
          String(l.voterRecordId || '') === rid ||
          String(l.voterId || '') === rid ||
          String(l.allocationId || '') === rid;
        if (!matchesRec) continue;
      }

      const canonicalStatus = mapRawSmsStatusToCanonical(l.status);
      if (filters.status && filters.status !== 'all' && canonicalStatus !== filters.status) {
        continue;
      }

      const sentTimestamp = String(l.sentAt || l.updatedAt || l.createdAt || '');
      if (!matchDateRange(sentTimestamp, filters.fromDate, filters.toDate)) {
        continue;
      }

      const recName = String(l.recipientName || l.delegateName || 'Voter');
      const recPhone = String(l.recipientPhone || l.phone || '');
      const voterId = String(l.voterId || l.maskedSerial || '—');
      const elecName = String(l.electionTitle || resolveElectionTitleById(memoryStore, elecId));
      const provRef = String(l.providerMessageId || l.id);
      const errMsg = l.errorDescription || l.errorMessage || null;
      const initiatedBy = String(l.initiatedBy || 'Administrator');

      if (filters.search) {
        const hay = `${recName} ${recPhone} ${voterId} ${elecName} ${provRef} ${initiatedBy} ${errMsg || ''}`.toLowerCase();
        if (!hay.includes(filters.search.toLowerCase())) continue;
      }

      items.push({
        id: String(l.id),
        recipientRecordId: String(l.voterRecordId || l.allocationId || ''),
        recipientName: recName,
        registeredPhone: recPhone,
        voterId,
        electionId: elecId,
        electionName: elecName,
        sentAt: sentTimestamp,
        deliveredAt: l.deliveredAt || null,
        providerReference: provRef,
        provider: String(l.provider || 'smslive247'),
        providerResponse: l.providerResponse || null,
        deliveryStatus: canonicalStatus,
        deliveryStatusLabel: CREDENTIAL_SMS_STATUS_LABELS[canonicalStatus],
        attempts: Number(l.attempts || 1),
        errorMessage: errMsg,
        initiatedBy,
      });
    }

    return items.sort(
      (a, b) => new Date(b.sentAt || 0).getTime() - new Date(a.sentAt || 0).getTime()
    );
  }

  router.get('/sms-centre/credentials/history', (req, res) => {
    const session = requireAuthorizedAdmin(deps, req, res);
    if (!session) return;
    ensureArrays();

    const items = buildCredentialDeliveryHistory({
      electionId: req.query.electionId ? String(req.query.electionId) : undefined,
      status: req.query.status ? String(req.query.status).toLowerCase() : 'all',
      fromDate: req.query.fromDate ? String(req.query.fromDate) : undefined,
      toDate: req.query.toDate ? String(req.query.toDate) : undefined,
      search: req.query.search ? String(req.query.search).trim() : undefined,
    });

    return res.json({
      success: true,
      history: items.slice(0, 300),
      totalCount: items.length,
    });
  });

  router.get('/sms-centre/credentials/history/:recipientId', (req, res) => {
    const session = requireAuthorizedAdmin(deps, req, res);
    if (!session) return;
    ensureArrays();

    const recipientId = String(req.params.recipientId || '').trim();
    const items = buildCredentialDeliveryHistory({ recipientId });
    return res.json({
      success: true,
      recipientId,
      history: items,
    });
  });

  // =========================================================================
  // 7. EXPORT REPORTS (CSV & EXCEL) WITH STRICT VOTERS CODE PROTECTION
  // =========================================================================
  router.get('/sms-centre/credentials/export', async (req, res) => {
    const includeCodes = String(req.query.includeCodes || 'false').toLowerCase() === 'true';
    const session = requireAuthorizedAdmin(deps, req, res, {
      requireSuperAdmin: includeCodes,
    });
    if (!session) return;
    ensureArrays();

    const format = String(req.query.format || 'csv').toLowerCase() === 'excel' ? 'excel' : 'csv';
    const reportType = String(req.query.reportType || 'all').toLowerCase(); // all | unsent | failed
    const requestedElectionId = req.query.electionId ? String(req.query.electionId) : undefined;
    const fromDate = req.query.fromDate ? String(req.query.fromDate) : undefined;
    const toDate = req.query.toDate ? String(req.query.toDate) : undefined;

    const targetElection = resolveTargetElection(memoryStore, requestedElectionId);
    const targetElectionId = String(targetElection?.id || 'elec-default');
    const canonicalMode = normalizeCanonicalVotingMode(targetElection?.votingAuthMode || 'registered_voters');
    const encKey = canonicalMode === 'scratch_card_phone' ? await resolveScratchCardEncryptionKey(memoryStore) : null;

    let rowsRaw: any[] = [];
    if (canonicalMode === 'scratch_card_phone') {
      rowsRaw = getScopedDelegateAllocations(targetElectionId).map((item) => {
        const row = buildDelegateRow(item, targetElection);
        let codeVal = row.votersCodeMasked;
        if (includeCodes && encKey && item.card?.serialEncrypted) {
          codeVal = decryptScratchCardSerial(String(item.card.serialEncrypted), encKey) || row.votersCodeMasked;
        }
        return { ...row, exportCodeVal: codeVal };
      });
    } else if (canonicalMode === 'registered_voters') {
      const voters = getScopedNormalVoters(
        requestedElectionId === 'all' ? 'all' : targetElectionId,
        memoryStore.elections
      );
      rowsRaw = voters.map((v: any) => {
        const vElec = findElectionForVoter(memoryStore, v) || targetElection;
        const row = buildNormalVoterRow(v, vElec);
        let codeVal = row.hasVotersCode ? 'GVOX-••••-•••• (Protected)' : 'Not Generated';
        if (includeCodes) {
          codeVal = decryptPinForRetry(v.registrationPinCiphertext) || codeVal;
        }
        return { ...row, exportCodeVal: codeVal };
      });
    }

    const filteredRows = rowsRaw.filter((r) => {
      if (reportType === 'unsent' && r.canonicalSmsStatus !== 'not_sent') return false;
      if (
        reportType === 'failed' &&
        r.canonicalSmsStatus !== 'failed' &&
        r.canonicalSmsStatus !== 'retry_required'
      ) {
        return false;
      }
      const dateCandidate = r.sentAt || r.registeredAt || '';
      if ((fromDate || toDate) && !matchDateRange(dateCandidate, fromDate, toDate)) return false;
      return true;
    });

    const headers = [
      'Full Name',
      'Registered Phone',
      'Voter ID',
      'Voters Code',
      'Election',
      'Registration Status',
      'SMS Status',
      'Attempts',
      'Sent At',
      'Provider Reference',
      'Error Message',
      'Initiated By',
    ];

    const tableRows = filteredRows.map((r) => [
      r.fullName,
      r.phoneNumber || '—',
      r.voterId || '—',
      r.exportCodeVal,
      r.electionName,
      r.registrationStatus,
      r.smsStatusLabel,
      String(r.attempts || 0),
      r.sentAt || 'Not Sent',
      r.providerMessageId || '—',
      r.errorMessage || '',
      r.initiatedBy || '—',
    ]);

    const actorName = String(session.user?.name || session.user?.username || 'Administrator');
    await recordCredentialAuditLog({
      memoryStore,
      actorName,
      actorRole: String(session.user?.role || '').toLowerCase() === 'super_admin' ? 'Super Admin' : 'Admin',
      action: 'CREDENTIAL_SMS_REPORT_EXPORTED',
      electionId: targetElectionId,
      details: `Exported ${reportType.toUpperCase()} Voter Credentials SMS report (${format.toUpperCase()}, ${filteredRows.length} row(s), includeCodes=${includeCodes}).`,
      ipAddress: getClientIp(req),
      broadcastDataChange,
    });
    await recordSmsAudit(memoryStore, {
      actorId: session.userId,
      actorName,
      actorRole: String(session.user?.role || 'admin'),
      action: 'CREDENTIAL_SMS_REPORT_EXPORTED',
      electionId: targetElectionId,
      details: `Exported ${reportType} report (${format.toUpperCase()}, ${filteredRows.length} record(s)).`,
      ipAddress: getClientIp(req),
    });

    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'excel') {
      const xml = buildExcelSpreadsheetXml(`Credentials_${reportType}`, headers, tableRows);
      res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="gvox_voter_credentials_sms_${reportType}_${stamp}.xls"`
      );
      res.setHeader('Cache-Control', 'no-store, private');
      return res.send(xml);
    }

    const csvLines = [
      headers.map(escapeCsvCell).join(','),
      ...tableRows.map((row) => row.map(escapeCsvCell).join(',')),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="gvox_voter_credentials_sms_${reportType}_${stamp}.csv"`
    );
    res.setHeader('Cache-Control', 'no-store, private');
    return res.send(csvLines.join('\r\n'));
  });
}
