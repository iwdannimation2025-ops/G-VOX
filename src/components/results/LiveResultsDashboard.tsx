import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { useVoting } from '../../context/VotingContext';
import { HeroBannerStage, BannerCtaButton } from '../common/HeroBannerStage';
import {
  Activity,
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  Award,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Lock,
  Radio,
  RefreshCw,
  Search,
  TrendingUp,
  Trophy,
  Users,
  Vote,
  Zap,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
  CartesianGrid,
} from 'recharts';
import {
  AnimatedVoteCount,
  CandidatePortrait,
  PollWindowClock,
} from './AnimatedVoteCount';

interface LiveResultsDashboardProps {
  onNavigate?: (view: 'dashboard' | 'voter' | 'staff' | 'admin' | 'results') => void;
  onOpenCastVote?: () => void;
}

interface CandidateWithVotes {
  id: string;
  name: string;
  positionId: string;
  positionTitle?: string;
  party: string;
  manifesto: string;
  photoUrl: string;
  candidateNumber?: string | number;
  status?: string;
  deleted?: boolean;
  disqualified?: boolean;
  computedVotes: number;
  photo_url?: string;
  voteCount?: number;
  votesCount?: number;
  votes?: number;
  vote_count?: number;
}

interface PositionRaceSummary {
  position: any;
  candidates: CandidateWithVotes[];
  totalVotes: number;
  isUnopposed: boolean;
  unopposedCandidate: CandidateWithVotes | null;
  highestVotes: number;
  hasVotesCast: boolean;
  topCandidates: CandidateWithVotes[];
  isTie: boolean;
  hasDistinctLeader: boolean;
  leadingCandidate: CandidateWithVotes | null;
  runnerUp: CandidateWithVotes | null;
  leadMarginVotes: number;
  leadMarginPercent: string;
}

interface VoteDeltaEntry {
  delta: number;
  expiresAt: number;
}

const CHART_COLORS = ['#F36B14', '#C2510A', '#FF8F47', '#993E06', '#FFA973', '#D95A0B'];

