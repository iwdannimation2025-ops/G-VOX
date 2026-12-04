/**
 * Nigerian Phone Number Formatting & Validation Utilities
 *
 * Rules:
 * - Automatically convert phone numbers to the standard Nigerian international format: +234XXXXXXXXXX
 * - Strip all whitespace, dashes, parentheses, dots, and extraneous symbols.
 * - Handles:
 *   - "08012345678" -> "+2348012345678"
 *   - "07012345678" -> "+2347012345678"
 *   - "09012345678" -> "+2349012345678"
 *   - "+2348012345678" -> "+2348012345678"
 *   - "2348012345678" -> "+2348012345678"
 *   - "8012345678" -> "+2348012345678"
 */

export function cleanRawDigits(input: string): string {
  if (!input) return '';
  return input.trim().replace(/[^\d+]/g, '');
}

/**
 * Formats any Nigerian phone number into standard "+234xxxxxxxxxx" format.
 * If the input is empty or strictly invalid/placeholder like 'N/A', it handles appropriately.
 */
export function formatNigerianPhone(rawInput?: string | null): string {
  if (!rawInput) return '';
  const trimmed = rawInput.trim();
  if (trimmed === 'N/A' || trimmed === '') return trimmed;

  // Remove spaces, dashes, parentheses, dots, etc.
  let cleaned = trimmed.replace(/[\s\-\(\)\.\,\/]/g, '');

  // Handle +234 prefix
  if (cleaned.startsWith('+234')) {
    const digitsAfter = cleaned.substring(4).replace(/\D/g, '');
    // If user accidentally entered +23408012345678
    const normalizedDigits = digitsAfter.startsWith('0') ? digitsAfter.substring(1) : digitsAfter;
    return `+234${normalizedDigits}`;
  }

  // Handle 234 prefix (without +)
  if (cleaned.startsWith('234')) {
    const digitsAfter = cleaned.substring(3).replace(/\D/g, '');
    const normalizedDigits = digitsAfter.startsWith('0') ? digitsAfter.substring(1) : digitsAfter;
    return `+234${normalizedDigits}`;
  }

  // Handle 0 prefix (e.g. 08012345678, 07012345678, 09012345678)
  if (cleaned.startsWith('0')) {
    const digitsAfter = cleaned.substring(1).replace(/\D/g, '');
    return `+234${digitsAfter}`;
  }

  // Handle bare 10-digit number without leading 0 (e.g. 8012345678, 7012345678, 9012345678)
  const onlyDigits = cleaned.replace(/\D/g, '');
  if (onlyDigits.length === 10 && ['7', '8', '9'].includes(onlyDigits[0])) {
    return `+234${onlyDigits}`;
  }

  // If already starts with + but other digits
  if (cleaned.startsWith('+')) {
    return cleaned;
  }

  // Fallback: if only digits and length >= 10
  if (onlyDigits.length === 11 && onlyDigits.startsWith('0')) {
    return `+234${onlyDigits.substring(1)}`;
  } else if (onlyDigits.length === 10) {
    return `+234${onlyDigits}`;
  } else if (onlyDigits.length === 13 && onlyDigits.startsWith('234')) {
    return `+${onlyDigits}`;
  }

  return cleaned;
}

/**
 * Validates whether a phone number is a valid Nigerian mobile phone number.
 * Valid Nigerian mobile numbers have 10 subscriber digits following +234, typically starting with 7, 8, or 9
 * (e.g. +234 70x, +234 71x, +234 80x, +234 81x, +234 90x, +234 91x).
 */
export function isValidNigerianPhone(input?: string | null): boolean {
  if (!input) return false;
  const formatted = formatNigerianPhone(input);

  // Must match +234 followed by 10 digits (typically starting with 7, 8, or 9)
  const nigerianPhoneRegex = /^\+234[789][012]\d{7,8}$/;
  const standardTenDigitRegex = /^\+234[789]\d{9}$/;

  return nigerianPhoneRegex.test(formatted) || standardTenDigitRegex.test(formatted);
}

/**
 * Returns a human-friendly error message if phone is invalid.
 */
export function validateNigerianPhoneMessage(input?: string | null): string | null {
  if (!input || !input.trim()) {
    return 'Phone number is required.';
  }
  if (!isValidNigerianPhone(input)) {
    return 'Please enter a valid 11-digit Nigerian phone number (e.g. 08012345678 or +2348012345678).';
  }
  return null;
}
