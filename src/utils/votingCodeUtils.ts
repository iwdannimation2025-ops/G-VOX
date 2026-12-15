export const GOV_CREDENTIAL_PREFIX = 'GOV';
export const VOTING_ACCESS_CODE_PREFIX = 'GVOX';

export type ClientCredentialType =
  | 'VOTING_PIN'
  | 'SCRATCH_CARD'
  | 'DELEGATE_ACCESS_CODE'
  | 'SCRATCH_CARD_ONLY'
  | 'PHONE_LINKED_SCRATCH_CARD'
  | 'REGISTRATION_INVITATION'
  | 'NORMAL_VOTER_LOGIN';

/**
 * Formats a voting credential.
 * - GVOX scratch cards are preserved unchanged.
 * - VOTING_PIN values become GVOX-XXXX-XXXX. Legacy GOVNNNNNN values stay legacy.
 */
export function formatGovVotingCode(
  rawCode: unknown,
  credentialType: ClientCredentialType | string = 'VOTING_PIN'
): string {
  const normalizedType = String(credentialType || '').trim().toUpperCase();
  const raw = String(rawCode || '').trim().toUpperCase();
  if (!raw) return '';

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

  const compact = raw.replace(/[^A-Z0-9]/g, '');
  if (!compact) return '';

  if (compact.startsWith(VOTING_ACCESS_CODE_PREFIX)) {
    const body = compact.slice(VOTING_ACCESS_CODE_PREFIX.length).slice(0, 8);
    if (!body) return VOTING_ACCESS_CODE_PREFIX;
    if (body.length <= 4) return `${VOTING_ACCESS_CODE_PREFIX}-${body}`;
    return `${VOTING_ACCESS_CODE_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
  }

  if (/^GOV\d{6}$/.test(compact)) return compact;
  if (/^\d{6}$/.test(compact)) return `${GOV_CREDENTIAL_PREFIX}${compact}`;

  return compact;
}

/**
 * Sanitizes interactive Voting Access Code input and auto-formats new codes as
 * GVOX-XXXX-XXXX while still allowing legacy GOVNNNNNN / NNNNNN codes.
 */
export function sanitizeVoterPinInput(raw: unknown): string {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 13);

  if (cleaned.startsWith(VOTING_ACCESS_CODE_PREFIX)) {
    const body = cleaned.slice(VOTING_ACCESS_CODE_PREFIX.length, 12);
    if (body.length > 4) {
      return `${VOTING_ACCESS_CODE_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
    }
    return body ? `${VOTING_ACCESS_CODE_PREFIX}-${body}` : VOTING_ACCESS_CODE_PREFIX;
  }

  return cleaned.slice(0, 9);
}

/**
 * Validates whether the entered Voting Access Code matches GVOX-XXXX-XXXX
 * or a legacy GOVNNNNNN / 6-digit code.
 */
export function isValidVoterPinInput(raw: unknown): boolean {
  const cleaned = sanitizeVoterPinInput(raw);
  if (cleaned.startsWith(`${VOTING_ACCESS_CODE_PREFIX}-`)) {
    return /^GVOX-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(cleaned);
  }
  return /^(?:GOV)?\d{6}$/.test(cleaned);
}

/**
 * Produces normalized comparison candidates for client-side fallback authentication
 * when a voter enters GVOX-K7M9-XP4Q (with or without hyphens) or a legacy code.
 */
export function matchesClientVoterPin(enteredPin: unknown, storedPin?: string | null): boolean {
  if (!storedPin) return false;
  const entered = sanitizeVoterPinInput(enteredPin);
  const stored = sanitizeVoterPinInput(storedPin);
  if (!entered || !stored) return false;
  if (entered === stored) return true;

  const compact = (val: string) => val.replace(/[^A-Z0-9]/g, '');
  if (compact(entered) === compact(stored)) return true;

  const stripGov = (val: string) => (/^GOV\d{6}$/.test(compact(val)) ? compact(val).slice(3) : compact(val));
  return stripGov(entered) === stripGov(stored) && /^\d{6}$/.test(stripGov(entered));
}

export function getMaskedGovPinDisplay(): string {
  return `${VOTING_ACCESS_CODE_PREFIX}-••••-••••`;
}
