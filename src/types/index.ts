export type UserRole = 'admin' | 'staff' | 'voter' | 'team_lead' | 'guest' | null;

export type VotingAuthMode =
  | 'registered_voters'
  | 'scratch_card_only'
  | 'scratch_card_phone'
  | 'scratch_card';

export type CredentialType =
  | 'OTP'
  | 'VOTING_PIN'
  | 'SCRATCH_CARD'
  | 'DELEGATE_ACCESS_CODE'
  | 'SCRATCH_CARD_ONLY'
  | 'PHONE_LINKED_SCRATCH_CARD'
  | 'REGISTRATION_INVITATION'
  | 'NORMAL_VOTER_LOGIN';

export interface AuthSession {
  role: UserRole;
  user: Admin | Staff | Voter | ElectoralTeamLead | null;
  sessionId?: string;
  token?: string;
  loginTime?: string;
  lastActive?: number;
}

export interface Election {
  id: string;
  title: string;
  organization: string;
  electionType?: string;
  description: string;
  startDate: string;
  endDate: string;
  voterRegistrationStartDate?: string;
  voterRegistrationEndDate?: string;
  timeZone?: string;
  candidateRegistrationRule?: string;
  voterRegistrationProcess?: 'with_biometrics' | 'without_biometrics';
  votingAuthMode?: VotingAuthMode;
  superAdminOverride?: boolean;
  overrideReason?: string;
  lastModeOverrideBy?: string;
  lastModeOverrideAt?: string;
  lastModeOverrideReason?: string;
  status: 'draft' | 'active' | 'paused' | 'closed' | 'upcoming' | 'completed';
  allowPublicResults: boolean;
  showResultsAfterCloseOnly: boolean;
  allowLiveSituationRoomResults?: boolean;
  logoUrl?: string;
  heroImageUrl?: string;
  imageUrl?: string;
  bannerUrl?: string;
  heroImageBrightness?: number;
  heroImageOpacity?: number;
  themeColor?: string;
  ballotInstructions?: string;
  enforceOnePersonOneVote?: boolean;
  restrictVoterLogin?: boolean;
  enablePinVerification?: boolean;
  maxLoginAttempts?: number;
  preventMultipleVotingStrict?: boolean;
  isWorkClosed?: boolean;
  updatedAt?: string;
  _id?: string;
  electionTitle?: string;
}

export interface Admin {
  id: string;
  username: string;
  name: string;
  email: string;
  department?: string;
  role: 'super_admin' | 'admin' | 'observer';
  status: 'active' | 'disabled';
  createdAt: string;
  lastLogin?: string;
  avatarUrl?: string;
  password?: string;
  phone?: string;
}

export interface Staff {
  id: string;
  staffId: string;
  name: string;
  username?: string;
  email?: string;
  phone?: string;
  department: string;
  role: 'officer' | 'verifier' | 'supervisor';
  status: 'active' | 'disabled';
  createdAt: string;
  registeredCount: number;
  assignedPollingUnit?: string;
  avatarUrl?: string;
  password?: string;
}

export interface Position {
  id: string;
  title: string;
  description: string;
  maxSelections?: number;
  displayOrder: number;
  order?: number;
  electionId?: string;
  status?: string;
  createdAt?: string;
  position_name?: string;
}

export interface Candidate {
  id: string;
  name: string;
  positionId: string;
  positionTitle?: string;
  party: string;
  manifesto: string;
  bio?: string;
  photoUrl: string;
  votesCount?: number;
  voteCount?: number;
  candidateNumber?: string | number;
  status?: string;
  approvalStatus?: string;
  email?: string;
  phone?: string;
  electionId?: string;
  deleted?: boolean;
  disqualified?: boolean;
  createdAt?: string;
  registrationDate?: string;
  gender?: string;
  dateOfBirth?: string;
  constituency?: string;
  department?: string;
  address?: string;
  candidateAutomationMode?: VotingAuthMode | string;
  voterRegistrationStatus?:
    | 'automatically_registered'
    | 'already_registered'
    | 'incomplete'
    | 'failed'
    | 'pending_candidate_approval'
    | 'not_eligible'
    | 'not_required_scratch_card'
    | string;
  voterRegistrationSource?: string;
  linkedVoterId?: string;
  linkedVoterRecordId?: string;
  voterRegistrationMissingFields?: string[];
  voterRegistrationError?: string;
  voterRegisteredAt?: string;
  voterCardGenerated?: boolean;
  voterCardGeneratedAt?: string;
  voterCardNumber?: string;
  voterCardStatus?: 'generated' | 'pending' | 'failed' | 'not_applicable' | string;
  candidateDelegateStatus?: 'delegate_created' | 'already_delegate' | 'incomplete' | 'failed' | 'pending_candidate_approval' | 'not_eligible' | 'not_applicable' | string;
  linkedDelegateAllocationId?: string;
  linkedScratchCardId?: string;
  linkedDelegateMaskedSerial?: string;
  linkedDelegatePhone?: string;
  delegateRegisteredAt?: string;
  full_name?: string;
  position_id?: string;
  photo_url?: string;
  candidate_number?: string | number;
  approval_status?: string;
}

