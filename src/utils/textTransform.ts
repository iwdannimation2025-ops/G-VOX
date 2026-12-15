import { formatNigerianPhone } from './phoneUtils';

/**
 * Text Transformation Utilities
 * 
 * Automatically transforms standard data entry fields across the application to UPPERCASE,
 * while strictly preserving the original case and format of sensitive / authentication fields:
 * - Username
 * - Email Address
 * - Voter ID
 * - G-VOX Voting Access Code
 * - Password & Confirm Password
 * - Authentication Codes & Verification Codes
 * - Access Tokens & JWTs
 * - API Keys & Secrets
 * - Database Connection Strings / URIs / URLs
 * - Phone numbers (standardized to Nigerian international format: +234XXXXXXXXXX)
 * - System IDs and timestamps
 */

const EXCLUDED_FIELD_NAMES = new Set([
  'voterid',
  'voter_id',
  'voterno',
  'voter_no',
  'username',
  'user_name',
  'user',
  'usr',
  'email',
  'emailaddress',
  'email_address',
  'mail',
  'phone',
  'phonenumber',
  'phone_number',
  'mobile',
  'mobile_number',
  'mobilenumber',
  'pin',
  'securitypin',
  'security_pin',
  'pinhash',
  'pin_hash',
  'password',
  'confirmpassword',
  'confirm_password',
  'pass',
  'currentpassword',
  'current_password',
  'newpassword',
  'new_password',
  'code',
  'authcode',
  'auth_code',
  'authenticationcode',
  'authentication_code',
  'verificationcode',
  'verification_code',
  'token',
  'accesstoken',
  'access_token',
  'bearertoken',
  'bearer_token',
  'jwt',
  'apikey',
  'api_key',
  'secret',
  'apisecret',
  'api_secret',
  'supabaseurl',
  'supabase_url',
  'service_role_key',
  'connectionstring',
  'databaseuri',
  'dburi',
  'uri',
  'url',
  'logourl',
  'logo_url',
  'photourl',
  'photo_url',
  'avatarurl',
  'avatar_url',
  'imageurl',
  'image_url',
  'heroimageurl',
  'hero_image_url',
  'bannerurl',
  'banner_url',
  'image',
  'heroimage',
  'bannerimage',
  'heroimagebrightness',
  'hero_image_brightness',
  'heroimageopacity',
  'hero_image_opacity',
  'backgroundbrightness',
  'backgroundopacity',
  'brightness',
  'opacity',
  'themecolor',
  'theme_color',
  'color',
  'id',
  '_id',
  'electionid',
  'election_id',
  'candidateid',
  'candidate_id',
  'staffid',
  'staff_id',
  'positionid',
  'position_id',
  'startdate',
  'start_date',
  'enddate',
  'end_date',
  'voterregistrationstartdate',
  'voter_registration_start_date',
  'voterregistrationenddate',
  'voter_registration_end_date',
  'createdat',
  'created_at',
  'updatedat',
  'updated_at',
  'registeredat',
  'registered_at',
  'timestamp',
  'lastlogin',
  'last_login',
  'votedat',
  'voted_at',
  'votedreceiptid',
  'voted_receipt_id',
  'receiptid',
  'receipt_id',
  'status',
  'votingstatus',
  'voting_status',
  'role',
  'displayorder',
  'votecount',
  'votescount',
  'registeredcount',
  'hasvoted',
  'has_voted',
  'allowpublicresults',
  'showresultsaftercloseonly',
  'enforceonepersononevote',
  'restrictvoterlogin',
  'isworkclosed',
]);

/**
 * Determines whether a given property/field name is excluded from uppercase conversion.
 */
