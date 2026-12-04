/**
 * Voter ID Generation Utility
 * Generates short, professional Voter IDs in the standard format:
 * VTR-1001D (where 1001 is sequential starting from 1001, and D is the uppercase first letter of the voter's full name)
 */

export function generateShortVoterId(
  fullName: string = '',
  existingVoters: Array<{ voterId?: string; id?: string }> = []
): string {
  const cleanName = (fullName || '').trim();
  const firstLetter = cleanName ? cleanName.charAt(0).toUpperCase() : 'D';

  let maxSeq = 1000;
  for (const v of existingVoters) {
    if (!v?.voterId) continue;
    const match = v.voterId.match(/VTR-(\d+)/i);
    if (match && match[1]) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxSeq && num < 100000) {
        maxSeq = num;
      }
    }
  }

  const nextSeq = maxSeq + 1;
  return `VTR-${nextSeq}${firstLetter}`;
}

/**
 * Updates the letter suffix of a short voter ID when the user's name changes
 */
export function updateVoterIdInitial(currentVoterId: string, newFullName: string): string {
  const cleanName = (newFullName || '').trim();
  const firstLetter = cleanName ? cleanName.charAt(0).toUpperCase() : 'D';

  const match = (currentVoterId || '').trim().match(/^(VTR-\d+)[A-Z]?$/i);
  if (match && match[1]) {
    return `${match[1].toUpperCase()}${firstLetter}`;
  }
  return currentVoterId;
}
