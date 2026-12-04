import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  UserRole,
  Election,
  Admin,
  Staff,
  Position,
  Candidate,
  Voter,
  Vote,
  CheckoutRecord,
  AuditLog,
  HeroBanner,
  SystemStats,
  DatabaseStatus,
} from '../types';
import {
  INITIAL_ELECTION,
  INITIAL_ADMINS,
  INITIAL_STAFF,
  INITIAL_POSITIONS,
  INITIAL_CANDIDATES,
  INITIAL_VOTERS,
  INITIAL_AUDIT_LOGS,
} from '../data/initialData';
import { sanitizePayloadUppercase } from '../utils/textTransform';
import { isBannerWithinSchedule } from '../utils/watTime';
import { formatNigerianPhone, isValidNigerianPhone } from '../utils/phoneUtils';
import { generateShortVoterId } from '../utils/voterIdGenerator';
import { validateCandidateRegistration } from '../utils/candidateValidation';
import {
  createPosition as createPositionApi,
  updatePosition as updatePositionApi,
  deletePosition as deletePositionApi,
  fetchPositions as fetchPositionsApi,
} from '../services/positionService';
import {
  createCandidate as createCandidateApi,
  updateCandidate as updateCandidateApi,
  deleteCandidate as deleteCandidateApi,
  fetchCandidates as fetchCandidatesApi,
} from '../services/candidateService';
import {
  createElection as createElectionApi,
  updateElection as updateElectionApi,
  deleteElection as deleteElectionApi,
  activateElection as activateElectionApi,
  resetElection as resetElectionApi,
  fetchElections as fetchElectionsApi,
  fetchActiveElection as fetchActiveElectionApi,
  wipeAllTables as wipeAllTablesApi,
} from '../services/electionService';

export interface AuthSession {
  role: UserRole;
  user: Admin | Staff | Voter | null;
  sessionId?: string;
  token?: string;
  loginTime?: string;
  lastActive?: number;
}

export interface AutoVoterRegistrationResult {
  status: NonNullable<Candidate['voterRegistrationStatus']>;
  isNewVoter: boolean;
  voter?: Voter | null;
  plainPin?: string;
  message: string;
}

export type SyncState = 'idle' | 'loading' | 'success' | 'error';

export interface CrudFeedback {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface VotingContextType {
  election: Election;
  elections: Election[];
  admins: Admin[];
  staffList: Staff[];
  positions: Position[];
  candidates: Candidate[];
  voters: Voter[];
  votes: Vote[];
  checkouts: CheckoutRecord[];
  auditLogs: AuditLog[];
  activeHeroBanners: HeroBanner[];
  allHeroBanners: HeroBanner[];
  authSession: AuthSession;
  systemStats: SystemStats;
  timeRemainingSeconds: number;
  isElectionClosed: boolean;
  isVoterRegistrationOpen: boolean;
  isWorkClosed: boolean;

  // Database & Real-Time Sync
  dbStatus: DatabaseStatus;
  syncStatus: SyncState;
  syncMessage: string;
  lastSyncTime: Date | null;
  sseConnected: boolean;
  crudFeedback: CrudFeedback | null;
  notifyCrudFeedback: (type: 'success' | 'error' | 'info', message: string) => void;
  clearCrudFeedback: () => void;
  checkDbStatus: () => Promise<void>;
  fetchFreshData: (silent?: boolean) => Promise<boolean>;
  syncWithDatabase: () => Promise<boolean>;
  
  // Auth actions
  loginPersonnel: (identifier: string, password: string) => Promise<{ success: boolean; role?: 'admin' | 'staff'; message?: string }>;
  loginAdmin: (emailOrUsername: string, pass?: string) => Promise<{ success: boolean; message?: string }>;
  loginStaff: (emailOrUsername: string, pass?: string) => Promise<{ success: boolean; message?: string }>;
  loginVoter: (voterId: string, pin: string) => Promise<{ success: boolean; message: string }>;
  logout: () => void;
  switchRoleQuick: (role: UserRole, targetId?: string) => void;

  // Management actions
  createElection: (data: Partial<Election>) => Promise<Election>;
  getElections: () => Promise<Election[]>;
  updateElection: (updated: Partial<Election>, targetId?: string) => Promise<void>;
  deleteElection: (id: string) => Promise<void>;
  activateElection: (id: string) => Promise<void>;
  resetElectionSettings: () => Promise<void>;
  startNewElection: (data: {
    title: string;
    organization: string;
    description?: string;
    startDate?: string;
    endDate?: string;
    keepStaff?: boolean;
    keepPositions?: boolean;
  }) => Promise<Election>;
  wipeAndResetAllTables: (customTitle?: string, customOrg?: string) => Promise<Election>;
  toggleWorkClosed: () => Promise<void>;
  registerAdmin: (data: {
    name: string;
    email: string;
    username?: string;
    password?: string;
    phone?: string;
    department?: string;
    role?: 'super_admin' | 'admin';
    status?: 'active' | 'disabled';
  }) => Promise<Admin>;
  updateAdmin: (id: string, updated: Partial<Admin>) => Promise<void>;
  toggleAdminStatus: (id: string, targetStatus?: 'active' | 'disabled') => Promise<void>;
  deleteAdmin: (id: string) => Promise<void>;
  registerStaff: (data: Omit<Staff, 'id' | 'registeredCount' | 'createdAt'>) => Promise<Staff>;
  updateStaff: (id: string, updated: Partial<Staff>) => Promise<void>;
  toggleStaffStatus: (id: string, targetStatus?: 'active' | 'disabled') => Promise<void>;
  deleteStaff: (id: string) => Promise<void>;
  
  registerVoter: (data: {
    voterId?: string;
    fullName?: string;
    name?: string;
    gender?: string;
    dateOfBirth?: string | Date;
    phoneNumber?: string;
    phone?: string;
    email?: string;
    address?: string;
    department?: string;
    passportPhoto?: string;
    photo?: string;
    cameraDeviceUsed?: string;
    cameraType?: string;
    voterPin?: string;
    pin?: string;
    status?: 'active' | 'registered' | 'disabled';
    registrationDate?: string;
    registeredByStaffName?: string;
  }) => Promise<{ voter: Voter; plainPin: string }>;
  batchRegisterVoters?: (voters: Array<{ name: string; email: string; phone: string; department: string; status?: 'active' | 'disabled' }>) => Promise<{ count: number; voters: Voter[] }>;
  updateVoter: (id: string, updated: Partial<Voter>) => Promise<void>;
  toggleVoterStatus: (id: string, targetStatus?: 'active' | 'disabled') => Promise<void>;
  deleteVoter: (id: string) => Promise<void>;
  regenerateVoterPin: (voterId: string) => Promise<string>;
  
  addCandidate: (
    data: Omit<Candidate, 'id' | 'votesCount'>
  ) => Promise<Candidate & { autoVoterRegistration?: AutoVoterRegistrationResult }>;
  updateCandidate: (
    id: string,
    updated: Partial<Candidate>
  ) => Promise<{ candidate: Candidate; autoVoterRegistration?: AutoVoterRegistrationResult } | void>;
  deleteCandidate: (id: string) => Promise<void>;
  refreshCandidates: () => Promise<Candidate[]>;
  completeCandidateVoterRegistration: (
    candidateId: string,
    fields: Partial<{
      fullName: string;
      email: string;
      phone: string;
      dateOfBirth: string;
      gender: string;
      constituency: string;
      address: string;
      photoUrl: string;
    }>
  ) => Promise<{
    success: boolean;
    candidate?: Candidate;
    autoVoterRegistration?: AutoVoterRegistrationResult;
    message?: string;
  }>;
  retryCandidateVoterRegistration: (candidateId: string) => Promise<{
    success: boolean;
    candidate?: Candidate;
    autoVoterRegistration?: AutoVoterRegistrationResult;
    message?: string;
  }>;

  addPosition: (title: string, description: string, displayOrder?: number) => Promise<Position>;
  updatePosition: (id: string, updated: Partial<Position>) => Promise<void>;
  deletePosition: (id: string, options?: { force?: boolean }) => Promise<{ success: boolean; message?: string }>;
  refreshPositions: () => Promise<Position[]>;
  
  castVote: (voterId: string, selections: Record<string, string>) => Promise<{ success: boolean; receiptId?: string; message?: string; checkout?: CheckoutRecord }>;
  verifyVoterPin: (voterId: string, pin: string, deviceInfo?: string) => Promise<{ success: boolean; message: string; attemptsRemaining?: number; locked?: boolean }>;
  unlockVoter: (voterId: string) => Promise<{ success: boolean; message: string }>;
  fetchAuthAuditReport: () => Promise<{ success: boolean; summary: any; records: any[] }>;
  
  addAuditLog: (action: string, details: string, actorName?: string, actorRole?: AuditLog['actorRole'], type?: AuditLog['type']) => Promise<void>;
  clearAuditLogs: () => Promise<{ success: boolean; message?: string }>;
  resetToDemoData: () => Promise<void>;

  // Hero Banner Management Actions
  refreshHeroBanners: (includeAdmin?: boolean) => Promise<void>;
  uploadHeroBannerImage: (
    imageBase64: string,
    mimeType: string
  ) => Promise<{
    success: boolean;
    imageUrl?: string;
    mimeType?: string;
    sizeBytes?: number;
    message?: string;
  }>;
  createHeroBanner: (
    payload: Partial<HeroBanner>
  ) => Promise<{ success: boolean; banner?: HeroBanner; message?: string }>;
  updateHeroBanner: (
    id: string,
    payload: Partial<HeroBanner>
  ) => Promise<{ success: boolean; banner?: HeroBanner; message?: string }>;
  reorderHeroBanners: (
    orderedIds: string[]
  ) => Promise<{ success: boolean; message?: string }>;
  toggleHeroBannerStatus: (
    id: string,
    isActive?: boolean
  ) => Promise<{ success: boolean; banner?: HeroBanner; message?: string }>;
  deleteHeroBanner: (id: string) => Promise<{ success: boolean; message?: string }>;
}

const VotingContext = createContext<VotingContextType | undefined>(undefined);

const STORAGE_KEYS = {
  AUTH: 'ivoting_active_session_v1',
};

export const VotingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [election, setElection] = useState<Election>(INITIAL_ELECTION);
  const [elections, setElections] = useState<Election[]>([]);
  const [admins, setAdmins] = useState<Admin[]>(INITIAL_ADMINS);
  const [staffList, setStaffList] = useState<Staff[]>(INITIAL_STAFF);
  const [positions, setPositions] = useState<Position[]>(INITIAL_POSITIONS);
  const [candidates, setCandidates] = useState<Candidate[]>(INITIAL_CANDIDATES);
  const [voters, setVoters] = useState<Voter[]>(INITIAL_VOTERS);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [checkouts, setCheckouts] = useState<CheckoutRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(INITIAL_AUDIT_LOGS);
  const [rawActiveHeroBanners, setRawActiveHeroBanners] = useState<HeroBanner[]>([]);
  const [allHeroBanners, setAllHeroBanners] = useState<HeroBanner[]>([]);
  const [bannerScheduleTick, setBannerScheduleTick] = useState<number>(() => Date.now());