export function isExcludedKey(key: string): boolean {
  if (!key) return false;
  const normalized = key.toLowerCase().replace(/[-_]/g, '');
  if (EXCLUDED_FIELD_NAMES.has(normalized)) return true;

  // Pattern checks for excluded credentials and sensitive fields
  if (
    normalized.includes('password') ||
    normalized.includes('email') ||
    normalized.includes('pin') ||
    normalized.includes('phone') ||
    normalized.includes('mobile') ||
    normalized.includes('token') ||
    normalized.includes('secret') ||
    normalized.includes('apikey') ||
    normalized.includes('supabase') ||
    normalized.includes('connectionstring') ||
    normalized.includes('url') ||
    normalized.includes('voterid') ||
    normalized.includes('username') ||
    normalized.includes('code')
  ) {
    return true;
  }

  return false;
}

/**
 * Checks if a DOM input/textarea element belongs to an excluded field or form.
 * Ensures that Login, Registration, Signup, Password Reset, and Authentication forms
 * NEVER have their inputs automatically transformed to uppercase.
 */
export function isExcludedInputElement(target: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (!target) return true;

  // Input types that must strictly preserve user input
  if (
    target.type === 'password' ||
    target.type === 'email' ||
    target.type === 'color' ||
    target.type === 'tel' ||
    target.type === 'file' ||
    target.type === 'hidden'
  ) {
    return true;
  }

  // Explicit opt-out attributes
  if (
    target.dataset.keepCase === 'true' ||
    target.dataset.loginInput === 'true' ||
    target.dataset.authInput === 'true' ||
    target.dataset.phoneInput === 'true' ||
    target.classList.contains('keep-case') ||
    target.classList.contains('preserve-case')
  ) {
    return true;
  }

  // Inside login, authentication, signup, registration, or password reset forms
  if (
    target.closest(
      '[data-login-form="true"], [data-auth-form="true"], [data-signup-form="true"], [data-registration-form="true"], [data-password-reset-form="true"], .login-form, .auth-form, .signup-form, .registration-form, .password-reset-form'
    )
  ) {
    return true;
  }

  const name = (target.name || '').toLowerCase();
  const id = (target.id || '').toLowerCase();
  const placeholder = (target.placeholder || '').toLowerCase();
  const ariaLabel = (target.getAttribute('aria-label') || '').toLowerCase();
  const autocomplete = (target.autocomplete || '').toLowerCase();

  const combined = `${name} ${id} ${placeholder} ${ariaLabel} ${autocomplete}`;

  if (
    combined.includes('password') ||
    combined.includes('email') ||
    combined.includes('phone') ||
    combined.includes('mobile') ||
    combined.includes('voter id') ||
    combined.includes('voterid') ||
    combined.includes('voter-id') ||
    combined.includes('vtr-') ||
    combined.includes('username') ||
    combined.includes('user name') ||
    combined.includes('security pin') ||
    combined.includes('secret') ||
    combined.includes('pin') ||
    combined.includes('token') ||
    combined.includes('code') ||
    combined.includes('api key') ||
    combined.includes('apikey') ||
    combined.includes('supabase') ||
    combined.includes('connection string') ||
    combined.includes('url') ||
    combined.includes('link')
  ) {
    return true;
  }

  return false;
}

/**
 * Converts a string value to string without forcing uppercase, preserving user input.
 */
export function toUpper(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value;
}

/**
 * Sanitizes object records while strictly preserving original case and format for all fields.
 * Disables automatic uppercase conversion across the system.
 */
export function sanitizePayloadUppercase<T>(data: T): T {
  if (!data || typeof data !== 'object') {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map((item) => sanitizePayloadUppercase(item)) as unknown as T;
  }

  const sanitized: Record<string, any> = {};

  for (const [key, value] of Object.entries(data as Record<string, any>)) {
    if (value === null || value === undefined) {
      sanitized[key] = value;
    } else if (typeof value === 'object' && !Array.isArray(value)) {
      sanitized[key] = sanitizePayloadUppercase(value);
    } else if (Array.isArray(value)) {
      sanitized[key] = value.map((item) => {
        if (typeof item === 'object' && item !== null) {
          return sanitizePayloadUppercase(item);
        }
        return item;
      });
    } else {
      // Store user-entered value exactly as entered
      sanitized[key] = value;
    }
  }

  return sanitized as T;
}

