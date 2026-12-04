import { Candidate } from '../types';

export interface CandidateOperationResult {
  success: boolean;
  message?: string;
  error?: string;
  candidate?: Candidate;
  candidates?: Candidate[];
}

export function normalizeText(text: string | null | undefined): string {
  return String(text || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function normalizePhoneDigits(phone: string | null | undefined): string {
  return String(phone || '').replace(/\D/g, '');
}

/**
 * Fetch all candidates from API
 */
export async function fetchCandidates(): Promise<Candidate[]> {
  try {
    const res = await fetch('/api/candidates', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    if (Array.isArray(data)) {
      return data;
    }
    if (Array.isArray(data?.candidates)) return data.candidates;
    if (Array.isArray(data?.data)) return data.data;
    return [];
  } catch (e) {
    console.warn('Failed to fetch candidates from API:', e);
    return [];
  }
}


export async function fetchCandidateDetails(idOrCandidateNumber: string): Promise<Candidate | null> {
  if (!idOrCandidateNumber) return null;
  try {
    const candidates = await fetchCandidates();
    const found = candidates.find(
      (c) =>
        String(c.id) === String(idOrCandidateNumber) ||
        String(c.candidateNumber) === String(idOrCandidateNumber) ||
        String(c.candidate_number) === String(idOrCandidateNumber)
    );
    return found || null;
  } catch {
    return null;
  }
}

export async function getCandidateVoteCount(candidateId: string): Promise<number> {
  try {
    const res = await fetch('/api/votes');
    if (!res.ok) return 0;
    const votes = await res.json();
    if (!Array.isArray(votes)) return 0;
    return votes.filter((v: any) => String(v.candidateId || v.aspirantId) === String(candidateId)).length;
  } catch {
    return 0;
  }
}

export async function createCandidate(candidateData: {
  name: string;
  positionId: string;
  positionTitle?: string;
  party?: string;
  manifesto?: string;
  bio?: string;
  photoUrl?: string;
  phone?: string;
  email?: string;
  candidateNumber?: string | number;
  status?: string;
}): Promise<CandidateOperationResult> {
  try {
    const sanitizedName = String(candidateData.name || '').trim().toUpperCase();
    if (!sanitizedName) {
      return { success: false, error: 'Candidate name cannot be empty.' };
    }
    if (!candidateData.positionId) {
      return { success: false, error: 'Position selection is required.' };
    }

    const payload = {
      ...candidateData,
      name: sanitizedName,
      full_name: sanitizedName,
      party: candidateData.party ? String(candidateData.party).trim().toUpperCase() : 'INDEPENDENT',
      manifesto: candidateData.manifesto ? String(candidateData.manifesto).trim().toUpperCase() : '',
      bio: candidateData.bio ? String(candidateData.bio).trim().toUpperCase() : '',
      status: candidateData.status || 'cleared',
    };

    const res = await fetch('/api/candidates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { success: false, error: errData.error || errData.message || 'Failed to create candidate.' };
    }

    const resPayload = await res.json();
    const created = resPayload?.candidate || resPayload?.data || resPayload;
    return { success: true, candidate: created, message: resPayload?.message || 'Candidate added successfully.' };
  } catch (err: any) {
    return { success: false, error: err.message || 'Network error creating candidate.' };
  }
}


export async function updateCandidate(
  id: string,
  updatedData: Partial<Candidate>
): Promise<CandidateOperationResult> {
  try {
    const res = await fetch(`/api/candidates/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedData),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { success: false, error: errData.error || errData.message || 'Failed to update candidate.' };
    }

    const payload = await res.json();
    const updated = payload?.candidate || payload?.data || payload;
    return { success: true, candidate: updated, message: payload?.message || 'Candidate updated successfully.' };
  } catch (err: any) {
    return { success: false, error: err.message || 'Network error updating candidate.' };
  }
}


export async function deleteCandidate(id: string): Promise<CandidateOperationResult> {
  try {
    const res = await fetch(`/api/candidates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { success: false, error: errData.error || 'Failed to delete candidate.' };
    }

    return { success: true, message: 'Candidate deleted successfully.' };
  } catch (err: any) {
    return { success: false, error: err.message || 'Network error deleting candidate.' };
  }
}

