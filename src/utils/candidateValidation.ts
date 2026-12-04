/**
 * Candidate Aspirant Validation Utilities
 * 
 * Rules:
 * 1. Don't allow a particular aspirant to register for a particular position twice.
 * 2. Don't allow a particular aspirant to register for more than one position (dual candidacy prohibited).
 * 3. Aspirants can have the same name, but MUST have unique phone numbers and email addresses.
 * 4. Checking criteria uniquely evaluates Phone, Email, and Name across all registered aspirants.
 */

export function normalizePhone(phone?: string): string {
  if (!phone) return '';
  return String(phone).replace(/\D/g, '');
}

export function phonesMatch(phone1?: string, phone2?: string): boolean {
  if (!phone1 || !phone2) return false;
  const p1 = normalizePhone(phone1);
  const p2 = normalizePhone(phone2);
  if (!p1 || !p2) return false;
  if (p1 === p2) return true;
  // If Nigerian or international with 10+ digits, compare the last 10 digits
  if (p1.length >= 10 && p2.length >= 10 && p1.slice(-10) === p2.slice(-10)) {
    return true;
  }
  return false;
}

export function emailsMatch(email1?: string, email2?: string): boolean {
  if (!email1 || !email2) return false;
  const e1 = String(email1).trim().toLowerCase();
  const e2 = String(email2).trim().toLowerCase();
  if (!e1 || !e2) return false;
  return e1 === e2;
}

export function namesMatch(name1?: string, name2?: string): boolean {
  if (!name1 || !name2) return false;
  const n1 = String(name1).trim().toLowerCase().replace(/\s+/g, ' ');
  const n2 = String(name2).trim().toLowerCase().replace(/\s+/g, ' ');
  if (!n1 || !n2) return false;
  return n1 === n2;
}

export interface CandidateAspirantValidationResult {
  isValid: boolean;
  error?: string;
  code?: 'SAME_POSITION_TWICE' | 'MULTIPLE_POSITIONS' | 'UNIQUE_CREDENTIAL_CONFLICT' | 'AMBIGUOUS_DUPLICATE';
  conflictingCandidate?: any;
  conflictingFields?: string[];
}

export function validateCandidateRegistration(
  newCandidate: {
    id?: string;
    name: string;
    email?: string;
    phone?: string;
    positionId: string;
    positionTitle?: string;
  },
  existingCandidates: any[],
  positions: any[] = [],
  excludeId?: string
): CandidateAspirantValidationResult {
  const trimmedName = String(newCandidate.name || '').trim();
  const email = String(newCandidate.email || '').trim();
  const phone = String(newCandidate.phone || '').trim();
  const targetPosId = String(newCandidate.positionId || '').trim();

  // Helper to resolve readable position title
  const getPosTitle = (posId: string, fallback?: string) => {
    if (fallback && fallback.trim()) return fallback.trim();
    const found = positions.find((p) => String(p.id) === String(posId));
    return found ? found.title : 'Elective Office';
  };

  const targetPosTitle = getPosTitle(targetPosId, newCandidate.positionTitle);

  for (const existing of existingCandidates) {
    if (!existing) continue;
    // Skip if editing the same record
    const existingId = String(existing.id || existing._id || '');
    if (excludeId && existingId === String(excludeId)) continue;
    if (newCandidate.id && existingId === String(newCandidate.id)) continue;

    const existingName = String(existing.name || existing.full_name || '').trim();
    const existingEmail = String(existing.email || '').trim();
    const existingPhone = String(existing.phone || '').trim();
    const existingPosId = String(existing.positionId || existing.position_id || '').trim();
    const existingPosTitle = getPosTitle(existingPosId, existing.positionTitle || existing.position_title);

    const isSamePosition = Boolean(targetPosId && existingPosId && targetPosId === existingPosId);

    const isNameMatch = namesMatch(trimmedName, existingName);
    const isPhoneMatch = phonesMatch(phone, existingPhone);
    const isEmailMatch = emailsMatch(email, existingEmail);

    const matchedCredentials: string[] = [];
    if (isPhoneMatch) matchedCredentials.push(`phone number "${phone}"`);
    if (isEmailMatch) matchedCredentials.push(`email "${email}"`);

    // Case 1: Matching Unique Identifiers (Phone or Email)
    // As per user specification: "Aspirant can have the same name but not the same phone number or email. So the checking criteria should be unique"
    if (isPhoneMatch || isEmailMatch) {
      // If the candidate has the same name (or clearly the same person):
      if (isNameMatch || (!trimmedName && !existingName)) {
        if (isSamePosition) {
          // Rule: Don't allow a particular aspirant to register for a particular position twice
          return {
            isValid: false,
            code: 'SAME_POSITION_TWICE',
            conflictingCandidate: existing,
            conflictingFields: matchedCredentials,
            error: `Duplicate Registration: Candidate aspirant "${existingName || trimmedName}" is already registered for this position ("${existingPosTitle}"). An aspirant cannot register for the same position twice. (Matched unique ${matchedCredentials.join(' and ')}).`,
          };
        } else {
          // Rule: Don't allow a particular aspirant to register for more than one position
          return {
            isValid: false,
            code: 'MULTIPLE_POSITIONS',
            conflictingCandidate: existing,
            conflictingFields: matchedCredentials,
            error: `Dual Candidacy Prohibited: Candidate aspirant "${existingName || trimmedName}" is already registered for another elective office ("${existingPosTitle}"). An aspirant is strictly not allowed to register for more than one position. (Matched unique ${matchedCredentials.join(' and ')}).`,
          };
        }
      } else {
        // Name is different, but Phone or Email is already assigned to an existing aspirant!
        return {
          isValid: false,
          code: 'UNIQUE_CREDENTIAL_CONFLICT',
          conflictingCandidate: existing,
          conflictingFields: matchedCredentials,
          error: `Unique Credential Conflict: The ${matchedCredentials.join(' and ')} is already registered to candidate aspirant "${existingName}" contesting for "${existingPosTitle}". Aspirants can share names, but phone numbers and emails must be unique.`,
        };
      }
    }

    // Case 2: Matching Name, but BOTH Phone and Email are different:
    // User instruction: "But note Aspirant can have the same name but not the same phone number or email. So the checking criteria should be unique"
    // If phone and email are non-empty and different, this is a DIFFERENT person who happens to share the same name.
    // That is ALLOWED!

    // Case 3: Matching Name, but neither the new aspirant nor the existing candidate has any Phone or Email to distinguish them:
    if (isNameMatch && !phone && !existingPhone && !email && !existingEmail) {
      if (isSamePosition) {
        return {
          isValid: false,
          code: 'SAME_POSITION_TWICE',
          conflictingCandidate: existing,
          conflictingFields: ['name'],
          error: `Duplicate Candidate: A candidate named "${trimmedName}" is already registered for "${existingPosTitle}". To register a different individual with the same name, please provide their unique phone number or email address.`,
        };
      } else {
        return {
          isValid: false,
          code: 'MULTIPLE_POSITIONS',
          conflictingCandidate: existing,
          conflictingFields: ['name'],
          error: `Dual Candidacy Prohibited: A candidate named "${trimmedName}" is already registered for "${existingPosTitle}". If this is a different individual with the same name, please provide their unique phone number or email address to verify they are not the same aspirant.`,
        };
      }
    }
  }

  return { isValid: true };
}
