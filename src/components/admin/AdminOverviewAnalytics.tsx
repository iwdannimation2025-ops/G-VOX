import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Award,
  BadgeCheck,
  BarChart3,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Download,
  FileBarChart2,
  FileSearch,
  LayoutGrid,
  Mail,
  MessageSquareMore,
  Play,
  Radio,
  Search,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Ticket,
  Trophy,
  User,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  Vote,
  X,
  Zap,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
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
import { AdminModalFrame } from './AdminModalFrame';
import {
  AdminCommandMetrics,
  AdminCommandTask,
  AdminSystemStatusInfo,
} from './commandTypes';
import {
  INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
  getExclusiveRegistrationWorkflowConfig,
  getVotingModeMeta,
  isScratchCardMode,
} from '../../utils/votingModeUtils';
import {
  computeElectionScheduleLifecycleClient,
  formatWat12hDateTime,
} from '../../utils/watTime';

interface AdminOverviewAnalyticsProps {
  systemStats: SystemStats;
  election: Election;
  positions: Position[];
  candidates: Candidate[];
  voters: Voter[];
  staffList: Staff[];
  checkouts: CheckoutRecord[];
  auditLogs: AuditLog[];
  commandMetrics: AdminCommandMetrics;
  commandTasks: AdminCommandTask[];
  systemStatusInfo: AdminSystemStatusInfo | null;
  onRegisterVoter: () => void;
  onNavigateTab: (tab: AdminSubTab) => void;
  onOpenBackup: () => void;
  hasConfiguredElection?: boolean;
  onStartNewElection?: () => void;
  canOpenSituationRoom?: boolean;
  onOpenSituationRoom?: () => void;
  onViewResults?: () => void;
}

type CommandCategory = 'all' | 'Management' | 'Operations' | 'Reports' | 'System';
type TaskFilterTab = 'all' | 'pending' | 'high' | 'completed';

interface CommandCardItem {
  id: string;
  label: string;
  description: string;
  category: Exclude<CommandCategory, 'all'>;
  icon: React.ComponentType<{ className?: string }>;
  iconColorClass: string;
  targetTab?: AdminSubTab;
  onSpecialAction?: () => void;
  onlyInFilterOrSearch?: boolean;
}

const AnimatedNumber: React.FC<{ value: number }> = ({ value }) => {
  const [displayValue, setDisplayValue] = useState<number>(value);

  useEffect(() => {
    const start = displayValue;
    const end = Number.isFinite(value) ? value : 0;
    if (start === end) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplayValue(end);
      return;
    }

    const duration = 360;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(start + (end - start) * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value]);

  return <>{displayValue.toLocaleString()}</>;
};

function formatRelativeTime(iso?: string): string {
  if (!iso) return 'Just now';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'Recent';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr${diffHr === 1 ? '' : 's'} ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
}

