import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Ticket,
  TrendingUp,
  UserCheck,
  Users,
  Vote,
  WifiOff,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { SituationRoomVerifiedSession } from './SituationRoomAuthModal';
import { formatWat12hDateTime, formatWatShortDate } from '../../utils/watTime';

interface SituationRoomCandidate {
  candidateId: string;
  candidateNumber: string;
  fullName: string;
  partyOrAffiliation: string;
  department: string;
  photoUrl: string;
  votesCount: number | null;
  percentageOfValidVotes: number | null;
  rank: number | null;
  votesFromLeader: number | null;
  isLeading: boolean;
  isTied: boolean;
  isUnopposed: boolean;
  statusLabel: string;
}

interface SituationRoomPosition {
  positionId: string;
  positionTitle: string;
  description: string;
  displayOrder: number;
  totalCandidates: number;
  totalVotesCast: number | null;
  status: string;
  isTie: boolean;
  isUnopposed: boolean;
  candidates: SituationRoomCandidate[];
}

interface SituationRoomActivityItem {
  id: string;
  eventType: string;
  category: 'auth' | 'vote' | 'security';
  severity: 'success' | 'warning' | 'danger' | 'info';
  title: string;
  summary: string;
  actorRef: string;
  timestamp: string;
  stage: string;
}

interface SituationRoomSnapshot {
  serverTime: string;
  serverEpochMs: number;
  revision?: number;
  snapshotSequence: string;
  electionsList: Array<{
    id: string;
    title: string;
    organization: string;
    status: string;
    votingAuthMode: string;
  }>;
  election: {
    id: string;
    referenceNumber: string;
    title: string;
    organization: string;
    status: string;
    votingAuthMode: string;
    votingMethodLabel: string;
    isScratchCardElection: boolean;
    startDate: string;
    endDate: string;
    logoUrl: string;
    allowLiveSituationRoomResults: boolean;
  };
  timer: {
    state:
      | 'BEFORE_ELECTION'
      | 'ELECTION_ACTIVE'
      | 'ELECTION_CLOSED'
      | 'ELECTION_SUSPENDED'
      | 'ELECTION_COMPLETED';
    label: string;
    sublabel: string;
    countdownTargetIso: string | null;
    remainingSeconds: number | null;
    startDate: string | null;
    endDate: string | null;
  };
  visibility: {
    allowLiveSituationRoomResults: boolean;
    resultsVisible: boolean;
    resultsEmbargoed: boolean;
    embargoMessage: string | null;
  };
  kpis: {
    totalRegisteredVoters: number;
    accreditedVoters: number;
    eligibleElectorate: number;
    uniqueSuccessfulLogins: number;
    totalVotesCast: number;
    totalPositionVotesCast: number | null;
    votesRemaining: number;
    votersYetToVote: number;
    turnoutPercentage: number;
    totalPositions: number;
    totalCandidates: number;
    scratchCardMetrics: {
      applicable: boolean;
      cardsGenerated: number;
      cardsAllocated: number;
      cardsApprovedActivated: number;
      cardsPendingApproval: number;
      cardsUsed: number;
      cardsUnused: number;
      cardsRevoked: number;
    };
  };
  activityCounters: {
    successfulLoginsToday: number;
    successfulLoginsElection: number;
    ballotsRecorded: number;
    failedAuthenticationAttempts: number;
    duplicateSubmissionAttemptsBlocked: number;
    activeVotingSessions: number;
  };
  positions: SituationRoomPosition[];
  activityFeed: SituationRoomActivityItem[];
}

interface SituationRoomLivePatch {
  ballotEventId: string;
  revision?: number;
  serverTime: string;
  serverEpochMs: number;
  electionId: string;
  timer: SituationRoomSnapshot['timer'];
  visibility: SituationRoomSnapshot['visibility'];
  kpis: SituationRoomSnapshot['kpis'];
  activityCounters: SituationRoomSnapshot['activityCounters'];
  positions: SituationRoomPosition[];
  latestActivityItem: SituationRoomActivityItem | null;
}

interface LiveElectionSituationRoomProps {
  authToken: string;
  session: SituationRoomVerifiedSession;
  adminName: string;
  adminRoleLabel: string;
  initialElectionId: string;
  onExit: () => void;
  onSessionExpired: (reason: string) => void;
}

/**
 * Smoothly interpolates vote counts ONLY when a candidate's vote count changes.
 * Unchanged counters do not trigger animation frames or DOM thrashing.
 */
const AnimatedVoteCounter: React.FC<{
  value: number;
  isChanged: boolean;
  className?: string;
}> = ({ value, isChanged, className }) => {
  const [displayVal, setDisplayVal] = useState<number>(value);
  const currentRef = useRef<number>(value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const startVal = currentRef.current;
    if (startVal === value) {
      setDisplayVal(value);
      return;
    }

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const durationMs = 420;
    const startTime = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const interpolated = Math.round(startVal + (value - startVal) * eased);
      currentRef.current = interpolated;
      setDisplayVal(interpolated);

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        currentRef.current = value;
        setDisplayVal(value);
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [value]);

  return (
    <span
      className={`${className || ''} ${
        isChanged ? 'scale-110 text-emerald-500 transition-transform duration-300' : 'transition-colors duration-300'
      }`}
    >
      {displayVal.toLocaleString()}
    </span>
  );
};

const CircularCandidateAvatar: React.FC<{
  name: string;
  photoUrl: string;
  isLeading: boolean;
  isTied: boolean;
  isChanged: boolean;
  darkMode: boolean;
}> = ({ name, photoUrl, isLeading, isTied, isChanged, darkMode }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoUrl]);

  const initials = useMemo(() => {
    const parts = String(name || 'C').trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return String(name || 'C').slice(0, 2).toUpperCase();
  }, [name]);

  const ringClass = isChanged
    ? 'ring-3 ring-emerald-400 border-emerald-500'
    : isTied
    ? 'ring-2 ring-amber-400 border-amber-500'
    : isLeading
    ? 'ring-2 ring-[#F36B14] border-[#F36B14]'
    : darkMode
    ? 'border-slate-600'
    : 'border-[#F36B14]/30';

  if (photoUrl && !imgFailed) {
    return (
      <img
        src={photoUrl}
        alt={name}
        onError={() => setImgFailed(true)}
        className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover border-2 shadow-md transition-all duration-300 ${ringClass} ${
          isLeading ? 'scale-105' : ''
        }`}
      />
    );
  }

  return (
    <div
      className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 flex items-center justify-center font-extrabold text-sm sm:text-base shadow-md select-none transition-all duration-300 ${ringClass} ${
        isLeading
          ? 'bg-[#F36B14] text-white'
          : darkMode
          ? 'bg-slate-800 text-slate-200'
          : 'bg-[#FFF1E6] text-[#C2510A]'
      }`}
    >
      {initials}
    </div>
  );
};

function formatDurationParts(totalSeconds: number | null) {
  if (totalSeconds === null || !Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return { days: '--', hours: '--', minutes: '--', seconds: '--' };
  }
  const s = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  return {
    days: String(days).padStart(2, '0'),
    hours: String(hours).padStart(2, '0'),
    minutes: String(minutes).padStart(2, '0'),
    seconds: String(seconds).padStart(2, '0'),
  };
}

function formatRelativeTime(iso: string, nowMs: number): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return formatWatShortDate(new Date(ts).toISOString());
}

