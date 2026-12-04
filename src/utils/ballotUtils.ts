import { Candidate, Position } from '../types';

/**
 * Validates candidate eligibility for casting votes on ballots.
 * - deleted = false
 * - status != 'disqualified' | 'disabled' | 'suspended' | 'inactive'
 * - disqualified = false
 */
export function isCandidateEligible(candidate: any): boolean {
  if (!candidate) return false;

  // Check deleted flag
  if (candidate.deleted === true) return false;

  // Check disqualified flag or status
  if (candidate.disqualified === true) return false;
  const statusStr = String(candidate.status || '').trim().toUpperCase();
  if (statusStr === 'DISQUALIFIED' || statusStr === 'DISABLED' || statusStr === 'SUSPENDED' || statusStr === 'INACTIVE') {
    return false;
  }

  // Check approvalStatus if present
  const approvalStr = String(candidate.approvalStatus || candidate.approval_status || '').trim().toUpperCase();
  if (approvalStr === 'REJECTED' || approvalStr === 'DISQUALIFIED') {
    return false;
  }

  // Allow standard active / cleared / approved statuses
  return statusStr === 'ACTIVE' || statusStr === 'CLEARED' || statusStr === '' || statusStr === 'APPROVED';
}

/**
 * Checks if a position is currently active and open for ballot rendering.
 */
export function isPositionActive(position: any): boolean {
  if (!position) return false;
  if (position.deleted === true) return false;
  const st = String(position.status || '').trim().toLowerCase();
  return st !== 'inactive' && st !== 'disabled' && st !== 'archived';
}

export function getCandidatesForPosition(pos: any, allCandidates: any[]): Candidate[] {
  if (!pos || !Array.isArray(allCandidates)) return [];
  const posIdStr = String(pos.id || '').trim();
  const posTitleStr = String(pos.title || pos.position_name || '').trim().toLowerCase();

  return allCandidates.filter((c) => {
    if (!c) return false;
    const cPosId = String(c.positionId || c.position_id || '').trim();
    const cPosTitle = String(c.positionTitle || c.position_title || '').trim().toLowerCase();

    if (cPosId && posIdStr && cPosId === posIdStr) return true;
    if (cPosTitle && posTitleStr && cPosTitle === posTitleStr) return true;
    return false;
  });
}

export interface OptimizedBallotPosition {
  position: Position;
  approvedCandidates: Candidate[];
  isUnopposed: boolean;
  unopposedCandidate: Candidate | null;
}

export interface OptimizedBallotStructure {
  activePositions: OptimizedBallotPosition[];
  contestedPositions: OptimizedBallotPosition[];
  unopposedPositions: OptimizedBallotPosition[];
  totalPositionsCount: number;
  contestedCount: number;
  unopposedCount: number;
}

/**
 * Pre-indexes and caches ballot positions and approved candidates for sub-millisecond ballot rendering.
 * Automatically classifies unopposed positions so they can be rendered with unopposed badges
 * and excluded from voting calculation requirements.
 */
export function getOptimizedBallotLayout(
  positions: Position[],
  candidates: Candidate[]
): OptimizedBallotStructure {
  if (!Array.isArray(positions)) {
    return {
      activePositions: [],
      contestedPositions: [],
      unopposedPositions: [],
      totalPositionsCount: 0,
      contestedCount: 0,
      unopposedCount: 0,
    };
  }

  // Filter only active positions and sort by display order
  const sortedActive = positions
    .filter(isPositionActive)
    .sort((a, b) => (Number(a.order ?? a.displayOrder ?? 0) - Number(b.order ?? b.displayOrder ?? 0)));

  // Pre-index eligible candidates by position ID and title for O(1) retrieval
  const candidatesByPosId = new Map<string, Candidate[]>();
  const candidatesByPosTitle = new Map<string, Candidate[]>();

  if (Array.isArray(candidates)) {
    for (const c of candidates) {
      if (!isCandidateEligible(c)) continue;

      const anyC = c as any;
      const pId = String(c.positionId || anyC.position_id || '').trim();
      if (pId) {
        if (!candidatesByPosId.has(pId)) candidatesByPosId.set(pId, []);
        candidatesByPosId.get(pId)!.push(c);
      }

      const pTitle = String(c.positionTitle || anyC.position_title || '').trim().toLowerCase();
      if (pTitle) {
        if (!candidatesByPosTitle.has(pTitle)) candidatesByPosTitle.set(pTitle, []);
        candidatesByPosTitle.get(pTitle)!.push(c);
      }
    }
  }

  const activePositions: OptimizedBallotPosition[] = [];
  const contestedPositions: OptimizedBallotPosition[] = [];
  const unopposedPositions: OptimizedBallotPosition[] = [];

  for (const pos of sortedActive) {
    const posId = String(pos.id || '').trim();
    const posTitle = String(pos.title || pos.position_name || '').trim().toLowerCase();

    const fromId = candidatesByPosId.get(posId) || [];
    const fromTitle = candidatesByPosTitle.get(posTitle) || [];
    
    // Deduplicate candidates
    const seenIds = new Set<string>();
    const approvedCandidates: Candidate[] = [];
    for (const c of [...fromId, ...fromTitle]) {
      const cId = c.id || `${c.name}-${c.party}`;
      if (!seenIds.has(cId)) {
        seenIds.add(cId);
        approvedCandidates.push(c);
      }
    }

    // CRITICAL USER MANDATE: ANY POSITION WITHOUT A CANDIDATE SHOULD NOT APPEAR ON THE BALLOT
    if (approvedCandidates.length === 0) {
      continue;
    }

    const isUnopposed = approvedCandidates.length === 1;
    const item: OptimizedBallotPosition = {
      position: pos,
      approvedCandidates,
      isUnopposed,
      unopposedCandidate: isUnopposed ? approvedCandidates[0] : null,
    };

    activePositions.push(item);
    if (isUnopposed) {
      unopposedPositions.push(item);
    } else if (approvedCandidates.length > 1) {
      contestedPositions.push(item);
    }
  }

  return {
    activePositions,
    contestedPositions,
    unopposedPositions,
    totalPositionsCount: activePositions.length,
    contestedCount: contestedPositions.length,
    unopposedCount: unopposedPositions.length,
  };
}
