import express from 'express';
import crypto from 'crypto';
import {
  getSupabaseClient,
  persistScratchCardBatchAtomically,
  persistToSupabase,
} from './db.js';
import { isElectionVotingActiveNow } from './registrationCredentials.js';
import { normalizeNigerianProviderPhone } from './smsService.js';
import {
  INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
  isScratchCardMode,
  isScratchCardOnlyMode,
  isScratchCardPhoneMode,
  supportsBulkAnonymousScratchCards,
} from './votingModeUtils.js';

const SCRATCH_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SCRATCH_DIGITS = '0123456789';

type SlotType = 'L' | 'D';

// Varied alphabetic character counts and positions surrounding/interleaving exactly 4 digits
const SERIAL_LAYOUT_TEMPLATES: SlotType[][] = [
  ['L', 'L', 'D', 'D', 'D', 'D', 'L'],             // e.g. GVOXAB4821K
  ['D', 'L', 'D', 'D', 'D', 'L'],                  // e.g. GVOX7M2946Q
  ['L', 'L', 'D', 'D', 'D', 'D', 'L', 'L'],        // e.g. GVOXPL6382XZ
  ['L', 'D', 'D', 'L', 'D', 'D', 'L'],             // e.g. GVOXA48M21K
  ['L', 'D', 'D', 'D', 'D', 'L', 'L'],             // e.g. GVOXK4821XR
  ['D', 'D', 'L', 'D', 'D', 'L', 'L'],             // e.g. GVOX48K21XZ
  ['L', 'L', 'D', 'D', 'L', 'D', 'D'],             // e.g. GVOXAB48M21
  ['L', 'L', 'L', 'D', 'D', 'D', 'D', 'L'],        // e.g. GVOXABK4821R
  ['L', 'D', 'L', 'D', 'D', 'D', 'L'],             // e.g. GVOXK7M294Q
  ['L', 'L', 'D', 'D', 'D', 'L', 'D'],             // e.g. GVOXPL638Z2
];

export function normalizeScratchCardSerial(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function isValidScratchCardFormat(serial: string): boolean {
  if (!serial || !serial.startsWith('GVOX')) return false;
  const suffix = serial.slice(4);
  if (!/^[A-Z0-9]{6,10}$/.test(suffix)) return false;
  const digitMatches = suffix.match(/\d/g) || [];
  const letterMatches = suffix.match(/[A-Z]/g) || [];
  return digitMatches.length === 4 && letterMatches.length >= 2;
}

export function maskScratchCardSerial(serial: string): string {
  const norm = normalizeScratchCardSerial(serial);
  if (!norm.startsWith('GVOX') || norm.length < 7) return 'GVOX••••••';
  return `GVOX••••${norm.slice(-2)}`;
}

export async function resolveScratchCardHmacSecret(memoryStore: any): Promise<string> {
  const envSecret = String(process.env.SCRATCH_CARD_HMAC_SECRET || '').trim();
  if (envSecret) return envSecret;

  if (!Array.isArray(memoryStore.systemMeta)) {
    memoryStore.systemMeta = [];
  }

  let meta = memoryStore.systemMeta.find((m: any) => m && m.id === 'scratch_card_hmac_key');
  if (meta?.secret) {
    return String(meta.secret);
  }

  const client = await getSupabaseClient();
  if (client) {
    try {
      const { data } = await client
        .from('system_meta')
        .select('id, data')
        .eq('id', 'scratch_card_hmac_key')
        .maybeSingle();
      if (data?.data?.secret) {
        memoryStore.systemMeta.push(data.data);
        return String(data.data.secret);
      }
    } catch {
      // Fall through to key generation
    }
  }

  const generatedSecret = crypto.randomBytes(32).toString('hex');
  meta = {
    id: 'scratch_card_hmac_key',
    secret: generatedSecret,
    createdAt: new Date().toISOString(),
  };
  memoryStore.systemMeta.push(meta);
  await persistToSupabase('system_meta', meta.id, meta).catch(() => false);
  return generatedSecret;
}

export function hashScratchCardSerial(normalizedSerial: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`gvox-scratch-card:${normalizedSerial}`)
    .digest('hex');
}

export function generateCryptographicScratchSerial(): string {
  const template =
    SERIAL_LAYOUT_TEMPLATES[crypto.randomInt(0, SERIAL_LAYOUT_TEMPLATES.length)];
  let suffix = '';
  for (const slot of template) {
    if (slot === 'D') {
      suffix += SCRATCH_DIGITS[crypto.randomInt(0, SCRATCH_DIGITS.length)];
    } else {
      suffix += SCRATCH_LETTERS[crypto.randomInt(0, SCRATCH_LETTERS.length)];
    }
  }
  const serial = `GVOX${suffix}`;
  if (!isValidScratchCardFormat(serial)) {
    return generateCryptographicScratchSerial();
  }
  return serial;
}

