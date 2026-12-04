import React, { useMemo } from 'react';
import {
  Users,
  Vote,
  Award,
  Building2,
  ScanFace,
  Fingerprint,
  ShieldCheck,
  UserPlus,
  Clock,
  ArrowRight,
  BarChart3,
  PieChart as PieChartIcon,
  CheckCircle2,
  Layers,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  AuditLog,
  Candidate,
  CheckoutRecord,
  Election,
  Position,
  Staff,
  SystemStats,
  Voter,
} from '../../types';
import { AdminSubTab } from './AdminSidebar';
import { StatusBadge } from './StatusBadge';

interface AdminOverviewAnalyticsProps {
  systemStats: SystemStats & {
    faceEnrolledVoters?: number;
    fingerprintEnrolledVoters?: number;
    fullyVerifiedVoters?: number;
    pendingBiometricEnrollment?: number;
  };
  election: Election;
  positions: Position[];
  candidates: Candidate[];
  voters: Voter[];
  staffList: Staff[];
  checkouts: CheckoutRecord[];
  auditLogs: AuditLog[];
  onRegisterVoter: () => void;
  onNavigateTab: (tab: AdminSubTab) => void;
}

export const AdminOverviewAnalytics: React.FC<AdminOverviewAnalyticsProps> = ({
  systemStats,
  election,
  positions,
  candidates,
  voters,
  staffList,
  checkouts,
  auditLogs,
  onRegisterVoter,
  onNavigateTab,
}) => {
  // Real derived metrics from system state (zero fabricated numbers)
  const clearedCandidatesCount = useMemo(
    () =>
      candidates.filter(
        (c) =>
          c &&
          (c.status === 'cleared' || c.status === 'approved' || !c.status) &&
          !c.disqualified &&
          !c.deleted
      ).length,
    [candidates]
  );

  const pendingCandidatesCount = useMemo(
    () => candidates.filter((c) => c && c.status === 'pending').length,
    [candidates]
  );

  const disqualifiedCandidatesCount = useMemo(
    () =>
      candidates.filter(
        (c) =>
          c &&
          (c.status === 'disqualified' || c.status === 'rejected' || c.disqualified)
      ).length,
    [candidates]
  );

  const activeStaffCount = useMemo(
    () => staffList.filter((s) => s && s.status !== 'disabled').length,
    [staffList]
  );

  const faceEnrolledCount = useMemo(
    () =>
      systemStats.faceEnrolledVoters ??
      voters.filter((v) =>
        Boolean(v && ((v as any).faceCaptured || (v as any).faceTemplate || (v as any).facialTemplate))
      ).length,
    [systemStats.faceEnrolledVoters, voters]
  );

  const fingerprintEnrolledCount = useMemo(
    () =>
      systemStats.fingerprintEnrolledVoters ??
      voters.filter((v) =>
        Boolean(v && ((v as any).fingerprintCaptured || (v as any).fingerprintTemplate))
      ).length,
    [systemStats.fingerprintEnrolledVoters, voters]
  );

  const fullyVerifiedCount = useMemo(
    () =>
      systemStats.fullyVerifiedVoters ??
      voters.filter((v) =>
        Boolean(
          v &&
            ((v as any).faceCaptured || (v as any).faceTemplate || (v as any).facialTemplate) &&
            ((v as any).fingerprintCaptured || (v as any).fingerprintTemplate)
        )
      ).length,
    [systemStats.fullyVerifiedVoters, voters]
  );

  const pendingBiometricCount = useMemo(
    () =>
      systemStats.pendingBiometricEnrollment ??
      Math.max(0, voters.length - fullyVerifiedCount),
    [systemStats.pendingBiometricEnrollment, voters.length, fullyVerifiedCount]
  );

  const totalEligibleCount = useMemo(
    () =>
      systemStats.totalEligibleVoters ??
      voters.filter(
        (v) =>
          Boolean(
            v &&
              (v.status === 'registered' || v.status === 'active' || !v.status) &&
              !v.isLocked
          )
      ).length,
    [systemStats.totalEligibleVoters, voters]
  );

  // Real chart data: Votes and Aspirants per Position
  const positionChartData = useMemo(() => {
    return [...positions]
      .sort((a, b) => (a.displayOrder || a.order || 0) - (b.displayOrder || b.order || 0))
      .map((pos) => {
        const posCandidates = candidates.filter((c) => c && c.positionId === pos.id);
        const totalVotes = posCandidates.reduce(
          (sum, c) => sum + Number(c.votesCount || c.voteCount || 0),
          0
        );
        const shortTitle =
          pos.title.length > 16 ? `${pos.title.slice(0, 15)}…` : pos.title;

        return {
          name: shortTitle,
          fullName: pos.title,
          votes: totalVotes,
          aspirants: posCandidates.length,
        };
      });
  }, [positions, candidates]);

  // Real chart data: Voter Participation Breakdown
  const totalVotersNum = Number(systemStats.totalVoters || voters.length || 0);
  const totalCastNum = Math.min(
    Number(systemStats.totalVotesCast || 0),
    totalVotersNum || Number(systemStats.totalVotesCast || 0)
  );
  const notVotedNum = Math.max(0, totalVotersNum - totalCastNum);

  const participationChartData = useMemo(() => {
    if (totalVotersNum === 0 && totalCastNum === 0) {
      return [];
    }
    return [
      { name: 'Ballots Cast', value: totalCastNum, color: '#F36B14' },
      { name: 'Pending Voters', value: notVotedNum, color: '#FFD2B0' },
    ];
  }, [totalVotersNum, totalCastNum, notVotedNum]);

  const turnoutPct = Number(systemStats.turnoutPercentage || 0);

  return (
    <div className="space-y-6">
      {/* 1. Primary KPI Strip */}
      <section aria-label="Key Election Metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Total Registered Voters */}
        <div className="bg-white border border-[#F36B14]/20 border-t-2 border-t-[#F36B14] rounded-2xl p-5 shadow-[0_8px_24px_-10px_rgba(17,17,17,0.08)] hover:border-[#F36B14]/50 hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#111111]/65">
                Total Registered Voters
              </p>
              <p className="text-3xl font-extrabold text-[#111111] mt-2 tabular-nums tracking-tight">
                {systemStats.totalVoters.toLocaleString()}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/25 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 text-[#F36B14]" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-[#F36B14]/15 flex items-center justify-between text-[11px] font-semibold">
            <span className="text-[#111111]/75 tabular-nums">
              {totalEligibleCount.toLocaleString()} eligible &amp; unlocked
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('voters')}
              className="admin-cmd-btn admin-cmd-btn-soft px-2.5 py-1 text-[11px] font-bold gap-1"
            >
              <span>Directory</span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </button>
          </div>
        </div>

        {/* KPI 2: Votes Cast & Turnout */}
        <div className="bg-white border border-[#F36B14]/20 border-t-2 border-t-[#F36B14] rounded-2xl p-5 shadow-[0_8px_24px_-10px_rgba(17,17,17,0.08)] hover:border-[#F36B14]/50 hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#111111]/65">
                Votes Cast &amp; Turnout
              </p>
              <div className="flex items-baseline gap-2.5 mt-2">
                <p className="text-3xl font-extrabold text-[#F36B14] tabular-nums tracking-tight">
                  {systemStats.totalVotesCast.toLocaleString()}
                </p>
                <span className="text-xs font-bold font-mono text-[#111111] tabular-nums">
                  ({systemStats.turnoutPercentage}%)
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/25 flex items-center justify-center shrink-0">
              <Vote className="w-5 h-5 text-[#F36B14]" />
            </div>
          </div>
          <div className="mt-4 space-y-1.5">
            <div className="w-full h-1.5 bg-[#FFF1E6] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#F36B14] to-[#D95A0B] rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(0, turnoutPct))}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#111111]/75 tabular-nums">
              <span>Participation rate</span>
              <span>{checkouts.length} receipts</span>
            </div>
          </div>
        </div>

        {/* KPI 3: Candidates & Approvals */}
        <div className="bg-white border border-[#F36B14]/20 border-t-2 border-t-[#111111] rounded-2xl p-5 shadow-[0_8px_24px_-10px_rgba(17,17,17,0.08)] hover:border-[#F36B14]/50 hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#111111]/65">
                Candidate Aspirants
              </p>
              <p className="text-3xl font-extrabold text-[#111111] mt-2 tabular-nums tracking-tight">
                {systemStats.totalCandidates.toLocaleString()}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/25 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5 text-[#F36B14]" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-[#F36B14]/15 flex items-center justify-between text-[11px] font-semibold tabular-nums">
            <span className="text-[#111111]/80">
              {clearedCandidatesCount} cleared · {pendingCandidatesCount} pending
            </span>
            <span className="text-[#C2510A] font-bold">
              {systemStats.totalPositions} offices
            </span>
          </div>
        </div>

        {/* KPI 4: Electoral Staff & Election State */}
        <div className="bg-white border border-[#F36B14]/20 border-t-2 border-t-[#111111] rounded-2xl p-5 shadow-[0_8px_24px_-10px_rgba(17,17,17,0.08)] hover:border-[#F36B14]/50 hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#111111]/65">
                Electoral Staff &amp; Status
              </p>
              <div className="flex items-center gap-2.5 mt-2">
                <p className="text-3xl font-extrabold text-[#F36B14] tabular-nums tracking-tight">
                  {staffList.length}
                </p>
                <StatusBadge status={election?.status || 'active'} size="xs" />
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/25 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5 text-[#F36B14]" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-[#F36B14]/15 flex items-center justify-between text-[11px] font-semibold tabular-nums">
            <span className="text-[#111111]/75">
              {activeStaffCount} active officers
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('election')}
              className="admin-cmd-btn admin-cmd-btn-soft px-2.5 py-1 text-[11px] font-bold gap-1"
            >
              <span>Configure</span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </button>
          </div>
        </div>
      </section>

      {/* 2. Analytics & Charts Section */}
      <section aria-label="Election Analytics Charts" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Chart: Votes Recorded by Position */}
        <div className="lg:col-span-7 bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 shadow-[0_8px_24px_-10px_rgba(17,17,17,0.08)] flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#F36B14]/15">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/20 flex items-center justify-center shrink-0">
                <BarChart3 className="w-4 h-4 text-[#F36B14]" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-[#111111]">
                  Votes &amp; Candidates by Position
                </h2>
                <p className="text-xs text-[#111111]/70">
                  Live ballot distribution across configured electoral offices
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('results')}
              className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5 self-start sm:self-auto shrink-0"
            >
              <span>Full Results Table</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
            </button>
          </div>

          <div className="mt-4 h-72 w-full">
            {positionChartData.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center bg-[#FFF1E6]/60 rounded-xl border border-dashed border-[#F36B14]/30 p-6">
                <Award className="w-8 h-8 text-[#F36B14]/60 mb-2" />
                <p className="text-sm font-bold text-[#111111]">No Elective Positions Configured</p>
                <p className="text-xs text-[#111111]/70 mt-1 max-w-xs">
                  Add elective positions and candidate aspirants to visualize live ballot tallies here.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={positionChartData}
                  margin={{ top: 12, right: 12, left: -12, bottom: 16 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="rgba(243, 107, 20, 0.15)"
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: '#111111', fontSize: 11, fontWeight: 600 }}
                    axisLine={{ stroke: 'rgba(243, 107, 20, 0.25)' }}
                    tickLine={false}
                    interval={0}
                    angle={positionChartData.length > 4 ? -15 : 0}
                    textAnchor={positionChartData.length > 4 ? 'end' : 'middle'}
                    height={positionChartData.length > 4 ? 48 : 32}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#111111', fontSize: 11, fontWeight: 600 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(243, 107, 20, 0.06)' }}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: 'rgba(243, 107, 20, 0.30)',
                      borderRadius: '12px',
                      boxShadow: '0 10px 25px -5px rgba(243, 107, 20, 0.16)',
                      fontSize: '12px',
                      color: '#111111',
                    }}
                    formatter={(value: any, name: any) => [
                      value,
                      name === 'votes' ? 'Votes Cast' : 'Aspirants',
                    ]}
                    labelFormatter={(_label, payload) =>
                      payload?.[0]?.payload?.fullName || _label
                    }
                  />
                  <Bar
                    dataKey="votes"
                    name="votes"
                    fill="#F36B14"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={44}
                  />
                  <Bar
                    dataKey="aspirants"
                    name="aspirants"
                    fill="#111111"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={24}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="pt-3 border-t border-[#F36B14]/15 flex items-center justify-between text-[11px] text-[#111111]/75 font-semibold">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#F36B14] inline-block" />
                Votes Cast
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#111111] inline-block" />
                Registered Aspirants
              </span>
            </div>
            <span className="tabular-nums font-mono">{positions.length} offices</span>
          </div>
        </div>

        {/* Right Chart: Voter Turnout & Candidate Approval Breakdown */}
        <div className="lg:col-span-5 bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 shadow-[0_8px_24px_-10px_rgba(17,17,17,0.08)] flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#F36B14]/15">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/20 flex items-center justify-center shrink-0">
                <PieChartIcon className="w-4 h-4 text-[#F36B14]" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-[#111111]">
                  Voter Participation Breakdown
                </h2>
                <p className="text-xs text-[#111111]/70">
                  Real-time turnout &amp; candidate clearance split
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-4 items-center">
            <div className="h-48 relative flex items-center justify-center">
              {participationChartData.length === 0 ? (
                <div className="text-center text-xs text-[#111111]/70 p-4">
                  No registered voters yet.
                </div>
              ) : (
                <>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={participationChartData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={74}
                        paddingAngle={3}
                        stroke="none"
                      >
                        {participationChartData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          borderColor: 'rgba(243, 107, 20, 0.30)',
                          borderRadius: '10px',
                          fontSize: '12px',
                          color: '#111111',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-xl font-extrabold text-[#111111] tabular-nums">
                      {systemStats.turnoutPercentage}%
                    </span>
                    <span className="text-[10px] font-bold text-[#C2510A] uppercase tracking-wider">
                      Turnout
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/25 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#F36B14] shrink-0" />
                  <span className="font-semibold text-[#111111]">Ballots Cast</span>
                </div>
                <span className="font-mono font-bold text-[#111111] tabular-nums">
                  {totalCastNum.toLocaleString()}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-white border border-[#F36B14]/25 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#FFD2B0] shrink-0" />
                  <span className="font-semibold text-[#111111]">Yet to Vote</span>
                </div>
                <span className="font-mono font-bold text-[#C2510A] tabular-nums">
                  {notVotedNum.toLocaleString()}
                </span>
              </div>

              <div className="pt-2 border-t border-[#F36B14]/15 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#111111]/75 font-semibold">Cleared Candidates</span>
                  <span className="font-mono font-bold text-[#111111] tabular-nums">
                    {clearedCandidatesCount}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#111111]/75 font-semibold">Pending Vetting</span>
                  <span className="font-mono font-bold text-[#C2510A] tabular-nums">
                    {pendingCandidatesCount}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#111111]/75 font-semibold">Disqualified / Rejected</span>
                  <span className="font-mono font-bold text-[#111111]/75 tabular-nums">
                    {disqualifiedCandidatesCount}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Biometric Voter Accreditation & Registration Status */}
      <section className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 shadow-[0_8px_24px_-10px_rgba(17,17,17,0.08)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F36B14]/15 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/25 text-[#F36B14] flex items-center justify-center shrink-0">
              <ScanFace className="w-5 h-5 text-[#F36B14]" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-extrabold text-[#111111]">
                  Biometric Voter Accreditation &amp; Registration Status
                </h2>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/25">
                  Synchronized
                </span>
              </div>
              <p className="text-xs text-[#111111]/75 mt-0.5">
                Live enrollment counts for facial templates, fingerprint minutiae, and verified voter eligibility.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRegisterVoter}
            className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2.5 text-xs font-bold gap-2 self-start sm:self-auto shrink-0"
          >
            <UserPlus className="w-4 h-4 text-white shrink-0" />
            <span>Register New Voter</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-[#FFF1E6]/60 border border-[#F36B14]/20 p-3.5 rounded-xl">
            <p className="text-[11px] font-bold text-[#111111]/75">Total Registered</p>
            <p className="text-2xl font-extrabold text-[#111111] mt-1 tabular-nums">
              {systemStats.totalVoters}
            </p>
            <p className="text-[10px] text-[#111111]/65 mt-0.5">Voters in database</p>
          </div>

          <div className="bg-[#FFF1E6]/60 border border-[#F36B14]/20 p-3.5 rounded-xl">
            <p className="text-[11px] font-bold text-[#111111]/75 flex items-center gap-1">
              <ScanFace className="w-3.5 h-3.5 text-[#F36B14]" />
              <span>Face Enrolled</span>
            </p>
            <p className="text-2xl font-extrabold text-[#111111] mt-1 tabular-nums">
              {faceEnrolledCount}
            </p>
            <p className="text-[10px] text-[#111111]/65 mt-0.5">Facial templates</p>
          </div>

          <div className="bg-[#FFF1E6]/60 border border-[#F36B14]/20 p-3.5 rounded-xl">
            <p className="text-[11px] font-bold text-[#111111]/75 flex items-center gap-1">
              <Fingerprint className="w-3.5 h-3.5 text-[#F36B14]" />
              <span>Fingerprint</span>
            </p>
            <p className="text-2xl font-extrabold text-[#111111] mt-1 tabular-nums">
              {fingerprintEnrolledCount}
            </p>
            <p className="text-[10px] text-[#111111]/65 mt-0.5">Minutiae saved</p>
          </div>

          <div className="bg-gradient-to-br from-[#F36B14] to-[#D95A0B] border border-[#F36B14] p-3.5 rounded-xl text-white shadow-[0_8px_20px_-6px_rgba(243,107,20,0.45)]">
            <p className="text-[11px] font-bold text-white/90 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-white" />
              <span>Fully Verified</span>
            </p>
            <p className="text-2xl font-extrabold text-white mt-1 tabular-nums">
              {fullyVerifiedCount}
            </p>
            <p className="text-[10px] text-white/85 mt-0.5">Both biometrics active</p>
          </div>

          <div className="bg-white border border-[#F36B14]/30 p-3.5 rounded-xl">
            <p className="text-[11px] font-bold text-[#C2510A]">Pending Biometric</p>
            <p className="text-2xl font-extrabold text-[#F36B14] mt-1 tabular-nums">
              {pendingBiometricCount}
            </p>
            <p className="text-[10px] text-[#111111]/70 mt-0.5">Awaiting enrollment</p>
          </div>

          <div className="bg-[#FFF1E6]/60 border border-[#F36B14]/20 p-3.5 rounded-xl">
            <p className="text-[11px] font-bold text-[#111111]/75">Total Eligible</p>
            <p className="text-2xl font-extrabold text-[#111111] mt-1 tabular-nums">
              {totalEligibleCount}
            </p>
            <p className="text-[10px] text-[#111111]/65 mt-0.5">Active &amp; unlocked</p>
          </div>
        </div>
      </section>

      {/* 4. Recent System Activity Trail & Operational Quick Actions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 shadow-[0_8px_24px_-10px_rgba(17,17,17,0.08)] space-y-4">
          <div className="flex items-center justify-between border-b border-[#F36B14]/15 pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#F36B14]" />
              <h2 className="text-sm sm:text-base font-extrabold text-[#111111]">
                Recent System Activity Trail
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('audit')}
              className="admin-cmd-btn admin-cmd-btn-soft px-3 py-1.5 text-xs font-bold gap-1.5"
            >
              <span>View Audit Logs</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>

          {auditLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#111111]/70">
              No recent system activity events logged yet.
            </div>
          ) : (
            <div className="divide-y divide-[#F36B14]/10 text-xs">
              {auditLogs.slice(0, 6).map((log) => (
                <div
                  key={log.id}
                  className="py-3 px-2.5 -mx-2.5 rounded-xl hover:bg-[#FFF1E6]/45 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-[#111111]">{log.actorName}</span>
                      <span className="text-[#F36B14]/50" aria-hidden="true">·</span>
                      <span className="font-semibold text-[#C2510A]">{log.actorRole}</span>
                      <span className="text-[#F36B14]/50" aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] font-bold text-[#111111]/80">
                        {log.action}
                      </span>
                    </div>
                    <p className="text-[#111111]/80 mt-0.5 break-words">{log.details}</p>
                  </div>
                  <span className="text-[11px] font-mono text-[#111111]/70 tabular-nums shrink-0 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-[#F36B14]" />
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Election Command Readiness Card */}
        <div className="lg:col-span-4 bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 shadow-[0_8px_24px_-10px_rgba(17,17,17,0.08)] flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2 border-b border-[#F36B14]/15 pb-3">
              <Layers className="w-5 h-5 text-[#F36B14]" />
              <h2 className="text-sm sm:text-base font-extrabold text-[#111111]">
                Election Command Summary
              </h2>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-[#F36B14]/10">
                <span className="text-[#111111]/75 font-semibold">Active Election</span>
                <span className="font-bold text-[#111111] truncate max-w-[160px]" title={election.title}>
                  {election.title}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[#F36B14]/10">
                <span className="text-[#111111]/75 font-semibold">Poll Status</span>
                <StatusBadge status={election.status || 'active'} size="xs" />
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[#F36B14]/10">
                <span className="text-[#111111]/75 font-semibold">Registration Mode</span>
                <span className="font-bold text-[#111111]">
                  {election.voterRegistrationProcess === 'without_biometrics'
                    ? 'Standard PIN'
                    : 'Biometric Enforced'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-[#111111]/75 font-semibold">Public Results</span>
                <StatusBadge
                  status={election.allowPublicResults ? 'active' : 'disabled'}
                  label={election.allowPublicResults ? 'Visible' : 'Restricted'}
                  size="xs"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigateTab('positions')}
              className="admin-cmd-btn admin-cmd-btn-surface py-2.5 px-3 text-xs font-bold gap-1.5"
            >
              <Award className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              <span>Manage Positions</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('candidates')}
              className="admin-cmd-btn admin-cmd-btn-soft py-2.5 px-3 text-xs font-bold gap-1.5"
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Manage Aspirants</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
