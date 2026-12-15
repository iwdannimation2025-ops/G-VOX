import crypto from 'crypto';

export type SmsProviderType =
  | 'smslive247'
  | 'sandbox'
  | 'termii'
  | 'twilio'
  | 'africastalking'
  | 'webhook';

export type SmsConnectionStatus =
  | 'connected'
  | 'disconnected'
  | 'invalid_credentials'
  | 'not_configured';

export type UnifiedSmsDeliveryStatus =
  | 'pending'
  | 'submitted'
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'rejected';

export interface SmsConfigSummary {
  configured: boolean;
  provider: SmsProviderType;
  providerDisplayName: string;
  senderId: string;
  mode: 'live' | 'sandbox';
  baseUrl: string;
  apiKeyMasked: string;
  webhookSecretConfigured: boolean;
  lastSuccessfulConnectionAt?: string;
  connectionStatus: SmsConnectionStatus;
  connectionError?: string;
}

export interface SmsSendRequest {
  to: string;
  message: string;
  referenceId?: string;
  channel?: 'generic' | 'dnd';
  route?: string;
  type?: 'plain' | 'unicode';
  credentialType?: 'OTP' | 'VOTING_PIN' | 'SCRATCH_CARD' | 'DELEGATE_ACCESS_CODE' | 'TRANSACTIONAL';
  isOtp?: boolean;
  senderIdOverride?: string;
  baseUrlOverride?: string;
  allowMultiSegment?: boolean;
  skipSiteLinkAppend?: boolean;
}

export interface SmsBulkSendRequest {
  to: string[];
  message: string;
  senderId?: string;
  channel?: 'generic' | 'dnd';
  route?: string;
  type?: 'plain' | 'unicode';
  referenceId?: string;
  baseUrlOverride?: string;
}

export interface SmsSendResult {
  success: boolean;
  status: UnifiedSmsDeliveryStatus;
  provider: SmsProviderType;
  providerMessageId?: string;
  providerBatchId?: string | number;
  providerResponseCode?: string;
  providerResponseRaw?: string;
  providerBalanceAfter?: number | null;
  charged?: number | null;
  errorMessage?: string;
  duplicatePrevented?: boolean;
  uncertainDeliveryStatus?: boolean;
  insufficientBalance?: boolean;
  sandboxMode: boolean;
}

export interface SandboxOutboxEntry {
  id: string;
  to: string;
  recipientName?: string;
  messageType: string;
  credentialType?: string;
  isOtp?: boolean;
  message: string;
  createdAt: string;
  referenceId?: string;
}

export interface SmsBalanceCheckResult {
  supported: boolean;
  available: boolean;
  balance: number | null;
  currency: string;
  accountId?: string;
  accountName?: string;
  accountEmail?: string;
  accountStatus?: number | string;
  connectionStatus: SmsConnectionStatus;
  lastSuccessfulConnectionAt?: string;
  error?: string;
  checkedAt: string;
}

export interface SmsSegmentCalculation {
  encoding: 'GSM-7' | 'UCS-2';
  providerType: 'plain' | 'unicode';
  characterCount: number;
  septetOrUnitCount: number;
  maxCharsFirstSegment: number;
  maxCharsMultiSegment: number;
  segmentsPerRecipient: number;
  isMultiSegment: boolean;
}

export interface SmsLive247MessageStatusResult {
  found: boolean;
  messageID?: string;
  batchID?: number | string;
  mobileNumber?: string;
  senderID?: string;
  submitDate?: string;
  charged?: number | null;
  mappedStatus: UnifiedSmsDeliveryStatus;
  rawStatus: string;
  errorDescription?: string;
  rawResponse?: string;
  checkedAt: string;
}

export interface SmsLive247BatchStatusResult {
  found: boolean;
  batchID?: number | string;
  totalProcessed?: number;
  totalFailed?: number;
  charged?: number | null;
  submitDate?: string;
  mappedStatus: UnifiedSmsDeliveryStatus;
  rawStatus: string;
  errorDescription?: string;
  rawResponse?: string;
  checkedAt: string;
}

const DEFAULT_SMSLIVE247_BASE_URL = 'https://api.smslive247.com';
const DEFAULT_HTTP_TIMEOUT_MS = 15000;

let lastSuccessfulConnectionAtMemory: string | undefined;
let lastConnectionStatusMemory: SmsConnectionStatus = 'not_configured';
let lastConnectionErrorMemory: string | undefined;

// Server-side in-memory idempotency cache keyed by referenceId to prevent duplicate live SMS sends
const recentDispatchResultsByRef = new Map<string, { result: SmsSendResult; recordedAt: number }>();
const inFlightReferenceLocks = new Set<string>();
const MAX_REF_CACHE_ENTRIES = 5000;

const GSM_BASIC_CHARS = new Set(
  Array.from(
    "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ ÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
  )
);
const GSM_EXTENDED_CHARS = new Set(Array.from('^{}\\[~]|€'));

export function calculateSmsSegmentsServer(message: string): SmsSegmentCalculation {
  const text = String(message || '');
  let isUnicode = false;
  let septetCount = 0;

  for (const ch of text) {
    if (GSM_BASIC_CHARS.has(ch)) {
      septetCount += 1;
    } else if (GSM_EXTENDED_CHARS.has(ch)) {
      septetCount += 2;
    } else {
      isUnicode = true;
    }
  }

  const characterCount = text.length;
  if (isUnicode) {
    const segments = characterCount === 0 ? 0 : characterCount <= 70 ? 1 : Math.ceil(characterCount / 67);
    return {
      encoding: 'UCS-2',
      providerType: 'unicode',
      characterCount,
      septetOrUnitCount: characterCount,
      maxCharsFirstSegment: 70,
      maxCharsMultiSegment: 67,
      segmentsPerRecipient: segments,
      isMultiSegment: segments > 1,
    };
  }

  const segments = septetCount === 0 ? 0 : septetCount <= 160 ? 1 : Math.ceil(septetCount / 153);
  return {
    encoding: 'GSM-7',
    providerType: 'plain',
    characterCount,
    septetOrUnitCount: septetCount,
    maxCharsFirstSegment: 160,
    maxCharsMultiSegment: 153,
    segmentsPerRecipient: segments,
    isMultiSegment: segments > 1,
  };
}

export const DEFAULT_OFFICIAL_GVOX_SMS_LINK = 'g-vox.com';

export function deriveDefaultOfficialSiteLinkServer(): string {
  const envSiteLink = String(process.env.SMS_SITE_LINK || '').trim().replace(/\/+$/, '');
  if (envSiteLink && envSiteLink.length <= 45) {
    return envSiteLink;
  }
  const appUrlRaw = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (appUrlRaw) {
    try {
      const parsed = new URL(appUrlRaw.startsWith('http') ? appUrlRaw : `https://${appUrlRaw}`);
      const host = parsed.hostname.toLowerCase();
      const cleanHost = `${host}${parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : ''}`.replace(/\/+$/, '');
      if (
        cleanHost &&
        cleanHost.length <= 32 &&
        host !== 'localhost' &&
        host !== '127.0.0.1' &&
        !host.endsWith('.run.app')
      ) {
        return cleanHost;
      }
    } catch {
      // Fallback to default site link
    }
  }
  return DEFAULT_OFFICIAL_GVOX_SMS_LINK;
}

export const OFFICIAL_GVOX_SMS_LINK = deriveDefaultOfficialSiteLinkServer();
export const ONE_PAGE_SMS_LIMIT_ERROR =
  'Message exceeds the one-page SMS limit. Please shorten the message before sending.';

let activeOfficialSmsLinkOverride: string | undefined;