export function sanitizeScratchCardForAdmin(card: any) {
  if (!card) return null;
  const rawStatus = String(card.status || 'UNUSED').toUpperCase();
  const status =
    rawStatus === 'USED' || rawStatus === 'REVOKED' || rawStatus === 'PENDING_APPROVAL'
      ? rawStatus
      : 'UNUSED';
  return {
    id: String(card.id),
    electionId: String(card.electionId || ''),
    batchId: String(card.batchId || ''),
    maskedSerial: String(card.maskedSerial || 'GVOX••••••'),
    status,
    credentialType:
      card.credentialType ||
      (card.normalizedPhone ? 'PHONE_LINKED_SCRATCH_CARD' : 'SCRATCH_CARD_ONLY'),
    createdAt: card.createdAt || '',
    activatedAt: card.activatedAt || null,
    usedAt: card.usedAt || null,
    revokedAt: card.revokedAt || null,
    revokedBy: card.revokedBy || null,
    revokeReason: card.revokeReason || null,
    requestId: card.requestId || undefined,
    allocationId: card.allocationId || undefined,
    teamLeadId: card.teamLeadId || undefined,
    teamLeadName: card.teamLeadName || undefined,
    assignedDelegateName: card.assignedDelegateName || undefined,
    assignedPhone: card.assignedPhone || undefined,
    normalizedPhone: card.normalizedPhone || undefined,
  };
}

export function isVotingAuthModeLocked(
  memoryStore: any,
  targetElection: any
): {
  locked: boolean;
  hardBallotLock?: boolean;
  registrationStarted?: boolean;
  votingStarted?: boolean;
  canSuperAdminOverride?: boolean;
  reason?: string;
} {
  if (!targetElection) return { locked: false, canSuperAdminOverride: true };
  const electionId = targetElection.id || targetElection._id;

  const hasVotes = (memoryStore.votes || []).some(
    (v: any) => v && (v.electionId === electionId || (!v.electionId && targetElection.status === 'active'))
  );
  if (hasVotes) {
    return {
      locked: true,
      hardBallotLock: true,
      votingStarted: true,
      canSuperAdminOverride: false,
      reason: 'Voting authentication method cannot be changed after votes have been recorded.',
    };
  }

  const hasCheckouts = (memoryStore.checkouts || []).some(
    (c: any) => c && c.electionId === electionId
  );
  if (hasCheckouts) {
    return {
      locked: true,
      hardBallotLock: true,
      votingStarted: true,
      canSuperAdminOverride: false,
      reason: 'Voting authentication method cannot be changed after ballots have been submitted.',
    };
  }

  if (targetElection.status === 'closed') {
    return {
      locked: true,
      hardBallotLock: true,
      canSuperAdminOverride: false,
      reason: 'Voting authentication method is locked because this election has closed.',
    };
  }

  if (targetElection.status === 'active') {
    const startMs = targetElection.startDate ? new Date(targetElection.startDate).getTime() : 0;
    if (!Number.isFinite(startMs) || startMs <= Date.now()) {
      return {
        locked: true,
        hardBallotLock: false,
        votingStarted: true,
        canSuperAdminOverride: true,
        reason:
          'Voting method is locked because voting has commenced (only an authorized Super Admin may override before any votes exist).',
      };
    }
  }

  // Lock once voter registration or scratch card / delegate issuance has started for this election
  const hasRegisteredVoters = (memoryStore.voters || []).some(
    (v: any) => v && !v.isCandidateVoter && (!v.electionId || v.electionId === electionId)
  );
  const hasScratchCards = (memoryStore.scratchCards || []).some(
    (c: any) => c && c.electionId === electionId && c.status !== 'REVOKED'
  );
  const hasDelegateSubmissions = (memoryStore.delegateSubmissions || []).some(
    (s: any) => s && s.electionId === electionId && s.status !== 'rejected'
  );
  const hasCommunityDelegates = (memoryStore.communityDelegates || []).some(
    (d: any) => d && d.electionId === electionId && d.approvalStatus !== 'rejected' && d.approvalStatus !== 'draft'
  );
  const hasDelegateRegCodes = (memoryStore.delegateRegistrationCodes || []).some(
    (c: any) => c && c.electionId === electionId && !c.isRevoked
  );
  const hasScratchRequests = (memoryStore.teamLeadScratchCardRequests || []).some(
    (r: any) => r && r.electionId === electionId && r.status !== 'REJECTED'
  );

  if (
    hasRegisteredVoters ||
    hasScratchCards ||
    hasDelegateSubmissions ||
    hasCommunityDelegates ||
    hasDelegateRegCodes ||
    hasScratchRequests
  ) {
    return {
      locked: true,
      hardBallotLock: false,
      registrationStarted: true,
      canSuperAdminOverride: true,
      reason:
        'Voting method is locked because voter registration or credential issuance has already started (only an authorized Super Admin may override before any votes exist).',
    };
  }

  return { locked: false, canSuperAdminOverride: true };
}