function formatRelativeTime(timestampMs: number | null, nowMs: number): string {
  if (!timestampMs) return 'Synced';
  const diffSecs = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSecs < 5) return 'just now';
  if (diffSecs < 60) return `${diffSecs}s ago`;
  const mins = Math.floor(diffSecs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

/**
 * Isolated relative elapsed time label so ticking every 5s does not re-render charts/lists.
 */
const RelativeSyncClock: React.FC<{ lastChangeAt: number | null; lastSyncAt: number | null }> = React.memo(
  ({ lastChangeAt, lastSyncAt }) => {
    const [nowMs, setNowMs] = useState(() => Date.now());

    useEffect(() => {
      const id = setInterval(() => setNowMs(Date.now()), 5000);
      return () => clearInterval(id);
    }, []);

    const target = lastChangeAt || lastSyncAt;
    return <span className="tabular-nums">{formatRelativeTime(target, nowMs)}</span>;
  }
);
RelativeSyncClock.displayName = 'RelativeSyncClock';

function getCandidatesForPosition(pos: any, allCandidates: CandidateWithVotes[]): CandidateWithVotes[] {
  if (!pos) return [];
  const posIdStr = String(pos.id || '').trim();
  const posTitleStr = String(pos.title || pos.position_name || '').trim().toLowerCase();

  return allCandidates.filter((c) => {
    if (!c) return false;
    const cPosId = String(c.positionId || (c as any).position_id || '').trim();
    if (cPosId && posIdStr && cPosId === posIdStr) return true;
    const cPosTitle = String(c.positionTitle || (c as any).position || '').trim().toLowerCase();
    if (posTitleStr && cPosTitle && cPosTitle === posTitleStr) return true;
    return false;
  });
}

function buildRaceSummary(pos: any, allCandidates: CandidateWithVotes[]): PositionRaceSummary {
  const posCandidates = getCandidatesForPosition(pos, allCandidates).sort((a, b) => {
    const diff = (b.computedVotes || 0) - (a.computedVotes || 0);
    if (diff !== 0) return diff;
    const numA = Number(a.candidateNumber || 9999);
    const numB = Number(b.candidateNumber || 9999);
    if (numA !== numB) return numA - numB;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });

  const totalVotes = posCandidates.reduce((acc, c) => acc + (c.computedVotes || 0), 0);
  const isUnopposed = posCandidates.length === 1;
  const unopposedCandidate = isUnopposed ? posCandidates[0] : null;
  const highestVotes = posCandidates.length > 0 ? posCandidates[0].computedVotes || 0 : 0;
  const hasVotesCast = highestVotes > 0;
  const topCandidates = posCandidates.filter((c) => (c.computedVotes || 0) === highestVotes);
  const isTie = !isUnopposed && hasVotesCast && topCandidates.length > 1;
  const hasDistinctLeader = !isUnopposed && hasVotesCast && topCandidates.length === 1;
  const leadingCandidate = hasDistinctLeader ? topCandidates[0] : null;
  const runnerUp = hasDistinctLeader && posCandidates.length > 1 ? posCandidates[1] : null;

  const leadMarginVotes =
    leadingCandidate && runnerUp
      ? Math.max(0, (leadingCandidate.computedVotes || 0) - (runnerUp.computedVotes || 0))
      : leadingCandidate
      ? leadingCandidate.computedVotes || 0
      : 0;

  const leadMarginPercent =
    totalVotes > 0 && leadingCandidate && runnerUp
      ? (
          (((leadingCandidate.computedVotes || 0) - (runnerUp.computedVotes || 0)) / totalVotes) *
          100
        ).toFixed(1)
      : '0.0';

  return {
    position: pos,
    candidates: posCandidates,
    totalVotes,
    isUnopposed,
    unopposedCandidate,
    highestVotes,
    hasVotesCast,
    topCandidates,
    isTie,
    hasDistinctLeader,
    leadingCandidate,
    runnerUp,
    leadMarginVotes,
    leadMarginPercent,
  };
}

interface LeadingSpotlightProps {
  race: PositionRaceSummary;
  isElectionClosed: boolean;
}

const LeadingSpotlight: React.FC<LeadingSpotlightProps> = React.memo(({ race, isElectionClosed }) => {
  const {
    position,
    totalVotes,
    isUnopposed,
    unopposedCandidate,
    highestVotes,
    hasVotesCast,
    topCandidates,
    isTie,
    leadingCandidate,
    runnerUp,
    leadMarginVotes,
    leadMarginPercent,
  } = race;

  if (race.candidates.length === 0) {
    return (
      <div className="rounded-2xl bg-[#FFF1E6] border border-[#F36B14]/25 p-6 flex items-center gap-4">
        <div className="w-12 h-12 rounded-xl bg-white border border-[#F36B14]/25 flex items-center justify-center shrink-0">
          <Users className="w-5 h-5 text-[#F36B14]" />
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#C2510A]">
            No Approved Candidates
          </p>
          <p className="text-sm font-bold text-[#111111] mt-0.5">
            No eligible candidates are currently registered for {position.title}.
          </p>
        </div>
      </div>
    );
  }

  if (isUnopposed && unopposedCandidate) {
    return (
      <div className="rounded-2xl bg-[#FFF1E6] border border-[#F36B14]/45 overflow-hidden">
        <div className="bg-[#F36B14] px-5 py-2.5 flex items-center justify-between gap-2 text-white">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] inline-flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-white" />
            {isElectionClosed
              ? 'Returned Unopposed · Official Outcome'
              : 'Unopposed Candidate · Sole Nominee'}
          </span>
          <span className="text-[11px] font-mono font-bold text-[#FFF1E6] tabular-nums">
            {position.title}
          </span>
        </div>

        <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <div className="relative shrink-0">
              <CandidatePortrait
                src={unopposedCandidate.photoUrl || unopposedCandidate.photo_url}
                name={unopposedCandidate.name}
                sizeClass="w-16 h-16 sm:w-20 sm:h-20"
                highlighted
              />
              <div className="absolute -top-2 -right-2 bg-[#F36B14] text-white p-1.5 rounded-lg border-2 border-white">
                <Trophy className="w-3.5 h-3.5 text-white" />
              </div>
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#C2510A]">
                <span>Rank #1</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#111111]">{unopposedCandidate.party || 'Independent'}</span>
                {unopposedCandidate.candidateNumber && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[#111111]/75 tabular-nums">
                      Ballot #{unopposedCandidate.candidateNumber}
                    </span>
                  </>
                )}
              </div>
              <h3 className="text-xl sm:text-2xl font-extrabold text-[#111111] tracking-tight truncate">
                {unopposedCandidate.name}
              </h3>
              <p className="text-xs text-[#111111]/75 font-medium">
                {isElectionClosed
                  ? 'Sole approved candidate for this elective position. Certified returned unopposed.'
                  : 'Sole approved candidate registered for this contest. Voting confirmation in progress.'}
              </p>
            </div>
          </div>

          <div className="flex sm:flex-col items-center sm:items-end justify-between border-t sm:border-t-0 border-[#F36B14]/20 pt-3.5 sm:pt-0 shrink-0 gap-2">
            <div className="text-left sm:text-right">
              <p className="text-2xl sm:text-3xl font-extrabold text-[#F36B14] tracking-tight tabular-nums leading-none">
                <AnimatedVoteCount value={unopposedCandidate.computedVotes || 0} />
              </p>
              <p className="text-xs font-bold text-[#111111] mt-1 tabular-nums">
                100.0% · Sole Nominee
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F36B14] text-white font-bold text-xs">
              <CheckCircle2 className="w-3.5 h-3.5 text-white" />
              {isElectionClosed ? 'Returned Unopposed' : 'Unopposed'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (!hasVotesCast) {
    return (
      <div className="rounded-2xl bg-[#FFF1E6] border border-[#F36B14]/30 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-white border border-[#F36B14]/30 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5 text-[#F36B14]" />
          </div>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#C2510A]">
              Awaiting First Vote · {position.title}
            </p>
            <h3 className="text-base sm:text-lg font-extrabold text-[#111111] mt-0.5">
              {isElectionClosed
                ? 'No Ballots Recorded For This Position'
                : 'No Leader Yet — Counting Ready'}
            </h3>
            <p className="text-xs text-[#111111]/75 font-medium mt-0.5">
              Standings, vote share percentages, and the leading candidate spotlight update automatically as ballots arrive.
            </p>
          </div>
        </div>
        <div className="text-left sm:text-right border-t sm:border-t-0 border-[#F36B14]/20 pt-3 sm:pt-0 shrink-0">
          <p className="text-2xl font-extrabold text-[#F36B14] tabular-nums">0</p>
          <p className="text-xs font-bold text-[#111111]/70">votes recorded</p>
        </div>
      </div>
    );
  }

  if (isTie) {
    return (
      <div className="rounded-2xl bg-[#FFF1E6] border border-[#F36B14]/50 overflow-hidden">
        <div className="bg-[#F36B14] px-5 py-2.5 flex items-center justify-between gap-2 text-white">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] inline-flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-white" />
            Contest Tied · Equal Front-Runners
          </span>
          <span className="text-[11px] font-mono font-bold text-[#FFF1E6] tabular-nums">
            {topCandidates.length} Tied at Top
          </span>
        </div>

        <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-white border border-[#F36B14]/35 flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5 text-[#F36B14]" />
            </div>
            <div>
              <p className="text-xs font-bold text-[#C2510A] uppercase tracking-wider">
                Deadlocked Race · {position.title}
              </p>
              <h3 className="text-lg sm:text-xl font-extrabold text-[#111111] mt-0.5">
                {topCandidates.map((c) => c.name).join(' & ')}
              </h3>
              <p className="text-xs text-[#111111]/75 font-medium mt-0.5 tabular-nums">
                Currently level at {highestVotes.toLocaleString()} votes each · 0-vote margin
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right border-t sm:border-t-0 border-[#F36B14]/20 pt-3 sm:pt-0 shrink-0">
            <p className="text-2xl sm:text-3xl font-extrabold text-[#F36B14] tabular-nums leading-none">
              <AnimatedVoteCount value={highestVotes} />
            </p>
            <p className="text-xs font-bold text-[#111111] mt-1 tabular-nums">
              {totalVotes > 0 ? ((highestVotes / totalVotes) * 100).toFixed(1) : '0.0'}% share each
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!leadingCandidate) return null;

  const leaderPct =
    totalVotes > 0 ? ((leadingCandidate.computedVotes / totalVotes) * 100).toFixed(1) : '0.0';

  return (
    <div className="rounded-2xl bg-[#FFF1E6] border border-[#F36B14]/45 overflow-hidden">
      {/* Broadcast Spotlight Bar */}
      <div className="bg-[#F36B14] px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-white">
        <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em]">
          {isElectionClosed ? (
            <>
              <Trophy className="w-3.5 h-3.5 text-white shrink-0" />
              <span>Official Winner · Certified Final Result</span>
            </>
          ) : (
            <>
              <TrendingUp className="w-3.5 h-3.5 text-white shrink-0" />
              <span>Leading · Currently In Front</span>
            </>
          )}
        </div>
        <span className="text-[11px] font-bold text-[#FFF1E6] tabular-nums">
          {isElectionClosed ? 'Finalized Tally' : 'Provisional Live Tally · Polls Open'}
        </span>
      </div>

      {/* Main Spotlight Body */}
      <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="relative shrink-0">
            <CandidatePortrait
              src={leadingCandidate.photoUrl || leadingCandidate.photo_url}
              name={leadingCandidate.name}
              sizeClass="w-16 h-16 sm:w-20 sm:h-20"
              highlighted
            />
            <div className="absolute -top-2 -right-2 w-7 h-7 rounded-lg bg-[#F36B14] text-white border-2 border-white flex items-center justify-center font-mono text-xs font-extrabold">
              #1
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="text-[#C2510A] uppercase tracking-wider">
                {isElectionClosed ? 'Elected' : 'Top Vote Receiver'}
              </span>
              <span aria-hidden="true" className="text-[#111111]/35">
                ·
              </span>
              <span className="text-[#111111]">{leadingCandidate.party || 'Independent'}</span>
              {leadingCandidate.candidateNumber && (
                <>
                  <span aria-hidden="true" className="text-[#111111]/35">
                    ·
                  </span>
                  <span className="font-mono text-[#111111]/75 tabular-nums">
                    Ballot #{leadingCandidate.candidateNumber}
                  </span>
                </>
              )}
            </div>

            <h3 className="text-xl sm:text-2xl font-extrabold text-[#111111] tracking-tight truncate">
              {leadingCandidate.name}
            </h3>

            <p className="text-xs font-semibold text-[#111111]/75 tabular-nums">
              <span>{position.title}</span>
              {runnerUp && (
                <>
                  <span aria-hidden="true" className="mx-1.5 text-[#F36B14]">
                    ·
                  </span>
                  <span className="text-[#C2510A] font-bold">
                    +{leadMarginVotes.toLocaleString()} {leadMarginVotes === 1 ? 'vote' : 'votes'} (+
                    {leadMarginPercent}%) ahead of {runnerUp.name}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        {/* Spotlight Numerical Stat Block */}
        <div className="grid grid-cols-3 sm:flex items-center gap-4 sm:gap-6 border-t lg:border-t-0 border-[#F36B14]/20 pt-4 lg:pt-0 shrink-0">
          <div className="text-left lg:text-right">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#111111]/65">
              Votes
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#F36B14] tracking-tight tabular-nums leading-none mt-1">
              <AnimatedVoteCount value={leadingCandidate.computedVotes || 0} />
            </p>
          </div>

          <div className="h-9 w-px bg-[#F36B14]/25 hidden sm:block" aria-hidden="true" />

          <div className="text-left lg:text-right">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#111111]/65">
              Vote Share
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#111111] tracking-tight tabular-nums leading-none mt-1">
              {leaderPct}%
            </p>
          </div>

          {runnerUp && (
            <>
              <div className="h-9 w-px bg-[#F36B14]/25 hidden sm:block" aria-hidden="true" />
              <div className="text-left lg:text-right">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#111111]/65">
                  Lead Margin
                </p>
                <p className="text-lg sm:text-xl font-extrabold text-[#C2510A] tracking-tight tabular-nums leading-none mt-1.5">
                  +{leadMarginVotes.toLocaleString()}
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
});
LeadingSpotlight.displayName = 'LeadingSpotlight';

interface CandidateComparisonListProps {
  race: PositionRaceSummary;
  isElectionClosed: boolean;
  voteDeltas: Record<string, VoteDeltaEntry>;
}

const CandidateComparisonList: React.FC<CandidateComparisonListProps> = React.memo(
  ({ race, isElectionClosed, voteDeltas }) => {
    const { candidates, totalVotes, isUnopposed, hasDistinctLeader, leadingCandidate, isTie, highestVotes } =
      race;

    if (candidates.length === 0) {
      return null;
    }

    return (
      <div className="space-y-3">
        {candidates.map((cand, index) => {
          const candVotes = cand.computedVotes || 0;
          const percentageNum = isUnopposed
            ? 100
            : totalVotes > 0
            ? (candVotes / totalVotes) * 100
            : 0;
          const percentageStr = percentageNum.toFixed(1);

          const isUnopposedSole = isUnopposed && index === 0;
          const isLeader = !isUnopposed && hasDistinctLeader && leadingCandidate?.id === cand.id;
          const isTiedTop = !isUnopposed && isTie && candVotes === highestVotes && candVotes > 0;
          const isFirstTier = isUnopposedSole || isLeader || isTiedTop;
          const deltaInfo = voteDeltas[String(cand.id)];

          // Compute shared competition rank so ties share the same rank number
          let rank = index + 1;
          if (index > 0 && candVotes === (candidates[index - 1].computedVotes || 0)) {
            let lookback = index - 1;
            while (lookback > 0 && (candidates[lookback - 1].computedVotes || 0) === candVotes) {
              lookback--;
            }
            rank = lookback + 1;
          }

          return (
            <div
              key={cand.id}
              className={`rounded-xl border p-4 sm:p-5 transition-colors duration-300 space-y-3 ${
                deltaInfo
                  ? 'bg-[#FFF1E6] border-[#F36B14]'
                  : isFirstTier
                  ? 'bg-[#FFF1E6]/80 border-[#F36B14]/45'
                  : 'bg-white border-[#F36B14]/20 hover:border-[#F36B14]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                {/* Rank + Photo + Candidate Identity */}
                <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg font-mono text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums ${
                      isFirstTier
                        ? 'bg-[#F36B14] text-white'
                        : 'bg-[#FFF1E6] text-[#111111] border border-[#F36B14]/25'
                    }`}
                  >
                    #{rank}
                  </div>

                  <CandidatePortrait
                    src={cand.photoUrl || cand.photo_url}
                    name={cand.name}
                    sizeClass="w-12 h-12"
                    highlighted={isFirstTier}
                  />

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-extrabold text-sm sm:text-base text-[#111111] truncate">
                        {cand.name}
                      </span>
                      {cand.candidateNumber && (
                        <span className="text-xs font-mono font-bold text-[#C2510A] tabular-nums">
                          #{cand.candidateNumber}
                        </span>
                      )}
                      {isLeader && (
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#C2510A] inline-flex items-center gap-1">
                          {isElectionClosed ? (
                            <>
                              <Trophy className="w-3 h-3 text-[#F36B14]" />
                              Winner
                            </>
                          ) : (
                            <>
                              <TrendingUp className="w-3 h-3 text-[#F36B14]" />
                              Leading
                            </>
                          )}
                        </span>
                      )}
                      {isUnopposedSole && (
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#C2510A] inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-[#F36B14]" />
                          {isElectionClosed ? 'Returned Unopposed' : 'Unopposed'}
                        </span>
                      )}
                      {isTiedTop && (
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#C2510A] inline-flex items-center gap-1">
                          <Zap className="w-3 h-3 text-[#F36B14]" />
                          Tied
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[#111111]/75 font-semibold mt-0.5 truncate">
                      {cand.party || 'Independent'}
                    </p>
                  </div>
                </div>

                {/* Live Animated Vote Count, Percentage & Temporary Delta */}
                <div className="text-right shrink-0">
                  <div className="flex items-center justify-end gap-2">
                    {deltaInfo && (
                      <span className="px-2 py-0.5 rounded-md bg-[#F36B14] text-white text-[11px] font-mono font-extrabold tabular-nums">
                        +{deltaInfo.delta}
                      </span>
                    )}
                    <p
                      className={`text-lg sm:text-xl font-extrabold tabular-nums leading-none ${
                        isFirstTier ? 'text-[#F36B14]' : 'text-[#111111]'
                      }`}
                    >
                      <AnimatedVoteCount value={candVotes} />
                      <span className="text-xs font-medium text-[#111111]/65 ml-1">
                        {candVotes === 1 ? 'vote' : 'votes'}
                      </span>
                    </p>
                  </div>
                  <p className="text-xs font-bold text-[#111111]/80 mt-1 tabular-nums">
                    {percentageStr}% share
                  </p>
                </div>
              </div>

              {/* Smooth Horizontal Vote Share Bar */}
              <div
                className="w-full h-2.5 bg-[#FFF1E6] rounded-full overflow-hidden border border-[#F36B14]/15"
                role="progressbar"
                aria-valuenow={Math.round(percentageNum)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${cand.name} vote share ${percentageStr}%`}
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-700 ease-out ${
                    isFirstTier ? 'bg-[#F36B14]' : 'bg-[#F36B14]/55'
                  }`}
                  style={{ width: `${Math.min(100, percentageNum)}%` }}
                />
              </div>

              {cand.manifesto && (
                <p className="text-xs text-[#111111]/70 line-clamp-1 pt-0.5">
                  “{cand.manifesto}”
                </p>
              )}
            </div>
          );
        })}
      </div>
    );
  }
);
CandidateComparisonList.displayName = 'CandidateComparisonList';

interface RaceAnalyticsChartProps {
  race: PositionRaceSummary;
}

const RaceAnalyticsChart: React.FC<RaceAnalyticsChartProps> = React.memo(({ race }) => {
  const chartData = useMemo(
    () =>
      race.candidates.map((c) => ({
        name: c.name?.length > 14 ? `${c.name.substring(0, 12)}...` : c.name,
        fullName: c.name,
        party: c.party || 'Independent',
        votes: c.computedVotes || 0,
        percentage: race.isUnopposed
          ? '100.0'
          : race.totalVotes > 0
          ? (((c.computedVotes || 0) / race.totalVotes) * 100).toFixed(1)
          : '0.0',
      })),
    [race.candidates, race.isUnopposed, race.totalVotes]
  );

  if (chartData.length === 0) {
    return (
      <div className="bg-[#FFF1E6]/50 p-5 rounded-2xl border border-[#F36B14]/20 h-72 flex items-center justify-center text-xs font-semibold text-[#111111]/70">
        No candidate data available for visualization.
      </div>
    );
  }

  return (
    <div className="bg-[#FFF1E6]/55 p-5 rounded-2xl border border-[#F36B14]/25 h-72 sm:h-80 flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-xs font-extrabold text-[#111111] uppercase tracking-wider flex items-center gap-1.5">
          <BarChart3 className="w-4 h-4 text-[#F36B14]" />
          <span>Vote Distribution · {race.position.title}</span>
        </p>
        <span className="text-[11px] text-[#C2510A] font-mono font-bold tabular-nums">
          {race.totalVotes.toLocaleString()} votes
        </span>
      </div>

      <div className="flex-1 w-full min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 10, right: 10, left: -18, bottom: 26 }}>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="#F36B14"
              strokeOpacity={0.14}
              vertical={false}
            />
            <XAxis
              dataKey="name"
              stroke="#111111"
              fontSize={10}
              tickLine={false}
              interval={0}
              angle={-15}
              textAnchor="end"
            />
            <YAxis stroke="#111111" fontSize={10} tickLine={false} allowDecimals={false} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFFFF',
                borderColor: '#F36B14',
                borderRadius: '10px',
                color: '#111111',
                fontSize: '12px',
                boxShadow: '0 6px 18px rgba(243,107,20,0.16)',
              }}
              formatter={(value: any, _name: any, item: any) => [
                `${Number(value).toLocaleString()} votes (${item.payload.percentage}%)`,
                item.payload.fullName || 'Vote Tally',
              ]}
              labelFormatter={(_label, payload) =>
                payload?.[0]?.payload?.party ? `Affiliation: ${payload[0].payload.party}` : ''
              }
            />
            <Bar dataKey="votes" radius={[6, 6, 0, 0]} isAnimationActive={false}>
              {chartData.map((_, index) => (
                <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
});
RaceAnalyticsChart.displayName = 'RaceAnalyticsChart';

export const LiveResultsDashboard: React.FC<LiveResultsDashboardProps> = ({
  onNavigate,
  onOpenCastVote,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const {
    positions,
    candidates,
    voters,
    votes,
    election,
    isElectionClosed,
    sseConnected,
    lastSyncTime,
    fetchFreshData,
    activeHeroBanners,
  } = useVoting();

  const [selectedPositionId, setSelectedPositionId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isManualRefreshing, setIsManualRefreshing] = useState<boolean>(false);

  // Real-change tracking for vote deltas (+N votes) & activity banner
  const prevCandidateVotesRef = useRef<Record<string, number> | null>(null);
  const prevTotalTalliedRef = useRef<number | null>(null);
  const [voteDeltas, setVoteDeltas] = useState<Record<string, VoteDeltaEntry>>({});
  const [lastActivityNotice, setLastActivityNotice] = useState<string>('');
  const [lastChangeAt, setLastChangeAt] = useState<number | null>(null);

  // Quiet background sync safety net (never flashes banners, never resets state)
  useEffect(() => {
    const intervalId = setInterval(() => {
      fetchFreshData(true).catch(() => {});
    }, 15000);

    return () => clearInterval(intervalId);
  }, [fetchFreshData]);

  const handleManualRefresh = useCallback(async () => {
    setIsManualRefreshing(true);
    try {
      await fetchFreshData(true);
    } finally {
      setTimeout(() => setIsManualRefreshing(false), 450);
    }
  }, [fetchFreshData]);

  const eligibleCandidates = useMemo(() => {
    return candidates.filter((c) => {
      if (!c) return false;
      if (c.deleted === true || c.disqualified === true) return false;
      const statusStr = String(c.status || '').toUpperCase();
      if (statusStr === 'DISABLED' || statusStr === 'SUSPENDED' || statusStr === 'DELETED') {
        return false;
      }
      return true;
    });
  }, [candidates]);

  const candidatesWithLiveVotes: CandidateWithVotes[] = useMemo(() => {
    return eligibleCandidates.map((cand) => {
      const votesFromTable = votes.filter(
        (v) =>
          (v.candidateId && String(v.candidateId) === String(cand.id)) ||
          ((v as any).candidate_id && String((v as any).candidate_id) === String(cand.id))
      ).length;

      const votesStored = Number(
        (cand as any).votes || cand.voteCount || cand.votesCount || (cand as any).vote_count || 0
      );
      const computedVotes = Math.max(votesFromTable, votesStored);

      return {
        ...cand,
        computedVotes,
      };
    });
  }, [eligibleCandidates, votes]);

  const activePositions = useMemo(() => {
    return [...positions].sort(
      (a, b) => (a.displayOrder ?? a.order ?? 0) - (b.displayOrder ?? b.order ?? 0)
    );
  }, [positions]);

  // Preserve selectedPositionId across background updates; initialize to first position on mount
  useEffect(() => {
    if (activePositions.length === 0) return;
    if (!selectedPositionId) {
      setSelectedPositionId(activePositions[0].id);
      return;
    }
    if (
      selectedPositionId !== 'all' &&
      !activePositions.some((p) => String(p.id) === String(selectedPositionId))
    ) {
      setSelectedPositionId(activePositions[0].id);
    }
  }, [activePositions, selectedPositionId]);

  // Detect real vote changes to trigger temporary +N delta badges and honest activity notice
  useEffect(() => {
    const nextMap: Record<string, number> = {};
    let totalTallied = 0;

    for (const c of candidatesWithLiveVotes) {
      const count = c.computedVotes || 0;
      nextMap[String(c.id)] = count;
      totalTallied += count;
    }

    if (prevCandidateVotesRef.current === null) {
      prevCandidateVotesRef.current = nextMap;
      prevTotalTalliedRef.current = totalTallied;
      return;
    }

    const now = Date.now();
    const newDeltas: Record<string, VoteDeltaEntry> = {};
    let totalNewVotes = 0;

    for (const [id, newCount] of Object.entries(nextMap)) {
      const prevCount = prevCandidateVotesRef.current[id] ?? newCount;
      if (newCount > prevCount) {
        const diff = newCount - prevCount;
        newDeltas[id] = { delta: diff, expiresAt: now + 4500 };
        totalNewVotes += diff;
      }
    }

    if (totalNewVotes > 0) {
      setVoteDeltas((prev) => ({ ...prev, ...newDeltas }));
      setLastChangeAt(now);
      setLastActivityNotice(
        `New votes recorded (+${totalNewVotes.toLocaleString()})`
      );
    } else if (
      prevTotalTalliedRef.current !== null &&
      totalTallied !== prevTotalTalliedRef.current
    ) {
      setLastChangeAt(now);
      setLastActivityNotice('Results updated');
    }

    prevCandidateVotesRef.current = nextMap;
    prevTotalTalliedRef.current = totalTallied;
  }, [candidatesWithLiveVotes]);

  // Expire +N delta badges cleanly after 4.5s
  useEffect(() => {
    const keys = Object.keys(voteDeltas);
    if (keys.length === 0) return;

    const timer = setTimeout(() => {
      const now = Date.now();
      setVoteDeltas((prev) => {
        const next: Record<string, VoteDeltaEntry> = {};
        let changed = false;
        const entries = Object.entries(prev) as [string, VoteDeltaEntry][];
        for (const [k, entry] of entries) {
          if (entry && entry.expiresAt > now) {
            next[k] = entry;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);

    return () => clearTimeout(timer);
  }, [voteDeltas]);

  const allRaces: PositionRaceSummary[] = useMemo(() => {
    return activePositions.map((pos) => buildRaceSummary(pos, candidatesWithLiveVotes));
  }, [activePositions, candidatesWithLiveVotes]);

  const visibleRaces = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return allRaces.filter((race) => {
      if (selectedPositionId && selectedPositionId !== 'all' && !query) {
        if (String(race.position.id) !== String(selectedPositionId)) return false;
      }
      if (selectedPositionId && selectedPositionId !== 'all' && query) {
        if (String(race.position.id) !== String(selectedPositionId)) return false;
      }
      if (query) {
        const matchesPosition = race.position.title?.toLowerCase().includes(query);
        const matchesCandidate = race.candidates.some(
          (c) =>
            c.name?.toLowerCase().includes(query) ||
            c.party?.toLowerCase().includes(query) ||
            c.candidateNumber?.toString().includes(query)
        );
        return matchesPosition || matchesCandidate;
      }
      return true;
    });
  }, [allRaces, selectedPositionId, searchQuery]);

  // Primary focused race for Analytics Chart
  const focusedRace: PositionRaceSummary | null = useMemo(() => {
    if (visibleRaces.length > 0) return visibleRaces[0];
    if (allRaces.length > 0) return allRaces[0];
    return null;
  }, [visibleRaces, allRaces]);

  // Authoritative election turnout metrics directly from DB state
  const totalRegisteredVoters = voters.length;
  const votersParticipated = useMemo(
    () => voters.filter((v) => v && v.hasVoted).length,
    [voters]
  );
  const totalPositionVotesTallied = useMemo(
    () => allRaces.reduce((acc, r) => acc + r.totalVotes, 0),
    [allRaces]
  );
  const turnoutPercentage =
    totalRegisteredVoters > 0
      ? ((votersParticipated / totalRegisteredVoters) * 100).toFixed(1)
      : '0.0';

  const isVotingActive =
    !isElectionClosed && election.status !== 'paused' && election.status !== 'upcoming';

  const broadcastStatusBadge = isElectionClosed
    ? 'FINAL RESULTS · ELECTION CLOSED'
    : election.status === 'paused'
    ? 'COUNTING PAUSED'
    : election.status === 'upcoming'
    ? 'POLLS OPENING SOON'
    : 'RESULTS LIVE · COUNTING IN PROGRESS';

  const handleScrollToAspirants = useCallback(() => {
    const el = document.getElementById('live-position-tally');
    if (el) {
      el.scrollIntoView({ behavior: shouldReduceMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }, [shouldReduceMotion]);

  return (
    <div className="w-full bg-white text-[#111111] overflow-x-hidden">
      {/* ================================================================
          1. BROADCAST HEADER (SHARED FULL-WIDTH ANIMATED HERO BANNER)
      ================================================================ */}
      <HeroBannerStage
        banners={activeHeroBanners}
        variant="results"
        className="border-b border-[#F36B14]"
      >
        {({ currentBanner }) => {
          const customLabel = currentBanner?.buttonLabel?.trim() || '';
          const customDest = currentBanner?.buttonDestination?.trim() || '';
          const isDuplicateCastVote =
            customDest === 'cast-vote' && customLabel.toUpperCase() === 'CAST YOUR VOTE';
          const showBannerCta = Boolean(
            customLabel && customDest && !(isElectionClosed && customDest === 'cast-vote') && !isDuplicateCastVote
          );

          return (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 space-y-5 sm:space-y-6">
              {/* Top Broadcast Status & Live Activity Strip */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-5 border-b border-white/25">
                <div className="flex flex-wrap items-center gap-3 text-xs font-extrabold uppercase tracking-[0.14em]">
                  <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white text-[#F36B14] shadow-xs">
                    {isVotingActive && (
                      <span
                        className={`w-2 h-2 rounded-full bg-[#F36B14] ${
                          shouldReduceMotion ? '' : 'animate-pulse'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    {isElectionClosed && <Lock className="w-3.5 h-3.5 text-[#F36B14]" />}
                    {election.status === 'paused' && !isElectionClosed && (
                      <Clock className="w-3.5 h-3.5 text-[#F36B14]" />
                    )}
                    <span>{isVotingActive ? 'LIVE' : 'STATUS'}</span>
                  </span>
                  <span className="text-white tracking-[0.14em]">{broadcastStatusBadge}</span>
                  <span aria-hidden="true" className="text-white/50 hidden sm:inline">
                    ·
                  </span>
                  <span className="text-[#FFF1E6] font-bold tracking-wider">
                    {election.organization}
                  </span>
                </div>

                {/* Honest Real-Time Connection & Activity Indicator */}
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#FFF1E6]">
                  <span className="inline-flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-white shrink-0" />
                    <span>
                      {lastActivityNotice
                        ? lastActivityNotice
                        : sseConnected
                        ? 'Live feed active'
                        : 'Background sync active'}
                    </span>
                    <span aria-hidden="true" className="text-white/50">
                      ·
                    </span>
                    <RelativeSyncClock
                      lastChangeAt={lastChangeAt}
                      lastSyncAt={lastSyncTime ? lastSyncTime.getTime() : null}
                    />
                  </span>

                  <button
                    type="button"
                    onClick={handleManualRefresh}
                    disabled={isManualRefreshing}
                    className="px-3 py-1.5 rounded-lg bg-[#111111]/35 hover:bg-[#111111]/55 border border-white/30 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-white ${isManualRefreshing ? 'animate-spin' : ''}`}
                    />
                    <span>{isManualRefreshing ? 'Syncing...' : 'Sync Results'}</span>
                  </button>
                </div>
              </div>

              {/* Main Broadcast Title & Poll Window Panel */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-7 space-y-4">
                  <div className="space-y-2">
                    <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#FFF1E6]">
                      G-VOX Official Election Night Coverage
                    </p>
                    <h1 className="text-[clamp(1.85rem,3.6vw,3rem)] font-extrabold text-white tracking-tight leading-[1.08] text-balance drop-shadow-[0_2px_12px_rgba(0,0,0,0.3)]">
                      {election.title}
                    </h1>
                  </div>

                  {/* Dynamic Active Banner Feature Line (when configured by Admin) */}
                  {currentBanner && (currentBanner.title || currentBanner.description) ? (
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={currentBanner.id}
                        initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                        className="rounded-xl bg-[#111111]/40 backdrop-blur-xs border border-white/20 px-4 py-3 max-w-2xl space-y-1"
                      >
                        {currentBanner.title && (
                          <p className="text-sm sm:text-base font-extrabold text-white leading-snug">
                            {currentBanner.title}
                          </p>
                        )}
                        {currentBanner.description && (
                          <p className="text-xs sm:text-sm text-[#FFF1E6] leading-relaxed">
                            {currentBanner.description}
                          </p>
                        )}
                      </motion.div>
                    </AnimatePresence>
                  ) : (
                    <p className="text-sm sm:text-base text-white/95 leading-relaxed max-w-2xl">
                      {isElectionClosed
                        ? 'Official certified final election results, voter participation totals, and position-by-position vote distribution across all contested offices.'
                        : 'Real-time provisional vote tally, voter turnout metrics, and live candidate standings updated quietly in the background as verified secret ballots are recorded.'}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    {!isElectionClosed && (onOpenCastVote || onNavigate) && (
                      <button
                        type="button"
                        onClick={() => (onOpenCastVote ? onOpenCastVote() : onNavigate?.('voter'))}
                        className="px-5 py-3 rounded-xl bg-white hover:bg-[#FFF1E6] text-[#111111] font-extrabold text-sm inline-flex items-center gap-2 shadow-sm cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Vote className="w-4 h-4 text-[#F36B14]" />
                        <span>CAST YOUR VOTE</span>
                      </button>
                    )}

                    {showBannerCta && (
                      <BannerCtaButton
                        label={customLabel}
                        destination={customDest}
                        onOpenCastVote={onOpenCastVote}
                        onNavigate={onNavigate}
                        className="px-5 py-3 rounded-xl bg-[#F36B14] hover:bg-[#D95A0B] text-white border border-white/45 font-extrabold text-sm inline-flex items-center gap-2 shadow-sm cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                      />
                    )}

                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('dashboard')}
                        className="px-5 py-3 rounded-xl bg-[#111111]/35 hover:bg-[#111111]/55 border border-white/35 text-white font-bold text-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                      >
                        <ArrowLeft className="w-4 h-4 text-white" />
                        <span>Election Home</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Right Broadcast Poll Window & Election Telemetry Deck */}
                <div className="lg:col-span-5 space-y-3">
                  <PollWindowClock />

                  <div className="rounded-2xl bg-[#111111]/78 backdrop-blur-md border border-white/25 overflow-hidden shadow-[0_18px_40px_-14px_rgba(17,17,17,0.65)]">
                    {/* Top G-VOX Broadcast Accent & Header Strip */}
                    <div className="h-1 w-full bg-[#F36B14]" aria-hidden="true" />
                    <div className="px-4 py-2 border-b border-white/15 bg-[#111111]/40 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#FFF1E6]">
                        Election Telemetry
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-[#F36B14]">
                        {!isElectionClosed && (
                          <span
                            className={`w-1.5 h-1.5 rounded-full bg-[#F36B14] ${
                              shouldReduceMotion ? '' : 'animate-pulse'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                        {isElectionClosed ? 'FINAL CERTIFIED' : 'LIVE TALLY'}
                      </span>
                    </div>

                    {/* 2x2 Architectural Broadcast Metrics Grid */}
                    <div className="grid grid-cols-2">
                      {/* Total Ballot Cast */}
                      <div className="p-3.5 sm:p-4 border-b border-r border-white/15">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#FFF1E6]/90">
                            Total Ballot Cast
                          </span>
                          <Vote className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                        </div>
                        <p className="text-2xl sm:text-[1.65rem] font-extrabold text-white tracking-tight leading-none mt-2 tabular-nums">
                          <AnimatedVoteCount value={votersParticipated} />
                        </p>
                        <p className="text-[11px] font-medium text-white/70 mt-1.5 tabular-nums">
                          {totalPositionVotesTallied.toLocaleString()} position tallies
                        </p>
                      </div>

                      {/* Voters Turnout */}
                      <div className="p-3.5 sm:p-4 border-b border-white/15">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#FFF1E6]/90">
                            Voters Turnout
                          </span>
                          <TrendingUp className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                        </div>
                        <p className="text-2xl sm:text-[1.65rem] font-extrabold text-[#F36B14] tracking-tight leading-none mt-2 tabular-nums">
                          {turnoutPercentage}%
                        </p>
                        <div className="mt-2.5 space-y-1">
                          <div className="w-full h-1.5 bg-white/15 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#F36B14] rounded-full transition-[width] duration-700 ease-out"
                              style={{ width: `${Math.min(100, Number(turnoutPercentage))}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Eligible Voters */}
                      <div className="p-3.5 sm:p-4 border-r border-white/15">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#FFF1E6]/90">
                            Eligible Voters
                          </span>
                          <Users className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                        </div>
                        <p className="text-2xl sm:text-[1.65rem] font-extrabold text-white tracking-tight leading-none mt-2 tabular-nums">
                          {totalRegisteredVoters.toLocaleString()}
                        </p>
                        <p className="text-[11px] font-medium text-white/70 mt-1.5">
                          Accredited register
                        </p>
                      </div>

                      {/* Contested Position */}
                      <div className="p-3.5 sm:p-4">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#FFF1E6]/90">
                            Contested Position
                          </span>
                          <Award className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                        </div>
                        <p className="text-2xl sm:text-[1.65rem] font-extrabold text-white tracking-tight leading-none mt-2 tabular-nums">
                          {activePositions.length}
                        </p>
                        <p className="text-[11px] font-medium text-white/70 mt-1.5 tabular-nums">
                          {candidatesWithLiveVotes.length} approved candidates
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Eye-Catching Animated Directional Prompt to Aspirants Winning */}
              <div className="pt-2 flex justify-center">
                <motion.button
                  type="button"
                  onClick={handleScrollToAspirants}
                  initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  aria-label="Scroll down to view aspirants winning"
                  className="group relative inline-flex items-center gap-3.5 px-5 py-2.5 rounded-xl bg-[#111111]/70 hover:bg-[#111111]/90 backdrop-blur-md border border-white/30 hover:border-[#F36B14] shadow-[0_14px_34px_-10px_rgba(17,17,17,0.75)] transition-colors cursor-pointer overflow-hidden"
                >
                  {/* Animated Cascading Directional Chevron Beacon */}
                  <span
                    aria-hidden="true"
                    className="w-8 h-8 rounded-lg bg-[#F36B14] text-white flex flex-col items-center justify-center shrink-0 shadow-[0_0_20px_rgba(243,107,20,0.6)] overflow-hidden"
                  >
                    <motion.span
                      animate={
                        shouldReduceMotion
                          ? undefined
                          : { y: [-4, 4, -4], opacity: [0.55, 1, 0.55] }
                      }
                      transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                      className="flex flex-col items-center -space-y-2"
                    >
                      <ChevronDown className="w-3.5 h-3.5 stroke-[2.75]" />
                      <ChevronDown className="w-3.5 h-3.5 stroke-[2.75]" />
                    </motion.span>
                  </span>

                  {/* Animated Broadcast Callout Typography */}
                  <span className="flex flex-col items-start text-left">
                    <motion.span
                      animate={
                        shouldReduceMotion
                          ? undefined
                          : { opacity: [0.85, 1, 0.85], x: [0, 2, 0] }
                      }
                      transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                      className="text-xs sm:text-sm font-extrabold uppercase tracking-[0.12em] text-white"
                    >
                      Scroll Down to View Aspirants Winning
                    </motion.span>
                    <span className="text-[11px] font-semibold text-[#FFF1E6]/85">
                      Live race leaders &amp; position-by-position standings below
                    </span>
                  </span>

                  {/* Right Gliding Directional Arrow */}
                  <motion.span
                    aria-hidden="true"
                    animate={shouldReduceMotion ? undefined : { y: [0, 5, 0] }}
                    transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                    className="w-7 h-7 rounded-md bg-white/10 group-hover:bg-[#F36B14] border border-white/20 flex items-center justify-center shrink-0 transition-colors"
                  >
                    <ArrowDown className="w-4 h-4 text-[#FFF1E6] group-hover:text-white transition-colors" />
                  </motion.span>
                </motion.button>
              </div>
            </div>
          );
        }}
      </HeroBannerStage>

      {/* ================================================================
          3. POSITION NAVIGATION, LEADING SPOTLIGHT & CANDIDATE STANDINGS
      ================================================================ */}
      <section id="live-position-tally" className="w-full bg-white py-10 sm:py-14 scroll-mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-7">
          {/* Controls Header: Title + Search + Mobile Dropdown */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#C2510A]">
                Official Race Desk &amp; Candidate Standings
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#111111] tracking-tight">
                Live Position Tally
              </h2>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              {/* Mobile/Tablet Quick Position Selector */}
              {activePositions.length > 0 && (
                <div className="md:hidden">
                  <label htmlFor="mobile-position-select" className="sr-only">
                    Select Election Position
                  </label>
                  <select
                    id="mobile-position-select"
                    value={selectedPositionId || 'all'}
                    onChange={(e) => setSelectedPositionId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-bold text-[#111111] bg-white border border-[#F36B14]/35 rounded-xl"
                  >
                    {activePositions.map((pos) => (
                      <option key={pos.id} value={pos.id}>
                        {pos.title}
                      </option>
                    ))}
                    <option value="all">All Positions ({activePositions.length})</option>
                  </select>
                </div>
              )}

              {/* Candidate / Position Search */}
              <div className="relative w-full sm:w-72 shrink-0">
                <Search className="w-4 h-4 text-[#F36B14] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search candidate or position..."
                  className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-[#F36B14]/30 rounded-xl text-sm font-medium text-[#111111] placeholder:text-[#111111]/45 focus:border-[#F36B14] outline-none transition"
                />
              </div>
            </div>
          </div>

          {/* Interactive Position Selector Tabs (Desktop & Horizontal Touch Scroll) */}
          {activePositions.length > 0 && (
            <div className="bg-[#FFF1E6] p-2 rounded-2xl border border-[#F36B14]/25">
              <div
                className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0"
                role="tablist"
                aria-label="Election Positions"
              >
                {allRaces.map((race) => {
                  const isSelected = String(selectedPositionId) === String(race.position.id);
                  return (
                    <button
                      key={race.position.id}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setSelectedPositionId(race.position.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'bg-[#F36B14] text-white shadow-xs'
                          : 'bg-white text-[#111111] hover:text-[#F36B14] border border-[#F36B14]/20'
                      }`}
                    >
                      <span>{race.position.title}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold tabular-nums ${
                          isSelected ? 'bg-white text-[#F36B14]' : 'bg-[#FFF1E6] text-[#C2510A]'
                        }`}
                      >
                        {race.totalVotes.toLocaleString()}v
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedPositionId === 'all'}
                  onClick={() => setSelectedPositionId('all')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
                    selectedPositionId === 'all'
                      ? 'bg-[#F36B14] text-white shadow-xs'
                      : 'bg-white text-[#111111] hover:text-[#F36B14] border border-[#F36B14]/20'
                  }`}
                >
                  <Trophy
                    className={`w-3.5 h-3.5 ${
                      selectedPositionId === 'all' ? 'text-white' : 'text-[#F36B14]'
                    }`}
                  />
                  <span>All Positions</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold tabular-nums ${
                      selectedPositionId === 'all'
                        ? 'bg-white text-[#F36B14]'
                        : 'bg-[#FFF1E6] text-[#C2510A]'
                    }`}
                  >
                    {activePositions.length}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Selected Position(s) Broadcast Cards */}
          {visibleRaces.length === 0 ? (
            <div className="bg-[#FFF1E6] border border-[#F36B14]/25 rounded-2xl p-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-xl bg-white border border-[#F36B14]/25 flex items-center justify-center mx-auto text-[#F36B14]">
                <Search className="w-5 h-5" />
              </div>
              <h3 className="text-base font-extrabold text-[#111111]">
                No matching election positions found
              </h3>
              <p className="text-sm text-[#111111]/75 max-w-md mx-auto">
                {activePositions.length === 0
                  ? 'Contested positions and candidates will appear here once published by the election administrator.'
                  : 'No positions or candidates match your search query. Try switching to All Positions or clearing your search input.'}
              </p>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedPositionId('all');
                  }}
                  className="px-4 py-2 rounded-lg bg-[#F36B14] hover:bg-[#D95A0B] text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  Clear Filter
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-8">
              {visibleRaces.map((race, idx) => (
                <article
                  key={race.position.id}
                  className="bg-white border border-[#F36B14]/25 rounded-2xl overflow-hidden shadow-[0_12px_32px_-18px_rgba(243,107,20,0.14)]"
                >
                  {/* Position Title Bar */}
                  <div className="bg-[#FFF1E6] px-5 sm:px-6 py-4 border-b border-[#F36B14]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-[#F36B14] text-white font-mono font-extrabold flex items-center justify-center text-xs shrink-0 tabular-nums">
                        {String(
                          allRaces.findIndex((r) => r.position.id === race.position.id) + 1 ||
                            idx + 1
                        ).padStart(2, '0')}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-lg sm:text-xl font-extrabold text-[#111111] tracking-tight truncate">
                          {race.position.title}
                        </h3>
                        <p className="text-xs text-[#111111]/75 font-medium truncate">
                          {race.position.description || `Official contest for ${race.position.title}`}
                          <span aria-hidden="true" className="mx-1.5">
                            ·
                          </span>
                          <span className="tabular-nums">{race.candidates.length} candidates</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="bg-white px-3.5 py-2 rounded-lg border border-[#F36B14]/25 text-xs font-bold text-[#111111] font-mono tabular-nums">
                        Position Votes:{' '}
                        <strong className="text-[#F36B14]">
                          <AnimatedVoteCount value={race.totalVotes} />
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Leading Spotlight + Candidate Comparison */}
                  <div className="p-3.5 sm:p-6 space-y-4 sm:space-y-6">
                    <LeadingSpotlight race={race} isElectionClosed={isElectionClosed} />
                    <CandidateComparisonList
                      race={race}
                      isElectionClosed={isElectionClosed}
                      voteDeltas={voteDeltas}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ================================================================
          4. ELECTION ANALYTICS & CONTESTED POSITIONS OVERVIEW
      ================================================================ */}
      {allRaces.length > 0 && (
        <section className="w-full bg-[#FFF1E6]/55 border-t border-[#F36B14]/20 py-10 sm:py-14">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#C2510A]">
                  Real-Time Election Analytics
                </p>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#111111] tracking-tight">
                  Vote Distribution &amp; Contested Positions Summary
                </h2>
              </div>
              <p className="text-xs font-semibold text-[#111111]/70 tabular-nums">
                {allRaces.length} {allRaces.length === 1 ? 'position' : 'positions'} tracked ·{' '}
                {totalPositionVotesTallied.toLocaleString()} total votes cast across offices
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Vote Share Bar Chart for Focused Race */}
              <div className="lg:col-span-5">
                {focusedRace && <RaceAnalyticsChart race={focusedRace} />}
              </div>

              {/* Right: All Contested Positions Matrix */}
              <div className="lg:col-span-7 bg-white rounded-2xl border border-[#F36B14]/25 overflow-hidden">
                <div className="px-5 py-4 border-b border-[#F36B14]/20 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Radio className="w-4 h-4 text-[#F36B14]" />
                    <h3 className="text-sm font-extrabold text-[#111111]">
                      All Contested Offices
                    </h3>
                  </div>
                  <span className="text-xs font-semibold text-[#111111]/70">
                    Select any office to inspect
                  </span>
                </div>

                <div className="divide-y divide-[#F36B14]/15">
                  {allRaces.map((race) => {
                    const isFocused = String(focusedRace?.position.id) === String(race.position.id);
                    const leaderName = race.isUnopposed
                      ? race.unopposedCandidate?.name || 'Unopposed'
                      : race.isTie
                      ? `Tied (${race.topCandidates.length})`
                      : race.leadingCandidate
                      ? race.leadingCandidate.name
                      : 'Awaiting votes';

                    const leaderVotes = race.isUnopposed
                      ? race.unopposedCandidate?.computedVotes || 0
                      : race.highestVotes;

                    return (
                      <button
                        key={race.position.id}
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedPositionId(race.position.id);
                        }}
                        className={`w-full px-5 py-3.5 text-left flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                          isFocused ? 'bg-[#FFF1E6]' : 'bg-white hover:bg-[#FFF1E6]/60'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-extrabold text-[#111111] truncate">
                              {race.position.title}
                            </span>
                            {isFocused && (
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                                · Focused
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#111111]/75 font-medium truncate tabular-nums">
                            {race.hasVotesCast || race.isUnopposed ? (
                              <>
                                <span className="font-bold text-[#C2510A]">
                                  {race.isTie
                                    ? 'Tied:'
                                    : race.isUnopposed
                                    ? 'Unopposed:'
                                    : isElectionClosed
                                    ? 'Elected:'
                                    : 'Leading:'}
                                </span>{' '}
                                {leaderName} ({leaderVotes.toLocaleString()}v)
                              </>
                            ) : (
                              'No ballots cast yet'
                            )}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <p className="text-sm font-extrabold text-[#F36B14] font-mono tabular-nums">
                              {race.totalVotes.toLocaleString()}
                            </p>
                            <p className="text-[10px] font-semibold text-[#111111]/65 uppercase">
                              Votes
                            </p>
                          </div>
                          <ChevronRight className="w-4 h-4 text-[#F36B14]" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ================================================================
          5. BOTTOM BROADCAST CALL-TO-ACTION BAND
      ================================================================ */}
      {onNavigate && (
        <section className="w-full bg-[#F36B14] text-white py-10 sm:py-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#FFF1E6]">
                G-VOX Verified Election Transparency
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-balance">
                {isElectionClosed
                  ? 'Explore the full platform and election overview'
                  : 'Have you cast your ballot yet?'}
              </h2>
              <p className="text-sm text-white/95 leading-relaxed">
                {isElectionClosed
                  ? 'Return to the homepage to inspect electoral schedules and election information.'
                  : 'Every eligible vote matters. Sign in with your accredited Voter ID and G-VOX Voting Access Code to cast your ballot.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3.5 shrink-0">
              {!isElectionClosed && (
                <button
                  type="button"
                  onClick={() => (onOpenCastVote ? onOpenCastVote() : onNavigate('voter'))}
                  className="px-6 py-3.5 rounded-xl bg-[#FFF1E6] hover:bg-white text-[#111111] font-extrabold text-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                  <Vote className="w-4 h-4 text-[#F36B14]" />
                  <span>CAST YOUR VOTE</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="px-6 py-3.5 rounded-xl bg-white text-[#111111] hover:bg-[#FFF1E6] font-extrabold text-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <ArrowLeft className="w-4 h-4 text-[#F36B14]" />
                <span>Back to Homepage</span>
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
