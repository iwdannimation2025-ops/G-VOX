import { SmsAdminTemplate, SmsSegmentSummary } from '../types';

export const DEFAULT_GVOX_SMS_LINK = 'g-vox.com';
export const OFFICIAL_GVOX_SMS_LINK = DEFAULT_GVOX_SMS_LINK;
export const ONE_PAGE_SMS_LIMIT_ERROR =
  'Message exceeds the one-page SMS limit. Please shorten the message before sending.';

// Standard GSM 03.38 7-bit Basic Character Set
const GSM_BASIC_CHARS = new Set(
  Array.from(
    "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ ÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
  )
);

// GSM 03.38 Extension Table (each character requires an escape character -> counts as 2 septets)
const GSM_EXTENDED_CHARS = new Set(Array.from('^{}\\[~]|€'));

/**
 * Computes exact SMS encoding (GSM-7 vs UCS-2 Unicode) and multi-part concatenation counts.
 */
export function calculateSmsSegments(message: string): SmsSegmentSummary {
  const text = String(message || '');
  let isUnicode = false;
  let septetCount = 0;
  const nonGsmCharacters: string[] = [];

  for (const ch of text) {
    if (GSM_BASIC_CHARS.has(ch)) {
      septetCount += 1;
    } else if (GSM_EXTENDED_CHARS.has(ch)) {
      septetCount += 2;
    } else {
      isUnicode = true;
      if (!nonGsmCharacters.includes(ch) && nonGsmCharacters.length < 12) {
        nonGsmCharacters.push(ch);
      }
    }
  }

  const characterCount = text.length;

  if (isUnicode) {
    const unitCount = text.length; // UTF-16 code units for UCS-2
    const maxFirst = 70;
    const maxMulti = 67;
    const segments = unitCount === 0 ? 0 : unitCount <= maxFirst ? 1 : Math.ceil(unitCount / maxMulti);
    return {
      encoding: 'UCS-2',
      providerType: 'unicode',
      characterCount,
      septetOrUnitCount: unitCount,
      maxCharsFirstSegment: maxFirst,
      maxCharsMultiSegment: maxMulti,
      segmentsPerRecipient: segments,
      isMultiSegment: segments > 1,
      nonGsmCharacters,
    };
  }

  const maxFirst = 160;
  const maxMulti = 153;
  const segments = septetCount === 0 ? 0 : septetCount <= maxFirst ? 1 : Math.ceil(septetCount / maxMulti);
  return {
    encoding: 'GSM-7',
    providerType: 'plain',
    characterCount,
    septetOrUnitCount: septetCount,
    maxCharsFirstSegment: maxFirst,
    maxCharsMultiSegment: maxMulti,
    segmentsPerRecipient: segments,
    isMultiSegment: segments > 1,
    nonGsmCharacters: [],
  };
}

export function sanitizeSmsSiteLinkClient(raw?: string | null): string {
  const cleaned = String(raw || '').trim().replace(/\/+$/, '');
  return cleaned || DEFAULT_GVOX_SMS_LINK;
}