export interface Voter {
  id: string;
  voterId: string;
  fullName?: string;
  name: string;
  voterPassportPhoto?: string;
  registrationDate?: string | Date;
  registrationOfficer?: string;
  gender?: string;
  dateOfBirth?: string | Date;
  phoneNumber?: string;
  phone: string;
  email: string;
  address?: string;
  department?: string;
  passportPhoto?: string;
  photo?: string;
  photoThumbnail?: string;
  cameraDeviceUsed?: string; // Built-in Webcam, Mobile Front/Back Camera, External USB Camera
  cameraType?: string;

  voterPin?: string;
  pin?: string;
  pinHash?: string;
  pinMasked?: string;
  hasPinConfigured?: boolean;

  credentialsActive?: boolean;
  credentialStatus?: 'inactive' | 'active' | 'used' | 'disabled';
  credentialGeneratedAt?: string;
  credentialActivatedAt?: string | null;

  registrationSmsStatus?: 'pending' | 'submitted' | 'sent' | 'delivered' | 'failed' | 'rejected';
  registrationSmsLogId?: string;
  registrationSmsProviderMessageId?: string;
  registrationSmsAttempts?: number;
  registrationSmsError?: string | null;
  registrationSmsSentAt?: string;
  registrationSmsDeliveredAt?: string;

  lastAuthenticationMethod?: string; // 'pin'
  lastVerificationTime?: string | Date;
  verificationAttempts?: number;
  lastVerificationMethod?: string;

  hasVoted: boolean;
  votedAt?: string | Date;
  votedReceiptId?: string;
  votingStatus?: 'Not Voted' | 'Voted' | 'In Progress';
  voting_status?: 'not_voted' | 'voted' | 'in_progress';

  registeredAt: string;
  registeredByStaffId?: string;
  registeredByStaffName?: string;
  electionId?: string;
  constituency?: string;
  registrationSource?: string;
  registration_source?: string;
  linkedCandidateId?: string;
  linkedCandidateName?: string;
  isCandidateVoter?: boolean;

  status: 'active' | 'registered' | 'disabled' | 'suspended' | 'pending_approval';
  loginAttempts?: number;
  isLocked?: boolean;
  authType?: 'registered_voter' | 'scratch_card';
  credentialType?: CredentialType;
  registrationReceiptRef?: string;
  scratchCardId?: string;
  maskedSerial?: string;
  metadata?: Record<string, any>;
  voter_id?: string;
}

export interface Vote {
  id: string;
  voterId: string;
  electionId: string;
  positionId: string;
  candidateId: string;
  aspirantId?: string;
  voteTime?: string;
  timestamp: string;
  receiptId: string;
  positionTitle?: string;
  candidateName?: string;
}

export interface AuditLog {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  details: string;
  voterId?: string;
  authMethod?: 'face' | 'fingerprint' | 'pin' | string;
  loginTime?: string;
  deviceInfo?: string;
  verificationResult?: 'success' | 'failed' | 'locked' | string;
  votingTime?: string;
  ipAddress?: string;
  timestamp: string;
  type: 'auth' | 'voter' | 'candidate' | 'vote' | 'election' | 'staff';
}

export interface BiometricLog {
  id?: string;
  _id?: string;
  voterId: string;
  action: string; // e.g., 'ENROLLMENT', 'VERIFICATION', 'LIVENESS_CHECK', 'MATCH_SUCCESS', 'MATCH_FAILED'
  method: string; // e.g., 'face', 'fingerprint', 'pin', 'dual_biometric'
  deviceName: string; // e.g., 'Built-in Webcam', 'DigitalPersona U.are.U 4500', etc.
  status: string; // e.g., 'success', 'failed', 'locked'
  ipAddress: string;
  timestamp: string | Date;
}

