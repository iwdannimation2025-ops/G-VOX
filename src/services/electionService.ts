import { Election } from '../types';

export interface ElectionOperationResult {
  success: boolean;
  message?: string;
  error?: string;
  election?: Election;
  elections?: Election[];
}

export const DEFAULT_ELECTION_DATA: Election = {
  id: 'elec-default',
  title: '2026 GENERAL STUDENT GOVERNMENT & EXECUTIVE COUNCIL ELECTION',
  organization: 'UNIVERSITY ELECTORAL COMMISSION BOARD',
  description: 'Official democratic ballot for electing the Executive Council, Faculty Representatives, and Student Union Officials.',
  startDate: new Date().toISOString(),
  endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  voterRegistrationStartDate: new Date().toISOString(),
  voterRegistrationEndDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
  status: 'active',
  allowPublicResults: true,
  showResultsAfterCloseOnly: false,
  logoUrl: '',
  heroImageUrl: '/voting_people_background.jpg',
  imageUrl: '/voting_people_background.jpg',
  heroImageBrightness: 130,
  heroImageOpacity: 45,
  themeColor: '#F36B14',
  ballotInstructions: 'Please vote conscientiously. Each voter is permitted exactly one certified ballot submission.',
  enforceOnePersonOneVote: true,
  restrictVoterLogin: true,
  isWorkClosed: false,
  updatedAt: new Date().toISOString(),
};

export async function fetchElections(): Promise<Election[]> {
  try {
    const res = await fetch('/api/elections', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data)
      ? data
      : Array.isArray(data?.elections)
      ? data.elections
      : Array.isArray(data?.data)
      ? data.data
      : [];
    return list;
  } catch (e) {
    console.warn('Failed to fetch elections from API:', e);
    return [];
  }
}

export async function fetchActiveElection(): Promise<Election | null> {
  try {
    const res = await fetch('/api/elections/active', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data) return null;
    if (typeof data === 'object' && 'election' in data) {
      return data.election || null;
    }
    return data?.id ? data : null;
  } catch {
    return null;
  }
}

export async function createElection(
  newElectionData: Partial<Election>,
  token?: string
): Promise<ElectionOperationResult & { code?: string }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/elections', {
      method: 'POST',
      headers,
      body: JSON.stringify(newElectionData),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return {
        success: false,
        code: errData.code,
        error: errData.error || errData.message || 'Failed to create election.',
      };
    }

    const payload = await res.json();
    const created = payload?.election || payload?.data || payload;
    return { success: true, election: created, message: payload?.message || 'Election created successfully.' };
  } catch (err: any) {
    return { success: false, error: err.message || 'Network error creating election.' };
  }
}


export async function updateElection(
  id: string,
  updatedData: Partial<Election> & { superAdminOverride?: boolean; overrideReason?: string },
  token?: string
): Promise<ElectionOperationResult> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/elections/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(updatedData),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { success: false, error: errData.error || errData.message || 'Failed to update election.' };
    }

    const payload = await res.json();
    const updated = payload?.election || payload?.data || payload;
    return { success: true, election: updated, message: payload?.message || 'Election settings saved successfully.' };
  } catch (err: any) {
    return { success: false, error: err.message || 'Network error updating election.' };
  }
}


export async function deleteElection(id: string, token?: string): Promise<ElectionOperationResult> {
  try {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/elections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { success: false, error: errData.error || errData.message || 'Failed to delete election.' };
    }

    const payload = await res.json().catch(() => ({}));
    return { success: true, election: payload?.activeElection, message: payload?.message || 'Election deleted successfully.' };
  } catch (err: any) {
    return { success: false, error: err.message || 'Network error deleting election.' };
  }
}

export const deleteElectionDirect = deleteElection;

export async function activateElection(id: string, token?: string): Promise<ElectionOperationResult> {
  try {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/elections/${encodeURIComponent(id)}/activate`, {
      method: 'POST',
      headers,
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { success: false, error: errData.error || errData.message || 'Failed to activate election.' };
    }

    const data = await res.json();
    return { success: true, election: data.election, message: 'Election activated successfully.' };
  } catch (err: any) {
    return { success: false, error: err.message || 'Network error activating election.' };
  }
}


export async function resetElection(targetId?: string, token?: string): Promise<ElectionOperationResult> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/elections/reset', {
      method: 'POST',
      headers,
      body: JSON.stringify({ electionId: targetId }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { success: false, error: errData.error || 'Failed to reset election settings.' };
    }

    const data = await res.json();
    return { success: true, election: data.election, message: 'Election reset to factory settings.' };
  } catch (err: any) {
    return { success: false, error: err.message || 'Network error resetting election.' };
  }
}


export async function wipeAllTables(
  customTitle?: string,
  customOrg?: string,
  token?: string
): Promise<{ success: boolean; message: string; error?: string }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/elections/wipe', {
      method: 'POST',
      headers,
      body: JSON.stringify({ customTitle, customOrg }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { success: false, message: 'Failed to wipe system data', error: errData.error || 'Failed to wipe system data.' };
    }

    return { success: true, message: 'All system data and records wiped cleanly.' };
  } catch (err: any) {
    return { success: false, message: 'Network error wiping database tables', error: err.message || 'Network error wiping database tables.' };
  }
}

