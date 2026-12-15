import crypto from 'crypto';

export const GOV_CREDENTIAL_PREFIX = 'GOV';

/** Prefix for every G-VOX Voting Access Code. */
export const VOTING_ACCESS_CODE_PREFIX = 'GVOX';

/**
 * Unambiguous alphabet for G-VOX Voting Access Codes.
 * Excludes confusing characters: I, O, 0, 1 (32 characters, so byte % 32 is uniform).
 */
export const VOTING_ACCESS_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VOTING_ACCESS_CODE_BODY_REGEX = /^[A-HJ-NP-Z2-9]{8}$/;

export type StandardCredentialType =
  | 'VOTING_PIN'
  | 'SCRATCH_CARD'
  | 'DELEGATE_ACCESS_CODE';

/**
 * Generates a secure random G-VOX Voting Access Code in the format GVOX-XXXX-XXXX
 * (e.g. GVOX-K7M9-XP4Q). Always uppercase alphanumeric, never purely numeric.
 */
export function generateVotingAccessCode(): string {
  const bytes = crypto.randomBytes(8);
  let body = '';
  for (let i = 0; i < 8; i++) {
    body += VOTING_ACCESS_CODE_ALPHABET[bytes[i] % VOTING_ACCESS_CODE_ALPHABET.length];
  }
  return `${VOTING_ACCESS_CODE_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
}

/**
 * Generates a standardized delegate or Team Lead registration access code
 * carrying the GOV prefix (e.g. GOV-XXXXX-XXXXX).
 */
export function generateGovAccessCode(groups: number = 2, groupLen: number = 5): string {
  const parts: string[] = [];
  for (let g = 0; g < groups; g++) {
    const bytes = crypto.randomBytes(groupLen);
    let seg = '';
    for (let i = 0; i < groupLen; i++) {
      seg += VOTING_ACCESS_CODE_ALPHABET[bytes[i] % VOTING_ACCESS_CODE_ALPHABET.length];
    }
    parts.push(seg);
  }
  return formatGovVotingCode(parts.join('-'), 'DELEGATE_ACCESS_CODE');
}

/**
 * Centralized formatter for all G-VOX credentials.
 * - GVOX scratch cards are preserved unchanged.
 * - VOTING_PIN values are normalized to GVOX-XXXX-XXXX (new format). Legacy GOVNNNNNN
 *   values are kept in their legacy shape so existing records keep working.
 * - DELEGATE_ACCESS_CODE / REGISTRATION_INVITATION values get the GOV- prefix.
 */
export function formatGovVotingCode(
  rawCode: unknown,
  credentialType: StandardCredentialType | string = 'VOTING_PIN'
): string {
  const normalizedType = String(credentialType || '').trim().toUpperCase();
  const raw = String(rawCode || '').trim().toUpperCase();
  if (!raw) return '';

  // Never attach a prefix to scratch cards
  if (
    normalizedType === 'SCRATCH_CARD' ||
    normalizedType === 'SCRATCH_CARD_ONLY' ||
    normalizedType === 'PHONE_LINKED_SCRATCH_CARD'
  ) {
    return raw.replace(/\s+/g, '');
  }

  if (normalizedType === 'DELEGATE_ACCESS_CODE' || normalizedType === 'REGISTRATION_INVITATION') {
    const compact = raw.replace(/[^A-Z0-9-]/g, '');
    if (compact.startsWith(`${GOV_CREDENTIAL_PREFIX}-`)) {
      return compact;
    }
    if (compact.startsWith(GOV_CREDENTIAL_PREFIX) && compact.length > 3) {
      const rest = compact.slice(3).replace(/^-+/, '');
      return rest ? `${GOV_CREDENTIAL_PREFIX}-${rest}` : compact;
    }
    return `${GOV_CREDENTIAL_PREFIX}-${compact.replace(/^-+/, '')}`;
  }

  // VOTING_PIN / NORMAL_VOTER_LOGIN
  const compact = raw.replace(/[^A-Z0-9]/g, '');
  if (!compact) return '';

  if (compact.startsWith(VOTING_ACCESS_CODE_PREFIX)) {
    const body = compact.slice(VOTING_ACCESS_CODE_PREFIX.length).slice(0, 8);
    if (!body) return VOTING_ACCESS_CODE_PREFIX;
    if (body.length <= 4) return `${VOTING_ACCESS_CODE_PREFIX}-${body}`;
    return `${VOTING_ACCESS_CODE_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
  }

  // Legacy GOV + 6 numeric digits, or bare 6 digits
  if (/^GOV\d{6}$/.test(compact)) return compact;
  if (/^\d{6}$/.test(compact)) return `${GOV_CREDENTIAL_PREFIX}${compact}`;

  return compact;
}

/**
 * Checks whether an incoming value is a valid G-VOX Voting Access Code
 * (GVOX-XXXX-XXXX, with or without hyphens) or a legacy GOVNNNNNN / NNNNNN code.
 */
export function isValidGovVotingPinInput(raw: unknown): boolean {
  const cleaned = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.startsWith(VOTING_ACCESS_CODE_PREFIX)) {
    return VOTING_ACCESS_CODE_BODY_REGEX.test(cleaned.slice(VOTING_ACCESS_CODE_PREFIX.length));
  }
  return /^(?:GOV)?\d{6}$/.test(cleaned);
}

/**
 * Extracts the bare 6-digit body if input matches legacy GOVXXXXXX or XXXXXX.
 */
export function extractSixDigitPinBody(raw: unknown): string | null {
  const cleaned = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^\d{6}$/.test(cleaned)) return cleaned;
  if (/^GOV\d{6}$/.test(cleaned)) return cleaned.slice(3);
  return null;
}

/**
 * Returns deduplicated candidate strings to check against stored hashes.
 * Supports the new GVOX-XXXX-XXXX format (typed with or without hyphens) and
 * legacy GOVNNNNNN / NNNNNN credentials already stored in the database.
 */
export function getVotingPinVerificationCandidates(rawInput: unknown): string[] {
  const rawTrimmed = String(rawInput || '').trim();
  const compactUpper = rawTrimmed.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const candidates: string[] = [];

  const pushUnique = (val: string) => {
    if (val && !candidates.includes(val)) {
      candidates.push(val);
    }
  };

  pushUnique(rawTrimmed);
  pushUnique(compactUpper);

  if (compactUpper.startsWith(VOTING_ACCESS_CODE_PREFIX)) {
    const body = compactUpper.slice(VOTING_ACCESS_CODE_PREFIX.length);
    if (VOTING_ACCESS_CODE_BODY_REGEX.test(body)) {
      pushUnique(`${VOTING_ACCESS_CODE_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`);
    }
  }

  const sixDigits = extractSixDigitPinBody(compactUpper);
  if (sixDigits) {
    pushUnique(`${GOV_CREDENTIAL_PREFIX}${sixDigits}`);
    pushUnique(sixDigits);
  }

  return candidates;
}

/**
 * Normalizes text to clean GSM-7 friendly ASCII characters (converting curly quotes,
 * dashes, and accented characters) so voter/election names do not accidentally push
 * SMSLive247 messages into 70-char UCS-2 encoding.
 */
export function normalizeAsciiForGsm7(input: unknown): string {
  return String(input || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\n]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateForSms(input: unknown, maxLen: number): string {
  const clean = normalizeAsciiForGsm7(input);
  if (maxLen <= 0) return '';
  if (clean.length <= maxLen) return clean;
  if (maxLen <= 3) return clean.slice(0, maxLen);
  return `${clean.slice(0, maxLen - 3).trimEnd()}...`;
}