function formatServerUptime(seconds?: number): string {
  const secs = Math.max(0, Math.floor(Number(seconds || 0)));
  if (secs < 60) return `${secs}s live (99.9% SLA)`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m live (99.9% SLA)`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  if (hrs < 24) return `${hrs}h ${remMin}m live`;
  const days = Math.floor(hrs / 24);
  const remHr = hrs % 24;
  return `${days}d ${remHr}h live`;
}

export const AdminOverviewAnalytics: React.FC<AdminOverviewAnalyticsProps> = ({
  systemStats,
  election,
  positions,
  candidates,
  voters,
  checkouts,
  commandMetrics,
  commandTasks,
  systemStatusInfo,
  onRegisterVoter,
  onNavigateTab,
  onOpenBackup,
  hasConfiguredElection = true,
  onStartNewElection,
  canOpenSituationRoom = false,
  onOpenSituationRoom,
}) => {
  const [commandSearch, setCommandSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<CommandCategory>('all');
  const [taskFilter, setTaskFilter] = useState<TaskFilterTab>('all');
  const [showAllTasksModal, setShowAllTasksModal] = useState(false);

  const workflowCfg = getExclusiveRegistrationWorkflowConfig(election?.votingAuthMode);
  const isScratchMode = isScratchCardMode(election?.votingAuthMode);
  const modeMeta = getVotingModeMeta(election?.votingAuthMode);
  const lifecycle = useMemo(
    () => computeElectionScheduleLifecycleClient(election),
    [election]
  );

  // Command Console Items — strictly alphabetical A-Z in All Commands tab matching reference 4x3 grid
  const allCommands: CommandCardItem[] = useMemo(
    () => [
      {
        id: 'candidates',
        label: 'Candidate Management',
        description: 'Manage candidates',
        category: 'Management',
        icon: Users,
        iconColorClass: 'text-[#0066FF]',
        targetTab: 'candidates',
      },
      {
        id: 'certificates',
        label: 'Certificates',
        description: 'Generate & issue certificates',
        category: 'Reports',
        icon: BadgeCheck,
        iconColorClass: 'text-[#0066FF]',
        targetTab: 'certificates',
      },
      {
        id: 'election_management',
        label: 'Election Management',
        description: 'Create and manage elections',
        category: 'Management',
        icon: CalendarCheck2,
        iconColorClass: 'text-[#0066FF]',
        targetTab: 'election_management',
      },
      {
        id: 'results',
        label: 'Election Results',
        description: 'View and analyse results',
        category: 'Reports',
        icon: BarChart3,
        iconColorClass: 'text-[#101B38]',
        targetTab: 'results',
      },
      {
        id: 'election',
        label: 'Election Settings',
        description: 'Configure election parameters',
        category: 'System',
        icon: Settings,
        iconColorClass: 'text-[#1E3A5F]',
        targetTab: 'election',
      },
      {
        id: 'reports_certificates',
        label: 'Report Centre',
        description: 'Generate detailed reports',
        category: 'Reports',
        icon: FileBarChart2,
        iconColorClass: 'text-[#334155]',
        targetTab: 'reports_certificates',
      },
      {
        id: 'scratch_cards',
        label: 'Scratch Card Management',
        description: 'Manage scratch cards',
        category: 'Operations',
        icon: Ticket,
        iconColorClass: 'text-[#1E293B]',
        targetTab: 'scratch_cards',
      },
      {
        id: 'sms_centre',
        label: 'Voter Credentials & SMS',
        description: 'Send voter credentials & SMS',
        category: 'Operations',
        icon: MessageSquareMore,
        iconColorClass: 'text-[#0066FF]',
        targetTab: 'sms_centre',
      },
      {
        id: 'staff',
        label: 'Staff Management',
        description: 'Manage staff accounts',
        category: 'Management',
        icon: UserCog,
        iconColorClass: 'text-[#0066FF]',
        targetTab: 'staff',
      },
      {
        id: 'system_settings',
        label: 'System Settings',
        description: 'Configure application settings',
        category: 'System',
        icon: SlidersHorizontal,
        iconColorClass: 'text-[#0066FF]',
        targetTab: 'system_settings',
      },
      {
        id: 'voters',
        label: 'Voter Management',
        description: 'Manage registered voters',
        category: 'Management',
        icon: UserCheck,
        iconColorClass: 'text-[#0066FF]',
        targetTab: 'voters',
      },
      {
        id: 'voting_config',
        label: 'Voting Configuration',
        description: 'Set up voting options',
        category: 'System',
        icon: Vote,
        iconColorClass: 'text-[#0066FF]',
        targetTab: 'voting_config',
      },
      {
        id: 'audit',
        label: 'Audit Logs',
        description: 'Inspect security & auth logs',
        category: 'System',
        icon: FileSearch,
        iconColorClass: 'text-[#101B38]',
        targetTab: 'audit',
        onlyInFilterOrSearch: true,
      },
      ...(canOpenSituationRoom && onOpenSituationRoom
        ? [
            {
              id: 'situation_room',
              label: 'Live Situation Room',
              description: 'Full-screen live election feed',
              category: 'Operations' as const,
              icon: Radio,
              iconColorClass: 'text-[#FF6900]',
              onSpecialAction: onOpenSituationRoom,
              onlyInFilterOrSearch: true,
            },
          ]
        : []),
    ],
    [canOpenSituationRoom, onOpenSituationRoom]
  );

  const filteredCommands = useMemo(() => {
    const q = commandSearch.trim().toLowerCase();
    return allCommands
      .filter((cmd) => {
        if (!q && activeCategory === 'all' && cmd.onlyInFilterOrSearch) {
          return false;
        }
        const matchesCategory = activeCategory === 'all' || cmd.category === activeCategory;
        const matchesQuery =
          !q ||
          cmd.label.toLowerCase().includes(q) ||
          cmd.description.toLowerCase().includes(q) ||
          cmd.category.toLowerCase().includes(q);
        return matchesCategory && matchesQuery;
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [allCommands, activeCategory, commandSearch]);

  const pendingTasks = useMemo(
    () => commandTasks.filter((t) => t.status === 'pending'),
    [commandTasks]
  );
  const highPriorityTasks = useMemo(
    () => commandTasks.filter((t) => t.status === 'pending' && t.priority === 'High'),
    [commandTasks]
  );
  const completedTasks = useMemo(
    () => commandTasks.filter((t) => t.status === 'completed'),
    [commandTasks]
  );

  const filteredTasks = useMemo(() => {
    const q = commandSearch.trim().toLowerCase();
    let list = commandTasks;
    if (taskFilter === 'pending') list = pendingTasks;
    else if (taskFilter === 'high') list = highPriorityTasks;
    else if (taskFilter === 'completed') list = completedTasks;

    if (!q) return list;
    return list.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.electionTitle.toLowerCase().includes(q)
    );
  }, [commandTasks, pendingTasks, highPriorityTasks, completedTasks, taskFilter, commandSearch]);

  const handlePendingVotersClick = () => {
    if (commandMetrics.pendingSelfRegVotersCount > 0) {
      onNavigateTab('voters');
    } else if (commandMetrics.pendingDelegateRowsCount > 0) {
      onNavigateTab('approval_centre');
    } else {
      onNavigateTab('voters');
    }
  };

  const handleVoterCodesClick = () => {
    const smsTask = pendingTasks.find((t) => t.category === 'sms');
    if (smsTask?.targetTab) {
      onNavigateTab(smsTask.targetTab as AdminSubTab);
    } else {
      onNavigateTab('sms_centre');
    }
  };

  const renderTaskIcon = (task: AdminCommandTask) => {
    if (task.status === 'completed') {
      return (
        <div className="w-10 h-10 rounded-full bg-[#EAFBF0] text-[#16A34A] flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-5 h-5" />
        </div>
      );
    }
    switch (task.category) {
      case 'voters':
        return (
          <div className="w-10 h-10 rounded-full bg-[#FEE2E2] text-[#DC2626] flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
        );
      case 'candidates':
        return (
          <div className="w-10 h-10 rounded-full bg-[#EBF3FF] text-[#2563EB] flex items-center justify-center shrink-0">
            <User className="w-5 h-5" />
          </div>
        );
      case 'sms':
        return (
          <div className="w-10 h-10 rounded-full bg-[#EAFBF0] text-[#16A34A] flex items-center justify-center shrink-0">
            <Mail className="w-5 h-5" />
          </div>
        );
      case 'scratch':
        return (
          <div className="w-10 h-10 rounded-full bg-[#FFF2E5] text-[#FF6900] flex items-center justify-center shrink-0">
            <Ticket className="w-5 h-5" />
          </div>
        );
      case 'certificates':
        return (
          <div className="w-10 h-10 rounded-full bg-[#F3EEFF] text-[#7C3AED] flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
        );
      default:
        return (
          <div className="w-10 h-10 rounded-full bg-[#FFF2E5] text-[#FF6900] flex items-center justify-center shrink-0">
            <Settings className="w-5 h-5" />
          </div>
        );
    }
  };

  const renderPriorityBadge = (task: AdminCommandTask) => {
    if (task.status === 'completed') {
      return (
        <span className="px-2 py-0.5 rounded bg-[#EAFBF0] text-[#15803D] text-[10px] font-bold shrink-0">
          Done
        </span>
      );
    }
    if (task.priority === 'High') {
      return (
        <span className="px-2 py-0.5 rounded bg-[#FEE2E2] text-[#B91C1C] text-[10px] font-bold shrink-0">
          High
        </span>
      );
    }
    if (task.priority === 'Normal') {
      return (
        <span className="px-2 py-0.5 rounded bg-[#DBEAFE] text-[#1D4ED8] text-[10px] font-bold shrink-0">
          Normal
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded bg-[#FFF2E5] text-[#C2510A] text-[10px] font-bold shrink-0">
        Info
      </span>
    );
  };

  // Real chart data for bottom telemetry strip
  const positionChartData = useMemo(() => {
    return [...positions]
      .sort((a, b) => (a.displayOrder || a.order || 0) - (b.displayOrder || b.order || 0))
      .map((pos) => {
        const posCandidates = candidates.filter((c) => c && c.positionId === pos.id);
        const totalVotes = posCandidates.reduce(
          (sum, c) => sum + Number(c.votesCount || c.voteCount || 0),
          0
        );
        return {
          name: pos.title.length > 14 ? `${pos.title.slice(0, 13)}…` : pos.title,
          fullName: pos.title,
          votes: totalVotes,
          aspirants: posCandidates.length,
        };
      });
  }, [positions, candidates]);

  const totalVotersNum = Number(systemStats.totalVoters || voters.length || 0);
  const totalCastNum = Math.min(
    Number(systemStats.totalVotesCast || 0),
    totalVotersNum || Number(systemStats.totalVotesCast || 0)
  );
  const notVotedNum = Math.max(0, totalVotersNum - totalCastNum);
  const participationChartData = useMemo(() => {
    if (totalVotersNum === 0 && totalCastNum === 0) return [];
    return [
      { name: 'Ballots Cast', value: totalCastNum, color: '#FF6900' },
      { name: 'Pending Voters', value: notVotedNum, color: '#FFD8BD' },
    ];
  }, [totalVotersNum, totalCastNum, notVotedNum]);

  const electionStatusBadge = (() => {
    const st = String(election?.status || 'upcoming').toLowerCase();
    if (st === 'active') {
      return 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]';
    }
    if (st === 'upcoming') {
      return 'bg-[#DBEAFE] text-[#1D4ED8] border-[#BFDBFE]';
    }
    if (st === 'paused') {
      return 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]';
    }
    return 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]';
  })();

  const electionStatusText = (() => {
    const st = String(election?.status || 'upcoming').toLowerCase();
    if (st === 'active') return 'Active';
    if (st === 'upcoming') return 'Upcoming';
    if (st === 'paused') return 'Paused';
    if (st === 'completed') return 'Completed';
    return 'Closed';
  })();

  const regProgressPct = Math.min(
    100,
    Math.max(0, Number(commandMetrics.registrationCompletionPercent || 0))
  );

  return (
    <div className="space-y-5">
      {/* 1. TOP THREE STATISTICAL CARDS */}
      <section
        aria-label="Top Administrative Statistics"
        className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5"
      >
        {/* CARD ONE - PENDING VOTERS */}
        <div className="bg-white border border-[#E2E8F5] rounded-2xl p-5 shadow-[0_6px_18px_-8px_rgba(16,27,56,0.10)] flex flex-col justify-between gap-4 hover:shadow-[0_10px_26px_-8px_rgba(255,105,0,0.18)] transition-all duration-200">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-[#FFF2E5] flex items-center justify-center shrink-0">
              <Users className="w-7 h-7 text-[#FF6900]" />
            </div>
            <div className="min-w-0">
              <p className="text-3xl sm:text-[34px] font-black text-[#101B38] tabular-nums leading-none tracking-tight">
                <AnimatedNumber value={commandMetrics.pendingVoterApprovals} />
              </p>
              <p className="text-sm font-bold text-[#101B38] mt-1.5 leading-tight">Voters</p>
              <p className="text-xs text-[#5B6783] leading-tight mt-0.5">Awaiting Approval</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handlePendingVotersClick}
            className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF6900] to-[#F45100] hover:from-[#F45100] hover:to-[#DC4600] text-white text-xs sm:text-[13px] font-bold flex items-center justify-center gap-1.5 shadow-[0_4px_12px_rgba(244,81,0,0.25)] transition-all cursor-pointer"
          >
            <span>Review Now</span>
            <ArrowRight className="w-4 h-4 text-white shrink-0" />
          </button>
        </div>

        {/* CARD TWO - PENDING CANDIDATES */}
        <div className="bg-white border border-[#E2E8F5] rounded-2xl p-5 shadow-[0_6px_18px_-8px_rgba(16,27,56,0.10)] flex flex-col justify-between gap-4 hover:shadow-[0_10px_26px_-8px_rgba(37,99,235,0.16)] transition-all duration-200">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-[#EAF2FF] flex items-center justify-center shrink-0">
              <User className="w-7 h-7 text-[#2563EB]" />
            </div>
            <div className="min-w-0">
              <p className="text-3xl sm:text-[34px] font-black text-[#101B38] tabular-nums leading-none tracking-tight">
                <AnimatedNumber value={commandMetrics.pendingCandidateApprovals} />
              </p>
              <p className="text-sm font-bold text-[#101B38] mt-1.5 leading-tight">Candidates</p>
              <p className="text-xs text-[#5B6783] leading-tight mt-0.5">Awaiting Approval</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('candidates')}
            className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-[#0066FF] hover:bg-[#0052CC] text-white text-xs sm:text-[13px] font-bold flex items-center justify-center gap-1.5 shadow-[0_4px_12px_rgba(0,102,255,0.24)] transition-all cursor-pointer"
          >
            <span>Review Now</span>
            <ArrowRight className="w-4 h-4 text-white shrink-0" />
          </button>
        </div>

        {/* CARD THREE - VOTER CODES */}
        <div className="bg-white border border-[#E2E8F5] rounded-2xl p-5 shadow-[0_6px_18px_-8px_rgba(16,27,56,0.10)] flex flex-col justify-between gap-4 hover:shadow-[0_10px_26px_-8px_rgba(22,163,74,0.16)] transition-all duration-200">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-[#EAFBF0] flex items-center justify-center shrink-0">
              <Mail className="w-7 h-7 text-[#16A34A]" />
            </div>
            <div className="min-w-0">
              <p className="text-3xl sm:text-[34px] font-black text-[#101B38] tabular-nums leading-none tracking-tight">
                <AnimatedNumber value={commandMetrics.voterCodesAwaitingSms} />
              </p>
              <p className="text-sm font-bold text-[#101B38] mt-1.5 leading-tight">Voter Codes</p>
              <p className="text-xs text-[#5B6783] leading-tight mt-0.5">Awaiting SMS</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleVoterCodesClick}
            className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-[#00A854] hover:bg-[#008F47] text-white text-xs sm:text-[13px] font-bold flex items-center justify-center gap-1.5 shadow-[0_4px_12px_rgba(0,168,84,0.24)] transition-all cursor-pointer"
          >
            <span>Send Now</span>
            <ArrowRight className="w-4 h-4 text-white shrink-0" />
          </button>
        </div>
      </section>

      {/* 2. G-VOX COMMAND CONSOLE (LEFT) + TASK CENTRE (RIGHT) */}
      <section
        aria-label="Command Console and Task Centre"
        className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch"
      >
        {/* LEFT: G-VOX COMMAND CONSOLE */}
        <div className="xl:col-span-7 bg-white border border-[#E2E8F5] rounded-2xl shadow-[0_6px_20px_-8px_rgba(16,27,56,0.10)] overflow-hidden flex flex-col">
          {/* Orange Gradient Header */}
          <div className="bg-gradient-to-r from-[#FF6900] to-[#F45100] px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-white min-w-0">
              <LayoutGrid className="w-5 h-5 text-white shrink-0" />
              <h2 className="text-base sm:text-[17px] font-extrabold tracking-tight truncate">
                G-VOX Command Console
              </h2>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#FF6900] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={commandSearch}
                onChange={(e) => setCommandSearch(e.target.value)}
                placeholder="Search commands or tasks..."
                aria-label="Search commands or tasks"
                className="w-full !bg-white !border-white/70 !rounded-xl pl-9 pr-8 py-1.5 text-xs text-[#101B38] placeholder:text-[#64748B] focus:!border-white focus:!ring-2 focus:!ring-white/40"
              />
              {commandSearch && (
                <button
                  type="button"
                  onClick={() => setCommandSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#101B38] cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Category Filter Tabs */}
          <div className="px-4 sm:px-5 pt-3.5 pb-3 border-b border-[#EEF2FA] flex items-center gap-2 overflow-x-auto">
            {(
              [
                { id: 'all', label: 'All Commands (A–Z)' },
                { id: 'Management', label: 'Management' },
                { id: 'Operations', label: 'Operations' },
                { id: 'Reports', label: 'Reports' },
                { id: 'System', label: 'System' },
              ] as { id: CommandCategory; label: string }[]
            ).map((tab) => {
              const isActive = activeCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveCategory(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#FF6900] text-white shadow-[0_3px_10px_rgba(255,105,0,0.28)]'
                      : 'bg-[#F1F5FA] text-[#334155] hover:bg-[#FFF2E5] hover:text-[#F45100]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* 4-Column Command Cards Grid */}
          <div className="p-4 sm:p-5 flex-1">
            {filteredCommands.length === 0 ? (
              <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center bg-[#F8FAFD] rounded-xl border border-dashed border-[#CBD5E1] p-6">
                <Search className="w-7 h-7 text-[#94A3B8] mb-2" />
                <p className="text-sm font-bold text-[#101B38]">No matching commands</p>
                <p className="text-xs text-[#64748B] mt-1">
                  Try clearing your search or switching back to All Commands (A–Z).
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCommandSearch('');
                    setActiveCategory('all');
                  }}
                  className="mt-3 px-3.5 py-1.5 rounded-lg bg-[#FF6900] text-white text-xs font-bold cursor-pointer"
                >
                  Reset Filter
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                {filteredCommands.map((cmd) => {
                  const Icon = cmd.icon;
                  const isScratchInactive =
                    cmd.targetTab === 'scratch_cards' &&
                    !workflowCfg.allowBulkScratchCards &&
                    !workflowCfg.allowTeamLeadScratchCards;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      onClick={() => {
                        if (cmd.onSpecialAction) {
                          cmd.onSpecialAction();
                        } else if (cmd.targetTab) {
                          onNavigateTab(cmd.targetTab);
                        }
                      }}
                      title={isScratchInactive ? INACTIVE_REGISTRATION_WORKFLOW_MESSAGE : cmd.description}
                      className={`group rounded-xl p-4 flex flex-col items-center justify-center text-center gap-2 border transition-all duration-200 cursor-pointer min-h-[126px] ${
                        isScratchInactive
                          ? 'bg-[#F8FAFD] border-[#E2E8F5] opacity-65 hover:opacity-90'
                          : 'bg-[#F4F8FF] hover:bg-white border-[#E2E8F5] hover:border-[#FF6900]/55 hover:-translate-y-0.5 hover:shadow-[0_10px_22px_-8px_rgba(16,27,56,0.14)]'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-xl bg-white border border-[#E2E8F5] group-hover:border-[#FF6900]/30 flex items-center justify-center shadow-2xs transition-transform duration-200 group-hover:scale-105">
                        <Icon className={`w-5 h-5 ${cmd.iconColorClass}`} />
                      </div>
                      <div className="space-y-0.5">
                        <p className="text-[13px] font-extrabold text-[#101B38] group-hover:text-[#F45100] leading-tight transition-colors">
                          {cmd.label}
                        </p>
                        <p className="text-[11px] text-[#5B6783] leading-snug">
                          {cmd.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: TASK CENTRE */}
        <div className="xl:col-span-5 bg-white border border-[#E2E8F5] rounded-2xl shadow-[0_6px_20px_-8px_rgba(16,27,56,0.10)] overflow-hidden flex flex-col">
          {/* Orange Gradient Header */}
          <div className="bg-gradient-to-r from-[#FF6900] to-[#F45100] px-4 sm:px-5 py-3 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2 className="w-5 h-5 text-white shrink-0" />
              <h2 className="text-base sm:text-[17px] font-extrabold tracking-tight truncate">
                Task Centre
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setShowAllTasksModal(true)}
              className="text-xs font-bold text-white hover:text-white/85 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 4 Filter Tabs */}
          <div className="px-4 pt-3.5 pb-3 border-b border-[#EEF2FA] flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                { id: 'all', label: `All (${commandTasks.length})` },
                { id: 'pending', label: `Pending (${pendingTasks.length})` },
                { id: 'high', label: `High Priority (${highPriorityTasks.length})` },
                { id: 'completed', label: `Completed (${completedTasks.length})` },
              ] as { id: TaskFilterTab; label: string }[]
            ).map((tab) => {
              const isActive = taskFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTaskFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer tabular-nums ${
                    isActive
                      ? 'bg-[#FF6900] text-white shadow-[0_3px_10px_rgba(255,105,0,0.28)]'
                      : 'bg-[#F1F5FA] text-[#334155] hover:bg-[#FFF2E5] hover:text-[#F45100]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Task Rows */}
          <div className="divide-y divide-[#EEF2FA] flex-1">
            {filteredTasks.length === 0 ? (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center p-6">
                <div className="w-12 h-12 rounded-full bg-[#EAFBF0] text-[#16A34A] flex items-center justify-center mb-2.5">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#101B38]">No tasks in this queue</p>
                <p className="text-xs text-[#5B6783] mt-1 max-w-xs">
                  Operational items automatically appear here whenever records require administrative attention.
                </p>
              </div>
            ) : (
              filteredTasks.slice(0, 5).map((task) => (
                <div
                  key={task.id}
                  className="px-4 py-3.5 hover:bg-[#F8FAFD] transition-colors flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {renderTaskIcon(task)}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-[13px] font-extrabold text-[#101B38] leading-snug">
                          {task.title}
                        </p>
                        {renderPriorityBadge(task)}
                      </div>
                      <p className="text-[11px] text-[#5B6783] mt-0.5 line-clamp-2 leading-snug">
                        {task.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onNavigateTab(task.targetTab as AdminSubTab)}
                      className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#FF6900] to-[#F45100] hover:from-[#F45100] hover:to-[#DC4600] text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-xs transition-all cursor-pointer whitespace-nowrap"
                    >
                      <span>{task.status === 'completed' ? 'Inspect' : 'Take Action'}</span>
                      <ArrowRight className="w-3 h-3 text-white shrink-0" />
                    </button>
                    <span className="text-[10px] font-medium text-[#64748B] tabular-nums">
                      {formatRelativeTime(task.createdAt)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* 3. BOTTOM THREE DASHBOARD PANELS */}
      <section
        aria-label="Election Overview, System Status, and Quick Actions"
        className="grid grid-cols-1 lg:grid-cols-3 gap-5"
      >
        {/* PANEL ONE - ELECTION OVERVIEW */}
        <div className="bg-white border border-[#E2E8F5] rounded-2xl shadow-[0_6px_18px_-8px_rgba(16,27,56,0.10)] overflow-hidden flex flex-col justify-between">
          <div className="bg-gradient-to-r from-[#FF6900] to-[#F45100] px-4 py-2.5 flex items-center justify-between text-white">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-white shrink-0" />
              <h3 className="text-sm font-extrabold">Election Overview</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('election_management')}
              className="text-[11px] font-bold text-white hover:text-white/85 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>View Details</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-full bg-[#FFF4D6] border border-[#FDE68A] flex items-center justify-center shrink-0">
                <Trophy className="w-6 h-6 text-[#D97706]" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4
                    className="text-sm sm:text-[15px] font-extrabold text-[#101B38] truncate max-w-[200px]"
                    title={hasConfiguredElection ? election?.title : 'No Election Configured'}
                  >
                    {hasConfiguredElection && election?.title
                      ? election.title
                      : 'No Election Configured'}
                  </h4>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${electionStatusBadge}`}
                  >
                    {hasConfiguredElection ? electionStatusText : 'Not Configured'}
                  </span>
                </div>
                <p className="text-xs font-semibold text-[#334155]">
                  Voting Method:{' '}
                  <span className="font-bold text-[#101B38]">
                    {hasConfiguredElection ? modeMeta.optionLabel : 'Pending Setup'}
                  </span>
                </p>
                <p className="text-[11px] text-[#5B6783] font-mono tabular-nums leading-relaxed">
                  Start: {formatWat12hDateTime(hasConfiguredElection ? election?.startDate : '', { shortMonth: true, includeTz: false, emptyLabel: 'Schedule Not Configured' })}
                  <span className="mx-1.5 text-[#CBD5E1]">|</span>
                  End: {formatWat12hDateTime(hasConfiguredElection ? election?.endDate : '', { shortMonth: true, includeTz: false, emptyLabel: 'Schedule Not Configured' })}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <div className="flex-1 h-2.5 bg-[#E2E8F5] rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#FF6900] to-[#F45100] rounded-full transition-all duration-500"
                  style={{ width: `${regProgressPct}%` }}
                />
              </div>
              <span className="text-xs font-bold text-[#101B38] tabular-nums whitespace-nowrap shrink-0">
                {isScratchMode ? 'Cards' : 'Registration'}: {regProgressPct}% Complete
              </span>
            </div>
          </div>
        </div>

        {/* PANEL TWO - SYSTEM STATUS */}
        <div className="bg-white border border-[#E2E8F5] rounded-2xl shadow-[0_6px_18px_-8px_rgba(16,27,56,0.10)] overflow-hidden flex flex-col justify-between">
          <div className="bg-gradient-to-r from-[#FF6900] to-[#F45100] px-4 py-2.5 flex items-center justify-between text-white">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-white shrink-0" />
              <h3 className="text-sm font-extrabold">System Status</h3>
            </div>
            <span className="text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded">
              {lifecycle.primaryLabel}
            </span>
          </div>

          <div className="p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                  systemStatusInfo?.operational !== false
                    ? 'bg-[#EAFBF0] text-[#16A34A]'
                    : 'bg-[#FEF3C7] text-[#D97706]'
                }`}
              >
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <p className="text-sm sm:text-[15px] font-extrabold text-[#16A34A]">
                  {systemStatusInfo?.operational !== false
                    ? 'All Systems Operational'
                    : 'Degraded Connectivity'}
                </p>
                <p className="text-[11px] text-[#5B6783] truncate">
                  {systemStatusInfo?.databaseMode || 'Live Electoral Store Active'}
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-1 text-xs">
              <div className="flex items-center justify-between gap-2 text-[#334155]">
                <span className="font-semibold text-[#5B6783]">Last Backup:</span>
                <span className="font-mono font-bold text-[#101B38] tabular-nums text-right">
                  {systemStatusInfo?.lastBackupAt
                    ? formatWat12hDateTime(systemStatusInfo.lastBackupAt, {
                        shortMonth: true,
                        includeTz: false,
                      })
                    : 'No backup recorded yet'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[#334155]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#5B6783]">
                  <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0" />
                  <span>Uptime:</span>
                </span>
                <span className="font-mono font-bold text-[#101B38] tabular-nums">
                  {formatServerUptime(systemStatusInfo?.uptimeSeconds)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* PANEL THREE - QUICK ACTIONS */}
        <div className="bg-white border border-[#E2E8F5] rounded-2xl shadow-[0_6px_18px_-8px_rgba(16,27,56,0.10)] overflow-hidden flex flex-col justify-between">
          <div className="bg-gradient-to-r from-[#FF6900] to-[#F45100] px-4 py-2.5 flex items-center gap-2 text-white">
            <Zap className="w-4 h-4 text-white shrink-0" />
            <h3 className="text-sm font-extrabold">Quick Actions</h3>
          </div>

          <div className="p-4 sm:p-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onStartNewElection || onOpenBackup}
              className="min-h-[44px] px-3 py-2.5 rounded-xl border border-[#FF6900]/45 hover:border-[#FF6900] bg-white hover:bg-[#FFF6EE] text-[#F45100] text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current shrink-0" />
              <span className="truncate">Start New Election</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('sms_centre')}
              className="min-h-[44px] px-3 py-2.5 rounded-xl border border-[#FF6900]/45 hover:border-[#FF6900] bg-white hover:bg-[#FFF6EE] text-[#F45100] text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Send SMS</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('reports_certificates')}
              className="min-h-[44px] px-3 py-2.5 rounded-xl border border-[#FF6900]/45 hover:border-[#FF6900] bg-white hover:bg-[#FFF6EE] text-[#F45100] text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Export Reports</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('results')}
              className="min-h-[44px] px-3 py-2.5 rounded-xl border border-[#FF6900]/45 hover:border-[#FF6900] bg-white hover:bg-[#FFF6EE] text-[#F45100] text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">View Results</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4. LIVE ELECTORAL TELEMETRY & SITUATION ROOM ACCESS */}
      <section
        aria-label="Live Turnout and Operations Toolbar"
        className="grid grid-cols-1 lg:grid-cols-12 gap-5"
      >
        <div className="lg:col-span-7 bg-white border border-[#E2E8F5] rounded-2xl p-5 shadow-[0_6px_18px_-8px_rgba(16,27,56,0.08)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EEF2FA] pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#101B38]">
                Live Ballot Distribution by Position
              </h3>
              <p className="text-[11px] text-[#5B6783]">
                {systemStats.totalVotesCast.toLocaleString()} ballots cast across {positions.length} offices ({checkouts.length} receipts)
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canOpenSituationRoom && onOpenSituationRoom && (
                <button
                  type="button"
                  onClick={onOpenSituationRoom}
                  className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#FF6900] to-[#F45100] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>OPEN ELECTION SITUATION ROOM</span>
                </button>
              )}
            </div>
          </div>

          <div className="h-52 w-full">
            {positionChartData.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center bg-[#F8FAFD] rounded-xl border border-dashed border-[#CBD5E1] p-4">
                <Award className="w-7 h-7 text-[#FF6900]/70 mb-1.5" />
                <p className="text-xs font-bold text-[#101B38]">No Elective Positions Configured</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={positionChartData} margin={{ top: 8, right: 10, left: -16, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F5" />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }}
                    axisLine={{ stroke: '#E2E8F5' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E8F5',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="votes" name="Votes Cast" fill="#FF6900" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E2E8F5] rounded-2xl p-5 shadow-[0_6px_18px_-8px_rgba(16,27,56,0.08)] flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between border-b border-[#EEF2FA] pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#101B38]">Voter Turnout &amp; Quick Desk</h3>
              <p className="text-[11px] text-[#5B6783]">
                {totalVotersNum.toLocaleString()} total registered · {systemStats.turnoutPercentage}% turnout
              </p>
            </div>
            <button
              type="button"
              onClick={onRegisterVoter}
              disabled={!workflowCfg.allowOfficeVoterRegistration}
              title={
                !workflowCfg.allowOfficeVoterRegistration
                  ? INACTIVE_REGISTRATION_WORKFLOW_MESSAGE
                  : 'Register Voter at Office'
              }
              className="px-3 py-1.5 rounded-lg bg-[#FFF2E5] hover:bg-[#FF6900] text-[#F45100] hover:text-white border border-[#FF6900]/30 text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Register Voter</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div className="h-40 relative flex items-center justify-center">
              {participationChartData.length === 0 ? (
                <p className="text-xs text-[#64748B]">No voter turnout recorded yet.</p>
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
                        innerRadius={44}
                        outerRadius={64}
                        paddingAngle={3}
                        stroke="none"
                      >
                        {participationChartData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-lg font-black text-[#101B38] tabular-nums">
                      {systemStats.turnoutPercentage}%
                    </span>
                    <span className="text-[10px] font-bold text-[#F45100] uppercase">Turnout</span>
                  </div>
                </>
              )}
            </div>

            <div className="space-y-2 text-xs">
              <div className="p-2.5 rounded-xl bg-[#FFF6EE] border border-[#FF6900]/20 flex items-center justify-between">
                <span className="font-semibold text-[#101B38]">Ballots Cast</span>
                <span className="font-mono font-bold text-[#F45100] tabular-nums">
                  {totalCastNum.toLocaleString()}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F8FAFD] border border-[#E2E8F5] flex items-center justify-between">
                <span className="font-semibold text-[#101B38]">Yet to Vote</span>
                <span className="font-mono font-bold text-[#101B38] tabular-nums">
                  {notVotedNum.toLocaleString()}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F8FAFD] border border-[#E2E8F5] flex items-center justify-between">
                <span className="font-semibold text-[#101B38]">Active Offices</span>
                <span className="font-mono font-bold text-[#101B38] tabular-nums">
                  {positions.length}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* VIEW ALL TASKS MODAL */}
      {showAllTasksModal && (
        <AdminModalFrame
          onClose={() => setShowAllTasksModal(false)}
          title="Smart Task Centre — All Operational Tasks"
          subtitle={`${pendingTasks.length} pending · ${completedTasks.length} completed · Connected to live G-VOX records`}
          icon={<CheckCircle2 className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="4xl"
          bodyClassName="p-5 space-y-3"
          footer={
            <div className="w-full flex items-center justify-end">
              <button
                type="button"
                onClick={() => setShowAllTasksModal(false)}
                className="px-4 py-2 rounded-xl border border-[#CBD5E1] bg-white text-xs font-bold text-[#101B38] hover:bg-[#F5F7FC] cursor-pointer"
              >
                Close
              </button>
            </div>
          }
        >
          {commandTasks.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#5B6783]">
              No active or historical tasks detected right now.
            </div>
          ) : (
            <div className="divide-y divide-[#EEF2FA] border border-[#E2E8F5] rounded-xl overflow-hidden bg-white">
              {commandTasks.map((task) => (
                <div
                  key={task.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFD]"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {renderTaskIcon(task)}
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-[#101B38]">{task.title}</span>
                        {renderPriorityBadge(task)}
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            task.status === 'completed'
                              ? 'bg-[#EAFBF0] text-[#15803D]'
                              : 'bg-[#FFF2E5] text-[#C2510A]'
                          }`}
                        >
                          {task.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#43506C]">{task.description}</p>
                      <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#64748B]">
                        <span>Election: <strong className="text-[#101B38]">{task.electionTitle}</strong></span>
                        <span>Assigned: <strong className="text-[#101B38]">{task.assignedTo}</strong></span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="w-3 h-3 text-[#FF6900]" />
                          {formatWat12hDateTime(task.createdAt, { shortMonth: true })}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowAllTasksModal(false);
                      onNavigateTab(task.targetTab as AdminSubTab);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#FF6900] to-[#F45100] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <span>{task.status === 'completed' ? 'Inspect' : 'Take Action'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </AdminModalFrame>
      )}
    </div>
  );
};
