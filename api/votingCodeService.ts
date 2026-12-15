import crypto from 'crypto';

export const GOV_CREDENTIAL_PREFIX = 'GOV';

export type StandardCredentialType =
  | 'OTP'
  | 'VOTING_PIN'
  | 'SCRATCH_CARD'
  | 'DELEGATE_ACCESS_CODE';

const ACCESS_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a standardized 6-digit G-VOX Voting Access Code carrying the GOV prefix
 * (e.g. GOV583921). Never returns an unprefixed voting PIN.
 */
export function generateGovVotingPin(): string {
  const digits = String(crypto.randomInt(100000, 1000000));
  return formatGovVotingCode(digits, 'VOTING_PIN');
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
      seg += ACCESS_CODE_ALPHABET[bytes[i] % ACCESS_CODE_ALPHABET.length];
    }
    parts.push(seg);
  }
  return formatGovVotingCode(parts.join('-'), 'DELEGATE_ACCESS_CODE');
}

/**
 * Centralized formatter for all G-VOX voting credentials.
 * - Preserves OTPs and GVOX scratch cards unchanged without adding a GOV prefix.
 * - Attaches/normalizes the GOV prefix for all VOTING_PIN and DELEGATE_ACCESS_CODE values.
 */
export function formatGovVotingCode(
  rawCode: unknown,
  credentialType: StandardCredentialType | string = 'VOTING_PIN'
): string {
  const normalizedType = String(credentialType || '').trim().toUpperCase();
  const raw = String(rawCode || '').trim().toUpperCase();
  if (!raw) return '';

  // Never attach GOV to OTPs or GVOX scratch cards
  if (
    normalizedType === 'OTP' ||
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

  // Default: VOTING_PIN / NORMAL_VOTER_LOGIN -> GOV + alphanumeric/digit body (e.g. GOV583921)
  const stripped = raw.replace(/[^A-Z0-9]/g, '');
  if (!stripped) return '';
  if (stripped.startsWith(GOV_CREDENTIAL_PREFIX)) {
    return stripped;
  }
  return `${GOV_CREDENTIAL_PREFIX}${stripped}`;
}

/**
 * Checks whether an incoming PIN matches either the standardized GOVXXXXXX format
 * or legacy 6-digit numeric format for backward compatibility.
 */
export function isValidGovVotingPinInput(raw: unknown): boolean {
  const cleaned = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^(?:GOV)?\d{6}$/.test(cleaned);
}

/**
 * Extracts the bare 6-digit body if input matches GOVXXXXXX or XXXXXX.
 */
export function extractSixDigitPinBody(raw: unknown): string | null {
  const cleaned = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^\d{6}$/.test(cleaned)) return cleaned;
  if (/^GOV\d{6}$/.test(cleaned)) return cleaned.slice(3);
  return null;
}

/**
 * Returns deduplicated candidate strings to check against stored PBKDF2/legacy hashes,
 * preserving seamless authentication for both newly issued GOV-prefixed credentials
 * and legacy unprefixed 6-digit voter credentials already stored in the database.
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

  const sixDigits = extractSixDigitPinBody(compactUpper);
  if (sixDigits) {
    pushUnique(`${GOV_CREDENTIAL_PREFIX}${sixDigits}`);
    pushUnique(sixDigits);
  }

  return candidates;
}

/**
 * Determines whether a message category represents an internal GOV voting/delegate credential
 * (must be dispatched as a transactional SMS, never as an OTP).
 */
export function isGovVotingCredentialType(credentialType?: string | null): boolean {
  const t = String(credentialType || '').trim().toUpperCase();
  return (
    t === 'VOTING_PIN' ||
    t === 'DELEGATE_ACCESS_CODE' ||
    t === 'NORMAL_VOTER_LOGIN' ||
    t === 'REGISTRATION_INVITATION'
  );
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
