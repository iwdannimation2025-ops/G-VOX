import crypto from 'crypto';
import {
  executeCandidateDelegateTransaction,
  executeCandidateVoterTransaction,
  persistToSupabase,
} from './db.js';
import {
  encryptPinForRetry,
  generateUniqueVotingAccessCodeForElection,
  generateUniqueVoterIdServer,
  isElectionVotingActiveNow,
  recordCredentialAuditLog,
  sanitizeVoterForClient,
} from './registrationCredentials.js';
import {
  generateCryptographicScratchSerial,
  hashScratchCardSerial,
  maskScratchCardSerial,
  resolveScratchCardHmacSecret,
} from './scratchCards.js';
import {
  encryptScratchCardSerial,
  resolveScratchCardEncryptionKey,
} from './teamLeadScratchCards.js';
import {
  dispatchSmsViaGateway,
  getSmsConfigSummary,
  normalizeNigerianProviderPhone,
  prepareAndValidateOnePageSmsServer,
  resolveOfficialSmsLinkFromStore,
} from './smsService.js';
import {
  CanonicalVotingAuthMode,
  getVotingMethodLabel,
  normalizeCanonicalVotingMode,
} from './votingModeUtils.js';
import { formatWat12hTime, formatWatLongDate } from './scheduleUtils.js';

export const SERVER_CANDIDATE_REG_SOURCE = 'CANDIDATE_REGISTRATION' as const;

const activeCandidateAutomationLocks = new Set<string>();

export interface CandidateAutomationDeps {
  memoryStore: any;
  broadcastDataChange: (event: string, payload?: Record<string, any>) => void;
  hashPassword: (plain: string) => string;
  findElectionForVoter: (memoryStore: any, voterOrPayload: any) => any;
  normalizeE164PhoneServer: (rawInput?: string | null) => {
    valid: boolean;
    e164: string;
    reason?: string;
  };
  isValidEmailFormat: (raw?: string | null) => boolean;
  phonesMatch: (p1?: string, p2?: string) => boolean;
  emailsMatch: (e1?: string, e2?: string) => boolean;
}

export interface DetectedCandidatePolicy {
  election: any | null;
  electionId: string;
  rawVotingMode: string;
  canonicalVotingMode: CanonicalVotingAuthMode;
  votingMethodLabel: string;
}

export function resolveCandidateElectionRecord(memoryStore: any, candidate?: any): any {
  const elections = Array.isArray(memoryStore?.elections) ? memoryStore.elections : [];
  return (
    (candidate?.electionId &&
      elections.find((e: any) => String(e.id) === String(candidate.electionId))) ||
    elections.find((e: any) => e.status === 'active') ||
    elections[0] ||
    null
  );
}

export function detectElectionCandidateAutomationPolicy(
  memoryStore: any,
  candidate?: any
): DetectedCandidatePolicy {
  const election = resolveCandidateElectionRecord(memoryStore, candidate);
  const electionId = String(election?.id || election?._id || candidate?.electionId || 'elec-default');
  const rawVotingMode = String(election?.votingAuthMode || 'registered_voters').trim();
  const canonicalVotingMode = normalizeCanonicalVotingMode(rawVotingMode);
  return {
    election,
    electionId,
    rawVotingMode,
    canonicalVotingMode,
    votingMethodLabel: getVotingMethodLabel(rawVotingMode),
  };
}

export function normalizeCandidateApprovalStatus(
  candidate: any
): 'cleared' | 'pending' | 'rejected' {
  const raw = String(candidate?.status || candidate?.approvalStatus || 'cleared')
    .trim()
    .toLowerCase();
  if (raw === 'rejected' || raw === 'disqualified' || raw === 'suspended') {
    return 'rejected';
  }
  if (raw === 'pending' || raw === 'unapproved' || raw === 'submitted' || raw === 'pending_approval') {
    return 'pending';
  }
  return 'cleared';
}

export function computeAgeYearsServer(dobRaw: unknown): {
  valid: boolean;
  age: number;
  iso?: string;
} {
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

export function isVoterRegistrationWindowOpenBackend(election?: any): {
  open: boolean;
  reason?: string;
} {
  if (!election) {
    return { open: false, reason: 'No election is currently configured.' };
  }
  if (election.isWorkClosed) {
    return { open: false, reason: 'Electoral Operations are currently CLOSED.' };
  }
  if (election.votingAuthMode === 'scratch_card_only') {
    return { open: false, reason: 'Disabled for Scratch Card Only elections.' };
  }
  const nowMs = Date.now();
  const startMs = election.voterRegistrationStartDate
    ? new Date(election.voterRegistrationStartDate).getTime()
    : NaN;
  const endMs = election.voterRegistrationEndDate
    ? new Date(election.voterRegistrationEndDate).getTime()
    : NaN;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { open: false, reason: 'Schedule Not Configured' };
  }
  if (nowMs < startMs) {
    const startIso = new Date(startMs).toISOString();
    return {
      open: false,
      reason: `Opens at ${formatWat12hTime(startIso)} on ${formatWatLongDate(startIso)} (WAT).`,
    };
  }
  if (nowMs > endMs) {
    const endIso = new Date(endMs).toISOString();
    return {
      open: false,
      reason: `Closed at ${formatWat12hTime(endIso)} on ${formatWatLongDate(endIso)} (WAT).`,
    };
  }
  return { open: true };
}