  const [authSession, setAuthSession] = useState<AuthSession>(() => {
    // Clear legacy persistent auth keys so closing the browser/application never preserves logged-in sessions
    try {
      localStorage.removeItem('ivoting_auth_v3');
      localStorage.removeItem('ivoting_auth');
    } catch {}

    // Read only from tab/window scoped sessionStorage
    try {
      const saved = sessionStorage.getItem(STORAGE_KEYS.AUTH);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.role && parsed.role !== 'guest' && parsed.user) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Error reading active session from sessionStorage:', e);
    }
    return { role: 'guest', user: null };
  });

  const [timeRemainingSeconds, setTimeRemainingSeconds] = useState<number>(0);

  
  const [dbStatus, setDbStatus] = useState<DatabaseStatus>({
    connected: false,
    configured: false,
    message: 'Connecting to Supabase...',
    dbName: 'supabase_postgresql',
    collections: ['elections', 'candidates', 'voters', 'admins', 'staff', 'positions', 'votes', 'checkouts', 'audit_logs'],
    loading: true,
  });
  const [syncStatus, setSyncStatus] = useState<SyncState>('loading');
  const [syncMessage, setSyncMessage] = useState<string>('⏳ Loading latest database records...');
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [crudFeedback, setCrudFeedback] = useState<CrudFeedback | null>(null);
  const crudFeedbackTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const fetchSequenceRef = React.useRef<number>(0);
  const pendingMutationsRef = React.useRef<number>(0);
  const deferredRefreshRef = React.useRef<boolean>(false);
  const fetchFreshDataRef = React.useRef<((silent?: boolean) => Promise<boolean>) | null>(null);
  const refreshHeroBannersRef = React.useRef<((includeAdmin?: boolean) => Promise<void>) | null>(null);

  const beginOptimisticMutation = useCallback(() => {
    pendingMutationsRef.current += 1;
    fetchSequenceRef.current += 1;
  }, []);

  const endOptimisticMutation = useCallback((shouldRefresh = true) => {
    pendingMutationsRef.current = Math.max(0, pendingMutationsRef.current - 1);
    if (pendingMutationsRef.current === 0 && (shouldRefresh || deferredRefreshRef.current)) {
      deferredRefreshRef.current = false;
      void fetchFreshDataRef.current?.(true);
    }
  }, []);

  const clearCrudFeedback = useCallback(() => {
    if (crudFeedbackTimerRef.current) {
      clearTimeout(crudFeedbackTimerRef.current);
      crudFeedbackTimerRef.current = null;
    }
    setCrudFeedback(null);
  }, []);

  const notifyCrudFeedback = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    if (!message) return;
    if (crudFeedbackTimerRef.current) {
      clearTimeout(crudFeedbackTimerRef.current);
    }
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setCrudFeedback({ id, type, message });
    crudFeedbackTimerRef.current = setTimeout(() => {
      setCrudFeedback((curr) => (curr && curr.id === id ? null : curr));
      crudFeedbackTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (crudFeedbackTimerRef.current) {
        clearTimeout(crudFeedbackTimerRef.current);
      }
    };
  }, []);

  // Helper to preserve object/array references when silent background polls return identical data
  const setIfChanged = <T,>(
    setter: React.Dispatch<React.SetStateAction<T>>,
    nextValue: T
  ) => {
    setter((prev) => {
      try {
        if (JSON.stringify(prev) === JSON.stringify(nextValue)) {
          return prev;
        }
      } catch {
        // Fallback to updating state if serialization fails
      }
      return nextValue;
    });
  };

  // Authoritative Data Fetch Function (silent = true refreshes seamlessly without spinners or UI disruption)
  const fetchFreshData = useCallback(async (silent = false): Promise<boolean> => {
    if (silent && pendingMutationsRef.current > 0) {
      deferredRefreshRef.current = true;
      return true;
    }

    const seq = ++fetchSequenceRef.current;
    try {
      if (!silent) {
        setSyncStatus('loading');
        setSyncMessage('⏳ Connecting to Supabase database...');
      }

      // Fetch Database status & Data & Checkouts with cache: 'no-store' so post-CRUD reads are always fresh
      const [statusRes, dataRes, checkoutsRes] = await Promise.allSettled([
        fetch('/api/db/status', { cache: 'no-store' }),
        fetch('/api/db/data', { cache: 'no-store' }),
        fetch('/api/checkouts', { cache: 'no-store' }),
      ]);

      // Drop stale response if a newer refresh or optimistic mutation started while in flight
      if (seq < fetchSequenceRef.current || (silent && pendingMutationsRef.current > 0)) {
        if (pendingMutationsRef.current > 0) {
          deferredRefreshRef.current = true;
        }
        return true;
      }

      if (statusRes.status === 'fulfilled' && statusRes.value.ok) {
        const sData = await statusRes.value.json();
        const nextStatus: DatabaseStatus = {
          connected: Boolean(sData.connected),
          configured: Boolean(sData.configured),
          message: sData.message || (sData.connected ? 'Supabase Database Connected' : 'Local Standalone Mode'),
          dbName: sData.dbName || 'supabase_postgresql',
          collections: sData.collections || ['elections', 'candidates', 'voters', 'admins', 'staff', 'positions', 'votes', 'checkouts', 'audit_logs'],
          counts: sData.counts,
          lastSync: sData.lastSync,
          loading: false,
        };
        setIfChanged(setDbStatus, nextStatus);
      }

      if (dataRes.status === 'fulfilled' && dataRes.value.ok) {
        const dbPayload = await dataRes.value.json();
        if (dbPayload.success && dbPayload.data) {
          const d = dbPayload.data;
          if (d.election) {
            setIfChanged(setElection, d.election);
          }
          if (Array.isArray(d.elections)) {
            setIfChanged(setElections, d.elections);
          } else if (d.election) {
            setIfChanged(setElections, [d.election]);
          }
          if (Array.isArray(d.candidates)) setIfChanged(setCandidates, d.candidates);
          if (Array.isArray(d.voters)) setIfChanged(setVoters, d.voters);
          if (Array.isArray(d.admins) && d.admins.length > 0) setIfChanged(setAdmins, d.admins);
          if (Array.isArray(d.staff)) setIfChanged(setStaffList, d.staff);
          if (Array.isArray(d.positions)) setIfChanged(setPositions, d.positions);
          if (Array.isArray(d.votes)) setIfChanged(setVotes, d.votes);
          if (Array.isArray(d.checkouts)) setIfChanged(setCheckouts, d.checkouts);
          if (Array.isArray(d.auditLogs)) setIfChanged(setAuditLogs, d.auditLogs);
          if (Array.isArray(d.activeHeroBanners)) setIfChanged(setRawActiveHeroBanners, d.activeHeroBanners);

          setLastSyncTime(new Date());
          if (!silent) {
            setSyncStatus('success');
            setSyncMessage('Supabase database synchronized successfully.');
          }
          return true;
        }
      }

      // Direct fallback to Database elections table if endpoint not returned
      try {
        const [supaActive, supaAll] = await Promise.all([
          fetchActiveElectionApi(),
          fetchElectionsApi(),
        ]);
        if (supaActive) setIfChanged(setElection, supaActive);
        if (supaAll && supaAll.length > 0) setIfChanged(setElections, supaAll);
      } catch (err) {
        console.warn('Direct Supabase elections fetch notice:', err);
      }

      if (checkoutsRes.status === 'fulfilled' && checkoutsRes.value.ok) {
        const chkData = await checkoutsRes.value.json();
        if (chkData.success && Array.isArray(chkData.checkouts)) {
          setIfChanged(setCheckouts, chkData.checkouts);
        }
      }

      if (!silent) {
        setSyncStatus('idle');
        setSyncMessage('Ready');
      }
      return true;
    } catch (err: any) {
      console.warn('Database real-time synchronization warning:', err);
      if (!silent) {
        setSyncStatus('idle');
        setSyncMessage('Local Standalone Mode');
      }
      return false;
    }
  }, []);

  useEffect(() => {
    fetchFreshDataRef.current = fetchFreshData;
  }, [fetchFreshData]);

  const checkDbStatus = useCallback(async () => {
    await fetchFreshData(false);
  }, [fetchFreshData]);

  const syncWithDatabase = async (): Promise<boolean> => await fetchFreshData(true);

  // Real-Time Synchronization via Server-Sent Events (SSE) Stream
  useEffect(() => {
    let eventSource: EventSource | null = null;
    let reconnectTimeout: any = null;

    const applyRemoteEventPayload = (eventType: string, rawData: string) => {
      if (pendingMutationsRef.current > 0) {
        deferredRefreshRef.current = true;
        return;
      }

      let payload: any = null;
      try {
        payload = rawData ? JSON.parse(rawData) : null;
      } catch {
        payload = null;
      }
      if (!payload) return;

      const upsertById = <T extends { id?: string; _id?: string }>(list: T[], item: T): T[] => {
        const itemId = item.id || item._id;
        if (!itemId) return list;
        const exists = list.some((x) => (x.id || x._id) === itemId);
        return exists
          ? list.map((x) => ((x.id || x._id) === itemId ? { ...x, ...item } : x))
          : [item, ...list];
      };

      switch (eventType) {
        case 'admin_created':
        case 'admin_updated':
          if (payload.admin) setAdmins((prev) => upsertById(prev, payload.admin));
          break;
        case 'admin_status_changed':
          if (payload.id && payload.status) {
            setAdmins((prev) =>
              prev.map((a) => (a.id === payload.id ? { ...a, status: payload.status } : a))
            );
          }
          break;
        case 'admin_deleted':
          if (payload.id) {
            setAdmins((prev) => prev.filter((a) => a.id !== payload.id));
          }
          break;
        case 'staff_created':
        case 'staff_updated':
          if (payload.staff) setStaffList((prev) => upsertById(prev, payload.staff));
          break;
        case 'staff_status_changed':
          if (payload.id && payload.status) {
            setStaffList((prev) =>
              prev.map((s) => (s.id === payload.id || s.staffId === payload.id ? { ...s, status: payload.status } : s))
            );
          }
          break;
        case 'staff_deleted':
          if (payload.id) {
            setStaffList((prev) => prev.filter((s) => s.id !== payload.id && s.staffId !== payload.id));
          }
          break;
        case 'voter_created':
        case 'voter_updated':
          if (payload.voter) {
            setVoters((prev) => {
              const v = payload.voter as Voter;
              const exists = prev.some((x) => x.id === v.id || (v.voterId && x.voterId === v.voterId));
              return exists
                ? prev.map((x) => (x.id === v.id || (v.voterId && x.voterId === v.voterId) ? { ...x, ...v } : x))
                : [v, ...prev];
            });
          }
          break;
        case 'voters_batch_created':
          if (Array.isArray(payload.voters) && payload.voters.length > 0) {
            setVoters((prev) => {
              const seenIds = new Set(prev.map((v) => v.id));
              const incoming = (payload.voters as Voter[]).filter((v) => !seenIds.has(v.id));
              return [...incoming, ...prev];
            });
          }
          break;
        case 'voter_status_changed':
          if (payload.id || payload.voterId) {
            setVoters((prev) =>
              prev.map((v) => {
                if (v.id === payload.id || (payload.voterId && v.voterId === payload.voterId)) {
                  return {
                    ...v,
                    ...(payload.status !== undefined ? { status: payload.status } : {}),
                    ...(payload.votingStatus !== undefined ? { votingStatus: payload.votingStatus } : {}),
                    ...(payload.voting_status !== undefined ? { voting_status: payload.voting_status } : {}),
                    ...(payload.hasVoted !== undefined ? { hasVoted: payload.hasVoted } : {}),
                  };
                }
                return v;
              })
            );
          }
          break;
        case 'voter_deleted':
          if (payload.id) {
            setVoters((prev) => prev.filter((v) => v.id !== payload.id && v.voterId !== payload.id));
          }
          break;
        case 'candidate_created':
        case 'candidate_updated':
          if (payload.candidate) setCandidates((prev) => upsertById(prev, payload.candidate));
          break;
        case 'candidate_deleted':
          if (payload.id) {
            setCandidates((prev) => prev.filter((c) => c.id !== payload.id));
          }
          break;
        case 'position_created':
        case 'position_updated':
          if (payload.position) setPositions((prev) => upsertById(prev, payload.position));
          break;
        case 'position_deleted':
          if (payload.id) {
            setPositions((prev) => prev.filter((p) => p.id !== payload.id && (p as any)._id !== payload.id));
          }
          break;
        case 'election_created':
        case 'election_updated':
        case 'election_activated':
        case 'election_reset':
          if (payload.election) {
            const incomingElec = payload.election as Election;
            setElections((prev) => {
              const next = upsertById(prev, incomingElec);
              if (eventType === 'election_activated' || incomingElec.status === 'active') {
                return next.map((e) =>
                  (e.id || e._id) === (incomingElec.id || incomingElec._id)
                    ? { ...e, ...incomingElec, status: incomingElec.status }
                    : { ...e, status: 'closed' as const }
                );
              }
              return next;
            });
            if (eventType === 'election_activated' || eventType === 'election_reset' || incomingElec.status === 'active') {
              setElection(incomingElec);
            } else {
              setElection((curr) =>
                (curr.id || curr._id) === (incomingElec.id || incomingElec._id) ? { ...curr, ...incomingElec } : curr
              );
            }
          }
          break;
        case 'election_deleted':
          if (payload.id) {
            setElections((prev) => prev.filter((e) => e.id !== payload.id && e._id !== payload.id));
          }
          if (payload.activeElection) {
            setElection(payload.activeElection);
          }
          break;
        case 'vote_cast':
          if (Array.isArray(payload.votes) && payload.votes.length > 0) {
            const incomingVotes = payload.votes as Vote[];
            setVotes((prev) => {
              const existingIds = new Set(prev.map((v) => v.id));
              const fresh = incomingVotes.filter((v) => v.id && !existingIds.has(v.id));
              if (fresh.length === 0) return prev;
              const addCounts: Record<string, number> = {};
              fresh.forEach((v) => {
                const cId = v.candidateId || v.aspirantId;
                if (cId) addCounts[cId] = (addCounts[cId] || 0) + 1;
              });
              setCandidates((cPrev) =>
                cPrev.map((c) => {
                  const inc = addCounts[c.id];
                  if (!inc) return c;
                  const nextCnt = (c.votesCount || c.voteCount || 0) + inc;
                  return { ...c, votesCount: nextCnt, voteCount: nextCnt };
                })
              );
              return [...prev, ...fresh];
            });
          }
          if (payload.checkout) {
            const chk = payload.checkout as CheckoutRecord;
            setCheckouts((prev) =>
              prev.some((c) => c.id === chk.id || c.receiptId === chk.receiptId) ? prev : [chk, ...prev]
            );
          }
          break;
        case 'checkout_created':
          if (payload.checkout) {
            const chk = payload.checkout as CheckoutRecord;
            setCheckouts((prev) =>
              prev.some((c) => c.id === chk.id || c.receiptId === chk.receiptId) ? prev : [chk, ...prev]
            );
          }
          break;
        case 'audit_log_created':
          if (payload.log) {
            const log = payload.log as AuditLog;
            setAuditLogs((prev) => (prev.some((l) => l.id === log.id) ? prev : [log, ...prev]));
          }
          break;
        case 'audit_logs_cleared':
          setAuditLogs([]);
          break;
        case 'banner_created':
        case 'banner_updated':
          if (payload.banner) {
            const b = payload.banner as HeroBanner;
            setAllHeroBanners((prev) => upsertById(prev, b));
            setRawActiveHeroBanners((prev) => {
              const without = prev.filter((x) => x.id !== b.id);
              return isBannerWithinSchedule(b, Date.now())
                ? [...without, b].sort((a, c) => (a.displayOrder ?? 0) - (c.displayOrder ?? 0))
                : without;
            });
          }
          break;
        case 'banner_reordered':
          if (Array.isArray(payload.orderedIds)) {
            const orderMap = new Map<string, number>();
            (payload.orderedIds as string[]).forEach((bid, idx) => orderMap.set(bid, idx));
            const reorderList = (list: HeroBanner[]) =>
              [...list]
                .map((b) => (orderMap.has(b.id) ? { ...b, displayOrder: orderMap.get(b.id)! } : b))
                .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
            setAllHeroBanners(reorderList);
            setRawActiveHeroBanners(reorderList);
          }
          break;
        case 'banner_deleted':
          if (payload.id) {
            setAllHeroBanners((prev) => prev.filter((b) => b.id !== payload.id));
            setRawActiveHeroBanners((prev) => prev.filter((b) => b.id !== payload.id));
          }
          break;
        default:
          break;
      }
    };

    const setupSSE = () => {
      try {
        eventSource = new EventSource('/api/events');

        eventSource.onopen = () => {
          setSseConnected(true);
        };
        eventSource.addEventListener('connected', () => {
          setSseConnected(true);
        });

        const handleRemoteEvent = (e: MessageEvent) => {
          applyRemoteEventPayload(e.type, e.data);
          // Silently reconcile full tables in the background once no local mutation is in flight
          if (pendingMutationsRef.current === 0) {
            void fetchFreshData(true);
          } else {
            deferredRefreshRef.current = true;
          }
        };

        const handleBannerRemoteEvent = (e: MessageEvent) => {
          applyRemoteEventPayload(e.type, e.data);
          if (pendingMutationsRef.current === 0) {
            void fetchFreshData(true);
            void refreshHeroBannersRef.current?.(true);
          } else {
            deferredRefreshRef.current = true;
          }
        };

        // Capture standard message events and all specific table mutations
        eventSource.onmessage = handleRemoteEvent;
        eventSource.addEventListener('data_changed', handleRemoteEvent);
        eventSource.addEventListener('vote_cast', handleRemoteEvent);
        eventSource.addEventListener('election_created', handleRemoteEvent);
        eventSource.addEventListener('election_updated', handleRemoteEvent);
        eventSource.addEventListener('election_deleted', handleRemoteEvent);
        eventSource.addEventListener('election_activated', handleRemoteEvent);
        eventSource.addEventListener('election_reset', handleRemoteEvent);
        eventSource.addEventListener('admin_created', handleRemoteEvent);
        eventSource.addEventListener('admin_updated', handleRemoteEvent);
        eventSource.addEventListener('admin_status_changed', handleRemoteEvent);
        eventSource.addEventListener('admin_deleted', handleRemoteEvent);
        eventSource.addEventListener('staff_created', handleRemoteEvent);
        eventSource.addEventListener('staff_updated', handleRemoteEvent);
        eventSource.addEventListener('staff_status_changed', handleRemoteEvent);
        eventSource.addEventListener('staff_deleted', handleRemoteEvent);
        eventSource.addEventListener('position_created', handleRemoteEvent);
        eventSource.addEventListener('position_updated', handleRemoteEvent);
        eventSource.addEventListener('position_deleted', handleRemoteEvent);
        eventSource.addEventListener('candidate_created', handleRemoteEvent);
        eventSource.addEventListener('candidate_updated', handleRemoteEvent);
        eventSource.addEventListener('candidate_deleted', handleRemoteEvent);
        eventSource.addEventListener('candidate_delivery_logged', handleRemoteEvent);
        eventSource.addEventListener('voter_created', handleRemoteEvent);
        eventSource.addEventListener('voters_batch_created', handleRemoteEvent);
        eventSource.addEventListener('voter_updated', handleRemoteEvent);
        eventSource.addEventListener('voter_status_changed', handleRemoteEvent);
        eventSource.addEventListener('voter_deleted', handleRemoteEvent);
        eventSource.addEventListener('voter_pin_changed', handleRemoteEvent);
        eventSource.addEventListener('checkout_created', handleRemoteEvent);
        eventSource.addEventListener('audit_log_created', handleRemoteEvent);
        eventSource.addEventListener('audit_logs_cleared', handleRemoteEvent);
        eventSource.addEventListener('banner_created', handleBannerRemoteEvent);
        eventSource.addEventListener('banner_updated', handleBannerRemoteEvent);
        eventSource.addEventListener('banner_reordered', handleBannerRemoteEvent);
        eventSource.addEventListener('banner_deleted', handleBannerRemoteEvent);
        eventSource.addEventListener('db_reset', handleRemoteEvent);

        eventSource.onerror = () => {
          setSseConnected(false);
          eventSource?.close();
          if (!reconnectTimeout) {
            reconnectTimeout = setTimeout(() => {
              reconnectTimeout = null;
              setupSSE();
            }, 3000);
          }
        };
      } catch {
        setSseConnected(false);
      }
    };

    setupSSE();

    // Startup initial data load immediately when application starts
    fetchFreshData(false);

    return () => {
      setSseConnected(false);
      if (eventSource) {
        eventSource.close();
      }
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout);
      }
    };
  }, [fetchFreshData]);

  // Real-time Tab Synchronization via BroadcastChannel & Custom Events
  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('ivoting_global_settings_channel');
      channel.onmessage = (event) => {
        if (event.data && event.data.type === 'ELECTION_SETTINGS_UPDATED' && event.data.data) {
          setElection(event.data.data);
        } else if (event.data && event.data.type === 'AUDIT_LOGS_CLEARED') {
          setAuditLogs([]);
        }
      };
      return () => {
        channel.close();
      };
    }
  }, []);

  useEffect(() => {
    const handleSettingsEvent = (e: any) => {
      if (e.detail) {
        setElection(e.detail);
      }
    };
    window.addEventListener('ivoting_settings_updated', handleSettingsEvent);
    return () => window.removeEventListener('ivoting_settings_updated', handleSettingsEvent);
  }, []);

  // Sync active session strictly to sessionStorage (wiped on window/application close)
  useEffect(() => {
    try {
      if (authSession.role !== 'guest' && authSession.user) {
        sessionStorage.setItem(STORAGE_KEYS.AUTH, JSON.stringify(authSession));
      } else {
        sessionStorage.removeItem(STORAGE_KEYS.AUTH);
      }
    } catch (e) {
      console.warn('Error synchronizing session to sessionStorage:', e);
    }
  }, [authSession]);

  // Verify persisted staff/admin sessions against server on mount so sessionStorage cannot be forged
  useEffect(() => {
    if (authSession.role !== 'admin' && authSession.role !== 'staff') {
      return;
    }

    if (!authSession.token) {
      setAuthSession({ role: 'guest', user: null });
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/auth/session', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${authSession.token}`,
          },
        });
        if (!res.ok) {
          if (!cancelled) {
            setAuthSession({ role: 'guest', user: null });
          }
          return;
        }
        const data = await res.json();
        if (
          !cancelled &&
          data.success &&
          (data.role === 'admin' || data.role === 'staff') &&
          data.user
        ) {
          setAuthSession((prev) => ({
            ...prev,
            role: data.role,
            user: data.user,
          }));
        } else if (!cancelled) {
          setAuthSession({ role: 'guest', user: null });
        }
      } catch {
        // Keep current session only if network check temporarily fails
      }
    })();

    return () => {
      cancelled = true;
    };
    // Verify once on mount / token change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authSession.token]);

  // Automatic logout and session termination when the user closes the application or browser tab
  useEffect(() => {
    const handleApplicationClose = () => {
      if (authSession.role !== 'guest' && authSession.user) {
        try {
          // Immediately purge session from storage
          sessionStorage.removeItem(STORAGE_KEYS.AUTH);
          sessionStorage.clear();
          localStorage.removeItem('ivoting_auth_v3');
          localStorage.removeItem('ivoting_auth');

          // Send non-blocking beacon to revoke server session and record audit trail
          const payload = JSON.stringify({
            role: authSession.role,
            userId: (authSession.user as any).id || (authSession.user as any).voterId || (authSession.user as any).staffId,
            userName: authSession.user.name || (authSession.user as any).fullName,
            token: authSession.token,
            sessionId: authSession.sessionId,
            reason: 'application_closed',
          });

          if (navigator.sendBeacon) {
            const blob = new Blob([payload], { type: 'application/json' });
            navigator.sendBeacon('/api/auth/logout', blob);
          }
        } catch {}
      }
    };

    window.addEventListener('pagehide', handleApplicationClose);
    window.addEventListener('beforeunload', handleApplicationClose);
    return () => {
      window.removeEventListener('pagehide', handleApplicationClose);
      window.removeEventListener('beforeunload', handleApplicationClose);
    };
  }, [authSession]);

  // Election Countdown Timer & Auto-lock / Automatic Schedule Enforcement
  useEffect(() => {
    const checkTimer = () => {
      const now = Date.now();
      const startMs = new Date(election.startDate).getTime();
      const endMs = new Date(election.endDate).getTime();
      const diffSecs = Math.max(0, Math.floor((endMs - now) / 1000));
      setTimeRemainingSeconds(diffSecs);

      // Automatic Election Activation at exact start date and time
      if (now >= startMs && now < endMs && election.status === 'upcoming') {
        const updated = { ...election, status: 'active' as const };
        setElection(updated);
        addAuditLog(
          'ELECTION_AUTOMATICALLY_ACTIVATED',
          `Election scheduled start time reached (${new Date(startMs).toLocaleString()}). Status automatically changed to Active. Voting is now open.`,
          'System Schedule Engine',
          'System',
          'election'
        );
        if (dbStatus.connected) {
          fetch('/api/election', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updated),
          }).catch(() => {});
        }
      }

      // Automatic Election Closure at exact end date and time
      if (now >= endMs && (election.status === 'active' || election.status === 'upcoming' || election.status === 'paused')) {
        const updated = { ...election, status: 'closed' as const };
        setElection(updated);
        addAuditLog(
          'ELECTION_AUTOMATICALLY_CLOSED',
          `Election scheduled end time reached (${new Date(endMs).toLocaleString()}). Status automatically changed to Closed. Voting activities disabled.`,
          'System Schedule Engine',
          'System',
          'election'
        );
        if (dbStatus.connected) {
          fetch('/api/election', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updated),
          }).catch(() => {});
        }
      }
    };

    checkTimer();
    const interval = setInterval(checkTimer, 1000);
    return () => clearInterval(interval);
  }, [election.startDate, election.endDate, election.status, dbStatus.connected]);

  const isElectionClosed = election.status === 'closed' || timeRemainingSeconds <= 0;

  // Voter registration window check
  const nowTime = Date.now();
  const regStart = election.voterRegistrationStartDate ? new Date(election.voterRegistrationStartDate).getTime() : 0;
  const regEnd = election.voterRegistrationEndDate ? new Date(election.voterRegistrationEndDate).getTime() : Number.MAX_SAFE_INTEGER;
  const isVoterRegistrationOpen = nowTime >= regStart && nowTime <= regEnd;

  // Helper to add audit log to state & Supabase
  const addAuditLog = async (
    action: string,
    details: string,
    actorName?: string,
    actorRole?: AuditLog['actorRole'],
    type: AuditLog['type'] = 'auth'
  ) => {
    const name = actorName || authSession.user?.name || 'Anonymous User';
    const role: AuditLog['actorRole'] =
      actorRole || (authSession.role === 'admin' ? 'Admin' : authSession.role === 'staff' ? 'Staff' : authSession.role === 'voter' ? 'Voter' : 'System');

    const newLog: AuditLog = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      actorName: name,
      actorRole: role,
      action,
      details,
      timestamp: new Date().toISOString(),
      type,
    };

    setAuditLogs((prev) => [newLog, ...prev]);

    if (dbStatus.connected) {
      fetch('/api/audit-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newLog),
      }).catch(() => {});
    }
  };

  const clearAuditLogs = async (): Promise<{ success: boolean; message?: string }> => {
    if (authSession.role !== 'admin') {
      const msg = 'Access Denied: Only Super Administrators and authorized administrators can clear audit logs.';
      notifyCrudFeedback('error', msg);
      return { success: false, message: msg };
    }

    const prevLogs = auditLogs;
    beginOptimisticMutation();
    setAuditLogs([]);

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const channel = new BroadcastChannel('ivoting_global_settings_channel');
        channel.postMessage({ type: 'AUDIT_LOGS_CLEARED' });
        channel.close();
      } catch {}
    }

    try {
      const response = await fetch('/api/audit-logs', {
        method: 'DELETE',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          adminId: authSession.user?.id || 'admin',
          adminName: authSession.user?.name || 'Super Administrator',
          adminRole: (authSession.user as any)?.role || 'super_admin',
        }),
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.error || errJson.message || 'Unable to clear audit logs. Please try again.');
      }

      notifyCrudFeedback('success', 'All audit logs cleared and database refreshed.');
      endOptimisticMutation(true);

      return {
        success: true,
        message: 'All audit logs have been cleared successfully.',
      };
    } catch (err: any) {
      console.error('Error clearing audit logs:', err);
      setAuditLogs(prevLogs);
      const errMsg = err.message || 'Unable to clear audit logs. Please try again.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      return {
        success: false,
        message: errMsg,
      };
    }
  };

  // Unified Personnel Auth (Staff & Administrator — role strictly resolved by server)
  const loginPersonnel = async (
    identifier: string,
    password: string
  ): Promise<{ success: boolean; role?: 'admin' | 'staff'; message?: string }> => {
    const cleanIdentifier = identifier.trim();
    const rawPassword = typeof password === 'string' ? password : '';

    if (!cleanIdentifier || !rawPassword) {
      return {
        success: false,
        message: 'Invalid Account ID or password. Please verify your credentials and try again.',
      };
    }

    try {
      const response = await fetch('/api/auth/personnel-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: cleanIdentifier,
          password: rawPassword,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (
        response.ok &&
        data.success &&
        data.user &&
        (data.role === 'admin' || data.role === 'staff')
      ) {
        const verifiedRole: 'admin' | 'staff' = data.role;
        const session: AuthSession = {
          role: verifiedRole,
          user: data.user,
          sessionId: `sess-${verifiedRole}-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
          token: data.sessionToken || data.token,
          loginTime: new Date().toISOString(),
          lastActive: Date.now(),
        };
        setAuthSession(session);
        return {
          success: true,
          role: verifiedRole,
          message: data.message || 'Secure authentication successful. Opening workspace...',
        };
      }

      return {
        success: false,
        message:
          data.message ||
          'Invalid Account ID or password. Please verify your credentials and try again.',
      };
    } catch (err) {
      console.warn('Personnel authentication request failed:', err);
      return {
        success: false,
        message: 'Unable to reach the authentication server. Please try again.',
      };
    }
  };

  // Auth Functions
  const loginAdmin = async (emailOrUsername: string, pass?: string): Promise<{ success: boolean; message?: string }> => {
    const rawInput = emailOrUsername.trim();
    const rawPassword = typeof pass === 'string' ? pass : '';

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'admin',
          username: rawInput,
          email: rawInput,
          password: rawPassword,
        }),
      });
      const data = await response.json();
      if (data.success && data.user) {
        const session: AuthSession = {
          role: 'admin',
          user: data.user,
          sessionId: `sess-admin-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
          token: data.sessionToken || data.token,
          loginTime: new Date().toISOString(),
          lastActive: Date.now(),
        };
        setAuthSession(session);
        addAuditLog('ADMIN_LOGIN_SUCCESS', `Admin ${data.user.name} logged in. Active session created.`, data.user.name, 'Admin', 'auth');
        return { success: true, message: data.message || 'Login successful. Redirecting...' };
      } else if (response.status === 403 || (data.message && data.message.includes('disabled'))) {
        addAuditLog(
          'ADMIN_LOGIN_BLOCKED',
          `Disabled Admin account (${rawInput}) attempted to log in. Login blocked.`,
          rawInput,
          'Admin',
          'auth'
        );
        return { success: false, message: data.message || 'Your account has been disabled. Please contact the administrator.' };
      } else if (data.message) {
        return { success: false, message: data.message };
      }
    } catch (err) {
      console.warn('Backend admin login endpoint unreachable:', err);
      return { success: false, message: 'Unable to reach the authentication server. Please try again.' };
    }

    return { success: false, message: 'Invalid Account ID or password.' };
  };

  const isWorkClosed = Boolean(election.isWorkClosed);

  const toggleWorkClosed = async () => {
    const nextState = !election.isWorkClosed;
    const targetId = election.id || election._id || 'elec-default';
    const prevElection = election;
    const prevElections = elections;

    beginOptimisticMutation();
    const optimisticElection = { ...election, isWorkClosed: nextState };
    setElection(optimisticElection);
    setElections((prev) =>
      prev.map((e) => ((e.id || e._id) === targetId ? { ...e, isWorkClosed: nextState } : e))
    );

    try {
      const supaRes = await updateElectionApi(targetId, { isWorkClosed: nextState });
      if (!supaRes.success) {
        throw new Error(supaRes.error || 'Failed to update Work Close status.');
      }

      const updatedElection = supaRes.election || optimisticElection;
      setElection(updatedElection);
      setElections((prev) =>
        prev.map((e) => ((e.id || e._id) === (updatedElection.id || updatedElection._id) ? updatedElection : e))
      );

      const logMessage = nextState
        ? 'Admin activated "Work Close" power button. Staff portal and all staff operations are now LOCKED.'
        : 'Admin deactivated "Work Close" power button. Staff work and operations have RESUMED.';

      await addAuditLog(
        nextState ? 'WORK_CLOSED_ACTIVATED' : 'WORK_CLOSED_DEACTIVATED',
        logMessage,
        authSession.user?.name || 'Admin',
        'Admin',
        'election'
      );

      notifyCrudFeedback(
        'success',
        nextState
          ? 'Operations closed — Staff portal is now locked.'
          : 'Operations resumed — Staff portal is now active.'
      );
      endOptimisticMutation(true);
    } catch (err: any) {
      setElection(prevElection);
      setElections(prevElections);
      const errMsg = err?.message || 'Failed to update Work Close status.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const loginStaff = async (emailOrUsername: string, pass?: string): Promise<{ success: boolean; message?: string }> => {
    if (isWorkClosed) {
      return { success: false, message: 'Electoral Operations are currently CLOSED by the Administrator.' };
    }
    const rawInput = emailOrUsername.trim();
    const rawPassword = typeof pass === 'string' ? pass : '';

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'staff',
          username: rawInput,
          email: rawInput,
          password: rawPassword,
        }),
      });
      const data = await response.json();
      if (data.success && data.user) {
        const session: AuthSession = {
          role: 'staff',
          user: data.user,
          sessionId: `sess-staff-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
          token: data.sessionToken || data.token,
          loginTime: new Date().toISOString(),
          lastActive: Date.now(),
        };
        setAuthSession(session);
        addAuditLog('STAFF_LOGIN_SUCCESS', `Staff member ${data.user.name} logged in. Active session created.`, data.user.name, 'Staff', 'auth');
        return { success: true, message: data.message || 'Login successful. Redirecting...' };
      } else if (response.status === 403 || (data.message && data.message.includes('disabled'))) {
        addAuditLog(
          'STAFF_LOGIN_BLOCKED',
          `Disabled Staff account (${rawInput}) attempted to log in. Login blocked.`,
          rawInput,
          'Staff',
          'auth'
        );
        return { success: false, message: data.message || 'Your account has been disabled. Please contact the administrator.' };
      } else if (data.message) {
        return { success: false, message: data.message };
      }
    } catch (err) {
      console.warn('Backend staff login endpoint unreachable:', err);
      return { success: false, message: 'Unable to reach the authentication server. Please try again.' };
    }

    return { success: false, message: 'Invalid Account ID or password.' };
  };

  const loginVoter = async (voterId: string, pin: string): Promise<{ success: boolean; message: string }> => {
    const rawVoterId = voterId.trim();
    const rawPin = pin.trim();

    // First try backend direct Supabase voter authentication
    try {
      const response = await fetch('/api/auth/voter-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voterId: rawVoterId,
          pin: rawPin,
        }),
      });
      const data = await response.json();
      if (data.success && data.user) {
        const session: AuthSession = {
          role: 'voter',
          user: data.user,
          sessionId: `sess-voter-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
          token: data.sessionToken || data.token,
          loginTime: new Date().toISOString(),
          lastActive: Date.now(),
        };
        setAuthSession(session);
        addAuditLog('VOTER_LOGIN_SUCCESS', `Voter ${data.user.name || 'Voter'} (${data.user.voterId || ''}) authenticated successfully. Active session created.`, data.user.name || 'Voter', 'Voter', 'auth');
        return { success: true, message: data.message || 'Login successful. Redirecting...' };
      } else if (response.status === 403 || (data.message && data.message.includes('disabled'))) {
        addAuditLog('VOTER_LOGIN_BLOCKED', `Disabled voter ID ${rawVoterId} attempted login. Access blocked.`, 'Security System', 'System', 'auth');
        return {
          success: false,
          message: data.message || 'Your account has been disabled. Please contact the administrator.',
        };
      } else if (data.message) {
        return { success: false, message: data.message };
      }
    } catch (err) {
      console.warn('Backend voter login endpoint unreachable, verifying with local records:', err);
    }

    // Fallback: direct comparison against context state
    const voter = voters.find(
      (v) => v && v.voterId && (v.voterId === rawVoterId || v.voterId.toUpperCase() === rawVoterId.toUpperCase())
    );

    if (!voter) {
      return { success: false, message: 'Invalid username/email, voter ID, PIN, or password.' };
    }

    if (voter.status === 'disabled') {
      addAuditLog('VOTER_LOGIN_BLOCKED', `Disabled voter ID ${rawVoterId} attempted login. Access blocked.`, 'Security System', 'System', 'auth');
      return {
        success: false,
        message: 'Your account has been disabled. Please contact the administrator.',
      };
    }

    if (voter.pin !== rawPin) {
      addAuditLog('VOTER_LOGIN_FAILED', `Invalid PIN attempt for Voter ID ${rawVoterId}.`, 'Security System', 'System', 'auth');
      return { success: false, message: 'Invalid username/email, voter ID, PIN, or password.' };
    }

    const session: AuthSession = {
      role: 'voter',
      user: voter,
      sessionId: `sess-voter-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
      loginTime: new Date().toISOString(),
      lastActive: Date.now(),
    };
    setAuthSession(session);
    addAuditLog('VOTER_LOGIN_SUCCESS', `Voter ${voter?.name || 'Voter'} (${voter?.voterId || ''}) authenticated successfully. Active session created.`, voter?.name || 'Voter', 'Voter', 'auth');
    return { success: true, message: 'Login successful. Redirecting...' };
  };

  const verifyVoterPin = async (
    voterId: string,
    pin: string,
    deviceInfo?: string
  ): Promise<{ success: boolean; message: string; attemptsRemaining?: number; locked?: boolean }> => {
    try {
      const res = await fetch('/api/auth/voter-pin-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voterId: voterId.trim(),
          pin: pin.trim(),
          deviceInfo: deviceInfo || 'Voter PIN Keypad Portal',
        }),
      });
      const data = await res.json();
      if (data.success && data.user) {
        const session: AuthSession = {
          role: 'voter',
          user: data.user,
          sessionId: `sess-voter-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
          token: data.sessionToken || data.token,
          loginTime: new Date().toISOString(),
          lastActive: Date.now(),
        };
        setAuthSession(session);
        await fetchFreshData(true);
        return { success: true, message: data.message };
      }
      await fetchFreshData(true);
      return {
        success: false,
        message: data.message || 'Invalid PIN',
        attemptsRemaining: data.attemptsRemaining,
        locked: data.locked,
      };
    } catch (err: any) {
      return { success: false, message: err.message || 'Voter PIN connection error.' };
    }
  };

  const unlockVoter = async (voterId: string): Promise<{ success: boolean; message: string }> => {
    const prevVoters = voters;
    beginOptimisticMutation();
    setVoters((prev) =>
      prev.map((v) =>
        v.id === voterId || v.voterId === voterId
          ? { ...v, isLocked: false, lockReason: undefined, failedLoginAttempts: 0 }
          : v
      )
    );
    try {
      const res = await fetch(`/api/voters/${encodeURIComponent(voterId)}/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (data.success) {
        notifyCrudFeedback('success', data.message || 'Voter account unlocked successfully.');
        endOptimisticMutation(true);
        return { success: true, message: data.message };
      }
      setVoters(prevVoters);
      const errMsg = data.message || 'Failed to unlock voter account.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      return { success: false, message: errMsg };
    } catch (err: any) {
      setVoters(prevVoters);
      const errMsg = err.message || 'Server error unlocking voter account.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      return { success: false, message: errMsg };
    }
  };

  const fetchAuthAuditReport = async (): Promise<{ success: boolean; summary: any; records: any[] }> => {
    try {
      const res = await fetch('/api/audit-logs/voter-auth-report');
      const data = await res.json();
      return data;
    } catch (err: any) {
      return { success: false, summary: null, records: [] };
    }
  };

  const logout = () => {
    if (authSession.user) {
      const uName = authSession.user.name || (authSession.user as any).fullName || 'User';
      addAuditLog('USER_LOGOUT', `User ${uName} (${authSession.role}) logged out. Session closed.`, uName, undefined, 'auth');

      // Notify backend server to revoke session token
      try {
        fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: authSession.token,
            sessionId: authSession.sessionId,
            userId: (authSession.user as any).id || (authSession.user as any).voterId || (authSession.user as any).staffId,
            role: authSession.role,
            userName: uName,
          }),
        }).catch(() => {});
      } catch {}
    }

    try {
      sessionStorage.removeItem(STORAGE_KEYS.AUTH);
      sessionStorage.clear();
      localStorage.removeItem('ivoting_auth_v3');
      localStorage.removeItem('ivoting_auth');
    } catch {}

    setAuthSession({ role: 'guest', user: null });
  };

  const switchRoleQuick = (role: UserRole, targetId?: string) => {
    if (role === 'guest') {
      logout();
      return;
    }
    if (role === 'admin') {
      const adminUser = admins[0] || INITIAL_ADMINS[0];
      if (adminUser) {
        setAuthSession({
          role: 'admin',
          user: adminUser,
          sessionId: `sess-admin-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
          loginTime: new Date().toISOString(),
          lastActive: Date.now(),
        });
        addAuditLog('ROLE_SWITCHED', `Switched view to Admin portal (${adminUser.name || 'Admin'}).`, adminUser.name || 'Admin', 'Admin', 'auth');
      }
    } else if (role === 'staff') {
      const staffUser = staffList[0];
      if (staffUser) {
        setAuthSession({
          role: 'staff',
          user: staffUser,
          sessionId: `sess-staff-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
          loginTime: new Date().toISOString(),
          lastActive: Date.now(),
        });
        addAuditLog('ROLE_SWITCHED', `Switched view to Staff portal (${staffUser.name || 'Staff'}).`, staffUser.name || 'Staff', 'Staff', 'auth');
      } else {
        setAuthSession({ role: 'staff', user: null });
      }
    } else if (role === 'voter') {
      const vUser = targetId ? voters.find(v => v && (v.id === targetId || v.voterId === targetId)) : voters.find(v => v && !v.hasVoted) || voters[0];
      if (vUser) {
        setAuthSession({
          role: 'voter',
          user: vUser,
          sessionId: `sess-voter-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
          loginTime: new Date().toISOString(),
          lastActive: Date.now(),
        });
        addAuditLog('ROLE_SWITCHED', `Switched view to Voter portal (${vUser.name || 'Voter'} - ${vUser.voterId || ''}).`, vUser.name || 'Voter', 'Voter', 'auth');
      } else {
        setAuthSession({ role: 'voter', user: null });
      }
    }
  };

  // Management actions with Instant Optimistic Updates + Direct Database Persistence
  const createElection = async (data: Partial<Election>): Promise<Election> => {
    const sanitizedData = sanitizePayloadUppercase(data);
    const actorUserId = authSession.user?.id || 'admin-1';
    const actorName = authSession.user?.name || 'System Administrator';
    const actorRole = authSession.role === 'admin' ? 'Admin' : 'System';

    const tempId = sanitizedData.id || `elec-${Date.now()}`;
    const optimisticElection: Election = {
      ...INITIAL_ELECTION,
      ...sanitizedData,
      id: tempId,
      _id: tempId,
      title: sanitizedData.title || sanitizedData.electionTitle || 'NEW ELECTION',
      status: sanitizedData.status || 'upcoming',
      updatedAt: new Date().toISOString(),
    } as Election;

    const prevElections = elections;
    const prevElection = election;

    beginOptimisticMutation();
    setElections((prev) =>
      optimisticElection.status === 'active'
        ? [optimisticElection, ...prev.map((e) => ({ ...e, status: 'closed' as const }))]
        : [optimisticElection, ...prev]
    );
    if (optimisticElection.status === 'active' || !election) {
      setElection(optimisticElection);
    }

    try {
      const supaResult = await createElectionApi({
        ...sanitizedData,
        id: tempId,
        updatedByActorName: actorName,
        updatedByActorRole: actorRole,
        updatedByUserId: actorUserId,
      } as Partial<Election>);

      if (!supaResult.success) {
        throw new Error(supaResult.error || 'Failed to create election.');
      }

      const created: Election = supaResult.election || optimisticElection;
      setElections((prev) =>
        prev.map((e) => ((e.id || e._id) === tempId ? created : e))
      );
      if (created.status === 'active' || !prevElection) {
        setElection(created);
      }

      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const channel = new BroadcastChannel('ivoting_global_settings_channel');
          channel.postMessage({ type: 'ELECTION_CREATED', data: created });
          channel.close();
        } catch {}
      }
      window.dispatchEvent(new CustomEvent('ivoting_settings_updated', { detail: created }));

      notifyCrudFeedback('success', `Election "${created.title}" created and saved.`);
      endOptimisticMutation(true);
      return created;
    } catch (err: any) {
      setElections(prevElections);
      setElection(prevElection);
      const errMsg = err?.message || 'Failed to create election.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const getElections = async (): Promise<Election[]> => {
    try {
      const supaList = await fetchElectionsApi();
      if (Array.isArray(supaList) && supaList.length > 0) {
        setElections(supaList);
        return supaList;
      }
    } catch (err) {
      console.warn('Direct Database getElections notice:', err);
    }

    if (dbStatus.connected) {
      try {
        const response = await fetch('/api/elections', { cache: 'no-store' });
        const resPayload = await response.json();
        if (resPayload.success && Array.isArray(resPayload.data)) {
          setElections(resPayload.data);
          return resPayload.data;
        }
      } catch (err) {
        console.error('Failed to fetch elections list from server', err);
      }
    }
    return elections.length > 0 ? elections : [election];
  };

  const updateElection = async (updated: Partial<Election>, targetId?: string) => {
    const sanitizedUpdated = sanitizePayloadUppercase(updated);
    const prevElection = { ...election };
    const prevElections = elections;
    const actorUserId = authSession.user?.id || 'admin-1';
    const actorName = authSession.user?.name || 'System Administrator';
    const actorRole = authSession.role === 'admin' ? 'Admin' : 'System';

    const effectiveId = targetId || (sanitizedUpdated as any)._id || election._id || election.id || 'elec-default';
    const matchedBase =
      elections.find((e) => e.id === effectiveId || e._id === effectiveId) || election;

    const optimisticElection: Election = {
      ...matchedBase,
      ...sanitizedUpdated,
      id: matchedBase.id || effectiveId,
      _id: matchedBase._id || effectiveId,
      updatedAt: new Date().toISOString(),
    };

    beginOptimisticMutation();
    if (optimisticElection.status === 'active' || optimisticElection._id === election._id || optimisticElection.id === election.id || !election._id) {
      setElection(optimisticElection);
    }
    setElections((prevList) => {
      const exists = prevList.some((e) => e.id === optimisticElection.id || e._id === optimisticElection._id);
      if (exists) {
        return prevList.map((e) => {
          if (e.id === optimisticElection.id || e._id === optimisticElection._id) {
            return optimisticElection;
          }
          if (optimisticElection.status === 'active') {
            return { ...e, status: 'closed' as const };
          }
          return e;
        });
      }
      return [optimisticElection, ...prevList];
    });

    try {
      const supaResult = await updateElectionApi(effectiveId, {
        ...sanitizedUpdated,
        updatedByActorName: actorName,
        updatedByActorRole: actorRole,
        updatedByUserId: actorUserId,
      } as Partial<Election>);

      if (!supaResult.success) {
        throw new Error(supaResult.error || 'Failed to save election settings.');
      }

      const finalElection: Election = supaResult.election || optimisticElection;
      if (finalElection.status === 'active' || finalElection._id === prevElection._id || finalElection.id === prevElection.id || !prevElection._id) {
        setElection(finalElection);
      }
      setElections((prevList) =>
        prevList.map((e) =>
          e.id === finalElection.id || e._id === finalElection._id
            ? finalElection
            : finalElection.status === 'active'
            ? { ...e, status: 'closed' as const }
            : e
        )
      );

      const changes: string[] = [];
      (Object.keys(updated) as (keyof Election)[]).forEach((key) => {
        const pVal = prevElection[key];
        const nVal = finalElection[key];
        if (pVal !== nVal) {
          changes.push(`${String(key)}: '${String(pVal ?? '')}' ➔ '${String(nVal ?? '')}'`);
        }
      });

      const details = changes.length > 0
        ? `User ID: ${actorUserId} | Role: ${actorRole} | Changes: ${changes.join('; ')}`
        : `User ID: ${actorUserId} | Role: ${actorRole} | Saved Election Schedule & Global Settings directly in Database.`;

      await addAuditLog(
        'ELECTION_CONFIG_UPDATED',
        details,
        actorName,
        actorRole as any,
        'election'
      );

      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const channel = new BroadcastChannel('ivoting_global_settings_channel');
          channel.postMessage({ type: 'ELECTION_SETTINGS_UPDATED', data: finalElection });
          channel.close();
        } catch {}
      }

      window.dispatchEvent(new CustomEvent('ivoting_settings_updated', { detail: finalElection }));
      notifyCrudFeedback('success', 'Election settings saved and applied system-wide.');
      endOptimisticMutation(true);
    } catch (err: any) {
      setElection(prevElection);
      setElections(prevElections);
      const errMsg = err?.message || 'Failed to save election settings.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const deleteElection = async (id: string) => {
    const prevElections = elections;
    const prevElection = election;

    let optimisticNextActive: Election | null = null;
    const optimisticRemaining = elections.filter((e) => e.id !== id && e._id !== id);
    if (optimisticRemaining.length > 0) {
      optimisticNextActive = optimisticRemaining.find((e) => e.status === 'active') || optimisticRemaining[0];
    }

    beginOptimisticMutation();
    setElections(optimisticRemaining);
    if (optimisticNextActive) {
      setElection(optimisticNextActive);
    }

    try {
      const supaResult = await deleteElectionApi(id);
      if (!supaResult.success) {
        throw new Error(supaResult.error || 'Failed to delete election.');
      }

      const nextActive: Election | null = supaResult.election || optimisticNextActive;
      if (nextActive) {
        setElection(nextActive);
      }

      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const channel = new BroadcastChannel('ivoting_global_settings_channel');
          channel.postMessage({ type: 'ELECTION_DELETED', id, activeElection: nextActive });
          channel.close();
        } catch {}
      }
      window.dispatchEvent(new CustomEvent('ivoting_settings_updated', { detail: nextActive }));
      notifyCrudFeedback('success', 'Election record deleted successfully.');
      endOptimisticMutation(true);
    } catch (err: any) {
      setElections(prevElections);
      setElection(prevElection);
      const errMsg = err?.message || 'Failed to delete election.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const activateElection = async (id: string) => {
    const prevElections = elections;
    const prevElection = election;

    const target = elections.find((e) => e.id === id || e._id === id);
    const optimisticActivated: Election = target
      ? { ...target, status: 'active' as const }
      : election && (election.id === id || election._id === id)
      ? { ...election, status: 'active' as const }
      : { ...INITIAL_ELECTION, id, status: 'active' as const };

    beginOptimisticMutation();
    setElections((prev) =>
      prev.map((e) =>
        e.id === id || e._id === id ? { ...e, status: 'active' as const } : { ...e, status: 'closed' as const }
      )
    );
    setElection(optimisticActivated);

    try {
      const supaResult = await activateElectionApi(id);
      if (!supaResult.success) {
        throw new Error(supaResult.error || 'Failed to activate election.');
      }

      const activated: Election = supaResult.election || optimisticActivated;
      setElections((prev) =>
        prev.map((e) =>
          e.id === id || e._id === id ? activated : { ...e, status: 'closed' as const }
        )
      );
      setElection(activated);

      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const channel = new BroadcastChannel('ivoting_global_settings_channel');
          channel.postMessage({ type: 'ELECTION_ACTIVATED', data: activated });
          channel.close();
        } catch {}
      }
      window.dispatchEvent(new CustomEvent('ivoting_settings_updated', { detail: activated }));
      notifyCrudFeedback('success', `Election "${activated?.title || 'Selected Election'}" activated system-wide.`);
      endOptimisticMutation(true);
    } catch (err: any) {
      setElections(prevElections);
      setElection(prevElection);
      const errMsg = err?.message || 'Failed to activate election.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const resetElectionSettings = async () => {
    if (authSession.role !== 'admin') {
      const errMsg = 'Unauthorized: Only authorized Administrators can reset global system settings.';
      notifyCrudFeedback('error', errMsg);
      throw new Error(errMsg);
    }

    const actorUserId = authSession.user?.id || 'admin-1';
    const actorName = authSession.user?.name || 'System Administrator';
    const actorRole = 'Admin';
    const effectiveId = election.id || election._id || 'elec-default';

    const prevElection = election;
    const prevElections = elections;
    const optimisticReset: Election = { ...INITIAL_ELECTION, id: effectiveId, _id: effectiveId };

    beginOptimisticMutation();
    setElection(optimisticReset);
    setElections((prev) =>
      prev.map((e) => (e.id === effectiveId || e._id === effectiveId ? optimisticReset : e))
    );

    try {
      const supaResult = await resetElectionApi(effectiveId);
      if (!supaResult.success) {
        throw new Error(supaResult.error || 'Failed to reset election settings.');
      }

      const finalElection: Election = supaResult.election || optimisticReset;
      setElection(finalElection);
      setElections((prev) =>
        prev.map((e) => (e.id === effectiveId || e._id === effectiveId ? finalElection : e))
      );

      await addAuditLog(
        'ELECTION_CONFIG_RESET',
        `User ID: ${actorUserId} | Role: ${actorRole} | Reset all global settings directly in Database elections table to default configuration.`,
        actorName,
        actorRole as any,
        'election'
      );

      // Broadcast change across all active tabs/windows immediately
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const channel = new BroadcastChannel('ivoting_global_settings_channel');
          channel.postMessage({ type: 'ELECTION_SETTINGS_UPDATED', data: finalElection });
          channel.close();
        } catch {}
      }

      window.dispatchEvent(new CustomEvent('ivoting_settings_updated', { detail: finalElection }));
      notifyCrudFeedback('success', 'Election settings reset to default configuration.');
      endOptimisticMutation(true);
    } catch (err: any) {
      setElection(prevElection);
      setElections(prevElections);
      const errMsg = err?.message || 'Failed to reset election settings.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const startNewElection = async (data: {
    title: string;
    organization: string;
    description?: string;
    startDate?: string;
    endDate?: string;
    keepStaff?: boolean;
    keepPositions?: boolean;
  }): Promise<Election> => {
    const actorName = authSession.user?.name || 'Administrator';
    const newElectionId = `elec-${Date.now()}`;
    const sanitizedTitle = (data.title || 'New General Election').trim();
    const sanitizedOrg = (data.organization || 'Electoral Commission').trim();

    const newElectionObj: Election = {
      ...INITIAL_ELECTION,
      id: newElectionId,
      _id: newElectionId,
      title: sanitizedTitle,
      organization: sanitizedOrg,
      description: data.description ? data.description.trim() : 'Official electoral process.',
      startDate: data.startDate || new Date().toISOString(),
      endDate: data.endDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      status: 'upcoming',
      updatedAt: new Date().toISOString(),
    };

    const prevElection = election;
    const prevElections = elections;
    const prevVotes = votes;
    const prevVoters = voters;
    const prevCandidates = candidates;
    const prevPositions = positions;
    const prevCheckouts = checkouts;

    beginOptimisticMutation();
    setElection(newElectionObj);
    setElections((prev) => [newElectionObj, ...prev.map((e) => ({ ...e, status: 'closed' as const }))]);
    setVotes([]);
    setVoters([]);
    setCandidates([]);
    if (!data.keepPositions) {
      setPositions([]);
    }
    setCheckouts([]);

    try {
      const startRes = await fetch('/api/elections/start-new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const startJson = await startRes.json().catch(() => ({}));
      if (!startRes.ok || !startJson.success) {
        throw new Error(startJson.error || startJson.message || 'Failed to initialize new election.');
      }

      const persistedElection: Election = startJson.election || newElectionObj;
      setElection(persistedElection);
      setElections((prev) =>
        prev.map((e) => ((e.id || e._id) === newElectionId ? persistedElection : e))
      );

      await addAuditLog(
        'NEW_ELECTION_INITIALIZED',
        `Administrator ${actorName} initialized a new election: "${sanitizedTitle}" (${sanitizedOrg}). Previous voter roster and candidates reset.`,
        actorName,
        'Admin',
        'election'
      );

      notifyCrudFeedback('success', `New election "${persistedElection.title}" initialized and database refreshed.`);
      endOptimisticMutation(true);
      return persistedElection;
    } catch (err: any) {
      setElection(prevElection);
      setElections(prevElections);
      setVotes(prevVotes);
      setVoters(prevVoters);
      setCandidates(prevCandidates);
      setPositions(prevPositions);
      setCheckouts(prevCheckouts);
      const errMsg = err?.message || 'Failed to initialize new election.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const wipeAndResetAllTables = async (
    customTitle?: string,
    customOrg?: string,
    resetMeta?: {
      adminEmail?: string;
      adminName?: string;
      adminRole?: string;
      backupConfirmed?: boolean;
    }
  ): Promise<Election> => {
    const actorEmail = resetMeta?.adminEmail || authSession.user?.email || 'superadmin@gvox.gov';
    const actorName = resetMeta?.adminName || authSession.user?.name || 'Super Administrator';
    const actorRole = resetMeta?.adminRole || (authSession.user as any)?.role || 'super_admin';

    const prevAuditLogs = auditLogs;
    const prevCheckouts = checkouts;
    const prevElection = election;
    const prevElections = elections;
    const prevPositions = positions;
    const prevStaffList = staffList;
    const prevVoters = voters;
    const prevVotes = votes;
    const prevCandidates = candidates;

    const freshElectionId = `elec-${Date.now()}`;
    const optimisticFreshElection: Election = {
      ...INITIAL_ELECTION,
      id: freshElectionId,
      _id: freshElectionId,
      title: (customTitle || INITIAL_ELECTION.title).trim(),
      organization: (customOrg || INITIAL_ELECTION.organization).trim(),
      description: 'OFFICIAL DEMOCRATIC ELECTRONIC BALLOT PORTAL',
      status: 'active',
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      voterRegistrationStartDate: new Date().toISOString(),
      voterRegistrationEndDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date().toISOString(),
    };

    beginOptimisticMutation();
    setAuditLogs([
      {
        id: `audit-${Date.now()}`,
        action: 'SYSTEM_RESET_COMPLETED',
        details: `System reset executed by ${actorName}. All database tables and counters reset to zero.`,
        user: actorName,
        role: 'Super Administrator',
        target: 'system',
        timestamp: new Date().toISOString(),
      },
    ]);
    setCheckouts([]);
    setElection(optimisticFreshElection);
    setElections([optimisticFreshElection]);
    setPositions([]);
    setStaffList([]);
    setVoters([]);
    setVotes([]);
    setCandidates([]);

    // 1. Send atomic full system reset command to backend server endpoint
    let resetPayload: any = null;
    try {
      const res = await fetch('/api/system/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: customTitle,
          organization: customOrg,
          adminEmail: actorEmail,
          adminName: actorName,
          adminRole: actorRole,
          backupConfirmed: resetMeta?.backupConfirmed ?? true,
        }),
      });
      resetPayload = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(resetPayload?.error || resetPayload?.message || 'System reset failed.');
      }
    } catch (apiErr: any) {
      // 2. Fallback database wipe only if primary system/reset failed
      const supaRes = await wipeAllTablesApi(customTitle, customOrg);
      if (!supaRes.success) {
        setAuditLogs(prevAuditLogs);
        setCheckouts(prevCheckouts);
        setElection(prevElection);
        setElections(prevElections);
        setPositions(prevPositions);
        setStaffList(prevStaffList);
        setVoters(prevVoters);
        setVotes(prevVotes);
        setCandidates(prevCandidates);
        const errMsg = supaRes.error || apiErr?.message || 'Failed to wipe system tables.';
        notifyCrudFeedback('error', errMsg);
        endOptimisticMutation(false);
        throw new Error(errMsg);
      }
      resetPayload = supaRes;
    }

    const freshElectionObj: Election = resetPayload?.election || optimisticFreshElection;

    // 3. Clear cached election data and session-based election records in browser storage
    try {
      sessionStorage.removeItem('ivoting_active_voter');
      sessionStorage.removeItem('ivoting_voter_session');
      sessionStorage.removeItem('ivoting_ballot_draft');
      sessionStorage.removeItem('cached_stats');
      localStorage.removeItem('ivoting_voter_auth');
      localStorage.removeItem('ivoting_cached_results');
    } catch {
      // safe storage access
    }

    setElection(freshElectionObj);
    setElections([freshElectionObj]);

    notifyCrudFeedback('success', 'All database tables wiped and system reset cleanly.');
    endOptimisticMutation(true);

    return freshElectionObj;
  };

  const registerAdmin = async (data: {
    name: string;
    email: string;
    username?: string;
    password?: string;
    phone?: string;
    department?: string;
    role?: 'super_admin' | 'admin';
    status?: 'active' | 'disabled';
  }) => {
    const cleanEmail = data.email.trim().toLowerCase();
    const cleanUsername = (data.username?.trim() || data.email.trim().split('@')[0]).toLowerCase();

    // 1. Check whether email already exists in admin table
    const existingByEmail = admins.find((a) => a.email && a.email.trim().toLowerCase() === cleanEmail);
    if (existingByEmail) {
      const msg = 'This email address is already registered to an administrator account.';
      notifyCrudFeedback('error', msg);
      throw new Error(msg);
    }

    // 2. Check whether email already exists in staff table (Cross-System Validation)
    const existingInStaff = staffList.find((s) => s.email && s.email.trim().toLowerCase() === cleanEmail);
    if (existingInStaff) {
      const msg = 'This email address is already in use within the system and cannot be registered again.';
      notifyCrudFeedback('error', msg);
      throw new Error(msg);
    }

    const existingByUsername = admins.find(
      (a) => a.username && a.username.trim().toLowerCase() === cleanUsername
    );
    if (existingByUsername) {
      const msg = `Duplicate Error: Username "@${cleanUsername}" is already assigned to another administrator.`;
      notifyCrudFeedback('error', msg);
      throw new Error(msg);
    }

    const formattedPhone = data.phone?.trim() && data.phone.trim() !== 'N/A'
      ? formatNigerianPhone(data.phone)
      : 'N/A';

    const newAdmin: Admin = {
      id: `admin-${Date.now()}`,
      name: data.name.trim(),
      email: data.email.trim(),
      username: data.username?.trim() || data.email.trim().split('@')[0],
      password: data.password || 'admin123',
      phone: formattedPhone,
      department: data.department?.trim() || 'Electoral Commission Board',
      role: data.role || 'admin',
      status: data.status || 'active',
      createdAt: new Date().toISOString(),
      lastLogin: new Date().toISOString(),
    };

    const prevAdmins = admins;
    beginOptimisticMutation();
    setAdmins((prev) => [newAdmin, ...prev.filter((a) => a.id !== newAdmin.id)]);

    let persistedAdmin: Admin = newAdmin;
    try {
      const response = await fetch('/api/admins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newAdmin),
      });
      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || !resJson.success) {
        throw new Error(resJson.message || resJson.error || 'Failed to create administrator account.');
      }
      if (resJson.admin || resJson.data) {
        persistedAdmin = resJson.admin || resJson.data;
      }

      setAdmins((prev) => {
        const exists = prev.some((a) => a.id === newAdmin.id || a.id === persistedAdmin.id);
        if (!exists) return [persistedAdmin, ...prev];
        return prev.map((a) => (a.id === newAdmin.id || a.id === persistedAdmin.id ? persistedAdmin : a));
      });
      addAuditLog('ADMIN_ACCOUNT_REGISTERED', `Signup completed for administrator ${persistedAdmin.name} (${persistedAdmin.email}).`, undefined, 'Admin', 'auth');
      notifyCrudFeedback('success', `Administrator "${persistedAdmin.name}" created and saved.`);
      endOptimisticMutation(true);
      return persistedAdmin;
    } catch (apiErr: any) {
      setAdmins(prevAdmins);
      const errMsg = apiErr?.message || 'Failed to create administrator account.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const updateAdmin = async (id: string, updated: Partial<Admin>) => {
    const existingAdmin = admins.find((a) => a.id === id);
    if (!existingAdmin) return;

    const sanitizedUpdated = sanitizePayloadUppercase(updated);
    if (sanitizedUpdated.email) {
      const cleanEmail = sanitizedUpdated.email.trim().toLowerCase();
      const duplicateAdmin = admins.some((a) => a.id !== id && a.email && a.email.trim().toLowerCase() === cleanEmail);
      if (duplicateAdmin) {
        const msg = 'This email address is already registered to an administrator account.';
        notifyCrudFeedback('error', msg);
        throw new Error(msg);
      }
      const duplicateStaff = staffList.some((s) => s.email && s.email.trim().toLowerCase() === cleanEmail);
      if (duplicateStaff) {
        const msg = 'This email address is already in use within the system and cannot be registered again.';
        notifyCrudFeedback('error', msg);
        throw new Error(msg);
      }
    }

    const nextAdmin: Admin = { ...existingAdmin, ...sanitizedUpdated };
    const prevAdmins = admins;
    const prevAuthSession = authSession;

    beginOptimisticMutation();
    setAdmins((prev) => prev.map((a) => (a.id === id ? nextAdmin : a)));
    if (authSession.user && authSession.user.id === id) {
      if (sanitizedUpdated.status === 'disabled') {
        setAuthSession({ role: 'guest', user: null });
      } else {
        setAuthSession((prev) => ({
          ...prev,
          user: { ...prev.user, ...nextAdmin } as Admin,
        }));
      }
    }

    try {
      const response = await fetch(`/api/admins/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextAdmin),
      });
      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || !resJson.success) {
        throw new Error(resJson.message || resJson.error || 'Failed to update administrator account.');
      }

      const savedAdmin: Admin = resJson.admin || resJson.data || nextAdmin;
      setAdmins((prev) => prev.map((a) => (a.id === id ? savedAdmin : a)));

      addAuditLog(
        'ADMIN_ACCOUNT_UPDATED',
        `Updated account profile & privileges for administrator ${savedAdmin.name} (${savedAdmin.email}).`,
        undefined,
        'Admin',
        'auth'
      );

      if (prevAuthSession.user && prevAuthSession.user.id === id) {
        if (sanitizedUpdated.status === 'disabled') {
          setAuthSession({ role: 'guest', user: null });
        } else {
          setAuthSession({
            ...prevAuthSession,
            user: { ...prevAuthSession.user, ...savedAdmin } as Admin,
          });
        }
      }

      notifyCrudFeedback('success', `Administrator "${savedAdmin.name}" updated successfully.`);
      endOptimisticMutation(true);
    } catch (err: any) {
      setAdmins(prevAdmins);
      setAuthSession(prevAuthSession);
      const errMsg = err?.message || 'Failed to update administrator account.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const toggleAdminStatus = async (id: string, targetStatus?: 'active' | 'disabled') => {
    const currentAdmin = admins.find((a) => a.id === id);
    if (!currentAdmin) return;

    const nextStatus: 'active' | 'disabled' = targetStatus
      ? targetStatus
      : currentAdmin.status === 'disabled'
      ? 'active'
      : 'disabled';

    const prevAdmins = admins;
    const prevAuthSession = authSession;

    beginOptimisticMutation();
    setAdmins((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status: nextStatus } : a))
    );
    if (authSession.user && authSession.user.id === id && nextStatus === 'disabled') {
      setAuthSession({ role: 'guest', user: null });
    }

    try {
      const response = await fetch(`/api/admins/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || !resJson.success) {
        throw new Error(resJson.message || resJson.error || 'Failed to update administrator status.');
      }

      const actionLog = nextStatus === 'active' ? 'ADMIN_ACCOUNT_ENABLED' : 'ADMIN_ACCOUNT_DISABLED';
      const detailLog =
        nextStatus === 'active'
          ? `Super Admin enabled administrator account for ${currentAdmin.name} (${currentAdmin.email}). System login restored.`
          : `Super Admin disabled administrator account for ${currentAdmin.name} (${currentAdmin.email}). System login access revoked immediately.`;

      addAuditLog(actionLog, detailLog, undefined, 'Admin', 'auth');

      notifyCrudFeedback(
        'success',
        `Administrator "${currentAdmin.name}" ${nextStatus === 'active' ? 'enabled' : 'disabled'}.`
      );
      endOptimisticMutation(true);
    } catch (err: any) {
      setAdmins(prevAdmins);
      setAuthSession(prevAuthSession);
      const errMsg = err?.message || 'Failed to update administrator status.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const deleteAdmin = async (id: string) => {
    const found = admins.find((a) => a.id === id);
    if (!found) return;

    const prevAdmins = admins;
    const prevAuthSession = authSession;

    beginOptimisticMutation();
    setAdmins((prev) => prev.filter((a) => a.id !== id));
    if (authSession.user && authSession.user.id === id) {
      setAuthSession({ role: 'guest', user: null });
    }

    try {
      const response = await fetch(`/api/admins/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || !resJson.success) {
        throw new Error(resJson.message || resJson.error || 'Failed to delete administrator account.');
      }

      addAuditLog('ADMIN_ACCOUNT_DELETED', `Permanently deleted administrator account for ${found.name} (${found.email}).`, undefined, 'Admin', 'auth');
      notifyCrudFeedback('success', `Administrator "${found.name}" deleted permanently.`);
      endOptimisticMutation(true);
    } catch (err: any) {
      setAdmins(prevAdmins);
      setAuthSession(prevAuthSession);
      const errMsg = err?.message || 'Failed to delete administrator account.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const registerStaff = async (data: Omit<Staff, 'id' | 'registeredCount' | 'createdAt'>) => {
    const cleanEmail = (data.email || '').trim().toLowerCase();

    const existingInStaff = staffList.find((s) => s.email && s.email.trim().toLowerCase() === cleanEmail);
    if (existingInStaff) {
      const msg = 'This email address is already registered to a staff account.';
      notifyCrudFeedback('error', msg);
      throw new Error(msg);
    }

    const existingInAdmin = admins.find((a) => a.email && a.email.trim().toLowerCase() === cleanEmail);
    if (existingInAdmin) {
      const msg = 'This email address is already in use within the system and cannot be registered again.';
      notifyCrudFeedback('error', msg);
      throw new Error(msg);
    }

    const sanitizedData = sanitizePayloadUppercase(data);
    const newStaff: Staff = {
      status: 'active',
      role: data.role || 'Electoral Officer',
      ...sanitizedData,
      id: `staff-${Date.now()}`,
      registeredCount: 0,
      createdAt: new Date().toISOString(),
    };

    const prevStaffList = staffList;
    beginOptimisticMutation();
    setStaffList((prev) => [newStaff, ...prev.filter((s) => s.id !== newStaff.id)]);

    let savedStaff: Staff = newStaff;
    try {
      const response = await fetch('/api/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newStaff),
      });
      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || !resJson.success) {
        throw new Error(resJson.message || resJson.error || 'Failed to create staff account.');
      }
      if (resJson.staff || resJson.data) {
        savedStaff = resJson.staff || resJson.data;
      }

      setStaffList((prev) => {
        const exists = prev.some((s) => s.id === newStaff.id || s.id === savedStaff.id);
        if (!exists) return [savedStaff, ...prev];
        return prev.map((s) => (s.id === newStaff.id || s.id === savedStaff.id ? savedStaff : s));
      });
      addAuditLog('STAFF_ACCOUNT_REGISTERED', `Registered staff member ${savedStaff.name} (${savedStaff.staffId}).`, authSession.user?.name || 'Admin', 'Admin', 'staff');
      notifyCrudFeedback('success', `Staff account "${savedStaff.name}" created and saved.`);
      endOptimisticMutation(true);
      return savedStaff;
    } catch (apiErr: any) {
      setStaffList(prevStaffList);
      const errMsg = apiErr?.message || 'Failed to create staff account.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const updateStaff = async (id: string, updatedData: Partial<Staff>) => {
    const existingStaff = staffList.find((s) => s.id === id);
    if (!existingStaff) return;

    const sanitizedUpdated = sanitizePayloadUppercase(updatedData);
    if (sanitizedUpdated.email) {
      const cleanEmail = sanitizedUpdated.email.trim().toLowerCase();
      const duplicateStaff = staffList.some((s) => s.id !== id && s.staffId !== id && s.email && s.email.trim().toLowerCase() === cleanEmail);
      if (duplicateStaff) {
        const msg = 'This email address is already registered to a staff account.';
        notifyCrudFeedback('error', msg);
        throw new Error(msg);
      }
      const duplicateAdmin = admins.some((a) => a.email && a.email.trim().toLowerCase() === cleanEmail);
      if (duplicateAdmin) {
        const msg = 'This email address is already in use within the system and cannot be registered again.';
        notifyCrudFeedback('error', msg);
        throw new Error(msg);
      }
    }

    const mergedStaff: Staff = { ...existingStaff, ...sanitizedUpdated };
    const prevStaffList = staffList;
    const prevAuthSession = authSession;

    beginOptimisticMutation();
    setStaffList((prev) => prev.map((s) => (s.id === id ? mergedStaff : s)));
    if (authSession.role === 'staff' && authSession.user?.id === id) {
      if (mergedStaff.status === 'disabled') {
        setAuthSession({ role: 'guest', user: null });
      } else {
        setAuthSession((prev) => ({
          ...prev,
          user: { ...prev.user, ...mergedStaff } as Staff,
        }));
      }
    }

    try {
      const response = await fetch(`/api/staff/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mergedStaff),
      });
      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || !resJson.success) {
        throw new Error(resJson.message || resJson.error || 'Failed to update staff account.');
      }

      const savedStaff: Staff = resJson.staff || resJson.data || mergedStaff;
      setStaffList((prev) => prev.map((s) => (s.id === id ? savedStaff : s)));

      if (prevAuthSession.role === 'staff' && prevAuthSession.user?.id === id) {
        if (savedStaff.status === 'disabled') {
          setAuthSession({ role: 'guest', user: null });
        } else {
          setAuthSession({
            ...prevAuthSession,
            user: { ...prevAuthSession.user, ...savedStaff } as Staff,
          });
        }
      }

      addAuditLog(
        'STAFF_ACCOUNT_UPDATED',
        `Updated staff account profile for ${savedStaff.name} (${savedStaff.email}). Role: ${savedStaff.role || 'Electoral Officer'}, Status: ${savedStaff.status}.`,
        authSession.user?.name || 'Admin',
        'Admin',
        'staff'
      );

      notifyCrudFeedback('success', `Staff account "${savedStaff.name}" updated successfully.`);
      endOptimisticMutation(true);
    } catch (err: any) {
      setStaffList(prevStaffList);
      setAuthSession(prevAuthSession);
      const errMsg = err?.message || 'Failed to update staff account.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const toggleStaffStatus = async (id: string, targetStatus?: 'active' | 'disabled') => {
    const currentStaff = staffList.find((s) => s.id === id);
    if (!currentStaff) return;

    const nextStatus: 'active' | 'disabled' = targetStatus
      ? targetStatus
      : currentStaff.status === 'disabled'
      ? 'active'
      : 'disabled';

    const prevStaffList = staffList;
    const prevAuthSession = authSession;

    beginOptimisticMutation();
    setStaffList((prev) =>
      prev.map((s) => (s.id === id ? { ...s, status: nextStatus } : s))
    );
    if (authSession.role === 'staff' && authSession.user?.id === id && nextStatus === 'disabled') {
      setAuthSession({ role: 'guest', user: null });
    }

    try {
      const response = await fetch(`/api/staff/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || !resJson.success) {
        throw new Error(resJson.message || resJson.error || 'Failed to update staff status.');
      }

      const actionLog = nextStatus === 'active' ? 'STAFF_ACCOUNT_ENABLED' : 'STAFF_ACCOUNT_DISABLED';
      const detailLog =
        nextStatus === 'active'
          ? `Administrator enabled electoral staff account for ${currentStaff.name} (${currentStaff.email}). System login access restored.`
          : `Administrator disabled electoral staff account for ${currentStaff.name} (${currentStaff.email}). System login access revoked immediately.`;

      addAuditLog(actionLog, detailLog, authSession.user?.name || 'Admin', 'Admin', 'staff');

      notifyCrudFeedback(
        'success',
        `Staff account "${currentStaff.name}" ${nextStatus === 'active' ? 'enabled' : 'disabled'}.`
      );
      endOptimisticMutation(true);
    } catch (err: any) {
      setStaffList(prevStaffList);
      setAuthSession(prevAuthSession);
      const errMsg = err?.message || 'Failed to update staff status.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const deleteStaff = async (id: string) => {
    const found = staffList.find((s) => s.id === id);
    if (!found) return;

    const prevStaffList = staffList;
    const prevAuthSession = authSession;

    beginOptimisticMutation();
    setStaffList((prev) => prev.filter((s) => s.id !== id));
    if (authSession.role === 'staff' && authSession.user?.id === id) {
      setAuthSession({ role: 'guest', user: null });
    }

    try {
      const response = await fetch(`/api/staff/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || !resJson.success) {
        throw new Error(resJson.message || resJson.error || 'Failed to delete staff account.');
      }

      addAuditLog(
        'STAFF_ACCOUNT_DELETED',
        `Permanently deleted staff member account for ${found.name} (${found.email}) from Supabase database. Access permanently revoked.`,
        authSession.user?.name || 'Admin',
        'Admin',
        'staff'
      );

      notifyCrudFeedback('success', `Staff account "${found.name}" deleted permanently.`);
      endOptimisticMutation(true);
    } catch (err: any) {
      setStaffList(prevStaffList);
      setAuthSession(prevAuthSession);
      const errMsg = err?.message || 'Failed to delete staff account.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const registerVoter = async (data: {
    voterId?: string;
    fullName?: string;
    name?: string;
    gender?: string;
    dateOfBirth?: string | Date;
    phoneNumber?: string;
    phone?: string;
    email: string;
    address?: string;
    department?: string;
    passportPhoto?: string;
    photo?: string;
    cameraDeviceUsed?: string;
    cameraType?: string;
    voterPin?: string;
    pin?: string;
    status?: 'active' | 'registered' | 'disabled';
  }) => {
    const rejectVoterRegistration = (msg: string): never => {
      notifyCrudFeedback('error', msg);
      throw new Error(msg);
    };

    if (isWorkClosed) {
      rejectVoterRegistration('Electoral Operations are currently CLOSED by the Administrator ("Work Close" power lock active). Staff work is suspended.');
    }

    if (!isVoterRegistrationOpen) {
      rejectVoterRegistration('Voter registration window is currently closed according to the election schedule.');
    }

    if (authSession.role === 'staff' && authSession.user) {
      const currentStaff = staffList.find((s) => s.id === authSession.user?.id);
      if (currentStaff && currentStaff.status === 'disabled') {
        rejectVoterRegistration('Your staff account is currently deactivated by the Administrator.');
      }
    }

    const assignedFullName = (data.fullName || data.name || '').trim();
    const assignedVoterId = (data.voterId && data.voterId.trim() ? data.voterId.trim() : generateShortVoterId(assignedFullName, voters)).trim();
    const cleanEmail = (data.email || '').trim().toLowerCase();
    const rawPhone = (data.phoneNumber || data.phone || '').trim();
    const formattedVoterPhone = rawPhone ? formatNigerianPhone(rawPhone) : '';

    // 1. Check for duplicate Voter ID
    if (assignedVoterId) {
      const dupId = voters.some(
        (v) => v && v.voterId && v.voterId.trim().toLowerCase() === assignedVoterId.toLowerCase()
      );
      if (dupId) {
        rejectVoterRegistration('Voter already exists in the system.');
      }
    }

    // 2. Check for duplicate email address
    if (cleanEmail) {
      const dupEmail = voters.some(
        (v) => v && v.email && v.email.trim().toLowerCase() === cleanEmail
      );
      if (dupEmail) {
        rejectVoterRegistration('Voter already exists in the system.');
      }
    }

    // 3. Check for duplicate phone number
    if (formattedVoterPhone && formattedVoterPhone !== 'N/A') {
      const dupPhone = voters.some((v) => {
        const p = v?.phoneNumber || v?.phone;
        return p && formatNigerianPhone(p) === formattedVoterPhone;
      });
      if (dupPhone) {
        rejectVoterRegistration('Voter already exists in the system.');
      }
    }

    const plainPin = (data.voterPin || data.pin || Math.floor(100000 + Math.random() * 900000).toString()).trim();
    const pinHash = `$2a$10$${Math.random().toString(36).substring(2)}${Math.random().toString(36).substring(2)}`;
    const staffName = authSession.role === 'staff' && authSession.user ? authSession.user.name : 'Registration Officer';
    const staffId = authSession.role === 'staff' && authSession.user ? authSession.user.id : undefined;
    const passportPhoto = data.passportPhoto || data.photo || '';
    const registrationDate = new Date().toISOString();

    const newVoter: Voter = {
      id: `vtr-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      voterId: assignedVoterId,
      fullName: assignedFullName,
      name: assignedFullName,
      gender: data.gender || 'Not Specified',
      dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth).toISOString() : undefined,
      phoneNumber: formattedVoterPhone || rawPhone,
      phone: formattedVoterPhone || rawPhone,
      email: cleanEmail,
      address: data.address || '',
      department: data.department?.trim() || 'General Electoral Roll',
      passportPhoto: passportPhoto,
      photo: passportPhoto,
      cameraDeviceUsed: data.cameraDeviceUsed || data.cameraType || 'Device Camera',
      cameraType: data.cameraDeviceUsed || data.cameraType || 'Device Camera',

      voterPin: plainPin,
      pin: plainPin,
      pinHash,

      hasVoted: false,
      votingStatus: 'Not Voted',
      voting_status: 'not_voted',
      votedAt: undefined,

      registrationDate: registrationDate,
      registeredAt: registrationDate,
      registeredByStaffName: staffName,
      registeredByStaffId: staffId,
      status: (data.status as any) || 'registered',
    };

    const prevVoters = voters;
    const prevStaffList = staffList;
    const activeStaffId = authSession.role === 'staff' && authSession.user ? authSession.user.id : undefined;

    beginOptimisticMutation();
    setVoters((prev) => [
      newVoter,
      ...prev.filter((v) => v.id !== newVoter.id && v.voterId !== newVoter.voterId),
    ]);
    if (activeStaffId) {
      setStaffList((prev) =>
        prev.map((s) => (s.id === activeStaffId ? { ...s, registeredCount: s.registeredCount + 1 } : s))
      );
    }

    try {
      const response = await fetch('/api/voters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newVoter, staffId, staffName }),
      });

      const resData = await response.json().catch(() => ({}));
      if (!response.ok || !resData.success) {
        throw new Error(resData.error || resData.message || 'Voter registration rejected by server.');
      }

      const persistedVoter: Voter = resData.voter || newVoter;
      const resolvedPin: string = resData.plainPin || plainPin;

      setVoters((prev) => [
        persistedVoter,
        ...prev.filter(
          (v) =>
            v.id !== newVoter.id &&
            v.id !== persistedVoter.id &&
            v.voterId !== persistedVoter.voterId
        ),
      ]);

      addAuditLog(
        'VOTER_REGISTERED',
        `Registered new voter ${persistedVoter.fullName || persistedVoter.name} (${persistedVoter.voterId}) with camera photo and confidential PIN.`,
        staffName,
        'Staff',
        'voter'
      );

      notifyCrudFeedback(
        'success',
        `Voter "${persistedVoter.fullName || persistedVoter.name}" (${persistedVoter.voterId}) registered and saved.`
      );
      endOptimisticMutation(true);

      return { voter: persistedVoter, plainPin: resolvedPin };
    } catch (err: any) {
      setVoters(prevVoters);
      setStaffList(prevStaffList);
      const errMsg = err?.message || 'Voter registration rejected by server.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const batchRegisterVoters = async (
    votersList: Array<{ name: string; email: string; phone: string; department: string; status?: 'active' | 'disabled' }>
  ) => {
    if (isWorkClosed) {
      const msg = 'Electoral Operations are currently CLOSED by the Administrator ("Work Close" power lock active). Staff work is suspended.';
      notifyCrudFeedback('error', msg);
      throw new Error(msg);
    }

    if (!isVoterRegistrationOpen) {
      const msg = 'Voter registration window is currently closed according to the election schedule.';
      notifyCrudFeedback('error', msg);
      throw new Error(msg);
    }

    const staffName = authSession.role === 'staff' && authSession.user ? authSession.user.name : 'Electoral Desk';
    const staffId = authSession.role === 'staff' && authSession.user ? authSession.user.id : undefined;

    const newVoters: Voter[] = [];

    for (const data of votersList) {
      const voterId = generateShortVoterId(data.name, [...voters, ...newVoters]);
      const plainPin = Math.floor(100000 + Math.random() * 900000).toString();
      const pinHash = `$2a$10$${Math.random().toString(36).substring(2)}${Math.random().toString(36).substring(2)}`;
      const formattedVoterPhone = formatNigerianPhone(data.phone);

      newVoters.push({
        id: `vtr-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
        voterId,
        fullName: data.name.trim(),
        name: data.name.trim(),
        email: data.email.trim(),
        phone: formattedVoterPhone,
        department: data.department.trim(),
        pin: plainPin,
        pinHash,
        status: data.status || 'active',
        votingStatus: 'Not Voted',
        hasVoted: false,
        registeredByStaffName: staffName,
        registeredAt: new Date().toISOString(),
      });
    }

    const prevVoters = voters;
    const prevStaffList = staffList;
    const tempIds = new Set(newVoters.map((v) => v.id));

    beginOptimisticMutation();
    setVoters((prev) => [...newVoters, ...prev]);
    if (staffId) {
      setStaffList((prev) =>
        prev.map((s) => (s.id === staffId ? { ...s, registeredCount: s.registeredCount + newVoters.length } : s))
      );
    }

    try {
      const batchRes = await fetch('/api/voters/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voters: newVoters, staffId }),
      });
      const batchJson = await batchRes.json().catch(() => ({}));
      if (!batchRes.ok || !batchJson.success) {
        throw new Error(batchJson.error || batchJson.message || 'Batch voter registration rejected by server.');
      }

      const syncedVoters: Voter[] = Array.isArray(batchJson.voters) && batchJson.voters.length > 0 ? batchJson.voters : newVoters;
      const syncedIds = new Set(syncedVoters.map((v) => v.id));
      const syncedVoterIds = new Set(syncedVoters.map((v) => v.voterId).filter(Boolean));

      setVoters((prev) => [
        ...syncedVoters,
        ...prev.filter((v) => !tempIds.has(v.id) && !syncedIds.has(v.id) && !syncedVoterIds.has(v.voterId)),
      ]);
      if (staffId && syncedVoters.length !== newVoters.length) {
        setStaffList((prev) =>
          prev.map((s) =>
            s.id === staffId
              ? { ...s, registeredCount: s.registeredCount - newVoters.length + syncedVoters.length }
              : s
          )
        );
      }

      addAuditLog('BATCH_VOTERS_REGISTERED', `Batch registered ${syncedVoters.length} voters.`, staffName, 'Staff', 'voter');
      notifyCrudFeedback('success', `${syncedVoters.length} voters batch-registered and saved.`);
      endOptimisticMutation(true);

      return { count: syncedVoters.length, voters: syncedVoters };
    } catch (err: any) {
      setVoters(prevVoters);
      setStaffList(prevStaffList);
      const errMsg = err?.message || 'Batch voter registration rejected by server.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const updateVoter = async (id: string, updatedData: Partial<Voter>) => {
    const existingVoter = voters.find((v) => v.id === id || v.voterId === id);
    if (!existingVoter) return;

    const sanitizedUpdated = sanitizePayloadUppercase(updatedData);
    const mergedVoter: Voter = { ...existingVoter, ...sanitizedUpdated };

    const prevVoters = voters;
    const prevAuthSession = authSession;

    beginOptimisticMutation();
    setVoters((prev) => prev.map((v) => (v.id === existingVoter.id ? mergedVoter : v)));
    if (authSession.role === 'voter' && (authSession.user?.id === existingVoter.id || authSession.user?.id === id)) {
      if (mergedVoter.status === 'disabled') {
        setAuthSession({ role: 'guest', user: null });
      } else {
        setAuthSession((prev) => ({
          ...prev,
          user: mergedVoter,
        }));
      }
    }

    try {
      const response = await fetch(`/api/voters/${encodeURIComponent(existingVoter.id || id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mergedVoter),
      });
      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || resJson.success === false) {
        throw new Error(resJson.error || resJson.message || 'Failed to save voter changes.');
      }

      const savedVoter: Voter = resJson.voter || resJson.data || mergedVoter;
      setVoters((prev) => prev.map((v) => (v.id === existingVoter.id ? savedVoter : v)));

      if (prevAuthSession.role === 'voter' && (prevAuthSession.user?.id === existingVoter.id || prevAuthSession.user?.id === id)) {
        if (savedVoter.status === 'disabled') {
          setAuthSession({ role: 'guest', user: null });
        } else {
          setAuthSession({
            ...prevAuthSession,
            user: savedVoter,
          });
        }
      }

      const actorName = authSession.user?.name || 'Administrator';
      const actorRole: AuditLog['actorRole'] = authSession.role === 'staff' ? 'Staff' : 'Admin';

      addAuditLog(
        'VOTER_UPDATED',
        `Updated voter record for ${savedVoter?.name || savedVoter?.fullName || 'Voter'} (${savedVoter?.voterId || ''}).`,
        actorName,
        actorRole,
        'voter'
      );

      notifyCrudFeedback('success', `Voter "${savedVoter?.name || savedVoter?.fullName || savedVoter?.voterId}" updated and saved.`);
      endOptimisticMutation(true);
    } catch (err: any) {
      setVoters(prevVoters);
      setAuthSession(prevAuthSession);
      const errMsg = err?.message || 'Failed to save voter changes.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const toggleVoterStatus = async (id: string, targetStatus?: 'active' | 'disabled') => {
    const currentVoter = voters.find((v) => v.id === id || v.voterId === id);
    if (!currentVoter) return;

    const nextStatus: 'active' | 'disabled' = targetStatus
      ? targetStatus
      : currentVoter.status === 'disabled'
      ? 'active'
      : 'disabled';

    const prevVoters = voters;
    const prevAuthSession = authSession;

    beginOptimisticMutation();
    setVoters((prev) =>
      prev.map((v) => (v.id === currentVoter.id ? { ...v, status: nextStatus } : v))
    );
    if (authSession.role === 'voter' && authSession.user?.id === currentVoter.id && nextStatus === 'disabled') {
      setAuthSession({ role: 'guest', user: null });
    }

    try {
      const response = await fetch(`/api/voters/${encodeURIComponent(currentVoter.id || id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || resJson.success === false) {
        throw new Error(resJson.error || resJson.message || 'Failed to update voter status.');
      }

      const resolvedStatus = (resJson.voter?.status || nextStatus) as Voter['status'];
      if (resolvedStatus !== nextStatus) {
        setVoters((prev) =>
          prev.map((v) => (v.id === currentVoter.id ? { ...v, status: resolvedStatus } : v))
        );
      }

      const actorName = authSession.user?.name || 'Administrator';
      const actorRole: AuditLog['actorRole'] = authSession.role === 'staff' ? 'Staff' : 'Admin';

      const actionLog = nextStatus === 'active' ? 'VOTER_ENABLED' : 'VOTER_DISABLED';
      const detailLog =
        nextStatus === 'active'
          ? `Authorized ${actorRole} enabled voter account for ${currentVoter?.name || 'Voter'} (${currentVoter?.voterId || ''}). Login and voting access restored.`
          : `Authorized ${actorRole} disabled voter account for ${currentVoter?.name || 'Voter'} (${currentVoter?.voterId || ''}). Login and voting access revoked immediately.`;

      addAuditLog(actionLog, detailLog, actorName, actorRole, 'voter');

      notifyCrudFeedback(
        'success',
        `Voter "${currentVoter?.name || currentVoter?.voterId}" ${nextStatus === 'active' ? 'enabled' : 'disabled'} successfully.`
      );
      endOptimisticMutation(true);
    } catch (err: any) {
      setVoters(prevVoters);
      setAuthSession(prevAuthSession);
      const errMsg = err?.message || 'Failed to update voter status.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const deleteVoter = async (id: string) => {
    const found = voters.find((v) => v.id === id || v.voterId === id);
    if (!found) return;

    const prevVoters = voters;
    const prevAuthSession = authSession;

    beginOptimisticMutation();
    setVoters((prev) => prev.filter((v) => v.id !== found.id));
    if (authSession.role === 'voter' && authSession.user?.id === found.id) {
      setAuthSession({ role: 'guest', user: null });
    }

    try {
      const response = await fetch(`/api/voters/${encodeURIComponent(found.id || id)}`, { method: 'DELETE' });
      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || resJson.success === false) {
        throw new Error(resJson.error || resJson.message || 'Failed to delete voter record.');
      }

      const actorName = authSession.user?.name || 'Administrator';
      const actorRole: AuditLog['actorRole'] = authSession.role === 'staff' ? 'Staff' : 'Admin';

      addAuditLog(
        'VOTER_DELETED',
        `Permanently deleted voter record for ${found?.name || 'Voter'} (${found?.voterId || ''}).`,
        actorName,
        actorRole,
        'voter'
      );

      notifyCrudFeedback('success', `Voter "${found?.name || found?.voterId}" deleted permanently.`);
      endOptimisticMutation(true);
    } catch (err: any) {
      setVoters(prevVoters);
      setAuthSession(prevAuthSession);
      const errMsg = err?.message || 'Failed to delete voter record.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const regenerateVoterPin = async (voterId: string) => {
    const newPin = Math.floor(100000 + Math.random() * 900000).toString();
    const newPinHash = `$2a$10$${Math.random().toString(36).substring(2)}[REGENERATED]`;
    const targetVoter = voters.find((v) => v && (v.voterId === voterId || v.id === voterId));

    if (!targetVoter) {
      const errMsg = 'Voter record not found for PIN regeneration.';
      notifyCrudFeedback('error', errMsg);
      throw new Error(errMsg);
    }

    const prevVoters = voters;
    beginOptimisticMutation();
    setVoters((prev) =>
      prev.map((v) => {
        if (v && (v.id === targetVoter.id || v.voterId === voterId)) {
          return {
            ...v,
            pin: newPin,
            voterPin: newPin,
            pinHash: newPinHash,
          };
        }
        return v;
      })
    );

    try {
      const response = await fetch(`/api/voters/${encodeURIComponent(targetVoter.id)}/pin`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pin: newPin,
          pinHash: newPinHash,
        }),
      });
      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || resJson.success === false) {
        throw new Error(resJson.error || resJson.message || 'Failed to regenerate voter PIN.');
      }

      const savedPin = resJson.plainPin || resJson.pin || newPin;
      if (savedPin !== newPin) {
        setVoters((prev) =>
          prev.map((v) => {
            if (v && (v.id === targetVoter.id || v.voterId === voterId)) {
              return {
                ...v,
                pin: savedPin,
                voterPin: savedPin,
                pinHash: newPinHash,
              };
            }
            return v;
          })
        );
      }

      addAuditLog('VOTER_PIN_REGENERATED', `Regenerated secure PIN for voter ID ${targetVoter.voterId || voterId}.`, undefined, 'Staff', 'voter');
      notifyCrudFeedback('success', `New voting PIN generated and saved for ${targetVoter.name || targetVoter.voterId}.`);
      endOptimisticMutation(true);

      return savedPin;
    } catch (err: any) {
      setVoters(prevVoters);
      const errMsg = err?.message || 'Failed to regenerate voter PIN.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const refreshCandidates = async (): Promise<Candidate[]> => {
    try {
      const res = await fetch('/api/candidates', { cache: 'no-store' });
      const data = await res.json();
      if (data.success && Array.isArray(data.candidates)) {
        setCandidates(data.candidates);
        return data.candidates;
      }
    } catch (err) {
      console.warn('Error refreshing candidates:', err);
    }
    return candidates;
  };

  const syncAutoRegisteredVoterInState = (autoReg?: AutoVoterRegistrationResult) => {
    if (!autoReg?.voter) return;
    const v = autoReg.voter;
    setVoters((prev) => [v, ...prev.filter((item) => item.id !== v.id && item.voterId !== v.voterId)]);
  };

  const addCandidate = async (data: Omit<Candidate, 'id' | 'votesCount'>) => {
    // 1. Client-side validation against current candidates
    const validation = validateCandidateRegistration(
      {
        name: data.name,
        email: data.email,
        phone: data.phone,
        positionId: data.positionId || (data as any).position_id,
        positionTitle: data.positionTitle,
      },
      candidates,
      positions
    );

    if (!validation.isValid) {
      const errMsg = validation.error || 'Duplicate candidate registration rejected.';
      notifyCrudFeedback('error', errMsg);
      throw new Error(errMsg);
    }

    const nowIso = new Date().toISOString();
    const newCand: Candidate = {
      ...data,
      id: `cand-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      votesCount: 0,
      voteCount: 0,
      registrationDate: data.registrationDate || nowIso,
      createdAt: data.createdAt || data.registrationDate || nowIso,
    };

    const prevCandidates = candidates;
    beginOptimisticMutation();
    setCandidates((prev) => [newCand, ...prev.filter((c) => c.id !== newCand.id)]);

    try {
      const res = await fetch('/api/candidates', {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify(newCand),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || errJson.message || 'Failed to register candidate in database.');
      }

      const resData = await res.json();
      const persistedCand: Candidate = resData.candidate || resData.data || newCand;
      const autoVoterRegistration: AutoVoterRegistrationResult | undefined = resData.autoVoterRegistration;

      setCandidates((prev) => [
        persistedCand,
        ...prev.filter((c) => c.id !== newCand.id && c.id !== persistedCand.id),
      ]);
      syncAutoRegisteredVoterInState(autoVoterRegistration);

      addAuditLog(
        'CANDIDATE_ADDED',
        `Registered new candidate aspirant: ${persistedCand.name} for position ${persistedCand.positionTitle || 'Elective Office'}.`,
        authSession.user?.name || 'Admin',
        'Admin',
        'candidate'
      );

      notifyCrudFeedback('success', `Candidate "${persistedCand.name}" saved successfully.`);
      endOptimisticMutation(true);

      return Object.assign(persistedCand, { autoVoterRegistration });
    } catch (err: any) {
      setCandidates(prevCandidates);
      const errMsg = err?.message || 'Failed to register candidate in database.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const updateCandidate = async (id: string, updated: Partial<Candidate>) => {
    // 1. Client-side validation against other candidates
    const validation = validateCandidateRegistration(
      {
        id,
        name: updated.name || '',
        email: updated.email,
        phone: updated.phone,
        positionId: updated.positionId || (updated as any).position_id || '',
        positionTitle: updated.positionTitle,
      },
      candidates,
      positions,
      id
    );

    if (!validation.isValid) {
      const errMsg = validation.error || 'Duplicate candidate conflict rejected.';
      notifyCrudFeedback('error', errMsg);
      throw new Error(errMsg);
    }

    const prevCandidates = candidates;
    beginOptimisticMutation();
    setCandidates((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...updated } : c))
    );

    try {
      const res = await fetch(`/api/candidates/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify(updated),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || errJson.message || 'Failed to update candidate record.');
      }

      const resData = await res.json();
      const persistedCand: Candidate = resData.candidate || resData.data || ({ ...updated, id } as Candidate);
      const autoVoterRegistration: AutoVoterRegistrationResult | undefined = resData.autoVoterRegistration;

      setCandidates((prev) =>
        prev.map((c) => (c.id === id ? { ...c, ...persistedCand } : c))
      );
      syncAutoRegisteredVoterInState(autoVoterRegistration);

      addAuditLog(
        'CANDIDATE_UPDATED',
        `Updated candidate details for: ${updated.name || persistedCand.name || id}.`,
        authSession.user?.name || 'Admin',
        'Admin',
        'candidate'
      );

      notifyCrudFeedback('success', `Candidate "${persistedCand.name || updated.name || id}" updated and saved.`);
      endOptimisticMutation(true);

      return { candidate: persistedCand, autoVoterRegistration };
    } catch (err: any) {
      setCandidates(prevCandidates);
      const errMsg = err?.message || 'Failed to update candidate record.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const completeCandidateVoterRegistration = async (
    candidateId: string,
    fields: Partial<{
      fullName: string;
      email: string;
      phone: string;
      dateOfBirth: string;
      gender: string;
      constituency: string;
      address: string;
      photoUrl: string;
    }>
  ) => {
    beginOptimisticMutation();
    try {
      const res = await fetch(`/api/candidates/${encodeURIComponent(candidateId)}/voter-registration/complete`, {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify(fields),
      });
      const resData = await res.json().catch(() => ({}));
      if (resData.candidate) {
        setCandidates((prev) =>
          prev.map((c) => (c.id === candidateId ? { ...c, ...resData.candidate } : c))
        );
      }
      if (resData.autoVoterRegistration?.voter) {
        syncAutoRegisteredVoterInState(resData.autoVoterRegistration);
      }
      const ok = Boolean(res.ok && resData.success);
      if (ok) {
        notifyCrudFeedback('success', resData.message || 'Candidate voter enrollment completed and saved.');
        endOptimisticMutation(true);
      } else {
        notifyCrudFeedback('error', resData.message || 'Unable to complete candidate voter registration.');
        endOptimisticMutation(false);
      }
      return {
        success: ok,
        candidate: resData.candidate,
        autoVoterRegistration: resData.autoVoterRegistration,
        message: resData.message,
      };
    } catch (err: any) {
      const msg = err?.message || 'Unable to complete candidate voter registration.';
      notifyCrudFeedback('error', msg);
      endOptimisticMutation(false);
      return {
        success: false,
        message: msg,
      };
    }
  };

  const retryCandidateVoterRegistration = async (candidateId: string) => {
    beginOptimisticMutation();
    try {
      const res = await fetch(`/api/candidates/${encodeURIComponent(candidateId)}/voter-registration/retry`, {
        method: 'POST',
        headers: getAdminAuthHeaders(),
      });
      const resData = await res.json().catch(() => ({}));
      if (resData.candidate) {
        setCandidates((prev) =>
          prev.map((c) => (c.id === candidateId ? { ...c, ...resData.candidate } : c))
        );
      }
      if (resData.autoVoterRegistration?.voter) {
        syncAutoRegisteredVoterInState(resData.autoVoterRegistration);
      }
      const ok = Boolean(res.ok && resData.success);
      if (ok) {
        notifyCrudFeedback('success', resData.message || 'Candidate voter enrollment synced and saved.');
        endOptimisticMutation(true);
      } else {
        notifyCrudFeedback('error', resData.message || 'Unable to retry automatic voter registration.');
        endOptimisticMutation(false);
      }
      return {
        success: ok,
        candidate: resData.candidate,
        autoVoterRegistration: resData.autoVoterRegistration,
        message: resData.message,
      };
    } catch (err: any) {
      const msg = err?.message || 'Unable to retry automatic voter registration.';
      notifyCrudFeedback('error', msg);
      endOptimisticMutation(false);
      return {
        success: false,
        message: msg,
      };
    }
  };

  const deleteCandidate = async (id: string) => {
    const found = candidates.find((c) => c.id === id);
    const prevCandidates = candidates;

    beginOptimisticMutation();
    setCandidates((prev) => prev.filter((c) => c.id !== id));

    try {
      const res = await fetch(`/api/candidates/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAdminAuthHeaders(),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || errJson.error || 'Failed to delete candidate.');
      }

      addAuditLog(
        'CANDIDATE_REMOVED',
        `Permanently deleted candidate aspirant: ${found?.name || id}.`,
        authSession.user?.name || 'Admin',
        'Admin',
        'candidate'
      );

      notifyCrudFeedback('success', `Candidate "${found?.name || id}" deleted permanently.`);
      endOptimisticMutation(true);
    } catch (err: any) {
      setCandidates(prevCandidates);
      const errMsg = err?.message || 'Failed to delete candidate.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const refreshPositions = async (): Promise<Position[]> => {
    try {
      const res = await fetch('/api/positions', { cache: 'no-store' });
      const data = await res.json();
      if (data.success && Array.isArray(data.positions)) {
        setPositions(data.positions);
        return data.positions;
      }
    } catch (err) {
      console.warn('Error refreshing positions:', err);
    }
    return positions;
  };

  const addPosition = async (title: string, description: string, displayOrder?: number) => {
    const rawTitle = (title || '').trim();
    if (!rawTitle) {
      const msg = 'Position title is required.';
      notifyCrudFeedback('error', msg);
      throw new Error(msg);
    }

    const normalizedInput = rawTitle.replace(/\s+/g, ' ').toLowerCase();

    // 1. Client-Side Case-Insensitive Duplicate Validation (ignoring leading/trailing and excess whitespace)
    const existingPosition = positions.find((p) => {
      const pTitle = (p.title || (p as any).position_name || '').trim().replace(/\s+/g, ' ').toLowerCase();
      return pTitle === normalizedInput;
    });

    if (existingPosition) {
      const msg = `The position "${rawTitle}" already exists and cannot be registered again.`;
      notifyCrudFeedback('error', msg);
      throw new Error(msg);
    }

    const optimisticPos: Position = {
      id: `pos-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: rawTitle,
      description: description?.trim() || '',
      displayOrder: displayOrder || positions.length + 1,
    };

    const prevPositions = positions;
    beginOptimisticMutation();
    setPositions((prev) => [...prev, optimisticPos]);

    try {
      const res = await createPositionApi(rawTitle, description?.trim() || '', optimisticPos.displayOrder);
      if (!res.success) {
        throw new Error(res.error || `The position "${rawTitle}" already exists and cannot be registered again.`);
      }

      const createdPos: Position = res.position || optimisticPos;
      setPositions((prev) =>
        prev.map((p) => (p.id === optimisticPos.id ? createdPos : p))
      );

      addAuditLog('POSITION_ADDED', `Created new elective position: ${rawTitle}.`, undefined, 'Admin', 'candidate');
      notifyCrudFeedback('success', `Elective position "${createdPos.title || rawTitle}" registered and saved.`);
      endOptimisticMutation(true);

      return createdPos;
    } catch (err: any) {
      setPositions(prevPositions);
      const errMsg = err?.message || `The position "${rawTitle}" could not be saved.`;
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const updatePosition = async (id: string, updated: Partial<Position>) => {
    const prevPositions = positions;
    const prevCandidates = candidates;
    const optimisticTitle = (updated.title || '').trim();

    beginOptimisticMutation();
    setPositions((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...updated } : p))
    );
    if (optimisticTitle) {
      setCandidates((prev) =>
        prev.map((c) => (c.positionId === id ? { ...c, positionTitle: optimisticTitle } : c))
      );
    }

    try {
      const res = await updatePositionApi(id, {
        title: updated.title,
        description: updated.description,
        displayOrder: updated.displayOrder,
      });

      if (!res.success) {
        throw new Error(res.error || 'Failed to update elective position.');
      }

      const savedPos: Partial<Position> = res.position || updated;
      setPositions((prev) =>
        prev.map((p) => (p.id === id ? { ...p, ...savedPos } : p))
      );

      const newTitle = (savedPos.title || updated.title || '').trim();
      if (newTitle) {
        setCandidates((prev) =>
          prev.map((c) => (c.positionId === id ? { ...c, positionTitle: newTitle } : c))
        );
      }

      addAuditLog('POSITION_UPDATED', `Updated elective position details: ${newTitle || id}.`, undefined, 'Admin', 'candidate');
      notifyCrudFeedback('success', `Elective position "${newTitle || id}" updated and saved.`);
      endOptimisticMutation(true);
    } catch (err: any) {
      setPositions(prevPositions);
      setCandidates(prevCandidates);
      const errMsg = err?.message || 'Failed to update elective position.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      throw new Error(errMsg);
    }
  };

  const deletePosition = async (id: string, options?: { force?: boolean }): Promise<{ success: boolean; message?: string }> => {
    if (authSession.role !== 'admin') {
      const msg = 'Access Denied: Only Super Administrators and authorized administrators can delete positions.';
      notifyCrudFeedback('error', msg);
      return { success: false, message: msg };
    }

    const found = positions.find((p) => p.id === id || (p as any)._id === id);
    if (!found) {
      const msg = 'Elective position record not found.';
      notifyCrudFeedback('error', msg);
      return { success: false, message: msg };
    }

    const posTitle = found.title || (found as any).position_name || id;

    // Foreign key validation
    const linkedCandidates = candidates.filter(
      (c) => c.positionId === id || c.position_id === id || (c.positionTitle && c.positionTitle.toLowerCase() === posTitle.toLowerCase())
    );
    const linkedVotes = votes.filter(
      (v) => (v.selections && (v.selections[id] || (posTitle && v.selections[posTitle]))) ||
             (linkedCandidates.length > 0 && linkedCandidates.some((c) => c.id === v.candidateId))
    );

    if ((linkedCandidates.length > 0 || linkedVotes.length > 0) && !options?.force) {
      const msg = 'This position cannot be deleted because it is currently associated with existing election records.';
      notifyCrudFeedback('error', msg);
      return { success: false, message: msg };
    }

    const actorUserId = authSession.user?.id || 'admin-1';
    const actorName = authSession.user?.name || 'Administrator';
    const actorRole = (authSession.user as any)?.role || 'Super Administrator';
    const prevPositions = positions;

    beginOptimisticMutation();
    setPositions((prev) => prev.filter((p) => p.id !== id && (p as any)._id !== id));

    try {
      const resp = await fetch(`/api/positions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminId: actorUserId,
          adminName: actorName,
          adminRole: actorRole,
          forceDelete: Boolean(options?.force),
        }),
      });

      const respJson = await resp.json().catch(() => ({}));
      if (!resp.ok || respJson.success === false) {
        throw new Error(respJson.error || respJson.message || 'Unable to delete elective position. Please try again.');
      }

      await addAuditLog(
        'DELETE_POSITION',
        `Elective position "${posTitle}" (ID: ${id}) was permanently deleted by ${actorName}.`,
        actorName,
        'Admin',
        'candidate'
      );

      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const channel = new BroadcastChannel('ivoting_global_settings_channel');
          channel.postMessage({ type: 'POSITION_DELETED', id, title: posTitle });
          channel.close();
        } catch {}
      }

      notifyCrudFeedback('success', `Elective position "${posTitle}" deleted successfully.`);
      endOptimisticMutation(true);

      return {
        success: true,
        message: 'Elective position deleted successfully.',
      };
    } catch (err: any) {
      setPositions(prevPositions);
      console.error('Error deleting elective position:', err);
      const errMsg = err.message || 'Unable to delete elective position. Please try again.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      return {
        success: false,
        message: errMsg,
      };
    }
  };

  // CAST VOTE - Ultra-fast zero-latency vote submission & real-time sync with Multiple Voting Prevention
  const castVote = async (
    voterId: string,
    selections: Record<string, string>
  ) => {
    const now = Date.now();
    const startMs = new Date(election.startDate).getTime();
    const endMs = new Date(election.endDate).getTime();

    if (election.status === 'paused') {
      return { success: false, message: 'There is currently no active election available for voting.' };
    }

    if (now < startMs || election.status === 'upcoming') {
      return { success: false, message: 'Voting has not started yet. Please return when the election opens.' };
    }

    if (now >= endMs || election.status === 'closed' || isElectionClosed) {
      return { success: false, message: 'Voting has ended. This election is now closed.' };
    }

    if (election.status !== 'active') {
      return { success: false, message: 'There is currently no active election available for voting.' };
    }

    const voterIndex = voters.findIndex((v) => v && (v.voterId === voterId || v.id === voterId));
    if (voterIndex === -1) {
      return { success: false, message: 'Voter profile not found.' };
    }

    const voter = voters[voterIndex];
    if (voter.hasVoted || voter.votingStatus === 'Voted' || voter.voting_status === 'voted') {
      return {
        success: false,
        message: 'Your vote has already been counted. Multiple voting is strictly prohibited and prevented by the electoral audit engine.',
      };
    }

    if (voter.status === 'disabled') {
      return { success: false, message: 'Your voter account has been disabled. Please contact the election administrator.' };
    }

    const receiptId = `VOTE-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
    const timestamp = new Date().toISOString();

    const checkoutRecord: CheckoutRecord = {
      id: `chk-${Date.now()}`,
      receiptId,
      voterId: voter?.voterId || voter?.id || '',
      voterName: voter?.name,
      electionId: election.id,
      electionTitle: election.title,
      selections,
      positionsCount: Object.keys(selections).length,
      timestamp,
      status: 'confirmed',
      deviceType: 'standard_web',
    };

    const prevCheckouts = checkouts;
    const prevVotes = votes;
    const prevCandidates = candidates;
    const prevVoters = voters;
    const prevAuthSession = authSession;

    // 1. Instant local state updates (0ms feedback to the voter)
    beginOptimisticMutation();
    setCheckouts((prev) => [checkoutRecord, ...prev]);

    const newVotes: Vote[] = [];
    const updatedCandidateMap: Record<string, number> = {};

    Object.entries(selections).forEach(([posId, candId]) => {
      newVotes.push({
        id: `vt-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        voterId: voter?.voterId || voter?.id || '',
        electionId: election.id,
        positionId: posId,
        candidateId: candId,
        aspirantId: candId,
        voteTime: timestamp,
        timestamp,
        receiptId,
      });
      updatedCandidateMap[candId] = (updatedCandidateMap[candId] || 0) + 1;
    });

    setVotes((prev) => [...prev, ...newVotes]);

    setCandidates((prev) =>
      prev.map((cand) => {
        if (updatedCandidateMap[cand.id]) {
          const newCnt = (cand.votesCount || cand.voteCount || 0) + updatedCandidateMap[cand.id];
          return { ...cand, votesCount: newCnt, voteCount: newCnt };
        }
        return cand;
      })
    );

    const updatedVoters = [...voters];
    updatedVoters[voterIndex] = {
      ...voter,
      hasVoted: true,
      votingStatus: 'Voted',
      voting_status: 'voted',
      votedAt: timestamp,
      votedReceiptId: receiptId,
    };
    setVoters(updatedVoters);

    if (authSession.role === 'voter' && (authSession.user?.id === voter.id || authSession.user?.voterId === voter.voterId)) {
      setAuthSession({
        role: 'voter',
        user: updatedVoters[voterIndex],
      });
    }

    // 2. Persist to Backend with atomic transaction
    try {
      const response = await fetch('/api/votes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voterId,
          selections,
          electionId: election.id,
          receiptId,
          checkout: checkoutRecord,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        setCheckouts(prevCheckouts);
        setVotes(prevVotes);
        setCandidates(prevCandidates);
        setVoters(prevVoters);
        setAuthSession(prevAuthSession);
        const errMsg = data.message || data.error || 'Vote submission could not be saved. Please try again.';
        notifyCrudFeedback('error', errMsg);
        endOptimisticMutation(false);
        return { success: false, message: errMsg };
      }

      addAuditLog(
        'BALLOT_CAST_SUCCESS',
        `Secret ballot recorded successfully. Verified with confidential Voter PIN. Anonymized Receipt: ${data.receiptId || receiptId}.`,
        'Voter Session (Anonymized)',
        'Voter',
        'vote'
      );

      notifyCrudFeedback('success', 'Your vote has been recorded and live results updated.');
      endOptimisticMutation(true);

      return {
        success: true,
        receiptId: data.receiptId || receiptId,
        message: data.message || 'Your vote has been recorded successfully.',
        checkout: data.checkout || checkoutRecord,
      };
    } catch (err: any) {
      setCheckouts(prevCheckouts);
      setVotes(prevVotes);
      setCandidates(prevCandidates);
      setVoters(prevVoters);
      setAuthSession(prevAuthSession);
      const errMsg = err?.message || 'Network error recording your vote. Please retry.';
      notifyCrudFeedback('error', errMsg);
      endOptimisticMutation(false);
      return { success: false, message: errMsg };
    }
  };

  const resetToDemoData = async () => {
    try {
      const res = await fetch('/api/db/reset', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        notifyCrudFeedback('error', data.error || data.message || 'Failed to reset database to demonstration data.');
        return;
      }
      setElection(INITIAL_ELECTION);
      setStaffList(INITIAL_STAFF);
      setPositions(INITIAL_POSITIONS);
      setCandidates(INITIAL_CANDIDATES);
      setVoters(INITIAL_VOTERS);
      setVotes([]);
      setAuditLogs(INITIAL_AUDIT_LOGS);
      setAuthSession({ role: 'guest', user: null });
      notifyCrudFeedback('success', 'Database reset to demonstration data.');
      void fetchFreshData(true);
    } catch (err: any) {
      notifyCrudFeedback('error', err?.message || 'Network error resetting database.');
    }
  };

  // Statistics calculation
  const totalVoters = voters.length;
  const totalVotesCast = voters.filter((v) => v.hasVoted).length;
  const turnoutPercentage = totalVoters > 0 ? Math.round((totalVotesCast / totalVoters) * 100) : 0;
  const totalCandidates = candidates.length;
  const totalPositions = positions.length;

  const votersWithPhoto = voters.filter((v) => Boolean(v && (v.passportPhoto || v.photo))).length;
  const totalEligibleVoters = voters.filter((v) =>
    Boolean(v && (v.status === 'registered' || v.status === 'active' || !v.status) && !v.isLocked)
  ).length;

  const systemStats: SystemStats = {
    totalVoters,
    totalVotesCast,
    turnoutPercentage,
    totalCandidates,
    totalPositions,
    activeElection: election,
    votersWithPhoto,
    totalEligibleVoters,
  };

  // Hero Banner schedule tick & admin/public sync helpers
  useEffect(() => {
    const id = setInterval(() => setBannerScheduleTick(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  const refreshHeroBanners = useCallback(
    async (includeAdmin: boolean = false) => {
      try {
        const activeRes = await fetch('/api/banners/active', { cache: 'no-store' });
        if (activeRes.ok) {
          const activeData = await activeRes.json();
          if (Array.isArray(activeData.banners)) {
            setIfChanged(setRawActiveHeroBanners, activeData.banners);
          }
        }
      } catch {
        // retain current active banners
      }

      if ((includeAdmin || authSession.role === 'admin') && authSession.token) {
        try {
          const adminRes = await fetch('/api/banners', {
            cache: 'no-store',
            headers: { Authorization: `Bearer ${authSession.token}` },
          });
          if (adminRes.ok) {
            const adminData = await adminRes.json();
            if (Array.isArray(adminData.banners)) {
              setIfChanged(setAllHeroBanners, adminData.banners);
            }
          }
        } catch {
          // ignore transient fetch warning
        }
      }
    },
    [authSession.role, authSession.token]
  );

  useEffect(() => {
    refreshHeroBannersRef.current = refreshHeroBanners;
  }, [refreshHeroBanners]);

  useEffect(() => {
    if (authSession.role === 'admin' && authSession.token) {
      refreshHeroBanners(true);
    } else {
      setAllHeroBanners([]);
    }
  }, [authSession.role, authSession.token, refreshHeroBanners]);

  const activeHeroBanners = React.useMemo(() => {
    return [...rawActiveHeroBanners]
      .filter((b) => isBannerWithinSchedule(b, bannerScheduleTick))
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  }, [rawActiveHeroBanners, bannerScheduleTick]);

  const getAdminAuthHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authSession.token) {
      headers.Authorization = `Bearer ${authSession.token}`;
    }
    return headers;
  };

  const uploadHeroBannerImage = async (imageBase64: string, mimeType: string) => {
    try {
      const res = await fetch('/api/banners/upload', {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({ imageBase64, mimeType }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        const msg = data.message || 'Image upload failed.';
        notifyCrudFeedback('error', msg);
        return { success: false, message: msg };
      }
      notifyCrudFeedback('success', 'Banner image uploaded and ready.');
      return {
        success: true,
        imageUrl: data.imageUrl,
        mimeType: data.mimeType,
        sizeBytes: data.sizeBytes,
      };
    } catch (err: any) {
      const msg = err?.message || 'Network error uploading banner image.';
      notifyCrudFeedback('error', msg);
      return { success: false, message: msg };
    }
  };

  const createHeroBanner = async (payload: Partial<HeroBanner>) => {
    const tempId = `banner-temp-${Date.now()}`;
    const optimisticBanner: HeroBanner = {
      id: tempId,
      title: payload.title || 'Slide',
      description: payload.description || '',
      buttonLabel: payload.buttonLabel || '',
      buttonDestination: payload.buttonDestination || '',
      imageUrl: payload.imageUrl || '',
      imageMimeType: payload.imageMimeType || 'image/jpeg',
      imageSizeBytes: payload.imageSizeBytes || 0,
      displayDurationSeconds: payload.displayDurationSeconds ?? 6,
      isActive: payload.isActive !== undefined ? payload.isActive : true,
      displayOrder: payload.displayOrder ?? allHeroBanners.length,
      startAt: payload.startAt ?? null,
      expiresAt: payload.expiresAt ?? null,
      overlayStrength: payload.overlayStrength,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: payload.createdBy,
    };

    const prevAll = allHeroBanners;
    const prevActive = rawActiveHeroBanners;
    const nowMs = Date.now();

    beginOptimisticMutation();
    setAllHeroBanners((prev) => [...prev, optimisticBanner]);
    if (isBannerWithinSchedule(optimisticBanner, nowMs)) {
      setRawActiveHeroBanners((prev) =>
        [...prev, optimisticBanner].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      );
    }

    try {
      const res = await fetch('/api/banners', {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setAllHeroBanners(prevAll);
        setRawActiveHeroBanners(prevActive);
        const msg = data.message || 'Failed to publish banner.';
        notifyCrudFeedback('error', msg);
        endOptimisticMutation(false);
        return { success: false, message: msg };
      }

      const savedBanner: HeroBanner = data.banner || optimisticBanner;
      setAllHeroBanners((prev) =>
        prev.map((b) => (b.id === tempId ? savedBanner : b))
      );
      setRawActiveHeroBanners((prev) => {
        const filtered = prev.filter((b) => b.id !== tempId && b.id !== savedBanner.id);
        return isBannerWithinSchedule(savedBanner, Date.now())
          ? [...filtered, savedBanner].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
          : filtered;
      });
      void refreshHeroBanners(true);
      notifyCrudFeedback('success', `Hero banner "${savedBanner.title || payload.title || 'Slide'}" saved and published.`);
      endOptimisticMutation(true);
      return { success: true, banner: savedBanner };
    } catch (err: any) {
      setAllHeroBanners(prevAll);
      setRawActiveHeroBanners(prevActive);
      const msg = err?.message || 'Network error creating banner.';
      notifyCrudFeedback('error', msg);
      endOptimisticMutation(false);
      return { success: false, message: msg };
    }
  };

  const updateHeroBanner = async (id: string, payload: Partial<HeroBanner>) => {
    const prevAll = allHeroBanners;
    const prevActive = rawActiveHeroBanners;
    const existing = allHeroBanners.find((b) => b.id === id) || rawActiveHeroBanners.find((b) => b.id === id);
    const optimisticBanner: HeroBanner = {
      ...(existing || {
        id,
        title: payload.title || 'Slide',
        imageUrl: payload.imageUrl || '',
        imageMimeType: 'image/jpeg',
        imageSizeBytes: 0,
        displayDurationSeconds: 6,
        isActive: true,
        displayOrder: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }),
      ...payload,
      updatedAt: new Date().toISOString(),
    };

    beginOptimisticMutation();
    setAllHeroBanners((prev) => prev.map((b) => (b.id === id ? optimisticBanner : b)));
    setRawActiveHeroBanners((prev) => {
      const filtered = prev.filter((b) => b.id !== id);
      return isBannerWithinSchedule(optimisticBanner, Date.now())
        ? [...filtered, optimisticBanner].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
        : filtered;
    });

    try {
      const res = await fetch(`/api/banners/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setAllHeroBanners(prevAll);
        setRawActiveHeroBanners(prevActive);
        const msg = data.message || 'Failed to update banner.';
        notifyCrudFeedback('error', msg);
        endOptimisticMutation(false);
        return { success: false, message: msg };
      }

      const savedBanner: HeroBanner = data.banner || optimisticBanner;
      setAllHeroBanners((prev) => prev.map((b) => (b.id === id ? savedBanner : b)));
      setRawActiveHeroBanners((prev) => {
        const filtered = prev.filter((b) => b.id !== id);
        return isBannerWithinSchedule(savedBanner, Date.now())
          ? [...filtered, savedBanner].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
          : filtered;
      });
      void refreshHeroBanners(true);
      notifyCrudFeedback('success', `Hero banner "${savedBanner.title || payload.title || 'Slide'}" updated and saved.`);
      endOptimisticMutation(true);
      return { success: true, banner: savedBanner };
    } catch (err: any) {
      setAllHeroBanners(prevAll);
      setRawActiveHeroBanners(prevActive);
      const msg = err?.message || 'Network error updating banner.';
      notifyCrudFeedback('error', msg);
      endOptimisticMutation(false);
      return { success: false, message: msg };
    }
  };

  const reorderHeroBanners = async (orderedIds: string[]) => {
    const prevAll = allHeroBanners;
    const prevActive = rawActiveHeroBanners;
    const orderLookup = new Map<string, number>();
    orderedIds.forEach((bId, idx) => orderLookup.set(bId, idx));

    beginOptimisticMutation();
    setAllHeroBanners((prev) =>
      [...prev]
        .map((b) => (orderLookup.has(b.id) ? { ...b, displayOrder: orderLookup.get(b.id)! } : b))
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
    );
    setRawActiveHeroBanners((prev) =>
      [...prev]
        .map((b) => (orderLookup.has(b.id) ? { ...b, displayOrder: orderLookup.get(b.id)! } : b))
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
    );

    try {
      const res = await fetch('/api/banners/reorder', {
        method: 'PATCH',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({ orderedIds }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setAllHeroBanners(prevAll);
        setRawActiveHeroBanners(prevActive);
        const msg = data.message || 'Failed to reorder banners.';
        notifyCrudFeedback('error', msg);
        endOptimisticMutation(false);
        return { success: false, message: msg };
      }
      if (Array.isArray(data.banners)) {
        setAllHeroBanners(data.banners);
        setRawActiveHeroBanners(
          data.banners
            .filter((b: HeroBanner) => isBannerWithinSchedule(b, Date.now()))
            .sort((a: HeroBanner, b: HeroBanner) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
        );
      }
      void refreshHeroBanners(true);
      notifyCrudFeedback('success', 'Banner display order updated and saved.');
      endOptimisticMutation(true);
      return { success: true };
    } catch (err: any) {
      setAllHeroBanners(prevAll);
      setRawActiveHeroBanners(prevActive);
      const msg = err?.message || 'Network error reordering banners.';
      notifyCrudFeedback('error', msg);
      endOptimisticMutation(false);
      return { success: false, message: msg };
    }
  };

  const toggleHeroBannerStatus = async (id: string, isActive?: boolean) => {
    const prevAll = allHeroBanners;
    const prevActive = rawActiveHeroBanners;
    const target = allHeroBanners.find((b) => b.id === id) || rawActiveHeroBanners.find((b) => b.id === id);
    const nextIsActive = isActive !== undefined ? isActive : !(target?.isActive ?? false);

    beginOptimisticMutation();
    setAllHeroBanners((prev) =>
      prev.map((b) => (b.id === id ? { ...b, isActive: nextIsActive } : b))
    );
    if (target) {
      const optimisticTarget: HeroBanner = { ...target, isActive: nextIsActive };
      setRawActiveHeroBanners((prev) => {
        const filtered = prev.filter((b) => b.id !== id);
        return isBannerWithinSchedule(optimisticTarget, Date.now())
          ? [...filtered, optimisticTarget].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
          : filtered;
      });
    } else if (!nextIsActive) {
      setRawActiveHeroBanners((prev) => prev.filter((b) => b.id !== id));
    }

    try {
      const res = await fetch(`/api/banners/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({ isActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setAllHeroBanners(prevAll);
        setRawActiveHeroBanners(prevActive);
        const msg = data.message || 'Failed to update banner status.';
        notifyCrudFeedback('error', msg);
        endOptimisticMutation(false);
        return { success: false, message: msg };
      }
      if (data.banner) {
        const savedBanner: HeroBanner = data.banner;
        setAllHeroBanners((prev) => prev.map((b) => (b.id === id ? savedBanner : b)));
        setRawActiveHeroBanners((prev) => {
          const filtered = prev.filter((b) => b.id !== id);
          return isBannerWithinSchedule(savedBanner, Date.now())
            ? [...filtered, savedBanner].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
            : filtered;
        });
      }
      void refreshHeroBanners(true);
      notifyCrudFeedback('success', `Hero banner ${data.banner?.isActive ?? nextIsActive ? 'activated' : 'paused'} successfully.`);
      endOptimisticMutation(true);
      return { success: true, banner: data.banner };
    } catch (err: any) {
      setAllHeroBanners(prevAll);
      setRawActiveHeroBanners(prevActive);
      const msg = err?.message || 'Network error updating banner status.';
      notifyCrudFeedback('error', msg);
      endOptimisticMutation(false);
      return { success: false, message: msg };
    }
  };

  const deleteHeroBanner = async (id: string) => {
    const prevAll = allHeroBanners;
    const prevActive = rawActiveHeroBanners;

    beginOptimisticMutation();
    setAllHeroBanners((prev) => prev.filter((b) => b.id !== id));
    setRawActiveHeroBanners((prev) => prev.filter((b) => b.id !== id));

    try {
      const res = await fetch(`/api/banners/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAdminAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setAllHeroBanners(prevAll);
        setRawActiveHeroBanners(prevActive);
        const msg = data.message || 'Failed to delete banner.';
        notifyCrudFeedback('error', msg);
        endOptimisticMutation(false);
        return { success: false, message: msg };
      }
      void refreshHeroBanners(true);
      notifyCrudFeedback('success', 'Hero banner deleted permanently.');
      endOptimisticMutation(true);
      return { success: true };
    } catch (err: any) {
      setAllHeroBanners(prevAll);
      setRawActiveHeroBanners(prevActive);
      const msg = err?.message || 'Network error deleting banner.';
      notifyCrudFeedback('error', msg);
      endOptimisticMutation(false);
      return { success: false, message: msg };
    }
  };

  return (
    <VotingContext.Provider
      value={{
        election,
        elections,
        admins,
        staffList,
        positions,
        candidates,
        voters,
        votes,
        checkouts,
        auditLogs,
        activeHeroBanners,
        allHeroBanners,
        authSession,
        systemStats,
        timeRemainingSeconds,
        isElectionClosed,
        isVoterRegistrationOpen,
        isWorkClosed,
        dbStatus,
        syncStatus,
        syncMessage,
        lastSyncTime,
        sseConnected,
        crudFeedback,
        notifyCrudFeedback,
        clearCrudFeedback,
        checkDbStatus,
        fetchFreshData,
        syncWithDatabase,
        loginPersonnel,
        loginAdmin,
        loginStaff,
        loginVoter,
        verifyVoterPin,
        unlockVoter,
        fetchAuthAuditReport,
        logout,
        switchRoleQuick,
        createElection,
        getElections,
        updateElection,
        deleteElection,
        activateElection,
        resetElectionSettings,
        startNewElection,
        wipeAndResetAllTables,
        toggleWorkClosed,
        registerAdmin,
        updateAdmin,
        toggleAdminStatus,
        deleteAdmin,
        registerStaff,
        updateStaff,
        toggleStaffStatus,
        deleteStaff,
        registerVoter,
        batchRegisterVoters,
        updateVoter,
        toggleVoterStatus,
        deleteVoter,
        regenerateVoterPin,
        addCandidate,
        updateCandidate,
        deleteCandidate,
        refreshCandidates,
        completeCandidateVoterRegistration,
        retryCandidateVoterRegistration,
        addPosition,
        updatePosition,
        deletePosition,
        refreshPositions,
        castVote,
        addAuditLog,
        clearAuditLogs,
        resetToDemoData,
        refreshHeroBanners,
        uploadHeroBannerImage,
        createHeroBanner,
        updateHeroBanner,
        reorderHeroBanners,
        toggleHeroBannerStatus,
        deleteHeroBanner,
      }}
    >
      {children}
    </VotingContext.Provider>
  );
};

export const useVoting = () => {
  const context = useContext(VotingContext);
  if (!context) {
    throw new Error('useVoting must be used within a VotingProvider');
  }
  return context;
};