// Per-IP rate limiter for scratch card verification attempts
const scratchVerifyAttemptsByIp = new Map<string, number[]>();
const SCRATCH_RATE_WINDOW_MS = 5 * 60 * 1000;
const SCRATCH_RATE_MAX_ATTEMPTS = 20;

function checkScratchRateLimit(ip: string): boolean {
  const now = Date.now();
  const key = ip || 'unknown';
  const prev = (scratchVerifyAttemptsByIp.get(key) || []).filter(
    (ts) => now - ts < SCRATCH_RATE_WINDOW_MS
  );
  if (prev.length >= SCRATCH_RATE_MAX_ATTEMPTS) {
    scratchVerifyAttemptsByIp.set(key, prev);
    return false;
  }
  prev.push(now);
  scratchVerifyAttemptsByIp.set(key, prev);
  if (scratchVerifyAttemptsByIp.size > 2000) {
    for (const [k, list] of scratchVerifyAttemptsByIp.entries()) {
      if (list.every((ts) => now - ts >= SCRATCH_RATE_WINDOW_MS)) {
        scratchVerifyAttemptsByIp.delete(k);
      }
    }
  }
  return true;
}

export interface ScratchCardRouterDeps {
  memoryStore: any;
  getSessionFromRequest: (req: express.Request) => any;
  createSessionToken: (role: 'admin' | 'staff' | 'voter' | 'team_lead', user: any) => string;
  broadcastDataChange: (event: string, payload?: Record<string, any>) => void;
  ensureDatabaseHydrated: () => Promise<boolean>;
}

