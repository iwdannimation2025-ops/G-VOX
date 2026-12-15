import crypto from 'crypto';
import { getVotingMethodLabel, isScratchCardMode, normalizeCanonicalVotingMode } from './votingModeUtils.js';

export type ReportClassification = 'DRAFT' | 'AWAITING_VERIFICATION' | 'APPROVED' | 'OFFICIAL' | 'AMENDED';
export type CertificateCategory = 'PARTICIPATION' | 'WINNER';
export type CertificateOrientation = 'landscape' | 'portrait';
export type CertificateTemplateStyleKey =
  | 'gvox_signature'
  | 'premium_corporate'
  | 'classic_institutional'
  | 'royal_achievement'
  | 'modern_professional';

export interface CertificateTemplateConfig {
  id: string;
  styleKey: CertificateTemplateStyleKey;
  name: string;
  description: string;
  accentColor: string;
  secondaryColor: string;
  orientation: CertificateOrientation;
  headingParticipation: string;
  headingWinner: string;
  subheadingText: string;
  bodyTextParticipation: string;
  bodyTextWinner: string;
  footerNote: string;
  signatory1Name: string;
  signatory1Title: string;
  signatory2Name: string;
  signatory2Title: string;
  organizationLogoUrl: string;
  signature1Url: string;
  signature2Url: string;
  officialSealUrl: string;
  showVoteTotalsOnWinner: boolean;
  showCandidatePhotoOnWinner: boolean;
  isDefault?: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export const DEFAULT_CERTIFICATE_TEMPLATES: CertificateTemplateConfig[] = [
  {
    id: 'tpl-gvox-signature',
    styleKey: 'gvox_signature',
    name: 'G-VOX Signature Design',
    description: 'Signature G-VOX orange-and-white institutional frame with geometric border accents.',
    accentColor: '#F36B14',
    secondaryColor: '#111111',
    orientation: 'landscape',
    headingParticipation: 'CERTIFICATE OF PARTICIPATION',
    headingWinner: 'CERTIFICATE OF ELECTION VICTORY',
    subheadingText: 'Official G-VOX Electoral Certification',
    bodyTextParticipation:
      'This certifies that the named participant officially engaged in the democratic electoral process conducted via the G-VOX Electronic Voting Platform.',
    bodyTextWinner:
      'Having duly fulfilled all electoral requirements and received the certified plurality of valid ballots cast, the named candidate is hereby declared duly elected.',
    footerNote: 'Verify authenticity via the unique QR code or G-VOX Certificate Verification Portal.',
    signatory1Name: 'Electoral Returning Officer',
    signatory1Title: 'Chief Returning Officer',
    signatory2Name: 'Electoral Commission Secretary',
    signatory2Title: 'Secretary, Electoral Board',
    organizationLogoUrl: '',
    signature1Url: '',
    signature2Url: '',
    officialSealUrl: '',
    showVoteTotalsOnWinner: true,
    showCandidatePhotoOnWinner: true,
    isDefault: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl-premium-corporate',
    styleKey: 'premium_corporate',
    name: 'Premium Corporate',
    description: 'Clean executive governance layout with subtle slate panels and crisp orange emblem.',
    accentColor: '#D95A0B',
    secondaryColor: '#1E293B',
    orientation: 'landscape',
    headingParticipation: 'CERTIFICATE OF PARTICIPATION',
    headingWinner: 'CERTIFICATE OF ELECTION VICTORY',
    subheadingText: 'Corporate & Institutional Electoral Authority',
    bodyTextParticipation:
      'Presented in official recognition of active civic participation and verified electoral engagement.',
    bodyTextWinner:
      'Officially conferred upon certification of final verified election returns by the Electoral Administration.',
    footerNote: 'Official verifiable record issued through G-VOX Election Management Centre.',
    signatory1Name: 'Board Chair / Returning Officer',
    signatory1Title: 'Chief Returning Officer',
    signatory2Name: 'General Secretary',
    signatory2Title: 'Authorized Approving Official',
    organizationLogoUrl: '',
    signature1Url: '',
    signature2Url: '',
    officialSealUrl: '',
    showVoteTotalsOnWinner: true,
    showCandidatePhotoOnWinner: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl-classic-institutional',
    styleKey: 'classic_institutional',
    name: 'Classic Institutional',
    description: 'Formal double-ruled academic and civic parchment framing with serif typography.',
    accentColor: '#9A3412',
    secondaryColor: '#111111',
    orientation: 'landscape',
    headingParticipation: 'CERTIFICATE OF PARTICIPATION',
    headingWinner: 'CERTIFICATE OF ELECTION VICTORY',
    subheadingText: 'By Authority of the Electoral Commission',
    bodyTextParticipation:
      'Be it known that the bearer hereof is recorded as an accredited participant in the official institutional election.',
    bodyTextWinner:
      'Be it known that upon verified tally of all lawful ballots, the undernamed candidate has been duly returned and certified as winner.',
    footerNote: 'Official seal and cryptographic verification code affixed hereunder.',
    signatory1Name: 'Chief Electoral Commissioner',
    signatory1Title: 'Chief Returning Officer',
    signatory2Name: 'Registrar / Electoral Officer',
    signatory2Title: 'Electoral Officer',
    organizationLogoUrl: '',
    signature1Url: '',
    signature2Url: '',
    officialSealUrl: '',
    showVoteTotalsOnWinner: true,
    showCandidatePhotoOnWinner: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl-royal-achievement',
    styleKey: 'royal_achievement',
    name: 'Royal Achievement',
    description: 'Prestigious gold-trimmed crest border paired with warm ivory background and deep charcoal ink.',
    accentColor: '#B45309',
    secondaryColor: '#1C1917',
    orientation: 'landscape',
    headingParticipation: 'CERTIFICATE OF PARTICIPATION',
    headingWinner: 'CERTIFICATE OF ELECTION VICTORY',
    subheadingText: 'Distinguished Electoral Honour & Return',
    bodyTextParticipation:
      'Awarded in formal attestation of verified electoral participation and democratic stewardship.',
    bodyTextWinner:
      'This prestigious Instrument of Return certifies the duly elected mandate bestowed by the electorate in verified official balloting.',
    footerNote: 'Backed by immutable verification ledger & official institutional crest.',
    signatory1Name: 'Chairman, Electoral Tribunal',
    signatory1Title: 'Chief Returning Officer',
    signatory2Name: 'Director of Elections',
    signatory2Title: 'Certifying Administrator',
    organizationLogoUrl: '',
    signature1Url: '',
    signature2Url: '',
    officialSealUrl: '',
    showVoteTotalsOnWinner: true,
    showCandidatePhotoOnWinner: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl-modern-professional',
    styleKey: 'modern_professional',
    name: 'Modern Professional',
    description: 'Architectural charcoal sidebar accent with clean modular typography and crisp orange highlights.',
    accentColor: '#F36B14',
    secondaryColor: '#0F172A',
    orientation: 'landscape',
    headingParticipation: 'CERTIFICATE OF PARTICIPATION',
    headingWinner: 'CERTIFICATE OF ELECTION VICTORY',
    subheadingText: 'Verified Digital Election Credential',
    bodyTextParticipation:
      'Issued to confirm verified participation in the official electronic election administered on G-VOX.',
    bodyTextWinner:
      'Issued upon formal verification and administrative approval of the final certified position results.',
    footerNote: 'Scan QR or enter Certificate ID online to verify real-time validity.',
    signatory1Name: 'Chief Returning Officer',
    signatory1Title: 'Returning Officer',
    signatory2Name: 'Electoral Administrator',
    signatory2Title: 'Approving Authority',
    organizationLogoUrl: '',
    signature1Url: '',
    signature2Url: '',
    officialSealUrl: '',
    showVoteTotalsOnWinner: true,
    showCandidatePhotoOnWinner: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

export function ensureCertificateTemplatesSeeded(memoryStore: any): CertificateTemplateConfig[] {
  if (!Array.isArray(memoryStore.certificateTemplates) || memoryStore.certificateTemplates.length === 0) {
    memoryStore.certificateTemplates = DEFAULT_CERTIFICATE_TEMPLATES.map((t) => ({ ...t }));
  }
  return memoryStore.certificateTemplates;
}

const FORBIDDEN_VOTER_FIELDS = new Set([
  'pin',
  'voterPin',
  'pinHash',
  'pinMasked',
  'registrationPinCiphertext',
  'credentialsCiphertext',
  'password',
  'passwordHash',
  'codeHash',
  'accessCodeHash',
  'otp',
  'otpCode',
  'otpHash',
  'serialHash',
  'serialEncrypted',
  'serialNumber',
  'biometricTemplate',
  'selections',
]);

export interface SafeVoterRegisterRow {
  id: string;
  voterId: string;
  fullName: string;
  phone: string;
  email: string;
  department: string;
  constituency: string;
  pollingUnit: string;
  gender: string;
  accreditationStatus: 'Accredited' | 'Disabled' | 'Pending Approval';
  votingStatus: 'Voted' | 'Not Voted';
  hasVoted: boolean;
  registrationDate: string;
  votedAt: string | null;
  credentialStatus: string;
}

export function sanitizeVoterForRegister(voter: any): SafeVoterRegisterRow {
  const hasVoted = Boolean(
    voter?.hasVoted ||
      voter?.votingStatus === 'Voted' ||
      String(voter?.voting_status || '').toLowerCase() === 'voted'
  );
  const statusLower = String(voter?.status || 'active').toLowerCase();
  const approvalLower = String(voter?.approvalStatus || voter?.voterRegistrationStatus || '').toLowerCase();
  const accreditationStatus: 'Accredited' | 'Disabled' | 'Pending Approval' =
    statusLower === 'disabled'
      ? 'Disabled'
      : approvalLower === 'pending' || approvalLower === 'pending_candidate_approval'
      ? 'Pending Approval'
      : 'Accredited';

  return {
    id: String(voter?.id || voter?.voterId || ''),
    voterId: String(voter?.voterId || voter?.id || ''),
    fullName: String(voter?.name || voter?.fullName || 'Registered Participant'),
    phone: String(voter?.phone || voter?.phoneNumber || ''),
    email: String(voter?.email || ''),
    department: String(voter?.department || voter?.className || voter?.group || 'General'),
    constituency: String(voter?.constituency || voter?.department || 'General'),
    pollingUnit: String(voter?.assignedPollingUnit || voter?.pollingUnit || 'Digital Portal'),
    gender: String(voter?.gender || ''),
    accreditationStatus,
    votingStatus: hasVoted ? 'Voted' : 'Not Voted',
    hasVoted,
    registrationDate: String(voter?.registrationDate || voter?.createdAt || ''),
    votedAt: hasVoted ? String(voter?.voteTimestamp || voter?.lastVerificationTime || '') || null : null,
    credentialStatus: String(voter?.credentialStatus || (voter?.credentialsActive ? 'active' : 'inactive')),
  };
}

export function stripForbiddenSecretsDeep(input: any): any {
  if (!input || typeof input !== 'object') return input;
  if (Array.isArray(input)) return input.map(stripForbiddenSecretsDeep);
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(input)) {
    if (FORBIDDEN_VOTER_FIELDS.has(k)) continue;
    out[k] = v && typeof v === 'object' ? stripForbiddenSecretsDeep(v) : v;
  }
  return out;
}

export interface ComputedCandidateResult {
  candidateId: string;
  candidateNumber: string;
  fullName: string;
  partyOrAffiliation: string;
  department: string;
  photoUrl: string;
  status: string;
  votesCount: number;
  percentageOfValidVotes: number;
  rank: number;
  isWinner: boolean;
  isTiedForLead: boolean;
  isUnopposed: boolean;
  outcomeLabel: string;
}

export interface ComputedPositionResult {
  positionId: string;
  positionTitle: string;
  description: string;
  displayOrder: number;
  totalCandidates: number;
  totalVotesCast: number;
  status: 'WINNER_DECLARED' | 'ELECTED_UNOPPOSED' | 'TIE' | 'NO_VOTES' | 'VACANT';
  isTie: boolean;
  isUnopposed: boolean;
  tiedCandidateIds: string[];
  tiedCandidateNames: string[];
  winnerCandidateId: string | null;
  winnerCandidateName: string | null;
  candidates: ComputedCandidateResult[];
}

export interface ElectionAnalyticsSummary {
  election: {
    id: string;
    referenceNumber: string;
    title: string;
    description: string;
    organization: string;
    category: string;
    electionType: string;
    locationOrConstituency: string;
    status: string;
    votingAuthMode: string;
    votingMethodLabel: string;
    isScratchCardElection: boolean;
    startDate: string;
    endDate: string;
    registrationStartDate: string;
    registrationEndDate: string;
    logoUrl: string;
  };
  statistics: {
    totalRegisteredVoters: number;
    accreditedVoters: number;
    disabledVoters: number;
    votersWhoVoted: number;
    votersNotVoted: number;
    totalRecordedBallots: number;
    totalPositionVotesCast: number;
    eligibleElectorateDenominator: number;
    denominatorDescription: string;
    turnoutFormula: string;
    turnoutPercentage: number;
    totalPositions: number;
    contestedPositionsCount: number;
    unopposedPositionsCount: number;
    vacantPositionsCount: number;
    tiedPositionsCount: number;
    totalCandidates: number;
    approvedCandidatesCount: number;
    scratchCardBreakdown: {
      applicable: boolean;
      cardsGenerated: number;
      cardsAllocated: number;
      cardsApprovedActivated: number;
      cardsPendingApproval: number;
      cardsUsed: number;
      cardsUnused: number;
      cardsRevoked: number;
    };
  };
  positions: ComputedPositionResult[];
  hasApprovedResultsReport: boolean;
  latestApprovedReportId: string | null;
  latestApprovedReportStatus: ReportClassification | null;
}

export function resolveTargetElection(memoryStore: any, electionId?: string): any | null {
  const list = Array.isArray(memoryStore.elections) ? memoryStore.elections : [];
  if (electionId) {
    const found = list.find((e: any) => e && (String(e.id) === String(electionId) || String(e._id) === String(electionId)));
    if (found) return found;
  }
  return list.find((e: any) => e && e.status === 'active') || list[0] || null;
}

export function filterRecordsForElection<T extends Record<string, any>>(
  records: T[],
  targetElection: any,
  allElectionsCount: number
): T[] {
  const list = Array.isArray(records) ? records : [];
  if (!targetElection) return list;
  const targetId = String(targetElection.id || targetElection._id || '');
  return list.filter((rec) => {
    if (!rec || typeof rec !== 'object') return false;
    const recElecId = rec.electionId ? String(rec.electionId) : '';
    if (!recElecId) {
      // Legacy records without electionId belong to the single/active election
      return allElectionsCount <= 1 || targetElection.status === 'active';
    }
    return recElecId === targetId;
  });
}

export function computeElectionAnalytics(memoryStore: any, electionId?: string): ElectionAnalyticsSummary | null {
  const allElections = Array.isArray(memoryStore.elections) ? memoryStore.elections : [];
  const targetElection = resolveTargetElection(memoryStore, electionId);
  if (!targetElection) return null;

  const targetId = String(targetElection.id || targetElection._id || '');
  const votingAuthMode = normalizeCanonicalVotingMode(targetElection.votingAuthMode);
  const isScratchCardElection = isScratchCardMode(votingAuthMode);
  const votingMethodLabel = getVotingMethodLabel(votingAuthMode);

  const positionsRaw = filterRecordsForElection(memoryStore.positions || [], targetElection, allElections.length)
    .filter((p: any) => String(p.status || 'active').toLowerCase() !== 'inactive')
    .sort((a: any, b: any) => Number(a.displayOrder ?? a.order ?? 999) - Number(b.displayOrder ?? b.order ?? 999));

  const candidatesRaw = filterRecordsForElection(memoryStore.candidates || [], targetElection, allElections.length)
    .filter((c: any) => !c.deleted);

  const votersRaw = filterRecordsForElection(memoryStore.voters || [], targetElection, allElections.length);
  const votesRaw = filterRecordsForElection(memoryStore.votes || [], targetElection, allElections.length);
  const checkoutsRaw = filterRecordsForElection(memoryStore.checkouts || [], targetElection, allElections.length);
  const scratchCardsRaw = (memoryStore.scratchCards || []).filter(
    (c: any) => c && String(c.electionId || '') === targetId
  );

  // Build vote count per candidate from authoritative `votes` records when present, falling back cleanly if legacy store has direct candidate counts
  const votesCountByCandidate = new Map<string, number>();
  const votesCountByPositionFromBallots = new Map<string, number>();
  for (const v of votesRaw) {
    const cId = String(v.candidateId || v.aspirantId || '');
    const pId = String(v.positionId || '');
    if (cId) votesCountByCandidate.set(cId, (votesCountByCandidate.get(cId) || 0) + 1);
    if (pId) votesCountByPositionFromBallots.set(pId, (votesCountByPositionFromBallots.get(pId) || 0) + 1);
  }

  let totalPositionVotesCast = 0;
  let contestedPositionsCount = 0;
  let unopposedPositionsCount = 0;
  let vacantPositionsCount = 0;
  let tiedPositionsCount = 0;

  const positions: ComputedPositionResult[] = positionsRaw.map((pos: any, posIdx: number) => {
    const posId = String(pos.id || '');
    const eligibleCands = candidatesRaw.filter((c: any) => {
      const cPosId = String(c.positionId || c.position_id || '');
      const st = String(c.status || c.approvalStatus || 'approved').toLowerCase();
      return cPosId === posId && st !== 'rejected' && st !== 'disqualified' && !c.disqualified;
    });

    const enriched = eligibleCands.map((c: any) => {
      const cId = String(c.id || '');
      const recordedBallotCount = votesCountByCandidate.get(cId);
      const storedCount = Number(c.votesCount ?? c.voteCount ?? 0);
      const count = votesRaw.length > 0 ? (recordedBallotCount ?? storedCount) : storedCount;
      return {
        raw: c,
        candidateId: cId,
        candidateNumber: String(c.candidateNumber || c.candidate_number || ''),
        fullName: String(c.name || c.full_name || 'Candidate'),
        partyOrAffiliation: String(c.party || c.department || 'Independent'),
        department: String(c.department || c.constituency || 'General'),
        photoUrl: String(c.photoUrl || c.photo_url || ''),
        status: String(c.status || c.approvalStatus || 'Approved'),
        votesCount: Number.isFinite(count) && count >= 0 ? count : 0,
      };
    });

    enriched.sort((a, b) => b.votesCount - a.votesCount || a.fullName.localeCompare(b.fullName));
    const totalPosVotes = enriched.reduce((sum, c) => sum + c.votesCount, 0);
    totalPositionVotesCast += totalPosVotes;

    const isUnopposed = enriched.length === 1;
    const isVacant = enriched.length === 0;
    if (isVacant) vacantPositionsCount++;
    else if (isUnopposed) unopposedPositionsCount++;
    else contestedPositionsCount++;

    const topVotes = enriched[0]?.votesCount ?? 0;
    const tiedAtTop =
      !isVacant && !isUnopposed && topVotes > 0
        ? enriched.filter((c) => c.votesCount === topVotes)
        : [];
    const isTie = tiedAtTop.length > 1;
    if (isTie) tiedPositionsCount++;

    let posStatus: ComputedPositionResult['status'] = 'NO_VOTES';
    let winnerCandidateId: string | null = null;
    let winnerCandidateName: string | null = null;

    if (isVacant) {
      posStatus = 'VACANT';
    } else if (isUnopposed) {
      posStatus = 'ELECTED_UNOPPOSED';
      winnerCandidateId = enriched[0].candidateId;
      winnerCandidateName = enriched[0].fullName;
    } else if (totalPosVotes === 0) {
      posStatus = 'NO_VOTES';
    } else if (isTie) {
      posStatus = 'TIE';
    } else {
      posStatus = 'WINNER_DECLARED';
      winnerCandidateId = enriched[0].candidateId;
      winnerCandidateName = enriched[0].fullName;
    }

    // Standard competition ranking (1, 1, 3...)
    const computedCands: ComputedCandidateResult[] = enriched.map((c, idx) => {
      let rank = idx + 1;
      if (idx > 0 && enriched[idx - 1].votesCount === c.votesCount) {
        // find first index with same votes
        rank = enriched.findIndex((x) => x.votesCount === c.votesCount) + 1;
      }
      const pct = isUnopposed
        ? 100
        : totalPosVotes > 0
        ? Math.round(((c.votesCount / totalPosVotes) * 100) * 100) / 100
        : 0;
      const isWinner =
        (isUnopposed && idx === 0) || (!isUnopposed && !isTie && totalPosVotes > 0 && idx === 0);
      const isTiedForLead = isTie && c.votesCount === topVotes;

      let outcomeLabel = `Rank #${rank}`;
      if (isUnopposed) outcomeLabel = 'Elected Unopposed';
      else if (totalPosVotes === 0) outcomeLabel = '0 Votes Recorded';
      else if (isTiedForLead) outcomeLabel = 'Tied for Lead (No Auto-Winner)';
      else if (isWinner) outcomeLabel = 'Winner / Leading';

      return {
        candidateId: c.candidateId,
        candidateNumber: c.candidateNumber,
        fullName: c.fullName,
        partyOrAffiliation: c.partyOrAffiliation,
        department: c.department,
        photoUrl: c.photoUrl,
        status: c.status,
        votesCount: c.votesCount,
        percentageOfValidVotes: pct,
        rank,
        isWinner,
        isTiedForLead,
        isUnopposed,
        outcomeLabel,
      };
    });

    return {
      positionId: posId,
      positionTitle: String(pos.title || pos.position_name || `Position ${posIdx + 1}`),
      description: String(pos.description || ''),
      displayOrder: Number(pos.displayOrder ?? pos.order ?? posIdx + 1),
      totalCandidates: computedCands.length,
      totalVotesCast: totalPosVotes,
      status: posStatus,
      isTie,
      isUnopposed,
      tiedCandidateIds: isTie ? tiedAtTop.map((t) => t.candidateId) : [],
      tiedCandidateNames: isTie ? tiedAtTop.map((t) => t.fullName) : [],
      winnerCandidateId,
      winnerCandidateName,
      candidates: computedCands,
    };
  });

  // Voter & Scratch Card Denominator Reconciliation
  const totalRegisteredVoters = votersRaw.length;
  let accreditedVoters = 0;
  let disabledVoters = 0;
  let votersWhoVoted = 0;

  for (const v of votersRaw) {
    const isDisabled = String(v.status || '').toLowerCase() === 'disabled';
    if (isDisabled) disabledVoters++;
    else accreditedVoters++;

    if (
      v.hasVoted ||
      v.votingStatus === 'Voted' ||
      String(v.voting_status || '').toLowerCase() === 'voted'
    ) {
      votersWhoVoted++;
    }
  }
  const votersNotVoted = Math.max(0, totalRegisteredVoters - votersWhoVoted);

  // Scratch card inventory metrics
  const cardsGenerated = scratchCardsRaw.length;
  let cardsAllocated = 0;
  let cardsPendingApproval = 0;
  let cardsUsed = 0;
  let cardsUnused = 0;
  let cardsRevoked = 0;

  for (const c of scratchCardsRaw) {
    const st = String(c.status || 'UNUSED').toUpperCase();
    if (c.requestId || c.allocationId || c.teamLeadId) cardsAllocated++;
    if (st === 'PENDING_APPROVAL') cardsPendingApproval++;
    else if (st === 'USED') cardsUsed++;
    else if (st === 'REVOKED') cardsRevoked++;
    else cardsUnused++;
  }
  const cardsApprovedActivated = cardsUsed + cardsUnused;

  // Distinct submitted ballots: checkouts count if present, else fallback to unique receiptId in votes, else votersWhoVoted / cardsUsed
  const uniqueVoteReceipts = new Set(
    votesRaw.map((v: any) => String(v.receiptId || '')).filter(Boolean)
  ).size;
  const totalRecordedBallots =
    checkoutsRaw.length > 0
      ? checkoutsRaw.length
      : uniqueVoteReceipts > 0
      ? uniqueVoteReceipts
      : isScratchCardElection
      ? cardsUsed
      : votersWhoVoted;

  let eligibleElectorateDenominator = 0;
  let denominatorDescription = '';
  if (isScratchCardElection) {
    eligibleElectorateDenominator = cardsApprovedActivated;
    denominatorDescription =
      'Approved & Activated Voting Scratch Cards (Unused + Used; excludes Pending Approval and Revoked cards)';
  } else {
    eligibleElectorateDenominator = accreditedVoters > 0 ? accreditedVoters : totalRegisteredVoters;
    denominatorDescription =
      'Accredited / Active Registered Voters in Election Roll (excludes disabled voter accounts)';
  }

  const turnoutPercentage =
    eligibleElectorateDenominator > 0
      ? Math.min(100, Math.round(((totalRecordedBallots / eligibleElectorateDenominator) * 100) * 100) / 100)
      : 0;

  // Check if election has an APPROVED or OFFICIAL report verifying results
  const matchingReports = (memoryStore.electionReports || []).filter(
    (r: any) => r && String(r.electionId) === targetId
  );
  const approvedReports = matchingReports
    .filter((r: any) => r.status === 'APPROVED' || r.status === 'OFFICIAL' || r.status === 'AMENDED')
    .sort((a: any, b: any) => String(b.approvedAt || b.updatedAt || '').localeCompare(String(a.approvedAt || a.updatedAt || '')));
  const latestApproved = approvedReports[0] || null;

  const yearStr = targetElection.startDate
    ? String(new Date(targetElection.startDate).getFullYear())
    : String(new Date().getFullYear());

  return {
    election: {
      id: targetId,
      referenceNumber:
        String(targetElection.referenceNumber || '') ||
        `GVOX-EL-${yearStr}-${targetId.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase()}`,
      title: String(targetElection.title || targetElection.electionTitle || 'Official Election'),
      description: String(targetElection.description || ''),
      organization: String(targetElection.organization || 'G-VOX Electoral Authority'),
      category: String(targetElection.category || targetElection.electionType || 'Institutional Election'),
      electionType: String(targetElection.electionType || (isScratchCardElection ? 'Scratch Card Election' : 'Registered Voter Election')),
      locationOrConstituency: String(targetElection.location || targetElection.constituency || targetElection.organization || 'National / Institutional'),
      status: String(targetElection.status || 'active'),
      votingAuthMode,
      votingMethodLabel,
      isScratchCardElection,
      startDate: String(targetElection.startDate || ''),
      endDate: String(targetElection.endDate || ''),
      registrationStartDate: String(targetElection.voterRegistrationStartDate || ''),
      registrationEndDate: String(targetElection.voterRegistrationEndDate || ''),
      logoUrl: String(targetElection.logoUrl || ''),
    },
    statistics: {
      totalRegisteredVoters,
      accreditedVoters,
      disabledVoters,
      votersWhoVoted,
      votersNotVoted,
      totalRecordedBallots,
      totalPositionVotesCast,
      eligibleElectorateDenominator,
      denominatorDescription,
      turnoutFormula: 'Turnout (%) = (Total Successfully Recorded Ballots ÷ Eligible Electorate) × 100',
      turnoutPercentage,
      totalPositions: positions.length,
      contestedPositionsCount,
      unopposedPositionsCount,
      vacantPositionsCount,
      tiedPositionsCount,
      totalCandidates: candidatesRaw.length,
      approvedCandidatesCount: positions.reduce((s, p) => s + p.totalCandidates, 0),
      scratchCardBreakdown: {
        applicable: isScratchCardElection,
        cardsGenerated,
        cardsAllocated,
        cardsApprovedActivated,
        cardsPendingApproval,
        cardsUsed,
        cardsUnused,
        cardsRevoked,
      },
    },
    positions,
    hasApprovedResultsReport: Boolean(latestApproved),
    latestApprovedReportId: latestApproved ? String(latestApproved.id) : null,
    latestApprovedReportStatus: latestApproved ? (latestApproved.status as ReportClassification) : null,
  };
}

export function generateReportReferenceId(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `RPT-${ymd}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

export function generateUniqueCertificateId(existingCertificates: any[], category: CertificateCategory): string {
  const prefix = category === 'WINNER' ? 'GVOX-WIN' : 'GVOX-PART';
  const year = new Date().getFullYear();
  const existingSet = new Set((existingCertificates || []).map((c: any) => String(c.certificateId || '').toUpperCase()));
  for (let i = 0; i < 20; i++) {
    const token = crypto.randomBytes(3).toString('hex').toUpperCase();
    const candidate = `${prefix}-${year}-${token}`;
    if (!existingSet.has(candidate)) return candidate;
  }
  return `${prefix}-${year}-${Date.now().toString(36).toUpperCase()}`;
}

export function buildSafeReportFileSlug(electionTitle: string, startDate?: string): string {
  const cleaned = String(electionTitle || 'Election')
    .trim()
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 48);
  const year = startDate && !Number.isNaN(new Date(startDate).getTime())
    ? String(new Date(startDate).getFullYear())
    : String(new Date().getFullYear());
  return `GVOX_Election_Report_${cleaned || 'Official'}_${year}`;
}

export function buildSafeCertificateFileSlug(category: CertificateCategory, recipientName: string): string {
  const cleaned = String(recipientName || 'Recipient')
    .trim()
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 48);
  return category === 'WINNER'
    ? `GVOX_Winner_Certificate_${cleaned || 'Winner'}`
    : `GVOX_Participation_Certificate_${cleaned || 'Participant'}`;
}
