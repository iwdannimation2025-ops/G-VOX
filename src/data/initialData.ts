import { Election, Admin, Staff, Position, Candidate, Voter, AuditLog } from '../types';

export const INITIAL_ELECTION: Election = {
  id: 'elec-default',
  title: 'OFFICIAL ELECTION PORTAL',
  organization: 'G-VOX APPLICATION',
  description: 'G-VOX — EVERY VOICE. ONE FUTURE. OFFICIAL DEMOCRATIC ELECTRONIC BALLOT PORTAL',
  startDate: new Date().toISOString(),
  endDate: new Date(Date.now() + 3600000 * 24 * 7).toISOString(),
  voterRegistrationStartDate: new Date().toISOString(),
  voterRegistrationEndDate: new Date(Date.now() + 3600000 * 24 * 5).toISOString(),
  voterRegistrationProcess: 'with_biometrics',
  status: 'active',
  allowPublicResults: true,
  showResultsAfterCloseOnly: false,
  logoUrl: '',
  heroImageUrl: '/voting_people_background.jpg',
  imageUrl: '/voting_people_background.jpg',
  heroImageBrightness: 130,
  heroImageOpacity: 45,
  themeColor: '#F36B14',
  ballotInstructions: 'PLEASE CAREFULLY REVIEW ALL CANDIDATES AND CAST YOUR VOTE. YOU MAY SELECT ONLY ONE CANDIDATE FOR EACH POSITION. ALL POSITIONS MUST BE VOTED FOR BEFORE SUBMITTING YOUR BALLOT. ONCE SUBMITTED, YOUR VOTE CANNOT BE CHANGED.',
  enforceOnePersonOneVote: true,
  restrictVoterLogin: true,
  enablePinVerification: true,
  maxLoginAttempts: 3,
  isWorkClosed: false,
};

export const EMPTY_UNCONFIGURED_ELECTION: Election = {
  id: '',
  title: 'No Election Configured',
  organization: 'G-VOX Electoral Platform',
  description: 'No active election is currently configured. Use Election Management to start a new election.',
  startDate: '',
  endDate: '',
  voterRegistrationStartDate: '',
  voterRegistrationEndDate: '',
  timeZone: 'Africa/Lagos',
  voterRegistrationProcess: 'with_biometrics',
  votingAuthMode: 'registered_voters',
  status: 'draft',
  allowPublicResults: true,
  showResultsAfterCloseOnly: false,
  allowLiveSituationRoomResults: true,
  logoUrl: '',
  heroImageUrl: '/voting_people_background.jpg',
  imageUrl: '/voting_people_background.jpg',
  heroImageBrightness: 130,
  heroImageOpacity: 45,
  themeColor: '#FF6900',
  ballotInstructions:
    'PLEASE CAREFULLY REVIEW ALL CANDIDATES AND CAST YOUR VOTE. YOU MAY SELECT ONLY ONE CANDIDATE FOR EACH POSITION. ALL POSITIONS MUST BE VOTED FOR BEFORE SUBMITTING YOUR BALLOT. ONCE SUBMITTED, YOUR VOTE CANNOT BE CHANGED.',
  enforceOnePersonOneVote: true,
  restrictVoterLogin: true,
  enablePinVerification: true,
  maxLoginAttempts: 3,
  isWorkClosed: false,
};

export const INITIAL_ADMINS: Admin[] = [];

export const INITIAL_STAFF: Staff[] = [];

export const INITIAL_POSITIONS: Position[] = [];

export const INITIAL_CANDIDATES: Candidate[] = [];

export const INITIAL_VOTERS: Voter[] = [];

export const INITIAL_AUDIT_LOGS: AuditLog[] = [];