export const LiveElectionSituationRoom: React.FC<LiveElectionSituationRoomProps> = ({
  authToken,
  session,
  adminName,
  adminRoleLabel,
  initialElectionId,
  onExit,
  onSessionExpired,
}) => {
  const { sseConnected } = useVoting();

  const [darkMode, setDarkMode] = useState(false);
  const [isMonitoringPaused, setIsMonitoringPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedElectionId, setSelectedElectionId] = useState(
    session.electionId || initialElectionId || ''
  );
  const [selectedPositionId, setSelectedPositionId] = useState<string>('');
  const [activityRange, setActivityRange] = useState<'all' | '15m' | '1h' | 'today'>('all');
  const [activityType, setActivityType] = useState<'all' | 'auth' | 'vote' | 'security'>('all');

  const [snapshot, setSnapshot] = useState<SituationRoomSnapshot | null>(null);
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [connectionHealth, setConnectionHealth] = useState<'LIVE' | 'RECONNECTING' | 'OFFLINE'>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : 'LIVE'
  );
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number>(Date.now());
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(() => {
    const srv = new Date(session.serverTime || Date.now()).getTime();
    return Number.isFinite(srv) ? srv - Date.now() : 0;
  });
  const [displayServerNowMs, setDisplayServerNowMs] = useState<number>(() => {
    const srv = new Date(session.serverTime || Date.now()).getTime();
    return Number.isFinite(srv) ? srv : Date.now();
  });

  // Selective candidate deltas & rank promotions (only populated for candidates that actually changed)
  const [candidateDeltas, setCandidateDeltas] = useState<Record<string, number>>({});
  const [rankUpIds, setRankUpIds] = useState<Record<string, number>>({});
  const [isExporting, setIsExporting] = useState<'csv' | 'json' | null>(null);

  // Centre-Top Live Vote Indicator state
  const [liveVoteIndicator, setLiveVoteIndicator] = useState<{
    visible: boolean;
    pulseKey: number;
  }>({ visible: false, pulseKey: 0 });

  const rootRef = useRef<HTMLDivElement | null>(null);
  const prevVotesMapRef = useRef<Record<string, number>>({});
  const prevRankMapRef = useRef<Record<string, number>>({});
  const prevTotalVotesCastRef = useRef<number | null>(null);
  const latestRevisionRef = useRef<number>(0);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const processedBallotEventIdsRef = useRef<Set<string>>(new Set());
  const lastUserInteractionRef = useRef<number>(Date.now());
  const zeroCountdownTriggeredRef = useRef<string | null>(null);
  const deltaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveVoteBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const coalesceFetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // FLIP animation refs for smooth candidate reordering transitions
  const candidateCardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevCandidateRectsRef = useRef<Map<string, DOMRect>>(new Map());

  // Lock page body scroll while Situation Room is active
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Track Fullscreen API state
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        const target = rootRef.current || document.documentElement;
        await target.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser may deny programmatic fullscreen without user gesture support
    }
  };

  const triggerLiveVoteIndicator = useCallback(() => {
    if (liveVoteBannerTimerRef.current) {
      clearTimeout(liveVoteBannerTimerRef.current);
    }
    setLiveVoteIndicator((prev) => ({
      visible: true,
      pulseKey: prev.pulseKey + 1,
    }));
    liveVoteBannerTimerRef.current = setTimeout(() => {
      setLiveVoteIndicator((prev) => ({ ...prev, visible: false }));
      liveVoteBannerTimerRef.current = null;
    }, 3200);
  }, []);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (deltaTimerRef.current) clearTimeout(deltaTimerRef.current);
      if (liveVoteBannerTimerRef.current) clearTimeout(liveVoteBannerTimerRef.current);
      if (coalesceFetchTimerRef.current) clearTimeout(coalesceFetchTimerRef.current);
    };
  }, []);

  // Authoritative Server Clock Tick (1 second)
  useEffect(() => {
    const tick = window.setInterval(() => {
      setDisplayServerNowMs(Date.now() + serverOffsetMs);
    }, 1000);
    return () => window.clearInterval(tick);
  }, [serverOffsetMs]);

  /**
   * Computes selective positive deltas and rank gains ONLY for candidates whose numbers/ranks improved.
   * Preserves calm static state for all unchanged candidates.
   */
  const recordPositionDeltasAndRanks = useCallback(
    (positions: SituationRoomPosition[], isInitialBaseline: boolean) => {
      const nextVotesMap: Record<string, number> = {};
      const nextRankMap: Record<string, number> = {};
      const newDeltas: Record<string, number> = {};
      const newRankGains: Record<string, number> = {};

      for (const pos of positions || []) {
        for (const cand of pos.candidates || []) {
          if (typeof cand.votesCount === 'number') {
            nextVotesMap[cand.candidateId] = cand.votesCount;
            const prevV = prevVotesMapRef.current[cand.candidateId];
            if (!isInitialBaseline && typeof prevV === 'number' && cand.votesCount > prevV) {
              newDeltas[cand.candidateId] = cand.votesCount - prevV;
            }
          }
          if (typeof cand.rank === 'number') {
            nextRankMap[cand.candidateId] = cand.rank;
            const prevR = prevRankMapRef.current[cand.candidateId];
            if (!isInitialBaseline && typeof prevR === 'number' && cand.rank < prevR) {
              newRankGains[cand.candidateId] = cand.rank;
            }
          }
        }
      }

      prevVotesMapRef.current = nextVotesMap;
      prevRankMapRef.current = nextRankMap;

      if (Object.keys(newDeltas).length > 0 || Object.keys(newRankGains).length > 0) {
        if (Object.keys(newDeltas).length > 0) {
          setCandidateDeltas((prev) => ({ ...prev, ...newDeltas }));
        }
        if (Object.keys(newRankGains).length > 0) {
          setRankUpIds((prev) => ({ ...prev, ...newRankGains }));
        }
        if (deltaTimerRef.current) clearTimeout(deltaTimerRef.current);
        deltaTimerRef.current = setTimeout(() => {
          setCandidateDeltas({});
          setRankUpIds({});
        }, 3600);
      }
    },
    []
  );

  /**
   * Silent full/reconciliation fetch. Never shows loading page or flashes UI after initial load.
   */
  const fetchSnapshot = useCallback(
    async (opts?: { silent?: boolean; reconcile?: boolean }) => {
      if (!authToken || !session.situationRoomToken) return;
      if (!opts?.silent) setIsRefreshing(true);

      try {
        const params = new URLSearchParams();
        if (selectedElectionId) params.set('electionId', selectedElectionId);
        params.set('activityRange', activityRange);
        params.set('activityType', activityType);
        params.set('eventLimit', '60');
        if (opts?.reconcile) params.set('reconcile', '1');

        const res = await fetch(`/api/situation-room/snapshot?${params.toString()}`, {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'X-Situation-Room-Token': session.situationRoomToken,
          },
        });

        const data = await res.json().catch(() => ({}));

        if (res.status === 401 && data.requiresReauth) {
          onSessionExpired(
            data.message || 'Situation Room session expired. Please re-verify your password.'
          );
          return;
        }

        if (res.status === 403) {
          onSessionExpired(data.message || 'Access denied for Situation Room.');
          return;
        }

        if (!res.ok || !data.success) {
          setFetchError(data.message || 'Failed to sync Situation Room telemetry.');
          setConnectionHealth(
            typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : 'RECONNECTING'
          );
          return;
        }

        const nextSnapshot = data as SituationRoomSnapshot & { success: boolean };
        const incomingRev = Number(nextSnapshot.revision || 0);
        if (incomingRev > 0) {
          latestRevisionRef.current = Math.max(latestRevisionRef.current, incomingRev);
        }

        const srvEpoch = Number(nextSnapshot.serverEpochMs || Date.now());
        setServerOffsetMs(srvEpoch - Date.now());
        setDisplayServerNowMs(srvEpoch);

        const isInitialBaseline = prevTotalVotesCastRef.current === null;
        const prevTotalVotes = prevTotalVotesCastRef.current;
        const nextTotalVotes = Number(nextSnapshot.kpis?.totalVotesCast || 0);
        prevTotalVotesCastRef.current = nextTotalVotes;

        recordPositionDeltasAndRanks(nextSnapshot.positions || [], isInitialBaseline);

        // If authoritative reconciliation observed newly recorded confirmed ballots while disconnected
        if (!isInitialBaseline && prevTotalVotes !== null && nextTotalVotes > prevTotalVotes && opts?.reconcile) {
          triggerLiveVoteIndicator();
        }

        setSnapshot(nextSnapshot);
        setFetchError(null);
        setLastUpdatedAt(Date.now());
        setConnectionHealth(
          typeof navigator !== 'undefined' && !navigator.onLine
            ? 'OFFLINE'
            : sseConnected
            ? 'LIVE'
            : 'RECONNECTING'
        );

        // Preserve administrator's selected position unless missing from current election
        setSelectedPositionId((curr) => {
          const exists = (nextSnapshot.positions || []).some((p) => p.positionId === curr);
          return exists ? curr : nextSnapshot.positions?.[0]?.positionId || '';
        });
      } catch {
        setFetchError('Connection interrupted. Displaying last verified monitoring telemetry.');
        setConnectionHealth(
          typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : 'RECONNECTING'
        );
      } finally {
        setIsLoadingInitial(false);
        setIsRefreshing(false);
      }
    },
    [
      authToken,
      session.situationRoomToken,
      selectedElectionId,
      activityRange,
      activityType,
      sseConnected,
      onSessionExpired,
      recordPositionDeltasAndRanks,
      triggerLiveVoteIndicator,
    ]
  );

  /**
   * Applies an instant aggregated livePatch emitted via SSE immediately after a permanent vote commit.
   * Zero DB polling required; strictly idempotent per ballotEventId.
   */
  const applyLiveVotePatch = useCallback(
    (patch: SituationRoomLivePatch) => {
      if (!patch || !patch.ballotEventId) return;
      if (processedBallotEventIdsRef.current.has(patch.ballotEventId)) return;

      processedBallotEventIdsRef.current.add(patch.ballotEventId);
      if (processedBallotEventIdsRef.current.size > 500) {
        const oldest = processedBallotEventIdsRef.current.values().next().value;
        if (oldest) processedBallotEventIdsRef.current.delete(oldest);
      }

      const incomingRev = Number(patch.revision || 0);
      if (incomingRev > 0 && incomingRev < latestRevisionRef.current) {
        // Ignore stale out-of-order patches; reconciliation already holds newer state
        return;
      }
      if (incomingRev > latestRevisionRef.current) {
        latestRevisionRef.current = incomingRev;
      }

      setSnapshot((prev) => {
        if (!prev) return prev;
        if (patch.electionId && prev.election.id && patch.electionId !== prev.election.id) {
          return prev;
        }

        const nextActivityFeed = [...(prev.activityFeed || [])];
        if (patch.latestActivityItem) {
          const item = patch.latestActivityItem;
          const matchesType = activityType === 'all' || item.category === activityType;
          const alreadyListed = nextActivityFeed.some((x) => x.id === item.id);
          if (matchesType && !alreadyListed) {
            nextActivityFeed.unshift(item);
            if (nextActivityFeed.length > 60) nextActivityFeed.pop();
          }
        }

        return {
          ...prev,
          serverTime: patch.serverTime || prev.serverTime,
          serverEpochMs: patch.serverEpochMs || prev.serverEpochMs,
          revision: patch.revision ?? prev.revision,
          timer: patch.timer || prev.timer,
          visibility: patch.visibility || prev.visibility,
          kpis: patch.kpis || prev.kpis,
          activityCounters: patch.activityCounters || prev.activityCounters,
          positions: Array.isArray(patch.positions) ? patch.positions : prev.positions,
          activityFeed: nextActivityFeed,
        };
      });

      const srvEpoch = Number(patch.serverEpochMs || Date.now());
      setServerOffsetMs(srvEpoch - Date.now());
      setDisplayServerNowMs(srvEpoch);
      setLastUpdatedAt(Date.now());
      setFetchError(null);
      setConnectionHealth('LIVE');

      const nextTotal = Number(patch.kpis?.totalVotesCast || 0);
      if (prevTotalVotesCastRef.current === null || nextTotal > prevTotalVotesCastRef.current) {
        prevTotalVotesCastRef.current = nextTotal;
      }
      recordPositionDeltasAndRanks(patch.positions || [], false);
      triggerLiveVoteIndicator();
    },
    [activityType, recordPositionDeltasAndRanks, triggerLiveVoteIndicator]
  );

  // Reset baseline tracking when switching monitored election manually
  useEffect(() => {
    prevVotesMapRef.current = {};
    prevRankMapRef.current = {};
    prevTotalVotesCastRef.current = null;
    latestRevisionRef.current = 0;
  }, [selectedElectionId]);

  // Initial load & filter updates
  useEffect(() => {
    void fetchSnapshot({ silent: Boolean(snapshot) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedElectionId, activityRange, activityType]);

  // Monitor network online/offline status & SSE open/error health explicitly
  useEffect(() => {
    const handleOnline = () => {
      setConnectionHealth('RECONNECTING');
      if (!isMonitoringPaused) void fetchSnapshot({ silent: true, reconcile: true });
    };
    const handleOffline = () => {
      setConnectionHealth('OFFLINE');
    };
    const handleSseError = () => {
      setConnectionHealth(
        typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : 'RECONNECTING'
      );
    };
    const handleSseOpen = () => {
      setConnectionHealth('LIVE');
      if (!isMonitoringPaused) {
        void fetchSnapshot({ silent: true, reconcile: true });
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('gvox_situation_room_sse_error', handleSseError);
    window.addEventListener('gvox_situation_room_sse_open', handleSseOpen);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('gvox_situation_room_sse_error', handleSseError);
      window.removeEventListener('gvox_situation_room_sse_open', handleSseOpen);
    };
  }, [fetchSnapshot, isMonitoringPaused]);

  // Keep connectionHealth synchronized with SSE state
  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setConnectionHealth('OFFLINE');
    } else if (!sseConnected) {
      setConnectionHealth((curr) => (curr === 'OFFLINE' ? 'OFFLINE' : 'RECONNECTING'));
    } else if (!fetchError) {
      setConnectionHealth('LIVE');
    }
  }, [sseConnected, fetchError]);

  // Real-time SSE listener: fast-path livePatch for confirmed votes + coalesced sync for other events
  useEffect(() => {
    const scheduleCoalescedSync = () => {
      if (coalesceFetchTimerRef.current) {
        clearTimeout(coalesceFetchTimerRef.current);
      }
      coalesceFetchTimerRef.current = setTimeout(() => {
        coalesceFetchTimerRef.current = null;
        void fetchSnapshot({ silent: true });
      }, 220);
    };

    const handleSituationEvent = (ev: Event) => {
      if (isMonitoringPaused) return;
      const customEv = ev as CustomEvent<{
        type?: string;
        eventId?: string;
        payload?: {
          eventType?: string;
          ballotEventId?: string;
          electionId?: string;
          livePatch?: SituationRoomLivePatch | null;
        };
      }>;

      const eventId = String(customEv.detail?.eventId || '');
      if (eventId) {
        if (seenEventIdsRef.current.has(eventId)) return;
        seenEventIdsRef.current.add(eventId);
        if (seenEventIdsRef.current.size > 500) {
          const oldest = seenEventIdsRef.current.values().next().value;
          if (oldest) seenEventIdsRef.current.delete(oldest);
        }
      }

      const payload = customEv.detail?.payload;
      const activeTargetElec = selectedElectionId || snapshot?.election?.id || '';

      // Fast-path: Confirmed permanent vote carries pre-aggregated livePatch
      if (payload?.eventType === 'CAST_VOTE' && payload.livePatch) {
        if (!activeTargetElec || !payload.electionId || payload.electionId === activeTargetElec) {
          applyLiveVotePatch(payload.livePatch);
          return;
        }
      }

      // All other election/auth events coalesce cleanly without redundant DB queries
      scheduleCoalescedSync();
    };

    window.addEventListener('gvox_situation_room_sse', handleSituationEvent);
    return () => {
      window.removeEventListener('gvox_situation_room_sse', handleSituationEvent);
    };
  }, [
    applyLiveVotePatch,
    fetchSnapshot,
    isMonitoringPaused,
    selectedElectionId,
    snapshot?.election?.id,
  ]);

  // Authoritative periodic reconciliation every 20 seconds while unpaused
  useEffect(() => {
    if (isMonitoringPaused) return;
    const pollId = window.setInterval(() => {
      void fetchSnapshot({ silent: true, reconcile: true });
    }, 20000);
    return () => window.clearInterval(pollId);
  }, [fetchSnapshot, isMonitoringPaused]);

  // Client-side inactivity tracker + visibility reopen verification + periodic heartbeat
  useEffect(() => {
    const timeoutMs = session.inactivityTimeoutMs || 20 * 60 * 1000;

    const markActive = () => {
      const now = Date.now();
      if (now - lastUserInteractionRef.current > timeoutMs) {
        onSessionExpired(
          'Situation Room closed due to inactivity timeout. Please reauthenticate to resume monitoring.'
        );
        return;
      }
      lastUserInteractionRef.current = now;
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        const elapsed = Date.now() - lastUserInteractionRef.current;
        if (elapsed > timeoutMs) {
          onSessionExpired(
            'Application reopened after Situation Room inactivity period. Please reauthenticate.'
          );
          return;
        }
        if (!isMonitoringPaused) {
          void fetchSnapshot({ silent: true, reconcile: true });
        }
      }
    };

    window.addEventListener('mousemove', markActive);
    window.addEventListener('keydown', markActive);
    window.addEventListener('click', markActive);
    document.addEventListener('visibilitychange', handleVisibility);

    const idleCheckId = window.setInterval(async () => {
      const elapsed = Date.now() - lastUserInteractionRef.current;
      if (elapsed > timeoutMs) {
        onSessionExpired(
          'Situation Room secure session expired after inactivity period. Please re-verify your password.'
        );
        return;
      }
      try {
        const res = await fetch('/api/situation-room/heartbeat', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'X-Situation-Room-Token': session.situationRoomToken,
          },
        });
        if (res.status === 401) {
          onSessionExpired('Situation Room monitoring session expired. Please reauthenticate.');
        }
      } catch {
        // Offline handled by connectionHealth
      }
    }, 60000);

    return () => {
      window.removeEventListener('mousemove', markActive);
      window.removeEventListener('keydown', markActive);
      window.removeEventListener('click', markActive);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(idleCheckId);
    };
  }, [
    authToken,
    session.inactivityTimeoutMs,
    session.situationRoomToken,
    onSessionExpired,
    isMonitoringPaused,
    fetchSnapshot,
  ]);

  // Countdown calculation synchronized with server time
  const countdownSeconds = useMemo(() => {
    if (!snapshot?.timer) return null;
    if (snapshot.timer.state === 'ELECTION_SUSPENDED') return null;
    if (snapshot.timer.state === 'ELECTION_CLOSED' || snapshot.timer.state === 'ELECTION_COMPLETED') {
      return 0;
    }
    if (snapshot.timer.countdownTargetIso) {
      const targetMs = new Date(snapshot.timer.countdownTargetIso).getTime();
      if (Number.isFinite(targetMs)) {
        return Math.max(0, Math.floor((targetMs - displayServerNowMs) / 1000));
      }
    }
    return snapshot.timer.remainingSeconds;
  }, [snapshot?.timer, displayServerNowMs]);

  // Automatically trigger authoritative status reconciliation when countdown reaches zero
  useEffect(() => {
    if (!snapshot?.timer?.countdownTargetIso) return;
    if (
      countdownSeconds === 0 &&
      (snapshot.timer.state === 'BEFORE_ELECTION' || snapshot.timer.state === 'ELECTION_ACTIVE')
    ) {
      const key = `${snapshot.timer.state}:${snapshot.timer.countdownTargetIso}`;
      if (zeroCountdownTriggeredRef.current !== key) {
        zeroCountdownTriggeredRef.current = key;
        void fetchSnapshot({ silent: true, reconcile: true });
      }
    }
  }, [countdownSeconds, snapshot?.timer, fetchSnapshot]);

  const handleExitClick = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      await fetch('/api/situation-room/exit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          'X-Situation-Room-Token': session.situationRoomToken,
        },
        body: JSON.stringify({ electionId: selectedElectionId }),
      }).catch(() => {});
    } finally {
      onExit();
    }
  };

  const handleExportSummary = async (format: 'csv' | 'json') => {
    setIsExporting(format);
    try {
      const params = new URLSearchParams();
      if (selectedElectionId) params.set('electionId', selectedElectionId);
      params.set('format', format);

      const res = await fetch(`/api/situation-room/export?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${authToken}`,
          'X-Situation-Room-Token': session.situationRoomToken,
        },
      });
      if (res.status === 401) {
        onSessionExpired('Situation Room session expired. Please reauthenticate.');
        return;
      }
      if (!res.ok) return;

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug = (snapshot?.election.title || 'election')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 36);
      a.download = `gvox-situation-room-${slug || 'summary'}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setIsExporting(null);
    }
  };

  const activePosition = useMemo(() => {
    if (!snapshot?.positions?.length) return null;
    return (
      snapshot.positions.find((p) => p.positionId === selectedPositionId) || snapshot.positions[0]
    );
  }, [snapshot?.positions, selectedPositionId]);

  const activeCandidateOrderKey = useMemo(
    () =>
      (activePosition?.candidates || [])
        .map((c) => `${c.candidateId}:${c.rank ?? 0}`)
        .join('|'),
    [activePosition]
  );

  // Smooth FLIP transition whenever candidate rankings swap inside activePosition
  useLayoutEffect(() => {
    const prevRects = prevCandidateRectsRef.current;
    const nextRects = new Map<string, DOMRect>();

    candidateCardRefs.current.forEach((el, id) => {
      if (!el) return;
      const newRect = el.getBoundingClientRect();
      nextRects.set(id, newRect);

      const oldRect = prevRects.get(id);
      if (oldRect) {
        const dx = oldRect.left - newRect.left;
        const dy = oldRect.top - newRect.top;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
          el.style.transition = 'none';
          el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              el.style.transition = 'transform 540ms cubic-bezier(0.22, 1, 0.36, 1)';
              el.style.transform = 'translate3d(0, 0, 0)';
            });
          });
        }
      }
    });

    prevCandidateRectsRef.current = nextRects;
  }, [activeCandidateOrderKey, activePosition?.positionId]);

  const maxCandidateVotesInPosition = useMemo(() => {
    if (!activePosition || !activePosition.candidates.length) return 0;
    return activePosition.candidates.reduce(
      (max, c) => Math.max(max, Number(c.votesCount || 0)),
      0
    );
  }, [activePosition]);

  const durationParts = formatDurationParts(countdownSeconds);
  const turnoutPct = snapshot?.kpis.turnoutPercentage ?? 0;
  const ringRadius = 52;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringStrokeOffset = ringCircumference * (1 - Math.min(100, Math.max(0, turnoutPct)) / 100);

  // Scoped Theme Tokens (Orange-and-White vs High-Contrast Dark Navy)
  const bgCanvas = darkMode ? 'bg-[#090F1E] text-slate-100' : 'bg-[#FFFBF7] text-[#111111]';
  const cardSurface = darkMode
    ? 'bg-[#11192E] border-slate-700/80 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.65)]'
    : 'bg-white border-[#F36B14]/20 shadow-[0_10px_28px_-12px_rgba(17,17,17,0.08)]';
  const subtleSurface = darkMode
    ? 'bg-[#17213A] border-slate-700/70'
    : 'bg-[#FFF1E6]/55 border-[#F36B14]/20';
  const mutedText = darkMode ? 'text-slate-400' : 'text-[#111111]/65';
  const strongText = darkMode ? 'text-white' : 'text-[#111111]';

  return (
    <div
      ref={rootRef}
      className={`fixed inset-0 z-[9990] overflow-y-auto transition-colors duration-200 ${bgCanvas}`}
      role="region"
      aria-label="Live Election Situation Room"
    >
      {/* Centre-Top Unobtrusive Live Vote Recorded Indicator (Zero PII / Zero Ballot Details) */}
      <div
        className="fixed top-3 left-1/2 -translate-x-1/2 z-50 pointer-events-none"
        aria-live="polite"
      >
        <div
          key={liveVoteIndicator.pulseKey}
          className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border shadow-lg backdrop-blur-md text-xs font-extrabold tracking-wider uppercase transition-all duration-300 ${
            liveVoteIndicator.visible
              ? 'opacity-100 translate-y-0 scale-100'
              : 'opacity-0 -translate-y-2 scale-95'
          } ${
            darkMode
              ? 'bg-[#11192E]/95 border-[#F36B14] text-white shadow-[0_0_24px_rgba(243,107,20,0.4)]'
              : 'bg-white/95 border-[#F36B14] text-[#111111] shadow-[0_8px_24px_rgba(243,107,20,0.28)]'
          }`}
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-85" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
          </span>
          <span className="text-[#F36B14]">NEW VOTE RECORDED</span>
          <ArrowUpRight className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
        </div>
      </div>

      {/* Top Sticky Command Centre Header */}
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-md transition-colors ${
          darkMode
            ? 'bg-[#0C1324]/95 border-slate-700/90'
            : 'bg-white/95 border-[#F36B14]/25 shadow-xs'
        }`}
      >
        <div className="max-w-[1680px] mx-auto px-4 sm:px-6 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Brand + Election Identity */}
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#F36B14] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Radio className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-extrabold uppercase tracking-widest text-[#F36B14]">
                  G-VOX LIVE ELECTION SITUATION ROOM
                </span>
                {snapshot && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${
                      darkMode
                        ? 'bg-slate-800 border-slate-700 text-slate-300'
                        : 'bg-[#FFF1E6] border-[#F36B14]/25 text-[#C2510A]'
                    }`}
                  >
                    {snapshot.election.referenceNumber}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2.5 flex-wrap mt-0.5">
                {snapshot && snapshot.electionsList.length > 1 ? (
                  <select
                    value={selectedElectionId || snapshot.election.id}
                    onChange={(e) => setSelectedElectionId(e.target.value)}
                    aria-label="Select election to monitor"
                    className={`text-sm sm:text-base font-extrabold rounded-lg px-2 py-0.5 border focus:outline-none focus:border-[#F36B14] cursor-pointer ${
                      darkMode
                        ? 'bg-slate-800 border-slate-700 text-white'
                        : 'bg-[#FFFBF7] border-[#111111]/15 text-[#111111]'
                    }`}
                  >
                    {snapshot.electionsList.map((el) => (
                      <option key={el.id} value={el.id}>
                        {el.title} ({el.status.toUpperCase()})
                      </option>
                    ))}
                  </select>
                ) : (
                  <h1 className={`text-sm sm:text-lg font-extrabold truncate ${strongText}`}>
                    {snapshot?.election.title || 'Loading Election...'}
                  </h1>
                )}
                {snapshot && (
                  <span className={`text-xs font-semibold truncate ${mutedText}`}>
                    · {snapshot.election.organization} · {snapshot.election.votingMethodLabel}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right Telemetry & Command Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Connection Health Indicator */}
            <div
              className={`h-9 px-3 rounded-xl border inline-flex items-center gap-2 text-xs font-extrabold whitespace-nowrap shrink-0 ${
                isMonitoringPaused
                  ? darkMode
                    ? 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                    : 'bg-amber-50 border-amber-300 text-amber-800'
                  : connectionHealth === 'LIVE'
                  ? darkMode
                    ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : connectionHealth === 'RECONNECTING'
                  ? darkMode
                    ? 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                    : 'bg-amber-50 border-amber-300 text-amber-800'
                  : darkMode
                  ? 'bg-rose-950/70 border-rose-500/40 text-rose-300'
                  : 'bg-rose-50 border-rose-300 text-rose-800'
              }`}
              title="Real-time server telemetry status"
            >
              {isMonitoringPaused ? (
                <>
                  <Pause className="w-3.5 h-3.5 shrink-0" />
                  <span>PAUSED</span>
                </>
              ) : connectionHealth === 'LIVE' ? (
                <>
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                  </span>
                  <span>LIVE</span>
                </>
              ) : connectionHealth === 'RECONNECTING' ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>RECONNECTING</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  <span>OFFLINE</span>
                </>
              )}
            </div>

            {/* Authoritative Server Clock & Last Updated */}
            <div
              className={`h-9 px-3 rounded-xl border hidden sm:inline-flex items-center gap-2 text-xs font-mono tabular-nums whitespace-nowrap shrink-0 ${
                darkMode
                  ? 'bg-slate-900 border-slate-700 text-slate-200'
                  : 'bg-[#FFFBF7] border-[#111111]/12 text-[#111111]'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              <span className="font-bold">
                {new Date(displayServerNowMs).toLocaleTimeString('en-US', {
                  timeZone: 'Africa/Lagos',
                  hour: 'numeric',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: true,
                })}{' '}
                WAT
              </span>
              <span className={`text-[10px] ${mutedText}`}>
                · Updated{' '}
                {new Date(lastUpdatedAt).toLocaleTimeString('en-US', {
                  timeZone: 'Africa/Lagos',
                  hour: 'numeric',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: true,
                })}
              </span>
            </div>

            {/* Admin Identity Tag */}
            <div
              className={`h-9 px-3 rounded-xl border hidden lg:inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0 ${
                darkMode
                  ? 'bg-slate-900 border-slate-700 text-slate-200'
                  : 'bg-white border-[#111111]/12 text-[#111111]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              <span className="max-w-[130px] truncate">{adminName}</span>
              <span className="text-[#F36B14] text-[10px] font-extrabold uppercase">
                {adminRoleLabel}
              </span>
            </div>

            {/* Pause / Resume Live Monitoring */}
            <button
              type="button"
              onClick={() => {
                setIsMonitoringPaused((wasPaused) => {
                  const next = !wasPaused;
                  if (!next) {
                    void fetchSnapshot({ silent: true, reconcile: true });
                  }
                  return next;
                });
              }}
              className={`h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                darkMode
                  ? 'bg-slate-800 border-slate-700 text-slate-100 hover:border-[#F36B14]'
                  : 'bg-white border-[#111111]/15 text-[#111111] hover:border-[#F36B14]'
              }`}
            >
              {isMonitoringPaused ? (
                <>
                  <Play className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Resume Live</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                  <span className="hidden md:inline">Pause Live</span>
                </>
              )}
            </button>

            {/* Manual Refresh */}
            <button
              type="button"
              onClick={() => void fetchSnapshot({ silent: true, reconcile: true })}
              disabled={isRefreshing}
              className={`h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                darkMode
                  ? 'bg-slate-800 border-slate-700 text-slate-100 hover:border-[#F36B14]'
                  : 'bg-white border-[#111111]/15 text-[#111111] hover:border-[#F36B14]'
              }`}
              title="Reconcile Situation Room telemetry now"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#F36B14] shrink-0 ${
                  isRefreshing ? 'animate-spin' : ''
                }`}
              />
              <span className="hidden md:inline">Refresh</span>
            </button>

            {/* Export Summary (CSV) */}
            <button
              type="button"
              onClick={() => void handleExportSummary('csv')}
              disabled={isExporting !== null || !snapshot}
              className={`h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                darkMode
                  ? 'bg-slate-800 border-slate-700 text-slate-100 hover:border-[#F36B14]'
                  : 'bg-white border-[#111111]/15 text-[#111111] hover:border-[#F36B14]'
              }`}
              title="Export authorized monitoring summary CSV"
            >
              <Download className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              <span className="hidden md:inline">
                {isExporting === 'csv' ? 'Exporting...' : 'Export CSV'}
              </span>
            </button>

            {/* Theme Toggle: Crisp G-VOX Orange-White vs Dark Navy Monitoring */}
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className={`h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                darkMode
                  ? 'bg-slate-800 border-slate-700 text-amber-300 hover:border-[#F36B14]'
                  : 'bg-white border-[#111111]/15 text-[#111111] hover:border-[#F36B14]'
              }`}
              title="Toggle high-contrast Dark Navy monitoring theme"
            >
              {darkMode ? (
                <>
                  <Sun className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden lg:inline">Orange &amp; White</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                  <span className="hidden lg:inline">Navy Contrast</span>
                </>
              )}
            </button>

            {/* Fullscreen Toggle */}
            <button
              type="button"
              onClick={toggleFullscreen}
              className={`h-9 w-9 rounded-xl border inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                darkMode
                  ? 'bg-slate-800 border-slate-700 text-slate-200 hover:border-[#F36B14]'
                  : 'bg-white border-[#111111]/15 text-[#111111] hover:border-[#F36B14]'
              }`}
              aria-label={isFullscreen ? 'Exit browser fullscreen' : 'Enter browser fullscreen'}
              title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            {/* EXIT SITUATION ROOM */}
            <button
              type="button"
              onClick={handleExitClick}
              className="h-9 px-4 rounded-xl bg-[#F36B14] hover:bg-[#D95A0B] text-white text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>EXIT SITUATION ROOM</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Command Workspace */}
      <main className="max-w-[1680px] mx-auto px-4 sm:px-6 py-5 space-y-5">
        {fetchError && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 text-xs font-semibold ${
              darkMode
                ? 'bg-amber-950/50 border-amber-500/40 text-amber-200'
                : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <span>{fetchError}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchSnapshot({ silent: true, reconcile: true })}
              className="px-3 py-1 rounded-lg bg-[#F36B14] text-white font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry Sync
            </button>
          </div>
        )}

        {isLoadingInitial && !snapshot ? (
          <div className={`rounded-2xl border p-12 text-center ${cardSurface}`}>
            <RefreshCw className="w-8 h-8 text-[#F36B14] animate-spin mx-auto mb-3" />
            <p className={`text-sm font-extrabold ${strongText}`}>
              Initializing Live Election Situation Room Telemetry...
            </p>
            <p className={`text-xs mt-1 ${mutedText}`}>
              Synchronizing authoritative clock, candidate standings, and anonymized voter feed.
            </p>
          </div>
        ) : snapshot ? (
          <>
            {/* 1. Authoritative Election Countdown Timer Strip */}
            <section
              aria-label="Election Schedule Countdown"
              className={`rounded-2xl border px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${cardSurface}`}
            >
              <div className="flex items-start sm:items-center gap-3.5">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    snapshot.timer.state === 'ELECTION_ACTIVE'
                      ? 'bg-[#F36B14] text-white'
                      : snapshot.timer.state === 'ELECTION_SUSPENDED'
                      ? 'bg-amber-500 text-white'
                      : darkMode
                      ? 'bg-slate-800 text-slate-200'
                      : 'bg-[#FFF1E6] text-[#C2510A]'
                  }`}
                >
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#F36B14]">
                      {snapshot.timer.label}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider border ${
                        snapshot.timer.state === 'ELECTION_ACTIVE'
                          ? darkMode
                            ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : snapshot.timer.state === 'ELECTION_SUSPENDED'
                          ? darkMode
                            ? 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                            : 'bg-amber-50 border-amber-200 text-amber-800'
                          : darkMode
                          ? 'bg-slate-800 border-slate-600 text-slate-300'
                          : 'bg-[#111111]/5 border-[#111111]/15 text-[#111111]/75'
                      }`}
                    >
                      {snapshot.timer.state.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className={`text-xs mt-0.5 ${mutedText}`}>{snapshot.timer.sublabel}</p>
                  <div className={`text-[11px] mt-1 font-mono tabular-nums ${mutedText}`}>
                    Window:{' '}
                    {snapshot.timer.startDate
                      ? formatWat12hDateTime(snapshot.timer.startDate, { shortMonth: true })
                      : 'Not scheduled'}{' '}
                    →{' '}
                    {snapshot.timer.endDate
                      ? formatWat12hDateTime(snapshot.timer.endDate, { shortMonth: true })
                      : 'Not scheduled'}
                  </div>
                </div>
              </div>

              {/* Countdown Digits */}
              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                {[
                  { label: 'DAYS', value: durationParts.days },
                  { label: 'HRS', value: durationParts.hours },
                  { label: 'MIN', value: durationParts.minutes },
                  { label: 'SEC', value: durationParts.seconds },
                ].map((unit) => (
                  <div
                    key={unit.label}
                    className={`min-w-[62px] sm:min-w-[70px] rounded-xl border px-3 py-2 text-center ${subtleSurface}`}
                  >
                    <div
                      className={`text-xl sm:text-2xl font-extrabold font-mono tabular-nums leading-none ${strongText}`}
                    >
                      {unit.value}
                    </div>
                    <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#F36B14] mt-1">
                      {unit.label}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 2. Top Election Statistics — 6 Primary KPI Cards */}
            <section
              aria-label="Primary Election Command Statistics"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4"
            >
              {/* KPI 1 */}
              <div className={`rounded-2xl border p-4 flex flex-col justify-between ${cardSurface}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-[10px] font-extrabold uppercase tracking-wider ${mutedText}`}>
                    {snapshot.election.isScratchCardElection
                      ? 'Approved Eligible Cards'
                      : 'Total Registered Voters'}
                  </span>
                  <Users className="w-4 h-4 text-[#F36B14] shrink-0" />
                </div>
                <p className={`text-2xl sm:text-3xl font-extrabold font-mono tabular-nums mt-2 ${strongText}`}>
                  {snapshot.kpis.eligibleElectorate.toLocaleString()}
                </p>
                <p className={`text-[11px] mt-2 ${mutedText}`}>
                  {snapshot.election.isScratchCardElection
                    ? `${snapshot.kpis.scratchCardMetrics.cardsGenerated.toLocaleString()} total generated`
                    : `${snapshot.kpis.totalRegisteredVoters.toLocaleString()} registered records`}
                </p>
              </div>

              {/* KPI 2 */}
              <div className={`rounded-2xl border p-4 flex flex-col justify-between ${cardSurface}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-[10px] font-extrabold uppercase tracking-wider ${mutedText}`}>
                    Successful Logins
                  </span>
                  <UserCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                </div>
                <p className={`text-2xl sm:text-3xl font-extrabold font-mono tabular-nums mt-2 ${strongText}`}>
                  {snapshot.kpis.uniqueSuccessfulLogins.toLocaleString()}
                </p>
                <p className={`text-[11px] mt-2 ${mutedText}`}>
                  Unique eligible {snapshot.election.isScratchCardElection ? 'cards' : 'voters'} verified
                </p>
              </div>

              {/* KPI 3 */}
              <div className={`rounded-2xl border p-4 flex flex-col justify-between ${cardSurface}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-[10px] font-extrabold uppercase tracking-wider ${mutedText}`}>
                    Total Votes Cast
                  </span>
                  <Vote className="w-4 h-4 text-[#F36B14] shrink-0" />
                </div>
                <p className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums mt-2 text-[#F36B14]">
                  {snapshot.kpis.totalVotesCast.toLocaleString()}
                </p>
                <p className={`text-[11px] mt-2 ${mutedText}`}>
                  Unique permanently recorded ballots
                </p>
              </div>

              {/* KPI 4 */}
              <div className={`rounded-2xl border p-4 flex flex-col justify-between ${cardSurface}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-[10px] font-extrabold uppercase tracking-wider ${mutedText}`}>
                    Votes Remaining
                  </span>
                  <TrendingUp className="w-4 h-4 text-[#F36B14] shrink-0" />
                </div>
                <p className={`text-2xl sm:text-3xl font-extrabold font-mono tabular-nums mt-2 ${strongText}`}>
                  {snapshot.kpis.votesRemaining.toLocaleString()}
                </p>
                <p className={`text-[11px] mt-2 ${mutedText}`}>
                  Eligible electorate minus cast ballots
                </p>
              </div>

              {/* KPI 5 */}
              <div className={`rounded-2xl border p-4 flex flex-col justify-between ${cardSurface}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-[10px] font-extrabold uppercase tracking-wider ${mutedText}`}>
                    Voter Turnout
                  </span>
                  <svg className="w-8 h-8 -rotate-90 shrink-0" viewBox="0 0 36 36">
                    <circle
                      cx="18"
                      cy="18"
                      r="14"
                      fill="none"
                      stroke={darkMode ? '#334155' : '#FFE4CC'}
                      strokeWidth="4"
                    />
                    <circle
                      cx="18"
                      cy="18"
                      r="14"
                      fill="none"
                      stroke="#F36B14"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 14}
                      strokeDashoffset={
                        2 * Math.PI * 14 * (1 - Math.min(100, Math.max(0, turnoutPct)) / 100)
                      }
                      className="transition-all duration-500 ease-out"
                    />
                  </svg>
                </div>
                <p className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums mt-1 text-[#F36B14]">
                  {turnoutPct.toFixed(1)}%
                </p>
                <p className={`text-[11px] mt-2 ${mutedText}`}>
                  Real-time turnout participation
                </p>
              </div>

              {/* KPI 6 */}
              <div className={`rounded-2xl border p-4 flex flex-col justify-between ${cardSurface}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-[10px] font-extrabold uppercase tracking-wider ${mutedText}`}>
                    Voters Yet To Vote
                  </span>
                  <Clock className="w-4 h-4 text-[#F36B14] shrink-0" />
                </div>
                <p className={`text-2xl sm:text-3xl font-extrabold font-mono tabular-nums mt-2 ${strongText}`}>
                  {snapshot.kpis.votersYetToVote.toLocaleString()}
                </p>
                <p className={`text-[11px] mt-2 ${mutedText}`}>
                  {snapshot.election.isScratchCardElection
                    ? 'Unused eligible scratch cards'
                    : 'Registered voters not yet voted'}
                </p>
              </div>
            </section>

            {/* Optional Scratch Card Inventory Strip (Zero Serials Exposed) */}
            {snapshot.election.isScratchCardElection && (
              <section
                aria-label="Scratch Card Inventory Status"
                className={`rounded-2xl border px-5 py-3.5 ${cardSurface}`}
              >
                <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
                  <div className="flex items-center gap-2">
                    <Ticket className="w-4 h-4 text-[#F36B14]" />
                    <h2 className={`text-xs font-extrabold uppercase tracking-wider ${strongText}`}>
                      Scratch Card Operational Status (Serials &amp; Mappings Strictly Masked)
                    </h2>
                  </div>
                  <span className={`text-[11px] font-semibold ${mutedText}`}>
                    Generated cards are never counted as ballots until cast
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                  {[
                    { label: 'Generated', val: snapshot.kpis.scratchCardMetrics.cardsGenerated },
                    { label: 'Allocated', val: snapshot.kpis.scratchCardMetrics.cardsAllocated },
                    { label: 'Activated', val: snapshot.kpis.scratchCardMetrics.cardsApprovedActivated },
                    { label: 'Pending Approval', val: snapshot.kpis.scratchCardMetrics.cardsPendingApproval },
                    { label: 'Cards Used', val: snapshot.kpis.scratchCardMetrics.cardsUsed },
                    { label: 'Unused Eligible', val: snapshot.kpis.scratchCardMetrics.cardsUnused },
                    { label: 'Revoked', val: snapshot.kpis.scratchCardMetrics.cardsRevoked },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className={`rounded-xl border px-3 py-2 ${subtleSurface}`}
                    >
                      <span className={`block text-[10px] font-bold uppercase ${mutedText}`}>
                        {item.label}
                      </span>
                      <span className={`block text-base font-extrabold font-mono tabular-nums mt-0.5 ${strongText}`}>
                        {item.val.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 3. Main Split Grid: Left 2/3 Live Candidate Monitoring + Turnout Gauge | Right 1/3 Activity Monitor */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* LEFT 8 COLUMNS: Candidate Bar Chart + Election Turnout Progress */}
              <div className="xl:col-span-8 space-y-5">
                {/* Live Candidate Monitoring Card */}
                <section
                  aria-label="Live Candidate Monitoring"
                  className={`rounded-2xl border p-5 space-y-5 ${cardSurface}`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <BarChart3 className="w-5 h-5 text-[#F36B14]" />
                        <h2 className={`text-base sm:text-lg font-extrabold ${strongText}`}>
                          Live Candidate Standings by Position
                        </h2>
                      </div>
                      <p className={`text-xs mt-0.5 ${mutedText}`}>
                        Real-time validated ballot tallies. Overall unique voters cast remain{' '}
                        <span className="font-mono font-bold tabular-nums">
                          {snapshot.kpis.totalVotesCast.toLocaleString()}
                        </span>{' '}
                        across all positions.
                      </p>
                    </div>

                    {activePosition && !snapshot.visibility.resultsEmbargoed && (
                      <div
                        className={`rounded-xl border px-3.5 py-2 text-right shrink-0 ${subtleSurface}`}
                      >
                        <span className={`block text-[10px] font-extrabold uppercase ${mutedText}`}>
                          {activePosition.positionTitle} Valid Votes
                        </span>
                        <span className="block text-lg font-extrabold font-mono tabular-nums text-[#F36B14]">
                          {(activePosition.totalVotesCast ?? 0).toLocaleString()}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Position Selector Tabs */}
                  {snapshot.positions.length > 0 && (
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {snapshot.positions.map((pos) => {
                        const isActiveTab = activePosition?.positionId === pos.positionId;
                        return (
                          <button
                            key={pos.positionId}
                            type="button"
                            onClick={() => setSelectedPositionId(pos.positionId)}
                            className={`h-10 px-4 rounded-xl border text-xs font-extrabold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                              isActiveTab
                                ? 'bg-[#F36B14] border-[#F36B14] text-white shadow-xs'
                                : darkMode
                                ? 'bg-slate-900 border-slate-700 text-slate-300 hover:border-[#F36B14]'
                                : 'bg-[#FFFBF7] border-[#111111]/12 text-[#111111] hover:border-[#F36B14]'
                            }`}
                          >
                            <span>{pos.positionTitle}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums ${
                                isActiveTab
                                  ? 'bg-white/20 text-white'
                                  : darkMode
                                  ? 'bg-slate-800 text-slate-300'
                                  : 'bg-[#FFF1E6] text-[#C2510A]'
                              }`}
                            >
                              {pos.totalCandidates}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Candidate Chart Area */}
                  {snapshot.positions.length === 0 ? (
                    <div className={`rounded-2xl border p-10 text-center ${subtleSurface}`}>
                      <p className={`text-sm font-bold ${strongText}`}>
                        No elective positions configured yet for this election.
                      </p>
                    </div>
                  ) : snapshot.visibility.resultsEmbargoed ? (
                    <div className={`rounded-2xl border p-8 text-center space-y-3 ${subtleSurface}`}>
                      <div className="w-12 h-12 rounded-2xl bg-[#F36B14]/15 text-[#F36B14] flex items-center justify-center mx-auto">
                        <Lock className="w-6 h-6" />
                      </div>
                      <h3 className={`text-base font-extrabold ${strongText}`}>
                        Live Candidate Totals Embargoed During Active Voting
                      </h3>
                      <p className={`text-xs max-w-xl mx-auto leading-relaxed ${mutedText}`}>
                        {snapshot.visibility.embargoMessage}
                      </p>
                    </div>
                  ) : !activePosition || activePosition.candidates.length === 0 ? (
                    <div className={`rounded-2xl border p-10 text-center ${subtleSurface}`}>
                      <p className={`text-sm font-bold ${strongText}`}>
                        No approved aspirants registered for {activePosition?.positionTitle || 'this position'}.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Position Status Banner */}
                      <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                        <div className="flex items-center gap-2">
                          <span className={`font-extrabold ${strongText}`}>
                            {activePosition.positionTitle}
                          </span>
                          {activePosition.isTie && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold uppercase">
                              TIED AT LEAD
                            </span>
                          )}
                          {activePosition.isUnopposed && (
                            <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-900 border border-sky-300 text-[10px] font-extrabold uppercase">
                              UNOPPOSED
                            </span>
                          )}
                          {maxCandidateVotesInPosition === 0 && (
                            <span className={`text-[11px] font-semibold ${mutedText}`}>
                              · 0 votes recorded for this office yet
                            </span>
                          )}
                        </div>
                        <span className={`text-[11px] font-semibold ${mutedText}`}>
                          {snapshot.timer.state === 'ELECTION_CLOSED' ||
                          snapshot.timer.state === 'ELECTION_COMPLETED'
                            ? 'Final Recorded Standing'
                            : 'Live Preliminary Standing (Voting in Progress)'}
                        </span>
                      </div>

                      {/* Vertical Bar Chart with Circular Candidate Photos Above Each Bar */}
                      <div
                        className={`rounded-2xl border p-4 sm:p-6 overflow-x-auto ${subtleSurface}`}
                      >
                        <div
                          className="grid gap-4 items-end min-w-max sm:min-w-0"
                          style={{
                            gridTemplateColumns: `repeat(${activePosition.candidates.length}, minmax(135px, 1fr))`,
                          }}
                        >
                          {activePosition.candidates.map((cand) => {
                            const votesVal = Number(cand.votesCount || 0);
                            const pct = Number(cand.percentageOfValidVotes || 0);
                            const delta = candidateDeltas[cand.candidateId] || 0;
                            const isChanged = delta > 0;
                            const rankGainedTo = rankUpIds[cand.candidateId];
                            const barHeightPct =
                              maxCandidateVotesInPosition > 0
                                ? Math.max(8, Math.round((votesVal / maxCandidateVotesInPosition) * 100))
                                : 0;

                            return (
                              <div
                                key={cand.candidateId}
                                ref={(el) => {
                                  if (el) candidateCardRefs.current.set(cand.candidateId, el);
                                  else candidateCardRefs.current.delete(cand.candidateId);
                                }}
                                className="flex flex-col items-center text-center group will-change-transform"
                              >
                                {/* Rank + Selective Delta / Promotion Badge */}
                                <div className="h-6 flex items-center justify-center gap-1 mb-1">
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-extrabold ${
                                      cand.isTied
                                        ? 'bg-amber-500 text-white'
                                        : cand.isLeading
                                        ? 'bg-[#F36B14] text-white'
                                        : darkMode
                                        ? 'bg-slate-800 text-slate-300'
                                        : 'bg-white border border-[#111111]/12 text-[#111111]/75'
                                    }`}
                                  >
                                    {cand.isTied
                                      ? `TIED #${cand.rank}`
                                      : cand.isLeading
                                      ? '#1 LEADING'
                                      : `#${cand.rank ?? '-'}`}
                                  </span>
                                  {isChanged && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-500 text-white text-[10px] font-mono font-extrabold animate-in fade-in zoom-in-95 duration-200">
                                      +{delta}
                                    </span>
                                  )}
                                  {rankGainedTo && (
                                    <span
                                      className="px-1.5 py-0.5 rounded-md bg-sky-500 text-white text-[10px] font-mono font-extrabold"
                                      title="Ranking improved"
                                    >
                                      ↑#{rankGainedTo}
                                    </span>
                                  )}
                                </div>

                                {/* Circular Candidate Photograph Above Bar */}
                                <div className="mb-2">
                                  <CircularCandidateAvatar
                                    name={cand.fullName}
                                    photoUrl={cand.photoUrl}
                                    isLeading={cand.isLeading}
                                    isTied={cand.isTied}
                                    isChanged={isChanged}
                                    darkMode={darkMode}
                                  />
                                </div>

                                {/* Vote Count & Share Above Bar (Only animates when changed) */}
                                <div className="mb-2 space-y-0.5">
                                  <div className="leading-none flex justify-center">
                                    <AnimatedVoteCounter
                                      value={votesVal}
                                      isChanged={isChanged}
                                      className={`text-xl sm:text-2xl font-extrabold font-mono tabular-nums ${
                                        cand.isLeading ? 'text-[#F36B14]' : strongText
                                      }`}
                                    />
                                  </div>
                                  <div
                                    className={`text-[11px] font-mono font-bold tabular-nums ${mutedText}`}
                                  >
                                    {pct.toFixed(1)}%
                                  </div>
                                </div>

                                {/* Vertical Bar Track & Animated Bar (Only changed bar highlights) */}
                                <div
                                  className={`w-16 sm:w-20 h-44 rounded-t-xl border flex items-end p-1 overflow-hidden transition-colors duration-300 ${
                                    isChanged
                                      ? 'border-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.28)]'
                                      : darkMode
                                      ? 'bg-slate-900/90 border-slate-700'
                                      : 'bg-white border-[#111111]/10'
                                  } ${darkMode ? 'bg-slate-900/90' : 'bg-white'}`}
                                >
                                  <div
                                    className={`w-full rounded-t-lg transition-[height] duration-700 ease-out ${
                                      cand.isTied
                                        ? 'bg-gradient-to-t from-amber-600 to-amber-400'
                                        : cand.isLeading
                                        ? 'bg-gradient-to-t from-[#D95A0B] via-[#F36B14] to-[#FF8E42] shadow-[0_0_20px_rgba(243,107,20,0.35)]'
                                        : darkMode
                                        ? 'bg-gradient-to-t from-slate-600 to-slate-400'
                                        : 'bg-gradient-to-t from-[#1E293B] to-[#475569]'
                                    }`}
                                    style={{ height: `${barHeightPct}%` }}
                                  />
                                </div>

                                {/* Candidate Identity & Gap Below Bar */}
                                <div
                                  className={`w-full pt-2.5 mt-0 border-t ${
                                    darkMode ? 'border-slate-700' : 'border-[#111111]/15'
                                  }`}
                                >
                                  <p
                                    className={`text-xs sm:text-sm font-extrabold truncate px-1 ${strongText}`}
                                    title={cand.fullName}
                                  >
                                    {cand.fullName}
                                  </p>
                                  <p
                                    className={`text-[11px] font-semibold truncate px-1 ${mutedText}`}
                                    title={cand.partyOrAffiliation}
                                  >
                                    {cand.partyOrAffiliation}
                                  </p>
                                  <p className="text-[10px] font-mono font-bold mt-1 tabular-nums text-[#F36B14]">
                                    {maxCandidateVotesInPosition === 0
                                      ? '0 votes'
                                      : cand.votesFromLeader === 0
                                      ? cand.isTied
                                        ? 'Tied at top'
                                        : 'Current leader'
                                      : `-${Number(cand.votesFromLeader || 0).toLocaleString()} behind leader`}
                                  </p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                {/* Live Election Progress & Circular Turnout Visualization */}
                <section
                  aria-label="Election Turnout Progress Visualization"
                  className={`rounded-2xl border p-5 ${cardSurface}`}
                >
                  <div className="flex flex-col md:flex-row items-center gap-6">
                    {/* Circular Progress Indicator */}
                    <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
                      <svg className="w-32 h-32 -rotate-90" viewBox="0 0 128 128">
                        <circle
                          cx="64"
                          cy="64"
                          r={ringRadius}
                          fill="none"
                          stroke={darkMode ? '#1E293B' : '#FFE4CC'}
                          strokeWidth="12"
                        />
                        <circle
                          cx="64"
                          cy="64"
                          r={ringRadius}
                          fill="none"
                          stroke="#F36B14"
                          strokeWidth="12"
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringStrokeOffset}
                          className="transition-all duration-700 ease-out"
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className={`text-xl font-extrabold font-mono tabular-nums ${strongText}`}>
                          {turnoutPct.toFixed(1)}%
                        </span>
                        <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#F36B14]">
                          TURNOUT
                        </span>
                      </div>
                    </div>

                    {/* Horizontal Bar + Quantitative Counters */}
                    <div className="flex-1 w-full space-y-4">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                          <h3 className={`text-sm sm:text-base font-extrabold ${strongText}`}>
                            Live Election Participation &amp; Completion
                          </h3>
                          <p className={`text-xs mt-0.5 ${mutedText}`}>
                            {snapshot.kpis.totalVotesCast.toLocaleString()} of{' '}
                            {snapshot.kpis.eligibleElectorate.toLocaleString()} eligible{' '}
                            {snapshot.election.isScratchCardElection ? 'cards' : 'voters'} have cast
                            ballots.
                          </p>
                        </div>
                        <span className="text-sm font-mono font-extrabold text-[#F36B14] tabular-nums">
                          {turnoutPct.toFixed(2)}% Complete
                        </span>
                      </div>

                      <div
                        className={`w-full h-3.5 rounded-full overflow-hidden ${
                          darkMode ? 'bg-slate-800' : 'bg-[#FFF1E6]'
                        }`}
                      >
                        <div
                          className="h-full bg-gradient-to-r from-[#D95A0B] via-[#F36B14] to-[#FF8E42] rounded-full transition-all duration-700 ease-out"
                          style={{ width: `${Math.min(100, Math.max(0, turnoutPct))}%` }}
                        />
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                        {[
                          { label: 'Eligible Electorate', val: snapshot.kpis.eligibleElectorate },
                          { label: 'Unique Logins', val: snapshot.kpis.uniqueSuccessfulLogins },
                          { label: 'Votes Cast', val: snapshot.kpis.totalVotesCast },
                          { label: 'Remaining Votes', val: snapshot.kpis.votesRemaining },
                        ].map((m) => (
                          <div
                            key={m.label}
                            className={`rounded-xl border px-3 py-2 ${subtleSurface}`}
                          >
                            <span className={`block text-[10px] font-bold uppercase ${mutedText}`}>
                              {m.label}
                            </span>
                            <span
                              className={`block text-base font-extrabold font-mono tabular-nums mt-0.5 ${strongText}`}
                            >
                              {m.val.toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>
              </div>

              {/* RIGHT 4 COLUMNS: Live Voter Activity Counters & Anonymized Event Feed */}
              <aside
                aria-label="Live Voter Activity Monitor"
                className={`xl:col-span-4 rounded-2xl border p-5 space-y-4 ${cardSurface}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Activity className="w-5 h-5 text-[#F36B14]" />
                    <h2 className={`text-base font-extrabold ${strongText}`}>
                      Live Voter Activity Monitor
                    </h2>
                  </div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-500">
                    Anonymized Feed
                  </span>
                </div>

                {/* 6 Live Operational Counters */}
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    {
                      label: 'Logins Today',
                      val: snapshot.activityCounters.successfulLoginsToday,
                      tone: strongText,
                    },
                    {
                      label: 'Unique Logins (Elec)',
                      val: snapshot.activityCounters.successfulLoginsElection,
                      tone: 'text-emerald-500',
                    },
                    {
                      label: 'Ballots Recorded',
                      val: snapshot.activityCounters.ballotsRecorded,
                      tone: 'text-[#F36B14]',
                    },
                    {
                      label: 'Active Voting Sessions',
                      val: snapshot.activityCounters.activeVotingSessions,
                      tone: 'text-sky-500',
                    },
                    {
                      label: 'Failed Auth Attempts',
                      val: snapshot.activityCounters.failedAuthenticationAttempts,
                      tone: 'text-amber-500',
                    },
                    {
                      label: 'Duplicate Blocks',
                      val: snapshot.activityCounters.duplicateSubmissionAttemptsBlocked,
                      tone: 'text-rose-500',
                    },
                  ].map((c) => (
                    <div
                      key={c.label}
                      className={`rounded-xl border px-3 py-2.5 ${subtleSurface}`}
                    >
                      <span className={`block text-[10px] font-bold uppercase truncate ${mutedText}`}>
                        {c.label}
                      </span>
                      <span
                        className={`block text-lg font-extrabold font-mono tabular-nums mt-0.5 ${c.tone}`}
                      >
                        {c.val.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Activity Filters */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1">
                    {(['all', '15m', '1h', 'today'] as const).map((range) => (
                      <button
                        key={range}
                        type="button"
                        onClick={() => setActivityRange(range)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase cursor-pointer border transition-colors ${
                          activityRange === range
                            ? 'bg-[#F36B14] border-[#F36B14] text-white'
                            : darkMode
                            ? 'bg-slate-900 border-slate-700 text-slate-300'
                            : 'bg-white border-[#111111]/12 text-[#111111]/75'
                        }`}
                      >
                        {range}
                      </button>
                    ))}
                  </div>
                  <select
                    value={activityType}
                    onChange={(e) => setActivityType(e.target.value as any)}
                    aria-label="Filter activity event type"
                    className={`h-7 px-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      darkMode
                        ? 'bg-slate-900 border-slate-700 text-slate-200'
                        : 'bg-white border-[#111111]/15 text-[#111111]'
                    }`}
                  >
                    <option value="all">All Events</option>
                    <option value="auth">Authentication</option>
                    <option value="vote">Ballots Cast</option>
                    <option value="security">Security Alerts</option>
                  </select>
                </div>

                {/* Anonymized Real-Time Stream */}
                <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
                  {snapshot.activityFeed.length === 0 ? (
                    <div className={`rounded-xl border p-6 text-center text-xs ${subtleSurface} ${mutedText}`}>
                      No matching electoral events recorded in this time filter.
                    </div>
                  ) : (
                    snapshot.activityFeed.map((item) => (
                      <div
                        key={item.id}
                        className={`rounded-xl border px-3.5 py-2.5 space-y-1 transition-colors ${subtleSurface}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {item.severity === 'success' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            ) : item.severity === 'danger' ? (
                              <ShieldAlert className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                            ) : item.severity === 'warning' ? (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            ) : (
                              <ShieldCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                            )}
                            <span className={`text-xs font-extrabold truncate ${strongText}`}>
                              {item.title}
                            </span>
                          </div>
                          <span className={`text-[10px] font-mono tabular-nums shrink-0 ${mutedText}`}>
                            {new Date(item.timestamp).toLocaleTimeString('en-US', {
                              timeZone: 'Africa/Lagos',
                              hour: 'numeric',
                              minute: '2-digit',
                              second: '2-digit',
                              hour12: true,
                            })}
                          </span>
                        </div>
                        <p className={`text-[11px] leading-snug ${mutedText}`}>{item.summary}</p>
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                          <span className="font-bold text-[#F36B14] truncate">{item.actorRef}</span>
                          <span className={mutedText}>
                            {item.stage} · {formatRelativeTime(item.timestamp, displayServerNowMs)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </aside>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
};