export function createScratchCardRouter(deps: ScratchCardRouterDeps): express.Router {
  const router = express.Router();
  const {
    memoryStore,
    getSessionFromRequest,
    createSessionToken,
    broadcastDataChange,
    ensureDatabaseHydrated,
  } = deps;

  function requireAdminWrite(req: express.Request, res: express.Response): any | null {
    const session = getSessionFromRequest(req);
    if (!session || session.role !== 'admin') {
      res.status(401).json({
        success: false,
        message: 'Administrator authentication is required.',
      });
      return null;
    }
    const adminRole = String((session.user as any)?.role || 'admin').toLowerCase();
    if (adminRole === 'observer') {
      res.status(403).json({
        success: false,
        message: 'Observer accounts do not have permission to modify scratch card records.',
      });
      return null;
    }
    return session;
  }

  function computeSummaryAndBatches(electionId: string) {
    const allBatches = Array.isArray(memoryStore.scratchCardBatches)
      ? memoryStore.scratchCardBatches
      : [];
    const allCards = Array.isArray(memoryStore.scratchCards) ? memoryStore.scratchCards : [];

    const elecBatches = allBatches.filter((b: any) => b && b.electionId === electionId);
    const elecCards = allCards.filter((c: any) => c && c.electionId === electionId);

    const batchesWithCounts = elecBatches
      .map((b: any) => {
        const bCards = elecCards.filter((c: any) => c.batchId === b.id);
        return {
          ...b,
          pendingApprovalCount: bCards.filter((c: any) => c.status === 'PENDING_APPROVAL').length,
          unusedCount: bCards.filter((c: any) => c.status === 'UNUSED').length,
          usedCount: bCards.filter((c: any) => c.status === 'USED').length,
          revokedCount: bCards.filter((c: any) => c.status === 'REVOKED').length,
        };
      })
      .sort(
        (a: any, b: any) =>
          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );

    const summary = {
      electionId,
      totalBatches: elecBatches.length,
      totalRequested: elecBatches.reduce((sum: number, b: any) => sum + Number(b.totalRequested || 0), 0),
      totalGenerated: elecCards.length,
      pendingApprovalCount: elecCards.filter((c: any) => c.status === 'PENDING_APPROVAL').length,
      unusedCount: elecCards.filter((c: any) => c.status === 'UNUSED').length,
      usedCount: elecCards.filter((c: any) => c.status === 'USED').length,
      revokedCount: elecCards.filter((c: any) => c.status === 'REVOKED').length,
      latestGeneratedAt: batchesWithCounts[0]?.createdAt || null,
    };

    return { batches: batchesWithCounts, elecCards, summary };
  }

  // GET /api/admin/scratch-cards
  router.get('/admin/scratch-cards', async (req, res) => {
    try {
      await ensureDatabaseHydrated().catch(() => false);
      const session = getSessionFromRequest(req);
      if (!session || session.role !== 'admin') {
        return res.status(401).json({
          success: false,
          message: 'Administrator authentication is required to view scratch card records.',
        });
      }

      const activeElection =
        (memoryStore.elections || []).find((e: any) => e.status === 'active') ||
        (memoryStore.elections || [])[0];
      const requestedElectionId = String(req.query.electionId || activeElection?.id || '').trim();
      const targetElection =
        (memoryStore.elections || []).find(
          (e: any) => e.id === requestedElectionId || e._id === requestedElectionId
        ) || activeElection;

      if (!targetElection) {
        return res.status(404).json({ success: false, message: 'Election not found.' });
      }

      const electionId = targetElection.id || requestedElectionId;
      const { batches, elecCards, summary } = computeSummaryAndBatches(electionId);

      const batchFilter = String(req.query.batchId || '').trim();
      const statusFilter = String(req.query.status || '').trim().toUpperCase();
      const searchFilter = String(req.query.search || '').trim().toLowerCase();
      const dateFrom = String(req.query.dateFrom || '').trim();
      const dateTo = String(req.query.dateTo || '').trim();

      let filteredCards = elecCards;
      if (batchFilter && batchFilter !== 'all') {
        filteredCards = filteredCards.filter((c: any) => c.batchId === batchFilter);
      }
      if (statusFilter && statusFilter !== 'ALL') {
        filteredCards = filteredCards.filter((c: any) => String(c.status || '').toUpperCase() === statusFilter);
      }
      if (searchFilter) {
        filteredCards = filteredCards.filter(
          (c: any) =>
            String(c.id || '').toLowerCase().includes(searchFilter) ||
            String(c.maskedSerial || '').toLowerCase().includes(searchFilter) ||
            String(c.batchId || '').toLowerCase().includes(searchFilter)
        );
      }
      if (dateFrom) {
        const fromMs = new Date(dateFrom).getTime();
        if (Number.isFinite(fromMs)) {
          filteredCards = filteredCards.filter(
            (c: any) => new Date(c.createdAt || 0).getTime() >= fromMs
          );
        }
      }
      if (dateTo) {
        const toMs = new Date(dateTo).getTime();
        if (Number.isFinite(toMs)) {
          filteredCards = filteredCards.filter(
            (c: any) => new Date(c.createdAt || 0).getTime() <= toMs + 86400000
          );
        }
      }

      const sortedCards = [...filteredCards]
        .sort(
          (a: any, b: any) =>
            new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        )
        .map(sanitizeScratchCardForAdmin)
        .filter(Boolean);

      return res.json({
        success: true,
        electionId,
        electionTitle: targetElection.title || '',
        votingAuthMode: targetElection.votingAuthMode || 'registered_voters',
        summary,
        batches,
        cards: sortedCards,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Failed to load scratch card records.',
      });
    }
  });

  // POST /api/admin/scratch-cards/generate
  router.post('/admin/scratch-cards/generate', async (req, res) => {
    try {
      await ensureDatabaseHydrated().catch(() => false);
      const session = requireAdminWrite(req, res);
      if (!session) return;

      const { electionId, quantity, batchName, description } = req.body || {};
      const activeElection =
        (memoryStore.elections || []).find((e: any) => e.status === 'active') ||
        (memoryStore.elections || [])[0];
      const targetElection =
        (memoryStore.elections || []).find(
          (e: any) => e.id === electionId || e._id === electionId
        ) || activeElection;

      if (!targetElection) {
        return res.status(404).json({ success: false, message: 'Selected election not found.' });
      }

      const effectiveMode = targetElection.votingAuthMode || 'registered_voters';
      if (!supportsBulkAnonymousScratchCards(effectiveMode)) {
        return res.status(403).json({
          success: false,
          code: 'INACTIVE_REGISTRATION_WORKFLOW',
          error: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
          message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
        });
      }

      const qty = Number(quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 10000) {
        return res.status(400).json({
          success: false,
          message: 'Please enter a whole number of scratch cards between 1 and 10,000.',
        });
      }

      const targetElectionId = targetElection.id || electionId;
      const client = await getSupabaseClient();
      const existingHashes = new Set<string>(
        (memoryStore.scratchCards || [])
          .map((c: any) => String(c?.serialHash || ''))
          .filter(Boolean)
      );

      // Ensure global uniqueness against database across all batches and elections
      if (client) {
        try {
          const { data: remoteHashes } = await client
            .from('scratch_cards')
            .select('data->>serialHash')
            .limit(50000);
          if (Array.isArray(remoteHashes)) {
            for (const row of remoteHashes as any[]) {
              const h = row?.serialHash || Object.values(row || {})[0];
              if (h) existingHashes.add(String(h));
            }
          }
        } catch {
          // Local memoryStore set + unique DB constraint protect uniqueness
        }
      }

      const hmacSecret = await resolveScratchCardHmacSecret(memoryStore);
      const timestamp = new Date().toISOString();
      const existingBatchCount = (memoryStore.scratchCardBatches || []).filter(
        (b: any) => b && b.electionId === targetElectionId
      ).length;
      const batchId = `scb-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const cleanBatchName =
        String(batchName || '').trim() || `Batch #${existingBatchCount + 1}`;
      const cleanDescription = String(description || '').trim();
      const adminName = String((session.user as any)?.name || 'Administrator');
      const adminId = String((session.user as any)?.id || session.userId || 'admin-1');

      const cardsToPersist: any[] = [];
      const printableCards: any[] = [];

      for (let i = 0; i < qty; i++) {
        let serial = generateCryptographicScratchSerial();
        let serialHash = hashScratchCardSerial(serial, hmacSecret);
        let guard = 0;
        while (existingHashes.has(serialHash)) {
          guard++;
          if (guard > 50) {
            throw new Error('Unable to guarantee unique scratch card serial collision avoidance.');
          }
          serial = generateCryptographicScratchSerial();
          serialHash = hashScratchCardSerial(serial, hmacSecret);
        }
        existingHashes.add(serialHash);

        const maskedSerial = maskScratchCardSerial(serial);
        const cardId = `sc-${Date.now()}-${String(i + 1).padStart(4, '0')}-${crypto
          .randomBytes(3)
          .toString('hex')}`;

        cardsToPersist.push({
          id: cardId,
          electionId: targetElectionId,
          batchId,
          credentialType: 'SCRATCH_CARD_ONLY',
          maskedSerial,
          serialHash,
          status: 'UNUSED',
          createdAt: timestamp,
          usedAt: null,
          revokedAt: null,
          revokedBy: null,
          revokeReason: null,
        });

        printableCards.push({
          id: cardId,
          serialNumber: serial,
          maskedSerial,
          batchId,
          electionId: targetElectionId,
          credentialType: 'SCRATCH_CARD_ONLY',
          status: 'UNUSED',
          createdAt: timestamp,
        });
      }

      const batchRecord = {
        id: batchId,
        electionId: targetElectionId,
        electionTitle: targetElection.title || 'Election',
        batchName: cleanBatchName,
        description: cleanDescription,
        totalRequested: qty,
        totalGenerated: cardsToPersist.length,
        createdBy: adminName,
        createdById: adminId,
        createdAt: timestamp,
      };

      const persistRes = await persistScratchCardBatchAtomically(
        batchRecord,
        cardsToPersist,
        memoryStore
      );

      if (!persistRes.success) {
        return res.status(500).json({
          success: false,
          message: persistRes.error || 'Failed to store scratch card batch. No cards were saved.',
        });
      }

      const clientIp =
        (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';
      const auditEntry = {
        id: `log-scgen-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName: adminName,
        actorRole:
          String((session.user as any)?.role || '').toLowerCase() === 'super_admin'
            ? 'Super Admin'
            : 'Admin',
        action: 'SCRATCH_CARD_BATCH_GENERATED',
        details: `Generated ${cardsToPersist.length} G-VOX scratch card(s) for "${targetElection.title}" (Batch: ${cleanBatchName}, ID: ${batchId}).`,
        ipAddress: clientIp,
        timestamp,
        type: 'election',
      };
      if (!Array.isArray(memoryStore.auditLogs)) memoryStore.auditLogs = [];
      memoryStore.auditLogs.unshift(auditEntry);
      await persistToSupabase('audit_logs', auditEntry.id, auditEntry).catch(() => false);

      const { summary } = computeSummaryAndBatches(targetElectionId);

      broadcastDataChange('scratch_cards_generated', {
        electionId: targetElectionId,
        batchId,
        totalGenerated: cardsToPersist.length,
      });

      return res.json({
        success: true,
        message: `Successfully generated ${cardsToPersist.length} unique scratch card(s).`,
        batch: {
          ...batchRecord,
          unusedCount: cardsToPersist.length,
          usedCount: 0,
          revokedCount: 0,
        },
        summary,
        generatedCards: printableCards,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Scratch card generation failed.',
      });
    }
  });

  // POST /api/admin/scratch-cards/:cardId/revoke
  router.post('/admin/scratch-cards/:cardId/revoke', async (req, res) => {
    try {
      await ensureDatabaseHydrated().catch(() => false);
      const session = requireAdminWrite(req, res);
      if (!session) return;

      const cardId = String(req.params.cardId || '').trim();
      const reason = String(req.body?.reason || '').trim() || 'Revoked by administrator';

      if (!Array.isArray(memoryStore.scratchCards)) {
        memoryStore.scratchCards = [];
      }
      const idx = memoryStore.scratchCards.findIndex((c: any) => c && c.id === cardId);
      if (idx === -1) {
        return res.status(404).json({ success: false, message: 'Scratch card not found.' });
      }

      const card = memoryStore.scratchCards[idx];
      if (card.status === 'USED') {
        return res.status(400).json({
          success: false,
          message: 'Used scratch cards cannot be revoked or reactivated.',
        });
      }
      if (card.status === 'REVOKED') {
        return res.status(400).json({
          success: false,
          message: 'This scratch card is already revoked.',
        });
      }

      const timestamp = new Date().toISOString();
      const adminName = String((session.user as any)?.name || 'Administrator');
      const updated = {
        ...card,
        status: 'REVOKED',
        revokedAt: timestamp,
        revokedBy: adminName,
        revokeReason: reason,
      };

      const client = await getSupabaseClient();
      if (client) {
        const { data: rows, error } = await client
          .from('scratch_cards')
          .update({ data: updated, updated_at: timestamp })
          .eq('id', card.id)
          .filter('data->>status', 'eq', 'UNUSED')
          .select('id');
        if (error) {
          return res.status(500).json({ success: false, message: error.message });
        }
        if (!rows || rows.length === 0) {
          return res.status(409).json({
            success: false,
            message: 'Card status changed concurrently (already used or revoked).',
          });
        }
      }

      memoryStore.scratchCards[idx] = updated;

      const auditEntry = {
        id: `log-screv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName: adminName,
        actorRole: 'Admin',
        action: 'SCRATCH_CARD_REVOKED',
        details: `Revoked unused scratch card ${card.maskedSerial} (ID: ${card.id}). Reason: ${reason}.`,
        timestamp,
        type: 'election',
      };
      if (!Array.isArray(memoryStore.auditLogs)) memoryStore.auditLogs = [];
      memoryStore.auditLogs.unshift(auditEntry);
      await persistToSupabase('audit_logs', auditEntry.id, auditEntry).catch(() => false);

      broadcastDataChange('scratch_card_updated', {
        electionId: card.electionId,
        cardId: card.id,
        status: 'REVOKED',
      });

      return res.json({
        success: true,
        message: `Scratch card ${card.maskedSerial} revoked successfully.`,
        card: sanitizeScratchCardForAdmin(updated),
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Failed to revoke scratch card.',
      });
    }
  });

  // POST /api/admin/scratch-cards/batches/:batchId/revoke-unused
  router.post('/admin/scratch-cards/batches/:batchId/revoke-unused', async (req, res) => {
    try {
      await ensureDatabaseHydrated().catch(() => false);
      const session = requireAdminWrite(req, res);
      if (!session) return;

      const batchId = String(req.params.batchId || '').trim();
      const reason =
        String(req.body?.reason || '').trim() || 'Batch unused cards revoked by administrator';

      if (!Array.isArray(memoryStore.scratchCards)) {
        memoryStore.scratchCards = [];
      }

      const targets = memoryStore.scratchCards.filter(
        (c: any) => c && c.batchId === batchId && c.status === 'UNUSED'
      );
      if (targets.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No unused cards remain in this batch to revoke.',
        });
      }

      const timestamp = new Date().toISOString();
      const adminName = String((session.user as any)?.name || 'Administrator');
      const client = await getSupabaseClient();
      let revokedCount = 0;

      for (const card of targets) {
        const updated = {
          ...card,
          status: 'REVOKED',
          revokedAt: timestamp,
          revokedBy: adminName,
          revokeReason: reason,
        };
        if (client) {
          const { data: rows } = await client
            .from('scratch_cards')
            .update({ data: updated, updated_at: timestamp })
            .eq('id', card.id)
            .filter('data->>status', 'eq', 'UNUSED')
            .select('id');
          if (!rows || rows.length === 0) continue;
        }
        const idx = memoryStore.scratchCards.findIndex((c: any) => c && c.id === card.id);
        if (idx >= 0) memoryStore.scratchCards[idx] = updated;
        revokedCount++;
      }

      const auditEntry = {
        id: `log-scbrev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName: adminName,
        actorRole: 'Admin',
        action: 'SCRATCH_CARD_BATCH_UNUSED_REVOKED',
        details: `Revoked ${revokedCount} unused scratch card(s) in batch ${batchId}. Reason: ${reason}.`,
        timestamp,
        type: 'election',
      };
      if (!Array.isArray(memoryStore.auditLogs)) memoryStore.auditLogs = [];
      memoryStore.auditLogs.unshift(auditEntry);
      await persistToSupabase('audit_logs', auditEntry.id, auditEntry).catch(() => false);

      broadcastDataChange('scratch_card_updated', {
        batchId,
        revokedCount,
      });

      return res.json({
        success: true,
        revokedCount,
        message: `Revoked ${revokedCount} unused scratch card(s) in this batch.`,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Failed to revoke unused batch cards.',
      });
    }
  });

  // POST /api/auth/scratch-card-login
  // Verifies serial WITHOUT marking the card USED (card only becomes USED atomically on ballot cast)
  router.post('/auth/scratch-card-login', async (req, res) => {
    try {
      await ensureDatabaseHydrated().catch(() => false);
      const clientIp =
        (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1';

      if (!checkScratchRateLimit(clientIp)) {
        return res.status(429).json({
          success: false,
          message:
            'Too many scratch card verification attempts. Please wait a few minutes before retrying.',
        });
      }

      const { serialNumber, phoneNumber, electionId } = req.body || {};
      const normalizedSerial = normalizeScratchCardSerial(serialNumber);
      const rawPhone = String(phoneNumber || '').trim();
      const normalizedPhoneObj = rawPhone ? normalizeNigerianProviderPhone(rawPhone) : null;
      const normalizedInputPhone = normalizedPhoneObj?.valid ? normalizedPhoneObj.e164Phone : rawPhone;

      if (!normalizedSerial) {
        return res.status(400).json({
          success: false,
          message: 'Please enter your G-VOX scratch card serial number.',
        });
      }

      const activeElection =
        (memoryStore.elections || []).find((e: any) => e.status === 'active') ||
        (memoryStore.elections || [])[0];
      const targetElection =
        (electionId
          ? (memoryStore.elections || []).find(
              (e: any) => e.id === electionId || e._id === electionId
            )
          : null) || activeElection;

      if (!targetElection) {
        return res.status(404).json({
          success: false,
          message: 'No election configuration found.',
        });
      }

      const effectiveMode = targetElection.votingAuthMode || 'registered_voters';
      if (!isScratchCardMode(effectiveMode)) {
        return res.status(403).json({
          success: false,
          message:
            'This election uses Normal Registered Voter authentication and does not accept scratch cards.',
        });
      }

      if (isScratchCardPhoneMode(effectiveMode) && !rawPhone) {
        return res.status(400).json({
          success: false,
          message:
            'Please enter both your registered phone number and your G-VOX scratch card serial number.',
        });
      }

      const windowState = isElectionVotingActiveNow(targetElection);
      if (!windowState.active) {
        return res.status(403).json({
          success: false,
          message:
            windowState.reason || 'Voting for this election is not currently open.',
        });
      }

      if (!isValidScratchCardFormat(normalizedSerial)) {
        return res.status(401).json({
          success: false,
          message:
            'Invalid phone number or scratch card serial number. Check your details and try again.',
        });
      }

      const hmacSecret = await resolveScratchCardHmacSecret(memoryStore);
      const serialHash = hashScratchCardSerial(normalizedSerial, hmacSecret);

      if (!Array.isArray(memoryStore.scratchCards)) {
        memoryStore.scratchCards = [];
      }

      let card = memoryStore.scratchCards.find((c: any) => {
        if (!c || !c.serialHash) return false;
        try {
          return crypto.timingSafeEqual(
            Buffer.from(String(c.serialHash), 'hex'),
            Buffer.from(serialHash, 'hex')
          );
        } catch {
          return false;
        }
      });

      const client = await getSupabaseClient();
      if (client) {
        const { data: dbRow } = await client
          .from('scratch_cards')
          .select('id, data')
          .filter('data->>serialHash', 'eq', serialHash)
          .maybeSingle();
        if (dbRow?.data) {
          card = { ...(dbRow.data || {}), id: String(dbRow.id) };
          const idx = memoryStore.scratchCards.findIndex((c: any) => c && c.id === card.id);
          if (idx >= 0) memoryStore.scratchCards[idx] = card;
          else memoryStore.scratchCards.push(card);
        }
      }

      const timestamp = new Date().toISOString();

      if (!card) {
        const failLog = {
          id: `log-scfail-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          actorName: 'Scratch Card Portal',
          actorRole: 'Voter',
          action: 'SCRATCH_CARD_VERIFY_FAILED',
          details: `Unrecognized scratch card serial attempt for "${targetElection.title}".`,
          ipAddress: clientIp,
          timestamp,
          type: 'auth',
        };
        if (!Array.isArray(memoryStore.auditLogs)) memoryStore.auditLogs = [];
        memoryStore.auditLogs.unshift(failLog);
        await persistToSupabase('audit_logs', failLog.id, failLog).catch(() => false);

        return res.status(401).json({
          success: false,
          message: 'Invalid phone number or scratch card serial number. Please verify and try again.',
        });
      }

      const targetElectionId = targetElection.id || targetElection._id;
      if (card.electionId !== targetElectionId) {
        return res.status(403).json({
          success: false,
          message:
            'This scratch card belongs to a different election and cannot be used for this poll.',
        });
      }

      // Enforce credential type & delegate phone-number binding strictly per voting mode
      if (isScratchCardOnlyMode(effectiveMode)) {
        if (card.normalizedPhone || card.credentialType === 'PHONE_LINKED_SCRATCH_CARD') {
          return res.status(403).json({
            success: false,
            message:
              'This scratch card is phone-linked and cannot be used in "Vote with Scratch Card Only" mode.',
          });
        }
      } else if (isScratchCardPhoneMode(effectiveMode)) {
        if (!card.normalizedPhone) {
          return res.status(403).json({
            success: false,
            message:
              'This election requires a phone-linked delegate scratch card. Anonymous bulk cards are not accepted.',
          });
        }
        if (!rawPhone || !normalizedPhoneObj?.valid || normalizedInputPhone !== String(card.normalizedPhone)) {
          const mismatchLog = {
            id: `log-scphone-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            actorName: 'Scratch Card Portal',
            actorRole: 'Voter',
            action: 'SCRATCH_CARD_PHONE_MISMATCH',
            details: `Blocked voting login for scratch card ${card.maskedSerial}: phone number did not match bound delegate.`,
            electionId: targetElectionId,
            ipAddress: clientIp,
            timestamp,
            type: 'auth',
          };
          if (!Array.isArray(memoryStore.auditLogs)) memoryStore.auditLogs = [];
          memoryStore.auditLogs.unshift(mismatchLog);
          await persistToSupabase('audit_logs', mismatchLog.id, mismatchLog).catch(() => false);
          broadcastDataChange('situation_room_event', {
            eventType: 'SCRATCH_CARD_PHONE_MISMATCH',
            electionId: targetElectionId,
          });

          return res.status(401).json({
            success: false,
            message:
              'Verification failed: Invalid registered phone number or G-VOX scratch card serial number.',
          });
        }
      } else if (card.normalizedPhone) {
        // Legacy 'scratch_card' mode: verify phone when card is bound to a delegate
        if (!rawPhone || !normalizedPhoneObj?.valid || normalizedInputPhone !== String(card.normalizedPhone)) {
          const mismatchLog = {
            id: `log-scphone-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            actorName: 'Scratch Card Portal',
            actorRole: 'Voter',
            action: 'SCRATCH_CARD_PHONE_MISMATCH',
            details: `Blocked voting login for scratch card ${card.maskedSerial}: phone number did not match bound delegate.`,
            electionId: targetElectionId,
            ipAddress: clientIp,
            timestamp,
            type: 'auth',
          };
          if (!Array.isArray(memoryStore.auditLogs)) memoryStore.auditLogs = [];
          memoryStore.auditLogs.unshift(mismatchLog);
          await persistToSupabase('audit_logs', mismatchLog.id, mismatchLog).catch(() => false);
          broadcastDataChange('situation_room_event', {
            eventType: 'SCRATCH_CARD_PHONE_MISMATCH',
            electionId: targetElectionId,
          });

          return res.status(401).json({
            success: false,
            message:
              'Verification failed: Invalid registered phone number or G-VOX scratch card serial number.',
          });
        }
      }

      if (card.status === 'PENDING_APPROVAL') {
        return res.status(403).json({
          success: false,
          message:
            'This scratch card is awaiting administrator approval and has not been activated yet.',
        });
      }

      if (card.status === 'REVOKED') {
        return res.status(403).json({
          success: false,
          message:
            'This scratch card has been revoked by the electoral administrator and cannot be used.',
        });
      }

      if (card.status === 'USED') {
        const dupScLog = {
          id: `log-scused-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          actorName: `Scratch Card (${card.maskedSerial})`,
          actorRole: 'Voter',
          action: 'SCRATCH_CARD_ALREADY_USED',
          details: `Blocked duplicate access attempt for already-used scratch card ${card.maskedSerial}.`,
          electionId: targetElectionId,
          maskedSerial: card.maskedSerial,
          ipAddress: clientIp,
          timestamp,
          type: 'security',
        };
        if (!Array.isArray(memoryStore.auditLogs)) memoryStore.auditLogs = [];
        memoryStore.auditLogs.unshift(dupScLog);
        await persistToSupabase('audit_logs', dupScLog.id, dupScLog).catch(() => false);
        broadcastDataChange('situation_room_event', {
          eventType: 'SCRATCH_CARD_ALREADY_USED',
          electionId: targetElectionId,
        });

        return res.status(403).json({
          success: false,
          hasVoted: true,
          message:
            'This scratch card has already been used to cast a vote. Each scratch card permits one vote only.',
        });
      }

      if (card.status !== 'UNUSED') {
        return res.status(403).json({
          success: false,
          message: 'This scratch card is not valid for voting.',
        });
      }

      const sessionUser = {
        id: `sc-sess-${crypto.randomBytes(8).toString('hex')}`,
        voterId: card.maskedSerial || 'GVOX••••',
        name: 'Verified Scratch Card Voter',
        fullName: 'Verified Scratch Card Voter',
        role: 'voter',
        authType: 'scratch_card' as const,
        scratchCardId: card.id,
        electionId: targetElectionId,
        maskedSerial: card.maskedSerial || 'GVOX••••',
        hasVoted: false,
        status: 'active' as const,
      };

      const token = createSessionToken('voter', sessionUser);

      const okLog = {
        id: `log-scok-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName: `Scratch Card (${card.maskedSerial})`,
        actorRole: 'Voter',
        action: 'SCRATCH_CARD_VERIFIED',
        details: `Scratch card ${card.maskedSerial} verified for "${targetElection.title}". Card remains UNUSED until ballot is submitted.`,
        electionId: targetElectionId,
        scratchCardId: card.id,
        maskedSerial: card.maskedSerial,
        ipAddress: clientIp,
        timestamp,
        type: 'auth',
      };
      if (!Array.isArray(memoryStore.auditLogs)) memoryStore.auditLogs = [];
      memoryStore.auditLogs.unshift(okLog);
      await persistToSupabase('audit_logs', okLog.id, okLog).catch(() => false);
      broadcastDataChange('situation_room_event', {
        eventType: 'SCRATCH_CARD_VERIFIED',
        electionId: targetElectionId,
      });

      return res.json({
        success: true,
        message: 'Scratch card verified. Opening your official ballot...',
        role: 'voter',
        token,
        sessionToken: token,
        user: sessionUser,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Unable to verify scratch card.',
      });
    }
  });

  return router;
}
