export const GOV_CREDENTIAL_PREFIX = 'GOV';

export type ClientCredentialType =
  | 'OTP'
  | 'VOTING_PIN'
  | 'SCRATCH_CARD'
  | 'DELEGATE_ACCESS_CODE'
  | 'SCRATCH_CARD_ONLY'
  | 'PHONE_LINKED_SCRATCH_CARD'
  | 'REGISTRATION_INVITATION'
  | 'NORMAL_VOTER_LOGIN';

/**
 * Formats a voting credential with the standardized GOV prefix.
 * Preserves OTPs and GVOX scratch cards unchanged.
 */
export function formatGovVotingCode(
  rawCode: unknown,
  credentialType: ClientCredentialType | string = 'VOTING_PIN'
): string {
  const normalizedType = String(credentialType || '').trim().toUpperCase();
  const raw = String(rawCode || '').trim().toUpperCase();
  if (!raw) return '';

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

  const stripped = raw.replace(/[^A-Z0-9]/g, '');
  if (!stripped) return '';
  if (stripped.startsWith(GOV_CREDENTIAL_PREFIX)) {
    return stripped;
  }
  return `${GOV_CREDENTIAL_PREFIX}${stripped}`;
}

/**
 * Sanitizes interactive Voting PIN input so users can type or paste GOV583921 (9 chars)
 * or a legacy 6-digit PIN without losing alphanumeric GOV characters.
 */
export function sanitizeVoterPinInput(raw: unknown): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 9);
}

/**
 * Validates whether the entered Voting Access Code matches GOVXXXXXX or legacy 6 digits.
 */
export function isValidVoterPinInput(raw: unknown): boolean {
  const cleaned = sanitizeVoterPinInput(raw);
  return /^(?:GOV)?\d{6}$/.test(cleaned);
}

/**
 * Produces normalized comparison candidates for client-side fallback authentication
 * when a voter enters GOV583921 or legacy 583921.
 */
export function matchesClientVoterPin(enteredPin: unknown, storedPin?: string | null): boolean {
  if (!storedPin) return false;
  const entered = sanitizeVoterPinInput(enteredPin);
  const stored = sanitizeVoterPinInput(storedPin);
  if (!entered || !stored) return false;
  if (entered === stored) return true;

  const stripGov = (val: string) => (/^GOV\d{6}$/.test(val) ? val.slice(3) : val);
  return stripGov(entered) === stripGov(stored) && /^\d{6}$/.test(stripGov(entered));
}

export function getMaskedGovPinDisplay(): string {
  return `${GOV_CREDENTIAL_PREFIX}••••••`;
}