function escapeRegExpClient(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Ensures the active G-VOX site short link is placed cleanly at the end of every SMS.
 * Does not silently truncate or strip user message content.
 */
export function ensureOfficialSmsLinkAtEnd(rawMessage: string, siteLink?: string): string {
  const trimmed = String(rawMessage || '').trim();
  if (!trimmed) return '';

  const activeLink = sanitizeSmsSiteLinkClient(siteLink);
  const linkLower = activeLink.toLowerCase();
  if (trimmed.toLowerCase().endsWith(linkLower)) {
    return trimmed;
  }

  // Move any inline/legacy site link cleanly to the end without introductory wording
  const patternsToStrip = Array.from(
    new Set([activeLink, DEFAULT_GVOX_SMS_LINK, 'www.sitename.com'].filter(Boolean))
  ).map((p) => escapeRegExpClient(p));
  const stripRegex = new RegExp(`(?:${patternsToStrip.join('|')})`, 'gi');

  const withoutExistingLink = trimmed
    .replace(stripRegex, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!withoutExistingLink) {
    return activeLink;
  }

  return `${withoutExistingLink}\n${activeLink}`;
}

export interface OnePageSmsValidationResult {
  valid: boolean;
  empty: boolean;
  finalMessage: string;
  segments: SmsSegmentSummary;
  exceedsOnePage: boolean;
  remainingCapacity: number;
  errorMessage?: string;
}

/**
 * Validates an outgoing SMS against the mandatory website link and strict 1-page limit.
 */
export function prepareAndValidateOnePageSms(
  rawMessage: string,
  siteLink?: string
): OnePageSmsValidationResult {
  const trimmed = String(rawMessage || '').trim();
  if (!trimmed) {
    const emptySegs = calculateSmsSegments('');
    return {
      valid: false,
      empty: true,
      finalMessage: '',
      segments: emptySegs,
      exceedsOnePage: false,
      remainingCapacity: emptySegs.maxCharsFirstSegment,
      errorMessage: 'SMS message content cannot be empty.',
    };
  }

  const finalMessage = ensureOfficialSmsLinkAtEnd(trimmed, siteLink);
  const segments = calculateSmsSegments(finalMessage);
  const exceedsOnePage = segments.segmentsPerRecipient > 1;
  const remainingCapacity = segments.maxCharsFirstSegment - segments.septetOrUnitCount;

  return {
    valid: !exceedsOnePage && segments.segmentsPerRecipient === 1,
    empty: false,
    finalMessage,
    segments,
    exceedsOnePage,
    remainingCapacity,
    errorMessage: exceedsOnePage ? ONE_PAGE_SMS_LIMIT_ERROR : undefined,
  };
}

export function resolvePersonalizedSmsBody(
  template: string,
  recipient: {
    fullName?: string;
    voterId?: string;
    constituency?: string;
    ward?: string;
  }
): string {
  const fullName = String(recipient.fullName || 'Voter').trim();
  const firstName = fullName.split(/\s+/)[0] || fullName;
  return String(template || '')
    .replace(/\{name\}|\{fullName\}/gi, fullName)
    .replace(/\{firstName\}/gi, firstName)
    .replace(/\{voterId\}/gi, String(recipient.voterId || '').trim())
    .replace(/\{constituency\}/gi, String(recipient.constituency || '').trim())
    .replace(/\{ward\}/gi, String(recipient.ward || '').trim());
}

export interface BulkRecipientSmsValidationSummary {
  totalRecipients: number;
  validCount: number;
  blockedCount: number;
  allValid: boolean;
  hasOversized: boolean;
  errorMessage?: string;
  blockedRecipients: Array<{
    recipientName: string;
    phone: string;
    encoding: 'GSM-7' | 'UCS-2';
    lengthUnits: number;
    maxUnits: number;
    segments: number;
  }>;
}

export function validateBulkRecipientsOnePageSms(
  template: string,
  recipients: Array<{
    fullName?: string;
    voterId?: string;
    constituency?: string;
    ward?: string;
    normalizedPhone?: string;
    phone?: string;
  }>,
  siteLink?: string
): BulkRecipientSmsValidationSummary {
  const blockedRecipients: BulkRecipientSmsValidationSummary['blockedRecipients'] = [];
  let validCount = 0;

  for (const r of recipients) {
    const resolved = resolvePersonalizedSmsBody(template, r);
    const check = prepareAndValidateOnePageSms(resolved, siteLink);
    if (check.valid) {
      validCount += 1;
    } else {
      blockedRecipients.push({
        recipientName: String(r.fullName || 'Recipient').trim(),
        phone: String(r.normalizedPhone || r.phone || '').trim(),
        encoding: check.segments.encoding,
        lengthUnits: check.segments.septetOrUnitCount,
        maxUnits: check.segments.maxCharsFirstSegment,
        segments: check.segments.segmentsPerRecipient,
      });
    }
  }

  const blockedCount = blockedRecipients.length;
  const hasOversized = blockedRecipients.some((b) => b.segments > 1);

  return {
    totalRecipients: recipients.length,
    validCount,
    blockedCount,
    allValid: recipients.length > 0 && blockedCount === 0,
    hasOversized,
    errorMessage: blockedCount > 0 ? ONE_PAGE_SMS_LIMIT_ERROR : undefined,
    blockedRecipients: blockedRecipients.slice(0, 50),
  };
}

/**
 * Normalizes Nigerian phone numbers into SMSLive247 / international provider format (e.g. 2348012345678).
 * Returns { valid: false } if not a legitimate Nigerian mobile number.
 */
export function normalizeToProviderInternationalPhone(raw?: string | null): {
  valid: boolean;
  providerPhone: string;
  e164Phone: string;
} {
  const input = String(raw || '').trim();
  if (!input || input.toUpperCase() === 'N/A') {
    return { valid: false, providerPhone: '', e164Phone: '' };
  }

  const cleaned = input.replace(/[\s\-\(\)\.\,\/]/g, '');
  let normalized = '';

  if (cleaned.startsWith('+234')) {
    const rest = cleaned.slice(4).replace(/\D/g, '');
    normalized = `234${rest.startsWith('0') ? rest.slice(1) : rest}`;
  } else if (cleaned.startsWith('234')) {
    const rest = cleaned.slice(3).replace(/\D/g, '');
    normalized = `234${rest.startsWith('0') ? rest.slice(1) : rest}`;
  } else if (cleaned.startsWith('0')) {
    const rest = cleaned.slice(1).replace(/\D/g, '');
    normalized = `234${rest}`;
  } else {
    const digits = cleaned.replace(/\D/g, '');
    if (digits.length === 10 && ['7', '8', '9'].includes(digits[0])) {
      normalized = `234${digits}`;
    } else if (digits.length === 11 && digits.startsWith('0')) {
      normalized = `234${digits.slice(1)}`;
    } else if (digits.length === 13 && digits.startsWith('234')) {
      normalized = digits;
    }
  }

  const isValid = /^234[789]\d{9}$/.test(normalized);
  if (!isValid) {
    return { valid: false, providerPhone: '', e164Phone: '' };
  }

  return {
    valid: true,
    providerPhone: normalized,
    e164Phone: `+${normalized}`,
  };
}

export const ADMIN_ELECTION_SMS_TEMPLATES: SmsAdminTemplate[] = [
  {
    id: 'tpl-election-commencement',
    category: 'Election Commencement',
    title: 'Election Commencement Notification (Polls Open)',
    subject: 'Voting Has Commenced - G-VOX',
    body: 'Polls are now OPEN! Log in with your Voter ID and G-VOX Voting Access Code to cast your secret ballot before polls close.\ng-vox.com',
  },
  {
    id: 'tpl-voting-reminder',
    category: 'Voting Reminder',
    title: 'Voting Date & Commencement Time Reminder',
    subject: 'Voting Date & Time Reminder - G-VOX',
    body: 'Voting Reminder: Polls open per the official election schedule (WAT). Keep your Voter ID and G-VOX Voting Access Code ready.\ng-vox.com',
  },
  {
    id: 'tpl-reg-confirm',
    category: 'Voter Accreditation',
    title: 'Voter Registration Confirmation',
    subject: 'Voter Registration Confirmation',
    body: 'G-VOX Notice: Your voter registration is verified and active. Keep your Voter ID and G-VOX Voting Access Code safe.\ng-vox.com',
  },
  {
    id: 'tpl-election-date',
    category: 'Schedule Notice',
    title: 'Election Date Announcement',
    subject: 'Official Election Date Announcement',
    body: 'Election Notice: Voting holds on the published election date (WAT). Confirm your Voter ID before polls open.\ng-vox.com',
  },
  {
    id: 'tpl-polling-location',
    category: 'Accreditation & Logistics',
    title: 'Polling Location Information',
    subject: 'Polling Unit & Accreditation Information',
    body: 'Electoral Update: Confirm your assigned constituency and ward voting details before accreditation begins.\ng-vox.com',
  },
  {
    id: 'tpl-timetable',
    category: 'Schedule Notice',
    title: 'Official Election Timetable',
    subject: 'Official Election Timetable Published',
    body: 'Official Timetable: Accreditation, poll opening and closing times (WAT) are published. Polls close on schedule.\ng-vox.com',
  },
  {
    id: 'tpl-voting-instructions',
    category: 'Voter Education',
    title: 'Voting Process Instructions',
    subject: 'How to Cast Your Secret Ballot',
    body: 'How to Vote: Log in with Voter ID and G-VOX Voting Access Code, pick your candidates, review summary, and submit once.\ng-vox.com',
  },
  {
    id: 'tpl-postponement',
    category: 'Urgent Notice',
    title: 'Election Postponement Notice',
    subject: 'Important Notice: Election Schedule Adjustment',
    body: 'Urgent Notice: The election date has been adjusted. Existing voter accreditations remain valid. Check updates.\ng-vox.com',
  },
  {
    id: 'tpl-results-available',
    category: 'Results Declaration',
    title: 'Official Results Availability Notification',
    subject: 'Official Election Results Available',
    body: 'Official Notice: Collation is complete and verified election results are now published on G-VOX Live Results.\ng-vox.com',
  },
  {
    id: 'tpl-admin-update',
    category: 'General Administration',
    title: 'Important Election Administration Update',
    subject: 'Important Electoral Administration Update',
    body: 'Electoral Update: Important administrative notice issued for this election. Check the official portal for details.\ng-vox.com',
  },
];