export function validateAndNormalizeSmsSiteLinkServer(raw?: string | null): {
  valid: boolean;
  value: string;
  error?: string;
} {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: false, value: '', error: 'Short site link cannot be empty.' };
  }
  if (/[\s\r\n<>'"]/.test(trimmed)) {
    return {
      valid: false,
      value: trimmed,
      error: 'Short link cannot contain spaces, line breaks, or quotes.',
    };
  }
  if (/^(javascript|data|vbscript):/i.test(trimmed)) {
    return { valid: false, value: trimmed, error: 'Unsupported URL scheme.' };
  }
  if (trimmed.length < 4 || trimmed.length > 45) {
    return {
      valid: false,
      value: trimmed,
      error: 'Short link must be between 4 and 45 characters so messages stay within one SMS page.',
    };
  }
  const seg = calculateSmsSegmentsServer(trimmed);
  if (seg.encoding !== 'GSM-7') {
    return {
      valid: false,
      value: trimmed,
      error: 'Short link must use standard GSM-7 ASCII characters only.',
    };
  }
  const withoutProtocol = trimmed.replace(/^https?:\/\//i, '');
  if (!/^[a-zA-Z0-9][a-zA-Z0-9.-]*\.[a-zA-Z]{2,}(?:\/[a-zA-Z0-9\-._~:/?#[\]@!$&'()*+,;=%]*)?$/.test(withoutProtocol)) {
    return {
      valid: false,
      value: trimmed,
      error: 'Enter a valid short link or domain (e.g. g-vox.com or g-vox.com/s/vote).',
    };
  }
  return { valid: true, value: trimmed };
}

export function setActiveOfficialSmsLinkServer(link?: string | null): string {
  const cleaned = String(link || '').trim().replace(/\/+$/, '');
  if (!cleaned) {
    activeOfficialSmsLinkOverride = undefined;
    return deriveDefaultOfficialSiteLinkServer();
  }
  const check = validateAndNormalizeSmsSiteLinkServer(cleaned);
  if (check.valid) {
    activeOfficialSmsLinkOverride = check.value;
    return check.value;
  }
  return getOfficialSmsLinkServer();
}

export function getOfficialSmsLinkServer(overrideLink?: string | null): string {
  const direct = String(overrideLink || '').trim().replace(/\/+$/, '');
  if (direct) return direct;
  if (activeOfficialSmsLinkOverride) return activeOfficialSmsLinkOverride;
  return deriveDefaultOfficialSiteLinkServer();
}

export function resolveOfficialSmsLinkFromStore(memoryStore: any): string {
  const stored = Array.isArray(memoryStore?.smsProviderConfigs)
    ? memoryStore.smsProviderConfigs.find((c: any) => c?.id === 'default')
    : null;
  const candidate = String(stored?.officialSiteLink || '').trim().replace(/\/+$/, '');
  if (candidate && validateAndNormalizeSmsSiteLinkServer(candidate).valid) {
    activeOfficialSmsLinkOverride = candidate;
    return candidate;
  }
  activeOfficialSmsLinkOverride = undefined;
  return deriveDefaultOfficialSiteLinkServer();
}

function escapeRegExpServer(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function ensureOfficialSmsLinkAtEndServer(
  rawMessage: string,
  siteLinkOverride?: string | null
): string {
  const trimmed = String(rawMessage || '').trim();
  if (!trimmed) return '';

  const activeLink = getOfficialSmsLinkServer(siteLinkOverride);
  const linkLower = activeLink.toLowerCase();
  if (trimmed.toLowerCase().endsWith(linkLower)) {
    return trimmed;
  }

  const candidates = Array.from(
    new Set([activeLink, DEFAULT_OFFICIAL_GVOX_SMS_LINK, deriveDefaultOfficialSiteLinkServer(), 'www.sitename.com'].filter(Boolean))
  ).map((p) => escapeRegExpServer(p));
  const stripRegex = new RegExp(`(?:${candidates.join('|')})`, 'gi');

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

export interface OnePageSmsValidationServerResult {
  valid: boolean;
  empty: boolean;
  finalMessage: string;
  segments: SmsSegmentCalculation;
  exceedsOnePage: boolean;
  remainingCapacity: number;
  errorMessage?: string;
}

export function prepareAndValidateOnePageSmsServer(
  rawMessage: string,
  siteLinkOverride?: string | null
): OnePageSmsValidationServerResult {
  const trimmed = String(rawMessage || '').trim();
  if (!trimmed) {
    const emptySegs = calculateSmsSegmentsServer('');
    return {
      valid: false,
      empty: true,
      finalMessage: '',
      segments: emptySegs,
      exceedsOnePage: false,
      remainingCapacity: emptySegs.maxCharsFirstSegment,
      errorMessage: 'Empty SMS payload.',
    };
  }

  const finalMessage = ensureOfficialSmsLinkAtEndServer(trimmed, siteLinkOverride);
  const segments = calculateSmsSegmentsServer(finalMessage);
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

export function resolvePersonalizedSmsBodyServer(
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

export function hasSmsPersonalizationTokensServer(template: string): boolean {
  return /\{(name|fullName|firstName|voterId|constituency|ward)\}/i.test(String(template || ''));
}

export interface BulkRecipientValidationServerSummary {
  totalRecipients: number;
  validCount: number;
  blockedCount: number;
  allValid: boolean;
  errorMessage?: string;
  validatedTasks: Array<{
    recipientName: string;
    phone: string;
    finalMessage: string;
    valid: boolean;
    segments: SmsSegmentCalculation;
    errorMessage?: string;
  }>;
  blockedRecipients: Array<{
    recipientName: string;
    phone: string;
    encoding: 'GSM-7' | 'UCS-2';
    lengthUnits: number;
    maxUnits: number;
    segments: number;
    errorMessage: string;
  }>;
}

export function validateBulkMessagesOnePageServer(
  tasks: Array<{ recipientName?: string; phone?: string; rawMessage: string }>,
  siteLinkOverride?: string | null
): BulkRecipientValidationServerSummary {
  const validatedTasks: BulkRecipientValidationServerSummary['validatedTasks'] = [];
  const blockedRecipients: BulkRecipientValidationServerSummary['blockedRecipients'] = [];
  let validCount = 0;

  for (const t of tasks) {
    const check = prepareAndValidateOnePageSmsServer(t.rawMessage, siteLinkOverride);
    const recipientName = String(t.recipientName || 'Recipient').trim();
    const phone = String(t.phone || '').trim();
    validatedTasks.push({
      recipientName,
      phone,
      finalMessage: check.finalMessage,
      valid: check.valid,
      segments: check.segments,
      errorMessage: check.errorMessage,
    });
    if (check.valid) {
      validCount += 1;
    } else {
      blockedRecipients.push({
        recipientName,
        phone,
        encoding: check.segments.encoding,
        lengthUnits: check.segments.septetOrUnitCount,
        maxUnits: check.segments.maxCharsFirstSegment,
        segments: check.segments.segmentsPerRecipient,
        errorMessage: check.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
      });
    }
  }

  const blockedCount = blockedRecipients.length;
  return {
    totalRecipients: tasks.length,
    validCount,
    blockedCount,
    allValid: tasks.length > 0 && blockedCount === 0,
    errorMessage: blockedCount > 0 ? ONE_PAGE_SMS_LIMIT_ERROR : undefined,
    validatedTasks,
    blockedRecipients: blockedRecipients.slice(0, 50),
  };
}

/**
 * Normalizes Nigerian phone numbers into international format (234xxxxxxxxxx) and E.164 (+234xxxxxxxxxx).
 */
export function normalizeNigerianProviderPhone(raw?: string | null): {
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

  if (!/^234[789]\d{9}$/.test(normalized)) {
    return { valid: false, providerPhone: '', e164Phone: '' };
  }

  return {
    valid: true,
    providerPhone: normalized,
    e164Phone: `+${normalized}`,
  };
}

const sandboxOutbox: SandboxOutboxEntry[] = [];
const MAX_SANDBOX_OUTBOX = 300;

function readEnvTrimmed(key: string): string {
  return String(process.env[key] || '').trim().replace(/^['"]|['"]$/g, '');
}

/**
 * Masks an API key safely so the complete secret is never exposed in UI, API responses, or logs.
 */
export function maskApiKey(rawKey?: string): string {
  const key = String(rawKey || '').trim();
  if (!key) return 'Not configured';
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 4)}••••••••${key.slice(-4)}`;
}

/**
 * Validates and normalizes an external HTTPS SMS gateway Base URL while blocking private/loopback SSRF targets.
 */
export function sanitizeSmsBaseUrl(rawUrl?: string, fallback: string = DEFAULT_SMSLIVE247_BASE_URL): string {
  const candidate = String(rawUrl || '').trim();
  if (!candidate) return fallback;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return fallback;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === '::1'
    ) {
      return fallback;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return fallback;
  }
}

// Backward-compatible alias
export function sanitizeTermiiBaseUrl(rawUrl?: string): string {
  return sanitizeSmsBaseUrl(rawUrl, DEFAULT_SMSLIVE247_BASE_URL);
}

export function getSmsApiKey(): string {
  return readEnvTrimmed('SMS_API_KEY');
}

export function getSmsBaseUrl(override?: string): string {
  return sanitizeSmsBaseUrl(override || readEnvTrimmed('SMS_API_URL'), DEFAULT_SMSLIVE247_BASE_URL);
}

export function getSmsWebhookSecret(): string {
  return readEnvTrimmed('SMS_WEBHOOK_SECRET');
}

// Legacy aliases retained so existing callers do not break
export function getTermiiApiKey(): string {
  return getSmsApiKey() || readEnvTrimmed('TERMII_API_KEY');
}

export function getTermiiBaseUrl(override?: string): string {
  return getSmsBaseUrl(override || readEnvTrimmed('TERMII_BASE_URL'));
}

export function getTermiiSecretKey(): string {
  return getSmsWebhookSecret() || readEnvTrimmed('TERMII_SECRET_KEY');
}

function getProviderDisplayName(provider: SmsProviderType): string {
  switch (provider) {
    case 'smslive247':
      return 'SMSLive247';
    case 'sandbox':
      return 'Server Sandbox';
    case 'termii':
      return 'Termii';
    case 'twilio':
      return 'Twilio';
    case 'africastalking':
      return "Africa's Talking";
    case 'webhook':
      return 'Custom Webhook';
    default:
      return 'SMSLive247';
  }
}

export function getSmsConfigSummary(overrideBaseUrl?: string, overrideSenderId?: string): SmsConfigSummary {
  const isProd = process.env.NODE_ENV === 'production';
  const rawProvider = readEnvTrimmed('SMS_PROVIDER').toLowerCase();
  const primaryApiKey = getSmsApiKey();
  const baseUrl = getSmsBaseUrl(overrideBaseUrl);
  const apiUrl = readEnvTrimmed('SMS_API_URL');
  const senderId = (overrideSenderId || readEnvTrimmed('SMS_SENDER_ID') || 'G-VOX').trim();

  let provider: SmsProviderType = 'smslive247';
  if (rawProvider === 'sandbox' && !isProd) {
    provider = 'sandbox';
  } else if (
    rawProvider === 'smslive247' ||
    rawProvider === 'termii' ||
    rawProvider === 'twilio' ||
    rawProvider === 'africastalking' ||
    rawProvider === 'webhook'
  ) {
    provider = rawProvider;
  } else {
    provider = 'smslive247';
  }

  const effectiveKey = provider === 'termii' ? getTermiiApiKey() : primaryApiKey;
  const configured =
    provider !== 'sandbox' &&
    Boolean(effectiveKey) &&
    (provider !== 'webhook' || Boolean(apiUrl));

  // Production must never execute simulated sandbox responses
  const mode: 'live' | 'sandbox' = !isProd && provider === 'sandbox' ? 'sandbox' : 'live';

  const connectionStatus: SmsConnectionStatus = !configured
    ? 'not_configured'
    : lastConnectionStatusMemory !== 'not_configured'
    ? lastConnectionStatusMemory
    : 'disconnected';

  return {
    configured,
    provider,
    providerDisplayName: getProviderDisplayName(provider),
    senderId,
    mode,
    baseUrl,
    apiKeyMasked: maskApiKey(effectiveKey),
    webhookSecretConfigured: Boolean(getSmsWebhookSecret() || getTermiiSecretKey()),
    lastSuccessfulConnectionAt: lastSuccessfulConnectionAtMemory,
    connectionStatus,
    connectionError: lastConnectionErrorMemory,
  };
}

export function setSmsConnectionTelemetryState(params: {
  status: SmsConnectionStatus;
  lastSuccessfulConnectionAt?: string;
  error?: string;
}) {
  lastConnectionStatusMemory = params.status;
  if (params.lastSuccessfulConnectionAt) {
    lastSuccessfulConnectionAtMemory = params.lastSuccessfulConnectionAt;
  }
  lastConnectionErrorMemory = params.error;
}

export function recordSandboxOutboxMessage(entry: Omit<SandboxOutboxEntry, 'id' | 'createdAt'>): void {
  sandboxOutbox.unshift({
    id: `sbx-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    createdAt: new Date().toISOString(),
    ...entry,
  });
  if (sandboxOutbox.length > MAX_SANDBOX_OUTBOX) {
    sandboxOutbox.length = MAX_SANDBOX_OUTBOX;
  }
}

export function getSandboxOutboxMessages(limit: number = 50): SandboxOutboxEntry[] {
  return sandboxOutbox.slice(0, Math.min(MAX_SANDBOX_OUTBOX, Math.max(1, limit)));
}

export function clearSandboxOutboxMessages(): void {
  sandboxOutbox.length = 0;
}

export function verifyTermiiWebhookSignature(rawBody: Buffer | string, signatureHeader?: string): {
  valid: boolean;
  reason?: string;
} {
  const secret = getSmsWebhookSecret() || getTermiiSecretKey();
  if (!secret) {
    return {
      valid: false,
      reason: 'Webhook secret (SMS_WEBHOOK_SECRET) is not configured on the server.',
    };
  }
  const provided = String(signatureHeader || '').trim().toLowerCase();
  if (!provided) {
    return { valid: false, reason: 'Missing webhook signature header.' };
  }

  const computed = crypto
    .createHmac('sha512', secret)
    .update(rawBody)
    .digest('hex')
    .toLowerCase();

  try {
    const a = Buffer.from(computed, 'utf8');
    const b = Buffer.from(provided, 'utf8');
    if (a.length !== b.length) {
      return { valid: false, reason: 'Signature mismatch.' };
    }
    const matched = crypto.timingSafeEqual(a, b);
    return matched ? { valid: true } : { valid: false, reason: 'Signature mismatch.' };
  } catch {
    return { valid: false, reason: 'Invalid signature format.' };
  }
}

export function verifySmsLive247WebhookAuth(reqSecretHeader?: string): {
  valid: boolean;
  reason?: string;
} {
  const secret = getSmsWebhookSecret();
  if (!secret) {
    return {
      valid: false,
      reason: 'SMS_WEBHOOK_SECRET is not configured on the server.',
    };
  }
  const provided = String(reqSecretHeader || '').trim();
  if (!provided) {
    return { valid: false, reason: 'Missing SMSLive247 webhook authorization token.' };
  }
  try {
    const a = Buffer.from(secret, 'utf8');
    const b = Buffer.from(provided, 'utf8');
    if (a.length !== b.length) return { valid: false, reason: 'Invalid webhook secret.' };
    return crypto.timingSafeEqual(a, b)
      ? { valid: true }
      : { valid: false, reason: 'Invalid webhook secret.' };
  } catch {
    return { valid: false, reason: 'Invalid webhook secret format.' };
  }
}

/**
 * Executes fetch with explicit timeout handling via AbortController.
 */
async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = DEFAULT_HTTP_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function parseSmsLive247Error(status: number, json: any): {
  code: string;
  message: string;
  insufficientBalance: boolean;
  invalidCredentials: boolean;
} {
  const fieldErrors = Array.isArray(json?.errors)
    ? json.errors
        .map((e: any) => [e?.field, e?.message].filter(Boolean).join(': '))
        .filter(Boolean)
        .join('; ')
    : '';
  const rawMessage =
    json?.message ||
    json?.error ||
    json?.title ||
    fieldErrors ||
    `SMSLive247 HTTP ${status}`;
  const combined = `${rawMessage} ${fieldErrors}`.trim();
  const lower = combined.toLowerCase();

  const invalidCredentials =
    status === 401 ||
    status === 403 ||
    lower.includes('unauthorized') ||
    lower.includes('invalid api key') ||
    lower.includes('invalid token') ||
    lower.includes('authentication');

  const insufficientBalance =
    status === 402 ||
    lower.includes('insufficient') ||
    lower.includes('low credit') ||
    lower.includes('low balance') ||
    lower.includes('not enough credit') ||
    lower.includes('credit balance');

  let cleanMessage = combined;
  if (invalidCredentials && !lower.includes('api key')) {
    cleanMessage = `Invalid or unauthorized SMSLive247 API credentials (HTTP ${status}). Verify SMS_API_KEY.`;
  } else if (insufficientBalance && !lower.includes('smslive247')) {
    cleanMessage = `Insufficient SMSLive247 account credit balance: ${combined}`;
  }

  return {
    code: String(json?.code || status),
    message: cleanMessage,
    insufficientBalance,
    invalidCredentials,
  };
}

export function mapSmsLive247StatusToUnified(rawStatus?: string | null): {
  mappedStatus: UnifiedSmsDeliveryStatus;
  isDnd: boolean;
} {
  const upper = String(rawStatus || '').trim().toUpperCase();
  if (!upper) {
    return { mappedStatus: 'submitted', isDnd: false };
  }
  if (upper.includes('DELIVERED') || upper === 'DELIVRD') {
    return { mappedStatus: 'delivered', isDnd: false };
  }
  if (
    upper.includes('DND') ||
    upper.includes('REJECT') ||
    upper.includes('BLOCK') ||
    upper.includes('SPAM') ||
    upper.includes('BLACKLIST')
  ) {
    return { mappedStatus: 'rejected', isDnd: upper.includes('DND') };
  }
  if (
    upper.includes('FAIL') ||
    upper.includes('UNDELIV') ||
    upper.includes('EXPIRED') ||
    upper.includes('ERROR') ||
    upper.includes('INVALID') ||
    upper.includes('ABORT') ||
    upper.includes('CANCEL')
  ) {
    return { mappedStatus: 'failed', isDnd: false };
  }
  if (upper.includes('PENDING') || upper.includes('QUEUED') || upper.includes('SCHEDULE')) {
    return { mappedStatus: 'pending', isDnd: false };
  }
  // SENT / SUBMITTED / ACCEPTED / ENROUTE / PROCESSING mean accepted by gateway/carrier awaiting handset DLR
  return { mappedStatus: 'submitted', isDnd: false };
}

function summarizeProviderResponse(json: any, statusCode: number): string {
  if (!json || typeof json !== 'object') return `HTTP ${statusCode}`;
  const data = json?.data && typeof json.data === 'object' ? json.data : json;
  const parts: string[] = [`HTTP ${statusCode}`];
  if (data.messageID) parts.push(`messageID=${data.messageID}`);
  if (data.batchID !== undefined && data.batchID !== null) parts.push(`batchID=${data.batchID}`);
  if (data.status !== undefined) parts.push(`status=${data.status}`);
  if (typeof data.totalProcessed === 'number') parts.push(`processed=${data.totalProcessed}`);
  if (typeof data.totalFailed === 'number') parts.push(`failed=${data.totalFailed}`);
  if (typeof data.charged === 'number') parts.push(`charged=${data.charged}`);
  if (typeof data.creditBalance === 'number') parts.push(`creditBalance=${data.creditBalance}`);
  if (json.message && !data.messageID && data.batchID === undefined) {
    parts.push(String(json.message).slice(0, 140));
  }
  return parts.join(' | ');
}

function isTransientNetworkOr5xx(err: any, httpStatus?: number): boolean {
  if (httpStatus && (httpStatus === 429 || httpStatus >= 500)) return true;
  if (!err) return false;
  const msg = String(err?.message || err?.name || '').toLowerCase();
  return (
    msg.includes('abort') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('enotfound') ||
    msg.includes('eai_again') ||
    msg.includes('fetch failed') ||
    msg.includes('network')
  );
}

/**
 * Fetches account details and live credit balance from SMSLive247: GET /api/v4/accounts/self
 */
export async function fetchProviderWalletBalance(overrideBaseUrl?: string): Promise<SmsBalanceCheckResult> {
  const checkedAt = new Date().toISOString();
  const config = getSmsConfigSummary(overrideBaseUrl);

  if (config.mode === 'sandbox') {
    return {
      supported: false,
      available: false,
      balance: null,
      currency: 'CREDITS',
      connectionStatus: 'not_configured',
      error: 'Running in Server Sandbox Mode (set SMS_PROVIDER=smslive247 and SMS_API_KEY for live SMSLive247 API).',
      checkedAt,
    };
  }

  if (!config.configured) {
    setSmsConnectionTelemetryState({
      status: 'not_configured',
      error: 'SMSLive247 API key (SMS_API_KEY) is not configured on the server.',
    });
    return {
      supported: true,
      available: false,
      balance: null,
      currency: 'CREDITS',
      connectionStatus: 'not_configured',
      lastSuccessfulConnectionAt: lastSuccessfulConnectionAtMemory,
      error: 'SMSLive247 API key (SMS_API_KEY) is not configured on the server.',
      checkedAt,
    };
  }

  if (config.provider === 'smslive247') {
    const apiKey = getSmsApiKey();
    const endpoint = `${config.baseUrl}/api/v4/accounts/self`;

    let lastErr: string = 'Unable to reach SMSLive247 account endpoint.';
    let lastStatus = 0;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const resp = await fetchWithTimeout(
          endpoint,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              Accept: 'application/json',
            },
          },
          DEFAULT_HTTP_TIMEOUT_MS
        );
        lastStatus = resp.status;
        const json = await resp.json().catch(() => ({}));
        const data = json?.data && typeof json.data === 'object' ? json.data : json;

        if (!resp.ok) {
          const parsedErr = parseSmsLive247Error(resp.status, json);
          const connStatus: SmsConnectionStatus = parsedErr.invalidCredentials
            ? 'invalid_credentials'
            : 'disconnected';
          setSmsConnectionTelemetryState({
            status: connStatus,
            error: parsedErr.message,
          });
          if (isTransientNetworkOr5xx(null, resp.status) && attempt === 0) {
            await new Promise((r) => setTimeout(r, 350));
            continue;
          }
          return {
            supported: true,
            available: false,
            balance: null,
            currency: 'CREDITS',
            connectionStatus: connStatus,
            lastSuccessfulConnectionAt: lastSuccessfulConnectionAtMemory,
            error: parsedErr.message,
            checkedAt,
          };
        }

        const rawBalance =
          typeof data?.creditBalance === 'number'
            ? data.creditBalance
            : typeof data?.balance === 'number'
            ? data.balance
            : typeof data?.smsBalance === 'number'
            ? data.smsBalance
            : null;

        setSmsConnectionTelemetryState({
          status: 'connected',
          lastSuccessfulConnectionAt: checkedAt,
          error: undefined,
        });

        return {
          supported: true,
          available: rawBalance !== null,
          balance: rawBalance,
          currency: 'CREDITS',
          accountId: data?.accountID ? String(data.accountID) : undefined,
          accountName: data?.accountName ? String(data.accountName) : undefined,
          accountEmail: data?.accountName ? String(data.accountName) : undefined,
          accountStatus: data?.status,
          connectionStatus: 'connected',
          lastSuccessfulConnectionAt: checkedAt,
          checkedAt,
        };
      } catch (err: any) {
        lastErr =
          err?.name === 'AbortError'
            ? 'SMSLive247 API connection timed out.'
            : err?.message || 'Unable to reach SMSLive247 API.';
        if (isTransientNetworkOr5xx(err, lastStatus) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
      }
    }

    setSmsConnectionTelemetryState({
      status: 'disconnected',
      error: lastErr,
    });
    return {
      supported: true,
      available: false,
      balance: null,
      currency: 'CREDITS',
      connectionStatus: 'disconnected',
      lastSuccessfulConnectionAt: lastSuccessfulConnectionAtMemory,
      error: lastErr,
      checkedAt,
    };
  }

  return {
    supported: false,
    available: false,
    balance: null,
    currency: 'NGN',
    connectionStatus: config.configured ? 'connected' : 'not_configured',
    lastSuccessfulConnectionAt: lastSuccessfulConnectionAtMemory,
    error: `Live balance query uses SMSLive247 (/api/v4/accounts/self). Active adapter: "${config.provider}".`,
    checkedAt,
  };
}

/**
 * Queries SMSLive247 delivery reports for a specific message ID: GET /api/v4/sms/{messageId}
 */
export async function fetchSmsLive247MessageStatus(
  messageId: string,
  overrideBaseUrl?: string
): Promise<SmsLive247MessageStatusResult> {
  const checkedAt = new Date().toISOString();
  const config = getSmsConfigSummary(overrideBaseUrl);
  const cleanId = String(messageId || '').trim();

  if (!cleanId || config.provider !== 'smslive247' || !config.configured) {
    return {
      found: false,
      mappedStatus: 'submitted',
      rawStatus: 'UNAVAILABLE',
      errorDescription: !config.configured ? 'SMSLive247 API key not configured.' : 'Missing messageID.',
      checkedAt,
    };
  }

  const apiKey = getSmsApiKey();
  const endpoint = `${config.baseUrl}/api/v4/sms/${encodeURIComponent(cleanId)}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const resp = await fetchWithTimeout(
        endpoint,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: 'application/json',
          },
        },
        DEFAULT_HTTP_TIMEOUT_MS
      );
      const json = await resp.json().catch(() => ({}));
      const data = json?.data && typeof json.data === 'object' ? json.data : json;

      if (!resp.ok) {
        if (isTransientNetworkOr5xx(null, resp.status) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        const parsedErr = parseSmsLive247Error(resp.status, json);
        return {
          found: false,
          messageID: cleanId,
          mappedStatus: 'submitted',
          rawStatus: `HTTP_${resp.status}`,
          errorDescription: parsedErr.message,
          rawResponse: summarizeProviderResponse(json, resp.status),
          checkedAt,
        };
      }

      setSmsConnectionTelemetryState({
        status: 'connected',
        lastSuccessfulConnectionAt: checkedAt,
        error: undefined,
      });

      const reports: any[] = Array.isArray(data?.reports) ? data.reports : [];
      const latestReport = reports.length > 0 ? reports[reports.length - 1] : null;
      const rawStatus = String(latestReport?.status || 'SUBMITTED').trim();
      const { mappedStatus } = mapSmsLive247StatusToUnified(rawStatus);

      return {
        found: true,
        messageID: String(data?.messageID || cleanId),
        batchID: data?.batchID,
        mobileNumber: data?.mobileNumber ? String(data.mobileNumber) : undefined,
        senderID: data?.senderID ? String(data.senderID) : undefined,
        submitDate: data?.submitDate ? String(data.submitDate) : undefined,
        charged: typeof data?.charged === 'number' ? data.charged : null,
        mappedStatus,
        rawStatus,
        errorDescription:
          mappedStatus === 'failed' || mappedStatus === 'rejected'
            ? rawStatus
            : undefined,
        rawResponse: summarizeProviderResponse(json, resp.status),
        checkedAt,
      };
    } catch (err: any) {
      if (isTransientNetworkOr5xx(err) && attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      return {
        found: false,
        messageID: cleanId,
        mappedStatus: 'submitted',
        rawStatus: 'NETWORK_ERROR',
        errorDescription: err?.message || 'Failed to fetch SMSLive247 message status.',
        checkedAt,
      };
    }
  }

  return {
    found: false,
    messageID: cleanId,
    mappedStatus: 'submitted',
    rawStatus: 'UNAVAILABLE',
    checkedAt,
  };
}

/**
 * Lists recent SMS messages from SMSLive247: GET /api/v4/sms
 * Used to verify uncertain sends before retry and reconcile batch delivery reports.
 */
export async function fetchSmsLive247MessagesList(
  params?: {
    pageNumber?: number;
    pageSize?: number;
    dateFrom?: string;
    dateTo?: string;
  },
  overrideBaseUrl?: string
): Promise<{
  success: boolean;
  items: Array<{
    batchID?: number | string;
    messageID?: string;
    senderID?: string;
    messageText?: string;
    mobileNumber?: string;
    submitDate?: string;
    charged?: number;
    reports?: Array<{ status?: string; smscID?: string; reportDate?: string }>;
  }>;
  error?: string;
}> {
  const config = getSmsConfigSummary(overrideBaseUrl);
  if (config.provider !== 'smslive247' || !config.configured) {
    return { success: false, items: [], error: 'SMSLive247 is not configured.' };
  }

  const qs = new URLSearchParams();
  qs.set('PageNumber', String(Math.max(1, params?.pageNumber || 1)));
  qs.set('PageSize', String(Math.min(500, Math.max(5, params?.pageSize || 50))));
  if (params?.dateFrom) qs.set('DateFrom', params.dateFrom);
  if (params?.dateTo) qs.set('DateTo', params.dateTo);

  const apiKey = getSmsApiKey();
  const endpoint = `${config.baseUrl}/api/v4/sms?${qs.toString()}`;

  try {
    const resp = await fetchWithTimeout(
      endpoint,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
      },
      DEFAULT_HTTP_TIMEOUT_MS
    );
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const parsedErr = parseSmsLive247Error(resp.status, json);
      return { success: false, items: [], error: parsedErr.message };
    }
    const items = Array.isArray(json)
      ? json
      : Array.isArray(json?.data)
      ? json.data
      : [];
    return { success: true, items };
  } catch (err: any) {
    return { success: false, items: [], error: err?.message || 'Failed to query SMSLive247 messages.' };
  }
}

/**
 * Checks batch status from SMSLive247: GET /api/v4/sms/batch/{batchId}
 */
export async function fetchSmsLive247BatchStatus(
  batchId: string | number,
  overrideBaseUrl?: string
): Promise<SmsLive247BatchStatusResult> {
  const checkedAt = new Date().toISOString();
  const config = getSmsConfigSummary(overrideBaseUrl);
  const cleanId = String(batchId || '').trim();

  if (!cleanId || config.provider !== 'smslive247' || !config.configured) {
    return {
      found: false,
      mappedStatus: 'submitted',
      rawStatus: 'UNAVAILABLE',
      checkedAt,
    };
  }

  const apiKey = getSmsApiKey();
  const endpoint = `${config.baseUrl}/api/v4/sms/batch/${encodeURIComponent(cleanId)}`;
  try {
    const resp = await fetchWithTimeout(
      endpoint,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
      },
      DEFAULT_HTTP_TIMEOUT_MS
    );
    const json = await resp.json().catch(() => ({}));
    const data = json?.data && typeof json.data === 'object' ? json.data : json;
    if (!resp.ok) {
      const parsedErr = parseSmsLive247Error(resp.status, json);
      return {
        found: false,
        batchID: cleanId,
        mappedStatus: 'submitted',
        rawStatus: `HTTP_${resp.status}`,
        errorDescription: parsedErr.message,
        rawResponse: summarizeProviderResponse(json, resp.status),
        checkedAt,
      };
    }

    const rawStatus = String(data?.status || 'SUBMITTED').trim();
    const { mappedStatus } = mapSmsLive247StatusToUnified(rawStatus);
    return {
      found: true,
      batchID: data?.batchID ?? cleanId,
      totalProcessed: typeof data?.totalProcessed === 'number' ? data.totalProcessed : undefined,
      totalFailed: typeof data?.totalFailed === 'number' ? data.totalFailed : undefined,
      charged: typeof data?.charged === 'number' ? data.charged : null,
      submitDate: data?.submitDate ? String(data.submitDate) : undefined,
      mappedStatus,
      rawStatus,
      rawResponse: summarizeProviderResponse(json, resp.status),
      checkedAt,
    };
  } catch (err: any) {
    return {
      found: false,
      batchID: cleanId,
      mappedStatus: 'submitted',
      rawStatus: 'NETWORK_ERROR',
      errorDescription: err?.message || 'Failed to query batch status.',
      checkedAt,
    };
  }
}

export async function fetchProviderSenderIds(_overrideBaseUrl?: string): Promise<{
  supported: boolean;
  items: Array<{ sender_id: string; status: string; company?: string; createdAt?: string }>;
  error?: string;
}> {
  const config = getSmsConfigSummary(_overrideBaseUrl);
  if (config.provider === 'smslive247') {
    // Verify API connectivity via GET /api/v4/accounts/self and confirm configured Sender ID
    const bal = await fetchProviderWalletBalance(config.baseUrl);
    if (!bal.available && bal.connectionStatus !== 'connected') {
      return { supported: false, items: [], error: bal.error };
    }
    return {
      supported: true,
      items: [
        {
          sender_id: config.senderId || 'G-VOX',
          status: 'approved',
        },
      ],
    };
  }
  return { supported: false, items: [] };
}

export async function requestProviderSenderIdRegistration(params: {
  senderId: string;
  useCase: string;
  company: string;
  overrideBaseUrl?: string;
}): Promise<{ success: boolean; sandboxMode: boolean; message: string; status: string }> {
  const config = getSmsConfigSummary(params.overrideBaseUrl, params.senderId);
  return {
    success: true,
    sandboxMode: config.mode === 'sandbox',
    status: config.configured ? 'approved' : 'pending_approval',
    message: `Sender ID "${params.senderId}" saved for ${config.providerDisplayName}. Ensure this Sender ID is registered and approved on your SMSLive247 portal.`,
  };
}

function cacheDispatchResult(referenceId: string | undefined, result: SmsSendResult) {
  if (!referenceId || !result.success) return;
  if (recentDispatchResultsByRef.size >= MAX_REF_CACHE_ENTRIES) {
    const oldestKey = recentDispatchResultsByRef.keys().next().value;
    if (oldestKey) recentDispatchResultsByRef.delete(oldestKey);
  }
  recentDispatchResultsByRef.set(referenceId, { result, recordedAt: Date.now() });
}

/**
 * Checks SMSLive247 recent message logs before retrying an uncertain timeout so duplicate SMS are NEVER sent.
 */
async function checkProviderForUncertainSingleSend(params: {
  mobileNumber: string;
  senderID: string;
  messageText: string;
  startedAtIso: string;
  baseUrl: string;
}): Promise<SmsSendResult | null> {
  const listRes = await fetchSmsLive247MessagesList(
    {
      pageNumber: 1,
      pageSize: 25,
      dateFrom: params.startedAtIso,
    },
    params.baseUrl
  );
  if (!listRes.success) return null;

  const targetDigits = params.mobileNumber.replace(/\D/g, '');
  const matched = listRes.items.find((item) => {
    const itemDigits = String(item?.mobileNumber || '').replace(/\D/g, '');
    const samePhone =
      itemDigits === targetDigits ||
      (targetDigits.length >= 10 && itemDigits.endsWith(targetDigits.slice(-10)));
    const sameBody = String(item?.messageText || '').trim() === params.messageText.trim();
    return samePhone && sameBody;
  });

  if (!matched || !matched.messageID) return null;

  const reports = Array.isArray(matched.reports) ? matched.reports : [];
  const latestRaw = reports.length > 0 ? String(reports[reports.length - 1]?.status || 'SUBMITTED') : 'SUBMITTED';
  const { mappedStatus } = mapSmsLive247StatusToUnified(latestRaw);

  return {
    success: mappedStatus !== 'failed' && mappedStatus !== 'rejected',
    status: mappedStatus,
    provider: 'smslive247',
    providerMessageId: String(matched.messageID),
    providerBatchId: matched.batchID,
    providerResponseCode: 'VERIFIED_AFTER_TIMEOUT',
    providerResponseRaw: summarizeProviderResponse(matched, 200),
    charged: typeof matched.charged === 'number' ? matched.charged : null,
    sandboxMode: false,
  };
}

/**
 * Single SMS dispatch adapter (Primary: SMSLive247 POST /api/v4/sms).
 */
export async function dispatchSmsViaGateway(
  request: SmsSendRequest,
  meta?: { recipientName?: string; messageType?: string; credentialType?: string }
): Promise<SmsSendResult> {
  const effectiveCredentialType = (request.credentialType || meta?.credentialType || '').toUpperCase();
  const isVotingCredential =
    effectiveCredentialType === 'VOTING_PIN' ||
    effectiveCredentialType === 'DELEGATE_ACCESS_CODE' ||
    effectiveCredentialType === 'SCRATCH_CARD';
  // Standardized GOV voting credentials are never OTPs and must always dispatch via ordinary transactional SMS
  const effectiveIsOtp = isVotingCredential ? false : Boolean(request.isOtp);
  const config = getSmsConfigSummary(request.baseUrlOverride, request.senderIdOverride);
  const rawPhone = String(request.to || '').trim();
  const normalizedPhone = normalizeNigerianProviderPhone(rawPhone);
  const e164Phone = normalizedPhone.valid
    ? normalizedPhone.e164Phone
    : rawPhone.startsWith('+')
    ? rawPhone
    : /^\d{10,15}$/.test(rawPhone)
    ? `+${rawPhone}`
    : '';
  const providerPhone = normalizedPhone.valid
    ? normalizedPhone.providerPhone
    : e164Phone.replace(/^\+/, '');
  const rawMessage = String(request.message || '').trim();

  if (!e164Phone || !/^\+\d{10,15}$/.test(e164Phone)) {
    return {
      success: false,
      status: 'failed',
      provider: config.provider,
      errorMessage: 'Invalid recipient international phone number.',
      sandboxMode: config.mode === 'sandbox',
    };
  }

  let message = rawMessage;
  if (request.allowMultiSegment || request.skipSiteLinkAppend) {
    if (!rawMessage) {
      return {
        success: false,
        status: 'failed',
        provider: config.provider,
        providerResponseCode: 'EMPTY_MESSAGE',
        errorMessage: 'Empty SMS payload.',
        sandboxMode: config.mode === 'sandbox',
      };
    }
    message = request.skipSiteLinkAppend ? rawMessage : ensureOfficialSmsLinkAtEndServer(rawMessage);
  } else {
    const onePageCheck = prepareAndValidateOnePageSmsServer(rawMessage);
    if (!onePageCheck.valid) {
      return {
        success: false,
        status: 'failed',
        provider: config.provider,
        providerResponseCode: onePageCheck.exceedsOnePage ? 'ONE_PAGE_LIMIT_EXCEEDED' : 'EMPTY_MESSAGE',
        errorMessage: onePageCheck.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
        sandboxMode: config.mode === 'sandbox',
      };
    }
    message = onePageCheck.finalMessage;
  }

  // Idempotency / duplicate SMS guard by referenceId
  const refKey = request.referenceId ? String(request.referenceId).trim() : '';
  if (refKey) {
    const existingCached = recentDispatchResultsByRef.get(refKey);
    if (existingCached) {
      return {
        ...existingCached.result,
        duplicatePrevented: true,
      };
    }
    if (inFlightReferenceLocks.has(refKey)) {
      return {
        success: false,
        status: 'failed',
        provider: config.provider,
        duplicatePrevented: true,
        errorMessage: 'Duplicate SMS request prevented: dispatch with this reference ID is already in progress.',
        sandboxMode: config.mode === 'sandbox',
      };
    }
    inFlightReferenceLocks.add(refKey);
  }

  const effectiveSender = (request.senderIdOverride || config.senderId || 'G-VOX').trim();
  const channel = request.channel || (isVotingCredential ? 'dnd' : 'generic');
  const segCalc = calculateSmsSegmentsServer(message);
  const msgType = request.type || segCalc.providerType;

  try {
    // Explicit development-only Sandbox mode (never active in production)
    if (config.mode === 'sandbox' && process.env.NODE_ENV !== 'production') {
      const msgId = `sbx-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      recordSandboxOutboxMessage({
        to: e164Phone,
        recipientName: meta?.recipientName,
        messageType: meta?.messageType || 'sms',
        credentialType: effectiveCredentialType || undefined,
        isOtp: effectiveIsOtp,
        message,
        referenceId: request.referenceId,
      });
      const sbxResult: SmsSendResult = {
        success: true,
        status: 'sent',
        provider: 'sandbox',
        providerMessageId: msgId,
        providerResponseRaw: 'SANDBOX_OUTBOX',
        sandboxMode: true,
      };
      cacheDispatchResult(refKey, sbxResult);
      return sbxResult;
    }

    if (!config.configured) {
      return {
        success: false,
        status: 'failed',
        provider: config.provider,
        providerResponseCode: 'NOT_CONFIGURED',
        errorMessage:
          'SMSLive247 API credentials (SMS_API_KEY) are not configured on the server. Set SMS_API_KEY in server environment variables.',
        sandboxMode: false,
      };
    }

    const apiKey = getSmsApiKey();

    if (config.provider === 'smslive247') {
      const endpoint = `${config.baseUrl}/api/v4/sms`;
      const route = request.route || (channel === 'dnd' ? 'DND' : undefined);
      const bodyPayload: Record<string, any> = {
        senderID: effectiveSender,
        messageText: message,
        mobileNumber: providerPhone,
      };
      if (route) bodyPayload.route = route;

      const dispatchStartedAt = new Date(Date.now() - 5000).toISOString();

      for (let attempt = 0; attempt < 2; attempt++) {
        let httpStatus = 0;
        try {
          const resp = await fetchWithTimeout(
            endpoint,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify(bodyPayload),
            },
            DEFAULT_HTTP_TIMEOUT_MS
          );
          httpStatus = resp.status;
          const json = await resp.json().catch(() => ({}));
          const data = json?.data && typeof json.data === 'object' ? json.data : json;
          const rawSummary = summarizeProviderResponse(json, resp.status);

          if (!resp.ok) {
            const parsedErr = parseSmsLive247Error(resp.status, json);
            if (parsedErr.invalidCredentials) {
              setSmsConnectionTelemetryState({
                status: 'invalid_credentials',
                error: parsedErr.message,
              });
            }

            // If promotional/DND route rejects numeric access codes as OTP-like, switch cleanly to OTP transactional route once
            if (
              resp.status === 400 &&
              attempt === 0 &&
              /cannot contain otp numbers on this route/i.test(parsedErr.message) &&
              bodyPayload.route !== 'OTP'
            ) {
              bodyPayload.route = 'OTP';
              continue;
            }

            // Retry once strictly for explicit server-side 5xx/429 non-acceptance
            if (isTransientNetworkOr5xx(null, resp.status) && attempt === 0) {
              await new Promise((r) => setTimeout(r, 400));
              continue;
            }

            return {
              success: false,
              status: 'failed',
              provider: 'smslive247',
              providerResponseCode: parsedErr.code,
              providerResponseRaw: rawSummary,
              errorMessage: parsedErr.message,
              insufficientBalance: parsedErr.insufficientBalance,
              sandboxMode: false,
            };
          }

          setSmsConnectionTelemetryState({
            status: 'connected',
            lastSuccessfulConnectionAt: new Date().toISOString(),
            error: undefined,
          });

          const reports: any[] = Array.isArray(data?.reports) ? data.reports : [];
          const latestReportStatus = reports.length > 0 ? reports[reports.length - 1]?.status : undefined;
          const { mappedStatus } = latestReportStatus
            ? mapSmsLive247StatusToUnified(latestReportStatus)
            : { mappedStatus: 'submitted' as UnifiedSmsDeliveryStatus };

          // Never mark as 'delivered' merely because POST /api/v4/sms succeeded; require explicit DELIVERED report
          const effectiveStatus: UnifiedSmsDeliveryStatus =
            mappedStatus === 'delivered' || mappedStatus === 'failed' || mappedStatus === 'rejected'
              ? mappedStatus
              : 'submitted';

          const successResult: SmsSendResult = {
            success: effectiveStatus !== 'failed' && effectiveStatus !== 'rejected',
            status: effectiveStatus,
            provider: 'smslive247',
            providerMessageId: String(data?.messageID || `sl247-${Date.now()}`),
            providerBatchId: data?.batchID,
            providerResponseCode: String(resp.status),
            providerResponseRaw: rawSummary,
            charged: typeof data?.charged === 'number' ? data.charged : null,
            errorMessage:
              effectiveStatus === 'failed' || effectiveStatus === 'rejected'
                ? String(latestReportStatus || 'Rejected by carrier')
                : undefined,
            sandboxMode: false,
          };

          cacheDispatchResult(refKey, successResult);
          return successResult;
        } catch (err: any) {
          // Uncertain network failure / timeout: check SMSLive247 message reference/history BEFORE ever retrying!
          const verifiedOnProvider = await checkProviderForUncertainSingleSend({
            mobileNumber: providerPhone,
            senderID: effectiveSender,
            messageText: message,
            startedAtIso: dispatchStartedAt,
            baseUrl: config.baseUrl,
          });
          if (verifiedOnProvider) {
            cacheDispatchResult(refKey, verifiedOnProvider);
            return verifiedOnProvider;
          }

          // Only safe to retry if connection failed before reaching/queuing cleanly AND we checked provider
          if (isTransientNetworkOr5xx(err, httpStatus) && attempt === 0 && err?.name !== 'AbortError') {
            await new Promise((r) => setTimeout(r, 400));
            continue;
          }

          const isTimeout = err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('timeout');
          return {
            success: false,
            status: 'failed',
            provider: 'smslive247',
            providerResponseCode: isTimeout ? 'TIMEOUT_UNCERTAIN' : 'NETWORK_ERROR',
            uncertainDeliveryStatus: isTimeout,
            errorMessage: isTimeout
              ? 'Request timed out while contacting SMSLive247; automatic resend skipped after status check to prevent duplicate SMS.'
              : err?.message || 'SMSLive247 network error.',
            sandboxMode: false,
          };
        }
      }
    }

    if (config.provider === 'termii') {
      const termiiKey = getTermiiApiKey();
      const endpoint = `${config.baseUrl}/api/sms/send`;
      const resp = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            to: providerPhone,
            from: effectiveSender,
            sms: message,
            type: msgType,
            channel,
            api_key: termiiKey,
          }),
        },
        DEFAULT_HTTP_TIMEOUT_MS
      );
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || (json?.code && json.code !== 'ok')) {
        return {
          success: false,
          status: 'failed',
          provider: 'termii',
          providerResponseCode: json?.code ? String(json.code) : String(resp.status),
          errorMessage: json?.message || `Termii HTTP ${resp.status}`,
          sandboxMode: false,
        };
      }
      const res: SmsSendResult = {
        success: true,
        status: 'submitted',
        provider: 'termii',
        providerMessageId: String(json?.message_id || json?.message_id_str || `trm-${Date.now()}`),
        providerResponseCode: String(json?.code || 'ok'),
        providerBalanceAfter: typeof json?.balance === 'number' ? json.balance : null,
        sandboxMode: false,
      };
      cacheDispatchResult(refKey, res);
      return res;
    }

    if (config.provider === 'twilio') {
      const accountSid = readEnvTrimmed('SMS_ACCOUNT_SID');
      const apiUrl = readEnvTrimmed('SMS_API_URL');
      if (!accountSid) {
        return {
          success: false,
          status: 'failed',
          provider: 'twilio',
          errorMessage: 'SMS_ACCOUNT_SID not configured for Twilio.',
          sandboxMode: false,
        };
      }
      const endpoint =
        apiUrl ||
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`;
      const form = new URLSearchParams({
        To: e164Phone,
        From: effectiveSender,
        Body: message,
      });
      const auth = Buffer.from(`${accountSid}:${apiKey}`).toString('base64');
      const resp = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        },
        DEFAULT_HTTP_TIMEOUT_MS
      );
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          success: false,
          status: 'failed',
          provider: 'twilio',
          errorMessage: json?.message || `Twilio HTTP ${resp.status}`,
          sandboxMode: false,
        };
      }
      return {
        success: true,
        status: 'submitted',
        provider: 'twilio',
        providerMessageId: String(json?.sid || `twl-${Date.now()}`),
        sandboxMode: false,
      };
    }

    if (config.provider === 'africastalking') {
      const username = readEnvTrimmed('SMS_USERNAME') || 'sandbox';
      const apiUrl = readEnvTrimmed('SMS_API_URL');
      const endpoint = apiUrl || 'https://api.africastalking.com/version1/messaging';
      const form = new URLSearchParams({
        username,
        to: e164Phone,
        message,
        from: effectiveSender,
      });
      const resp = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            apiKey,
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        },
        DEFAULT_HTTP_TIMEOUT_MS
      );
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          success: false,
          status: 'failed',
          provider: 'africastalking',
          errorMessage: json?.SMSMessageData?.Message || `Africa's Talking HTTP ${resp.status}`,
          sandboxMode: false,
        };
      }
      const recipientEntry = json?.SMSMessageData?.Recipients?.[0];
      return {
        success: true,
        status: 'submitted',
        provider: 'africastalking',
        providerMessageId: String(recipientEntry?.messageId || `at-${Date.now()}`),
        sandboxMode: false,
      };
    }

    // Generic HTTPS Webhook Gateway
    const apiUrl = readEnvTrimmed('SMS_API_URL');
    const resp = await fetchWithTimeout(
      apiUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          to: e164Phone,
          from: effectiveSender,
          message,
          referenceId: request.referenceId,
        }),
      },
      DEFAULT_HTTP_TIMEOUT_MS
    );
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        success: false,
        status: 'failed',
        provider: 'webhook',
        errorMessage: json?.message || `SMS webhook HTTP ${resp.status}`,
        sandboxMode: false,
      };
    }
    return {
      success: true,
      status: 'submitted',
      provider: 'webhook',
      providerMessageId: String(json?.messageId || json?.id || `whk-${Date.now()}`),
      sandboxMode: false,
    };
  } catch (err: any) {
    return {
      success: false,
      status: 'failed',
      provider: config.provider,
      errorMessage: err?.message || 'SMS transport error.',
      sandboxMode: false,
    };
  } finally {
    if (refKey) inFlightReferenceLocks.delete(refKey);
  }
}

