import { Position } from '../types';

export interface PositionOperationResult {
  success: boolean;
  message?: string;
  error?: string;
  position?: Position;
  positions?: Position[];
}

/**
 * Normalizes a position title for casing and whitespace invariant comparison.
 */
export function normalizePositionTitle(title: string): string {
  return String(title || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Fetch all positions from API
 */
export async function fetchPositions(): Promise<Position[]> {
  try {
    const res = await fetch('/api/positions', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    if (Array.isArray(data)) {
      return data;
    }
    if (Array.isArray(data?.positions)) return data.positions;
    if (Array.isArray(data?.data)) return data.data;
    return [];
  } catch (e) {
    console.warn('Failed to fetch positions from API:', e);
    return [];
  }
}


export async function getAssignedCandidatesForPosition(positionId: string): Promise<Array<{ id: string; name: string }>> {
  try {
    const res = await fetch('/api/candidates', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    const candidates = Array.isArray(data) ? data : Array.isArray(data?.candidates) ? data.candidates : Array.isArray(data?.data) ? data.data : [];
    return candidates
      .filter((c: any) => String(c.positionId || c.position_id) === String(positionId))
      .map((c: any) => ({ id: c.id, name: c.name || c.full_name || 'Candidate' }));
  } catch {
    return [];
  }
}

export async function checkPositionExists(positionName: string, excludeId?: string): Promise<{ exists: boolean; existingPosition?: Position }> {
  try {
    const trimmed = String(positionName || '').trim();
    if (!trimmed) return { exists: false };
    const normalized = normalizePositionTitle(trimmed);

    const positions = await fetchPositions();
    const existing = positions.find((p) => {
      if (excludeId && (p.id === excludeId || (p as any)._id === excludeId)) return false;
      const pTitle = normalizePositionTitle(p.title || (p as any).position_name || '');
      return pTitle === normalized;
    });

    return {
      exists: Boolean(existing),
      existingPosition: existing,
    };
  } catch {
    return { exists: false };
  }
}

export async function createPosition(
  title: string,
  description?: string,
  displayOrder?: number
): Promise<PositionOperationResult> {
  try {
    const rawTitle = String(title || '').trim();
    if (!rawTitle) {
      return { success: false, error: 'Position title is required.' };
    }

    const payload = {
      title: rawTitle,
      position_name: rawTitle,
      description: description ? String(description).trim() : '',
      displayOrder: typeof displayOrder === 'number' ? displayOrder : 1,
    };

    const res = await fetch('/api/positions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const duplicateMsg =
        data.error ||
        data.message ||
        `The position "${rawTitle}" already exists and cannot be registered again.`;
      return {
        success: false,
        error: duplicateMsg,
      };
    }

    const created = data.position || data.data || data;
    return {
      success: true,
      position: created,
      message: 'Elective position registered successfully.',
    };
  } catch (err: any) {
    return { success: false, error: err.message || 'Position already exists in the system. Please enter a different position name.' };
  }
}


export async function updatePosition(
  id: string,
  updates: {
    title?: string;
    description?: string;
    displayOrder?: number;
  }
): Promise<PositionOperationResult> {
  try {
    const res = await fetch(`/api/positions/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { success: false, error: errData.error || errData.message || 'Failed to update position.' };
    }

    const payload = await res.json();
    const updated = payload?.position || payload?.data || payload;
    return { success: true, position: updated, message: payload?.message || 'Position updated successfully.' };
  } catch (err: any) {
    return { success: false, error: err.message || 'Network error updating position.' };
  }
}


export async function deletePosition(id: string): Promise<PositionOperationResult> {
  try {
    const res = await fetch(`/api/positions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { success: false, error: errData.error || 'Failed to delete position.' };
    }

    return { success: true, message: 'Position deleted successfully.' };
  } catch (err: any) {
    return { success: false, error: err.message || 'Network error deleting position.' };
  }
}