export interface CheckoutRecord {
  id: string;
  receiptId: string;
  voterId: string;
  voterName?: string;
  electionId: string;
  electionTitle?: string;
  selections: Record<string, string>; // positionId -> candidateId
  positionsCount: number;
  timestamp: string;
  status: 'confirmed' | 'synced' | 'pending';
  ipAddress?: string;
  deviceType?: string;
}


export interface DatabaseStatus {
  connected: boolean;
  configured: boolean;
  message: string;
  dbName: string;
  collections?: string[];
  counts?: {
    elections?: number;
    candidates?: number;
    positions?: number;
    voters?: number;
    votes?: number;
    checkouts?: number;
    admins?: number;
    staff?: number;
    auditLogs?: number;
    heroBanners?: number;
  };
  lastSync?: string | null;
  loading?: boolean;
}

export interface HeroBanner {
  id: string;
  title?: string;
  description?: string;
  imageUrl: string;
  imageMimeType?: string;
  imageSizeBytes?: number;
  buttonLabel?: string;
  buttonDestination?: string;
  displayDurationSeconds: number;
  displayOrder: number;
  isActive: boolean;
  startAt?: string | null;
  expiresAt?: string | null;
  overlayStrength?: 'soft' | 'medium' | 'rich';
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface SystemStats {
  totalVoters: number;
  totalVotesCast: number;
  turnoutPercentage: number;
  totalCandidates: number;
  totalPositions: number;
  activeElection: Election;
  totalCheckouts?: number;
  votersWithPhoto?: number;
  totalEligibleVoters?: number;
}

// ============================================================================
// COMMUNITY DELEGATE SELF-REGISTRATION TYPES
// ============================================================================

export interface RegistrationSettings {
  id: string;
  staffRegistrationEnabled: boolean;
  communityDelegateRegistrationEnabled: boolean;
  teamLeadCodeExpiryHours: number;
  delegateCodeExpiryHours: number;
  requireOtpVerification: boolean;
  otpExpiryMinutes: number;
  requireAdminApprovalForSelfRegisteredVoters: boolean;
  maxDelegatesPerSubmission: number;
  smsBatchSize: number;
  smsBatchRatePerSecond: number;
  smsProviderConfigured?: boolean;
  smsProviderName?: string;
  smsSenderId?: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface ElectoralTeamLead {
  id: string;
  fullName: string;
  name?: string;
  phone: string;
  normalizedPhone: string;
  community: string;
  electionId: string;
  electionTitle?: string;
  status: 'active' | 'suspended' | 'revoked';
  role?: 'team_lead';
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  lastLoginAt?: string;
  latestAccessCodeMasked?: string;
  latestAccessCodeExpiresAt?: string;
  latestAccessCodeStatus?: 'unused' | 'used' | 'expired' | 'revoked' | 'none';
  latestAccessCodeSmsStatus?: 'queued' | 'sent' | 'delivered' | 'failed' | 'not_sent';
  submissionCount?: number;
  submittedDelegatesCount?: number;
}

export interface TeamLeadAccessCodeMeta {
  id: string;
  teamLeadId: string;
  electionId: string;
  maskedPrefix: string;
  isUsed: boolean;
  usedAt?: string;
  isRevoked: boolean;
  revokedAt?: string;
  expiresAt: string;
  createdAt: string;
  createdBy: string;
  smsDeliveryStatus?: string;
}

export interface DelegateSubmission {
  id: string;
  submissionReference: string;
  teamLeadId: string;
  teamLeadName: string;
  teamLeadPhone: string;
  community: string;
  electionId: string;
  electionTitle: string;
  targetQuantity: number;
  submittedCount: number;
  validCount: number;
  duplicateCount: number;
  invalidCount: number;
  status: 'draft' | 'pending_review' | 'approved' | 'partially_approved' | 'rejected';
  rejectionReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  submittedAt?: string;
  createdAt: string;
  updatedAt: string;
  approvedCount?: number;
  rejectedCount?: number;
  pendingCount?: number;
  codesGeneratedCount?: number;
  registeredCount?: number;
  latestBatchId?: string;
}

export type DelegateApprovalStatus = 'draft' | 'pending' | 'approved' | 'rejected';
export type DelegateCodeStatus = 'not_generated' | 'generated' | 'sent' | 'used' | 'expired' | 'revoked';
export type DelegateSmsStatus = 'not_sent' | 'queued' | 'sent' | 'delivered' | 'failed' | 'pending_retry';
export type DelegateRegistrationStatus = 'pending_submission' | 'awaiting_approval' | 'pending_registration' | 'registered' | 'rejected' | 'expired';

export interface CommunityDelegate {
  id: string;
  submissionId: string;
  submissionReference: string;
  teamLeadId: string;
  teamLeadName: string;
  community: string;
  electionId: string;
  electionTitle: string;
  serialNumber: number;
  fullName: string;
  phone: string;
  normalizedPhone: string;
  email?: string;
  department?: string;
  approvalStatus: DelegateApprovalStatus;
  rejectionReason?: string;
  codeId?: string;
  codeMaskedPrefix?: string;
  codeStatus: DelegateCodeStatus;
  codeExpiresAt?: string;
  smsStatus: DelegateSmsStatus;
  smsError?: string;
  registrationStatus: DelegateRegistrationStatus;
  linkedVoterId?: string;
  linkedVoterRecordId?: string;
  registeredAt?: string;
  validationStatus?: 'valid' | 'duplicate_in_list' | 'duplicate_voter' | 'duplicate_other_team_lead' | 'invalid';
  validationMessage?: string;
  createdAt: string;
  updatedAt: string;
  editedBy?: string;
  editedAt?: string;
}

export interface DelegateRegistrationCodeMeta {
  id: string;
  delegateId: string;
  submissionId: string;
  teamLeadId: string;
  electionId: string;
  normalizedPhone: string;
  maskedPrefix: string;
  isUsed: boolean;
  usedAt?: string;
  isRevoked: boolean;
  revokedAt?: string;
  revokedBy?: string;
  expiresAt: string;
  createdAt: string;
  createdBy: string;
}

export interface SmsDispatchBatch {
  id: string;
  submissionId?: string;
  submissionReference?: string;
  electionId: string;
  electionTitle: string;
  totalRecipients: number;
  queuedCount: number;
  sentCount: number;
  deliveredCount: number;
  failedCount: number;
  pendingRetryCount: number;
  status: 'queued' | 'processing' | 'completed' | 'completed_with_errors' | 'failed';
  provider: string;
  initiatedBy: string;
  startedAt: string;
  completedAt?: string;
  updatedAt: string;
}

export interface SmsDeliveryLog {
  id: string;
  batchId?: string;
  delegateId?: string;
  teamLeadId?: string;
  submissionId?: string;
  electionId: string;
  recipientName: string;
  recipientPhone: string;
  messageType: 'team_lead_access_code' | 'delegate_registration_invite' | 'delegate_otp';
  status: 'queued' | 'sent' | 'delivered' | 'failed' | 'pending_retry';
  provider: string;
  providerMessageId?: string;
  errorMessage?: string;
  attempts: number;
  sentAt?: string;
  deliveredAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RegistrationAuditLog {
  id: string;
  actorName: string;
  actorRole: 'Admin' | 'Super Admin' | 'Team Lead' | 'Delegate' | 'System';
  actorId?: string;
  action: string;
  entityType: 'settings' | 'team_lead' | 'submission' | 'delegate' | 'code' | 'sms_batch' | 'voter_registration';
  entityId?: string;
  details: string;
  beforeValue?: any;
  afterValue?: any;
  ipAddress?: string;
  timestamp: string;
}

export interface DelegateMonitoringAnalytics {
  totalSubmitted: number;
  approved: number;
  rejected: number;
  pendingReview: number;
  codesGenerated: number;
  smsSent: number;
  smsDelivered: number;
  smsFailed: number;
  smsPending: number;
  registeredVoters: number;
  pendingRegistrations: number;
  expiredCodes: number;
  unusedCodes: number;
  revokedCodes: number;
  rates: {
    approvalRate: number;
    smsDeliveryRate: number;
    registrationConversionRate: number;
  };
}

// =============================================================================
// SMS NOTIFICATION CENTRE & BULK VOTER MESSAGING TYPES
// =============================================================================

export type SmsSenderIdStatus = 'not_configured' | 'pending_approval' | 'approved' | 'rejected';

export type SmsCampaignMessageStatus =
  | 'queued'
  | 'submitted'
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'rejected'
  | 'expired';

export type SmsSelectionMode =
  | 'all_eligible'
  | 'constituency'
  | 'ward'
  | 'individual'
  | 'filtered'
  | 'imported';

export interface SmsShortLinkRecord {
  id: string;
  slug: string;
  targetPath: string;
  shortUrl: string;
  label?: string;
  createdBy?: string;
  createdAt: string;
}

export interface SmsProviderConfig {
  id: string;
  provider: 'smslive247' | 'termii' | 'sandbox' | 'twilio' | 'africastalking' | 'webhook';
  providerDisplayName?: string;
  providerMode: 'live' | 'sandbox';
  apiConfigured: boolean;
  apiKeyMasked?: string;
  connectionStatus?: 'connected' | 'disconnected' | 'invalid_credentials' | 'not_configured';
  connectionError?: string;
  lastSuccessfulConnectionAt?: string;
  baseUrl: string;
  senderId: string;
  senderIdStatus: SmsSenderIdStatus;
  senderIdCompany?: string;
  senderIdUseCase?: string;
  defaultChannel: 'generic' | 'dnd';
  pricePerSegment: number | null;
  currency: string;
  batchSize: number;
  rateLimitPerSecond: number;
  allowDuplicatePhones: boolean;
  requireSuperAdminForExport: boolean;
  providerUseCaseApproved: boolean;
  officialSiteLink?: string;
  defaultSiteLink?: string;
  shortLinks?: SmsShortLinkRecord[];
  updatedBy?: string;
  updatedAt: string;
}

export interface SmsProviderBalance {
  supported: boolean;
  available: boolean;
  balance: number | null;
  currency: string;
  accountId?: string;
  accountName?: string;
  accountEmail?: string;
  accountStatus?: number | string;
  connectionStatus?: 'connected' | 'disconnected' | 'invalid_credentials' | 'not_configured';
  lastSuccessfulConnectionAt?: string;
  error?: string;
  checkedAt?: string;
}

export interface SmsSegmentSummary {
  encoding: 'GSM-7' | 'UCS-2';
  providerType: 'plain' | 'unicode';
  characterCount: number;
  septetOrUnitCount: number;
  maxCharsFirstSegment: number;
  maxCharsMultiSegment: number;
  segmentsPerRecipient: number;
  isMultiSegment: boolean;
  nonGsmCharacters: string[];
}

export interface SmsDirectoryVoterItem {
  id: string;
  voterId: string;
  registrationNumber?: string;
  fullName: string;
  rawPhone: string;
  normalizedPhone: string; // Provider format e.g. 2348012345678
  e164Phone: string; // e.g. +2348012345678
  constituency: string;
  ward: string;
  electionId: string;
  status: string;
  hasVoted: boolean;
  eligible: boolean;
  exclusionReason?:
    | 'invalid_phone'
    | 'duplicate_phone'
    | 'opted_out'
    | 'wrong_election'
    | 'inactive_status'
    | null;
  smsOptOut: boolean;
  administrativeSmsConsent: boolean;
  dndActive?: boolean;
}

export interface SmsDirectoryResponse {
  success: boolean;
  electionId: string;
  electionTitle: string;
  totalVoterRecords: number;
  totalValidPhones: number;
  totalInvalidPhones: number;
  totalDuplicatePhones: number;
  totalOptedOut: number;
  totalInactiveExcluded: number;
  totalExcluded: number;
  finalEligibleCount: number;
  commaSeparatedNumbers: string;
  eligibleVoters: SmsDirectoryVoterItem[];
  excludedVoters: SmsDirectoryVoterItem[];
  constituencies: string[];
  wards: string[];
}

export interface SmsCampaign {
  id: string;
  idempotencyKey: string;
  campaignName: string;
  electionId: string;
  electionTitle: string;
  templateId?: string;
  senderId: string;
  channel: 'generic' | 'dnd';
  messageContent: string;
  encoding: 'GSM-7' | 'UCS-2';
  characterCount: number;
  segmentsPerRecipient: number;
  recipientCount: number;
  totalBillableSegments: number;
  unitPricePerSegment: number | null;
  estimatedCost: number | null;
  actualCost: number | null;
  currency: string;
  selectionCriteria: SmsSelectionMode;
  selectionSummary: string;
  status: 'queued' | 'processing' | 'completed' | 'completed_with_errors' | 'failed';
  queuedCount: number;
  submittedCount: number;
  sentCount: number;
  deliveredCount: number;
  failedCount: number;
  rejectedCount: number;
  expiredCount: number;
  provider: string;
  sandboxMode: boolean;
  initiatedById: string;
  initiatedByName: string;
  initiatedByRole: string;
  confirmedAt: string;
  startedAt: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SmsCampaignMessageRecord {
  id: string;
  campaignId: string;
  internalReference: string;
  providerMessageId?: string;
  electionId: string;
  voterId?: string;
  voterRecordId?: string;
  voterName: string;
  constituency?: string;
  ward?: string;
  recipientPhone: string;
  segments: number;
  cost?: number | null;
  status: SmsCampaignMessageStatus;
  provider: string;
  providerStatusRaw?: string;
  errorMessage?: string;
  attempts: number;
  submittedAt?: string;
  sentAt?: string;
  deliveredAt?: string;
  failedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SmsDeliveryReportRecord {
  id: string;
  campaignId?: string;
  messageRecordId?: string;
  providerMessageId?: string;
  internalReference?: string;
  receiver: string;
  rawStatus: string;
  mappedStatus: SmsCampaignMessageStatus;
  cost?: number | null;
  channel?: string;
  verifiedSignature: boolean;
  receivedAt: string;
}

export interface VoterCommunicationPreference {
  id: string;
  voterId: string;
  voterRecordId: string;
  normalizedPhone: string;
  smsOptOut: boolean;
  administrativeSmsConsent: boolean;
  dndStatus: boolean;
  optOutReason?: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface SmsCentreAuditLog {
  id: string;
  actorId?: string;
  actorName: string;
  actorRole: string;
  action: string;
  electionId?: string;
  campaignId?: string;
  details: string;
  metadata?: Record<string, any>;
  ipAddress?: string;
  timestamp: string;
}

export interface SmsAdminTemplate {
  id: string;
  category: string;
  title: string;
  subject: string;
  body: string;
}

export interface SmsTransactionRecord {
  id: string;
  recipientPhone: string;
  recipientName?: string;
  messageReferenceId: string;
  providerBatchId?: string | number;
  messageCategory: string;
  timestamp: string;
  providerResponse: string;
  deliveryStatus: 'pending' | 'submitted' | 'delivered' | 'failed' | 'rejected';
  errorDescription?: string;
  provider?: string;
}

export interface SmsCentreOverview {
  totalRegisteredVoters: number;
  eligibleSmsRecipients: number;
  optedOutCount: number;
  invalidPhoneCount: number;
  messagesTotalSent: number;
  messagesSubmitted: number;
  messagesSent: number;
  messagesDelivered: number;
  messagesFailed: number;
  messagesRejected: number;
  messagesPending: number;
  totalBillableSegments: number;
  estimatedExpenditure: number;
  actualExpenditure: number;
  currency: string;
  balance: SmsProviderBalance;
  config: SmsProviderConfig;
  recentCampaigns: SmsCampaign[];
  recentAuditLogs: SmsCentreAuditLog[];
  recentDeliveryReports: SmsDeliveryReportRecord[];
  recentTransactions: SmsTransactionRecord[];
}

// =============================================================================
// SCRATCH CARD VOTING AUTHENTICATION TYPES
// =============================================================================

export type ScratchCardStatus = 'PENDING_APPROVAL' | 'UNUSED' | 'USED' | 'REVOKED';

export interface ScratchCardBatch {
  id: string;
  electionId: string;
  electionTitle: string;
  batchName: string;
  description?: string;
  totalRequested: number;
  totalGenerated: number;
  pendingApprovalCount?: number;
  unusedCount?: number;
  usedCount?: number;
  revokedCount?: number;
  createdBy: string;
  createdById?: string;
  createdAt: string;
  sourceType?: 'admin_direct' | 'team_lead_allocation';
  requestId?: string;
  teamLeadId?: string;
}

export interface ScratchCardRecord {
  id: string;
  electionId: string;
  batchId: string;
  maskedSerial: string;
  status: ScratchCardStatus;
  credentialType?: CredentialType;
  createdAt: string;
  activatedAt?: string | null;
  usedAt?: string | null;
  revokedAt?: string | null;
  revokedBy?: string | null;
  revokeReason?: string | null;
  requestId?: string;
  allocationId?: string;
  teamLeadId?: string;
  teamLeadName?: string;
  assignedDelegateName?: string;
  assignedPhone?: string;
  normalizedPhone?: string;
}

export interface GeneratedScratchCardPrintable {
  id: string;
  serialNumber: string;
  maskedSerial: string;
  batchId: string;
  electionId: string;
  status: ScratchCardStatus;
  credentialType?: CredentialType;
  createdAt: string;
  delegateName?: string;
  phone?: string;
  smsStatus?: string;
}

export interface ScratchCardSummary {
  electionId: string;
  totalBatches: number;
  totalRequested: number;
  totalGenerated: number;
  pendingApprovalCount?: number;
  unusedCount: number;
  usedCount: number;
  revokedCount: number;
  latestGeneratedAt?: string | null;
}

// =============================================================================
// TEAM LEAD SCRATCH CARD ALLOCATION & DISTRIBUTION TYPES
// =============================================================================

export type TeamLeadScratchCardRequestStatus =
  | 'PENDING_ADMIN_APPROVAL'
  | 'PARTIALLY_APPROVED'
  | 'APPROVED'
  | 'APPROVED_PENDING_SMS'
  | 'REJECTED'
  | 'SMS_DISTRIBUTION_COMPLETED';

export type ScratchCardSmsDeliveryStatus =
  | 'not_sent'
  | 'pending'
  | 'queued'
  | 'submitted'
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'rejected'
  | 'retrying';

export interface TeamLeadScratchCardRequest {
  id: string;
  requestReference: string;
  electionId: string;
  electionTitle: string;
  teamLeadId: string;
  teamLeadName: string;
  teamLeadPhone: string;
  community: string;
  requestedQuantity: number;
  totalGenerated: number;
  allowDuplicatePhonesException?: boolean;
  status: TeamLeadScratchCardRequestStatus;
  distributionStatus?: 'not_approved' | 'pending_sms' | 'in_progress' | 'completed';
  submittedAt: string;
  approvedAt?: string | null;
  approvedBy?: string | null;
  rejectedAt?: string | null;
  rejectedBy?: string | null;
  rejectionReason?: string | null;
  distributionCompletedAt?: string | null;
  distributionStartedAt?: string | null;
  lastDistributionBy?: string | null;
  totalSmsCost?: number;
  batchId?: string;
  updatedAt: string;
  stats?: {
    totalDelegates: number;
    pendingApprovalCards: number;
    unusedCards: number;
    usedCards: number;
    revokedCards: number;
    smsNotSent: number;
    smsPending: number;
    smsSent: number;
    smsDelivered: number;
    smsFailed: number;
    totalSmsCost: number;
  };
}

export interface DelegateScratchCardAllocation {
  id: string;
  requestId: string;
  electionId: string;
  teamLeadId: string;
  serialOrder: number;
  delegateName: string;
  phone: string;
  normalizedPhone: string;
  approvalStatus?: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string | null;
  cardStatus?: ScratchCardStatus;
  credentialType?: CredentialType;
  cardId?: string; // Stripped on Team Lead API responses
  smsStatus: ScratchCardSmsDeliveryStatus;
  smsAttempts: number;
  lastSmsSentAt?: string | null;
  lastSmsDeliveredAt?: string | null;
  lastSmsError?: string | null;
  smsCost?: number;
  editedBy?: string | null;
  editedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScratchCardSmsLog {
  id: string;
  cardId: string;
  allocationId: string;
  requestId: string;
  electionId: string;
  recipientName: string;
  recipientPhone: string;
  provider: string;
  providerMessageId?: string | null;
  providerBatchId?: string | number | null;
  submissionStatus: 'submitted' | 'failed';
  deliveryStatus: ScratchCardSmsDeliveryStatus;
  charged?: number | null;
  sentAt: string;
  deliveryConfirmedAt?: string | null;
  errorDescription?: string | null;
  providerResponseRaw?: string | null;
  retryHistory: Array<{
    attempt: number;
    timestamp: string;
    status: string;
    providerMessageId?: string | null;
    error?: string | null;
  }>;
  updatedAt: string;
}

export interface ScratchCardAllocationReportSummary {
  electionId: string;
  totalGenerated: number;
  totalAllocatedToDelegates: number;
  approvedAllocations: number;
  pendingRequestsCount: number;
  approvedRequestsCount: number;
  rejectedRequestsCount: number;
  completedDistributionsCount: number;
  distributedViaSmsCount: number;
  deliveredSmsCount: number;
  failedSmsCount: number;
  pendingDlrSmsCount: number;
  unusedCardsCount: number;
  usedCardsCount: number;
  revokedCardsCount: number;
  pendingApprovalCardsCount: number;
  totalSmsCost: number;
}

export interface CredentialManagementLedgerItem {
  id: string;
  recordKind: 'scratch_card_delegate' | 'registration_invitation' | 'bulk_scratch_card' | 'office_voter';
  credentialType: CredentialType;
  electionId: string;
  electionTitle: string;
  teamLeadId?: string;
  teamLeadName?: string;
  delegateName: string;
  phone: string;
  email?: string;
  department?: string;
  requestReference: string;
  approvalStatus: string;
  credentialStatus: string;
  smsStatus: string;
  registrationStatus: string;
  linkedVoterId?: string;
  maskedSerial?: string;
  registeredBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CredentialManagementOverview {
  metrics: {
    totalDelegatesSubmittedByTeamLeads: number;
    requestsAwaitingApproval: number;
    approvedRequests: number;
    rejectedRequests: number;
    scratchCardsGenerated: number;
    scratchCardsAwaitingDistribution: number;
    scratchCardsSent: number;
    scratchCardsUsed: number;
    registrationInvitationsGenerated: number;
    registrationInvitationsSent: number;
    registrationInvitationsUsed: number;
    votersSelfRegistered: number;
    votersRegisteredByOfficeStaff: number;
  };
  filters: {
    elections: Array<{ id: string; title: string; votingAuthMode: VotingAuthMode; status: string }>;
    teamLeads: Array<{ id: string; fullName: string; community: string }>;
  };
  records: CredentialManagementLedgerItem[];
}

export interface NewElectionResetPreview {
  affectedTables: Array<{
    tableName: string;
    label: string;
    category: string;
    recordCount: number;
    order: number;
  }>;
  preservedTables: Array<{
    tableName: string;
    label: string;
    recordCount: number;
    mandatory: boolean;
    reason: string;
  }>;
  totalRecordsToDelete: number;
  affectedTableCount: number;
  preservedTableCount: number;
  adminsPreservedCount: number;
  historicalElectionsCount: number;
  databaseConnected: boolean;
}

export interface NewElectionStartResult {
  election: Election;
  completedAt: string;
  backupId: string;
  backupCreatedAt: string;
  totalRecordsCleared: number;
  affectedTablesCount: number;
  affectedTables: Array<{ tableName: string; label: string; clearedCount: number }>;
  adminsPreservedCount: number;
  electionsPreservedCount: number;
  previousElectionsClearedCount?: number;
}

export interface ElectionDeletionPreview extends NewElectionResetPreview {
  hasConfiguredElection: boolean;
  targetElection: Election | null;
}

export interface ElectionDeletionResult {
  success: boolean;
  deletedElectionId: string;
  deletedElectionTitle: string;
  deletedAt: string;
  backupId: string;
  backupCreatedAt: string;
  totalRecordsCleared: number;
  affectedTablesCount: number;
  affectedTables: Array<{ tableName: string; label: string; clearedCount: number }>;
  adminsPreservedCount: number;
  preservedTables: Array<{ tableName: string; label: string; recordCount: number }>;
}

export interface CandidateAutomationAuditItem {
  candidateId: string;
  candidateName: string;
  positionTitle: string;
  approvalStatus: 'cleared' | 'pending' | 'rejected';
  electionId: string;
  currentVotingMode: 'registered_voters' | 'scratch_card_phone' | 'scratch_card_only';
  issueType:
    | 'WRONG_MODE_VOTER_ON_SCRATCH_ONLY'
    | 'WRONG_MODE_DELEGATE_ON_SCRATCH_ONLY'
    | 'WRONG_MODE_VOTER_ON_DELEGATE_MODE'
    | 'WRONG_MODE_DELEGATE_ON_NORMAL_MODE'
    | 'MISSING_NORMAL_VOTER_ENROLLMENT'
    | 'MISSING_VOTER_CARD_RECORD'
    | 'MISSING_DELEGATE_ENROLLMENT'
    | 'ORPHANED_OR_DUPLICATE_LINK';
  severity: 'warning' | 'critical';
  summary: string;
  linkedVoterId?: string;
  linkedScratchCardId?: string;
  linkedDelegateAllocationId?: string;
  hasCastBallotOrUsedCard: boolean;
  safeToAutoReconcile: boolean;
}

export interface CandidateAutomationAuditReport {
  electionId: string;
  electionTitle: string;
  votingAuthMode: string;
  canonicalVotingMode: 'registered_voters' | 'scratch_card_phone' | 'scratch_card_only';
  totalCandidatesChecked: number;
  mismatchCount: number;
  mismatches: CandidateAutomationAuditItem[];
}