/**
 * Bulk SMS dispatch adapter using SMSLive247's POST /api/v4/sms/batch endpoint.
 */
export async function dispatchBulkSmsChunkViaGateway(request: SmsBulkSendRequest): Promise<SmsSendResult> {
  const config = getSmsConfigSummary(request.baseUrlOverride, request.senderId);
  const phones = (request.to || [])
    .map((p) => String(p || '').replace(/^\+/, '').trim())
    .filter((p) => /^\d{10,15}$/.test(p));

  if (phones.length === 0) {
    return {
      success: false,
      status: 'failed',
      provider: config.provider,
      errorMessage: 'No valid destination numbers provided in batch.',
      sandboxMode: config.mode === 'sandbox',
    };
  }

  const rawMessage = String(request.message || '').trim();
  const onePageCheck = prepareAndValidateOnePageSmsServer(rawMessage);
  if (!onePageCheck.valid) {
    return {
      success: false,
      status: 'failed',
      provider: config.provider,
      providerResponseCode: onePageCheck.exceedsOnePage ? 'ONE_PAGE_LIMIT_EXCEEDED' : 'EMPTY_MESSAGE',
      errorMessage: onePageCheck.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
      sandboxMode: config.mode === 'sandbox',
    };
  }
  const message = onePageCheck.finalMessage;

  const effectiveSender = (request.senderId || config.senderId || 'G-VOX').trim();
  const channel = request.channel || 'generic';
  const segCalc = calculateSmsSegmentsServer(message);
  const msgType = request.type || segCalc.providerType;

  if (config.mode === 'sandbox' && process.env.NODE_ENV !== 'production') {
    const batchMsgId = `sbx-bulk-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    for (const phone of phones.slice(0, 100)) {
      recordSandboxOutboxMessage({
        to: `+${phone}`,
        messageType: 'sms_centre_campaign',
        message,
        referenceId: batchMsgId,
      });
    }
    return {
      success: true,
      status: 'sent',
      provider: 'sandbox',
      providerMessageId: batchMsgId,
      providerBatchId: batchMsgId,
      providerResponseRaw: 'SANDBOX_BATCH_OUTBOX',
      sandboxMode: true,
    };
  }

  if (!config.configured) {
    return {
      success: false,
      status: 'failed',
      provider: config.provider,
      providerResponseCode: 'NOT_CONFIGURED',
      errorMessage:
        'SMSLive247 API credentials (SMS_API_KEY) are not configured on the server.',
      sandboxMode: false,
    };
  }

  if (config.provider === 'smslive247') {
    const apiKey = getSmsApiKey();
    const endpoint = `${config.baseUrl}/api/v4/sms/batch`;
    const route = request.route || (channel === 'dnd' ? 'DND' : undefined);
    const bodyPayload: Record<string, any> = {
      senderID: effectiveSender,
      messageText: message,
      mobileNumbers: phones,
    };
    if (route) bodyPayload.route = route;

    try {
      const resp = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(bodyPayload),
        },
        Math.max(DEFAULT_HTTP_TIMEOUT_MS, 25000)
      );
      const json = await resp.json().catch(() => ({}));
      const data = json?.data && typeof json.data === 'object' ? json.data : json;
      const rawSummary = summarizeProviderResponse(json, resp.status);

      if (!resp.ok) {
        const parsedErr = parseSmsLive247Error(resp.status, json);
        if (parsedErr.invalidCredentials) {
          setSmsConnectionTelemetryState({
            status: 'invalid_credentials',
            error: parsedErr.message,
          });
        }
        return {
          success: false,
          status: 'failed',
          provider: 'smslive247',
          providerResponseCode: parsedErr.code,
          providerResponseRaw: rawSummary,
          errorMessage: parsedErr.message,
          insufficientBalance: parsedErr.insufficientBalance,
          sandboxMode: false,
        };
      }

      setSmsConnectionTelemetryState({
        status: 'connected',
        lastSuccessfulConnectionAt: new Date().toISOString(),
        error: undefined,
      });

      const batchId = data?.batchID ? String(data.batchID) : `sl247-blk-${Date.now()}`;
      const totalProcessed = typeof data?.totalProcessed === 'number' ? data.totalProcessed : phones.length;
      const totalFailed = typeof data?.totalFailed === 'number' ? data.totalFailed : 0;

      if (totalProcessed === 0 && totalFailed > 0) {
        return {
          success: false,
          status: 'failed',
          provider: 'smslive247',
          providerMessageId: batchId,
          providerBatchId: data?.batchID ?? batchId,
          providerResponseCode: String(resp.status),
          providerResponseRaw: rawSummary,
          charged: typeof data?.charged === 'number' ? data.charged : 0,
          errorMessage: `Batch rejected by SMSLive247 (totalFailed=${totalFailed}).`,
          sandboxMode: false,
        };
      }

      return {
        success: true,
        // Accepted by SMSLive247 batch endpoint -> 'submitted' until DLR / GET /api/v4/sms confirms 'delivered'
        status: 'submitted',
        provider: 'smslive247',
        providerMessageId: batchId,
        providerBatchId: data?.batchID ?? batchId,
        providerResponseCode: String(resp.status),
        providerResponseRaw: rawSummary,
        charged: typeof data?.charged === 'number' ? data.charged : null,
        sandboxMode: false,
      };
    } catch (err: any) {
      const isTimeout = err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('timeout');
      return {
        success: false,
        status: 'failed',
        provider: 'smslive247',
        providerResponseCode: isTimeout ? 'TIMEOUT_UNCERTAIN' : 'NETWORK_ERROR',
        uncertainDeliveryStatus: isTimeout,
        errorMessage: isTimeout
          ? 'SMSLive247 batch request timed out. Automatic resend blocked until delivery status is synced to avoid duplicate voter notifications.'
          : err?.message || 'SMSLive247 batch transport error.',
        sandboxMode: false,
      };
    }
  }

  // Fallback for modular adapters: dispatch per recipient sequentially
  let successCount = 0;
  let lastMsgId = '';
  let lastError = '';
  for (const phone of phones) {
    const res = await dispatchSmsViaGateway({
      to: `+${phone}`,
      message,
      channel,
      type: msgType,
      senderIdOverride: effectiveSender,
      baseUrlOverride: request.baseUrlOverride,
    });
    if (res.success) {
      successCount += 1;
      lastMsgId = res.providerMessageId || lastMsgId;
    } else {
      lastError = res.errorMessage || lastError;
    }
  }

  return {
    success: successCount > 0,
    status: successCount > 0 ? 'submitted' : 'failed',
    provider: config.provider,
    providerMessageId: lastMsgId || undefined,
    errorMessage: successCount === 0 ? lastError || 'Batch dispatch failed.' : undefined,
    sandboxMode: false,
  };
}