function findMatchingExistingVoterForCandidate(
  deps: CandidateAutomationDeps,
  candidate: any,
  electionId: string
): { voter: any | null; conflictError?: string } {
  const voters = Array.isArray(deps.memoryStore?.voters) ? deps.memoryStore.voters : [];

  if (candidate?.linkedVoterRecordId) {
    const byRecId = voters.find(
      (v: any) =>
        isVoterInTargetElection(v, electionId) &&
        String(v.id) === String(candidate.linkedVoterRecordId)
    );
    if (byRecId) return { voter: byRecId };
  }
  if (candidate?.linkedVoterId) {
    const byVoterId = voters.find(
      (v: any) =>
        isVoterInTargetElection(v, electionId) &&
        v.voterId &&
        String(v.voterId).toUpperCase() === String(candidate.linkedVoterId).toUpperCase()
    );
    if (byVoterId) return { voter: byVoterId };
  }
  if (candidate?.id) {
    const byCandId = voters.find(
      (v: any) =>
        isVoterInTargetElection(v, electionId) &&
        v.linkedCandidateId &&
        String(v.linkedCandidateId) === String(candidate.id)
    );
    if (byCandId) return { voter: byCandId };
  }

  const candEmail = String(candidate?.email || '').trim().toLowerCase();
  const candPhone = String(candidate?.phone || '').trim();

  const emailMatch = candEmail
    ? voters.find((v: any) => isVoterInTargetElection(v, electionId) && deps.emailsMatch(v.email, candEmail))
    : null;
  const phoneMatch = candPhone
    ? voters.find(
        (v: any) =>
          isVoterInTargetElection(v, electionId) &&
          deps.phonesMatch(v.phoneNumber || v.phone, candPhone)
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

function validateMandatoryVoterFieldsForCandidate(
  deps: CandidateAutomationDeps,
  candidate: any
): {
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
  const phoneCheck = deps.normalizeE164PhoneServer(candidate?.phone);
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
  if (!deps.isValidEmailFormat(email)) missingFields.push('email');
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

function findMatchingExistingDelegateForCandidate(
  deps: CandidateAutomationDeps,
  candidate: any,
  electionId: string
): {
  allocation: any | null;
  scratchCard: any | null;
  conflictError?: string;
} {
  const allocs: any[] = Array.isArray(deps.memoryStore?.delegateScratchCardAllocations)
    ? deps.memoryStore.delegateScratchCardAllocations
    : [];
  const cards: any[] = Array.isArray(deps.memoryStore?.scratchCards)
    ? deps.memoryStore.scratchCards
    : [];
  const cardById = new Map<string, any>(cards.filter(Boolean).map((c) => [String(c.id), c]));

  const isActiveCard = (card: any) =>
    card &&
    String(card.electionId || '') === String(electionId) &&
    String(card.status || '').toUpperCase() !== 'REVOKED';

  // 1. Direct linked IDs on candidate
  if (candidate?.linkedScratchCardId) {
    const directCard = cardById.get(String(candidate.linkedScratchCardId));
    if (directCard && isActiveCard(directCard)) {
      const linkedAlloc =
        allocs.find((a) => a && String(a.id) === String(directCard.allocationId || candidate.linkedDelegateAllocationId)) ||
        null;
      return { allocation: linkedAlloc, scratchCard: directCard };
    }
  }
  if (candidate?.linkedDelegateAllocationId) {
    const directAlloc = allocs.find(
      (a) =>
        a &&
        String(a.id) === String(candidate.linkedDelegateAllocationId) &&
        String(a.electionId || '') === String(electionId)
    );
    if (directAlloc) {
      const directCard = directAlloc.cardId ? cardById.get(String(directAlloc.cardId)) || null : null;
      if (!directCard || String(directCard.status || '').toUpperCase() !== 'REVOKED') {
        return { allocation: directAlloc, scratchCard: directCard };
      }
    }
  }

  // 2. Reverse linkedCandidateId
  if (candidate?.id) {
    const byCandCard = cards.find(
      (c) => c && c.linkedCandidateId && String(c.linkedCandidateId) === String(candidate.id) && isActiveCard(c)
    );
    if (byCandCard) {
      const linkedAlloc =
        allocs.find(
          (a) =>
            a &&
            (String(a.id) === String(byCandCard.allocationId) ||
              String(a.linkedCandidateId || '') === String(candidate.id))
        ) || null;
      return { allocation: linkedAlloc, scratchCard: byCandCard };
    }
  }

  // 3. Phone number deduplication within same election
  const phoneCheck = normalizeNigerianProviderPhone(candidate?.phone || '');
  if (phoneCheck.valid && phoneCheck.e164Phone) {
    const matchingCard = cards.find(
      (c) =>
        isActiveCard(c) &&
        c.credentialType === 'PHONE_LINKED_SCRATCH_CARD' &&
        (c.normalizedPhone === phoneCheck.e164Phone ||
          deps.phonesMatch(c.normalizedPhone || c.assignedPhone, phoneCheck.e164Phone))
    );
    if (matchingCard) {
      if (
        matchingCard.linkedCandidateId &&
        candidate?.id &&
        String(matchingCard.linkedCandidateId) !== String(candidate.id)
      ) {
        return {
          allocation: null,
          scratchCard: null,
          conflictError: `Phone number ${phoneCheck.e164Phone} is already bound to another candidate's delegate scratch card (${matchingCard.maskedSerial}).`,
        };
      }
      const matchingAlloc =
        allocs.find(
          (a) =>
            a &&
            String(a.electionId || '') === String(electionId) &&
            (String(a.cardId) === String(matchingCard.id) ||
              deps.phonesMatch(a.normalizedPhone || a.phone, phoneCheck.e164Phone))
        ) || null;
      return { allocation: matchingAlloc, scratchCard: matchingCard };
    }
  }

  return { allocation: null, scratchCard: null };
}

async function generateUniqueCandidateDelegateScratchCard(
  memoryStore: any
): Promise<{
  serialNumber: string;
  serialHash: string;
  maskedSerial: string;
  serialEncrypted: string;
}> {
  const hmacSecret = await resolveScratchCardHmacSecret(memoryStore);
  const aesKey = await resolveScratchCardEncryptionKey(memoryStore);
  const usedHashes = new Set<string>(
    (memoryStore.scratchCards || [])
      .map((c: any) => String(c?.serialHash || ''))
      .filter(Boolean)
  );
  for (let attempts = 0; attempts < 60; attempts++) {
    const serialNumber = generateCryptographicScratchSerial();
    const serialHash = hashScratchCardSerial(serialNumber, hmacSecret);
    if (!usedHashes.has(serialHash)) {
      return {
        serialNumber,
        serialHash,
        maskedSerial: maskScratchCardSerial(serialNumber),
        serialEncrypted: encryptScratchCardSerial(serialNumber, aesKey),
      };
    }
  }
  throw new Error('Unable to generate unique G-VOX delegate scratch card serial. Please retry.');
}

export function buildOfficialDelegateCredentialsSmsMessage(params: {
  delegateName: string;
  electionName?: string;
  cardSerial: string;
}): string {
  const name = String(params.delegateName || 'Delegate').trim() || 'Delegate';
  const electionName = String(params.electionName || 'G-VOX Election').trim() || 'G-VOX Election';
  const serial = String(params.cardSerial || '').trim();
  return [
    'G-VOX VOTING PLATFORM',
    `Dear ${name},`,
    `Your delegate voting credential for ${electionName} is:`,
    `Scratch Card Code: ${serial}`,
    'Please keep this code secure and use it with your registered phone number to vote.',
    'Thank you.',
    'G-VOX Election Management System.',
  ].join('\n');
}

export async function dispatchCandidateDelegateScratchCardSms(params: {
  memoryStore: any;
  allocation: any;
  scratchCard: any;
  serialNumber: string;
  election: any;
  actorName: string;
  actorId?: string;
  actorRole?: string;
  allowResend?: boolean;
  ipAddress: string;
  broadcastDataChange: (event: string, payload?: Record<string, any>) => void;
}): Promise<{ status: string; logId?: string; providerMessageId?: string; error?: string }> {
  const {
    memoryStore,
    allocation,
    scratchCard,
    serialNumber,
    election,
    actorName,
    actorId,
    actorRole,
    allowResend,
    broadcastDataChange,
  } = params;
  const nowIso = new Date().toISOString();
  const smsConfig = getSmsConfigSummary();
  const delegateName = String(allocation?.delegateName || 'Delegate').trim();
  const electionName = String(election?.title || 'Official Election').trim();
  const rawPhone = String(allocation?.normalizedPhone || allocation?.phone || '').trim();
  const phoneCheck = normalizeNigerianProviderPhone(rawPhone);

  if (!Array.isArray(memoryStore.scratchCardSmsLogs)) {
    memoryStore.scratchCardSmsLogs = [];
  }
  if (!Array.isArray(memoryStore.smsDeliveryLogs)) {
    memoryStore.smsDeliveryLogs = [];
  }

  if ((!smsConfig.configured && smsConfig.mode !== 'sandbox') || !phoneCheck.valid || !phoneCheck.providerPhone) {
    return {
      status: allocation?.smsStatus || 'not_sent',
      error:
        !smsConfig.configured && smsConfig.mode !== 'sandbox'
          ? 'SMS gateway not configured in environment — credential stored ready for manual/gateway dispatch.'
          : 'Invalid phone format for SMS dispatch.',
    };
  }

  // Prevent duplicate SMS dispatch if already submitted/sent/delivered unless explicitly resent
  const existingSmsStatus = String(allocation?.smsStatus || '').toLowerCase();
  if (!allowResend && ['submitted', 'sent', 'delivered'].includes(existingSmsStatus) && allocation?.lastSmsSentAt) {
    return { status: existingSmsStatus };
  }

  const message = buildOfficialDelegateCredentialsSmsMessage({
    delegateName,
    electionName,
    cardSerial: serialNumber,
  });

  const logId = `scsms-cand-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  try {
    const gw = await dispatchSmsViaGateway(
      {
        to: phoneCheck.providerPhone,
        message,
        referenceId: logId,
        credentialType: 'SCRATCH_CARD',
        allowMultiSegment: true,
        skipSiteLinkAppend: true,
      },
      {
        recipientName: delegateName,
        messageType: 'delegate_scratch_card',
        credentialType: 'SCRATCH_CARD',
      }
    );

    const finishedIso = new Date().toISOString();
    const finalStatus = gw.success
      ? gw.status === 'delivered'
        ? 'delivered'
        : gw.status === 'sent'
        ? 'sent'
        : 'submitted'
      : gw.status === 'rejected'
      ? 'rejected'
      : 'failed';

    const nextAttempts = Number(allocation.smsAttempts || 0) + 1;
    const smsLog = {
      id: logId,
      requestId: allocation.requestId,
      allocationId: allocation.id,
      cardId: scratchCard.id,
      electionId: election?.id || allocation.electionId,
      electionTitle: electionName,
      delegateName,
      recipientName: delegateName,
      recipientPhone: phoneCheck.e164Phone || rawPhone,
      phone: phoneCheck.e164Phone || rawPhone,
      maskedSerial: scratchCard.maskedSerial,
      credentialType: 'PHONE_LINKED_SCRATCH_CARD',
      messageType: 'delegate_scratch_card',
      messageCategory: 'SCRATCH_CARD',
      status: finalStatus,
      attempts: nextAttempts,
      initiatedBy: actorName || 'Administrator',
      initiatedById: actorId || '',
      initiatedByRole: actorRole || 'Admin',
      provider: gw.provider,
      providerMessageId: gw.providerMessageId || null,
      providerResponse: gw.providerResponseRaw || gw.providerResponseCode || (gw.success ? 'HTTP 200' : 'ERROR'),
      errorMessage: gw.success ? null : gw.errorMessage || 'SMS dispatch failed',
      errorDescription: gw.success ? null : gw.errorMessage || 'SMS dispatch failed',
      sentAt: gw.success ? finishedIso : undefined,
      deliveredAt: finalStatus === 'delivered' ? finishedIso : undefined,
      createdAt: nowIso,
      updatedAt: finishedIso,
    };

    memoryStore.scratchCardSmsLogs.unshift(smsLog);
    memoryStore.smsDeliveryLogs.unshift(smsLog);
    const allocIdx = (memoryStore.delegateScratchCardAllocations || []).findIndex(
      (a: any) => a && a.id === allocation.id
    );
    if (allocIdx >= 0) {
      memoryStore.delegateScratchCardAllocations[allocIdx] = {
        ...memoryStore.delegateScratchCardAllocations[allocIdx],
        smsStatus: finalStatus,
        smsAttempts: nextAttempts,
        lastSmsSentAt: gw.success ? finishedIso : allocation.lastSmsSentAt,
        lastSmsDeliveredAt: finalStatus === 'delivered' ? finishedIso : allocation.lastSmsDeliveredAt,
        lastSmsError: gw.success ? null : gw.errorMessage || 'SMS dispatch failed',
        lastSmsProviderMessageId: gw.providerMessageId || allocation.lastSmsProviderMessageId,
        lastSmsInitiatedBy: actorName || 'Administrator',
        updatedAt: finishedIso,
      };
      await persistToSupabase(
        'delegate_scratch_card_allocations',
        allocation.id,
        memoryStore.delegateScratchCardAllocations[allocIdx]
      ).catch(() => false);
    }
    await Promise.all([
      persistToSupabase('scratch_card_sms_logs', smsLog.id, smsLog).catch(() => false),
      persistToSupabase('sms_delivery_logs', smsLog.id, smsLog).catch(() => false),
    ]);
    await recordCredentialAuditLog({
      memoryStore,
      actorName: actorName || 'Administrator',
      actorRole: actorRole || 'Admin',
      action: gw.success ? 'DELEGATE_CREDENTIAL_SMS_SENT' : 'DELEGATE_CREDENTIAL_SMS_FAILED',
      details: gw.success
        ? `Dispatched delegate credential SMS (${finalStatus.toUpperCase()}) to ${delegateName} (${phoneCheck.e164Phone || rawPhone}). Ref: ${gw.providerMessageId || logId}.`
        : `Delegate credential SMS failed for ${delegateName} (${phoneCheck.e164Phone || rawPhone}): ${gw.errorMessage || 'Unknown error'}.`,
      electionId: election?.id || allocation.electionId,
      ipAddress: params.ipAddress,
      status: gw.success ? 'SUCCESS' : 'FAILED',
      broadcastDataChange,
    });
    broadcastDataChange('scratch_card_updated', {
      electionId: election?.id || allocation.electionId,
      actorName,
      timestamp: nowIso,
    });
    return {
      status: finalStatus,
      logId,
      providerMessageId: gw.providerMessageId,
      error: gw.errorMessage,
    };
  } catch (err: any) {
    return { status: 'failed', error: err?.message || 'Delegate SMS dispatch error' };
  }
}

export interface CandidateAutomationResult {
  candidate: any;
  voter: any | null;
  delegateAllocation?: any | null;
  scratchCard?: any | null;
  votingMode: CanonicalVotingAuthMode;
  votingMethodLabel?: string;
  status: string;
  isNewVoter: boolean;
  isNewDelegate?: boolean;
  voterCardGenerated?: boolean;
  plainPin?: string;
  smsStatus?: string;
  message: string;
  transactionFailed?: boolean;
}

export async function processCandidateRegistrationByVotingMethod(
  deps: CandidateAutomationDeps,
  params: {
    candidate: any;
    actorName: string;
    ipAddress?: string;
    simulateDelegateTransactionFailure?: boolean;
  }
): Promise<CandidateAutomationResult> {
  const { memoryStore, broadcastDataChange } = deps;
  const {
    candidate,
    actorName,
    ipAddress = '127.0.0.1',
    simulateDelegateTransactionFailure = false,
  } = params;

  const lockKey = String(candidate?.id || `cand-${candidate?.phone || candidate?.email || candidate?.name}`);
  if (activeCandidateAutomationLocks.has(lockKey)) {
    return {
      candidate,
      voter: null,
      votingMode: detectElectionCandidateAutomationPolicy(memoryStore, candidate).canonicalVotingMode,
      status: candidate?.voterRegistrationStatus || 'failed',
      isNewVoter: false,
      message: 'Candidate registration automation is already running for this record.',
    };
  }

  activeCandidateAutomationLocks.add(lockKey);
  try {
    const nowIso = new Date().toISOString();
    const policy = detectElectionCandidateAutomationPolicy(memoryStore, candidate);
    const { election, electionId, canonicalVotingMode, votingMethodLabel } = policy;
    const windowState = isVoterRegistrationWindowOpenBackend(election);
    const approvalStatus = normalizeCandidateApprovalStatus(candidate);
    const candName = String(candidate?.name || candidate?.full_name || 'Candidate').trim();
    const officerLabel = actorName || 'Administrator';

    // ------------------------------------------------------------------------
    // GATE 1: REJECTED / DISQUALIFIED CANDIDATES (All Voting Modes)
    // ------------------------------------------------------------------------
    if (approvalStatus === 'rejected') {
      const updatedCand = {
        ...candidate,
        electionId,
        candidateAutomationMode: canonicalVotingMode,
        voterRegistrationStatus: 'not_eligible',
        voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
        voterRegistrationMissingFields: [],
        voterRegistrationError:
          'Disqualified or rejected candidates are excluded from automatic voter or delegate registration.',
        voterCardGenerated: false,
        voterCardStatus: canonicalVotingMode === 'registered_voters' ? 'not_eligible' : 'not_applicable',
        candidateDelegateStatus: canonicalVotingMode === 'scratch_card_phone' ? 'not_eligible' : candidate?.candidateDelegateStatus,
      };
      const auditLog = {
        id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName: officerLabel,
        actorRole: 'Admin',
        action: 'CANDIDATE_AUTO_VOTER_REG_NOT_ELIGIBLE',
        details: `Automatic registration withheld for "${candName}" (Candidate ID: ${candidate.id}) under ${votingMethodLabel} — status is ${String(candidate.status || 'rejected').toUpperCase()}.`,
        candidateId: candidate.id,
        electionId,
        votingAuthMode: canonicalVotingMode,
        registrationSource: SERVER_CANDIDATE_REG_SOURCE,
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
        votingMode: canonicalVotingMode,
        status: 'not_eligible',
        isNewVoter: false,
        message: updatedCand.voterRegistrationError,
      };
    }

    // ------------------------------------------------------------------------
    // GATE 2: PENDING APPROVAL CANDIDATES (All Voting Modes)
    // ------------------------------------------------------------------------
    if (approvalStatus === 'pending') {
      const pendingDesc =
        canonicalVotingMode === 'scratch_card_only'
          ? 'Candidate saved as Pending Approval. No voter card, Voters Code, or scratch card is required under Scratch Card Only mode.'
          : canonicalVotingMode === 'scratch_card_phone'
          ? 'Candidate saved as Pending Approval. Automatic Delegate Voting enrollment is queued until candidate approval.'
          : 'Voter enrollment and Voter Card generation are queued until candidate approval.';

      const updatedCand = {
        ...candidate,
        electionId,
        candidateAutomationMode: canonicalVotingMode,
        voterRegistrationStatus: 'pending_candidate_approval',
        voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
        voterRegistrationMissingFields: [],
        voterRegistrationError: pendingDesc,
        voterCardGenerated: false,
        voterCardStatus: canonicalVotingMode === 'scratch_card_only' ? 'not_applicable' : 'pending_approval',
        candidateDelegateStatus:
          canonicalVotingMode === 'scratch_card_phone' ? 'pending_candidate_approval' : candidate?.candidateDelegateStatus,
      };
      const auditLog = {
        id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName: officerLabel,
        actorRole: 'Admin',
        action: 'CANDIDATE_AUTO_VOTER_REG_PENDING',
        details: `Candidate "${candName}" (ID: ${candidate.id}) saved as Pending under ${votingMethodLabel}. Automatic enrollment deferred until approved.`,
        candidateId: candidate.id,
        electionId,
        votingAuthMode: canonicalVotingMode,
        registrationSource: SERVER_CANDIDATE_REG_SOURCE,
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
        votingMode: canonicalVotingMode,
        status: 'pending_candidate_approval',
        isNewVoter: false,
        message: pendingDesc,
      };
    }

    // ------------------------------------------------------------------------
    // MODE 1: SCRATCH CARD VOTING (`scratch_card_only`)
    // Strictly candidate registration only — zero voters, Voters Code, Voter Card, delegate, or scratch card
    // ------------------------------------------------------------------------
    if (canonicalVotingMode === 'scratch_card_only') {
      const updatedCand = {
        ...candidate,
        electionId,
        candidateAutomationMode: 'scratch_card_only',
        voterRegistrationStatus: 'not_required_scratch_card',
        voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
        voterRegistrationMissingFields: [],
        voterRegistrationError: undefined,
        voterCardGenerated: false,
        voterCardStatus: 'not_applicable',
        candidateDelegateStatus: 'not_applicable',
      };
      const auditLog = {
        id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName: officerLabel,
        actorRole: 'Admin',
        action: 'CANDIDATE_REGISTERED_SCRATCH_CARD_ONLY',
        details: `Candidate "${candName}" (${candidate.id}) approved and registered under ${votingMethodLabel}. Candidate registration completed only — zero voter records, Voters Codes, Voter Cards, delegates, or scratch cards generated.`,
        candidateId: candidate.id,
        electionId,
        votingAuthMode: 'scratch_card_only',
        registrationSource: SERVER_CANDIDATE_REG_SOURCE,
        result: 'SUCCESS_CANDIDATE_ONLY',
        ipAddress,
        timestamp: nowIso,
        type: 'candidate',
      };
      const txnRes = await executeCandidateVoterTransaction(
        { candidate: updatedCand, voter: null, auditLog },
        memoryStore
      );
      if (!txnRes.success) {
        return {
          candidate,
          voter: null,
          votingMode: 'scratch_card_only',
          status: 'failed',
          isNewVoter: false,
          transactionFailed: true,
          message: txnRes.message || 'Database failure saving candidate registration.',
        };
      }
      broadcastDataChange('candidate_updated', { candidate: updatedCand });
      broadcastDataChange('audit_log_created', { log: auditLog });
      return {
        candidate: updatedCand,
        voter: null,
        votingMode: 'scratch_card_only',
        status: 'not_required_scratch_card',
        isNewVoter: false,
        voterCardGenerated: false,
        message: 'Candidate approved. Scratch Card Voting selected — no automatic Voter Card or voter record generated.',
      };
    }

    // ------------------------------------------------------------------------
    // MODE 2: DELEGATE VOTING (`scratch_card_phone` / `scratch_card`)
    // Automatically register approved candidate as eligible delegate with phone-linked credential
    // NEVER touch Normal Registered Voters (`voters`) table or generate Voter Card
    // ------------------------------------------------------------------------
    if (canonicalVotingMode === 'scratch_card_phone') {
      if (candidate?.dateOfBirth) {
        const dobCheck = computeAgeYearsServer(candidate.dateOfBirth);
        if (dobCheck.valid && dobCheck.age < 18) {
          const updatedCand = {
            ...candidate,
            electionId,
            candidateAutomationMode: 'scratch_card_phone',
            voterRegistrationStatus: 'not_eligible',
            candidateDelegateStatus: 'not_eligible',
            voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
            voterRegistrationMissingFields: [],
            voterRegistrationError: `Candidate (${dobCheck.age} yrs) does not meet the minimum mandatory voting age of 18 years.`,
            voterCardGenerated: false,
            voterCardStatus: 'not_applicable',
          };
          const auditLog = {
            id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            actorName: officerLabel,
            actorRole: 'Admin',
            action: 'CANDIDATE_AUTO_DELEGATE_NOT_ELIGIBLE',
            details: `Delegate Voting auto-registration denied for "${candName}" (${candidate.id}): minimum age 18 requirement not met (${dobCheck.age} yrs).`,
            candidateId: candidate.id,
            electionId,
            votingAuthMode: 'scratch_card_phone',
            result: 'AGE_INELIGIBLE',
            ipAddress,
            timestamp: nowIso,
            type: 'candidate',
          };
          await executeCandidateDelegateTransaction(
            { candidate: updatedCand, auditLog },
            memoryStore
          );
          broadcastDataChange('candidate_updated', { candidate: updatedCand });
          broadcastDataChange('audit_log_created', { log: auditLog });
          return {
            candidate: updatedCand,
            voter: null,
            votingMode: 'scratch_card_phone',
            status: 'not_eligible',
            isNewVoter: false,
            isNewDelegate: false,
            message: updatedCand.voterRegistrationError,
          };
        }
      }

      // Deduplication check against existing phone-linked delegate scratch cards in this election
      const existingDelegate = findMatchingExistingDelegateForCandidate(deps, candidate, electionId);
      if (existingDelegate.conflictError) {
        const failedCand = {
          ...candidate,
          electionId,
          candidateAutomationMode: 'scratch_card_phone',
          voterRegistrationStatus: 'failed',
          candidateDelegateStatus: 'failed',
          voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
          voterRegistrationError: existingDelegate.conflictError,
          voterCardGenerated: false,
          voterCardStatus: 'not_applicable',
        };
        const failLog = {
          id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          actorName: officerLabel,
          actorRole: 'Admin',
          action: 'CANDIDATE_AUTO_DELEGATE_FAILED',
          details: `Delegate Voting auto-registration conflict for "${candName}" (${candidate.id}): ${existingDelegate.conflictError}`,
          candidateId: candidate.id,
          electionId,
          votingAuthMode: 'scratch_card_phone',
          result: 'FAILED_CONFLICT',
          ipAddress,
          timestamp: nowIso,
          type: 'candidate',
        };
        await executeCandidateDelegateTransaction({ candidate: failedCand, auditLog: failLog }, memoryStore);
        broadcastDataChange('candidate_updated', { candidate: failedCand });
        broadcastDataChange('audit_log_created', { log: failLog });
        return {
          candidate: failedCand,
          voter: null,
          votingMode: 'scratch_card_phone',
          status: 'failed',
          isNewVoter: false,
          isNewDelegate: false,
          message: existingDelegate.conflictError,
        };
      }

      if (existingDelegate.scratchCard) {
        const existingCard = existingDelegate.scratchCard;
        const existingAlloc = existingDelegate.allocation;
        const wasAlreadyCandDelegate =
          existingCard.linkedCandidateId === candidate.id &&
          existingCard.sourceType === SERVER_CANDIDATE_REG_SOURCE;

        const updatedCard = {
          ...existingCard,
          assignedDelegateName: existingCard.assignedDelegateName || candName,
          status: existingCard.status === 'PENDING_APPROVAL' ? 'UNUSED' : existingCard.status,
          activatedAt:
            existingCard.status === 'PENDING_APPROVAL'
              ? nowIso
              : existingCard.activatedAt || nowIso,
          approvedBy: existingCard.approvedBy || officerLabel,
          linkedCandidateId: candidate.id,
          linkedCandidateName: candName,
          isCandidateDelegate: true,
        };

        const updatedAlloc = existingAlloc
          ? {
              ...existingAlloc,
              delegateName: existingAlloc.delegateName || candName,
              approvalStatus: 'approved',
              rejectionReason: null,
              linkedCandidateId: candidate.id,
              linkedCandidateName: candName,
              isCandidateDelegate: true,
              updatedAt: nowIso,
            }
          : null;

        const resolvedStatus = wasAlreadyCandDelegate
          ? 'automatically_registered'
          : 'already_registered';
        const resolvedDelStatus = wasAlreadyCandDelegate
          ? 'delegate_created'
          : 'existing_delegate_linked';

        const updatedCand = {
          ...candidate,
          electionId,
          candidateAutomationMode: 'scratch_card_phone',
          voterRegistrationStatus: resolvedStatus,
          candidateDelegateStatus: resolvedDelStatus,
          voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
          linkedDelegateAllocationId: updatedAlloc?.id || existingCard.allocationId,
          linkedScratchCardId: updatedCard.id,
          linkedDelegateMaskedSerial: updatedCard.maskedSerial,
          linkedDelegatePhone: updatedCard.normalizedPhone || updatedCard.assignedPhone,
          voterRegistrationMissingFields: [],
          voterRegistrationError: undefined,
          voterCardGenerated: false,
          voterCardStatus: 'not_applicable',
          delegateRegisteredAt:
            candidate?.delegateRegisteredAt || existingAlloc?.createdAt || existingCard.createdAt || nowIso,
        };

        const auditLog = {
          id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          actorName: officerLabel,
          actorRole: 'Admin',
          action: 'CANDIDATE_EXISTING_DELEGATE_LINKED',
          details: `Approved candidate "${candName}" (${candidate.id}) linked to Delegate Voting credential ${updatedCard.maskedSerial} (${updatedCard.normalizedPhone}) in ${electionId} with zero duplicate records.`,
          candidateId: candidate.id,
          electionId,
          scratchCardId: updatedCard.id,
          allocationId: updatedAlloc?.id,
          votingAuthMode: 'scratch_card_phone',
          result: 'SUCCESS',
          ipAddress,
          timestamp: nowIso,
          type: 'candidate',
        };

        const txnRes = await executeCandidateDelegateTransaction(
          {
            candidate: updatedCand,
            scratchCard: updatedCard,
            delegateAllocation: updatedAlloc,
            isNewDelegate: false,
            auditLog,
            simulateRollbackError: simulateDelegateTransactionFailure,
          },
          memoryStore
        );

        if (!txnRes.success) {
          return {
            candidate,
            voter: null,
            votingMode: 'scratch_card_phone',
            status: 'failed',
            isNewVoter: false,
            isNewDelegate: false,
            transactionFailed: true,
            message: txnRes.message || 'Atomic transaction failed linking existing delegate.',
          };
        }

        broadcastDataChange('candidate_updated', { candidate: updatedCand });
        broadcastDataChange('scratch_card_updated', { electionId, cardId: updatedCard.id });
        broadcastDataChange('audit_log_created', { log: auditLog });

        return {
          candidate: updatedCand,
          voter: null,
          delegateAllocation: updatedAlloc,
          scratchCard: {
            id: updatedCard.id,
            maskedSerial: updatedCard.maskedSerial,
            normalizedPhone: updatedCard.normalizedPhone,
            status: updatedCard.status,
          },
          votingMode: 'scratch_card_phone',
          status: resolvedStatus,
          isNewVoter: false,
          isNewDelegate: false,
          voterCardGenerated: false,
          message: `Approved candidate linked to existing eligible Delegate record (${updatedCard.maskedSerial}) with zero duplicates.`,
        };
      }

      // Validate mandatory Delegate Voting fields (Full Name + Valid Nigerian Phone)
      const phoneCheck = normalizeNigerianProviderPhone(candidate?.phone || '');
      const missingFields: string[] = [];
      if (candName.length < 2) missingFields.push('fullName');
      if (!phoneCheck.valid || !phoneCheck.e164Phone) missingFields.push('phone');

      if (missingFields.length > 0) {
        const missingMsg = `Missing mandatory Delegate Voting fields: ${missingFields
          .map((f) => (f === 'phone' ? 'Valid Nigerian Phone Number (+234)' : 'Candidate Full Name'))
          .join(', ')}.`;
        const incompleteCand = {
          ...candidate,
          electionId,
          candidateAutomationMode: 'scratch_card_phone',
          voterRegistrationStatus: 'incomplete',
          candidateDelegateStatus: 'incomplete',
          voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
          voterRegistrationMissingFields: missingFields,
          voterRegistrationError: missingMsg,
          voterCardGenerated: false,
          voterCardStatus: 'not_applicable',
        };
        const auditLog = {
          id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          actorName: officerLabel,
          actorRole: 'Admin',
          action: 'CANDIDATE_AUTO_DELEGATE_INCOMPLETE',
          details: `Approved candidate "${candName}" (${candidate.id}) under Delegate Voting, but automatic delegate registration is INCOMPLETE: ${missingMsg}`,
          candidateId: candidate.id,
          electionId,
          missingFields,
          votingAuthMode: 'scratch_card_phone',
          result: 'INCOMPLETE',
          ipAddress,
          timestamp: nowIso,
          type: 'candidate',
        };
        await executeCandidateDelegateTransaction({ candidate: incompleteCand, auditLog }, memoryStore);
        broadcastDataChange('candidate_updated', { candidate: incompleteCand });
        broadcastDataChange('audit_log_created', { log: auditLog });
        return {
          candidate: incompleteCand,
          voter: null,
          votingMode: 'scratch_card_phone',
          status: 'incomplete',
          isNewVoter: false,
          isNewDelegate: false,
          message: missingMsg,
        };
      }

      // Generate new phone-linked Delegate Scratch Card + Allocation atomically
      const e164Phone = phoneCheck.e164Phone!;
      const cardMaterial = await generateUniqueCandidateDelegateScratchCard(memoryStore);
      const allocId = `scalloc-cand-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const cardId = `sc-cand-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

      const newScratchCard = {
        id: cardId,
        electionId,
        batchId: 'CANDIDATE_AUTO_DELEGATE',
        requestId: 'CANDIDATE_AUTO_DELEGATE',
        allocationId: allocId,
        teamLeadId: SERVER_CANDIDATE_REG_SOURCE,
        teamLeadName: 'Candidate Auto-Enrollment',
        assignedDelegateName: candName,
        assignedPhone: e164Phone,
        normalizedPhone: e164Phone,
        credentialType: 'PHONE_LINKED_SCRATCH_CARD',
        serialHash: cardMaterial.serialHash,
        serialEncrypted: cardMaterial.serialEncrypted,
        maskedSerial: cardMaterial.maskedSerial,
        status: 'UNUSED',
        createdAt: nowIso,
        activatedAt: nowIso,
        approvedBy: officerLabel,
        usedAt: null,
        revokedAt: null,
        revokedBy: null,
        revokeReason: null,
        linkedCandidateId: candidate.id,
        linkedCandidateName: candName,
        isCandidateDelegate: true,
        sourceType: SERVER_CANDIDATE_REG_SOURCE,
      };

      const newDelegateAllocation = {
        id: allocId,
        requestId: 'CANDIDATE_AUTO_DELEGATE',
        electionId,
        teamLeadId: SERVER_CANDIDATE_REG_SOURCE,
        teamLeadName: 'Candidate Auto-Enrollment',
        serialOrder: 1,
        delegateName: candName,
        phone: e164Phone,
        normalizedPhone: e164Phone,
        cardId,
        credentialType: 'PHONE_LINKED_SCRATCH_CARD',
        approvalStatus: 'approved',
        rejectionReason: null,
        smsStatus: 'not_sent',
        smsAttempts: 0,
        lastSmsSentAt: null,
        lastSmsDeliveredAt: null,
        lastSmsError: null,
        smsCost: 0,
        linkedCandidateId: candidate.id,
        linkedCandidateName: candName,
        isCandidateDelegate: true,
        sourceType: SERVER_CANDIDATE_REG_SOURCE,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const updatedCand = {
        ...candidate,
        electionId,
        candidateAutomationMode: 'scratch_card_phone',
        voterRegistrationStatus: 'automatically_registered',
        candidateDelegateStatus: 'delegate_created',
        voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
        linkedDelegateAllocationId: allocId,
        linkedScratchCardId: cardId,
        linkedDelegateMaskedSerial: cardMaterial.maskedSerial,
        linkedDelegatePhone: e164Phone,
        voterRegistrationMissingFields: [],
        voterRegistrationError: undefined,
        voterCardGenerated: false,
        voterCardStatus: 'not_applicable',
        delegateRegisteredAt: nowIso,
      };

      const auditLog = {
        id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName: officerLabel,
        actorRole: 'Admin',
        action: 'CANDIDATE_AUTO_DELEGATE_REGISTERED',
        details: `Approved candidate "${candName}" (${candidate.id}) automatically enrolled as eligible Delegate voter under ${votingMethodLabel} (Phone: ${e164Phone}, Credential: ${cardMaterial.maskedSerial}, Election: ${electionId}).`,
        candidateId: candidate.id,
        electionId,
        scratchCardId: cardId,
        allocationId: allocId,
        votingAuthMode: 'scratch_card_phone',
        registrationSource: SERVER_CANDIDATE_REG_SOURCE,
        result: 'SUCCESS',
        ipAddress,
        timestamp: nowIso,
        type: 'candidate',
      };

      const txnRes = await executeCandidateDelegateTransaction(
        {
          candidate: updatedCand,
          scratchCard: newScratchCard,
          delegateAllocation: newDelegateAllocation,
          isNewDelegate: true,
          auditLog,
          simulateRollbackError: simulateDelegateTransactionFailure,
        },
        memoryStore
      );

      if (!txnRes.success) {
        // Atomic rollback guaranteed by executeCandidateDelegateTransaction — do NOT leave partial records!
        const existingInStore = memoryStore.candidates.some((c: any) => c.id === candidate.id);
        if (existingInStore) {
          const failedCand = {
            ...candidate,
            electionId,
            candidateAutomationMode: 'scratch_card_phone',
            voterRegistrationStatus: 'failed',
            candidateDelegateStatus: 'failed',
            voterRegistrationError: txnRes.message || 'Atomic delegate transaction failed and rolled back.',
          };
          memoryStore.candidates = memoryStore.candidates.map((c: any) =>
            c.id === failedCand.id ? failedCand : c
          );
          await persistToSupabase('candidates', failedCand.id, failedCand).catch(() => false);
          broadcastDataChange('candidate_updated', { candidate: failedCand });
          return {
            candidate: failedCand,
            voter: null,
            votingMode: 'scratch_card_phone',
            status: 'failed',
            isNewVoter: false,
            isNewDelegate: false,
            transactionFailed: true,
            message: failedCand.voterRegistrationError,
          };
        }
        return {
          candidate,
          voter: null,
          votingMode: 'scratch_card_phone',
          status: 'failed',
          isNewVoter: false,
          isNewDelegate: false,
          transactionFailed: true,
          message: txnRes.message || 'Atomic delegate transaction failed and rolled back.',
        };
      }

      broadcastDataChange('candidate_updated', { candidate: updatedCand });
      broadcastDataChange('scratch_card_updated', { electionId, cardId });
      broadcastDataChange('audit_log_created', { log: auditLog });

      return {
        candidate: updatedCand,
        voter: null,
        delegateAllocation: newDelegateAllocation,
        scratchCard: {
          id: cardId,
          maskedSerial: cardMaterial.maskedSerial,
          normalizedPhone: e164Phone,
          status: 'UNUSED',
        },
        votingMode: 'scratch_card_phone',
        status: 'automatically_registered',
        isNewVoter: false,
        isNewDelegate: true,
        voterCardGenerated: false,
        smsStatus: newDelegateAllocation.smsStatus || 'not_sent',
        message: `Approved candidate enrolled as eligible Delegate voter (${cardMaterial.maskedSerial}, Phone: ${e164Phone}). Credential is ready for Administrator SMS dispatch.`,
      };
    }

    // ------------------------------------------------------------------------
    // MODE 3: NORMAL VOTING (`registered_voters`)
    // Create/link voter record, generate G-VOX Voting Access Code, generate Voter Card, link bidirectionally
    // ------------------------------------------------------------------------
    if (candidate?.dateOfBirth) {
      const dobCheck = computeAgeYearsServer(candidate.dateOfBirth);
      if (dobCheck.valid && dobCheck.age < 18) {
        const updatedCand = {
          ...candidate,
          electionId,
          candidateAutomationMode: 'registered_voters',
          voterRegistrationStatus: 'not_eligible',
          voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
          voterRegistrationMissingFields: [],
          voterRegistrationError: `Candidate (${dobCheck.age} yrs) does not meet the mandatory minimum voting age of 18 years.`,
          voterCardGenerated: false,
          voterCardStatus: 'not_eligible',
        };
        const auditLog = {
          id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          actorName: officerLabel,
          actorRole: 'Admin',
          action: 'CANDIDATE_AUTO_VOTER_REG_NOT_ELIGIBLE',
          details: `Automatic voter registration denied for "${candName}" (ID: ${candidate.id}): minimum age 18 requirement not met (${dobCheck.age} yrs).`,
          candidateId: candidate.id,
          electionId,
          votingAuthMode: 'registered_voters',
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
          votingMode: 'registered_voters',
          status: 'not_eligible',
          isNewVoter: false,
          message: updatedCand.voterRegistrationError,
        };
      }
    }

    const existingMatch = findMatchingExistingVoterForCandidate(deps, candidate, electionId);
    if (existingMatch.conflictError) {
      const updatedCand = {
        ...candidate,
        electionId,
        candidateAutomationMode: 'registered_voters',
        voterRegistrationStatus: 'failed',
        voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
        voterRegistrationMissingFields: [],
        voterRegistrationError: existingMatch.conflictError,
        voterCardGenerated: false,
        voterCardStatus: 'failed',
      };
      const auditLog = {
        id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName: officerLabel,
        actorRole: 'Admin',
        action: 'CANDIDATE_AUTO_VOTER_REG_FAILED',
        details: `Automatic voter registration failed for "${candName}" (ID: ${candidate.id}): ${existingMatch.conflictError}`,
        candidateId: candidate.id,
        electionId,
        votingAuthMode: 'registered_voters',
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
        votingMode: 'registered_voters',
        status: 'failed',
        isNewVoter: false,
        message: existingMatch.conflictError,
      };
    }

    if (existingMatch.voter) {
      const existingVoter = existingMatch.voter;
      const phoneCheck = deps.normalizeE164PhoneServer(candidate?.phone);
      const dobCheck = computeAgeYearsServer(candidate?.dateOfBirth);
      const normGender = normalizeGenderValue(candidate?.gender);
      const candConstituency = String(candidate?.constituency || candidate?.department || '').trim();
      const candPhoto = String(candidate?.photoUrl || candidate?.photo || candidate?.passportPhoto || '').trim();
      const candEmail = String(candidate?.email || '').trim().toLowerCase();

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
        voterCardGenerated: true,
        voterCardGeneratedAt: existingVoter.voterCardGeneratedAt || candidate?.voterCardGeneratedAt || nowIso,
        voterCardNumber: existingVoter.voterId,
      };

      const wasAlreadyAutoCreated =
        existingVoter.registrationSource === SERVER_CANDIDATE_REG_SOURCE &&
        candidate?.voterRegistrationStatus === 'automatically_registered';

      const resolvedStatus = wasAlreadyAutoCreated ? 'automatically_registered' : 'already_registered';
      const updatedCand = {
        ...candidate,
        electionId,
        candidateAutomationMode: 'registered_voters',
        voterRegistrationStatus: resolvedStatus,
        voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
        linkedVoterId: existingVoter.voterId,
        linkedVoterRecordId: existingVoter.id,
        voterRegistrationMissingFields: [],
        voterRegistrationError: undefined,
        voterRegisteredAt: candidate?.voterRegisteredAt || existingVoter.registeredAt || nowIso,
        voterCardGenerated: true,
        voterCardGeneratedAt: candidate?.voterCardGeneratedAt || existingVoter.voterCardGeneratedAt || nowIso,
        voterCardNumber: existingVoter.voterId,
        voterCardStatus: 'generated',
      };

      const auditLog = {
        id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName: officerLabel,
        actorRole: 'Admin',
        action: 'CANDIDATE_EXISTING_VOTER_LINKED',
        details: `Candidate "${candName}" (${candidate.id}) linked to existing voter ${existingVoter.voterId} with Voter Card ready (Election: ${electionId}, Source: ${SERVER_CANDIDATE_REG_SOURCE}, Ordinary Window Open: ${windowState.open}). Zero duplicates created.`,
        candidateId: candidate.id,
        voterId: existingVoter.voterId,
        electionId,
        votingAuthMode: 'registered_voters',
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
          candidateAutomationMode: 'registered_voters',
          voterRegistrationStatus: 'failed',
          voterRegistrationError: txnRes.message || 'Failed to link existing voter record.',
          voterCardGenerated: false,
          voterCardStatus: 'failed',
        };
        if (memoryStore.candidates.some((c: any) => c.id === failedCand.id)) {
          memoryStore.candidates = memoryStore.candidates.map((c: any) =>
            c.id === failedCand.id ? failedCand : c
          );
          await persistToSupabase('candidates', failedCand.id, failedCand).catch(() => false);
        }
        broadcastDataChange('candidate_updated', { candidate: failedCand });
        return {
          candidate: failedCand,
          voter: null,
          votingMode: 'registered_voters',
          status: 'failed',
          isNewVoter: false,
          transactionFailed: true,
          message: failedCand.voterRegistrationError,
        };
      }

      const safeUpdatedVoter = sanitizeVoterForClient(updatedVoter);
      broadcastDataChange('candidate_updated', { candidate: updatedCand });
      broadcastDataChange('voter_updated', { voter: safeUpdatedVoter });
      broadcastDataChange('audit_log_created', { log: auditLog });

      return {
        candidate: updatedCand,
        voter: safeUpdatedVoter,
        votingMode: 'registered_voters',
        status: resolvedStatus,
        isNewVoter: false,
        voterCardGenerated: true,
        message: `Linked to existing registered voter ${existingVoter.voterId} with Voter Card ready (zero duplicates).`,
      };
    }

    const fieldCheck = validateMandatoryVoterFieldsForCandidate(deps, candidate);
    if (fieldCheck.underage) {
      const updatedCand = {
        ...candidate,
        electionId,
        candidateAutomationMode: 'registered_voters',
        voterRegistrationStatus: 'not_eligible',
        voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
        voterRegistrationMissingFields: [],
        voterRegistrationError: fieldCheck.errorMessage,
        voterCardGenerated: false,
        voterCardStatus: 'not_eligible',
      };
      const auditLog = {
        id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName: officerLabel,
        actorRole: 'Admin',
        action: 'CANDIDATE_AUTO_VOTER_REG_NOT_ELIGIBLE',
        details: `Automatic voter registration denied for "${candName}" (${candidate.id}): ${fieldCheck.errorMessage}`,
        candidateId: candidate.id,
        electionId,
        votingAuthMode: 'registered_voters',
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
        votingMode: 'registered_voters',
        status: 'not_eligible',
        isNewVoter: false,
        message: fieldCheck.errorMessage || 'Not eligible.',
      };
    }

    if (!fieldCheck.valid) {
      const updatedCand = {
        ...candidate,
        electionId,
        candidateAutomationMode: 'registered_voters',
        voterRegistrationStatus: 'incomplete',
        voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
        voterRegistrationMissingFields: fieldCheck.missingFields,
        voterRegistrationError: fieldCheck.errorMessage,
        voterCardGenerated: false,
        voterCardStatus: 'incomplete',
      };
      const auditLog = {
        id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        actorName: officerLabel,
        actorRole: 'Admin',
        action: 'CANDIDATE_AUTO_VOTER_REG_INCOMPLETE',
        details: `Candidate "${candName}" (${candidate.id}) registered, but automatic voter enrollment is INCOMPLETE. Missing mandatory voter fields: ${fieldCheck.missingFields.join(', ')}.`,
        candidateId: candidate.id,
        electionId,
        votingAuthMode: 'registered_voters',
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
        votingMode: 'registered_voters',
        status: 'incomplete',
        isNewVoter: false,
        message: fieldCheck.errorMessage || 'Voter registration incomplete.',
      };
    }

    // Generate official VTR-ID, G-VOX Voting Access Code, Voter Record, and Voter Card metadata
    const assignedVoterId = generateUniqueVoterIdServer(fieldCheck.normalized.fullName, memoryStore.voters);
    const plainPin = generateUniqueVotingAccessCodeForElection(memoryStore.voters, electionId);
    const pinHash = deps.hashPassword(plainPin);
    const registrationPinCiphertext = encryptPinForRetry(plainPin);
    const voterRecordId = `vtr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const candElection = deps.findElectionForVoter(memoryStore, { electionId });
    const candActivationWindow = isElectionVotingActiveNow(candElection);
    const credentialsActive = candActivationWindow.active;

    const newVoter: any = {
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
      status: 'registered',
      votingStatus: 'Not Voted',
      voting_status: 'not_voted',
      registrationSource: SERVER_CANDIDATE_REG_SOURCE,
      registration_source: SERVER_CANDIDATE_REG_SOURCE,
      linkedCandidateId: candidate.id,
      linkedCandidateName: fieldCheck.normalized.fullName,
      isCandidateVoter: true,
      voterCardGenerated: true,
      voterCardGeneratedAt: nowIso,
      voterCardNumber: assignedVoterId,
    };

    const updatedCand = {
      ...candidate,
      electionId,
      candidateAutomationMode: 'registered_voters',
      voterRegistrationStatus: 'automatically_registered',
      voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
      linkedVoterId: newVoter.voterId,
      linkedVoterRecordId: newVoter.id,
      voterRegistrationMissingFields: [],
      voterRegistrationError: undefined,
      voterRegisteredAt: nowIso,
      voterCardGenerated: true,
      voterCardGeneratedAt: nowIso,
      voterCardNumber: newVoter.voterId,
      voterCardStatus: 'generated',
    };

    const auditLog = {
      id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actorName: officerLabel,
      actorRole: 'Admin',
      action: 'CANDIDATE_AUTO_VOTER_REGISTERED',
      details: `Candidate "${fieldCheck.normalized.fullName}" (${candidate.id}) automatically enrolled in official voter register as ${newVoter.voterId} with Voter Card & Voters Code generated (Election: ${electionId}, Source: ${SERVER_CANDIDATE_REG_SOURCE}, Ordinary Registration Window Open: ${windowState.open}).`,
      candidateId: candidate.id,
      voterId: newVoter.voterId,
      electionId,
      votingAuthMode: 'registered_voters',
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
      const existingInStore = memoryStore.candidates.some((c: any) => c.id === candidate.id);
      if (existingInStore) {
        const failedCand = {
          ...candidate,
          electionId,
          candidateAutomationMode: 'registered_voters',
          voterRegistrationStatus: 'failed',
          voterRegistrationSource: SERVER_CANDIDATE_REG_SOURCE,
          voterRegistrationError:
            txnRes.message || 'Atomic database transaction failed while enrolling voter.',
          voterCardGenerated: false,
          voterCardStatus: 'failed',
        };
        memoryStore.candidates = memoryStore.candidates.map((c: any) =>
          c.id === failedCand.id ? failedCand : c
        );
        await persistToSupabase('candidates', failedCand.id, failedCand).catch(() => false);
        broadcastDataChange('candidate_updated', { candidate: failedCand });
        return {
          candidate: failedCand,
          voter: null,
          votingMode: 'registered_voters',
          status: 'failed',
          isNewVoter: false,
          transactionFailed: true,
          message: failedCand.voterRegistrationError,
        };
      }
      return {
        candidate,
        voter: null,
        votingMode: 'registered_voters',
        status: 'failed',
        isNewVoter: false,
        transactionFailed: true,
        message: txnRes.message || 'Atomic database transaction failed while enrolling voter.',
      };
    }

    await recordCredentialAuditLog({
      memoryStore,
      actorName: officerLabel,
      actorRole: 'Admin',
      action: 'VOTER_CREDENTIAL_GENERATED',
      details: `Generated unique Voter ID (${newVoter.voterId}), hashed G-VOX Voting Access Code, and official Voter Card for candidate-voter ${fieldCheck.normalized.fullName}. Credentials active: ${credentialsActive}.`,
      voterId: newVoter.voterId,
      electionId,
      ipAddress,
      broadcastDataChange,
    });

    const safeNewVoter = sanitizeVoterForClient(newVoter);
    broadcastDataChange('candidate_updated', { candidate: updatedCand });
    broadcastDataChange('voter_created', { voter: safeNewVoter });
    broadcastDataChange('audit_log_created', { log: auditLog });

    return {
      candidate: updatedCand,
      voter: safeNewVoter,
      votingMode: 'registered_voters',
      status: 'automatically_registered',
      isNewVoter: true,
      voterCardGenerated: true,
      smsStatus: newVoter.registrationSmsStatus || 'pending',
      message: `Automatically registered as voter ${newVoter.voterId} with Voter Card generated (SMS awaiting Administrator dispatch).`,
    };
  } finally {
    activeCandidateAutomationLocks.delete(lockKey);
  }
}

// ============================================================================
// EXISTING RECORD MISMATCH AUDIT & SUPER ADMIN SAFE RECONCILIATION
// ============================================================================

export type MismatchIssueType =
  | 'WRONG_MODE_VOTER_ON_SCRATCH_ONLY'
  | 'WRONG_MODE_DELEGATE_ON_SCRATCH_ONLY'
  | 'WRONG_MODE_VOTER_ON_DELEGATE_MODE'
  | 'WRONG_MODE_DELEGATE_ON_NORMAL_MODE'
  | 'MISSING_NORMAL_VOTER_ENROLLMENT'
  | 'MISSING_VOTER_CARD_RECORD'
  | 'MISSING_DELEGATE_ENROLLMENT'
  | 'ORPHANED_OR_DUPLICATE_LINK';

export interface CandidateAutomationAuditItem {
  candidateId: string;
  candidateName: string;
  positionTitle: string;
  approvalStatus: 'cleared' | 'pending' | 'rejected';
  electionId: string;
  currentVotingMode: CanonicalVotingAuthMode;
  issueType: MismatchIssueType;
  severity: 'warning' | 'critical';
  summary: string;
  linkedVoterId?: string;
  linkedScratchCardId?: string;
  linkedDelegateAllocationId?: string;
  hasCastBallotOrUsedCard: boolean;
  safeToAutoReconcile: boolean;
}

export function auditCandidateAutomationMismatches(
  memoryStore: any,
  electionIdFilter?: string
): {
  electionId: string;
  electionTitle: string;
  votingAuthMode: string;
  canonicalVotingMode: CanonicalVotingAuthMode;
  totalCandidatesChecked: number;
  mismatchCount: number;
  mismatches: CandidateAutomationAuditItem[];
} {
  const elections: any[] = Array.isArray(memoryStore?.elections) ? memoryStore.elections : [];
  const election =
    (electionIdFilter &&
      elections.find((e) => String(e.id) === String(electionIdFilter) || String(e._id) === String(electionIdFilter))) ||
    elections.find((e) => e.status === 'active') ||
    elections[0] ||
    null;

  const electionId = String(election?.id || election?._id || electionIdFilter || '');
  const electionTitle = String(election?.title || 'Official Election');
  const rawMode = String(election?.votingAuthMode || 'registered_voters').trim();
  const canonicalMode = normalizeCanonicalVotingMode(rawMode);

  const candidates: any[] = (Array.isArray(memoryStore?.candidates) ? memoryStore.candidates : []).filter(
    (c) => c && !c.deleted && (!electionId || !c.electionId || String(c.electionId) === electionId)
  );
  const voters: any[] = Array.isArray(memoryStore?.voters) ? memoryStore.voters : [];
  const scratchCards: any[] = Array.isArray(memoryStore?.scratchCards) ? memoryStore.scratchCards : [];
  const allocs: any[] = Array.isArray(memoryStore?.delegateScratchCardAllocations)
    ? memoryStore.delegateScratchCardAllocations
    : [];

  const mismatches: CandidateAutomationAuditItem[] = [];

  for (const cand of candidates) {
    const approval = normalizeCandidateApprovalStatus(cand);
    const linkedVoters = voters.filter(
      (v) =>
        v &&
        ((cand.linkedVoterRecordId && String(v.id) === String(cand.linkedVoterRecordId)) ||
          (cand.linkedVoterId && String(v.voterId) === String(cand.linkedVoterId)) ||
          (v.linkedCandidateId && String(v.linkedCandidateId) === String(cand.id)))
    );
    const linkedCards = scratchCards.filter(
      (sc) =>
        sc &&
        String(sc.status || '').toUpperCase() !== 'REVOKED' &&
        ((cand.linkedScratchCardId && String(sc.id) === String(cand.linkedScratchCardId)) ||
          (sc.linkedCandidateId && String(sc.linkedCandidateId) === String(cand.id)))
    );
    const linkedAllocs = allocs.filter(
      (al) =>
        al &&
        ((cand.linkedDelegateAllocationId && String(al.id) === String(cand.linkedDelegateAllocationId)) ||
          (al.linkedCandidateId && String(al.linkedCandidateId) === String(cand.id)))
    );

    const hasVoterArtifacts = Boolean(
      cand.linkedVoterId ||
        cand.linkedVoterRecordId ||
        cand.voterCardGenerated ||
        linkedVoters.length > 0
    );
    const hasDelegateArtifacts = Boolean(
      cand.linkedScratchCardId ||
        cand.linkedDelegateAllocationId ||
        linkedCards.length > 0 ||
        linkedAllocs.length > 0
    );
    const hasVotedOrUsed =
      linkedVoters.some((v) => Boolean(v.hasVoted)) ||
      linkedCards.some((c) => String(c.status || '').toUpperCase() === 'USED');

    if (linkedVoters.length > 1 || linkedCards.length > 1) {
      mismatches.push({
        candidateId: cand.id,
        candidateName: cand.name,
        positionTitle: cand.positionTitle || 'Elective Office',
        approvalStatus: approval,
        electionId,
        currentVotingMode: canonicalMode,
        issueType: 'ORPHANED_OR_DUPLICATE_LINK',
        severity: 'critical',
        summary: `Candidate is linked to multiple voter/delegate records (${linkedVoters.length} voters, ${linkedCards.length} scratch cards).`,
        linkedVoterId: cand.linkedVoterId,
        linkedScratchCardId: cand.linkedScratchCardId,
        linkedDelegateAllocationId: cand.linkedDelegateAllocationId,
        hasCastBallotOrUsedCard: hasVotedOrUsed,
        safeToAutoReconcile: !hasVotedOrUsed,
      });
    }

    if (canonicalMode === 'scratch_card_only') {
      if (hasVoterArtifacts) {
        mismatches.push({
          candidateId: cand.id,
          candidateName: cand.name,
          positionTitle: cand.positionTitle || 'Elective Office',
          approvalStatus: approval,
          electionId,
          currentVotingMode: canonicalMode,
          issueType: 'WRONG_MODE_VOTER_ON_SCRATCH_ONLY',
          severity: 'warning',
          summary: `Candidate carries Normal Voter/Voter Card linkage (${cand.linkedVoterId || linkedVoters[0]?.voterId || 'Voter'}) while election is Scratch Card Only.`,
          linkedVoterId: cand.linkedVoterId || linkedVoters[0]?.voterId,
          hasCastBallotOrUsedCard: hasVotedOrUsed,
          safeToAutoReconcile: !hasVotedOrUsed,
        });
      }
      if (hasDelegateArtifacts) {
        mismatches.push({
          candidateId: cand.id,
          candidateName: cand.name,
          positionTitle: cand.positionTitle || 'Elective Office',
          approvalStatus: approval,
          electionId,
          currentVotingMode: canonicalMode,
          issueType: 'WRONG_MODE_DELEGATE_ON_SCRATCH_ONLY',
          severity: 'warning',
          summary: `Candidate carries Delegate Scratch Card linkage (${cand.linkedDelegateMaskedSerial || linkedCards[0]?.maskedSerial || 'Card'}) while election is Scratch Card Only.`,
          linkedScratchCardId: cand.linkedScratchCardId || linkedCards[0]?.id,
          linkedDelegateAllocationId: cand.linkedDelegateAllocationId || linkedAllocs[0]?.id,
          hasCastBallotOrUsedCard: hasVotedOrUsed,
          safeToAutoReconcile: !hasVotedOrUsed,
        });
      }
    } else if (canonicalMode === 'scratch_card_phone') {
      if (hasVoterArtifacts) {
        mismatches.push({
          candidateId: cand.id,
          candidateName: cand.name,
          positionTitle: cand.positionTitle || 'Elective Office',
          approvalStatus: approval,
          electionId,
          currentVotingMode: canonicalMode,
          issueType: 'WRONG_MODE_VOTER_ON_DELEGATE_MODE',
          severity: 'warning',
          summary: `Candidate carries a Normal Voter record (${cand.linkedVoterId || linkedVoters[0]?.voterId || 'Voter'}) while election uses Delegate Voting.`,
          linkedVoterId: cand.linkedVoterId || linkedVoters[0]?.voterId,
          hasCastBallotOrUsedCard: hasVotedOrUsed,
          safeToAutoReconcile: !hasVotedOrUsed,
        });
      }
      if (approval === 'cleared' && linkedCards.length === 0) {
        mismatches.push({
          candidateId: cand.id,
          candidateName: cand.name,
          positionTitle: cand.positionTitle || 'Elective Office',
          approvalStatus: approval,
          electionId,
          currentVotingMode: canonicalMode,
          issueType: 'MISSING_DELEGATE_ENROLLMENT',
          severity: 'warning',
          summary: 'Approved candidate is missing an active Delegate Voting phone-linked credential.',
          hasCastBallotOrUsedCard: hasVotedOrUsed,
          safeToAutoReconcile: true,
        });
      }
    } else {
      // registered_voters
      if (hasDelegateArtifacts) {
        mismatches.push({
          candidateId: cand.id,
          candidateName: cand.name,
          positionTitle: cand.positionTitle || 'Elective Office',
          approvalStatus: approval,
          electionId,
          currentVotingMode: canonicalMode,
          issueType: 'WRONG_MODE_DELEGATE_ON_NORMAL_MODE',
          severity: 'warning',
          summary: `Candidate carries Delegate Scratch Card linkage (${cand.linkedDelegateMaskedSerial || linkedCards[0]?.maskedSerial || 'Card'}) while election uses Normal Voting.`,
          linkedScratchCardId: cand.linkedScratchCardId || linkedCards[0]?.id,
          linkedDelegateAllocationId: cand.linkedDelegateAllocationId || linkedAllocs[0]?.id,
          hasCastBallotOrUsedCard: hasVotedOrUsed,
          safeToAutoReconcile: !hasVotedOrUsed,
        });
      }
      if (approval === 'cleared' && linkedVoters.length === 0) {
        mismatches.push({
          candidateId: cand.id,
          candidateName: cand.name,
          positionTitle: cand.positionTitle || 'Elective Office',
          approvalStatus: approval,
          electionId,
          currentVotingMode: canonicalMode,
          issueType: 'MISSING_NORMAL_VOTER_ENROLLMENT',
          severity: 'warning',
          summary: 'Approved candidate is missing a linked Normal Voter record.',
          hasCastBallotOrUsedCard: hasVotedOrUsed,
          safeToAutoReconcile: true,
        });
      } else if (approval === 'cleared' && linkedVoters.length > 0 && !cand.voterCardGenerated) {
        mismatches.push({
          candidateId: cand.id,
          candidateName: cand.name,
          positionTitle: cand.positionTitle || 'Elective Office',
          approvalStatus: approval,
          electionId,
          currentVotingMode: canonicalMode,
          issueType: 'MISSING_VOTER_CARD_RECORD',
          severity: 'warning',
          summary: `Approved candidate (${cand.linkedVoterId || linkedVoters[0]?.voterId}) is missing Voter Card generation metadata.`,
          linkedVoterId: cand.linkedVoterId || linkedVoters[0]?.voterId,
          hasCastBallotOrUsedCard: hasVotedOrUsed,
          safeToAutoReconcile: true,
        });
      }
    }
  }

  return {
    electionId,
    electionTitle,
    votingAuthMode: rawMode,
    canonicalVotingMode: canonicalMode,
    totalCandidatesChecked: candidates.length,
    mismatchCount: mismatches.length,
    mismatches,
  };
}

export async function reconcileCandidateAutomationMismatches(
  deps: CandidateAutomationDeps,
  params: {
    electionId?: string;
    candidateIds?: string[];
    actorName: string;
    ipAddress?: string;
  }
): Promise<{
  reconciledCount: number;
  skippedProtectedCount: number;
  results: Array<{ candidateId: string; candidateName: string; action: string; message: string }>;
  auditReport: ReturnType<typeof auditCandidateAutomationMismatches>;
}> {
  const { memoryStore, broadcastDataChange } = deps;
  const { electionId, candidateIds, actorName, ipAddress = '127.0.0.1' } = params;
  const nowIso = new Date().toISOString();
  const initialAudit = auditCandidateAutomationMismatches(memoryStore, electionId);
  const targetIdSet = Array.isArray(candidateIds) && candidateIds.length > 0
    ? new Set(candidateIds.map((x) => String(x)))
    : null;

  const uniqueCandidateIdsToProcess = Array.from(
    new Set(
      initialAudit.mismatches
        .filter((m) => !targetIdSet || targetIdSet.has(String(m.candidateId)))
        .map((m) => String(m.candidateId))
    )
  );

  let reconciledCount = 0;
  let skippedProtectedCount = 0;
  const results: Array<{ candidateId: string; candidateName: string; action: string; message: string }> = [];

  for (const candId of uniqueCandidateIdsToProcess) {
    const candIdx = (memoryStore.candidates || []).findIndex((c: any) => c && String(c.id) === candId);
    if (candIdx < 0) continue;
    let cand = { ...memoryStore.candidates[candIdx] };
    const policy = detectElectionCandidateAutomationPolicy(memoryStore, cand);
    const targetMode = policy.canonicalVotingMode;

    const candMismatches = initialAudit.mismatches.filter((m) => String(m.candidateId) === candId);
    const hasBlockedVoted = candMismatches.some((m) => !m.safeToAutoReconcile);
    if (hasBlockedVoted) {
      skippedProtectedCount++;
      results.push({
        candidateId: candId,
        candidateName: cand.name,
        action: 'SKIPPED_PROTECTED_VOTE_RECORD',
        message: 'Skipped automatic unlink because linked voter/scratch card has already cast a ballot.',
      });
      continue;
    }

    // 1. Cleanly reconcile wrong-mode Voter linkage (when NOT registered_voters)
    if (targetMode !== 'registered_voters') {
      const voters: any[] = Array.isArray(memoryStore.voters) ? memoryStore.voters : [];
      for (let i = 0; i < voters.length; i++) {
        const v = voters[i];
        if (
          v &&
          !v.hasVoted &&
          ((cand.linkedVoterRecordId && String(v.id) === String(cand.linkedVoterRecordId)) ||
            (cand.linkedVoterId && String(v.voterId) === String(cand.linkedVoterId)) ||
            String(v.linkedCandidateId || '') === candId)
        ) {
          const isAutoCreated =
            v.registrationSource === SERVER_CANDIDATE_REG_SOURCE && v.isCandidateVoter;
          const nextVoter = {
            ...v,
            linkedCandidateId: undefined,
            linkedCandidateName: undefined,
            isCandidateVoter: false,
            ...(isAutoCreated
              ? {
                  status: 'disabled',
                  credentialsActive: false,
                  credentialStatus: 'disabled',
                  reconciledReason: `Deactivated during Super Admin voting-mode reconciliation (${policy.votingMethodLabel})`,
                  reconciledAt: nowIso,
                }
              : {}),
          };
          voters[i] = nextVoter;
          await persistToSupabase('voters', nextVoter.id, nextVoter).catch(() => false);
        }
      }
      cand.linkedVoterId = undefined;
      cand.linkedVoterRecordId = undefined;
      cand.voterCardGenerated = false;
      cand.voterCardGeneratedAt = undefined;
      cand.voterCardNumber = undefined;
      cand.voterCardStatus = 'not_applicable';
    }

    // 2. Cleanly reconcile wrong-mode Delegate scratch card linkage (when NOT scratch_card_phone)
    if (targetMode !== 'scratch_card_phone') {
      const cards: any[] = Array.isArray(memoryStore.scratchCards) ? memoryStore.scratchCards : [];
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        if (
          c &&
          String(c.status || '').toUpperCase() !== 'USED' &&
          ((cand.linkedScratchCardId && String(c.id) === String(cand.linkedScratchCardId)) ||
            String(c.linkedCandidateId || '') === candId)
        ) {
          const isAutoCreated =
            c.sourceType === SERVER_CANDIDATE_REG_SOURCE && c.isCandidateDelegate;
          const nextCard = {
            ...c,
            linkedCandidateId: undefined,
            linkedCandidateName: undefined,
            isCandidateDelegate: false,
            ...(isAutoCreated
              ? {
                  status: 'REVOKED',
                  revokedAt: nowIso,
                  revokedBy: actorName,
                  revokeReason: `Revoked during Super Admin voting-mode reconciliation (${policy.votingMethodLabel})`,
                }
              : {}),
          };
          cards[i] = nextCard;
          await persistToSupabase('scratch_cards', nextCard.id, nextCard).catch(() => false);
        }
      }
      const allocs: any[] = Array.isArray(memoryStore.delegateScratchCardAllocations)
        ? memoryStore.delegateScratchCardAllocations
        : [];
      for (let i = 0; i < allocs.length; i++) {
        const al = allocs[i];
        if (
          al &&
          ((cand.linkedDelegateAllocationId && String(al.id) === String(cand.linkedDelegateAllocationId)) ||
            String(al.linkedCandidateId || '') === candId)
        ) {
          const isAutoCreated =
            al.sourceType === SERVER_CANDIDATE_REG_SOURCE && al.isCandidateDelegate;
          const nextAlloc = {
            ...al,
            linkedCandidateId: undefined,
            linkedCandidateName: undefined,
            isCandidateDelegate: false,
            ...(isAutoCreated
              ? {
                  approvalStatus: 'rejected',
                  rejectionReason: `Reconciled to ${policy.votingMethodLabel}`,
                  updatedAt: nowIso,
                }
              : {}),
          };
          allocs[i] = nextAlloc;
          await persistToSupabase('delegate_scratch_card_allocations', nextAlloc.id, nextAlloc).catch(
            () => false
          );
        }
      }
      cand.linkedDelegateAllocationId = undefined;
      cand.linkedScratchCardId = undefined;
      cand.linkedDelegateMaskedSerial = undefined;
      cand.linkedDelegatePhone = undefined;
      cand.candidateDelegateStatus = undefined;
    }

    // 3. Re-dispatch under the authoritative voting mode
    const outcome = await processCandidateRegistrationByVotingMethod(deps, {
      candidate: cand,
      actorName,
      ipAddress,
    });
    reconciledCount++;
    results.push({
      candidateId: candId,
      candidateName: cand.name,
      action: `RECONCILED_TO_${targetMode.toUpperCase()}`,
      message: outcome.message,
    });
  }

  const auditLog = {
    id: `log-reconcile-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    actorName,
    actorRole: 'Super Admin',
    action: 'SUPER_ADMIN_CANDIDATE_AUTOMATION_RECONCILED',
    details: `Super Admin reconciled ${reconciledCount} mismatched candidate automation record(s) (${skippedProtectedCount} protected ballot record(s) skipped) under ${initialAudit.votingAuthMode}.`,
    electionId: initialAudit.electionId,
    ipAddress,
    timestamp: nowIso,
    type: 'candidate',
  };
  if (!Array.isArray(memoryStore.auditLogs)) memoryStore.auditLogs = [];
  memoryStore.auditLogs.unshift(auditLog);
  await persistToSupabase('audit_logs', auditLog.id, auditLog).catch(() => false);
  broadcastDataChange('audit_log_created', { log: auditLog });

  return {
    reconciledCount,
    skippedProtectedCount,
    results,
    auditReport: auditCandidateAutomationMismatches(memoryStore, initialAudit.electionId),
  };
}
