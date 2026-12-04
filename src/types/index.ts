export type UserRole = 'admin' | 'staff' | 'voter' | 'guest' | null;

export interface AuthSession {
  role: UserRole;
  user: Admin | Staff | Voter | null;
}

export interface Election {
  id: string;
  title: string;
  organization: string;
  description: string;
  startDate: string;
  endDate: string;
  voterRegistrationStartDate?: string;
  voterRegistrationEndDate?: string;
  voterRegistrationProcess?: 'with_biometrics' | 'without_biometrics';
  status: 'draft' | 'active' | 'paused' | 'closed' | 'upcoming';
  allowPublicResults: boolean;
  showResultsAfterCloseOnly: boolean;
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
  voterRegistrationStatus?:
    | 'automatically_registered'
    | 'already_registered'
    | 'incomplete'
    | 'failed'
    | 'pending_candidate_approval'
    | 'not_eligible'
    | string;
  voterRegistrationSource?: string;
  linkedVoterId?: string;
  linkedVoterRecordId?: string;
  voterRegistrationMissingFields?: string[];
  voterRegistrationError?: string;
  voterRegisteredAt?: string;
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
  pin: string;
  pinHash?: string;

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

  status: 'active' | 'registered' | 'disabled' | 'suspended';
  loginAttempts?: number;
  isLocked?: boolean;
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
