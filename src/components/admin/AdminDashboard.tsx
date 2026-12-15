import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useVoting } from '../../context/VotingContext';
import { VoterMasterDirectory } from '../voter/VoterMasterDirectory';
import { formatNigerianPhone, isValidNigerianPhone } from '../../utils/phoneUtils';
import { fetchCandidateDetails } from '../../services/candidateService';
import { validateCandidateRegistration } from '../../utils/candidateValidation';
import {
  Settings,
  Users,
  UserCheck,
  Calendar,
  Clock,
  Plus,
  Trash2,
  Edit2,
  Lock,
  Unlock,
  ShieldCheck,
  Award,
  AlertCircle,
  FileText,
  Building,
  CheckCircle2,
  Download,
  FileDown,
  UserX,
  Power,
  FileSpreadsheet,
  MessageSquare,
  Search,
  Printer,
  RefreshCw,
  RotateCcw,
  AlertTriangle,
  Eye,
  EyeOff,
  Key,
  Phone,
  Mail,
  Building2,
  UserPlus,
  UserCog,
  Copy,
  Check,
  Sparkles,
  Upload,
  Camera,
  Image,
  Sun,
  Sliders,
  LayoutDashboard,
  Database,
  Server,
  Cloud,
  X,
  Fingerprint,
  ScanFace,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Table2,
  ToggleRight,
  KeyRound,
  ClipboardCheck,
  Calculator,
  Ticket,
  ArrowLeft,
  BadgeCheck,
  CalendarCheck2,
  Radio,
  Send,
  User,
  Vote,
  ShieldAlert,
} from 'lucide-react';
import {
  Admin,
  Staff,
  Candidate,
  Position,
  Voter,
  Election,
  VotingAuthMode,
  ElectionDeletionPreview,
  ElectionDeletionResult,
  CandidateAutomationAuditReport,
} from '../../types';
import { WinnerCertificateModal, CandidateWinnerData } from './WinnerCertificateModal';
import { PositionResultSheetModal } from './PositionResultSheetModal';
import { ResultSheetSignatoryModal } from './ResultSheetSignatoryModal';
import { CertificateSignatoryModal } from './CertificateSignatoryModal';
import { CandidatesRegisterModal } from './CandidatesRegisterModal';
import { BackupElectionModal } from './BackupElectionModal';
import { PinSlipCard } from '../staff/PinSlipCard';
import { VoterRegistrationModal } from '../voter/VoterRegistrationModal';
import { ProfessionalCameraCapture } from '../camera/ProfessionalCameraCapture';
import { stopAllGlobalMediaStreams } from '../../utils/hardwareDetection';
import { ContextualFeedbackBadge, FeedbackState } from '../common/ContextualFeedbackBadge';
import { CheckoutsManager } from './CheckoutsManager';
import { AdminSidebar, AdminSubTab } from './AdminSidebar';
import { AdminHeader } from './AdminHeader';
import { AdminOverviewAnalytics } from './AdminOverviewAnalytics';
import { ActionRequiredNotification } from './ActionRequiredNotification';
import {
  AdminCommandMetrics,
  AdminCommandSummaryResponse,
  AdminCommandTask,
  AdminSystemStatusInfo,
} from './commandTypes';
import { HeroBannerManager } from './HeroBannerManager';
import { StatusBadge } from './StatusBadge';
import { AdminModalFrame } from './AdminModalFrame';
import { CandidateRegistrationDetailsModal } from './CandidateRegistrationDetailsModal';
import { RegistrationManagementPanel } from './RegistrationManagementPanel';
import { ElectoralTeamLeadsPanel } from './ElectoralTeamLeadsPanel';
import { DelegateApprovalMonitoringPanel } from './DelegateApprovalMonitoringPanel';
import { SmsNotificationCentrePanel } from './SmsNotificationCentrePanel';
import { ElectionCostCalculatorPanel } from './ElectionCostCalculatorPanel';
import { ScratchCardManagementPanel } from './ScratchCardManagementPanel';
import { TeamLeadScratchRequestsPanel } from './TeamLeadScratchRequestsPanel';
import { TeamLeadApprovalCentrePanel } from './TeamLeadApprovalCentrePanel';
import { CredentialManagementPanel } from './CredentialManagementPanel';
import { ElectionReportsCertificateCentre } from './reports/ElectionReportsCertificateCentre';
import {
  SituationRoomAuthModal,
  SituationRoomVerifiedSession,
} from './SituationRoomAuthModal';
import { LiveElectionSituationRoom } from './LiveElectionSituationRoom';
import {
  INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
  VOTING_MODE_OPTIONS,
  buildElectionConfigSummary,
  getExclusiveRegistrationWorkflowConfig,
  getVotingModeMeta,
  isScratchCardMode,
  isScratchCardOnlyMode,
  isScratchCardPhoneMode,
  normalizeCanonicalVotingMode,
} from '../../utils/votingModeUtils';
import { WorkflowPreviewCard } from '../common/InactiveWorkflowBanner';
import { WatDateTimePicker } from '../common/WatDateTimePicker';
import {
  computeElectionScheduleLifecycleClient,
  formatWat12hDateTime,
  formatWat12hTime,
  formatWatLongDate,
  validateElectionScheduleClient,
  watInputToUtcIso,
} from '../../utils/watTime';

interface AdminDashboardProps {
  onViewResults?: () => void;
  onNavigate?: (view: 'dashboard' | 'voter' | 'staff' | 'admin' | 'results') => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onViewResults, onNavigate }) => {
  const {
    authSession,
    election,
    elections,
    hasConfiguredElection,
    createElection,
    updateElection,
    deleteElection,
    fetchDeleteElectionPreview,
    deleteElectionComplete,
    activateElection,
    resetElectionSettings,
    admins,
    registerAdmin,
    updateAdmin,
    toggleAdminStatus,
    deleteAdmin,
    staffList,
    registerStaff,
    updateStaff,
    toggleStaffStatus,
    deleteStaff,
    positions,
    addPosition,
    updatePosition,
    deletePosition,
    candidates,
    addCandidate,
    updateCandidate,
    deleteCandidate,
    completeCandidateVoterRegistration,
    retryCandidateVoterRegistration,
    fetchCandidateAutomationAudit,
    reconcileCandidateAutomation,
    fetchCandidateVoterCard,
    systemStats,
    checkouts,
    auditLogs,
    clearAuditLogs,
    votes,
    isVoterRegistrationOpen,
    isWorkClosed,
    toggleWorkClosed,
    voters,
    regenerateVoterPin,
    unlockVoter,
    fetchAuthAuditReport,
    fetchFreshData,
    loginAdmin,
    logout,
    startNewElection,
    allHeroBanners,
    staffRegistrationEnabled,
    notifyCrudFeedback,
  } = useVoting();

  const [activeSubTab, setActiveSubTab] = useState<AdminSubTab>('overview');
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [commandSummary, setCommandSummary] = useState<AdminCommandSummaryResponse | null>(null);
  const [snoozedActions, setSnoozedActions] = useState<Record<string, number>>({});
  const [dismissedActionSigs, setDismissedActionSigs] = useState<Record<string, boolean>>({});
  const [auditPage, setAuditPage] = useState(1);
  const [authReportPage, setAuthReportPage] = useState(1);
  const [pendingScratchRequestsCount, setPendingScratchRequestsCount] = useState(0);
  const [isSituationRoomAuthOpen, setIsSituationRoomAuthOpen] = useState(false);
  const [situationRoomSession, setSituationRoomSession] =
    useState<SituationRoomVerifiedSession | null>(null);
  const [situationRoomReauthReason, setSituationRoomReauthReason] = useState<string | null>(null);

  const currentAdminUser = authSession.user as (Admin & { allowSituationRoom?: boolean }) | null;
  const canOpenSituationRoom =
    authSession.role === 'admin' &&
    Boolean(currentAdminUser) &&
    String(currentAdminUser?.status || 'active').toLowerCase() !== 'disabled' &&
    (String(currentAdminUser?.role || '').toLowerCase() === 'super_admin' ||
      String(currentAdminUser?.role || '').toLowerCase() === 'admin' ||
      Boolean(currentAdminUser?.allowSituationRoom));

  const handleOpenSituationRoom = () => {
    if (!canOpenSituationRoom) {
      notifyCrudFeedback(
        'error',
        'Your administrator account does not have permission to open the Live Election Situation Room.'
      );
      return;
    }
    setSituationRoomReauthReason(null);
    setIsSituationRoomAuthOpen(true);
  };

  useEffect(() => {
    let active = true;
    const fetchPendingScratchCount = async () => {
      if (!authSession.token) return;
      try {
        const res = await fetch('/api/admin/team-lead-scratch-requests', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${authSession.token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (active && res.ok && data.success) {
          setPendingScratchRequestsCount(Number(data.pendingRequestsCount || 0));
        }
      } catch {
        // Non-blocking badge refresh
      }
    };
    void fetchPendingScratchCount();
    const handleScratchSse = () => {
      void fetchPendingScratchCount();
    };
    window.addEventListener('gvox_scratch_cards_sse', handleScratchSse);
    return () => {
      active = false;
      window.removeEventListener('gvox_scratch_cards_sse', handleScratchSse);
    };
  }, [authSession.token, activeSubTab]);

  const fetchCommandSummary = useCallback(async () => {
    if (!authSession.token || authSession.role !== 'admin') return;
    try {
      const res = await fetch('/api/admin/command-summary', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authSession.token}` },
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as AdminCommandSummaryResponse | null;
      if (data && data.success) {
        setCommandSummary(data);
      }
    } catch {
      // Preserve existing fallback metrics silently
    }
  }, [authSession.token, authSession.role]);

  useEffect(() => {
    void fetchCommandSummary();
  }, [
    fetchCommandSummary,
    activeSubTab,
    voters.length,
    candidates.length,
    positions.length,
    votes.length,
    pendingScratchRequestsCount,
    election?.id,
    election?.status,
    election?.votingAuthMode,
  ]);

  useEffect(() => {
    const onScratchOrVoteRefresh = () => {
      void fetchCommandSummary();
    };
    window.addEventListener('gvox_scratch_cards_sse', onScratchOrVoteRefresh);
    return () => {
      window.removeEventListener('gvox_scratch_cards_sse', onScratchOrVoteRefresh);
    };
  }, [fetchCommandSummary]);

  // Restore per-election snoozed / dismissed notifications from sessionStorage
  useEffect(() => {
    const eid = String(election?.id || election?._id || 'default');
    try {
      const raw = sessionStorage.getItem(`gvox_action_notif_${eid}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        setSnoozedActions(parsed?.snoozed && typeof parsed.snoozed === 'object' ? parsed.snoozed : {});
        setDismissedActionSigs(parsed?.dismissed && typeof parsed.dismissed === 'object' ? parsed.dismissed : {});
      } else {
        setSnoozedActions({});
        setDismissedActionSigs({});
      }
    } catch {
      setSnoozedActions({});
      setDismissedActionSigs({});
    }
  }, [election?.id, election?._id]);

  const persistNotifPrefs = useCallback(
    (nextSnoozed: Record<string, number>, nextDismissed: Record<string, boolean>) => {
      const eid = String(election?.id || election?._id || 'default');
      try {
        sessionStorage.setItem(
          `gvox_action_notif_${eid}`,
          JSON.stringify({ snoozed: nextSnoozed, dismissed: nextDismissed })
        );
      } catch {
        // Ignore storage quota errors
      }
    },
    [election?.id, election?._id]
  );

  const resolvedCommandMetrics: AdminCommandMetrics = useMemo(() => {
    if (commandSummary?.metrics) {
      return commandSummary.metrics;
    }
    const pendingSelfReg = voters.filter(
      (v) => v && String(v.status || '').toLowerCase() === 'pending_approval'
    ).length;
    const pendingCands = candidates.filter((c) => {
      if (!c) return false;
      const st = String(c.status || '').toLowerCase();
      return st === 'pending' || st === 'pending_approval';
    }).length;
    const smsPending = isScratchCardOnlyMode(election?.votingAuthMode)
      ? 0
      : voters.filter((v) => {
          if (!v) return false;
          const st = String(v.status || '').toLowerCase();
          if (st === 'disabled' || st === 'pending_approval') return false;
          const smsSt = String(v.registrationSmsStatus || '').toLowerCase();
          return !smsSt || smsSt === 'pending' || smsSt === 'failed';
        }).length;
    const activeVotersCount = voters.filter((v) => v && v.status !== 'disabled' && v.status !== 'pending_approval').length;
    return {
      pendingVoterApprovals: pendingSelfReg,
      pendingSelfRegVotersCount: pendingSelfReg,
      pendingDelegateRowsCount: 0,
      pendingCandidateApprovals: pendingCands,
      voterCodesAwaitingSms: smsPending,
      pendingScratchRequestsCount,
      certificatesPendingIssuance: 0,
      totalVoters: voters.length,
      totalCandidates: candidates.length,
      totalPositions: positions.length,
      totalVotes: votes.length,
      registrationCompletionPercent:
        voters.length > 0 ? Math.round((activeVotersCount / voters.length) * 100) : 0,
    };
  }, [
    commandSummary,
    voters,
    candidates,
    positions.length,
    votes.length,
    pendingScratchRequestsCount,
    election?.votingAuthMode,
  ]);

  const resolvedCommandTasks: AdminCommandTask[] = useMemo(() => {
    if (commandSummary?.tasks) {
      return commandSummary.tasks;
    }
    return [];
  }, [commandSummary]);

  const resolvedSystemStatus: AdminSystemStatusInfo | null = commandSummary?.systemStatus || null;

  const activeActionNotificationTask: AdminCommandTask | null = useMemo(() => {
    const now = Date.now();
    const pendingList = resolvedCommandTasks.filter((t) => {
      if (t.status !== 'pending' || t.count <= 0) return false;
      const sig = `${t.id}:${t.count}`;
      if (dismissedActionSigs[sig]) return false;
      const snoozeUntil = snoozedActions[sig];
      if (snoozeUntil && now < snoozeUntil) return false;
      return true;
    });
    if (pendingList.length === 0) return null;
    const highPriority = pendingList.find((t) => t.priority === 'High');
    return highPriority || pendingList[0];
  }, [resolvedCommandTasks, dismissedActionSigs, snoozedActions]);

  const handleRemindLaterTask = useCallback(
    (task: AdminCommandTask) => {
      const sig = `${task.id}:${task.count}`;
      const nextSnoozed = { ...snoozedActions, [sig]: Date.now() + 15 * 60 * 1000 };
      setSnoozedActions(nextSnoozed);
      persistNotifPrefs(nextSnoozed, dismissedActionSigs);
    },
    [snoozedActions, dismissedActionSigs, persistNotifPrefs]
  );

  const handleDismissActionTask = useCallback(
    (task: AdminCommandTask) => {
      const sig = `${task.id}:${task.count}`;
      const nextDismissed = { ...dismissedActionSigs, [sig]: true };
      setDismissedActionSigs(nextDismissed);
      persistNotifPrefs(snoozedActions, nextDismissed);
    },
    [snoozedActions, dismissedActionSigs, persistNotifPrefs]
  );

  useEffect(() => {
    const handleAdminNav = (ev: Event) => {
      const customEv = ev as CustomEvent<{ tab?: AdminSubTab }>;
      if (customEv.detail?.tab) {
        setActiveSubTab(customEv.detail.tab);
      }
    };
    const handleOpenDrawer = () => {
      setIsMobileSidebarOpen(true);
    };
    window.addEventListener('gvox-admin-nav', handleAdminNav);
    window.addEventListener('gvox-open-admin-drawer', handleOpenDrawer);
    return () => {
      window.removeEventListener('gvox-admin-nav', handleAdminNav);
      window.removeEventListener('gvox-open-admin-drawer', handleOpenDrawer);
    };
  }, []);

  // Results Tab States
  const [resultsSearchTerm, setResultsSearchTerm] = useState('');
  const [resultsPositionFilter, setResultsPositionFilter] = useState('all');
  const [resultsStatusFilter, setResultsStatusFilter] = useState<'all' | 'unopposed' | 'winners' | 'voted' | 'zero'>('all');



  // Admin Form State (Signup for Admin)
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminDepartment, setAdminDepartment] = useState('');
  const [adminRole, setAdminRole] = useState<'admin' | 'super_admin'>('admin');
  const [adminAvatarUrl, setAdminAvatarUrl] = useState('');
  const [adminSearchTerm, setAdminSearchTerm] = useState('');
  const [adminFormError, setAdminFormError] = useState<string | null>(null);
  const [adminFormSuccess, setAdminFormSuccess] = useState<string | null>(null);
  const [showPasswordMap, setShowPasswordMap] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showAdminVoterRegisterModal, setShowAdminVoterRegisterModal] = useState<boolean>(false);

  const toggleShowPassword = (id: string) => {
    setShowPasswordMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSignupAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminFormError(null);
    setAdminFormSuccess(null);

    if (!adminName.trim() || !adminEmail.trim()) {
      setAdminFormError('Administrator Name and Email Address are required.');
      return;
    }

    const cleanEmail = adminEmail.trim().toLowerCase();
    const cleanUsername = (adminUsername.trim() || adminEmail.trim().split('@')[0]).toLowerCase();

    // 1. Check whether email already exists in admin table
    const duplicateInAdmin = admins.some((a) => a.email && a.email.trim().toLowerCase() === cleanEmail);
    if (duplicateInAdmin) {
      setAdminFormError('This email address is already registered to an administrator account.');
      return;
    }

    // 2. Check whether email already exists in staff table (Cross-system validation)
    const duplicateInStaff = staffList.some((s) => s.email && s.email.trim().toLowerCase() === cleanEmail);
    if (duplicateInStaff) {
      setAdminFormError('This email address is already in use within the system and cannot be registered again.');
      return;
    }

    // Check for duplicate username
    const duplicateUsername = admins.some(
      (a) => a.username && a.username.trim().toLowerCase() === cleanUsername
    );
    if (duplicateUsername) {
      setAdminFormError(`Duplicate Conflict: Username "@${cleanUsername}" is already assigned to another administrator. Please choose a different username.`);
      return;
    }

    if (adminPhone.trim() && !isValidNigerianPhone(adminPhone)) {
      setAdminFormError('Please enter a valid 11-digit Nigerian phone number (e.g. 08012345678 or +2348012345678).');
      return;
    }

    try {
      await registerAdmin({
        name: adminName.trim(),
        email: adminEmail.trim(),
        username: adminUsername.trim() || adminEmail.trim().split('@')[0],
        password: adminPassword.trim() || 'admin123',
        phone: adminPhone.trim() ? formatNigerianPhone(adminPhone) : 'N/A',
        department: adminDepartment.trim() || 'Electoral Commission Board',
        role: adminRole,
        avatarUrl: adminAvatarUrl.trim() || undefined,
      });

      setAdminFormSuccess('Account created successfully.');
      setAdminName('');
      setAdminEmail('');
      setAdminUsername('');
      setAdminPassword('');
      setAdminPhone('');
      setAdminDepartment('');
      setAdminRole('admin');
      setAdminAvatarUrl('');
    } catch (err: any) {
      setAdminFormError(err.message || 'Failed to create administrator account.');
    }
  };

  // Admin Account Management Modals & Status Filter
  const [adminStatusFilter, setAdminStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [viewingAdminModal, setViewingAdminModal] = useState<Admin | null>(null);
  const [editingAdminModal, setEditingAdminModal] = useState<Admin | null>(null);
  const [deletingAdminModal, setDeletingAdminModal] = useState<Admin | null>(null);

  // Edit Admin Form State
  const [editAdminName, setEditAdminName] = useState('');
  const [editAdminEmail, setEditAdminEmail] = useState('');
  const [editAdminUsername, setEditAdminUsername] = useState('');
  const [editAdminPassword, setEditAdminPassword] = useState('');
  const [editAdminPhone, setEditAdminPhone] = useState('');
  const [editAdminDepartment, setEditAdminDepartment] = useState('');
  const [editAdminRole, setEditAdminRole] = useState<'admin' | 'super_admin'>('admin');
  const [editAdminStatus, setEditAdminStatus] = useState<'active' | 'disabled'>('active');
  const [editAdminAvatarUrl, setEditAdminAvatarUrl] = useState('');
  const [editAdminError, setEditAdminError] = useState<string | null>(null);
  const [editAdminSuccess, setEditAdminSuccess] = useState<string | null>(null);
  const [isUpdatingAdmin, setIsUpdatingAdmin] = useState(false);

  const openEditAdminModal = (adm: Admin) => {
    setEditingAdminModal(adm);
    setEditAdminName(adm.name);
    setEditAdminEmail(adm.email);
    setEditAdminUsername(adm.username || adm.email.split('@')[0]);
    setEditAdminPassword(adm.password || 'admin123');
    setEditAdminPhone(adm.phone || '');
    setEditAdminDepartment(adm.department || 'Electoral Commission');
    setEditAdminRole(adm.role);
    setEditAdminStatus(adm.status || 'active');
    setEditAdminAvatarUrl(adm.avatarUrl || '');
    setEditAdminError(null);
    setEditAdminSuccess(null);
  };

  const handleUpdateAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdminModal) return;
    setEditAdminError(null);
    setEditAdminSuccess(null);

    if (!editAdminName.trim() || !editAdminEmail.trim()) {
      setEditAdminError('Administrator Name and Email Address are required.');
      return;
    }

    const cleanEmail = editAdminEmail.trim().toLowerCase();
    const cleanUsername = (editAdminUsername.trim() || cleanEmail.split('@')[0]).toLowerCase();

    // 1. Check whether email already exists in other admin accounts
    const dupEmailAdmin = admins.some(
      (a) => a.id !== editingAdminModal.id && a.email && a.email.trim().toLowerCase() === cleanEmail
    );
    if (dupEmailAdmin) {
      setEditAdminError('This email address is already registered to an administrator account.');
      return;
    }

    // 2. Check whether email already exists in staff table (Cross-system validation)
    const dupEmailStaff = staffList.some(
      (s) => s.email && s.email.trim().toLowerCase() === cleanEmail
    );
    if (dupEmailStaff) {
      setEditAdminError('This email address is already in use within the system and cannot be registered again.');
      return;
    }

    // Duplicate username check
    const dupUsername = admins.some(
      (a) => a.id !== editingAdminModal.id && a.username && a.username.trim().toLowerCase() === cleanUsername
    );
    if (dupUsername) {
      setEditAdminError(`Conflict: Username "@${cleanUsername}" is already assigned to another administrator.`);
      return;
    }

    // Protection check for super_admin
    if (editingAdminModal.role === 'super_admin') {
      const activeSuperAdmins = admins.filter(
        (a) => a.role === 'super_admin' && a.status !== 'disabled'
      );
      if (
        activeSuperAdmins.length <= 1 &&
        activeSuperAdmins.some((a) => a.id === editingAdminModal.id)
      ) {
        if (editAdminStatus === 'disabled') {
          setEditAdminError('Action Blocked: Cannot disable the last remaining active Super Administrator account.');
          return;
        }
        if (editAdminRole === 'admin') {
          setEditAdminError('Action Blocked: Cannot demote the last remaining active Super Administrator account.');
          return;
        }
      }
    }

    if (editAdminPhone.trim() && !isValidNigerianPhone(editAdminPhone)) {
      setEditAdminError('Please enter a valid 11-digit Nigerian phone number (e.g. 08012345678 or +2348012345678).');
      return;
    }

    try {
      setIsUpdatingAdmin(true);
      await updateAdmin(editingAdminModal.id, {
        name: editAdminName.trim(),
        email: editAdminEmail.trim(),
        username: cleanUsername,
        password: editAdminPassword.trim() || 'admin123',
        phone: editAdminPhone.trim() ? formatNigerianPhone(editAdminPhone) : 'N/A',
        department: editAdminDepartment.trim() || 'Electoral Commission Board',
        role: editAdminRole,
        status: editAdminStatus,
        avatarUrl: editAdminAvatarUrl.trim(),
      });

      setIsUpdatingAdmin(false);
      setEditingAdminModal(null);
      setEditAdminSuccess(null);
    } catch (err: any) {
      setIsUpdatingAdmin(false);
      setEditAdminError(err.message || 'Failed to update administrator account profile.');
    }
  };

  const handleToggleAdminStatus = async (adm: Admin) => {
    const isCurrentlyDisabled = adm.status === 'disabled';
    const nextStatus: 'active' | 'disabled' = isCurrentlyDisabled ? 'active' : 'disabled';

    if (!isCurrentlyDisabled && adm.role === 'super_admin') {
      const activeSuperAdmins = admins.filter(
        (a) => a.role === 'super_admin' && a.status !== 'disabled'
      );
      if (activeSuperAdmins.length <= 1 && activeSuperAdmins.some((a) => a.id === adm.id)) {
        alert('Action Blocked: Cannot disable the last remaining active Super Administrator account. At least one active Super Admin is required.');
        return;
      }
    }

    try {
      await toggleAdminStatus(adm.id, nextStatus);
    } catch (err: any) {
      alert(`Failed to update administrator account status: ${err.message}`);
    }
  };

  const handleDeleteAdminConfirm = async () => {
    if (!deletingAdminModal) return;

    if (deletingAdminModal.role === 'super_admin') {
      const activeSuperAdmins = admins.filter(
        (a) => a.role === 'super_admin' && a.status !== 'disabled'
      );
      if (activeSuperAdmins.length <= 1 && activeSuperAdmins.some((a) => a.id === deletingAdminModal.id)) {
        alert('Action Blocked: Cannot delete the last remaining active Super Administrator account.');
        setDeletingAdminModal(null);
        return;
      }
    }

    try {
      await deleteAdmin(deletingAdminModal.id);
      setDeletingAdminModal(null);
    } catch (err: any) {
      alert(`Failed to delete administrator account: ${err.message}`);
    }
  };

  const filteredAdmins = admins.filter((a) => {
    if (!a) return false;
    const term = adminSearchTerm.toLowerCase();
    const nameStr = (a.name || '').toLowerCase();
    const emailStr = (a.email || '').toLowerCase();
    const matchesSearch =
      nameStr.includes(term) ||
      emailStr.includes(term) ||
      (a.username && a.username.toLowerCase().includes(term)) ||
      (a.department && a.department.toLowerCase().includes(term)) ||
      (a.phone && a.phone.includes(term));

    const matchesStatus =
      adminStatusFilter === 'all' ||
      (adminStatusFilter === 'active' && a.status !== 'disabled') ||
      (adminStatusFilter === 'disabled' && a.status === 'disabled');

    return matchesSearch && matchesStatus;
  });

  // Voter Directory Search & Filter
  const [voterSearchTerm, setVoterSearchTerm] = useState('');
  const [voterStatusFilter, setVoterStatusFilter] = useState<'all' | 'voted' | 'unvoted'>('all');
  const [activePinSlip, setActivePinSlip] = useState<{ voter: Voter; plainPin: string } | null>(null);

  // Election Schedule Form State
  const [electionTitle, setElectionTitle] = useState(election.title);
  const [orgName, setOrgName] = useState(election.organization);
  const [electionType, setElectionType] = useState(election.electionType || '');
  const [electionDescription, setElectionDescription] = useState(election.description || '');
  const [logoUrl, setLogoUrl] = useState(election.logoUrl || '');
  const [heroImageUrl, setHeroImageUrl] = useState(election.heroImageUrl || election.imageUrl || '/voting_people_background.jpg');
  const [heroImageBrightness, setHeroImageBrightness] = useState<number>(election.heroImageBrightness ?? 130);
  const [heroImageOpacity, setHeroImageOpacity] = useState<number>(election.heroImageOpacity ?? 45);
  const [themeColor, setThemeColor] = useState(election.themeColor || '#F36B14');
  const [ballotInstructions, setBallotInstructions] = useState(
    election.ballotInstructions || 'Select one candidate for each position on your ballot. Double check your choices before final submission.'
  );
  const [allowPublicResults, setAllowPublicResults] = useState(election.allowPublicResults ?? true);
  const [showResultsAfterCloseOnly, setShowResultsAfterCloseOnly] = useState(election.showResultsAfterCloseOnly ?? false);
  const [allowLiveSituationRoomResults, setAllowLiveSituationRoomResults] = useState(
    election.allowLiveSituationRoomResults ?? true
  );
  const [enforceOnePersonOneVote, setEnforceOnePersonOneVote] = useState(election.enforceOnePersonOneVote ?? true);
  const [enablePinVerification, setEnablePinVerification] = useState(election.enablePinVerification ?? true);
  const [maxLoginAttempts, setMaxLoginAttempts] = useState(election.maxLoginAttempts ?? 3);

  // Auth Audit Report States
  const [auditViewMode, setAuditViewMode] = useState<'general' | 'auth_report'>('general');
  const [authReportFilterMethod, setAuthReportFilterMethod] = useState<'all' | 'face' | 'fingerprint' | 'pin'>('all');
  const [authReportFilterResult, setAuthReportFilterResult] = useState<'all' | 'success' | 'failed' | 'locked'>('all');
  const [authReportSummary, setAuthReportSummary] = useState<any>(null);
  const [authReportRecords, setAuthReportRecords] = useState<any[]>([]);
  const [isLoadingAuthReport, setIsLoadingAuthReport] = useState(false);
  const [unlockingVoterId, setUnlockingVoterId] = useState<string | null>(null);
  const [unlockFeedback, setUnlockFeedback] = useState<{ id: string; success: boolean; message: string } | null>(null);

  const [restrictVoterLogin, setRestrictVoterLogin] = useState(election.restrictVoterLogin ?? true);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);
  const [isResettingSettings, setIsResettingSettings] = useState(false);
  const [settingsPanelTab, setSettingsPanelTab] = useState<'all' | 'identity' | 'schedule' | 'security' | 'results'>('all');


  // Contextual Feedback State for Election Schedule & Global Settings module
  const [fieldFeedback, setFieldFeedback] = useState<Record<string, FeedbackState>>({});
  const feedbackTimersRef = React.useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const setContextualFeedback = (
    key: string,
    type: 'success' | 'error' | 'loading',
    message: string,
    duration = 4500
  ) => {
    if (feedbackTimersRef.current[key]) {
      clearTimeout(feedbackTimersRef.current[key]);
      delete feedbackTimersRef.current[key];
    }

    setFieldFeedback((prev) => ({
      ...prev,
      [key]: { type, message, timestamp: Date.now() },
    }));

    if (type !== 'loading') {
      feedbackTimersRef.current[key] = setTimeout(() => {
        setFieldFeedback((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        delete feedbackTimersRef.current[key];
      }, duration);
    }
  };

  useEffect(() => {
    return () => {
      const timers = feedbackTimersRef.current;
      for (const key in timers) {
        if (Object.prototype.hasOwnProperty.call(timers, key)) {
          const timer = timers[key];
          if (timer) {
            clearTimeout(timer);
          }
        }
      }
    };
  }, []);
  const [startDate, setStartDate] = useState(election?.startDate || new Date().toISOString());
  const [endDate, setEndDate] = useState(election?.endDate || new Date(Date.now() + 86400000 * 7).toISOString());
  const [voterRegStartDate, setVoterRegStartDate] = useState(
    election?.voterRegistrationStartDate || new Date().toISOString()
  );
  const [voterRegEndDate, setVoterRegEndDate] = useState(
    election?.voterRegistrationEndDate || new Date(Date.now() + 86400000 * 5).toISOString()
  );
  const [voterRegistrationProcess, setVoterRegistrationProcess] = useState<'with_biometrics' | 'without_biometrics'>(
    election?.voterRegistrationProcess || 'with_biometrics'
  );
  const [votingAuthMode, setVotingAuthMode] = useState<VotingAuthMode>(
    election?.votingAuthMode || 'registered_voters'
  );
  const [electionStatus, setElectionStatus] = useState(election?.status || 'active');

  // Multi-Election / Single Active Election CRUD State
  const [selectedElectionId, setSelectedElectionId] = useState<string | null>(election._id || election.id || null);
  const [showCreateElectionModal, setShowCreateElectionModal] = useState(false);
  const [isCreatingElection, setIsCreatingElection] = useState(false);
  const [showSingleElectionRuleModal, setShowSingleElectionRuleModal] = useState(false);
  const [showDeleteElectionModal, setShowDeleteElectionModal] = useState(false);
  const [electionToDelete, setElectionToDelete] = useState<Election | null>(null);
  const [isDeletingElection, setIsDeletingElection] = useState(false);
  const [deletePreviewData, setDeletePreviewData] = useState<ElectionDeletionPreview | null>(null);
  const [isLoadingDeletePreview, setIsLoadingDeletePreview] = useState(false);
  const [deleteConfirmChecked, setDeleteConfirmChecked] = useState(false);
  const [deleteConfirmTitle, setDeleteConfirmTitle] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleteModalError, setDeleteModalError] = useState<string | null>(null);
  const [deletionCompletionSummary, setDeletionCompletionSummary] = useState<ElectionDeletionResult | null>(null);
  const [isActivatingElection, setIsActivatingElection] = useState<string | null>(null);

  // Election Management Configure Schedule state
  const [mgmtRegStartDate, setMgmtRegStartDate] = useState(election?.voterRegistrationStartDate || '');
  const [mgmtRegEndDate, setMgmtRegEndDate] = useState(election?.voterRegistrationEndDate || '');
  const [mgmtStartDate, setMgmtStartDate] = useState(election?.startDate || '');
  const [mgmtEndDate, setMgmtEndDate] = useState(election?.endDate || '');
  const [mgmtStatus, setMgmtStatus] = useState<Election['status']>(election?.status || 'draft');
  const [isSavingMgmtSchedule, setIsSavingMgmtSchedule] = useState(false);
  const [mgmtScheduleError, setMgmtScheduleError] = useState<string | null>(null);
  const [mgmtScheduleSuccess, setMgmtScheduleSuccess] = useState<string | null>(null);
  const scheduleConfigRef = React.useRef<HTMLDivElement | null>(null);

  // New Election Creation Form State (Dates strictly empty by default — configure now or later)
  const [newElecTitle, setNewElecTitle] = useState('');
  const [newElecOrg, setNewElecOrg] = useState('');
  const [newElecType, setNewElecType] = useState('');
  const [newElecDesc, setNewElecDesc] = useState('');
  const [newElecStartDate, setNewElecStartDate] = useState('');
  const [newElecEndDate, setNewElecEndDate] = useState('');
  const [newElecRegStartDate, setNewElecRegStartDate] = useState('');
  const [newElecRegEndDate, setNewElecRegEndDate] = useState('');
  const [newElecStatus, setNewElecStatus] = useState<'draft' | 'active' | 'upcoming' | 'paused' | 'closed'>('upcoming');
  const [newElecBallotInst, setNewElecBallotInst] = useState('Select one candidate for each position on your ballot. Double check your choices before final submission.');
  const [newElecTheme, setNewElecTheme] = useState('#F36B14');
  const [newElecLogo, setNewElecLogo] = useState('');
  const [newElecHeroImg, setNewElecHeroImg] = useState('/voting_people_background.jpg');
  const [newElecHeroBrightness, setNewElecHeroBrightness] = useState<number>(130);
  const [newElecHeroOpacity, setNewElecHeroOpacity] = useState<number>(45);
  const [newElecEnforceOnePerson, setNewElecEnforceOnePerson] = useState(true);
  const [newElecRequireBiometric, setNewElecRequireBiometric] = useState(false);
  const [newElecVoterRegProcess, setNewElecVoterRegProcess] = useState<'with_biometrics' | 'without_biometrics'>('with_biometrics');
  const [newElecVotingAuthMode, setNewElecVotingAuthMode] = useState<VotingAuthMode>(() =>
    normalizeCanonicalVotingMode(election?.votingAuthMode || 'registered_voters')
  );
  const [stagedCycleVotingAuthMode, setStagedCycleVotingAuthMode] = useState<VotingAuthMode | null>(null);
  const [newElecRestrictLogin, setNewElecRestrictLogin] = useState(true);
  const [newElecAllowPublicRes, setNewElecAllowPublicRes] = useState(true);
  const [newElecShowResCloseOnly, setNewElecShowResCloseOnly] = useState(false);

  // Keep selectedElectionId aligned whenever the active election record changes
  useEffect(() => {
    const activeId = election?._id || election?.id || null;
    if (activeId) {
      setSelectedElectionId(activeId);
      setStagedCycleVotingAuthMode(null);
    } else {
      setSelectedElectionId(null);
    }
    if (hasConfiguredElection) {
      setDeletionCompletionSummary(null);
    }
  }, [election?._id, election?.id, hasConfiguredElection]);

  // Sync state automatically when global election settings change
  useEffect(() => {
    if (election) {
      setElectionTitle(election.title);
      setOrgName(election.organization);
      setElectionType(election.electionType || '');
      setElectionDescription(election.description || '');
      setLogoUrl(election.logoUrl || '');
      setHeroImageUrl(election.heroImageUrl || election.imageUrl || '/voting_people_background.jpg');
      setHeroImageBrightness(election.heroImageBrightness ?? 130);
      setHeroImageOpacity(election.heroImageOpacity ?? 45);
      setThemeColor(election.themeColor || '#F36B14');
      setBallotInstructions(
        election.ballotInstructions || 'Select one candidate for each position on your ballot. Double check your choices before final submission.'
      );
      setAllowPublicResults(election.allowPublicResults ?? true);
      setShowResultsAfterCloseOnly(election.showResultsAfterCloseOnly ?? false);
      setAllowLiveSituationRoomResults(election.allowLiveSituationRoomResults ?? true);
      setEnforceOnePersonOneVote(election.enforceOnePersonOneVote ?? true);
      setEnablePinVerification(election.enablePinVerification ?? true);
      setMaxLoginAttempts(election.maxLoginAttempts ?? 3);
      setRestrictVoterLogin(election.restrictVoterLogin ?? true);
      setStartDate(election?.startDate || '');
      setEndDate(election?.endDate || '');
      if (election?.voterRegistrationStartDate) {
        setVoterRegStartDate(election.voterRegistrationStartDate);
      } else {
        setVoterRegStartDate('');
      }
      if (election?.voterRegistrationEndDate) {
        setVoterRegEndDate(election.voterRegistrationEndDate);
      } else {
        setVoterRegEndDate('');
      }
      if (election?.voterRegistrationProcess) {
        setVoterRegistrationProcess(election.voterRegistrationProcess);
      }
      setVotingAuthMode(election?.votingAuthMode || 'registered_voters');
      setNewElecVotingAuthMode(normalizeCanonicalVotingMode(election?.votingAuthMode || 'registered_voters'));
      if (election?.status) setElectionStatus(election.status);
      setMgmtRegStartDate(election?.voterRegistrationStartDate || '');
      setMgmtRegEndDate(election?.voterRegistrationEndDate || '');
      setMgmtStartDate(election?.startDate || '');
      setMgmtEndDate(election?.endDate || '');
      setMgmtStatus(election?.status || 'draft');
    }
  }, [
    election.title,
    election.organization,
    election.description,
    election.logoUrl,
    election.heroImageUrl,
    election.imageUrl,
    election.heroImageBrightness,
    election.heroImageOpacity,
    election.themeColor,
    election.ballotInstructions,
    election.allowPublicResults,
    election.showResultsAfterCloseOnly,
    election.allowLiveSituationRoomResults,
    election.enforceOnePersonOneVote,
    election.enablePinVerification,
    election.maxLoginAttempts,
    election.restrictVoterLogin,
    election.startDate,
    election.endDate,
    election.voterRegistrationStartDate,
    election.voterRegistrationEndDate,
    election.voterRegistrationProcess,
    election.votingAuthMode,
    election.electionType,
    election.status,
  ]);

  const [showOverrideModeModal, setShowOverrideModeModal] = useState(false);
  const [overrideTargetMode, setOverrideTargetMode] = useState<VotingAuthMode>('registered_voters');
  const [overrideReason, setOverrideReason] = useState('');
  const [isOverridingMode, setIsOverridingMode] = useState(false);
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [pendingSwitchMode, setPendingSwitchMode] = useState<VotingAuthMode | null>(null);

  const targetElectionRecord =
    elections.find((el) => (el._id || el.id) === selectedElectionId) || election;
  const targetElectionId = targetElectionRecord?._id || targetElectionRecord?.id || '';
  const targetStartMs = targetElectionRecord?.startDate
    ? new Date(targetElectionRecord.startDate).getTime()
    : 0;
  const hasElectionStartedByClock =
    targetElectionRecord?.status === 'active' &&
    (!Number.isFinite(targetStartMs) || targetStartMs <= 0 || Date.now() >= targetStartMs);
  const hasRecordedBallotsForTarget =
    votes.some((v) => v && (!v.electionId || v.electionId === targetElectionId)) ||
    checkouts.some((c) => c && (!c.electionId || c.electionId === targetElectionId));
  const targetElectionVotersCount = voters.filter(
    (v) => v && (!v.electionId || v.electionId === targetElectionId)
  ).length;
  const isVotingModeLocked =
    targetElectionRecord?.status === 'closed' ||
    hasElectionStartedByClock ||
    hasRecordedBallotsForTarget ||
    targetElectionVotersCount > 0;
  const canSuperAdminOverride =
    (authSession.user as Admin)?.role === 'super_admin' &&
    !hasRecordedBallotsForTarget &&
    targetElectionRecord?.status !== 'closed';
  const votingModeLockReason = hasRecordedBallotsForTarget
    ? 'Voting mode is locked because ballots or checkout receipts have already been recorded for this election.'
    : targetElectionRecord?.status === 'closed'
    ? 'Voting mode is locked because this election has already closed.'
    : targetElectionVotersCount > 0
    ? 'Voting mode is locked because voter records already exist for this election. Super Admin may override with an audit reason strictly before any vote is cast.'
    : hasElectionStartedByClock
    ? 'Voting mode is locked because active voting has already commenced. Super Admin may override with an audit reason strictly before any vote is cast.'
    : '';

  const handleConfirmSuperAdminOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideReason.trim() || overrideReason.trim().length < 5) {
      setOverrideError('Please enter an explicit audit reason (minimum 5 characters).');
      return;
    }
    setIsOverridingMode(true);
    setOverrideError(null);
    setSettingsError(null);
    try {
      await updateElection(
        {
          votingAuthMode: overrideTargetMode,
          superAdminOverride: true,
          overrideReason: overrideReason.trim(),
        },
        targetElectionId
      );
      setVotingAuthMode(overrideTargetMode);
      setNewElecVotingAuthMode(normalizeCanonicalVotingMode(overrideTargetMode));
      setStagedCycleVotingAuthMode(null);
      setShowOverrideModeModal(false);
      setOverrideReason('');
      setContextualFeedback(
        'votingAuthMode',
        'success',
        `Super Admin override applied: ${getVotingModeMeta(overrideTargetMode).title}.`
      );
      setSettingsNotice(
        `Super Admin voting method override recorded: ${getVotingModeMeta(overrideTargetMode).title}.`
      );
    } catch (err: any) {
      setOverrideError(err?.message || 'Unable to override election voting method.');
    } finally {
      setIsOverridingMode(false);
    }
  };

  const handleSyncVotingMethodFromCycleModal = async (
    chosenMode: VotingAuthMode
  ): Promise<{ synced: boolean; persistedToActiveElection: boolean; message?: string }> => {
    const canonical = normalizeCanonicalVotingMode(chosenMode);
    const meta = getVotingModeMeta(canonical);
    setNewElecVotingAuthMode(canonical);

    const isSuperAdminCaller = String((authSession.user as Admin)?.role || '').toLowerCase() === 'super_admin';
    if (!isSuperAdminCaller) {
      return {
        synced: false,
        persistedToActiveElection: false,
        message: 'Super Administrator privileges are required to change the election voting method.',
      };
    }

    if (hasRecordedBallotsForTarget || targetElectionRecord?.status === 'closed') {
      setStagedCycleVotingAuthMode(canonical);
      return {
        synced: true,
        persistedToActiveElection: false,
        message: `Selected ${meta.optionLabel}: ${meta.title} for the new election (current election already has recorded ballots or is closed, so it stays locked until you launch).`,
      };
    }

    setStagedCycleVotingAuthMode(null);
    setVotingAuthMode(canonical);

    const currentCanonical = normalizeCanonicalVotingMode(targetElectionRecord?.votingAuthMode);
    if (currentCanonical === canonical) {
      return {
        synced: true,
        persistedToActiveElection: true,
        message: `Synchronized: ${meta.optionLabel} (${meta.title}) is active in Election Schedule, Backgrounds & Global Settings and across the application.`,
      };
    }

    const effectiveTargetId = targetElectionId || election?._id || election?.id;
    const patch: Partial<Election> & { superAdminOverride?: boolean; overrideReason?: string } =
      isVotingModeLocked
        ? {
            votingAuthMode: canonical,
            superAdminOverride: true,
            overrideReason: 'Synchronized from Start New Election (Super Admin Cycle Setup)',
          }
        : {
            votingAuthMode: canonical,
          };

    await updateElection(patch, effectiveTargetId);
    setContextualFeedback(
      'votingAuthMode',
      'success',
      `Synchronized with Start New Election: ${meta.optionLabel}: ${meta.title}.`
    );
    setSettingsNotice(
      `Voting method synchronized across Start New Election and Global Settings: ${meta.optionLabel} (${meta.title}).`
    );
    return {
      synced: true,
      persistedToActiveElection: true,
      message: `Synchronized simultaneously: ${meta.optionLabel} (${meta.title}) is now active in Settings and across the entire application.`,
    };
  };

  // Modals state
  const [selectedWinnerCert, setSelectedWinnerCert] = useState<CandidateWinnerData | null>(null);
  const [signatoryPromptWinnerCert, setSignatoryPromptWinnerCert] = useState<CandidateWinnerData | null>(null);
  const [selectedResultSheetPosition, setSelectedResultSheetPosition] = useState<Position | null>(null);
  const [signatoryPromptPosition, setSignatoryPromptPosition] = useState<Position | null>(null);
  const [customChiefReturningOfficer, setCustomChiefReturningOfficer] = useState('Dr. Arthur Pendelton');
  const [customElectoralSecretary, setCustomElectoralSecretary] = useState('Hon. Beatrice Nwosu');
  const [showCandidatesRegisterModal, setShowCandidatesRegisterModal] = useState(false);

  // Staff Account Management States
  const [staffSearchTerm, setStaffSearchTerm] = useState('');
  const [staffStatusFilter, setStaffStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [viewingStaffModal, setViewingStaffModal] = useState<Staff | null>(null);
  const [editingStaffModal, setEditingStaffModal] = useState<Staff | null>(null);
  const [deletingStaffModal, setDeletingStaffModal] = useState<Staff | null>(null);

  // Edit Staff Form State
  const [editStaffId, setEditStaffId] = useState('');
  const [editStaffName, setEditStaffName] = useState('');
  const [editStaffEmail, setEditStaffEmail] = useState('');
  const [editStaffUsername, setEditStaffUsername] = useState('');
  const [editStaffPassword, setEditStaffPassword] = useState('');
  const [editStaffPhone, setEditStaffPhone] = useState('');
  const [editStaffDepartment, setEditStaffDepartment] = useState('');
  const [editStaffRole, setEditStaffRole] = useState('Electoral Officer');
  const [editStaffStatus, setEditStaffStatus] = useState<'active' | 'disabled'>('active');
  const [editStaffAvatarUrl, setEditStaffAvatarUrl] = useState('');
  const [editStaffError, setEditStaffError] = useState<string | null>(null);
  const [editStaffSuccess, setEditStaffSuccess] = useState<string | null>(null);
  const [isUpdatingStaff, setIsUpdatingStaff] = useState(false);

  // Add Staff Form State
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);
  const [staffIdInput, setStaffIdInput] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffDept, setStaffDept] = useState('Electoral Commission Office');
  const [staffRole, setStaffRole] = useState('Electoral Officer');
  const [staffStatus, setStaffStatus] = useState<'active' | 'disabled'>('active');
  const [staffAvatarUrl, setStaffAvatarUrl] = useState('');
  const [addStaffError, setAddStaffError] = useState<string | null>(null);
  const [addStaffSuccess, setAddStaffSuccess] = useState<string | null>(null);
  const [isRegisteringStaff, setIsRegisteringStaff] = useState(false);

  const generateUniqueStaffId = () => {
    const year = new Date().getFullYear();
    const existingNums = staffList
      .map((s) => {
        const match = s.staffId?.match(/STF-(\d{4})-(\d+)/i) || s.staffId?.match(/STF-(\d+)/i);
        if (match) {
          return parseInt(match[2] || match[1], 10);
        }
        return 0;
      })
      .filter((n) => !isNaN(n));

    const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;
    let finalId = `STF-${year}-${String(nextNum).padStart(4, '0')}`;
    let counter = nextNum;
    while (staffList.some((s) => s.staffId?.toUpperCase() === finalId.toUpperCase())) {
      counter++;
      finalId = `STF-${year}-${String(counter).padStart(4, '0')}`;
    }

    setStaffIdInput(finalId);
    setStaffPassword(finalId);
    return finalId;
  };

  // Audit Logs State & Helpers
  const [auditSearchTerm, setAuditSearchTerm] = useState('');
  const [auditTypeFilter, setAuditTypeFilter] = useState<string>('all');
  const [showClearLogsModal, setShowClearLogsModal] = useState(false);
  const [isClearingLogs, setIsClearingLogs] = useState(false);
  const [clearLogsFeedback, setClearLogsFeedback] = useState<{ type: 'success' | 'error'; message: string; submessage?: string } | null>(null);

  const handleClearAllLogs = async () => {
    // Security check: Only Super Administrator or System Administrator/Admin
    const userRole = (authSession?.user as any)?.role || authSession?.role;
    if (authSession?.role !== 'admin' && userRole !== 'super_admin' && userRole !== 'admin') {
      setClearLogsFeedback({
        type: 'error',
        message: 'Access Denied: Only Super Administrators and System Administrators can clear audit logs.',
      });
      return;
    }

    setIsClearingLogs(true);
    setClearLogsFeedback(null);

    try {
      const result = await clearAuditLogs();
      if (result.success) {
        setClearLogsFeedback({
          type: 'success',
          message: 'All audit logs have been cleared successfully.',
          submessage: 'The audit trail is now empty. All previous security activity records have been permanently removed.',
        });
        setShowClearLogsModal(false);
      } else {
        setClearLogsFeedback({
          type: 'error',
          message: result.message || 'Unable to clear audit logs. Please try again.',
        });
      }
    } catch {
      setClearLogsFeedback({
        type: 'error',
        message: 'Unable to clear audit logs. Please try again.',
      });
    } finally {
      setIsClearingLogs(false);
    }
  };

  const filteredAuditLogs = auditLogs.filter((log) => {
    const matchesSearch =
      log.action.toLowerCase().includes(auditSearchTerm.toLowerCase()) ||
      log.details.toLowerCase().includes(auditSearchTerm.toLowerCase()) ||
      log.actorName.toLowerCase().includes(auditSearchTerm.toLowerCase());

    const matchesType = auditTypeFilter === 'all' || log.type === auditTypeFilter;
    return matchesSearch && matchesType;
  });

  useEffect(() => {
    setAuditPage(1);
  }, [auditSearchTerm, auditTypeFilter]);

  useEffect(() => {
    setAuthReportPage(1);
  }, [auditSearchTerm, authReportFilterMethod, authReportFilterResult]);

  const exportAuditLogsCSV = () => {
    const headers = ['Log ID', 'Timestamp', 'Actor', 'Role', 'Type', 'Action', 'Details'];
    const rows = filteredAuditLogs.map((log) => [
      log.id,
      formatWat12hDateTime(log.timestamp, { shortMonth: true }),
      `"${log.actorName}"`,
      log.actorRole,
      log.type,
      log.action,
      `"${log.details.replace(/"/g, '""')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `G-VOX_Audit_Trail_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const loadAuthAuditReport = async () => {
    setIsLoadingAuthReport(true);
    try {
      const rep = await fetchAuthAuditReport();
      if (rep && rep.success) {
        setAuthReportSummary(rep.summary);
        setAuthReportRecords(rep.records || []);
      }
    } catch (err) {
      console.warn('Error loading auth report:', err);
    } finally {
      setIsLoadingAuthReport(false);
    }
  };

  const handleUnlockVoterAccount = async (voterId: string) => {
    setUnlockingVoterId(voterId);
    setUnlockFeedback(null);
    try {
      const res = await unlockVoter(voterId);
      setUnlockFeedback({ id: voterId, success: res.success, message: res.message });
      if (res.success) {
        await loadAuthAuditReport();
      }
    } catch (err: any) {
      setUnlockFeedback({ id: voterId, success: false, message: err.message || 'Error unlocking voter.' });
    } finally {
      setUnlockingVoterId(null);
    }
  };

  const exportAuthAuditReportCSV = () => {
    const headers = ['Voter ID', 'Voter Name', 'Auth Method', 'Verification Result', 'Login Time', 'Device Info', 'IP Address', 'Voting Time', 'Has Voted'];
    const rows = (authReportRecords || []).map((rec) => [
      rec.voterId || '',
      `"${(rec.voterName || '').replace(/"/g, '""')}"`,
      rec.authMethod || '',
      `"${(rec.verificationResult || '').replace(/"/g, '""')}"`,
      rec.loginTime ? formatWat12hDateTime(rec.loginTime, { shortMonth: true }) : '',
      `"${(rec.deviceInfo || '').replace(/"/g, '""')}"`,
      rec.ipAddress || '',
      rec.votingTime ? formatWat12hDateTime(rec.votingTime, { shortMonth: true }) : 'Not Yet Cast',
      rec.hasVoted ? 'YES' : 'NO'
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Voter_Authentication_Audit_Report_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  useEffect(() => {
    if (activeSubTab === 'audit') {
      loadAuthAuditReport();
    }
  }, [activeSubTab, auditViewMode]);

  const exportVotersCSV = () => {
    const sortedVoters = [...voters].filter((v) => v && v.name).sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    const lines = [
      'REGISTERED VOTERS',
      ...sortedVoters.map((v) => `"${(v.name || '').replace(/"/g, '""')}"`)
    ];

    const csvContent = lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `REGISTERED_VOTERS_${election.organization.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const getAuditRoleBadge = (role: string) => {
    switch (role) {
      case 'Admin':
        return 'bg-[#F36B14]/15 text-[#111111] border-[#F36B14]/30';
      case 'Staff':
        return 'bg-[#F36B14]/15 text-[#F36B14] border-[#F36B14]/30';
      case 'Voter':
        return 'bg-[#F36B14]/10 text-[#111111] border-[#F36B14]/20';
      default:
        return 'bg-[#F36B14]/10 text-[#F36B14] border-[#F36B14]/20';
    }
  };

  const formatLocalDatetimeValue = (isoOrDate?: string | Date | null): string => {
    const d = isoOrDate ? new Date(isoOrDate) : new Date();
    const valid = Number.isNaN(d.getTime()) ? new Date() : d;
    return valid.toISOString();
  };

  const formatDateOnlyInputValue = (isoOrDate?: string | null): string => {
    if (!isoOrDate) return '';
    const d = new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) {
      return String(isoOrDate).slice(0, 10);
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  // Candidate Form, View, Edit, & Delete Modal State
  const [showAddCandModal, setShowAddCandModal] = useState(false);
  const [candName, setCandName] = useState('');
  const [candPosId, setCandPosId] = useState(positions[0]?.id || '');
  const [candParty, setCandParty] = useState('Progressive Alliance');
  const [candPhoto, setCandPhoto] = useState('https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400');
  const [candEmail, setCandEmail] = useState('');
  const [candPhone, setCandPhone] = useState('');
  const [candDob, setCandDob] = useState('');
  const [candGender, setCandGender] = useState('');
  const [candConstituency, setCandConstituency] = useState('');
  const [candRegDate, setCandRegDate] = useState(() => formatLocalDatetimeValue());
  const [candStatus, setCandStatus] = useState<'cleared' | 'pending' | 'disqualified'>('cleared');
  const [candBio, setCandBio] = useState('');
  const [candManifesto, setCandManifesto] = useState('');
  const [addCandError, setAddCandError] = useState<string | null>(null);
  const [isAddingCand, setIsAddingCand] = useState(false);
  const [showAspirantCameraModal, setShowAspirantCameraModal] = useState<{
    target: 'add' | 'edit' | 'add-admin' | 'edit-admin' | 'add-staff' | 'edit-staff';
    initialPhoto?: string;
    initialStep?: 'stream' | 'preview';
    defaultMode?: 'camera' | 'upload';
  } | null>(null);

  // Auto-sync candidate position selection when positions load or change
  useEffect(() => {
    if (positions.length > 0 && (!candPosId || !positions.some((p) => p.id === candPosId))) {
      setCandPosId(positions[0].id);
    }
  }, [positions, candPosId]);

  // Candidate Search & Filter State
  const [candidateSearchTerm, setCandidateSearchTerm] = useState('');
  const [candidatePositionFilter, setCandidatePositionFilter] = useState('all');
  const [candidateStatusFilter, setCandidateStatusFilter] = useState('all');
  const [candidateViewMode, setCandidateViewMode] = useState<'card' | 'table'>('card');
  const [candTabNotice, setCandTabNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // View Candidate Modal State
  const [viewingCandidate, setViewingCandidate] = useState<Candidate | null>(null);
  const [registrationDetailsCandidate, setRegistrationDetailsCandidate] = useState<Candidate | null>(null);
  const [inspectingLinkedVoterCandidate, setInspectingLinkedVoterCandidate] = useState<Candidate | null>(null);
  const [completingVoterRegCandidate, setCompletingVoterRegCandidate] = useState<Candidate | null>(null);
  const [completeVoterForm, setCompleteVoterForm] = useState({
    email: '',
    phone: '',
    dateOfBirth: '',
    gender: '',
    constituency: '',
  });
  const [isCompletingVoterReg, setIsCompletingVoterReg] = useState(false);
  const [completeVoterError, setCompleteVoterError] = useState<string | null>(null);
  const [retryingVoterCandId, setRetryingVoterCandId] = useState<string | null>(null);
  const [loadingVoterCardCandId, setLoadingVoterCardCandId] = useState<string | null>(null);
  const [sendingCandSmsId, setSendingCandSmsId] = useState<string | null>(null);
  const [inspectingDelegateCandidate, setInspectingDelegateCandidate] = useState<Candidate | null>(null);
  const [candidateAuditReport, setCandidateAuditReport] = useState<CandidateAutomationAuditReport | null>(null);
  const [isLoadingCandidateAudit, setIsLoadingCandidateAudit] = useState(false);
  const [isReconcilingCandidates, setIsReconcilingCandidates] = useState(false);
  const [showReconcileAuditModal, setShowReconcileAuditModal] = useState(false);

  const canonicalCandidateVotingMode = normalizeCanonicalVotingMode(
    election?.votingAuthMode || 'registered_voters'
  );
  const activeVotingModeMeta = getVotingModeMeta(election?.votingAuthMode || 'registered_voters');

  const refreshCandidateAuditReport = useCallback(async () => {
    if (authSession.role !== 'admin') return;
    setIsLoadingCandidateAudit(true);
    try {
      const report = await fetchCandidateAutomationAudit(election?.id || undefined);
      setCandidateAuditReport(report);
    } finally {
      setIsLoadingCandidateAudit(false);
    }
  }, [authSession.role, election?.id, fetchCandidateAutomationAudit]);

  useEffect(() => {
    if (activeSubTab === 'candidates') {
      void refreshCandidateAuditReport();
    }
  }, [activeSubTab, election?.votingAuthMode, candidates.length, refreshCandidateAuditReport]);

  // Live-bound records so open View/Detail cards update immediately without reopening
  const activeViewingAdmin = viewingAdminModal
    ? admins.find((a) => a.id === viewingAdminModal.id) || viewingAdminModal
    : null;
  const activeViewingStaff = viewingStaffModal
    ? staffList.find((s) => s.id === viewingStaffModal.id || s.staffId === viewingStaffModal.staffId) || viewingStaffModal
    : null;
  const activeViewingCandidate = viewingCandidate
    ? candidates.find((c) => c.id === viewingCandidate.id) || viewingCandidate
    : null;
  const activeRegistrationDetailsCandidate = registrationDetailsCandidate
    ? candidates.find((c) => c.id === registrationDetailsCandidate.id) || registrationDetailsCandidate
    : null;
  const activeInspectingLinkedVoterCandidate = inspectingLinkedVoterCandidate
    ? candidates.find((c) => c.id === inspectingLinkedVoterCandidate.id) || inspectingLinkedVoterCandidate
    : null;
  const activeInspectingDelegateCandidate = inspectingDelegateCandidate
    ? candidates.find((c) => c.id === inspectingDelegateCandidate.id) || inspectingDelegateCandidate
    : null;

  // Edit Candidate Modal State
  const [editingCandidate, setEditingCandidate] = useState<Candidate | null>(null);
  const [editCandNumber, setEditCandNumber] = useState('');
  const [isLoadingEditCandQuery, setIsLoadingEditCandQuery] = useState(false);
  const [editCandName, setEditCandName] = useState('');
  const [editCandPosId, setEditCandPosId] = useState('');
  const [editCandParty, setEditCandParty] = useState('');
  const [editCandPhoto, setEditCandPhoto] = useState('');
  const [editCandEmail, setEditCandEmail] = useState('');
  const [editCandPhone, setEditCandPhone] = useState('');
  const [editCandDob, setEditCandDob] = useState('');
  const [editCandGender, setEditCandGender] = useState('');
  const [editCandConstituency, setEditCandConstituency] = useState('');
  const [editCandRegDate, setEditCandRegDate] = useState('');
  const [editCandStatus, setEditCandStatus] = useState<'cleared' | 'pending' | 'disqualified'>('cleared');
  const [editCandBio, setEditCandBio] = useState('');
  const [editCandManifesto, setEditCandManifesto] = useState('');
  const [editCandError, setEditCandError] = useState<string | null>(null);
  const [isUpdatingCand, setIsUpdatingCand] = useState(false);

  // Delete Candidate Modal State
  const [candidateToDelete, setCandidateToDelete] = useState<Candidate | null>(null);
  const [deleteCandError, setDeleteCandError] = useState<string | null>(null);
  const [isDeletingCand, setIsDeletingCand] = useState(false);

  const handleOpenEditCandModal = async (cand: Candidate) => {
    setCandTabNotice(null);
    setEditCandError(null);
    setEditingCandidate(cand);
    setEditCandNumber(String(cand.candidateNumber || cand.candidate_number || ''));
    setEditCandName(cand.name);
    setEditCandPosId(cand.positionId);
    setEditCandParty(cand.party);
    setEditCandPhoto(cand.photoUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400');
    setEditCandEmail(cand.email || '');
    setEditCandPhone(cand.phone || '');
    setEditCandDob(formatDateOnlyInputValue(cand.dateOfBirth));
    setEditCandGender(cand.gender || '');
    setEditCandConstituency(cand.constituency || cand.department || '');
    setEditCandRegDate(formatLocalDatetimeValue(cand.registrationDate || cand.createdAt));
    setEditCandStatus((cand.status as any) || 'cleared');
    setEditCandBio(cand.bio || '');
    setEditCandManifesto(cand.manifesto || '');

    // Directly query database to load candidate information including candidate_number
    try {
      setIsLoadingEditCandQuery(true);
      const queryKey = String(cand.candidateNumber || cand.candidate_number || cand.id || '');
      if (queryKey) {
        const fresh = await fetchCandidateDetails(queryKey);
        if (fresh) {
          if (fresh.candidateNumber || fresh.candidate_number) {
            setEditCandNumber(String(fresh.candidateNumber || fresh.candidate_number));
          }
          if (fresh.name) setEditCandName(fresh.name);
          if (fresh.positionId) setEditCandPosId(fresh.positionId);
          if (fresh.party) setEditCandParty(fresh.party);
          if (fresh.photoUrl) setEditCandPhoto(fresh.photoUrl);
          if (fresh.email) setEditCandEmail(fresh.email);
          if (fresh.phone) setEditCandPhone(fresh.phone);
          if (fresh.dateOfBirth) setEditCandDob(formatDateOnlyInputValue(fresh.dateOfBirth));
          if (fresh.gender) setEditCandGender(fresh.gender);
          if (fresh.constituency || fresh.department) setEditCandConstituency(fresh.constituency || fresh.department || '');
          if (fresh.registrationDate || fresh.createdAt) {
            setEditCandRegDate(formatLocalDatetimeValue(fresh.registrationDate || fresh.createdAt));
          }
          if (fresh.status) setEditCandStatus((fresh.status as any) || 'cleared');
          if (fresh.bio) setEditCandBio(fresh.bio);
          if (fresh.manifesto) setEditCandManifesto(fresh.manifesto);
        }
      }
    } catch (err) {
      console.warn('Candidate edit query notice:', err);
    } finally {
      setIsLoadingEditCandQuery(false);
    }
  };

  const handleUpdateCandSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCandidate) return;

    if (authSession.role !== 'admin') {
      setEditCandError('Access Denied: Only authenticated Admins and Super Admins are authorized to modify candidate records.');
      return;
    }

    const trimmedName = editCandName.trim();
    if (!trimmedName) {
      setEditCandError('Candidate Aspirant Full Name is required.');
      return;
    }

    if (!editCandPosId) {
      setEditCandError('Please select a valid Elective Position.');
      return;
    }

    if (editCandEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editCandEmail.trim())) {
      setEditCandError('Please enter a valid email address format (e.g. candidate@domain.org).');
      return;
    }

    if (editCandPhone.trim() && !isValidNigerianPhone(editCandPhone.trim())) {
      setEditCandError('Please enter a valid 11-digit Nigerian phone number format (e.g. 08012345678 or +2348012345678).');
      return;
    }

    const targetPos = positions.find((p) => p.id === editCandPosId);
    const candidateId = editingCandidate.id;
    const resolvedPositionTitle = targetPos ? targetPos.title : (editingCandidate.positionTitle || editingCandidate.position_title || '');
    const lockedCandNumber = String(editingCandidate.candidateNumber || editingCandidate.candidate_number || editCandNumber || '').trim();

    // Check candidate uniqueness & dual candidacy rules on update
    const updateValidation = validateCandidateRegistration(
      {
        id: candidateId,
        name: trimmedName,
        email: editCandEmail.trim(),
        phone: editCandPhone.trim(),
        positionId: editCandPosId,
        positionTitle: resolvedPositionTitle,
      },
      candidates,
      positions,
      candidateId
    );

    if (!updateValidation.isValid) {
      setEditCandError(updateValidation.error || 'Duplicate candidate conflict rejected.');
      return;
    }

    setIsUpdatingCand(true);
    setEditCandError(null);

    try {
      const regDateIso = editCandRegDate
        ? watInputToUtcIso(editCandRegDate) || editingCandidate.registrationDate || editingCandidate.createdAt
        : editingCandidate.registrationDate || editingCandidate.createdAt;

      const updateRes = await updateCandidate(candidateId, {
        name: trimmedName,
        positionId: editCandPosId,
        position_id: editCandPosId,
        positionTitle: resolvedPositionTitle,
        position_title: resolvedPositionTitle,
        party: editCandParty.trim() || 'Independent',
        photoUrl: editCandPhoto || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400',
        email: editCandEmail.trim(),
        phone: editCandPhone.trim() ? formatNigerianPhone(editCandPhone.trim()) : '',
        status: editCandStatus,
        candidateNumber: lockedCandNumber,
        candidate_number: lockedCandNumber,
        bio: editCandBio.trim() || 'Candidate aspirant.',
        manifesto: editCandManifesto.trim() || 'Dedicated to serving with integrity.',
        registrationDate: regDateIso,
        dateOfBirth: editCandDob || undefined,
        gender: editCandGender || undefined,
        constituency: editCandConstituency.trim() || undefined,
        department: editCandConstituency.trim() || undefined,
      });

      const autoReg = updateRes?.autoVoterRegistration;
      const autoSummary = autoReg?.message ? ` · Automation: ${autoReg.message}` : '';

      setEditingCandidate(null);
      setCandTabNotice({
        type: 'success',
        message: `Candidate aspirant "${trimmedName}" (Candidate #${lockedCandNumber || candidateId}) updated successfully!${autoSummary}`,
      });
      void refreshCandidateAuditReport();
    } catch (err: any) {
      setEditCandError(err.message || 'Failed to update candidate record in database.');
    } finally {
      setIsUpdatingCand(false);
    }
  };

  const handleOpenCompleteVoterRegModal = (cand: Candidate) => {
    setCompletingVoterRegCandidate(cand);
    setCompleteVoterError(null);
    setCompleteVoterForm({
      email: cand.email || '',
      phone: cand.phone || '',
      dateOfBirth: formatDateOnlyInputValue(cand.dateOfBirth),
      gender: cand.gender || '',
      constituency: cand.constituency || cand.department || '',
    });
  };

  const handleCompleteVoterRegSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingVoterRegCandidate) return;
    setIsCompletingVoterReg(true);
    setCompleteVoterError(null);

    try {
      const res = await completeCandidateVoterRegistration(completingVoterRegCandidate.id, {
        email: completeVoterForm.email.trim(),
        phone: completeVoterForm.phone.trim() ? formatNigerianPhone(completeVoterForm.phone.trim()) : '',
        dateOfBirth: completeVoterForm.dateOfBirth || undefined,
        gender: completeVoterForm.gender || undefined,
        constituency: completeVoterForm.constituency.trim(),
      });

      if (!res.success) {
        setCompleteVoterError(res.message || 'Please provide all required mandatory details.');
        return;
      }

      const assignedId =
        res.candidate?.linkedVoterId ||
        res.autoVoterRegistration?.voter?.voterId ||
        res.candidate?.linkedDelegateMaskedSerial;
      setCompletingVoterRegCandidate(null);
      setCandTabNotice({
        type: 'success',
        message:
          res.message ||
          `${completingVoterRegCandidate.name} has been enrolled${assignedId ? ` (${assignedId})` : ''}.`,
      });
      void refreshCandidateAuditReport();
    } catch (err: any) {
      setCompleteVoterError(err?.message || 'Unable to complete automatic candidate enrollment.');
    } finally {
      setIsCompletingVoterReg(false);
    }
  };

  const handleRetryAutoVoterReg = async (cand: Candidate) => {
    setRetryingVoterCandId(cand.id);
    setCandTabNotice(null);
    try {
      const res = await retryCandidateVoterRegistration(cand.id);
      setCandTabNotice({
        type: res.success ? 'success' : 'error',
        message: res.message || (res.success ? 'Automatic enrollment synced successfully.' : 'Automatic enrollment remains incomplete or failed.'),
      });
      void refreshCandidateAuditReport();
    } finally {
      setRetryingVoterCandId(null);
    }
  };

  const handleOpenCandidateVoterCard = async (cand: Candidate) => {
    setLoadingVoterCardCandId(cand.id);
    try {
      const res = await fetchCandidateVoterCard(cand.id);
      if (res.success && res.voter) {
        setActivePinSlip({
          voter: res.voter,
          plainPin: res.plainPin || '',
        });
      }
    } finally {
      setLoadingVoterCardCandId(null);
    }
  };

  const handleSendCandidateVoterSms = async (cand: Candidate, voterRecordId?: string) => {
    const targetVoterId = voterRecordId || cand.linkedVoterRecordId || cand.linkedVoterId;
    if (!targetVoterId || sendingCandSmsId) return;
    setSendingCandSmsId(cand.id);
    setCandTabNotice(null);
    try {
      const res = await fetch(
        `/api/admin/registration-sms-notifications/${encodeURIComponent(targetVoterId)}/resend`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authSession.token ? { Authorization: `Bearer ${authSession.token}` } : {}),
          },
        }
      );
      const data = await res.json().catch(() => ({}));
      setCandTabNotice({
        type: res.ok && data.success ? 'success' : 'error',
        message:
          data.message ||
          (res.ok && data.success
            ? `Voter credentials SMS sent to ${cand.name}.`
            : 'Unable to send candidate voter SMS.'),
      });
      if (res.ok && data.success) {
        await fetchFreshData(true);
      }
    } catch (err: any) {
      setCandTabNotice({
        type: 'error',
        message: err?.message || 'Network error while sending voter SMS.',
      });
    } finally {
      setSendingCandSmsId(null);
    }
  };

  const handleSendCandidateDelegateSms = async (cand: Candidate) => {
    if (sendingCandSmsId) return;
    setSendingCandSmsId(cand.id);
    setCandTabNotice(null);
    try {
      const res = await fetch(`/api/candidates/${encodeURIComponent(cand.id)}/delegate-sms/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authSession.token ? { Authorization: `Bearer ${authSession.token}` } : {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      setCandTabNotice({
        type: res.ok && data.success ? 'success' : 'error',
        message:
          data.message ||
          (res.ok && data.success
            ? `Delegate scratch card SMS sent to ${cand.name}.`
            : 'Unable to send delegate scratch card SMS.'),
      });
      if (res.ok && data.success) {
        await fetchFreshData(true);
      }
    } catch (err: any) {
      setCandTabNotice({
        type: 'error',
        message: err?.message || 'Network error while sending delegate SMS.',
      });
    } finally {
      setSendingCandSmsId(null);
    }
  };

  const handleConfirmReconcileCandidates = async () => {
    if (!isSuperAdminAccount) return;
    setIsReconcilingCandidates(true);
    try {
      const res = await reconcileCandidateAutomation({
        electionId: election?.id || undefined,
      });
      if (res.auditReport) {
        setCandidateAuditReport(res.auditReport);
      } else {
        await refreshCandidateAuditReport();
      }
      if (res.success) {
        setShowReconcileAuditModal(false);
        setCandTabNotice({
          type: 'success',
          message: res.message || 'Candidate records safely reconciled to the active voting method.',
        });
      }
    } finally {
      setIsReconcilingCandidates(false);
    }
  };

  const handleAddCandSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authSession.role !== 'admin') {
      setAddCandError('Access Denied: Only authenticated Admins and Super Admins are authorized to register candidate records.');
      return;
    }

    const trimmedName = candName.trim();
    const effectivePosId = candPosId || (positions.length > 0 ? positions[0].id : '');

    if (!trimmedName || !effectivePosId) {
      if (!trimmedName && !effectivePosId) {
        setAddCandError('Full Name and Office Position are required.');
      } else if (!trimmedName) {
        setAddCandError('Candidate Full Name is required.');
      } else {
        setAddCandError(
          positions.length === 0
            ? 'No contest office positions exist in this election yet. Please create at least one position in the Positions tab first.'
            : 'Please select a valid contest office position.'
        );
      }
      return;
    }

    if (candEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candEmail.trim())) {
      setAddCandError('Please enter a valid email address format.');
      return;
    }

    if (candPhone.trim() && !isValidNigerianPhone(candPhone.trim())) {
      setAddCandError('Please enter a valid 11-digit Nigerian phone number format (e.g. 08012345678 or +2348012345678).');
      return;
    }

    const targetPos = positions.find((p) => p.id === effectivePosId);
    const targetPosTitle = targetPos ? targetPos.title : 'Elective Office';

    const validation = validateCandidateRegistration(
      {
        name: trimmedName,
        email: candEmail.trim(),
        phone: candPhone.trim(),
        positionId: effectivePosId,
        positionTitle: targetPosTitle,
      },
      candidates,
      positions
    );

    if (!validation.isValid) {
      setAddCandError(validation.error || 'Duplicate candidate registration rejected.');
      return;
    }

    setIsAddingCand(true);
    setAddCandError(null);

    try {
      const regDateIso =
        (candRegDate && watInputToUtcIso(candRegDate)) || new Date().toISOString();

      const created = await addCandidate({
        name: trimmedName,
        positionId: effectivePosId,
        positionTitle: targetPos ? targetPos.title : 'Elective Office',
        party: candParty.trim() || 'Independent',
        photoUrl: candPhoto || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400',
        email: candEmail.trim(),
        phone: candPhone.trim() ? formatNigerianPhone(candPhone.trim()) : '',
        status: candStatus,
        bio: candBio.trim() || 'Candidate aspirant.',
        manifesto: candManifesto.trim() || 'Dedicated to serving with integrity.',
        registrationDate: regDateIso,
        createdAt: regDateIso,
        dateOfBirth: candDob || undefined,
        gender: candGender || undefined,
        constituency: candConstituency.trim() || undefined,
        department: candConstituency.trim() || undefined,
      });

      const autoReg = created.autoVoterRegistration;
      let autoNote = '';
      if (autoReg) {
        if (autoReg.status === 'not_required_scratch_card') {
          autoNote = ' Scratch Card Voting active — candidate registered only (no Voter Card generated).';
        } else if (autoReg.isNewDelegate && autoReg.scratchCard) {
          autoNote = ` Delegate Voting credential created (${autoReg.scratchCard.maskedSerial} linked to ${autoReg.scratchCard.normalizedPhone}).`;
        } else if (autoReg.status === 'automatically_registered' && autoReg.voter) {
          autoNote = ` Enrolled as Voter ${autoReg.voter.voterId} with Voter Card generated (SMS awaiting Administrator dispatch).`;
        } else if (autoReg.status === 'already_registered' && autoReg.voter) {
          autoNote = ` Linked to existing Voter ${autoReg.voter.voterId} & Voter Card verified.`;
        } else if (autoReg.status === 'already_registered' && autoReg.scratchCard) {
          autoNote = ` Linked to existing Delegate credential (${autoReg.scratchCard.maskedSerial}).`;
        } else if (autoReg.message) {
          autoNote = ` Automation: ${autoReg.message}`;
        }
      }

      setShowAddCandModal(false);
      setCandName('');
      setCandBio('');
      setCandManifesto('');
      setCandEmail('');
      setCandPhone('');
      setCandDob('');
      setCandGender('');
      setCandConstituency('');
      setCandRegDate(formatLocalDatetimeValue());
      setAddCandError(null);
      setCandTabNotice({
        type: 'success',
        message: `Candidate aspirant "${trimmedName}" was successfully registered!${autoNote}`,
      });
      void refreshCandidateAuditReport();
    } catch (err: any) {
      setAddCandError(err.message || 'Candidate already exists in the database.');
    } finally {
      setIsAddingCand(false);
    }
  };

  const handleRequestDeleteCandidate = (cand: Candidate) => {
    setDeleteCandError(null);
    setCandTabNotice(null);
    if ((cand.votesCount || (cand as any).voteCount || 0) > 0) {
      setDeleteCandError(`Cannot delete candidate. Candidate has ${(cand.votesCount || (cand as any).voteCount)} recorded vote(s) in the election and must be preserved to maintain election integrity.`);
    }
    setCandidateToDelete(cand);
  };

  const handleConfirmDeleteCandidate = async () => {
    if (!candidateToDelete) return;

    if (authSession.role !== 'admin') {
      setDeleteCandError('Access Denied: Only authenticated Admins and Super Admins are authorized to delete candidate records.');
      return;
    }

    const candId = candidateToDelete.id;
    const candName = candidateToDelete.name;

    setIsDeletingCand(true);
    setDeleteCandError(null);

    try {
      await deleteCandidate(candId);
      setCandidateToDelete(null);
      setCandTabNotice({
        type: 'success',
        message: `Candidate aspirant "${candName}" was permanently deleted from the database.`,
      });
    } catch (err: any) {
      setDeleteCandError(err.message || 'Operation failed. Unable to delete candidate record.');
    } finally {
      setIsDeletingCand(false);
    }
  };

  // Position Form & Delete Modal State
  const [showAddPosModal, setShowAddPosModal] = useState(false);
  const [posTitle, setPosTitle] = useState('');
  const [posDesc, setPosDesc] = useState('');
  const [posDisplayOrder, setPosDisplayOrder] = useState<number>(1);
  const [positionSearchTerm, setPositionSearchTerm] = useState('');
  const [positionStatusFilter, setPositionStatusFilter] = useState<'all' | 'contested' | 'unopposed' | 'vacant'>('all');
  const [addPosError, setAddPosError] = useState<string | null>(null);
  const [isAddingPos, setIsAddingPos] = useState(false);

  // Edit Position Modal State
  const [editingPosition, setEditingPosition] = useState<Position | null>(null);
  const [editPosTitle, setEditPosTitle] = useState('');
  const [editPosDesc, setEditPosDesc] = useState('');
  const [editPosOrder, setEditPosOrder] = useState<number>(1);
  const [editPosError, setEditPosError] = useState<string | null>(null);
  const [isSavingEditPos, setIsSavingEditPos] = useState(false);

  // Delete Position Modal State
  const [positionToDelete, setPositionToDelete] = useState<Position | null>(null);
  const [deletePosError, setDeletePosError] = useState<string | null>(null);
  const [isDeletingPos, setIsDeletingPos] = useState(false);
  const [posTabNotice, setPosTabNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleOpenEditPosition = (pos: Position) => {
    setEditingPosition(pos);
    setEditPosTitle(pos.title);
    setEditPosDesc(pos.description || '');
    setEditPosOrder(pos.displayOrder || 1);
    setEditPosError(null);
  };

  const handleSaveEditPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPosition) return;
    const rawTitle = editPosTitle.trim();
    if (!rawTitle) {
      setEditPosError('Position Title is required.');
      return;
    }

    const normalizedNew = rawTitle.replace(/\s+/g, ' ').toLowerCase();
    const duplicate = positions.some(
      (p) =>
        p.id !== editingPosition.id &&
        (p as any)._id !== editingPosition.id &&
        (p.title || (p as any).position_name || '').trim().replace(/\s+/g, ' ').toLowerCase() === normalizedNew
    );

    if (duplicate) {
      setEditPosError(`The position "${rawTitle}" already exists and cannot be registered again.`);
      return;
    }

    setIsSavingEditPos(true);
    setEditPosError(null);

    try {
      await updatePosition(editingPosition.id, {
        title: rawTitle,
        description: editPosDesc.trim(),
        displayOrder: Number(editPosOrder) || 1,
      });

      setPosTabNotice({
        type: 'success',
        message: `Elective Position "${rawTitle}" was updated successfully in the database.`,
      });
      setEditingPosition(null);
    } catch (err: any) {
      setEditPosError(err.message || 'Position already exists in the system. Please enter a different position name.');
    } finally {
      setIsSavingEditPos(false);
    }
  };

  const handleRequestDeletePosition = (pos: Position) => {
    setDeletePosError(null);
    setPosTabNotice(null);

    // Foreign key validation: Check whether the position is referenced by Candidates, Elections, Votes
    const linkedCandidates = candidates.filter(
      (c) => c.positionId === pos.id || (c.positionTitle && c.positionTitle.toLowerCase() === pos.title.toLowerCase())
    );
    const linkedVotes = votes.filter(
      (v) => (v.selections && (v.selections[pos.id] || v.selections[pos.title])) ||
             (linkedCandidates.length > 0 && linkedCandidates.some((c) => c.id === v.candidateId))
    );

    if (linkedCandidates.length > 0 || linkedVotes.length > 0) {
      setDeletePosError(
        'This position cannot be deleted because it is currently associated with existing election records.'
      );
    }

    setPositionToDelete(pos);
  };

  const handleConfirmDeletePosition = async () => {
    if (!positionToDelete) return;

    // Security requirement: Only Super Administrators and authorized administrators can delete positions
    if (authSession.role !== 'admin') {
      setDeletePosError('Access Denied: Only Super Administrators and authorized administrators can delete positions.');
      return;
    }

    setIsDeletingPos(true);
    setDeletePosError(null);

    try {
      const res = await deletePosition(positionToDelete.id, { force: true });
      if (res && res.success === false) {
        setDeletePosError(res.message || 'Unable to delete elective position. Please try again.');
        return;
      }
      setPosTabNotice({
        type: 'success',
        message: 'Elective position deleted successfully.',
      });
      setPositionToDelete(null);
    } catch (err: any) {
      setDeletePosError('Unable to delete elective position. Please try again.');
    } finally {
      setIsDeletingPos(false);
    }
  };

  const handleSelectElectionToEdit = (selectedElec: Election) => {
    const targetId = selectedElec._id || selectedElec.id || '';
    setSelectedElectionId(targetId);
    setElectionTitle(selectedElec.title || '');
    setOrgName(selectedElec.organization || '');
    setElectionType(selectedElec.electionType || '');
    setElectionDescription(selectedElec.description || '');
    setLogoUrl(selectedElec.logoUrl || '');
    setHeroImageUrl(selectedElec.heroImageUrl || selectedElec.imageUrl || '/voting_people_background.jpg');
    setHeroImageBrightness(selectedElec.heroImageBrightness ?? 130);
    setHeroImageOpacity(selectedElec.heroImageOpacity ?? 45);
    setThemeColor(selectedElec.themeColor || '#F36B14');
    setBallotInstructions(selectedElec.ballotInstructions || 'Select one candidate for each position on your ballot.');
    setAllowPublicResults(selectedElec.allowPublicResults ?? true);
    setShowResultsAfterCloseOnly(selectedElec.showResultsAfterCloseOnly ?? false);
    setAllowLiveSituationRoomResults(selectedElec.allowLiveSituationRoomResults ?? true);
    setEnforceOnePersonOneVote(selectedElec.enforceOnePersonOneVote ?? true);
    setRestrictVoterLogin(selectedElec.restrictVoterLogin ?? true);
    setStartDate(selectedElec?.startDate || '');
    setEndDate(selectedElec?.endDate || '');
    setVoterRegStartDate(selectedElec?.voterRegistrationStartDate || '');
    setVoterRegEndDate(selectedElec?.voterRegistrationEndDate || '');
    setVoterRegistrationProcess(selectedElec.voterRegistrationProcess || 'with_biometrics');
    setVotingAuthMode(selectedElec.votingAuthMode || 'registered_voters');
    setNewElecVotingAuthMode(normalizeCanonicalVotingMode(selectedElec.votingAuthMode || 'registered_voters'));
    setStagedCycleVotingAuthMode(null);
    setElectionStatus(selectedElec.status || 'active');
    setSettingsNotice(`Loaded election "${selectedElec.title}" for editing.`);
    setSettingsError(null);
  };

  const openCreateElectionWorkflow = () => {
    setSettingsError(null);
    if (hasConfiguredElection) {
      setShowSingleElectionRuleModal(true);
      return;
    }
    setDeletionCompletionSummary(null);
    setNewElecTitle('');
    setNewElecOrg('');
    setNewElecType('');
    setNewElecDesc('');
    setNewElecStartDate('');
    setNewElecEndDate('');
    setNewElecRegStartDate('');
    setNewElecRegEndDate('');
    setNewElecStatus('upcoming');
    setShowCreateElectionModal(true);
  };

  const openDeleteElectionWorkflow = (targetElec: Election) => {
    if (!isSuperAdminAccount) {
      notifyCrudFeedback('error', 'Only a Super Administrator can permanently delete an election.');
      return;
    }
    setElectionToDelete(targetElec);
    setDeleteConfirmChecked(false);
    setDeleteConfirmTitle('');
    setDeletePassword('');
    setShowDeletePassword(false);
    setDeleteModalError(null);
    setDeletePreviewData(null);
    setShowDeleteElectionModal(true);
    setIsLoadingDeletePreview(true);
    void fetchDeleteElectionPreview()
      .then((preview) => {
        setDeletePreviewData(preview);
      })
      .catch((err: any) => {
        setDeleteModalError(err?.message || 'Unable to load deletion impact preview.');
      })
      .finally(() => {
        setIsLoadingDeletePreview(false);
      });
  };

  const handleSaveMgmtSchedule = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!hasConfiguredElection) return;
    setMgmtScheduleError(null);
    setMgmtScheduleSuccess(null);

    const isScratchOnly = normalizeCanonicalVotingMode(election?.votingAuthMode) === 'scratch_card_only';
    const schedValidation = validateElectionScheduleClient({
      startDate: mgmtStartDate,
      endDate: mgmtEndDate,
      voterRegistrationStartDate: isScratchOnly ? '' : mgmtRegStartDate,
      voterRegistrationEndDate: isScratchOnly ? '' : mgmtRegEndDate,
      votingAuthMode: election?.votingAuthMode,
      requireCompleteVotingSchedule: false,
      requireCompleteRegistrationSchedule: false,
    });
    if (!schedValidation.valid) {
      setMgmtScheduleError(schedValidation.error || 'Please check the schedule dates and times.');
      return;
    }

    const hasVotingDates = Boolean(mgmtStartDate && mgmtEndDate);
    const hasRegDates = isScratchOnly || Boolean(mgmtRegStartDate && mgmtRegEndDate);
    let nextStatus = mgmtStatus;
    if (!hasVotingDates && !hasRegDates) {
      nextStatus = 'draft';
    } else if (nextStatus === 'draft') {
      nextStatus = 'upcoming';
    }

    setIsSavingMgmtSchedule(true);
    try {
      const targetId = election?._id || election?.id;
      await updateElection(
        {
          timeZone: 'Africa/Lagos',
          startDate: mgmtStartDate ? watInputToUtcIso(mgmtStartDate) || mgmtStartDate : '',
          endDate: mgmtEndDate ? watInputToUtcIso(mgmtEndDate) || mgmtEndDate : '',
          voterRegistrationStartDate: isScratchOnly
            ? ''
            : mgmtRegStartDate
            ? watInputToUtcIso(mgmtRegStartDate) || mgmtRegStartDate
            : '',
          voterRegistrationEndDate: isScratchOnly
            ? ''
            : mgmtRegEndDate
            ? watInputToUtcIso(mgmtRegEndDate) || mgmtRegEndDate
            : '',
          status: nextStatus,
        },
        targetId
      );
      setMgmtStatus(nextStatus);
      setMgmtScheduleSuccess(
        !hasVotingDates && !hasRegDates
          ? 'Schedule cleared. Election returned to Schedule Not Configured state with registration and voting closed.'
          : 'Election schedule saved and applied immediately across all portals.'
      );
    } catch (err: any) {
      setMgmtScheduleError(err?.message || 'Failed to update election schedule.');
    } finally {
      setIsSavingMgmtSchedule(false);
    }
  };

  const handleClearMgmtSchedule = async () => {
    if (!hasConfiguredElection) return;
    setMgmtScheduleError(null);
    setMgmtScheduleSuccess(null);
    setIsSavingMgmtSchedule(true);
    try {
      const targetId = election?._id || election?.id;
      await updateElection(
        {
          timeZone: 'Africa/Lagos',
          startDate: '',
          endDate: '',
          voterRegistrationStartDate: '',
          voterRegistrationEndDate: '',
          status: 'draft',
        },
        targetId
      );
      setMgmtRegStartDate('');
      setMgmtRegEndDate('');
      setMgmtStartDate('');
      setMgmtEndDate('');
      setMgmtStatus('draft');
      setMgmtScheduleSuccess('Schedule cleared. Registration and voting are now closed until configured.');
    } catch (err: any) {
      setMgmtScheduleError(err?.message || 'Failed to clear schedule.');
    } finally {
      setIsSavingMgmtSchedule(false);
    }
  };

  const handleCreateElectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hasConfiguredElection) {
      setShowCreateElectionModal(false);
      setShowSingleElectionRuleModal(true);
      return;
    }
    if (!newElecTitle.trim() || !newElecOrg.trim()) {
      setSettingsError('Election Title and Organization Name are required.');
      return;
    }
    const isScratchOnlyNew = newElecVotingAuthMode === 'scratch_card_only';
    const schedValidation = validateElectionScheduleClient({
      startDate: newElecStartDate,
      endDate: newElecEndDate,
      voterRegistrationStartDate: isScratchOnlyNew ? '' : newElecRegStartDate,
      voterRegistrationEndDate: isScratchOnlyNew ? '' : newElecRegEndDate,
      votingAuthMode: newElecVotingAuthMode,
      requireCompleteVotingSchedule: false,
      requireCompleteRegistrationSchedule: false,
    });
    if (!schedValidation.valid) {
      setSettingsError(schedValidation.error || 'Please verify the election schedule dates and times.');
      return;
    }
    const hasAnyScheduleInput = Boolean(
      newElecStartDate || newElecEndDate || (!isScratchOnlyNew && (newElecRegStartDate || newElecRegEndDate))
    );
    setIsCreatingElection(true);
    setSettingsError(null);
    setSettingsNotice(null);
    try {
      const created = await createElection({
        title: newElecTitle.trim(),
        organization: newElecOrg.trim(),
        electionType: newElecType.trim() || undefined,
        description: newElecDesc.trim(),
        timeZone: 'Africa/Lagos',
        startDate: newElecStartDate ? watInputToUtcIso(newElecStartDate) || newElecStartDate : '',
        endDate: newElecEndDate ? watInputToUtcIso(newElecEndDate) || newElecEndDate : '',
        voterRegistrationStartDate:
          !isScratchOnlyNew && newElecRegStartDate
            ? watInputToUtcIso(newElecRegStartDate) || newElecRegStartDate
            : '',
        voterRegistrationEndDate:
          !isScratchOnlyNew && newElecRegEndDate
            ? watInputToUtcIso(newElecRegEndDate) || newElecRegEndDate
            : '',
        voterRegistrationProcess: newElecVoterRegProcess,
        votingAuthMode: newElecVotingAuthMode,
        status: hasAnyScheduleInput ? newElecStatus : 'draft',
        ballotInstructions: newElecBallotInst.trim() || 'Select one candidate for each position on your ballot. Double check your choices before final submission.',
        themeColor: newElecTheme || '#F36B14',
        logoUrl: newElecLogo.trim(),
        heroImageUrl: newElecHeroImg.trim() || '/voting_people_background.jpg',
        imageUrl: newElecHeroImg.trim() || '/voting_people_background.jpg',
        heroImageBrightness: newElecHeroBrightness ?? 130,
        heroImageOpacity: newElecHeroOpacity ?? 45,
        enforceOnePersonOneVote: newElecEnforceOnePerson,
        restrictVoterLogin: newElecRestrictLogin,
        allowPublicResults: newElecAllowPublicRes,
        showResultsAfterCloseOnly: newElecShowResCloseOnly,
      });

      setDeletionCompletionSummary(null);
      setSettingsNotice(
        hasAnyScheduleInput
          ? `New election "${created.title}" created successfully.`
          : `New election "${created.title}" created. Configure schedule dates in Election Management before opening registration or voting.`
      );
      setShowCreateElectionModal(false);
      setNewElecTitle('');
      setNewElecOrg('');
      setNewElecType('');
      setNewElecDesc('');
      setNewElecStartDate('');
      setNewElecEndDate('');
      setNewElecRegStartDate('');
      setNewElecRegEndDate('');
      setNewElecVotingAuthMode(normalizeCanonicalVotingMode(created.votingAuthMode || 'registered_voters'));
      handleSelectElectionToEdit(created);
    } catch (err: any) {
      setSettingsError(err.message || 'Failed to create election document.');
    } finally {
      setIsCreatingElection(false);
    }
  };

  const handleConfirmDeleteElection = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!electionToDelete) return;
    if (!isSuperAdminAccount) {
      setDeleteModalError('Only an authorized Super Administrator can delete the election.');
      return;
    }
    if (!deleteConfirmChecked) {
      setDeleteModalError('Please confirm that you have reviewed the warning and understand this action.');
      return;
    }
    const expectedTitle = (electionToDelete.title || '').trim();
    if (deleteConfirmTitle.trim() !== expectedTitle) {
      setDeleteModalError(`Please type the exact election name "${expectedTitle}" to confirm deletion.`);
      return;
    }
    if (!deletePassword.trim()) {
      setDeleteModalError('Please enter your current Super Admin password to authorize deletion.');
      return;
    }

    setIsDeletingElection(true);
    setDeleteModalError(null);
    setSettingsError(null);
    setSettingsNotice(null);
    try {
      const targetId = electionToDelete._id || electionToDelete.id;
      const result = await deleteElectionComplete({
        electionId: targetId,
        confirmChecked: deleteConfirmChecked,
        confirmTitle: deleteConfirmTitle.trim(),
        password: deletePassword,
      });
      setDeletionCompletionSummary(result);
      setSelectedElectionId(null);
      setElectionTitle('');
      setOrgName('');
      setStartDate('');
      setEndDate('');
      setVoterRegStartDate('');
      setVoterRegEndDate('');
      setMgmtRegStartDate('');
      setMgmtRegEndDate('');
      setMgmtStartDate('');
      setMgmtEndDate('');
      setMgmtStatus('draft');
      setSettingsNotice(`Election "${result.deletedElectionTitle}" and all associated operational records deleted cleanly.`);
      setElectionToDelete(null);
      setDeletePassword('');
      setDeleteConfirmTitle('');
      setDeleteConfirmChecked(false);
      setShowDeleteElectionModal(false);
    } catch (err: any) {
      setDeleteModalError(err.message || 'Failed to delete election record.');
    } finally {
      setIsDeletingElection(false);
    }
  };

  const handleActivateElection = async (targetElec: Election) => {
    const targetId = targetElec._id || targetElec.id;
    setIsActivatingElection(targetId);
    setSettingsError(null);
    setSettingsNotice(null);
    try {
      await activateElection(targetId);
      setSettingsNotice(`Election "${targetElec.title}" is now active system-wide.`);
      handleSelectElectionToEdit(targetElec);
    } catch (err: any) {
      setSettingsError(err.message || 'Failed to activate election.');
    } finally {
      setIsActivatingElection(null);
    }
  };

  const handleUpdateElectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsNotice(null);
    setSettingsError(null);
    setContextualFeedback('global-save', 'loading', 'Saving all settings system-wide...');

    let hasValidationError = false;

    // Validate required fields
    if (!electionTitle.trim()) {
      setContextualFeedback('title', 'error', 'Please enter a valid Election Title.');
      hasValidationError = true;
    }
    if (!orgName.trim()) {
      setContextualFeedback('organization', 'error', 'Please enter a valid Organization Name.');
      hasValidationError = true;
    }
    const fullSchedCheck = validateElectionScheduleClient({
      startDate,
      endDate,
      voterRegistrationStartDate: votingAuthMode === 'scratch_card_only' ? '' : voterRegStartDate,
      voterRegistrationEndDate: votingAuthMode === 'scratch_card_only' ? '' : voterRegEndDate,
      votingAuthMode,
      requireCompleteVotingSchedule: false,
      requireCompleteRegistrationSchedule: false,
    });
    if (!fullSchedCheck.valid) {
      const targetKey = fullSchedCheck.field === 'voterRegistrationStartDate'
        ? 'voterRegStartDate'
        : fullSchedCheck.field === 'voterRegistrationEndDate'
        ? 'voterRegEndDate'
        : fullSchedCheck.field || 'endDate';
      setContextualFeedback(targetKey, 'error', fullSchedCheck.error || 'Please check the schedule.');
      hasValidationError = true;
    }

    if (hasValidationError) {
      setContextualFeedback('global-save', 'error', 'Please enter a valid value.');
      setSettingsError('Please correct the highlighted validation errors above.');
      return;
    }

    try {
      const targetId = selectedElectionId || election._id || election.id;
      await updateElection({
        title: electionTitle.trim(),
        organization: orgName.trim(),
        electionType: electionType.trim() || undefined,
        description: electionDescription.trim(),
        timeZone: 'Africa/Lagos',
        startDate: startDate ? watInputToUtcIso(startDate) || startDate : '',
        endDate: endDate ? watInputToUtcIso(endDate) || endDate : '',
        voterRegistrationStartDate:
          votingAuthMode === 'scratch_card_only'
            ? voterRegStartDate || ''
            : voterRegStartDate
            ? watInputToUtcIso(voterRegStartDate) || voterRegStartDate
            : '',
        voterRegistrationEndDate:
          votingAuthMode === 'scratch_card_only'
            ? voterRegEndDate || ''
            : voterRegEndDate
            ? watInputToUtcIso(voterRegEndDate) || voterRegEndDate
            : '',
        voterRegistrationProcess,
        ...(!isVotingModeLocked ? { votingAuthMode } : {}),
        status: electionStatus,
        allowPublicResults,
        showResultsAfterCloseOnly,
        allowLiveSituationRoomResults,
        logoUrl: logoUrl.trim(),
        heroImageUrl: heroImageUrl.trim() || '/voting_people_background.jpg',
        imageUrl: heroImageUrl.trim() || '/voting_people_background.jpg',
        heroImageBrightness: heroImageBrightness ?? 130,
        heroImageOpacity: heroImageOpacity ?? 45,
        themeColor: themeColor.trim(),
        ballotInstructions: ballotInstructions.trim(),
        enforceOnePersonOneVote,
        enablePinVerification,
        maxLoginAttempts: Number(maxLoginAttempts) || 3,
        restrictVoterLogin,
      }, targetId);

      setContextualFeedback('global-save', 'success', 'Settings saved successfully and applied system-wide.');
      setContextualFeedback('branding-section', 'success', 'Branding Settings saved successfully.', 3500);
      setContextualFeedback('schedule-section', 'success', 'Election Schedule saved successfully.', 3500);
      setContextualFeedback('rules-section', 'success', 'Voting Rules & Security applied successfully.', 3500);
      setContextualFeedback('auth-methods-section', 'success', 'Voter Authentication Methods applied successfully.', 3500);
      setContextualFeedback('results-section', 'success', 'Results Visibility settings updated successfully.', 3500);
      setSettingsNotice('Election record updated successfully and applied system-wide.');
    } catch (err: any) {
      const isNetwork = (typeof navigator !== 'undefined' && !navigator.onLine) || 
        err.message?.toLowerCase().includes('network') || 
        err.message?.toLowerCase().includes('failed to fetch') || 
        err.message?.toLowerCase().includes('connection');
      const errMsg = isNetwork 
        ? 'Connection error. Unable to update settings.' 
        : (err.message ? err.message : 'Failed to save settings. Please try again.');
      setContextualFeedback('global-save', 'error', errMsg);
      setSettingsError(err.message || 'Failed to save settings.');
    }
  };

  const handleSaveSingleSetting = async (
    fieldKey: string,
    fieldLabel: string,
    fieldPatch: Partial<Election>,
    customSuccessMsg?: string
  ) => {
    setSettingsNotice(null);
    setSettingsError(null);

    // Contextual validation
    if (fieldKey === 'title' && (!fieldPatch.title || !fieldPatch.title.trim())) {
      setContextualFeedback('title', 'error', 'Please enter a valid Election Title.');
      return;
    }
    if (fieldKey === 'organization' && (!fieldPatch.organization || !fieldPatch.organization.trim())) {
      setContextualFeedback('organization', 'error', 'Please enter a valid Organization Name.');
      return;
    }
    if (fieldKey === 'startDate') {
      const sDate = fieldPatch.startDate ? new Date(fieldPatch.startDate) : new Date(startDate);
      if (isNaN(sDate.getTime())) {
        setContextualFeedback('startDate', 'error', 'Please select a valid Start Date.');
        return;
      }
      if (endDate) {
        const eDate = new Date(endDate);
        if (!isNaN(eDate.getTime()) && eDate <= sDate) {
          setContextualFeedback('startDate', 'error', 'Start date must be before End date.');
          return;
        }
      }
    }
    if (fieldKey === 'endDate') {
      const eDate = fieldPatch.endDate ? new Date(fieldPatch.endDate) : new Date(endDate);
      if (isNaN(eDate.getTime())) {
        setContextualFeedback('endDate', 'error', 'Please select a valid Closing Date.');
        return;
      }
      if (startDate) {
        const sDate = new Date(startDate);
        if (!isNaN(sDate.getTime()) && eDate <= sDate) {
          setContextualFeedback('endDate', 'error', 'Closing date must be after Start date.');
          return;
        }
      }
    }
    if (fieldKey === 'voterRegStartDate' || fieldKey === 'voterRegEndDate') {
      const regS = fieldPatch.voterRegistrationStartDate ? new Date(fieldPatch.voterRegistrationStartDate) : new Date(voterRegStartDate);
      const regE = fieldPatch.voterRegistrationEndDate ? new Date(fieldPatch.voterRegistrationEndDate) : new Date(voterRegEndDate);
      if (isNaN(regS.getTime())) {
        setContextualFeedback('voterRegStartDate', 'error', 'Please select a valid Opening Date.');
        return;
      }
      if (isNaN(regE.getTime()) || regE <= regS) {
        setContextualFeedback('voterRegEndDate', 'error', 'Closing date must be after Opening date.');
        return;
      }
    }

    setContextualFeedback(fieldKey, 'loading', 'Saving...');

    try {
      const targetId = selectedElectionId || election._id || election.id;
      await updateElection(fieldPatch, targetId);

      let successMsg = customSuccessMsg;
      if (!successMsg) {
        if (fieldKey === 'title') successMsg = 'Election Title updated successfully.';
        else if (fieldKey === 'organization') successMsg = 'Organization Name updated successfully.';
        else if (fieldKey === 'startDate') successMsg = 'Election Start Date saved successfully.';
        else if (fieldKey === 'endDate') successMsg = 'Election End Date saved successfully.';
        else if (fieldKey === 'status') {
          const statusLabels: Record<string, string> = {
            active: 'Active',
            upcoming: 'Upcoming',
            paused: 'Paused',
            closed: 'Closed',
          };
          const sLabel = statusLabels[fieldPatch.status || ''] || fieldPatch.status || 'Active';
          successMsg = `Election Status changed to ${sLabel}.`;
        }
        else if (fieldKey === 'ballotInstructions') successMsg = 'Ballot Configuration saved successfully.';
        else if (fieldKey === 'enforceOnePersonOneVote') successMsg = 'Voting Rules updated successfully.';
        else if (fieldKey === 'restrictVoterLogin') successMsg = 'Security Settings applied successfully.';
        else if (fieldKey === 'allowPublicResults' || fieldKey === 'showResultsAfterCloseOnly' || fieldKey === 'allowLiveSituationRoomResults') successMsg = 'Results Visibility settings updated successfully.';
        else if (fieldKey === 'heroImageUrl' || fieldKey === 'imageUrl') successMsg = 'Background Image saved successfully.';
        else if (fieldKey === 'description' || fieldKey === 'logoUrl' || fieldKey === 'themeColor') successMsg = 'Branding Settings saved successfully.';
        else successMsg = `${fieldLabel} updated successfully.`;
      }

      setContextualFeedback(fieldKey, 'success', successMsg);
      setSettingsNotice(`Successfully updated and saved "${fieldLabel}" system-wide.`);
    } catch (err: any) {
      const isNetwork = (typeof navigator !== 'undefined' && !navigator.onLine) || 
        err.message?.toLowerCase().includes('network') || 
        err.message?.toLowerCase().includes('failed to fetch') || 
        err.message?.toLowerCase().includes('connection');
      const errMsg = isNetwork 
        ? 'Connection error. Unable to update settings.' 
        : (err.message ? err.message : 'Failed to save settings. Please try again.');
      setContextualFeedback(fieldKey, 'error', errMsg);
      setSettingsError(err.message || `Failed to update "${fieldLabel}".`);
    }
  };

  const handleSaveSection = async (
    sectionKey: string,
    sectionTitle: string,
    sectionPatch: Partial<Election>,
    customSuccessMsg?: string
  ) => {
    setSettingsNotice(null);
    setSettingsError(null);

    // Section validations
    if (sectionKey === 'branding-section') {
      if (!sectionPatch.title || !sectionPatch.title.trim()) {
        setContextualFeedback('title', 'error', 'Please enter a valid Election Title.');
        setContextualFeedback(sectionKey, 'error', 'Please enter a valid Election Title.');
        return;
      }
      if (!sectionPatch.organization || !sectionPatch.organization.trim()) {
        setContextualFeedback('organization', 'error', 'Please enter a valid Organization Name.');
        setContextualFeedback(sectionKey, 'error', 'Please enter a valid Organization Name.');
        return;
      }
    }

    if (sectionKey === 'schedule-section') {
      const schedCheck = validateElectionScheduleClient({
        startDate: sectionPatch.startDate !== undefined ? sectionPatch.startDate : startDate,
        endDate: sectionPatch.endDate !== undefined ? sectionPatch.endDate : endDate,
        voterRegistrationStartDate: votingAuthMode === 'scratch_card_only' ? '' : voterRegStartDate,
        voterRegistrationEndDate: votingAuthMode === 'scratch_card_only' ? '' : voterRegEndDate,
        votingAuthMode,
        requireCompleteVotingSchedule: false,
      });
      if (!schedCheck.valid) {
        const fbField = schedCheck.field === 'voterRegistrationStartDate'
          ? 'voterRegStartDate'
          : schedCheck.field === 'voterRegistrationEndDate'
          ? 'voterRegEndDate'
          : schedCheck.field || 'endDate';
        setContextualFeedback(fbField, 'error', schedCheck.error || 'Please check schedule dates.');
        setContextualFeedback(sectionKey, 'error', schedCheck.error || 'Please check schedule dates.');
        return;
      }
    }

    if (sectionKey === 'voterReg-section') {
      const regCheck = validateElectionScheduleClient({
        startDate,
        endDate,
        voterRegistrationStartDate:
          sectionPatch.voterRegistrationStartDate !== undefined
            ? sectionPatch.voterRegistrationStartDate
            : voterRegStartDate,
        voterRegistrationEndDate:
          sectionPatch.voterRegistrationEndDate !== undefined
            ? sectionPatch.voterRegistrationEndDate
            : voterRegEndDate,
        votingAuthMode,
        requireCompleteRegistrationSchedule: false,
      });
      if (!regCheck.valid) {
        const fbField = regCheck.field === 'voterRegistrationStartDate'
          ? 'voterRegStartDate'
          : 'voterRegEndDate';
        setContextualFeedback(fbField, 'error', regCheck.error || 'Please check registration dates.');
        setContextualFeedback(sectionKey, 'error', regCheck.error || 'Please check registration dates.');
        return;
      }
    }

    if (sectionKey === 'auth-methods-section') {
      const pin = sectionPatch.enablePinVerification !== undefined ? sectionPatch.enablePinVerification : enablePinVerification;
      if (!pin) {
        setContextualFeedback(sectionKey, 'error', 'Voting Access Code verification must remain enabled for voter security.');
        return;
      }
    }

    setContextualFeedback(sectionKey, 'loading', `Saving ${sectionTitle}...`);

    try {
      const targetId = selectedElectionId || election._id || election.id;
      await updateElection(sectionPatch, targetId);

      const msg = customSuccessMsg || `${sectionTitle} saved successfully.`;
      setContextualFeedback(sectionKey, 'success', msg);
      setSettingsNotice(msg);
    } catch (err: any) {
      const isNetwork = (typeof navigator !== 'undefined' && !navigator.onLine) || 
        err.message?.toLowerCase().includes('network') || 
        err.message?.toLowerCase().includes('failed to fetch') || 
        err.message?.toLowerCase().includes('connection');
      const errMsg = isNetwork 
        ? 'Connection error. Unable to update settings.' 
        : (err.message ? err.message : `Failed to save ${sectionTitle}. Please try again.`);
      setContextualFeedback(sectionKey, 'error', errMsg);
      setSettingsError(err.message || `Failed to update ${sectionTitle}.`);
    }
  };

  const handleConfirmResetSettings = async () => {
    try {
      setIsResettingSettings(true);
      setContextualFeedback('reset-settings', 'loading', 'Resetting system settings...');
      setSettingsNotice(null);
      setSettingsError(null);
      await resetElectionSettings();
      setContextualFeedback('reset-settings', 'success', 'Settings reset to default configuration successfully and applied system-wide.');
      setSettingsNotice('Settings reset to default configuration successfully and applied system-wide.');
      setShowResetConfirmModal(false);
    } catch (err: any) {
      setContextualFeedback('reset-settings', 'error', err.message ? err.message : 'Failed to reset settings.');
      setSettingsError(err.message || 'Failed to reset settings.');
    } finally {
      setIsResettingSettings(false);
    }
  };

  const openEditStaffModal = (st: Staff) => {
    setEditingStaffModal(st);
    setEditStaffId(st.staffId || '');
    setEditStaffName(st.name);
    setEditStaffEmail(st.email);
    setEditStaffUsername(st.username || st.email.split('@')[0]);
    setEditStaffPassword(st.password || st.staffId || '');
    setEditStaffPhone(st.phone || '');
    setEditStaffDepartment(st.department || 'Electoral Commission');
    setEditStaffRole(st.role || 'Electoral Officer');
    setEditStaffStatus(st.status || 'active');
    setEditStaffAvatarUrl(st.avatarUrl || '');
    setEditStaffError(null);
    setEditStaffSuccess(null);
  };

  const handleUpdateStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaffModal) return;

    if (authSession.role !== 'admin') {
      setEditStaffError('Access Denied: Only authorized Admins and Super Admins can edit staff accounts.');
      return;
    }

    setEditStaffError(null);
    setEditStaffSuccess(null);

    const cleanStaffId = editStaffId.trim() || editingStaffModal.staffId || 'STF-2026-0001';
    const cleanName = editStaffName.trim();
    const cleanEmail = editStaffEmail.trim().toLowerCase();
    const cleanUsername = (editStaffUsername.trim() || editStaffEmail.trim().split('@')[0]).toLowerCase();
    const passwordToSave = editStaffPassword.trim() || cleanStaffId;

    if (!cleanName || !cleanEmail) {
      setEditStaffError('Full Name and Email Address are required.');
      return;
    }

    // 1. Check whether email already exists in other staff accounts
    const duplicateInStaff = staffList.some(
      (s) => s.id !== editingStaffModal.id && s.email && s.email.trim().toLowerCase() === cleanEmail
    );
    if (duplicateInStaff) {
      setEditStaffError('This email address is already registered to a staff account.');
      return;
    }

    // 2. Check whether email already exists in admin table (Cross-system validation)
    const duplicateInAdmin = admins.some(
      (a) => a.email && a.email.trim().toLowerCase() === cleanEmail
    );
    if (duplicateInAdmin) {
      setEditStaffError('This email address is already in use within the system and cannot be registered again.');
      return;
    }

    if (editStaffPhone.trim() && !isValidNigerianPhone(editStaffPhone.trim())) {
      setEditStaffError('Please enter a valid 11-digit Nigerian phone number (e.g. 08012345678 or +2348012345678).');
      return;
    }

    setIsUpdatingStaff(true);

    try {
      await updateStaff(editingStaffModal.id, {
        staffId: cleanStaffId,
        name: cleanName,
        email: cleanEmail,
        username: cleanUsername,
        password: passwordToSave,
        phone: editStaffPhone.trim() ? formatNigerianPhone(editStaffPhone.trim()) : 'N/A',
        department: editStaffDepartment.trim() || 'Electoral Commission',
        role: editStaffRole.trim() || 'Electoral Officer',
        status: editStaffStatus,
        avatarUrl: editStaffAvatarUrl.trim(),
      });

      setIsUpdatingStaff(false);
      setEditingStaffModal(null);
      setEditStaffSuccess(null);
    } catch (err: any) {
      setIsUpdatingStaff(false);
      setEditStaffError(err.message || 'Failed to update staff account.');
    }
  };

  const handleToggleStaffStatusSubmit = async (st: Staff) => {
    if (authSession.role !== 'admin') {
      alert('Access Denied: Only authorized Admins and Super Admins can enable or disable staff accounts.');
      return;
    }

    const nextStatus: 'active' | 'disabled' = st.status === 'disabled' ? 'active' : 'disabled';
    try {
      await toggleStaffStatus(st.id, nextStatus);
    } catch (err: any) {
      alert(`Failed to update staff status: ${err.message}`);
    }
  };

  const handleDeleteStaffConfirm = async () => {
    if (!deletingStaffModal) return;

    if (authSession.role !== 'admin') {
      alert('Access Denied: Only authorized Admins and Super Admins can delete staff accounts.');
      setDeletingStaffModal(null);
      return;
    }

    try {
      await deleteStaff(deletingStaffModal.id);
      setDeletingStaffModal(null);
    } catch (err: any) {
      alert(`Failed to delete staff account: ${err.message}`);
    }
  };

  const handleAddStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddStaffError(null);
    setAddStaffSuccess(null);
    if (!staffName.trim() || !staffEmail.trim()) {
      setAddStaffError('Staff Full Name and Email Address are required.');
      return;
    }

    const cleanEmail = staffEmail.trim().toLowerCase();

    // 1. Check whether email already exists in staff table
    const duplicateInStaff = staffList.some((s) => s.email && s.email.trim().toLowerCase() === cleanEmail);
    if (duplicateInStaff) {
      setAddStaffError('This email address is already registered to a staff account.');
      return;
    }

    // 2. Check whether email already exists in admin table (Cross-system validation)
    const duplicateInAdmin = admins.some((a) => a.email && a.email.trim().toLowerCase() === cleanEmail);
    if (duplicateInAdmin) {
      setAddStaffError('This email address is already in use within the system and cannot be registered again.');
      return;
    }

    if (staffPhone.trim() && !isValidNigerianPhone(staffPhone.trim())) {
      setAddStaffError('Please enter a valid 11-digit Nigerian phone number (e.g. 08012345678 or +2348012345678).');
      return;
    }

    const finalStaffId = staffIdInput.trim() || generateUniqueStaffId();
    const finalPassword = finalStaffId;

    setIsRegisteringStaff(true);
    try {
      await registerStaff({
        staffId: finalStaffId,
        name: staffName.trim(),
        email: cleanEmail,
        username: staffUsername.trim() || cleanEmail.split('@')[0],
        password: finalPassword,
        phone: staffPhone.trim() ? formatNigerianPhone(staffPhone.trim()) : 'N/A',
        department: staffDept.trim() || 'Electoral Commission Office',
        role: staffRole.trim() || 'Electoral Officer',
        status: staffStatus,
        avatarUrl: staffAvatarUrl.trim() || undefined,
      });

      setStaffIdInput('');
      setStaffName('');
      setStaffEmail('');
      setStaffUsername('');
      setStaffPassword('');
      setStaffPhone('');
      setStaffDept('Electoral Commission Office');
      setStaffRole('Electoral Officer');
      setStaffStatus('active');
      setStaffAvatarUrl('');
      setAddStaffError(null);
      setAddStaffSuccess(null);
      setShowAddStaffModal(false);
    } catch (err: any) {
      setAddStaffError(err.message || 'Failed to save staff account to database.');
    } finally {
      setIsRegisteringStaff(false);
    }
  };

  const filteredStaff = staffList.filter((st) => {
    if (!st) return false;
    const term = staffSearchTerm.toLowerCase();
    const nameStr = (st.name || '').toLowerCase();
    const emailStr = (st.email || '').toLowerCase();
    const staffIdStr = (st.staffId || '').toLowerCase();
    const matchesSearch =
      nameStr.includes(term) ||
      emailStr.includes(term) ||
      staffIdStr.includes(term) ||
      (st.username && st.username.toLowerCase().includes(term)) ||
      (st.department && st.department.toLowerCase().includes(term)) ||
      (st.role && st.role.toLowerCase().includes(term)) ||
      (st.phone && st.phone.includes(staffSearchTerm));

    const matchesStatus =
      staffStatusFilter === 'all' ||
      (staffStatusFilter === 'active' && st.status !== 'disabled') ||
      (staffStatusFilter === 'disabled' && st.status === 'disabled');

    return matchesSearch && matchesStatus;
  });

  const handleAddPosSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawTitle = posTitle.trim();
    if (!rawTitle) {
      setAddPosError('Position title is required.');
      return;
    }

    // Check if position title already exists in the current register (case-insensitive, trimmed)
    const normalizedInput = rawTitle.replace(/\s+/g, ' ').toLowerCase();
    const existingPosition = positions.find((p) => {
      const pTitle = (p.title || (p as any).position_name || '').trim().replace(/\s+/g, ' ').toLowerCase();
      return pTitle === normalizedInput;
    });

    if (existingPosition) {
      const errorMsg = `The position "${rawTitle}" already exists and cannot be registered again.`;
      setAddPosError(errorMsg);
      setPosTabNotice({
        type: 'error',
        message: errorMsg,
      });
      return;
    }

    try {
      setIsAddingPos(true);
      setAddPosError(null);
      await addPosition(rawTitle, posDesc.trim() || 'Executive contest office.', posDisplayOrder || positions.length + 1);
      setPosTabNotice({
        type: 'success',
        message: 'Elective position registered successfully.',
      });
      setPosTitle('');
      setPosDesc('');
      setPosDisplayOrder(positions.length + 2);
      setAddPosError(null);
      setShowAddPosModal(false);
    } catch (err: any) {
      const errMsg = err.message || `The position "${rawTitle}" already exists and cannot be registered again.`;
      setAddPosError(errMsg);
      setPosTabNotice({
        type: 'error',
        message: errMsg,
      });
    } finally {
      setIsAddingPos(false);
    }
  };

  const filteredVoters = voters.filter((v) => {
    if (!v) return false;
    const term = voterSearchTerm.toLowerCase();
    const nameStr = (v.name || '').toLowerCase();
    const idStr = (v.voterId || '').toLowerCase();
    const deptStr = (v.department || '').toLowerCase();
    const emailStr = (v.email || '').toLowerCase();
    const matchesSearch =
      nameStr.includes(term) ||
      idStr.includes(term) ||
      deptStr.includes(term) ||
      emailStr.includes(term);

    const matchesStatus =
      voterStatusFilter === 'all' ||
      (voterStatusFilter === 'voted' && v.hasVoted) ||
      (voterStatusFilter === 'unvoted' && !v.hasVoted);

    return matchesSearch && matchesStatus;
  });

  const adminRoleLabelText =
    (authSession.user as Admin)?.role === 'super_admin' ? 'Super Admin' : 'Administrator';
  const isSuperAdminAccount = (authSession.user as Admin)?.role === 'super_admin';

  return (
    <div className="admin-dashboard-shell min-h-screen w-full bg-[#F5F7FC] text-[#101B38] flex flex-col animate-in fade-in duration-300">
      {/* FULL-WIDTH ORANGE COMMAND HEADER */}
      <AdminHeader
        activeSubTab={activeSubTab}
        election={election}
        isWorkClosed={isWorkClosed}
        onToggleWorkClosed={toggleWorkClosed}
        onToggleSidebar={() => setIsSidebarCollapsed((prev) => !prev)}
        onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
        adminName={(authSession.user as Admin)?.name || 'System Administrator'}
        adminRoleLabel={adminRoleLabelText}
        adminEmail={(authSession.user as Admin)?.email}
        isSuperAdmin={isSuperAdminAccount}
        auditLogs={auditLogs}
        pendingTasks={resolvedCommandTasks.filter((t) => t.status === 'pending')}
        onNavigateTab={(tab) => setActiveSubTab(tab)}
        onRefreshData={async () => {
          await fetchFreshData(false);
          await fetchCommandSummary();
        }}
        onViewLiveResults={onViewResults}
        onOpenBackup={() => setIsBackupModalOpen(true)}
        onOpenProfileModal={() => setShowProfileModal(true)}
        onLogout={() => {
          logout();
          onNavigate?.('dashboard');
        }}
        canOpenSituationRoom={canOpenSituationRoom}
        onOpenSituationRoom={handleOpenSituationRoom}
      />

      {/* WORKSPACE BODY: WHITE LEFT SIDEBAR + LIGHT GREY COMMAND CANVAS */}
      <div className="flex flex-1 min-h-0 items-start">
        <AdminSidebar
          activeSubTab={activeSubTab}
          onSelectTab={(tab) => setActiveSubTab(tab)}
          onLogout={() => {
            logout();
            onNavigate?.('dashboard');
          }}
          isCollapsed={isSidebarCollapsed}
          isMobileOpen={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          votingAuthMode={election?.votingAuthMode}
        />

        <div className="flex-1 min-w-0 relative p-4 sm:p-6 lg:p-7 space-y-5">
          {/* ANIMATED FLOATING ACTION REQUIRED NOTIFICATION (OVERVIEW) */}
          {activeSubTab === 'overview' && (
            <ActionRequiredNotification
              task={activeActionNotificationTask}
              onReviewNow={(tab) => setActiveSubTab(tab)}
              onRemindLater={handleRemindLaterTask}
              onDismiss={handleDismissActionTask}
            />
          )}

          {/* CONTEXTUAL BACK BREADCRUMB & SUB-MODULE SWITCHER ON INNER PAGES */}
          {activeSubTab !== 'overview' && (
            <div className="bg-white border border-[#E2E8F5] rounded-2xl px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setActiveSubTab('overview')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF2E5] hover:bg-[#FF6900] text-[#F45100] hover:text-white text-xs font-extrabold transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Command Console</span>
                </button>

                {['voters', 'credential_hub', 'approval_centre'].includes(activeSubTab) && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('voters')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'voters'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Voter Master Directory
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('credential_hub')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'credential_hub'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Registration &amp; Credentials
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('approval_centre')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'approval_centre'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Approval &amp; Distribution Centre
                    </button>
                  </div>
                )}

                {['audit', 'checkouts'].includes(activeSubTab) && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('audit')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'audit'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Audit &amp; Auth Logs
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('checkouts')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'checkouts'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Ballot Checkouts &amp; Receipts ({checkouts.length})
                    </button>
                  </div>
                )}

                {['scratch_cards', 'team_lead_scratch_requests'].includes(activeSubTab) && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('scratch_cards')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'scratch_cards'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Scratch Card Inventory
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('team_lead_scratch_requests')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'team_lead_scratch_requests'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Team Lead Requests ({pendingScratchRequestsCount})
                    </button>
                  </div>
                )}

                {['sms_centre', 'delegates'].includes(activeSubTab) && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('sms_centre')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'sms_centre'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Voter Credentials &amp; SMS Centre
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('delegates')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'delegates'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Delegate Approvals &amp; Invitations
                    </button>
                  </div>
                )}

                {['election_management', 'positions', 'banners'].includes(activeSubTab) && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('election_management')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'election_management'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Elections Registry
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('positions')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'positions'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Elective Positions ({positions.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('banners')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'banners'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Hero Banners ({allHeroBanners.length})
                    </button>
                  </div>
                )}

                {['voting_config', 'reg_settings', 'team_leads'].includes(activeSubTab) && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('voting_config')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'voting_config'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Voting Method &amp; Rules
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('reg_settings')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'reg_settings'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Registration Channels
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('team_leads')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'team_leads'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Electoral Team Leads
                    </button>
                  </div>
                )}

                {['system_settings', 'admin', 'cost_calculator'].includes(activeSubTab) && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('system_settings')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'system_settings'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      System Settings &amp; Backups
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('admin')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeSubTab === 'admin'
                          ? 'bg-[#FF6900] text-white'
                          : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                      }`}
                    >
                      Admin Accounts ({admins.length})
                    </button>
                    {isSuperAdminAccount && (
                      <button
                        type="button"
                        onClick={() => setActiveSubTab('cost_calculator')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                          activeSubTab === 'cost_calculator'
                            ? 'bg-[#FF6900] text-white'
                            : 'bg-[#F5F7FC] text-[#101B38] hover:bg-[#FFF2E5]'
                        }`}
                      >
                        Election Cost Calculator
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-[#5B6783] font-medium hidden sm:inline">Active Election:</span>
                <span className="px-2.5 py-1 rounded-lg bg-[#F5F7FC] border border-[#E2E8F5] font-bold text-[#101B38] truncate max-w-[220px]">
                  {election?.title}
                </span>
              </div>
            </div>
          )}

          {/* SUB TAB: SYSTEM OVERVIEW */}
          {activeSubTab === 'overview' && (
            <AdminOverviewAnalytics
              systemStats={systemStats}
              election={election}
              positions={positions}
              candidates={candidates}
              voters={voters}
              staffList={staffList}
              checkouts={checkouts}
              auditLogs={auditLogs}
              commandMetrics={resolvedCommandMetrics}
              commandTasks={resolvedCommandTasks}
              systemStatusInfo={resolvedSystemStatus}
              onRegisterVoter={() => {
                if (isScratchCardMode(election?.votingAuthMode)) {
                  notifyCrudFeedback('error', INACTIVE_REGISTRATION_WORKFLOW_MESSAGE);
                  return;
                }
                if (!staffRegistrationEnabled) {
                  notifyCrudFeedback(
                    'error',
                    'Staff-Assisted Voter Registration is currently disabled in Registration Channels.'
                  );
                  return;
                }
                setShowAdminVoterRegisterModal(true);
              }}
              onNavigateTab={(tab) => setActiveSubTab(tab)}
              onOpenBackup={() => setIsBackupModalOpen(true)}
              hasConfiguredElection={hasConfiguredElection}
              onStartNewElection={openCreateElectionWorkflow}
              canOpenSituationRoom={canOpenSituationRoom}
              onOpenSituationRoom={handleOpenSituationRoom}
              onViewResults={onViewResults}
            />
          )}

      {/* SUB TAB: REGISTRATION CHANNEL MANAGEMENT */}
      {activeSubTab === 'reg_settings' && <RegistrationManagementPanel />}

      {/* SUB TAB: ELECTORAL TEAM LEADS */}
      {activeSubTab === 'team_leads' && <ElectoralTeamLeadsPanel />}

      {/* SUB TAB: DELEGATE SUBMISSIONS, APPROVAL & MONITORING */}
      {activeSubTab === 'delegates' && <DelegateApprovalMonitoringPanel />}

      {/* SUB TAB: SMS NOTIFICATION CENTRE */}
      {activeSubTab === 'sms_centre' && <SmsNotificationCentrePanel />}

      {/* SUB TAB: ELECTION COST CALCULATOR (SUPER ADMIN) */}
      {activeSubTab === 'cost_calculator' && <ElectionCostCalculatorPanel />}

      {/* SUB TAB: SCRATCH CARD GENERATOR & INVENTORY */}
      {activeSubTab === 'scratch_cards' && (
        <ScratchCardManagementPanel
          onNavigateToConfig={() => {
            setActiveSubTab('election');
            setSettingsPanelTab('security');
          }}
        />
      )}

      {/* SUB TAB: TEAM LEAD SCRATCH CARD REQUESTS & DISTRIBUTION */}
      {activeSubTab === 'team_lead_scratch_requests' && <TeamLeadScratchRequestsPanel />}

      {/* SUB TAB: TEAM LEAD DELEGATE APPROVAL & DISTRIBUTION CENTRE */}
      {activeSubTab === 'approval_centre' && <TeamLeadApprovalCentrePanel />}

      {/* SUB TAB: VOTER REGISTRATION & CREDENTIAL MANAGEMENT HUB */}
      {activeSubTab === 'credential_hub' && <CredentialManagementPanel />}

      {/* SUB TAB: HERO BANNER MANAGEMENT */}
      {activeSubTab === 'banners' && <HeroBannerManager />}

      {/* SUB TAB: ELECTION REPORTS, RESULTS & CERTIFICATE MANAGEMENT CENTRE */}
      {activeSubTab === 'reports_certificates' && (
        <ElectionReportsCertificateCentre initialSection="election_reports" />
      )}

      {/* SUB TAB: DEDICATED CERTIFICATES SECTION */}
      {activeSubTab === 'certificates' && (
        <ElectionReportsCertificateCentre initialSection="winner_certificates" />
      )}

      {/* SUB TAB: ELECTION CONFIG & GLOBAL SETTINGS */}
      {activeSubTab === 'election' && (
        <div className="space-y-5">
          {/* Executive Control Header & Action Bar */}
          <div className="bg-white border border-[#111111]/10 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="min-w-0 space-y-1.5">
                <h3 className="text-lg sm:text-xl font-extrabold text-[#111111] tracking-tight flex items-center gap-2.5">
                  <Sliders className="w-5 h-5 text-[#F36B14] shrink-0" />
                  <span className="truncate">Election Schedule, Backgrounds & Global Settings</span>
                </h3>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#111111]/70 font-medium tabular-nums">
                  <span className="font-semibold text-[#111111] truncate max-w-[260px]">
                    {electionTitle || election.title}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Voting:{' '}
                    <strong className={electionStatus === 'active' ? 'text-emerald-700' : electionStatus === 'paused' ? 'text-amber-700' : 'text-[#111111]'}>
                      {electionStatus === 'active'
                        ? 'Active (Open)'
                        : electionStatus === 'upcoming'
                        ? 'Upcoming'
                        : electionStatus === 'paused'
                        ? 'Paused'
                        : 'Closed'}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Registration:{' '}
                    <strong className={isVoterRegistrationOpen ? 'text-emerald-700' : 'text-[#C2510A]'}>
                      {isVoterRegistrationOpen ? 'Open' : 'Closed'}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Voting Method:{' '}
                    <strong className="text-[#C2510A]">
                      {getVotingModeMeta(votingAuthMode).shortLabel}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Enrollment: <strong className="text-[#111111]">{voterRegistrationProcess === 'without_biometrics' ? 'Standard Credentials' : 'Biometric Enforced'}</strong>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveSubTab('banners')}
                  className="admin-cmd-btn admin-cmd-btn-surface min-h-[40px] px-3.5 py-2 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Image className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                  <span>Hero Banners</span>
                </button>
                <button
                  type="button"
                  onClick={openCreateElectionWorkflow}
                  className="admin-cmd-btn admin-cmd-btn-primary min-h-[40px] px-3.5 py-2 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 text-white shrink-0" />
                  <span>New Election</span>
                </button>
                <ContextualFeedbackBadge feedback={fieldFeedback['reset-settings']} />
                <button
                  type="button"
                  onClick={() => setShowResetConfirmModal(true)}
                  disabled={isResettingSettings}
                  className="admin-cmd-btn admin-cmd-btn-soft min-h-[40px] px-3.5 py-2 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                  title="Restore default election configuration"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Reset Defaults</span>
                </button>
              </div>
            </div>

            {/* Segmented Section Navigator */}
            <div className="pt-3 border-t border-[#111111]/8 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
              {(
                [
                  { id: 'all', label: 'All Controls', icon: LayoutGrid },
                  { id: 'identity', label: 'Identity', icon: Building },
                  { id: 'schedule', label: 'Schedule & Registration', icon: Calendar },
                  { id: 'security', label: 'Ballot & Security', icon: ShieldCheck },
                  { id: 'results', label: 'Results Visibility', icon: BarChart3 },
                ] as const
              ).map((tab) => {
                const TabIcon = tab.icon;
                const active = settingsPanelTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSettingsPanelTab(tab.id)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#F36B14] text-white shadow-xs'
                        : 'bg-[#111111]/[0.04] text-[#111111]/80 hover:bg-[#FFF1E6] hover:text-[#C2510A]'
                    }`}
                  >
                    <TabIcon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white' : 'text-[#F36B14]'}`} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {settingsNotice && (
            <div className="p-3.5 rounded-xl bg-white border border-emerald-600/25 text-[#111111] text-xs font-semibold flex items-center gap-2.5 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{settingsNotice}</span>
            </div>
          )}

          {settingsError && (
            <div className="p-3.5 rounded-xl bg-white border border-[#DC2626]/35 text-[#DC2626] text-xs font-semibold flex items-center gap-2.5 animate-in fade-in">
              <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
              <span>{settingsError}</span>
            </div>
          )}

          <form onSubmit={handleUpdateElectionSubmit} className="space-y-5 text-sm">
            {/* Panel 1: Election Identity & Branding */}
            {(settingsPanelTab === 'all' || settingsPanelTab === 'identity') && (
              <section className="bg-white border border-[#111111]/10 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#111111]/8 bg-[#FAFAFA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-extrabold text-[#111111] flex items-center gap-2">
                      <Building className="w-4 h-4 text-[#F36B14] shrink-0" />
                      <span>01. Election Identity & Branding</span>
                    </h4>
                    <p className="text-xs text-[#111111]/65 mt-0.5">
                      Official portal title, organizing institution, and public description shown on voter cards and ballots.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <ContextualFeedbackBadge feedback={fieldFeedback['branding-section']} />
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveSection(
                          'branding-section',
                          'Branding Settings',
                          {
                            title: electionTitle.trim(),
                            organization: orgName.trim(),
                            electionType: electionType.trim() || undefined,
                            description: electionDescription.trim(),
                          },
                          'Election Identity & Branding settings saved successfully.'
                        )
                      }
                      disabled={fieldFeedback['branding-section']?.type === 'loading'}
                      className="admin-cmd-btn admin-cmd-btn-primary min-h-[38px] px-4 py-1.5 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {fieldFeedback['branding-section']?.type === 'loading' ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                      )}
                      <span>Save Identity</span>
                    </button>
                  </div>
                </div>

                <div className="p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-[#111111]">
                        Election Title <span className="text-[#F36B14]">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={electionTitle}
                        onChange={(e) => {
                          setElectionTitle(e.target.value);
                          if (fieldFeedback['title']?.type === 'error') {
                            setFieldFeedback((prev) => {
                              const n = { ...prev };
                              delete n['title'];
                              return n;
                            });
                          }
                        }}
                        placeholder="e.g. 2026 General Student Union Election"
                        className={`w-full bg-white border ${fieldFeedback['title']?.type === 'error' ? 'border-[#DC2626] ring-2 ring-[#DC2626]/20' : 'border-[#111111]/15'} rounded-lg px-3.5 py-2.5 text-sm text-[#111111] focus:outline-none focus:border-[#F36B14] transition`}
                      />
                      {fieldFeedback['title']?.type === 'error' && (
                        <p className="text-xs text-[#DC2626] font-semibold flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{fieldFeedback['title'].message}</span>
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-[#111111]">
                        Institution / Organization Name <span className="text-[#F36B14]">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={orgName}
                        onChange={(e) => {
                          setOrgName(e.target.value);
                          if (fieldFeedback['organization']?.type === 'error') {
                            setFieldFeedback((prev) => {
                              const n = { ...prev };
                              delete n['organization'];
                              return n;
                            });
                          }
                        }}
                        placeholder="e.g. G-VOX Electoral Commission"
                        className={`w-full bg-white border ${fieldFeedback['organization']?.type === 'error' ? 'border-[#DC2626] ring-2 ring-[#DC2626]/20' : 'border-[#111111]/15'} rounded-lg px-3.5 py-2.5 text-sm text-[#111111] focus:outline-none focus:border-[#F36B14] transition`}
                      />
                      {fieldFeedback['organization']?.type === 'error' && (
                        <p className="text-xs text-[#DC2626] font-semibold flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{fieldFeedback['organization'].message}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-[#111111]">
                      Election Type <span className="text-[#111111]/45 font-normal">(e.g. Executive Council, Association, Alumni, Delegate Congress)</span>
                    </label>
                    <input
                      type="text"
                      value={electionType}
                      onChange={(e) => setElectionType(e.target.value)}
                      placeholder="e.g. Annual General Assembly / Executive Council Election"
                      className="w-full bg-white border border-[#111111]/15 rounded-lg px-3.5 py-2.5 text-sm text-[#111111] focus:outline-none focus:border-[#F36B14] transition"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-[#111111]">Election Description</label>
                    <textarea
                      rows={2}
                      value={electionDescription}
                      onChange={(e) => setElectionDescription(e.target.value)}
                      placeholder="Provide a clear summary of the election purpose and scope..."
                      className="w-full bg-white border border-[#111111]/15 rounded-lg px-3.5 py-2.5 text-sm text-[#111111] focus:outline-none focus:border-[#F36B14] transition"
                    />
                  </div>
                </div>
              </section>
            )}

            {/* Panel 1B: SELECT ELECTION VOTING METHOD */}
            {(settingsPanelTab === 'all' || settingsPanelTab === 'schedule' || settingsPanelTab === 'security') && (
              <section className="bg-white border border-[#F36B14]/25 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#111111]/8 bg-[#FAFAFA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-extrabold text-[#111111] flex flex-wrap items-center gap-2 uppercase tracking-wide">
                      <Ticket className="w-4 h-4 text-[#F36B14] shrink-0" />
                      <span>SELECT ELECTION VOTING METHOD</span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold normal-case tracking-normal text-[#C2510A] bg-[#FFF1E6] border border-[#F36B14]/25 px-2 py-0.5 rounded-md">
                        <CheckCircle2 className="w-3 h-3 text-[#F36B14]" />
                        <span>Synced with Start New Election</span>
                      </span>
                    </h4>
                    <p className="text-xs text-[#111111]/65 mt-0.5">
                      Mandatory pre-activation selection governing registration, credential issuance, SMSLive247 notices, and ballot login — synchronized simultaneously with Super Admin Cycle Setup.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <ContextualFeedbackBadge feedback={fieldFeedback['votingAuthMode']} />
                    {(isScratchCardOnlyMode(votingAuthMode) || votingAuthMode === 'scratch_card') && (
                      <button
                        type="button"
                        onClick={() => setActiveSubTab('scratch_cards')}
                        className="admin-cmd-btn admin-cmd-btn-primary min-h-[38px] px-4 py-1.5 text-xs font-extrabold gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Ticket className="w-3.5 h-3.5 text-white shrink-0" />
                        <span>GENERATE SCRATCH CARDS</span>
                      </button>
                    )}
                    {isScratchCardPhoneMode(votingAuthMode) && (
                      <button
                        type="button"
                        onClick={() => setActiveSubTab('approval_centre')}
                        className="admin-cmd-btn admin-cmd-btn-primary min-h-[38px] px-4 py-1.5 text-xs font-extrabold gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-white shrink-0" />
                        <span>OPEN APPROVAL CENTRE</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-5 space-y-4">
                  {isVotingModeLocked && (
                    <div className="p-3.5 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#C2510A] font-semibold">
                      <div className="flex items-start gap-2.5">
                        <Lock className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
                        <span>{votingModeLockReason}</span>
                      </div>
                      {canSuperAdminOverride && (
                        <button
                          type="button"
                          onClick={() => {
                            setOverrideTargetMode(votingAuthMode);
                            setOverrideReason('');
                            setOverrideError(null);
                            setShowOverrideModeModal(true);
                          }}
                          className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-[11px] font-extrabold text-[#C2510A] border-[#F36B14]/40 shrink-0"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-[#F36B14]" />
                          <span>Super Admin Override</span>
                        </button>
                      )}
                    </div>
                  )}

                  {targetElectionRecord?.votingAuthModeOverrideReason && (
                    <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">Last Super Admin Override Audit: </span>
                        <span>{targetElectionRecord.votingAuthModeOverrideReason}</span>
                        {targetElectionRecord.votingAuthModeOverrideAt && (
                          <span className="text-[11px] text-amber-800/80 ml-1.5">
                            ({formatWat12hDateTime(targetElectionRecord.votingAuthModeOverrideAt, { shortMonth: true })})
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Pre-Activation Completeness Check */}
                  {(() => {
                    const missingItems: string[] = [];
                    if (!electionTitle.trim() || !orgName.trim()) missingItems.push('Election Title / Organization');
                    if (positions.length === 0) missingItems.push('At least 1 Elective Position');
                    if (candidates.length === 0) missingItems.push('At least 1 Candidate');
                    if (!startDate || !endDate || new Date(endDate) <= new Date(startDate)) {
                      missingItems.push('Valid Voting Schedule Dates');
                    }
                    if (missingItems.length === 0) return null;
                    return (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-300/70 text-xs text-amber-900 flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-extrabold">Pre-Activation Readiness Check: </span>
                          <span>Complete before opening polls — missing {missingItems.join(', ')}.</span>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    {VOTING_MODE_OPTIONS.map((opt) => {
                      const isSelected =
                        votingAuthMode === opt.mode ||
                        (votingAuthMode === 'scratch_card' && opt.mode === 'scratch_card_phone');
                      const IconComponent =
                        opt.mode === 'registered_voters'
                          ? UserCheck
                          : opt.mode === 'scratch_card_phone'
                          ? Phone
                          : Ticket;
                      return (
                        <button
                          key={opt.mode}
                          type="button"
                          disabled={isVotingModeLocked && !canSuperAdminOverride}
                          onClick={() => {
                            const currentCanonical = normalizeCanonicalVotingMode(votingAuthMode);
                            if (opt.mode === currentCanonical) return;
                            if ((authSession.user as Admin)?.role !== 'super_admin') {
                              notifyCrudFeedback(
                                'error',
                                'Super Administrator privileges are required to change an election voting method.'
                              );
                              return;
                            }
                            if (isVotingModeLocked) {
                              if (!canSuperAdminOverride) return;
                              setOverrideTargetMode(opt.mode);
                              setOverrideReason('');
                              setOverrideError(null);
                              setShowOverrideModeModal(true);
                              return;
                            }
                            setPendingSwitchMode(opt.mode);
                          }}
                          className={`p-4 rounded-xl border text-left transition flex flex-col justify-between gap-3 ${
                            isSelected
                              ? 'bg-[#FFF1E6]/75 border-[#F36B14] ring-1 ring-[#F36B14]'
                              : 'bg-white border-[#111111]/12 hover:border-[#F36B14]/50'
                          } ${isVotingModeLocked && !canSuperAdminOverride ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                    isSelected ? 'bg-[#F36B14] text-white' : 'bg-[#111111]/6 text-[#111111]'
                                  }`}
                                >
                                  <IconComponent className="w-4 h-4" />
                                </span>
                                <div className="min-w-0">
                                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                                    {opt.optionLabel}
                                  </span>
                                  <span className="block text-xs font-extrabold text-[#111111] leading-snug">
                                    {opt.title}
                                  </span>
                                </div>
                              </div>
                              <span
                                className={`text-[10px] font-extrabold shrink-0 px-2 py-0.5 rounded-md border ${
                                  isSelected
                                    ? 'bg-[#F36B14] text-white border-[#F36B14]'
                                    : 'bg-white text-[#111111]/55 border-[#111111]/15'
                                }`}
                              >
                                {isSelected ? 'ACTIVE' : 'SELECT'}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#111111]/75 leading-relaxed">
                              {opt.description}
                            </p>
                          </div>

                          <div className="pt-2.5 border-t border-[#111111]/10 space-y-1 text-[11px]">
                            <div>
                              <span className="font-bold text-[#111111]">Voter Login: </span>
                              <span className="text-[#C2510A] font-semibold">{opt.voterAuthSummary}</span>
                            </div>
                            <div>
                              <span className="font-bold text-[#111111]">SMS Policy: </span>
                              <span className="text-[#111111]/70">{opt.smsRequirement}</span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Exclusive Registration Workflow Live Breakdown */}
                  <WorkflowPreviewCard votingAuthMode={votingAuthMode} />

                  {/* Election Configuration Summary Box */}
                  {(() => {
                    const summary = buildElectionConfigSummary({
                      ...targetElectionRecord,
                      title: electionTitle || targetElectionRecord?.title,
                      organization: orgName || targetElectionRecord?.organization,
                      electionType: electionType || targetElectionRecord?.electionType,
                      votingAuthMode,
                      startDate: (startDate && watInputToUtcIso(startDate)) || targetElectionRecord?.startDate,
                      endDate: (endDate && watInputToUtcIso(endDate)) || targetElectionRecord?.endDate,
                      voterRegistrationStartDate:
                        (voterRegStartDate && watInputToUtcIso(voterRegStartDate)) ||
                        targetElectionRecord?.voterRegistrationStartDate,
                      voterRegistrationEndDate:
                        (voterRegEndDate && watInputToUtcIso(voterRegEndDate)) ||
                        targetElectionRecord?.voterRegistrationEndDate,
                    });
                    return (
                      <div className="rounded-xl border border-[#111111]/12 bg-[#FAFAFA] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h5 className="text-xs font-extrabold uppercase tracking-wider text-[#111111] flex items-center gap-2">
                            <FileText className="w-3.5 h-3.5 text-[#F36B14]" />
                            <span>Election Configuration Summary</span>
                          </h5>
                          <span className="text-[11px] font-bold text-[#C2510A]">
                            {summary.votingMethodTitle}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                          <div className="bg-white rounded-lg border border-[#111111]/8 p-2.5">
                            <span className="block text-[10px] font-bold uppercase text-[#111111]/55">Election & Type</span>
                            <span className="font-bold text-[#111111] block truncate">{summary.electionName}</span>
                            <span className="text-[11px] text-[#111111]/70">{summary.electionType}</span>
                          </div>
                          <div className="bg-white rounded-lg border border-[#111111]/8 p-2.5">
                            <span className="block text-[10px] font-bold uppercase text-[#111111]/55">Registration Method</span>
                            <span className="font-semibold text-[#111111] block leading-snug">{summary.registrationMethod}</span>
                          </div>
                          <div className="bg-white rounded-lg border border-[#111111]/8 p-2.5">
                            <span className="block text-[10px] font-bold uppercase text-[#111111]/55">Credential Distribution & Login</span>
                            <span className="font-semibold text-[#111111] block leading-snug">{summary.credentialDistribution}</span>
                            <span className="text-[11px] text-[#C2510A] font-semibold block mt-0.5">
                              Auth: {summary.voterAuthSummary}
                            </span>
                          </div>
                          <div className="bg-white rounded-lg border border-[#111111]/8 p-2.5">
                            <span className="block text-[10px] font-bold uppercase text-[#111111]/55">SMS Requirement</span>
                            <span className="font-medium text-[#111111]/80 block leading-snug">{summary.smsRequirement}</span>
                          </div>
                          <div className="bg-white rounded-lg border border-[#111111]/8 p-2.5">
                            <span className="block text-[10px] font-bold uppercase text-[#111111]/55">Voting Dates</span>
                            <span className="font-semibold text-[#111111] block">Opens: {summary.electionOpenDate}</span>
                            <span className="text-[11px] text-[#111111]/70 block">Closes: {summary.electionCloseDate}</span>
                          </div>
                          <div className="bg-white rounded-lg border border-[#111111]/8 p-2.5">
                            <span className="block text-[10px] font-bold uppercase text-[#111111]/55">Registration Dates</span>
                            <span className="font-semibold text-[#111111] block">Opens: {summary.registrationOpenDate}</span>
                            <span className="text-[11px] text-[#111111]/70 block">Closes: {summary.registrationCloseDate}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </section>
            )}

            {/* Panel 2: Election Schedule & Status Control */}
            {(settingsPanelTab === 'all' || settingsPanelTab === 'schedule') && (
              <section className="bg-white border border-[#111111]/10 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#111111]/8 bg-[#FAFAFA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-extrabold text-[#111111] flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#F36B14] shrink-0" />
                      <span>
                        02. Election Schedule &amp; Voting Status ·{' '}
                        <span className="text-[#C2510A]">
                          {computeElectionScheduleLifecycleClient({
                            status: electionStatus,
                            votingAuthMode,
                            startDate,
                            endDate,
                            voterRegistrationStartDate: voterRegStartDate,
                            voterRegistrationEndDate: voterRegEndDate,
                          }).votingLabel}
                        </span>
                      </span>
                    </h4>
                    <p className="text-xs text-[#111111]/65 mt-0.5">
                      Control when balloting opens and closes in 12-hour Africa/Lagos (WAT) time, or switch live status.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <ContextualFeedbackBadge feedback={fieldFeedback['schedule-section']} />
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveSection(
                          'schedule-section',
                          'Election Schedule',
                          {
                            timeZone: 'Africa/Lagos',
                            startDate: watInputToUtcIso(startDate) || startDate,
                            endDate: watInputToUtcIso(endDate) || endDate,
                            status: electionStatus,
                          },
                          'Election Schedule saved successfully.'
                        )
                      }
                      disabled={fieldFeedback['schedule-section']?.type === 'loading'}
                      className="admin-cmd-btn admin-cmd-btn-primary min-h-[38px] px-4 py-1.5 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {fieldFeedback['schedule-section']?.type === 'loading' ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                      )}
                      <span>Save Schedule</span>
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[#111111]/8">
                  {/* Quick Status Segmented Control */}
                  <div className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <label className="block text-xs font-bold text-[#111111]">Live Election Status Override</label>
                        <p className="text-xs text-[#111111]/60">Click a state to apply immediately across voter and public portals.</p>
                      </div>
                      <ContextualFeedbackBadge feedback={fieldFeedback['status']} />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { id: 'active', label: 'Active · Open', desc: 'Accepting votes' },
                          { id: 'upcoming', label: 'Upcoming', desc: 'Scheduled preview' },
                          { id: 'paused', label: 'Paused', desc: 'Voting suspended' },
                          { id: 'closed', label: 'Closed', desc: 'Voting ended' },
                        ] as const
                      ).map((opt) => {
                        const selected = electionStatus === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setElectionStatus(opt.id);
                              handleSaveSingleSetting('status', 'Election Status', { status: opt.id });
                            }}
                            className={`min-h-[48px] px-3.5 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#FFF1E6] border-[#F36B14] text-[#111111] ring-1 ring-[#F36B14]'
                                : 'bg-white border-[#111111]/12 text-[#111111]/80 hover:border-[#F36B14]/45'
                            }`}
                          >
                            <span className={`block text-xs font-extrabold whitespace-nowrap ${selected ? 'text-[#C2510A]' : 'text-[#111111]'}`}>
                              {opt.label}
                            </span>
                            <span className="block text-[11px] text-[#111111]/60 mt-0.5 truncate">{opt.desc}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Voting Window Dates */}
                  <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <WatDateTimePicker
                      label="Voting Opening Date & Time"
                      optionalHint="Leave blank to keep unconfigured"
                      value={startDate}
                      onChange={(val) => {
                        setStartDate(val);
                        if (fieldFeedback['startDate']?.type === 'error') {
                          setFieldFeedback((prev) => {
                            const n = { ...prev };
                            delete n['startDate'];
                            return n;
                          });
                        }
                      }}
                      error={fieldFeedback['startDate']?.type === 'error' ? fieldFeedback['startDate'].message : null}
                      defaultHour12={8}
                      defaultMinute={0}
                      defaultPeriod="AM"
                    />

                    <WatDateTimePicker
                      label="Voting Closing Date & Time"
                      optionalHint="Leave blank to keep unconfigured"
                      value={endDate}
                      onChange={(val) => {
                        setEndDate(val);
                        if (fieldFeedback['endDate']?.type === 'error') {
                          setFieldFeedback((prev) => {
                            const n = { ...prev };
                            delete n['endDate'];
                            return n;
                          });
                        }
                      }}
                      error={fieldFeedback['endDate']?.type === 'error' ? fieldFeedback['endDate'].message : null}
                      defaultHour12={5}
                      defaultMinute={0}
                      defaultPeriod="PM"
                    />
                  </div>
                </div>
              </section>
            )}

            {/* Panel 3: Voter Registration Schedule & Enrollment Mode */}
            {(settingsPanelTab === 'all' || settingsPanelTab === 'schedule') && (
              <section className="bg-white border border-[#111111]/10 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#111111]/8 bg-[#FAFAFA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-extrabold text-[#111111] flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#F36B14] shrink-0" />
                      <span>03. Voter Registration Window &amp; Process Mode</span>
                    </h4>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#111111]/65 mt-0.5">
                      <span>
                        Status:{' '}
                        <strong className={isVoterRegistrationOpen ? 'text-emerald-700' : 'text-[#C2510A]'}>
                          {
                            computeElectionScheduleLifecycleClient({
                              status: electionStatus,
                              votingAuthMode,
                              startDate,
                              endDate,
                              voterRegistrationStartDate: voterRegStartDate,
                              voterRegistrationEndDate: voterRegEndDate,
                              isWorkClosed: election?.isWorkClosed,
                            }).registrationLabel
                          }
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Mode:{' '}
                        <strong className="text-[#111111]">
                          {voterRegistrationProcess === 'without_biometrics' ? 'Standard (No Biometrics)' : 'Biometric Enforced'}
                        </strong>
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <ContextualFeedbackBadge feedback={fieldFeedback['voterReg-section']} />
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveSection(
                          'voterReg-section',
                          'Registration Window & Process',
                          {
                            timeZone: 'Africa/Lagos',
                            voterRegistrationStartDate: watInputToUtcIso(voterRegStartDate) || voterRegStartDate,
                            voterRegistrationEndDate: watInputToUtcIso(voterRegEndDate) || voterRegEndDate,
                            voterRegistrationProcess,
                          },
                          'Registration Window & Process settings saved successfully.'
                        )
                      }
                      disabled={fieldFeedback['voterReg-section']?.type === 'loading'}
                      className="admin-cmd-btn admin-cmd-btn-primary min-h-[38px] px-4 py-1.5 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {fieldFeedback['voterReg-section']?.type === 'loading' ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                      )}
                      <span>Save Registration</span>
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[#111111]/8">
                  <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <WatDateTimePicker
                      label="Registration Opening Date & Time"
                      optionalHint="Leave blank to keep unconfigured"
                      value={voterRegStartDate}
                      onChange={(val) => {
                        setVoterRegStartDate(val);
                        if (fieldFeedback['voterRegStartDate']?.type === 'error') {
                          setFieldFeedback((prev) => {
                            const n = { ...prev };
                            delete n['voterRegStartDate'];
                            return n;
                          });
                        }
                      }}
                      error={
                        fieldFeedback['voterRegStartDate']?.type === 'error'
                          ? fieldFeedback['voterRegStartDate'].message
                          : null
                      }
                      defaultHour12={8}
                      defaultMinute={0}
                      defaultPeriod="AM"
                    />

                    <WatDateTimePicker
                      label="Registration Closing Date & Time"
                      optionalHint="Leave blank to keep unconfigured"
                      value={voterRegEndDate}
                      onChange={(val) => {
                        setVoterRegEndDate(val);
                        if (fieldFeedback['voterRegEndDate']?.type === 'error') {
                          setFieldFeedback((prev) => {
                            const n = { ...prev };
                            delete n['voterRegEndDate'];
                            return n;
                          });
                        }
                      }}
                      error={
                        fieldFeedback['voterRegEndDate']?.type === 'error'
                          ? fieldFeedback['voterRegEndDate'].message
                          : null
                      }
                      defaultHour12={11}
                      defaultMinute={59}
                      defaultPeriod="PM"
                    />
                  </div>

                  {/* Candidate Registration Policy Note (Preserves Existing Rules) */}
                  <div className="px-5 py-3 bg-[#FFF1E6]/35 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[#111111]/80 font-medium">
                      <strong className="text-[#C2510A]">Candidate Registration Policy:</strong> Candidate aspirants follow position-linked eligibility rules and remain unaffected by ordinary voter registration cutoffs.
                    </span>
                    <span className="text-[11px] font-bold text-[#C2510A]">Time Zone: Africa/Lagos (WAT)</span>
                  </div>

                  {/* Enrollment Mode Selector */}
                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <label className="block text-xs font-bold text-[#111111]">Electoral Enrollment Mode</label>
                        <p className="text-xs text-[#111111]/60">Applies immediately across all registration desks and portals.</p>
                      </div>
                      <ContextualFeedbackBadge feedback={fieldFeedback['voterRegistrationProcess']} />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      <button
                        type="button"
                        onClick={() => {
                          setVoterRegistrationProcess('with_biometrics');
                          handleSaveSingleSetting(
                            'voterRegistrationProcess',
                            'Registration Process Mode',
                            { voterRegistrationProcess: 'with_biometrics' },
                            'Registration process mode set to: Register Voter with Biometrics'
                          );
                        }}
                        className={`p-4 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between gap-3 ${
                          voterRegistrationProcess === 'with_biometrics'
                            ? 'bg-[#FFF1E6]/60 border-[#F36B14] ring-1 ring-[#F36B14]'
                            : 'bg-white border-[#111111]/12 hover:border-[#F36B14]/45'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <span
                              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                voterRegistrationProcess === 'with_biometrics'
                                  ? 'bg-[#F36B14] text-white'
                                  : 'bg-[#111111]/6 text-[#111111]'
                              }`}
                            >
                              <Fingerprint className="w-5 h-5" />
                            </span>
                            <div>
                              <span className="block text-xs font-extrabold text-[#111111]">
                                Register Voter with Biometrics
                              </span>
                              <span className="block text-[11px] font-medium text-[#111111]/60">
                                Face Recognition + Fingerprint Scan
                              </span>
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-bold shrink-0 ${
                              voterRegistrationProcess === 'with_biometrics' ? 'text-[#C2510A]' : 'text-[#111111]/45'
                            }`}
                          >
                            {voterRegistrationProcess === 'with_biometrics' ? 'Selected' : 'Select'}
                          </span>
                        </div>
                        <p className="text-xs text-[#111111]/75 leading-relaxed">
                          Requires multi-angle facial template capture and fingerprint sensor verification before credentials and Voting Access Codes are issued.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setVoterRegistrationProcess('without_biometrics');
                          handleSaveSingleSetting(
                            'voterRegistrationProcess',
                            'Registration Process Mode',
                            { voterRegistrationProcess: 'without_biometrics' },
                            'Registration process mode set to: Register Voters without Biometrics'
                          );
                        }}
                        className={`p-4 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between gap-3 ${
                          voterRegistrationProcess === 'without_biometrics'
                            ? 'bg-[#FFF1E6]/60 border-[#F36B14] ring-1 ring-[#F36B14]'
                            : 'bg-white border-[#111111]/12 hover:border-[#F36B14]/45'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <span
                              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                voterRegistrationProcess === 'without_biometrics'
                                  ? 'bg-[#F36B14] text-white'
                                  : 'bg-[#111111]/6 text-[#111111]'
                              }`}
                            >
                              <UserCheck className="w-5 h-5" />
                            </span>
                            <div>
                              <span className="block text-xs font-extrabold text-[#111111]">
                                Register Voters without Biometrics
                              </span>
                              <span className="block text-[11px] font-medium text-[#111111]/60">
                                Fast Demographic & Voting Access Code Issuance
                              </span>
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-bold shrink-0 ${
                              voterRegistrationProcess === 'without_biometrics' ? 'text-[#C2510A]' : 'text-[#111111]/45'
                            }`}
                          >
                            {voterRegistrationProcess === 'without_biometrics' ? 'Selected' : 'Select'}
                          </span>
                        </div>
                        <p className="text-xs text-[#111111]/75 leading-relaxed">
                          Enrolls voters with verified personal details and immediately issues unique Voter IDs and G-VOX Voting Access Codes without biometric hardware.
                        </p>
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Panel 4: Ballot Rules & Access Security */}
            {(settingsPanelTab === 'all' || settingsPanelTab === 'security') && (
              <section className="bg-white border border-[#111111]/10 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#111111]/8 bg-[#FAFAFA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-extrabold text-[#111111] flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#F36B14] shrink-0" />
                      <span>04. Ballot Instructions & Security Controls</span>
                    </h4>
                    <p className="text-xs text-[#111111]/65 mt-0.5">
                      Ballot guidance text, duplicate vote prevention, voting access code policy, and brute-force lockout threshold.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <ContextualFeedbackBadge feedback={fieldFeedback['rules-section']} />
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveSection(
                          'rules-section',
                          'Ballot & Voting Rules',
                          {
                            ballotInstructions: ballotInstructions.trim(),
                            enforceOnePersonOneVote,
                            restrictVoterLogin,
                            enablePinVerification,
                            maxLoginAttempts: Number(maxLoginAttempts) || 3,
                          },
                          'Voting Rules & Security applied successfully.'
                        )
                      }
                      disabled={fieldFeedback['rules-section']?.type === 'loading'}
                      className="admin-cmd-btn admin-cmd-btn-primary min-h-[38px] px-4 py-1.5 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {fieldFeedback['rules-section']?.type === 'loading' ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                      )}
                      <span>Save Rules</span>
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[#111111]/8">
                  {/* Ballot Notice */}
                  <div className="p-5 space-y-1.5">
                    <label className="block text-xs font-bold text-[#111111]">
                      Official Electronic Ballot Notice & Instructions
                    </label>
                    <textarea
                      rows={2}
                      value={ballotInstructions}
                      onChange={(e) => setBallotInstructions(e.target.value)}
                      className="w-full bg-white border border-[#111111]/15 rounded-lg px-3.5 py-2.5 text-sm text-[#111111] focus:outline-none focus:border-[#F36B14] transition"
                    />
                  </div>

                  {/* Rule Toggle 1: One Person One Vote */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111111]">Enforce One-Person-One-Vote</p>
                      <p className="text-xs text-[#111111]/65 mt-0.5">
                        Automatically block duplicate ballot submissions per Voter ID.
                      </p>
                      <ContextualFeedbackBadge feedback={fieldFeedback['enforceOnePersonOneVote']} className="mt-1.5" />
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 min-h-[44px] px-1">
                      <input
                        type="checkbox"
                        checked={enforceOnePersonOneVote}
                        onChange={(e) => {
                          const val = e.target.checked;
                          setEnforceOnePersonOneVote(val);
                          handleSaveSingleSetting('enforceOnePersonOneVote', 'Voting Rules', { enforceOnePersonOneVote: val }, 'Voting Rules updated successfully.');
                        }}
                        aria-label="Enforce One-Person-One-Vote"
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-[#111111]/15 rounded-full peer peer-checked:bg-[#F36B14] after:content-[''] after:absolute after:top-1/2 after:-translate-y-1/2 after:left-1.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-xs after:transition-transform peer-checked:after:translate-x-5" />
                    </label>
                  </div>

                  {/* Rule Toggle 2: Restrict Disabled Voter Access */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111111]">Restrict Disabled Voter Access</p>
                      <p className="text-xs text-[#111111]/65 mt-0.5">
                        Immediately revoke portal sign-in for voters marked disabled.
                      </p>
                      <ContextualFeedbackBadge feedback={fieldFeedback['restrictVoterLogin']} className="mt-1.5" />
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 min-h-[44px] px-1">
                      <input
                        type="checkbox"
                        checked={restrictVoterLogin}
                        onChange={(e) => {
                          const val = e.target.checked;
                          setRestrictVoterLogin(val);
                          handleSaveSingleSetting('restrictVoterLogin', 'Security Settings', { restrictVoterLogin: val }, 'Security Settings applied successfully.');
                        }}
                        aria-label="Restrict Disabled Voter Access"
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-[#111111]/15 rounded-full peer peer-checked:bg-[#F36B14] after:content-[''] after:absolute after:top-1/2 after:-translate-y-1/2 after:left-1.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-xs after:transition-transform peer-checked:after:translate-x-5" />
                    </label>
                  </div>

                  {/* Rule Toggle 3: G-VOX Voting Access Code Verification */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111111] flex items-center gap-2">
                        <span>G-VOX Voting Access Code Verification</span>
                        <span className={`text-[11px] font-bold ${enablePinVerification ? 'text-emerald-700' : 'text-[#111111]/55'}`}>
                          · {enablePinVerification ? 'Enabled' : 'Disabled'}
                        </span>
                      </p>
                      <p className="text-xs text-[#111111]/65 mt-0.5">
                        Require voters to authenticate with their assigned confidential G-VOX Voting Access Code hash.
                      </p>
                      <ContextualFeedbackBadge feedback={fieldFeedback['enablePinVerification']} className="mt-1.5" />
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 min-h-[44px] px-1">
                      <input
                        type="checkbox"
                        checked={enablePinVerification}
                        onChange={(e) => {
                          const val = e.target.checked;
                          setEnablePinVerification(val);
                          handleSaveSingleSetting('enablePinVerification', 'G-VOX Voting Access Code Verification', { enablePinVerification: val }, 'G-VOX Voting Access Code Verification status updated.');
                        }}
                        aria-label="G-VOX Voting Access Code Verification"
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-[#111111]/15 rounded-full peer peer-checked:bg-[#F36B14] after:content-[''] after:absolute after:top-1/2 after:-translate-y-1/2 after:left-1.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-xs after:transition-transform peer-checked:after:translate-x-5" />
                    </label>
                  </div>

                  {/* Lockout Threshold */}
                  <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111111] tabular-nums">
                        Max Verification Attempts: <span className="text-[#C2510A]">{maxLoginAttempts}</span>
                      </p>
                      <p className="text-xs text-[#111111]/65 mt-0.5">
                        Accounts are locked automatically after consecutive failed attempts until unlocked by an admin.
                      </p>
                      <ContextualFeedbackBadge feedback={fieldFeedback['maxLoginAttempts']} className="mt-1.5" />
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {[1, 2, 3, 4, 5].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => {
                            setMaxLoginAttempts(num);
                            handleSaveSingleSetting('maxLoginAttempts', 'Max Login Attempts', { maxLoginAttempts: num }, `Max attempts set to ${num}.`);
                          }}
                          className={`min-h-[40px] w-10 rounded-lg text-xs font-extrabold tabular-nums transition-colors cursor-pointer border ${
                            maxLoginAttempts === num
                              ? 'bg-[#F36B14] text-white border-[#F36B14] shadow-xs'
                              : 'bg-white text-[#111111] border-[#111111]/15 hover:border-[#F36B14]'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Camera Policy Note */}
                  <div className="px-5 py-3.5 bg-[#FAFAFA] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#111111]/75">
                    <div className="flex items-center gap-2 min-w-0">
                      <Camera className="w-4 h-4 text-[#F36B14] shrink-0" />
                      <span>
                        <strong className="text-[#111111]">Live Camera Passport Photo</strong> · Enforced during voter enrollment (file upload blocked).
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-[#111111]/60 whitespace-nowrap shrink-0">Standard Policy</span>
                  </div>
                </div>
              </section>
            )}

            {/* Panel 5: Results Visibility */}
            {(settingsPanelTab === 'all' || settingsPanelTab === 'results') && (
              <section className="bg-white border border-[#111111]/10 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#111111]/8 bg-[#FAFAFA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-extrabold text-[#111111] flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-[#F36B14] shrink-0" />
                      <span>05. Certified Results Visibility</span>
                    </h4>
                    <p className="text-xs text-[#111111]/65 mt-0.5">
                      Control whether live vote counts are visible publicly or embargoed until polls close.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <ContextualFeedbackBadge feedback={fieldFeedback['results-section']} />
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveSection(
                          'results-section',
                          'Results Visibility',
                          {
                            allowPublicResults,
                            showResultsAfterCloseOnly,
                            allowLiveSituationRoomResults,
                          },
                          'Results Visibility settings updated successfully.'
                        )
                      }
                      disabled={fieldFeedback['results-section']?.type === 'loading'}
                      className="admin-cmd-btn admin-cmd-btn-primary min-h-[38px] px-4 py-1.5 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {fieldFeedback['results-section']?.type === 'loading' ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                      )}
                      <span>Save Visibility</span>
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[#111111]/8">
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111111]">Allow Public Results Dashboard</p>
                      <p className="text-xs text-[#111111]/65 mt-0.5">
                        Enable visitors and voters to open the live/certified results page.
                      </p>
                      <ContextualFeedbackBadge feedback={fieldFeedback['allowPublicResults']} className="mt-1.5" />
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 min-h-[44px] px-1">
                      <input
                        type="checkbox"
                        checked={allowPublicResults}
                        onChange={(e) => {
                          const val = e.target.checked;
                          setAllowPublicResults(val);
                          handleSaveSingleSetting('allowPublicResults', 'Public Results Visibility', { allowPublicResults: val }, 'Results Visibility settings updated successfully.');
                        }}
                        aria-label="Allow Public Results Dashboard"
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-[#111111]/15 rounded-full peer peer-checked:bg-[#F36B14] after:content-[''] after:absolute after:top-1/2 after:-translate-y-1/2 after:left-1.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-xs after:transition-transform peer-checked:after:translate-x-5" />
                    </label>
                  </div>

                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111111]">Hide Results Until Election Closes</p>
                      <p className="text-xs text-[#111111]/65 mt-0.5">
                        Keep candidate tally counts embargoed until the voting window officially ends.
                      </p>
                      <ContextualFeedbackBadge feedback={fieldFeedback['showResultsAfterCloseOnly']} className="mt-1.5" />
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 min-h-[44px] px-1">
                      <input
                        type="checkbox"
                        checked={showResultsAfterCloseOnly}
                        onChange={(e) => {
                          const val = e.target.checked;
                          setShowResultsAfterCloseOnly(val);
                          handleSaveSingleSetting('showResultsAfterCloseOnly', 'Hide Results Rule', { showResultsAfterCloseOnly: val }, 'Results Visibility settings updated successfully.');
                        }}
                        aria-label="Hide Results Until Election Closes"
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-[#111111]/15 rounded-full peer peer-checked:bg-[#F36B14] after:content-[''] after:absolute after:top-1/2 after:-translate-y-1/2 after:left-1.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-xs after:transition-transform peer-checked:after:translate-x-5" />
                    </label>
                  </div>

                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111111]">
                        Show Live Candidate Totals in Situation Room (While Active)
                      </p>
                      <p className="text-xs text-[#111111]/65 mt-0.5">
                        When disabled, candidate vote counts remain hidden in the Situation Room until voting closes, while turnout &amp; login telemetry stay live.
                      </p>
                      <ContextualFeedbackBadge feedback={fieldFeedback['allowLiveSituationRoomResults']} className="mt-1.5" />
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 min-h-[44px] px-1">
                      <input
                        type="checkbox"
                        checked={allowLiveSituationRoomResults}
                        onChange={(e) => {
                          const val = e.target.checked;
                          setAllowLiveSituationRoomResults(val);
                          handleSaveSingleSetting(
                            'allowLiveSituationRoomResults',
                            'Situation Room Live Totals Visibility',
                            { allowLiveSituationRoomResults: val },
                            val
                              ? 'Live candidate totals enabled inside Situation Room.'
                              : 'Candidate totals embargoed inside Situation Room during active voting.'
                          );
                        }}
                        aria-label="Show Live Candidate Totals in Situation Room"
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-[#111111]/15 rounded-full peer peer-checked:bg-[#F36B14] after:content-[''] after:absolute after:top-1/2 after:-translate-y-1/2 after:left-1.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-xs after:transition-transform peer-checked:after:translate-x-5" />
                    </label>
                  </div>
                </div>
              </section>
            )}

            {/* Global Save Footer Bar */}
            <div className="bg-white border border-[#111111]/10 rounded-xl p-4 sm:px-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <p className="text-xs text-[#111111]/65 font-medium">
                Toggle switches apply immediately; text and schedule changes save via section buttons or below.
              </p>
              <div className="flex items-center gap-3 flex-wrap">
                <ContextualFeedbackBadge feedback={fieldFeedback['global-save']} className="text-xs py-1.5 px-3" />
                <button
                  type="submit"
                  disabled={fieldFeedback['global-save']?.type === 'loading'}
                  className="admin-cmd-btn admin-cmd-btn-primary min-h-[44px] px-6 py-2.5 text-sm font-extrabold gap-2 w-full sm:w-auto whitespace-nowrap shrink-0"
                >
                  {fieldFeedback['global-save']?.type === 'loading' ? (
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-white" />
                  )}
                  <span>Save All Settings</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* SUB TAB: VOTER MASTER DIRECTORY */}
      {activeSubTab === 'voters' && (
        <VoterMasterDirectory userRole="admin" isSuperAdmin={(authSession.user as Admin)?.role === 'super_admin'} />
      )}

      {/* SUB TAB: STAFF MANAGEMENT */}
      {activeSubTab === 'staff' && (
        <div className="bg-white border border-[#F36B14]/15 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-extrabold text-[#111111] flex items-center gap-2 flex-wrap">
                <span>Authorized Electoral Staff Accounts</span>
                <span className="text-xs bg-[#F36B14]/10 text-[#C2510A] border border-[#F36B14]/25 px-2.5 py-0.5 rounded-lg font-mono font-bold tabular-nums">
                  {staffList.length} Accounts
                </span>
              </h3>
              <p className="text-xs text-[#C2510A] mt-1 font-medium">
                Manage, enable, disable, edit, and delete staff accounts directly synchronized with Supabase.
              </p>
            </div>

            <div className="flex flex-col items-center gap-1.5 shrink-0 self-start sm:self-auto">
              <button
                id="btn-create-new-staff"
                type="button"
                onClick={() => {
                  setAddStaffError(null);
                  setAddStaffSuccess(null);
                  generateUniqueStaffId();
                  setShowAddStaffModal(true);
                }}
                className="admin-cmd-btn admin-cmd-btn-primary !w-11 !h-11 !p-0"
                title="Add New Staff Account"
                aria-label="Create New Staff"
              >
                <UserCog className="w-5 h-5 text-white stroke-[2.2]" />
              </button>
              <label
                htmlFor="btn-create-new-staff"
                className="text-[10px] font-extrabold tracking-[0.04em] text-[#C2510A] text-center leading-tight max-w-[92px] cursor-pointer select-none"
              >
                Create New Staff
              </label>
            </div>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs bg-[#FFF1E6]/45 p-4 rounded-xl border border-[#F36B14]/15">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-[#F36B14]" />
              <input
                type="text"
                placeholder="Search staff name, ID, username, email, dept, role..."
                value={staffSearchTerm}
                onChange={(e) => setStaffSearchTerm(e.target.value)}
                className="w-full bg-white border border-[#F36B14]/20 rounded-xl pl-9 pr-3 py-2 text-[#111111] placeholder-[#111111]/45 focus:outline-none focus:border-[#F36B14]"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-[#C2510A] text-xs font-semibold shrink-0">Status Filter:</span>
              <select
                value={staffStatusFilter}
                onChange={(e) => setStaffStatusFilter(e.target.value as any)}
                className="bg-white border border-[#F36B14]/20 rounded-xl px-3 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] text-xs font-semibold cursor-pointer tabular-nums"
              >
                <option value="all">All Statuses ({staffList.length})</option>
                <option value="active">Active Accounts ({staffList.filter((s) => s.status !== 'disabled').length})</option>
                <option value="disabled">Disabled Accounts ({staffList.filter((s) => s.status === 'disabled').length})</option>
              </select>
            </div>
          </div>

          {/* Mobile Staff Cards (< md) */}
          <div className="md:hidden rounded-xl border border-[#F36B14]/15 bg-white divide-y divide-[#F36B14]/15">
            {filteredStaff.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-[#F36B14] font-medium">
                No electoral staff accounts matching search or status filter.
              </div>
            ) : (
              filteredStaff.map((st) => {
                const isDisabled = st.status === 'disabled';
                return (
                  <div key={st.id} className="p-3.5 space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-[#F36B14] text-white flex items-center justify-center font-extrabold text-xs shrink-0 overflow-hidden border border-[#F36B14]/25">
                          {st.avatarUrl ? (
                            <img src={st.avatarUrl} alt={st.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          ) : (
                            st.name.charAt(0)
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="font-extrabold text-[#111111] block truncate">{st.name}</span>
                          <span className="font-mono text-[10px] text-[#C2510A] font-semibold block truncate">
                            @{st.username || st.email.split('@')[0]} · {st.staffId}
                          </span>
                        </div>
                      </div>
                      <StatusBadge status={isDisabled ? 'disabled' : 'active'} size="xs" />
                    </div>

                    <div className="bg-[#FFF1E6]/45 rounded-xl border border-[#F36B14]/15 p-2.5 space-y-1 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#111111]/70">Department:</span>
                        <span className="font-bold text-[#111111] truncate">{st.department || 'Electoral Office'}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#111111]/70">Role:</span>
                        <span className="font-bold text-[#C2510A] truncate">{st.role || 'Electoral Officer'}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#111111]/70">Registered:</span>
                        <span className="font-bold text-[#111111] tabular-nums">{st.registeredCount} voters</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#111111]/70">Email:</span>
                        <span className="font-mono text-[#111111] truncate">{st.email}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 flex-wrap pt-1">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingStaffModal(st)}
                          className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
                          title="View Staff Profile Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditStaffModal(st)}
                          className="admin-cmd-btn admin-cmd-btn-icon text-[#F36B14]"
                          title="Edit Staff Account Profile"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingStaffModal(st)}
                          className="admin-cmd-btn admin-cmd-btn-icon text-[#C2510A]"
                          title="Delete Staff Account"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleStaffStatusSubmit(st)}
                        className={`admin-cmd-btn !rounded-lg !px-3 !py-2 text-xs gap-1 ${
                          isDisabled ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-surface'
                        }`}
                      >
                        {isDisabled ? <UserCheck className="w-3.5 h-3.5 text-white" /> : <UserX className="w-3.5 h-3.5 text-[#F36B14]" />}
                        <span>{isDisabled ? 'Enable' : 'Disable'}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Staff Table (Tablet & Desktop) */}
          <div className="hidden md:block overflow-x-auto text-xs rounded-xl border border-[#F36B14]/15">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#F36B14]/15 text-[#C2510A] uppercase text-[10px] font-bold tracking-wider bg-[#FFF1E6]/45">
                  <th className="py-3 px-3">Staff Member & Username</th>
                  <th className="py-3 px-3">Staff ID & Contact</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3">Designated Role</th>
                  <th className="py-3 px-3">Account Status</th>
                  <th className="py-3 px-3">Voters Registered</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F36B14]/10 text-[#111111] bg-white">
                {filteredStaff.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[#F36B14] font-medium">
                      No electoral staff accounts matching search or status filter.
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((st) => {
                    const isDisabled = st.status === 'disabled';
                    return (
                      <tr key={st.id} className="hover:bg-[#F36B14]/[0.03] transition-colors">
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-[#F36B14] text-white flex items-center justify-center font-extrabold text-xs shrink-0 shadow-xs overflow-hidden border border-[#F36B14]/25">
                              {st.avatarUrl ? (
                                <img src={st.avatarUrl} alt={st.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                              ) : (
                                st.name.charAt(0)
                              )}
                            </div>
                            <div>
                              <span className="font-bold text-[#111111] block">{st.name}</span>
                              <span className="font-mono text-[10px] text-[#C2510A] font-semibold">
                                @{st.username || st.email.split('@')[0]}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3 tabular-nums">
                          <span className="font-mono font-bold text-[#C2510A] block">{st.staffId}</span>
                          <span className="text-[#111111]/80 text-[11px] block">{st.email}</span>
                          {st.phone && st.phone !== 'N/A' && (
                            <span className="text-[#111111]/75 font-mono text-[10px] block">{st.phone}</span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-[#111111] font-medium">
                          {st.department || 'Electoral Office'}
                        </td>

                        <td className="py-3 px-3">
                          <span className="px-2.5 py-1 rounded-lg bg-[#F36B14]/10 text-[#C2510A] border border-[#F36B14]/25 text-[10px] font-extrabold">
                            {st.role || 'Electoral Officer'}
                          </span>
                        </td>

                        <td className="py-3 px-3">
                          <StatusBadge status={isDisabled ? 'disabled' : 'active'} size="xs" />
                        </td>

                        <td className="py-3 px-3 font-bold text-[#C2510A] tabular-nums">
                          {st.registeredCount} voters
                        </td>

                        <td className="py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingStaffModal(st)}
                              className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
                              title="View Staff Profile Details"
                            >
                              <Eye className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => openEditStaffModal(st)}
                              className="admin-cmd-btn admin-cmd-btn-icon text-[#F36B14]"
                              title="Edit Staff Account Profile"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleStaffStatusSubmit(st)}
                              className={`admin-cmd-btn !rounded-lg !px-2.5 !py-1.5 text-xs gap-1 ${
                                isDisabled ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-surface'
                              }`}
                              title={isDisabled ? 'Enable Staff Account Access' : 'Disable Staff Account Access'}
                            >
                              {isDisabled ? (
                                <>
                                  <UserCheck className="w-3.5 h-3.5 text-white" />
                                  <span className="hidden md:inline">Enable</span>
                                </>
                              ) : (
                                <>
                                  <UserX className="w-3.5 h-3.5 text-[#F36B14]" />
                                  <span className="hidden md:inline">Disable</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => setDeletingStaffModal(st)}
                              className="admin-cmd-btn admin-cmd-btn-icon text-[#C2510A]"
                              title="Delete Staff Account"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB TAB: ADMIN MANAGEMENT */}
      {activeSubTab === 'admin' && (
        <div className="space-y-6">
          {/* Signup for Admin Form Card */}
          <div className="bg-white border border-[#F36B14]/15 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#F36B14]/15 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-[#111111] flex items-center gap-2 flex-wrap">
                  <ShieldCheck className="w-5 h-5 text-[#F36B14]" />
                  <span>Signup for Admin</span>
                  <span className="text-xs bg-[#F36B14]/10 text-[#C2510A] border border-[#F36B14]/25 px-2.5 py-0.5 rounded-lg font-mono font-bold tabular-nums">
                    {admins.length} Registered
                  </span>
                </h3>
                <p className="text-xs text-[#C2510A] mt-1 font-medium">
                  Create new administrator login accounts and provision administrative credentials (Username, Passcode, Email, Phone, and Department).
                </p>
              </div>
            </div>

            {/* Signup Form */}
            <form onSubmit={handleSignupAdminSubmit} className="bg-[#FFF1E6]/45 p-5 rounded-2xl border border-[#F36B14]/15 space-y-4">
              <div className="flex items-center gap-2 border-b border-[#F36B14]/15 pb-2">
                <UserPlus className="w-4 h-4 text-[#F36B14]" />
                <span className="text-xs font-bold text-[#C2510A] uppercase tracking-wider">
                  Create Admin Login Credentials
                </span>
              </div>

              {adminFormError && (
                <div className="p-3 rounded-xl bg-[#F36B14]/10 border border-[#F36B14]/30 text-[#C2510A] text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                  <span>{adminFormError}</span>
                </div>
              )}

              {adminFormSuccess && (
                <div className="p-3 rounded-xl bg-white border border-[#F36B14]/20 text-[#111111] text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#111111] shrink-0" />
                  <span>{adminFormSuccess}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
                {/* Full Name */}
                <div className="sm:col-span-4">
                  <label className="block text-[#111111] font-semibold mb-1">Administrator Full Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Dr. Arthur Pendelton"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14]"
                  />
                </div>

                {/* Email Address */}
                <div className="sm:col-span-4">
                  <label className="block text-[#111111] font-semibold mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    placeholder="e.g. admin@gvox.org"
                    value={adminEmail}
                    onChange={(e) => {
                      setAdminEmail(e.target.value);
                      if (adminFormError) setAdminFormError(null);
                    }}
                    className={`w-full rounded-xl px-3.5 py-2.5 transition-all focus:outline-none ${
                      adminFormError && (adminFormError.toLowerCase().includes('email') || adminFormError.toLowerCase().includes('registered'))
                        ? 'border-2 border-[#F36B14]/45 ring-2 ring-[#F36B14]/20 bg-[#F36B14]/[0.04] text-[#F36B14] font-semibold'
                        : 'bg-white border border-[#F36B14]/15 text-[#111111] placeholder-[#111111]/40 focus:border-[#F36B14]'
                    }`}
                  />
                  {adminFormError && (adminFormError.toLowerCase().includes('email') || adminFormError.toLowerCase().includes('registered')) && (
                    <p className="text-[11px] text-[#F36B14] font-semibold mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{adminFormError}</span>
                    </p>
                  )}
                </div>

                {/* Username */}
                <div className="sm:col-span-4">
                  <label className="block text-[#111111] font-semibold mb-1">Login Username</label>
                  <input
                    type="text"
                    placeholder="e.g. arthur_admin"
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14] font-mono"
                  />
                </div>

                {/* Password */}
                <div className="sm:col-span-3">
                  <label className="block text-[#111111] font-semibold mb-1">Security Passcode / Password</label>
                  <input
                    type="text"
                    placeholder="e.g. Pass123!"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14] font-mono"
                  />
                </div>

                {/* Phone */}
                <div className="sm:col-span-3">
                  <label className="block text-[#111111] font-semibold mb-1 flex items-center justify-between">
                    <span>Phone Number</span>
                    <span className="text-[10px] text-[#111111]/80 font-normal">+234 format</span>
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    data-phone-input="true"
                    data-keep-case="true"
                    placeholder="e.g. 08012345678 or +234..."
                    value={adminPhone}
                    onChange={(e) => setAdminPhone(e.target.value)}
                    onBlur={() => {
                      if (adminPhone.trim()) {
                        setAdminPhone(formatNigerianPhone(adminPhone));
                      }
                    }}
                    className="w-full bg-white border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14]"
                  />
                </div>

                {/* Department */}
                <div className="sm:col-span-3">
                  <label className="block text-[#111111] font-semibold mb-1">Department / Office</label>
                  <input
                    type="text"
                    placeholder="e.g. Electoral Commission"
                    value={adminDepartment}
                    onChange={(e) => setAdminDepartment(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14]"
                  />
                </div>

                {/* Role */}
                <div className="sm:col-span-3">
                  <label className="block text-[#111111] font-semibold mb-1">Authorization Role</label>
                  <select
                    value={adminRole}
                    onChange={(e) => setAdminRole(e.target.value as 'admin' | 'super_admin')}
                    className="w-full bg-white border border-[#F36B14]/15 rounded-xl px-3 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] font-semibold cursor-pointer"
                  >
                    <option value="admin">Admin</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                </div>

                {/* Admin Profile Photo */}
                <div className="sm:col-span-12 bg-white border border-[#F36B14]/15 rounded-xl p-3 flex flex-col sm:flex-row items-center gap-3.5">
                  <div className="w-14 h-14 rounded-2xl bg-[#F36B14] text-white flex items-center justify-center font-black text-lg shrink-0 overflow-hidden border-2 border-[#F36B14]/30 shadow-xs">
                    {adminAvatarUrl ? (
                      <img src={adminAvatarUrl} alt="Admin avatar preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      (adminName.trim() || 'A').charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="flex-1 min-w-0 text-center sm:text-left">
                    <p className="font-bold text-[#111111] text-xs">Administrator Profile Photograph (Optional)</p>
                    <p className="text-[11px] text-[#111111]/70">
                      Capture with any detected camera or upload & crop a headshot for the administrator profile.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowAspirantCameraModal({ target: 'add-admin' })}
                      className="admin-cmd-btn admin-cmd-btn-primary text-xs px-3 py-2"
                    >
                      <Camera className="w-3.5 h-3.5 text-white" />
                      <span>Capture with Camera</span>
                    </button>
                    <label className="admin-cmd-btn admin-cmd-btn-surface text-xs px-3 py-2 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                      <span>Upload & Crop</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onloadend = () => {
                            if (typeof reader.result === 'string') {
                              setShowAspirantCameraModal({
                                target: 'add-admin',
                                initialPhoto: reader.result,
                                initialStep: 'preview',
                                defaultMode: 'upload',
                              });
                            }
                          };
                          reader.readAsDataURL(file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {adminAvatarUrl && (
                      <button
                        type="button"
                        onClick={() => setAdminAvatarUrl('')}
                        className="admin-cmd-btn admin-cmd-btn-surface text-xs px-2.5 py-2 text-[#C2510A]"
                        title="Remove profile photo"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Submit button */}
                <div className="sm:col-span-12 flex justify-end pt-2">
                  <button
                    type="submit"
                    className="admin-cmd-btn admin-cmd-btn-primary px-6 py-2.5 text-xs"
                  >
                    <UserPlus className="w-4 h-4 text-white" />
                    <span>Signup Admin Account</span>
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Administrator Directive Table Card */}
          <div className="bg-white border border-[#F36B14]/15 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h4 className="text-base font-extrabold text-[#111111] flex items-center gap-2 tabular-nums">
                  <ShieldCheck className="w-5 h-5 text-[#F36B14]" />
                  <span>Administrator Directive Table ({filteredAdmins.length})</span>
                </h4>
                <p className="text-xs text-[#111111]/80 mt-0.5">
                  Comprehensive register displaying complete profile information, login credentials, contact details, and authorization roles for all system administrators.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
                <select
                  value={adminStatusFilter}
                  onChange={(e) => setAdminStatusFilter(e.target.value as 'all' | 'active' | 'disabled')}
                  className="bg-white border border-[#F36B14]/20 rounded-xl px-3 py-2 text-xs text-[#111111] focus:outline-none focus:border-[#F36B14] font-semibold cursor-pointer shrink-0 tabular-nums"
                >
                  <option value="all">All Statuses ({admins.length})</option>
                  <option value="active">Active Accounts</option>
                  <option value="disabled">Disabled Accounts</option>
                </select>

                <div className="relative w-full sm:w-64 text-xs">
                  <Search className="w-4 h-4 text-[#F36B14] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search name, username, email..."
                    value={adminSearchTerm}
                    onChange={(e) => setAdminSearchTerm(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/20 rounded-xl pl-9 pr-3 py-2 text-[#111111] placeholder-[#111111]/45 focus:outline-none focus:border-[#F36B14]"
                  />
                </div>
              </div>
            </div>

            {/* Mobile Administrator Cards (< md) */}
            <div className="md:hidden rounded-xl border border-[#F36B14]/15 bg-white divide-y divide-[#F36B14]/15">
              {filteredAdmins.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-[#F36B14] font-medium">
                  No administrator accounts found matching search or status criteria.
                </div>
              ) : (
                filteredAdmins.map((adm) => {
                  const isShowingPass = Boolean(showPasswordMap[adm.id]);
                  const passcodeText = adm.password || 'admin123';
                  const usernameDisplay = adm.username || adm.email.split('@')[0];
                  const isDisabled = adm.status === 'disabled';

                  return (
                    <div key={adm.id} className="p-3.5 space-y-3 text-xs">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className={`w-9 h-9 rounded-lg border flex items-center justify-center font-black shrink-0 overflow-hidden ${
                            isDisabled
                              ? 'bg-[#FFF1E6]/45 border-[#F36B14]/15 text-[#111111]'
                              : 'bg-[#F36B14]/10 border-[#F36B14]/25 text-[#C2510A]'
                          }`}>
                            {adm.avatarUrl ? (
                              <img src={adm.avatarUrl} alt={adm.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              adm.name.charAt(0)
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className={`font-extrabold truncate ${isDisabled ? 'text-[#111111] line-through opacity-75' : 'text-[#111111]'}`}>
                              {adm.name}
                            </p>
                            <p className="text-[10px] font-mono font-bold text-[#C2510A] truncate">
                              @{usernameDisplay}
                            </p>
                          </div>
                        </div>
                        <StatusBadge status={isDisabled ? 'disabled' : 'active'} size="xs" />
                      </div>

                      <div className="bg-[#FFF1E6]/45 rounded-xl border border-[#F36B14]/15 p-2.5 space-y-1.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#111111]/70">Role:</span>
                          <span className="font-extrabold uppercase text-[#C2510A]">
                            {adm.role === 'super_admin' ? 'Super Admin' : 'Admin'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#111111]/70">Email:</span>
                          <span className="font-mono text-[#111111] truncate">{adm.email}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#111111]/70">Department:</span>
                          <span className="font-semibold text-[#111111] truncate">{adm.department || 'Electoral Board'}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#F36B14]/15">
                          <span className="text-[#111111]/70">Passcode:</span>
                          <div className="flex items-center gap-1 font-mono">
                            <span className={isShowingPass ? 'text-[#111111] font-bold' : 'text-[#C2510A]'}>
                              {isShowingPass ? passcodeText : '••••••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleShowPassword(adm.id)}
                              className="admin-cmd-btn admin-cmd-btn-icon !min-w-[30px] !min-h-[30px] !p-1 text-[#C2510A]"
                              title={isShowingPass ? 'Hide Passcode' : 'Show Passcode'}
                            >
                              {isShowingPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(passcodeText, adm.id)}
                              className="admin-cmd-btn admin-cmd-btn-icon !min-w-[30px] !min-h-[30px] !p-1 text-[#C2510A]"
                              title="Copy Passcode"
                            >
                              {copiedId === adm.id ? <Check className="w-3.5 h-3.5 text-[#F36B14]" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 flex-wrap pt-1">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingAdminModal(adm)}
                            className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
                            title="View Administrator Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditAdminModal(adm)}
                            className="admin-cmd-btn admin-cmd-btn-icon text-[#F36B14]"
                            title="Edit Administrator Profile"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingAdminModal(adm)}
                            className="admin-cmd-btn admin-cmd-btn-icon text-[#C2510A]"
                            title="Delete Administrator Account"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleAdminStatus(adm)}
                          className={`admin-cmd-btn !rounded-lg !px-3 !py-2 text-xs gap-1 ${
                            isDisabled ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-surface'
                          }`}
                        >
                          {isDisabled ? <UserCheck className="w-3.5 h-3.5 text-white" /> : <UserX className="w-3.5 h-3.5 text-[#F36B14]" />}
                          <span>{isDisabled ? 'Enable' : 'Disable'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Tablet & Desktop Administrator Table */}
            <div className="hidden md:block overflow-x-auto rounded-xl border border-[#F36B14]/15">
              <table className="w-full text-left text-xs text-[#111111]">
                <thead className="bg-[#FFF1E6]/45 text-[#C2510A] uppercase font-extrabold text-[10px] tracking-wider border-b border-[#F36B14]/15">
                  <tr>
                    <th className="py-3.5 px-4">Administrator & ID</th>
                    <th className="py-3.5 px-4">Login Credentials</th>
                    <th className="py-3.5 px-4">Login Passcode</th>
                    <th className="py-3.5 px-4">Department / Office</th>
                    <th className="py-3.5 px-4">Phone / Contact</th>
                    <th className="py-3.5 px-4">Role Authorization</th>
                    <th className="py-3.5 px-4">Account Status</th>
                    <th className="py-3.5 px-4">Registered Date</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F36B14]/10 bg-white">
                  {filteredAdmins.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-[#F36B14] font-medium">
                        No administrator accounts found matching search or status criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredAdmins.map((adm) => {
                      const isShowingPass = Boolean(showPasswordMap[adm.id]);
                      const passcodeText = adm.password || 'admin123';
                      const usernameDisplay = adm.username || adm.email.split('@')[0];
                      const isDisabled = adm.status === 'disabled';

                      return (
                        <tr key={adm.id} className={`hover:bg-[#F36B14]/[0.03] transition-colors ${isDisabled ? 'bg-[#F36B14]/[0.02]' : ''}`}>
                          {/* Name & ID */}
                          <td className="py-3.5 px-4 font-bold text-[#111111] flex items-center gap-2.5">
                            <div className={`w-8 h-8 rounded-lg border flex items-center justify-center font-black shrink-0 overflow-hidden ${
                              isDisabled
                                ? 'bg-[#FFF1E6]/45 border-[#F36B14]/15 text-[#111111]'
                                : 'bg-[#F36B14]/10 border-[#F36B14]/25 text-[#C2510A]'
                            }`}>
                              {adm.avatarUrl ? (
                                <img src={adm.avatarUrl} alt={adm.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                              ) : (
                                adm.name.charAt(0)
                              )}
                            </div>
                            <div>
                              <p className={`font-bold ${isDisabled ? 'text-[#111111] line-through opacity-75' : 'text-[#111111]'}`}>
                                {adm.name}
                              </p>
                              <p className="text-[10px] text-[#C2510A] font-mono">{adm.id}</p>
                            </div>
                          </td>

                          {/* Login Credentials */}
                          <td className="py-3.5 px-4 space-y-0.5">
                            <p className="font-mono text-[#C2510A] font-bold text-[11px]">
                              @{usernameDisplay}
                            </p>
                            <p className="text-[#111111]/75 font-mono text-[10px]">{adm.email}</p>
                          </td>

                          {/* Login Passcode */}
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-1.5 bg-[#FFF1E6]/45 px-2.5 py-1 rounded-lg border border-[#F36B14]/15 w-fit font-mono text-[11px] tabular-nums">
                              <Key className="w-3 h-3 text-[#111111] shrink-0" />
                              <span className={isShowingPass ? 'text-[#111111] font-bold' : 'text-[#C2510A]'}>
                                {isShowingPass ? passcodeText : '••••••••'}
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleShowPassword(adm.id)}
                                className="admin-cmd-btn admin-cmd-btn-icon !min-w-[24px] !min-h-[24px] !p-1 text-[#C2510A]"
                                title={isShowingPass ? 'Hide Passcode' : 'Show Passcode'}
                              >
                                {isShowingPass ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => copyToClipboard(passcodeText, adm.id)}
                                className="admin-cmd-btn admin-cmd-btn-icon !min-w-[24px] !min-h-[24px] !p-1 text-[#C2510A]"
                                title="Copy Passcode"
                              >
                                {copiedId === adm.id ? (
                                  <Check className="w-3 h-3 text-[#F36B14]" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          </td>

                          {/* Department */}
                          <td className="py-3.5 px-4 text-[#111111]">
                            <div className="flex items-center gap-1.5">
                              <Building2 className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                              <span>{adm.department || 'Electoral Board'}</span>
                            </div>
                          </td>

                          {/* Phone */}
                          <td className="py-3.5 px-4 text-[#111111] tabular-nums">
                            <div className="flex items-center gap-1.5 font-mono text-[11px]">
                              <Phone className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                              <span>{adm.phone || '+1 (555) 019-2831'}</span>
                            </div>
                          </td>

                          {/* Role Level */}
                          <td className="py-3.5 px-4">
                            {adm.role === 'super_admin' ? (
                              <span className="px-2.5 py-1 rounded-lg bg-[#F36B14]/10 text-[#111111] border border-[#F36B14]/20 text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1">
                                Super Admin
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-lg bg-[#F36B14]/10 text-[#C2510A] border border-[#F36B14]/25 text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1">
                                Admin
                              </span>
                            )}
                          </td>

                          {/* Account Status Badge */}
                          <td className="py-3.5 px-4">
                            <StatusBadge status={isDisabled ? 'disabled' : 'active'} size="xs" />
                          </td>

                          {/* Date Registered */}
                          <td className="py-3.5 px-4 text-[#C2510A] text-[11px] tabular-nums">
                            {adm.createdAt ? formatWatLongDate(adm.createdAt) : '10 January 2026'}
                          </td>

                          {/* Action Buttons */}
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setViewingAdminModal(adm)}
                                className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
                                title="View Administrator Details"
                              >
                                <Eye className="w-4 h-4" />
                              </button>

                              <button
                                type="button"
                                onClick={() => openEditAdminModal(adm)}
                                className="admin-cmd-btn admin-cmd-btn-icon text-[#F36B14]"
                                title="Edit Administrator Profile"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>

                              <button
                                type="button"
                                onClick={() => handleToggleAdminStatus(adm)}
                                className={`admin-cmd-btn !rounded-lg !px-2.5 !py-1.5 text-xs gap-1 ${
                                  isDisabled ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-surface'
                                }`}
                                title={isDisabled ? 'Enable Admin Account Access' : 'Disable Admin Account Access'}
                              >
                                {isDisabled ? (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5 text-white" />
                                    <span className="hidden md:inline">Enable</span>
                                  </>
                                ) : (
                                  <>
                                    <UserX className="w-3.5 h-3.5 text-[#F36B14]" />
                                    <span className="hidden md:inline">Disable</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => setDeletingAdminModal(adm)}
                                className="admin-cmd-btn admin-cmd-btn-icon text-[#C2510A]"
                                title="Delete Administrator Account"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB TAB: AUDIT LOGS */}
      {activeSubTab === 'audit' && (
        <div className="bg-white border border-[#F36B14]/15 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#F36B14]/15 pb-4">
            <div>
              <h3 className="text-lg font-extrabold text-[#111111] flex items-center gap-2.5 flex-wrap">
                <ShieldCheck className="w-5 h-5 text-[#F36B14] shrink-0" />
                <span>Security Audit Trail &amp; Verification Logs</span>
                <span className="text-[11px] bg-[#F36B14]/10 text-[#C2510A] border border-[#F36B14]/25 px-2.5 py-0.5 rounded-lg font-mono font-bold tabular-nums">
                  {auditViewMode === 'auth_report' ? `${authReportRecords.length} Auth Logs` : `${auditLogs.length} System Logs`}
                </span>
              </h3>
              <p className="text-xs text-[#111111]/75 mt-1">
                Immutable security logs tracking biometric verifications, voting access code validations, account lockouts, ballot casting, and administrative activities.
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap shrink-0">
              {auditViewMode === 'auth_report' ? (
                <>
                  <button
                    type="button"
                    onClick={loadAuthAuditReport}
                    disabled={isLoadingAuthReport}
                    className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-[#F36B14] ${isLoadingAuthReport ? 'animate-spin' : ''}`} />
                    <span>Refresh Report</span>
                  </button>
                  <button
                    type="button"
                    onClick={exportAuthAuditReportCSV}
                    disabled={authReportRecords.length === 0}
                    className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                    title="Download CSV export of voter authentication audit log"
                  >
                    <Download className="w-4 h-4 text-white" />
                    <span>Export Auth CSV</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={exportAuditLogsCSV}
                    disabled={auditLogs.length === 0}
                    className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                    title="Download CSV export of security audit trail"
                  >
                    <Download className="w-4 h-4 text-white" />
                    <span>Export CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setClearLogsFeedback(null);
                      setShowClearLogsModal(true);
                    }}
                    disabled={isClearingLogs || auditLogs.length === 0}
                    className="admin-cmd-btn admin-cmd-btn-soft text-xs"
                    title="Permanently delete all records from the audit_logs table"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Clear All Logs</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Audit View Mode Switcher */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#FFF1E6]/65 rounded-xl border border-[#F36B14]/25">
            <button
              type="button"
              onClick={() => setAuditViewMode('general')}
              className={`admin-cmd-btn !rounded-lg text-xs ${
                auditViewMode === 'general'
                  ? 'admin-cmd-btn-primary'
                  : 'admin-cmd-btn-ghost text-[#111111]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span className="tabular-nums">General System Audit Trail ({auditLogs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuditViewMode('auth_report');
                loadAuthAuditReport();
              }}
              className={`admin-cmd-btn !rounded-lg text-xs ${
                auditViewMode === 'auth_report'
                  ? 'admin-cmd-btn-primary'
                  : 'admin-cmd-btn-ghost text-[#111111]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="tabular-nums">Voter 3-Factor Auth Log &amp; Report ({authReportRecords.length})</span>
            </button>
          </div>

          {/* Unlock Feedback Toast */}
          {unlockFeedback && (
            <div className={`p-4 rounded-xl border flex items-center justify-between text-xs font-bold ${
              unlockFeedback.success ? 'bg-[#F36B14]/[0.04] border-[#F36B14]/20 text-[#111111]' : 'bg-[#F36B14]/10 border-[#F36B14]/30 text-[#C2510A]'
            }`}>
              <div className="flex items-center gap-2">
                {unlockFeedback.success ? <CheckCircle2 className="w-4 h-4 text-[#111111]" /> : <AlertCircle className="w-4 h-4 text-[#F36B14]" />}
                <span>{unlockFeedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setUnlockFeedback(null)}
                className="admin-cmd-btn admin-cmd-btn-icon !min-w-[26px] !min-h-[26px] !p-1"
                aria-label="Dismiss message"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* MODE 1: VOTER AUTH REPORT */}
          {auditViewMode === 'auth_report' ? (
            <div className="space-y-5">
              {/* Summary KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                <div className="bg-[#F36B14]/[0.03] p-3.5 rounded-xl border border-[#F36B14]/15">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#111111]/75 block">Total Attempts</span>
                  <span className="text-xl font-black text-[#111111] font-mono tabular-nums mt-0.5 block">{authReportSummary?.totalAttempts ?? 0}</span>
                </div>
                <div className="bg-[#F36B14]/[0.03] p-3.5 rounded-xl border border-[#F36B14]/15">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#111111]/75 block">Successful</span>
                  <span className="text-xl font-black text-[#111111] font-mono tabular-nums mt-0.5 block">{authReportSummary?.successful ?? 0}</span>
                </div>
                <div className="bg-[#F36B14]/[0.08] p-3.5 rounded-xl border border-[#F36B14]/30">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#C2510A] block">Failed</span>
                  <span className="text-xl font-black text-[#F36B14] font-mono tabular-nums mt-0.5 block">{authReportSummary?.failed ?? 0}</span>
                </div>
                <div className="bg-[#F36B14]/[0.08] p-3.5 rounded-xl border border-[#F36B14]/30">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#C2510A] block">Locked Accounts</span>
                  <span className="text-xl font-black text-[#F36B14] font-mono tabular-nums mt-0.5 block">{authReportSummary?.locked ?? 0}</span>
                </div>
                <div className="bg-white p-3.5 rounded-xl border border-[#F36B14]/15">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#111111]/75 flex items-center gap-1">
                    <ScanFace className="w-3 h-3 text-[#111111]" /> Face Recon
                  </span>
                  <span className="text-sm font-black text-[#111111] font-mono tabular-nums block mt-1">
                    {authReportSummary?.byMethod?.face?.total ?? 0} ({authReportSummary?.byMethod?.face?.successRate ?? '0%'})
                  </span>
                </div>
                <div className="bg-white p-3.5 rounded-xl border border-[#F36B14]/15">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#111111]/75 flex items-center gap-1">
                    <Fingerprint className="w-3 h-3 text-[#111111]" /> Fingerprint
                  </span>
                  <span className="text-sm font-black text-[#111111] font-mono tabular-nums block mt-1">
                    {authReportSummary?.byMethod?.fingerprint?.total ?? 0} ({authReportSummary?.byMethod?.fingerprint?.successRate ?? '0%'})
                  </span>
                </div>
                <div className="bg-white p-3.5 rounded-xl border border-[#F36B14]/15">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#111111]/75 flex items-center gap-1">
                    <Key className="w-3 h-3 text-[#F36B14]" /> Voting Access Code
                  </span>
                  <span className="text-sm font-black text-[#111111] font-mono tabular-nums block mt-1">
                    {authReportSummary?.byMethod?.pin?.total ?? 0} ({authReportSummary?.byMethod?.pin?.successRate ?? '0%'})
                  </span>
                </div>
              </div>

              {/* Filter Toolbar */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs bg-[#F36B14]/[0.03] p-4 rounded-xl border border-[#F36B14]/15">
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#F36B14]" />
                  <input
                    type="text"
                    placeholder="Search by Voter ID, Name, Device..."
                    value={auditSearchTerm}
                    onChange={(e) => setAuditSearchTerm(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/20 rounded-xl pl-9 pr-3 py-2 text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14]"
                  />
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
                  <span className="text-[#111111] text-xs font-bold shrink-0">Method:</span>
                  <select
                    value={authReportFilterMethod}
                    onChange={(e) => setAuthReportFilterMethod(e.target.value as any)}
                    className="bg-white border border-[#F36B14]/20 rounded-xl px-3 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] text-xs font-semibold cursor-pointer"
                  >
                    <option value="all">All Methods</option>
                    <option value="face">Face Recognition</option>
                    <option value="fingerprint">Fingerprint</option>
                    <option value="pin">Voting Access Code</option>
                  </select>

                  <span className="text-[#111111] text-xs font-bold shrink-0 ml-1">Result:</span>
                  <select
                    value={authReportFilterResult}
                    onChange={(e) => setAuthReportFilterResult(e.target.value as any)}
                    className="bg-white border border-[#F36B14]/20 rounded-xl px-3 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] text-xs font-semibold cursor-pointer"
                  >
                    <option value="all">All Results</option>
                    <option value="success">Success Only</option>
                    <option value="failed">Failed Only</option>
                    <option value="locked">Account Locked</option>
                  </select>
                </div>
              </div>

              {/* Voter Auth Report Table */}
              {(() => {
                const AUTH_PAGE_SIZE = 20;
                const filteredAuthRecords = (authReportRecords || []).filter((rec) => {
                  if (authReportFilterMethod !== 'all' && rec.authMethod !== authReportFilterMethod) return false;
                  if (authReportFilterResult === 'success' && rec.verificationResult !== 'Success') return false;
                  if (authReportFilterResult === 'failed' && rec.verificationResult === 'Success') return false;
                  if (authReportFilterResult === 'locked' && !rec.verificationResult?.toLowerCase().includes('lock')) return false;
                  if (auditSearchTerm.trim()) {
                    const term = auditSearchTerm.toLowerCase();
                    const vId = (rec.voterId || '').toLowerCase();
                    const vName = (rec.voterName || '').toLowerCase();
                    const dev = (rec.deviceInfo || '').toLowerCase();
                    const res = (rec.verificationResult || '').toLowerCase();
                    return vId.includes(term) || vName.includes(term) || dev.includes(term) || res.includes(term);
                  }
                  return true;
                });
                const totalAuthPages = Math.max(1, Math.ceil(filteredAuthRecords.length / AUTH_PAGE_SIZE));
                const safeAuthPage = Math.min(authReportPage, totalAuthPages);
                const paginatedAuthRecords = filteredAuthRecords.slice(
                  (safeAuthPage - 1) * AUTH_PAGE_SIZE,
                  safeAuthPage * AUTH_PAGE_SIZE
                );

                return (
                  <div className="border border-[#F36B14]/15 rounded-xl overflow-hidden bg-white">
                    {/* Mobile Auth Audit Cards (< md) */}
                    <div className="md:hidden divide-y divide-[#F36B14]/15 text-xs">
                      {isLoadingAuthReport ? (
                        <div className="py-10 text-center space-y-2">
                          <RefreshCw className="w-7 h-7 text-[#F36B14] animate-spin mx-auto" />
                          <p className="font-bold text-sm text-[#111111]">Loading authentication audit logs...</p>
                        </div>
                      ) : filteredAuthRecords.length === 0 ? (
                        <div className="py-10 px-4 text-center space-y-2">
                          <ShieldCheck className="w-8 h-8 text-[#F36B14] opacity-60 mx-auto" />
                          <p className="font-bold text-sm text-[#111111]">No voter authentication attempts found.</p>
                        </div>
                      ) : (
                        paginatedAuthRecords.map((rec, idx) => {
                          const isSuccess = rec.verificationResult === 'Success';
                          const isLocked = rec.verificationResult?.toLowerCase().includes('lock');
                          const vObj = voters.find((v) => v.voterId === rec.voterId);
                          return (
                            <div key={rec.id || `m-auth-${idx}`} className="p-3.5 space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-extrabold text-[#111111] truncate">{rec.voterName || 'Unknown Voter'}</p>
                                  <p className="text-[10px] font-mono text-[#C2510A] font-bold">{rec.voterId}</p>
                                </div>
                                {isSuccess ? (
                                  <StatusBadge status="success" label="Success" />
                                ) : isLocked ? (
                                  <StatusBadge status="locked" label={rec.verificationResult} />
                                ) : (
                                  <StatusBadge status="failed" label={rec.verificationResult} />
                                )}
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px] text-[#111111]/80">
                                <span className="font-semibold capitalize">{rec.authMethod || 'Standard'}</span>
                                <span className="font-mono text-[#C2510A] tabular-nums">
                                  {rec.loginTime ? formatWat12hDateTime(rec.loginTime, { shortMonth: true }) : 'N/A'}
                                </span>
                              </div>
                              {(isLocked || vObj?.isLocked) && (
                                <button
                                  type="button"
                                  onClick={() => handleUnlockVoterAccount(rec.voterId)}
                                  disabled={unlockingVoterId === rec.voterId}
                                  className="admin-cmd-btn admin-cmd-btn-primary w-full !rounded-lg !py-2 text-xs"
                                >
                                  <Lock className="w-3.5 h-3.5 text-white" />
                                  <span>Unlock Voter Account</span>
                                </button>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="hidden md:block overflow-x-auto text-xs">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-[#F36B14]/[0.04] text-[#111111] uppercase font-extrabold text-[10px] tracking-wider border-b border-[#F36B14]/15">
                          <tr>
                            <th className="py-3.5 px-4">Timestamp (Login Time)</th>
                            <th className="py-3.5 px-4">Voter ID &amp; Name</th>
                            <th className="py-3.5 px-4">Auth Method</th>
                            <th className="py-3.5 px-4">Verification Result</th>
                            <th className="py-3.5 px-4">Device Info / Sensor</th>
                            <th className="py-3.5 px-4">IP Address</th>
                            <th className="py-3.5 px-4">Voting Time</th>
                            <th className="py-3.5 px-4 text-right">Account Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F36B14]/10 text-[#111111]">
                          {isLoadingAuthReport ? (
                            <tr>
                              <td colSpan={8} className="py-12 text-center text-[#111111]">
                                <div className="flex flex-col items-center justify-center space-y-2">
                                  <RefreshCw className="w-8 h-8 text-[#F36B14] animate-spin" />
                                  <p className="font-bold text-sm text-[#111111]">Loading authentication audit logs...</p>
                                </div>
                              </td>
                            </tr>
                          ) : filteredAuthRecords.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="py-12 text-center text-[#111111]">
                                <div className="flex flex-col items-center justify-center space-y-2">
                                  <ShieldCheck className="w-10 h-10 text-[#F36B14] opacity-60" />
                                  <p className="font-bold text-sm text-[#111111]">No voter authentication attempts found.</p>
                                  <p className="text-xs text-[#111111]/75">
                                    Attempts will appear here as voters verify using Face Recognition, Fingerprint, or Voting Access Code.
                                  </p>
                                </div>
                              </td>
                            </tr>
                          ) : (
                            paginatedAuthRecords.map((rec, idx) => {
                              const isSuccess = rec.verificationResult === 'Success';
                              const isLocked = rec.verificationResult?.toLowerCase().includes('lock');
                              const vObj = voters.find((v) => v.voterId === rec.voterId);

                              return (
                                <tr key={rec.id || `auth-${idx}`} className="hover:bg-[#F36B14]/[0.04] transition-colors">
                                  <td className="py-3 px-4 font-mono text-[11px] text-[#C2510A] whitespace-nowrap tabular-nums">
                                    {rec.loginTime ? formatWat12hDateTime(rec.loginTime, { shortMonth: true }) : 'N/A'}
                                  </td>
                                  <td className="py-3 px-4 whitespace-nowrap">
                                    <div className="font-bold text-[#111111]">{rec.voterName || 'Unknown Voter'}</div>
                                    <div className="text-[10px] font-mono text-[#111111] bg-[#F36B14]/10 border border-[#F36B14]/20 px-1.5 py-0.5 rounded inline-block tabular-nums mt-0.5">
                                      {rec.voterId}
                                    </div>
                                  </td>
                                  <td className="py-3 px-4 whitespace-nowrap">
                                    {rec.authMethod === 'face' && (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-[#F36B14]/10 text-[#111111] border border-[#F36B14]/25">
                                        <ScanFace className="w-3 h-3 text-[#111111]" />
                                        <span>Face Recognition</span>
                                      </span>
                                    )}
                                    {rec.authMethod === 'fingerprint' && (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-[#F36B14]/10 text-[#111111] border border-[#F36B14]/25">
                                        <Fingerprint className="w-3 h-3 text-[#111111]" />
                                        <span>Fingerprint</span>
                                      </span>
                                    )}
                                    {rec.authMethod === 'pin' && (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-[#F36B14]/10 text-[#C2510A] border border-[#F36B14]/30">
                                        <Key className="w-3 h-3 text-[#F36B14]" />
                                        <span>Voting Access Code</span>
                                      </span>
                                    )}
                                    {!['face', 'fingerprint', 'pin'].includes(rec.authMethod) && (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-[#F36B14]/[0.05] text-[#111111] border border-[#F36B14]/15">
                                        {rec.authMethod || 'Standard'}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 whitespace-nowrap">
                                    {isSuccess ? (
                                      <StatusBadge status="success" label="Success" />
                                    ) : isLocked ? (
                                      <StatusBadge status="locked" label={rec.verificationResult} />
                                    ) : (
                                      <StatusBadge status="failed" label={rec.verificationResult} />
                                    )}
                                  </td>
                                  <td className="py-3 px-4 text-[#111111] text-[11px] max-w-xs break-words">
                                    {rec.deviceInfo || 'Standard Web Terminal'}
                                  </td>
                                  <td className="py-3 px-4 font-mono text-[11px] text-[#111111] whitespace-nowrap tabular-nums">
                                    {rec.ipAddress || '127.0.0.1'}
                                  </td>
                                  <td className="py-3 px-4 whitespace-nowrap">
                                    {rec.votingTime ? (
                                      <span className="text-[#111111] font-mono text-[11px] font-bold tabular-nums">
                                        {formatWat12hTime(rec.votingTime)} WAT
                                      </span>
                                    ) : rec.hasVoted ? (
                                      <StatusBadge status="completed" label="Ballot Submitted" />
                                    ) : (
                                      <span className="text-[#111111]/75 font-medium text-[10px]">
                                        Pending Ballot Cast
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 text-right whitespace-nowrap">
                                      {(isLocked || vObj?.isLocked) && (
                                        <button
                                          type="button"
                                          onClick={() => handleUnlockVoterAccount(rec.voterId)}
                                          disabled={unlockingVoterId === rec.voterId}
                                          className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg !py-1.5 !px-2.5 text-[11px]"
                                          title="Clear lockout status and reset failed attempt count to 0"
                                        >
                                          {unlockingVoterId === rec.voterId ? (
                                            <RefreshCw className="w-3 h-3 animate-spin text-white" />
                                          ) : (
                                            <Lock className="w-3 h-3 text-white" />
                                          )}
                                          <span>Unlock Voter</span>
                                        </button>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>

                      {!isLoadingAuthReport && filteredAuthRecords.length > AUTH_PAGE_SIZE && (
                        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-[#F36B14]/15 bg-[#F36B14]/[0.02] text-xs">
                          <span className="text-[#111111]/80 font-medium tabular-nums">
                            Showing {(safeAuthPage - 1) * AUTH_PAGE_SIZE + 1}–{Math.min(safeAuthPage * AUTH_PAGE_SIZE, filteredAuthRecords.length)} of {filteredAuthRecords.length} records
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setAuthReportPage((p) => Math.max(1, p - 1))}
                              disabled={safeAuthPage <= 1}
                              className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg !py-1.5 !px-3 text-xs"
                            >
                              <ChevronLeft className="w-3.5 h-3.5 text-[#F36B14]" />
                              <span>Prev</span>
                            </button>
                            <span className="font-mono font-bold text-[#111111] px-2 tabular-nums">
                              Page {safeAuthPage} / {totalAuthPages}
                            </span>
                            <button
                              type="button"
                              onClick={() => setAuthReportPage((p) => Math.min(totalAuthPages, p + 1))}
                              disabled={safeAuthPage >= totalAuthPages}
                              className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg !py-1.5 !px-3 text-xs"
                            >
                              <span>Next</span>
                              <ChevronRight className="w-3.5 h-3.5 text-[#F36B14]" />
                            </button>
                          </div>
                        </div>
                      )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <>
              {/* Feedback banner */}
              {clearLogsFeedback && (
                <div
                  className={`p-4 rounded-xl border flex items-start gap-3 text-xs font-semibold ${
                    clearLogsFeedback.type === 'success'
                      ? 'bg-[#F36B14]/[0.04] border-[#F36B14]/20 text-[#111111]'
                      : 'bg-[#F36B14]/10 border-[#F36B14]/30 text-[#C2510A]'
                  }`}
                >
                  {clearLogsFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-5 h-5 text-[#111111] shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-[#F36B14] shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1">
                    <div className="text-sm font-bold">{clearLogsFeedback.message}</div>
                    {clearLogsFeedback.submessage && (
                      <div className="text-xs font-normal text-[#111111] mt-1">
                        {clearLogsFeedback.submessage}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setClearLogsFeedback(null)}
                    className="admin-cmd-btn admin-cmd-btn-icon !min-w-[26px] !min-h-[26px] !p-1"
                    aria-label="Dismiss notice"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Search & Category Filter Toolbar */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs bg-[#F36B14]/[0.03] p-4 rounded-xl border border-[#F36B14]/15">
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#F36B14]" />
                  <input
                    type="text"
                    placeholder="Search logs by action, actor name, or detail..."
                    value={auditSearchTerm}
                    onChange={(e) => setAuditSearchTerm(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/20 rounded-xl pl-9 pr-3 py-2 text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14]"
                  />
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
                  <span className="text-[#111111] text-xs font-bold shrink-0">Category Filter:</span>
                  <select
                    value={auditTypeFilter}
                    onChange={(e) => setAuditTypeFilter(e.target.value)}
                    className="bg-white border border-[#F36B14]/20 rounded-xl px-3 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] text-xs font-semibold cursor-pointer"
                  >
                    <option value="all">All Categories ({auditLogs.length})</option>
                    <option value="auth">Auth &amp; Logins</option>
                    <option value="voter">Voter Actions</option>
                    <option value="election">Election Config</option>
                    <option value="security">Security Events</option>
                    <option value="vote">Ballots &amp; Votes</option>
                    <option value="staff">Staff Admin</option>
                    <option value="candidate">Aspirants</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => {
                      setClearLogsFeedback(null);
                      setShowClearLogsModal(true);
                    }}
                    disabled={isClearingLogs || auditLogs.length === 0}
                    className="admin-cmd-btn admin-cmd-btn-soft text-xs ml-auto sm:ml-0"
                    title="Permanently delete all records from the audit_logs table"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear All Logs</span>
                  </button>
                </div>
              </div>

              {/* Audit Log Table */}
              {(() => {
                const AUDIT_PAGE_SIZE = 20;
                const totalAuditPages = Math.max(1, Math.ceil(filteredAuditLogs.length / AUDIT_PAGE_SIZE));
                const safeAuditPage = Math.min(auditPage, totalAuditPages);
                const paginatedAuditLogs = filteredAuditLogs.slice(
                  (safeAuditPage - 1) * AUDIT_PAGE_SIZE,
                  safeAuditPage * AUDIT_PAGE_SIZE
                );

                return (
                  <div className="border border-[#F36B14]/15 rounded-xl overflow-hidden bg-white">
                    {/* Mobile Audit Log Cards (< md) */}
                    <div className="md:hidden divide-y divide-[#F36B14]/15 text-xs">
                      {filteredAuditLogs.length === 0 ? (
                        <div className="py-10 px-4 text-center space-y-2">
                          <FileText className="w-8 h-8 text-[#F36B14] opacity-60 mx-auto" />
                          <p className="font-bold text-sm text-[#111111]">No audit logs available.</p>
                        </div>
                      ) : (
                        paginatedAuditLogs.map((log) => (
                          <div key={log.id} className="p-3.5 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="font-extrabold text-[#111111] block truncate">{log.actorName}</span>
                                <span className="text-[10px] font-mono text-[#C2510A] font-bold">
                                  {formatWat12hDateTime(log.timestamp, { shortMonth: true })}
                                </span>
                              </div>
                              <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider shrink-0 ${getAuditRoleBadge(log.actorRole)}`}>
                                {log.actorRole}
                              </span>
                            </div>
                            <p className="font-mono text-[11px] font-bold text-[#111111]">{log.action}</p>
                            <p className="text-[11px] text-[#111111]/80 break-words">{log.details}</p>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="hidden md:block overflow-x-auto text-xs">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-[#F36B14]/[0.04] text-[#111111] uppercase font-extrabold text-[10px] tracking-wider border-b border-[#F36B14]/15">
                          <tr>
                            <th className="py-3.5 px-4">Timestamp</th>
                            <th className="py-3.5 px-4">Actor / User</th>
                            <th className="py-3.5 px-4">Role</th>
                            <th className="py-3.5 px-4">Category</th>
                            <th className="py-3.5 px-4">Action Event</th>
                            <th className="py-3.5 px-4">Log Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F36B14]/10 text-[#111111]">
                          {filteredAuditLogs.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-12 text-center text-[#111111]">
                                <div className="flex flex-col items-center justify-center space-y-2">
                                  <FileText className="w-10 h-10 text-[#F36B14] opacity-60" />
                                  <p className="font-bold text-sm text-[#111111]">No audit logs available.</p>
                                  <p className="text-xs text-[#111111]/75">
                                    {auditLogs.length === 0
                                      ? 'The audit trail is now empty. All previous security activity records have been permanently removed.'
                                      : 'No audit log entries matching search or filter criteria.'}
                                  </p>
                                </div>
                              </td>
                            </tr>
                          ) : (
                            paginatedAuditLogs.map((log) => (
                              <tr key={log.id} className="hover:bg-[#F36B14]/[0.04] transition-colors">
                                <td className="py-3 px-4 font-mono text-[11px] text-[#C2510A] whitespace-nowrap tabular-nums">
                                  {formatWat12hDateTime(log.timestamp, { shortMonth: true })}
                                </td>
                                <td className="py-3 px-4 font-bold text-[#111111] whitespace-nowrap">
                                  {log.actorName}
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider ${getAuditRoleBadge(log.actorRole)}`}>
                                    {log.actorRole}
                                  </span>
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap font-mono text-[10px] uppercase text-[#C2510A] font-bold">
                                  {log.type}
                                </td>
                                <td className="py-3 px-4 font-bold text-[#111111] font-mono text-[11px] whitespace-nowrap">
                                  {log.action}
                                </td>
                                <td className="py-3 px-4 text-[#111111] text-[11px] max-w-md break-words">
                                  {log.details}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>

                    {filteredAuditLogs.length > AUDIT_PAGE_SIZE && (
                      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-[#F36B14]/15 bg-[#F36B14]/[0.02] text-xs">
                        <span className="text-[#111111]/80 font-medium tabular-nums">
                          Showing {(safeAuditPage - 1) * AUDIT_PAGE_SIZE + 1}–{Math.min(safeAuditPage * AUDIT_PAGE_SIZE, filteredAuditLogs.length)} of {filteredAuditLogs.length} logs
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                            disabled={safeAuditPage <= 1}
                            className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg !py-1.5 !px-3 text-xs"
                          >
                            <ChevronLeft className="w-3.5 h-3.5 text-[#F36B14]" />
                            <span>Prev</span>
                          </button>
                          <span className="font-mono font-bold text-[#111111] px-2 tabular-nums">
                            Page {safeAuditPage} / {totalAuditPages}
                          </span>
                          <button
                            type="button"
                            onClick={() => setAuditPage((p) => Math.min(totalAuditPages, p + 1))}
                            disabled={safeAuditPage >= totalAuditPages}
                            className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg !py-1.5 !px-3 text-xs"
                          >
                            <span>Next</span>
                            <ChevronRight className="w-3.5 h-3.5 text-[#F36B14]" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </>
          )}
        </div>
      )}

      {/* SUB TAB: BALLOT CHECKOUTS & SUPABASE DATABASE */}
      {activeSubTab === 'checkouts' && (
        <CheckoutsManager
          checkouts={checkouts}
          election={election}
          positions={positions}
          candidates={candidates}
        />
      )}

      {/* SUB TAB: CANDIDATES MANAGEMENT */}
      {activeSubTab === 'candidates' && (
        <div className="bg-white border border-[#F36B14]/15 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#F36B14]/15 pb-4">
            <div>
              <h3 className="text-lg font-extrabold text-[#111111] flex items-center gap-2.5 flex-wrap">
                <Users className="w-5 h-5 text-[#F36B14] shrink-0" />
                <span>Registered Candidate Aspirants</span>
                <span className="text-[11px] bg-[#F36B14]/10 text-[#C2510A] border border-[#F36B14]/25 px-2.5 py-0.5 rounded-lg font-mono font-bold tabular-nums">
                  {candidates.length} Aspirants
                </span>
              </h3>
              <p className="text-xs text-[#111111]/75 mt-1">
                Manage, view, edit, update, or permanently remove candidate aspirants synchronized with Supabase.
              </p>
            </div>
            <div className="flex items-start gap-5 shrink-0">
              <div className="flex flex-col items-center gap-1.5">
                <button
                  id="btn-download-aspirants-records"
                  type="button"
                  onClick={() => setShowCandidatesRegisterModal(true)}
                  className="admin-cmd-btn admin-cmd-btn-surface !w-11 !h-11 !p-0"
                  title="Download Aspirants Records (A4 Portrait Candidate Aspirants Register PDF)"
                  aria-label="Download Aspirants Records"
                >
                  <FileDown className="w-5 h-5 text-[#F36B14] stroke-[2.2]" />
                </button>
                <label
                  htmlFor="btn-download-aspirants-records"
                  className="text-[10px] font-extrabold tracking-[0.04em] text-[#111111]/85 text-center leading-tight max-w-[98px] cursor-pointer select-none"
                >
                  Download Aspirants Records
                </label>
              </div>

              <div className="flex flex-col items-center gap-1.5">
                <button
                  id="btn-add-candidate-aspirant"
                  type="button"
                  onClick={() => {
                    setAddCandError(null);
                    setCandRegDate(formatLocalDatetimeValue());
                    if (positions.length > 0 && (!candPosId || !positions.some((p) => p.id === candPosId))) {
                      setCandPosId(positions[0].id);
                    }
                    setShowAddCandModal(true);
                  }}
                  className="admin-cmd-btn admin-cmd-btn-primary !w-11 !h-11 !p-0"
                  title="Add Candidate Aspirant"
                  aria-label="New Candidate"
                >
                  <UserPlus className="w-5 h-5 text-white stroke-[2.2]" />
                </button>
                <label
                  htmlFor="btn-add-candidate-aspirant"
                  className="text-[10px] font-extrabold tracking-[0.04em] text-[#C2510A] text-center leading-tight max-w-[84px] cursor-pointer select-none"
                >
                  New Candidate
                </label>
              </div>
            </div>
          </div>

          {/* Voting-Method Candidate Automation Policy Strip + Super Admin Audit */}
          <div className="p-3.5 rounded-xl bg-[#FFF1E6]/55 border border-[#F36B14]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5">
              {canonicalCandidateVotingMode === 'registered_voters' ? (
                <UserCheck className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
              ) : canonicalCandidateVotingMode === 'scratch_card_phone' ? (
                <Phone className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
              ) : (
                <Ticket className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-[#111111]">
                    Active Election Method: {activeVotingModeMeta.title}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white border border-[#F36B14]/25 text-[#C2510A] font-bold text-[10px] uppercase">
                    {canonicalCandidateVotingMode === 'registered_voters'
                      ? 'Auto Voter Record + Voter Card'
                      : canonicalCandidateVotingMode === 'scratch_card_phone'
                      ? 'Auto Delegate Phone Credential'
                      : 'Candidate Registration Only'}
                  </span>
                </div>
                <p className="text-[11px] text-[#111111]/80 leading-relaxed">
                  {canonicalCandidateVotingMode === 'registered_voters'
                    ? 'Cleared candidates are automatically enrolled in the Normal Voter Register with a unique Voter ID, G-VOX Voting Access Code, and printable Voter Card.'
                    : canonicalCandidateVotingMode === 'scratch_card_phone'
                    ? 'Cleared candidates are automatically registered as eligible Delegate voters using their phone-linked scratch card credential (no Normal Voter Card created).'
                    : 'Scratch Card Voting is selected. Approved candidates are registered for the ballot only — no Voter Record, Voters Code, or Voter Card is generated.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isLoadingCandidateAudit}
              onClick={() => {
                void refreshCandidateAuditReport();
                setShowReconcileAuditModal(true);
              }}
              className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg !py-1.5 !px-3 text-xs shrink-0 self-start sm:self-center"
              title="Inspect candidate-mode synchronization audit"
            >
              <ShieldCheck className={`w-3.5 h-3.5 text-[#F36B14] ${isLoadingCandidateAudit ? 'animate-spin' : ''}`} />
              <span>Audit Mode Sync</span>
            </button>
          </div>

          {candidateAuditReport && candidateAuditReport.mismatchCount > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-extrabold">
                    {candidateAuditReport.mismatchCount} candidate record(s) need attention under {activeVotingModeMeta.title}
                  </p>
                  <p className="text-[11px] text-amber-900/90 mt-0.5">
                    Existing records from earlier configurations were safely preserved and never auto-deleted. Review mismatches or safely reconcile non-voting records.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowReconcileAuditModal(true)}
                className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg !py-1.5 !px-3 text-xs shrink-0 self-start sm:self-center"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-white" />
                <span>Review Mismatches ({candidateAuditReport.mismatchCount})</span>
              </button>
            </div>
          )}

          {/* Operation Notice Banner */}
          {candTabNotice && (
            <div
              className={`p-4 rounded-xl border flex items-start justify-between gap-3 text-xs ${
                candTabNotice.type === 'success'
                  ? 'bg-[#F36B14]/[0.04] border-[#F36B14]/20 text-[#111111]'
                  : 'bg-[#F36B14]/10 border-[#F36B14]/30 text-[#C2510A]'
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                {candTabNotice.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#111111] shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                )}
                <span>{candTabNotice.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setCandTabNotice(null)}
                className="admin-cmd-btn admin-cmd-btn-icon !min-w-[26px] !min-h-[26px] !p-1"
                aria-label="Dismiss notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Search, Position Filter & Status Filter Bar */}
          <div className="flex flex-col md:flex-row items-center gap-3 bg-[#F36B14]/[0.03] p-3.5 rounded-xl border border-[#F36B14]/15">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-[#111111]/70 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search candidate name, party, position, email, phone, or manifesto..."
                value={candidateSearchTerm}
                onChange={(e) => setCandidateSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-white border border-[#F36B14]/20 rounded-xl text-xs text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14]"
              />
            </div>
            <div className="w-full md:w-56">
              <select
                value={candidatePositionFilter}
                onChange={(e) => setCandidatePositionFilter(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#F36B14]/20 rounded-xl text-xs text-[#111111] focus:outline-none focus:border-[#F36B14] cursor-pointer font-semibold"
              >
                <option value="all">All Offices ({positions.length})</option>
                {positions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-full md:w-44">
              <select
                value={candidateStatusFilter}
                onChange={(e) => setCandidateStatusFilter(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#F36B14]/20 rounded-xl text-xs text-[#111111] focus:outline-none focus:border-[#F36B14] cursor-pointer font-semibold"
              >
                <option value="all">All Statuses</option>
                <option value="cleared">Cleared</option>
                <option value="pending">Pending Vetting</option>
                <option value="disqualified">Disqualified</option>
              </select>
            </div>
            <div
              className="inline-flex items-center gap-1 p-1 bg-white border border-[#F36B14]/20 rounded-xl shrink-0 self-end md:self-auto"
              role="group"
              aria-label="Candidate display layout"
            >
              <button
                type="button"
                id="btn-candidates-card-view"
                onClick={() => setCandidateViewMode('card')}
                aria-pressed={candidateViewMode === 'card'}
                title="Display aspirants as cards"
                className={`admin-cmd-btn !rounded-lg !py-1.5 !px-3 !min-h-0 text-xs gap-1.5 ${
                  candidateViewMode === 'card'
                    ? 'admin-cmd-btn-primary'
                    : '!border-transparent !shadow-none !bg-transparent text-[#111111]/75 hover:!bg-[#FFF1E6] hover:text-[#111111]'
                }`}
              >
                <LayoutGrid className={`w-3.5 h-3.5 shrink-0 ${candidateViewMode === 'card' ? 'text-white' : 'text-[#F36B14]'}`} />
                <span>Cards</span>
              </button>
              <button
                type="button"
                id="btn-candidates-table-view"
                onClick={() => setCandidateViewMode('table')}
                aria-pressed={candidateViewMode === 'table'}
                title="Display aspirants in table view"
                className={`admin-cmd-btn !rounded-lg !py-1.5 !px-3 !min-h-0 text-xs gap-1.5 ${
                  candidateViewMode === 'table'
                    ? 'admin-cmd-btn-primary'
                    : '!border-transparent !shadow-none !bg-transparent text-[#111111]/75 hover:!bg-[#FFF1E6] hover:text-[#111111]'
                }`}
              >
                <Table2 className={`w-3.5 h-3.5 shrink-0 ${candidateViewMode === 'table' ? 'text-white' : 'text-[#F36B14]'}`} />
                <span>Table</span>
              </button>
            </div>
          </div>

          {/* Candidates Grid */}
          {(() => {
            const filteredCandidates = candidates.filter((cand) => {
              if (!cand) return false;
              const term = candidateSearchTerm.toLowerCase();
              const nameStr = (cand.name || '').toLowerCase();
              const partyStr = (cand.party || '').toLowerCase();
              const posStr = (cand.positionTitle || '').toLowerCase();
              const matchesSearch =
                nameStr.includes(term) ||
                partyStr.includes(term) ||
                posStr.includes(term) ||
                (cand.email && cand.email.toLowerCase().includes(term)) ||
                (cand.phone && cand.phone.includes(term)) ||
                (cand.manifesto && cand.manifesto.toLowerCase().includes(term));

              const matchesPos =
                candidatePositionFilter === 'all' || cand.positionId === candidatePositionFilter;

              const matchesStatus =
                candidateStatusFilter === 'all' || (cand.status || 'cleared') === candidateStatusFilter;

              return matchesSearch && matchesPos && matchesStatus;
            });

            if (filteredCandidates.length === 0) {
              return (
                <div className="text-center py-12 bg-[#F36B14]/[0.02] rounded-xl border border-dashed border-[#F36B14]/20 space-y-2.5">
                  <Users className="w-10 h-10 text-[#111111]/60 mx-auto" />
                  <p className="text-[#111111] text-sm font-bold">No candidate aspirants match your search criteria.</p>
                  <p className="text-[#111111]/75 text-xs">Try clearing your filters or click "Add Candidate Aspirant" to register a candidate.</p>
                </div>
              );
            }

            const renderVoterEligibilitySummary = (cand: Candidate, compact: boolean = false) => {
              const vStatus = cand.voterRegistrationStatus;
              const candApproval = String(cand.status || 'cleared').trim().toLowerCase();

              // MODE 1: SCRATCH CARD VOTING (`scratch_card_only`)
              // Candidate registration only — hide Voter Card, Voters Code, and Retry controls
              if (canonicalCandidateVotingMode === 'scratch_card_only') {
                if (candApproval === 'pending') {
                  return (
                    <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                      <StatusBadge status="pending" label="Awaiting Candidate Approval" size="xs" />
                    </div>
                  );
                }
                if (candApproval === 'rejected' || candApproval === 'disqualified' || candApproval === 'suspended') {
                  return (
                    <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                      <StatusBadge status="disqualified" label="Disqualified / Rejected" size="xs" />
                    </div>
                  );
                }
                return (
                  <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                    <StatusBadge status="cleared" label="Candidate Registration Complete" size="xs" />
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/25 text-[10px] font-bold">
                      <Ticket className="w-3 h-3" />
                      <span>No Automatic Voter Card Required</span>
                    </span>
                  </div>
                );
              }

              // MODE 2: DELEGATE VOTING (`scratch_card_phone` / `scratch_card`)
              // Phone-linked Scratch Card delegate enrollment — hide Normal Voter Card & Voters Code controls
              if (canonicalCandidateVotingMode === 'scratch_card_phone') {
                const delegateLinked =
                  vStatus === 'automatically_registered' ||
                  vStatus === 'already_registered' ||
                  cand.candidateDelegateStatus === 'delegate_created' ||
                  cand.candidateDelegateStatus === 'already_delegate';
                if (delegateLinked) {
                  const isExisting =
                    vStatus === 'already_registered' || cand.candidateDelegateStatus === 'already_delegate';
                  return (
                    <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                      <StatusBadge
                        status={isExisting ? 'cleared' : 'synced'}
                        label={isExisting ? 'Existing Delegate Linked' : 'Delegate/Voter Record Created'}
                        size="xs"
                      />
                      <button
                        type="button"
                        onClick={() => setInspectingDelegateCandidate(cand)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFF1E6] hover:bg-[#F36B14] text-[#C2510A] hover:text-white border border-[#F36B14]/30 font-mono text-[10px] font-bold transition cursor-pointer"
                        title="Inspect linked Delegate Scratch Card credential"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>{cand.linkedDelegateMaskedSerial || cand.linkedDelegatePhone || 'Delegate Linked'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={sendingCandSmsId === cand.id}
                        onClick={() => void handleSendCandidateDelegateSms(cand)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F36B14] hover:bg-[#D95A0B] text-white text-[10px] font-bold transition cursor-pointer disabled:opacity-50"
                        title="Send Delegate Scratch Card credential via SMS"
                      >
                        <Send className={`w-3 h-3 ${sendingCandSmsId === cand.id ? 'animate-pulse' : ''}`} />
                        <span>{sendingCandSmsId === cand.id ? 'Sending...' : 'Send SMS'}</span>
                      </button>
                    </div>
                  );
                }
                if (vStatus === 'incomplete') {
                  return (
                    <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                      <StatusBadge status="pending" label="Delegate Phone Required" size="xs" />
                      <button
                        type="button"
                        onClick={() => handleOpenCompleteVoterRegModal(cand)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F36B14] hover:bg-[#D95A0B] text-white text-[10px] font-bold transition cursor-pointer"
                        title={cand.voterRegistrationError || 'Add valid phone number for Delegate Voting credential'}
                      >
                        <Phone className="w-3 h-3" />
                        <span>Complete Delegate Registration</span>
                      </button>
                    </div>
                  );
                }
                if (vStatus === 'failed') {
                  return (
                    <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                      <StatusBadge status="failed" label="Delegate Registration Failed" size="xs" />
                      <button
                        type="button"
                        disabled={retryingVoterCandId === cand.id}
                        onClick={() => handleRetryAutoVoterReg(cand)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#111111] hover:bg-[#F36B14] text-white text-[10px] font-bold transition cursor-pointer disabled:opacity-50"
                        title={cand.voterRegistrationError || 'Retry automatic delegate enrollment'}
                      >
                        <RefreshCw className={`w-3 h-3 ${retryingVoterCandId === cand.id ? 'animate-spin' : ''}`} />
                        <span>Retry</span>
                      </button>
                    </div>
                  );
                }
                if (vStatus === 'pending_candidate_approval' || candApproval === 'pending') {
                  return (
                    <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                      <StatusBadge status="pending" label="Awaiting Candidate Approval" size="xs" />
                    </div>
                  );
                }
                if (vStatus === 'not_eligible' || candApproval === 'rejected' || candApproval === 'disqualified') {
                  return (
                    <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                      <StatusBadge status="disqualified" label="Not Eligible (Delegate Roll)" size="xs" />
                    </div>
                  );
                }
                return null;
              }

              // MODE 3: NORMAL VOTING (`registered_voters`)
              const linkedVoter =
                voters.find(
                  (v) =>
                    (cand.linkedVoterRecordId && v.id === cand.linkedVoterRecordId) ||
                    (cand.linkedVoterId && v.voterId === cand.linkedVoterId)
                ) || null;
              const effectiveVoterId = linkedVoter?.voterId || cand.linkedVoterId;

              if (vStatus === 'automatically_registered' || vStatus === 'already_registered') {
                const isExisting = vStatus === 'already_registered';
                return (
                  <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                    <StatusBadge
                      status={isExisting ? 'cleared' : 'synced'}
                      label={isExisting ? 'Existing Voter Linked' : 'Voter Record Created'}
                      size="xs"
                    />
                    {cand.voterCardGenerated !== false && effectiveVoterId && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                        <BadgeCheck className="w-3 h-3" />
                        <span>Voter Card Generated</span>
                      </span>
                    )}
                    {effectiveVoterId && (
                      <button
                        type="button"
                        onClick={() => setInspectingLinkedVoterCandidate(cand)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFF1E6] hover:bg-[#F36B14] text-[#C2510A] hover:text-white border border-[#F36B14]/30 font-mono text-[10px] font-bold transition cursor-pointer"
                        title="Inspect linked Voter ID and enrollment record"
                      >
                        <UserCheck className="w-3 h-3" />
                        <span>{effectiveVoterId}</span>
                      </button>
                    )}
                    {effectiveVoterId && (
                      <button
                        type="button"
                        disabled={loadingVoterCardCandId === cand.id}
                        onClick={() => handleOpenCandidateVoterCard(cand)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#111111] hover:bg-[#F36B14] text-white text-[10px] font-bold transition cursor-pointer disabled:opacity-50"
                        title="View or Print Candidate's Official Voter Card & Voters Code"
                      >
                        <Printer className={`w-3 h-3 ${loadingVoterCardCandId === cand.id ? 'animate-pulse' : ''}`} />
                        <span>{loadingVoterCardCandId === cand.id ? 'Loading...' : 'Voter Card'}</span>
                      </button>
                    )}
                    {effectiveVoterId &&
                      (!linkedVoter?.registrationSmsStatus ||
                        linkedVoter.registrationSmsStatus === 'pending' ||
                        linkedVoter.registrationSmsStatus === 'failed' ||
                        linkedVoter.registrationSmsStatus === 'rejected') && (
                      <button
                        type="button"
                        disabled={sendingCandSmsId === cand.id}
                        onClick={() => void handleSendCandidateVoterSms(cand, linkedVoter?.id)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F36B14] hover:bg-[#D95A0B] text-white text-[10px] font-bold transition cursor-pointer disabled:opacity-50"
                        title="Send Candidate Voter ID & Voters Code via SMS"
                      >
                        <Send className={`w-3 h-3 ${sendingCandSmsId === cand.id ? 'animate-pulse' : ''}`} />
                        <span>
                          {sendingCandSmsId === cand.id
                            ? 'Sending...'
                            : linkedVoter?.registrationSmsStatus === 'failed' || linkedVoter?.registrationSmsStatus === 'rejected'
                            ? 'Resend SMS'
                            : 'Send SMS'}
                        </span>
                      </button>
                    )}
                  </div>
                );
              }
              if (vStatus === 'incomplete') {
                return (
                  <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                    <StatusBadge status="pending" label="Voter Registration Incomplete" size="xs" />
                    <button
                      type="button"
                      onClick={() => handleOpenCompleteVoterRegModal(cand)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F36B14] hover:bg-[#D95A0B] text-white text-[10px] font-bold transition cursor-pointer"
                      title={cand.voterRegistrationError || 'Complete missing mandatory voter fields'}
                    >
                      <UserPlus className="w-3 h-3" />
                      <span>Complete Voter Registration</span>
                    </button>
                  </div>
                );
              }
              if (vStatus === 'failed') {
                return (
                  <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                    <StatusBadge status="failed" label="Automatic Registration Failed" size="xs" />
                    <button
                      type="button"
                      disabled={retryingVoterCandId === cand.id}
                      onClick={() => handleRetryAutoVoterReg(cand)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#111111] hover:bg-[#F36B14] text-white text-[10px] font-bold transition cursor-pointer disabled:opacity-50"
                      title={cand.voterRegistrationError || 'Retry automatic voter enrollment'}
                    >
                      <RefreshCw className={`w-3 h-3 ${retryingVoterCandId === cand.id ? 'animate-spin' : ''}`} />
                      <span>Retry</span>
                    </button>
                  </div>
                );
              }
              if (vStatus === 'pending_candidate_approval') {
                return (
                  <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                    <StatusBadge status="pending" label="Awaiting Candidate Approval" size="xs" />
                  </div>
                );
              }
              if (vStatus === 'not_eligible') {
                return (
                  <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                    <StatusBadge status="disqualified" label="Not Eligible (Voter Roll)" size="xs" />
                  </div>
                );
              }
              return null;
            };

            if (candidateViewMode === 'table') {
              return (
                <>
                  {/* Mobile Stacked Candidate Cards even in Table Mode (< md) */}
                  <div className="md:hidden grid grid-cols-1 gap-3.5">
                    {filteredCandidates.map((cand, index) => {
                      const status = cand.status || 'cleared';
                      const ballotNum = cand.candidateNumber || cand.candidate_number || `${index + 1}`;
                      return (
                        <div key={cand.id} className="bg-white p-4 rounded-2xl border border-[#F36B14]/20 space-y-3 shadow-xs">
                          <div className="flex items-start gap-3">
                            <img
                              src={cand.photoUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400'}
                              alt={cand.name}
                              className="w-14 h-14 rounded-xl object-cover border border-[#F36B14]/25 bg-white shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap mb-1">
                                <span className="text-[10px] font-mono font-bold text-[#111111] bg-[#FFF1E6] px-1.5 py-0.5 rounded border border-[#F36B14]/20">
                                  #{ballotNum}
                                </span>
                                <span className="text-[10px] uppercase font-bold text-[#C2510A] bg-[#F36B14]/10 border border-[#F36B14]/20 px-2 py-0.5 rounded-md">
                                  {cand.positionTitle}
                                </span>
                                <StatusBadge status={status} size="xs" />
                              </div>
                              <h4 className="font-extrabold text-[#111111] text-sm truncate">{cand.name}</h4>
                              <p className="text-xs text-[#C2510A] font-semibold truncate">{cand.party || 'Independent'}</p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F36B14]/15 text-xs">
                            <span className="font-mono font-bold text-[#111111] bg-[#FFF1E6] px-2.5 py-1 rounded-lg tabular-nums">
                              {cand.votesCount} votes
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => setRegistrationDetailsCandidate(cand)}
                                className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg !py-2 !px-2.5 text-xs"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>Details</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEditCandModal(cand)}
                                className="admin-cmd-btn admin-cmd-btn-icon text-[#F36B14]"
                                aria-label={`Edit ${cand.name}`}
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRequestDeleteCandidate(cand)}
                                className="admin-cmd-btn admin-cmd-btn-icon text-[#C2510A]"
                                aria-label={`Delete ${cand.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Tablet & Desktop Candidate Table */}
                  <div className="hidden md:block bg-white border border-[#F36B14]/20 rounded-2xl overflow-hidden shadow-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#FFF1E6]/70 border-b border-[#F36B14]/20 text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                          <th className="py-3 px-4 w-16">Ballot #</th>
                          <th className="py-3 px-4 min-w-[200px]">Candidate Aspirant</th>
                          <th className="py-3 px-4 min-w-[140px]">Position / Office</th>
                          <th className="py-3 px-4 min-w-[180px]">Contact &amp; Registered Date</th>
                          <th className="py-3 px-4 min-w-[210px]">Vetting &amp; Voter Roll Status</th>
                          <th className="py-3 px-4 text-right">Votes</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F36B14]/12">
                        {filteredCandidates.map((cand, index) => {
                          const status = cand.status || 'cleared';
                          const ballotNum = cand.candidateNumber || cand.candidate_number || `${index + 1}`;
                          const regDateDisplay = (cand.registrationDate || cand.createdAt)
                            ? formatWatLongDate(cand.registrationDate || cand.createdAt || '')
                            : null;
                          return (
                            <tr
                              key={cand.id}
                              className="hover:bg-[#FFF1E6]/35 transition-colors"
                            >
                              <td className="py-3 px-4 font-mono font-bold text-[#111111] tabular-nums whitespace-nowrap">
                                #{ballotNum}
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-3">
                                  <div className="relative shrink-0">
                                    <img
                                      src={cand.photoUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400'}
                                      alt={cand.name}
                                      className="w-10 h-10 rounded-xl object-cover border border-[#F36B14]/25 bg-white"
                                    />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-extrabold text-[#111111] truncate max-w-[190px]">
                                      {cand.name}
                                    </div>
                                    <div className="text-[11px] font-semibold text-[#C2510A] truncate max-w-[190px]">
                                      {cand.party || 'Independent'}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <span className="text-[10px] uppercase font-bold text-[#C2510A] bg-[#F36B14]/10 border border-[#F36B14]/20 px-2 py-0.5 rounded-md inline-block">
                                  {cand.positionTitle}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-[11px] text-[#111111]/85">
                                <div className="space-y-0.5 max-w-[230px]">
                                  {cand.email && (
                                    <div className="flex items-center gap-1.5 truncate font-mono">
                                      <Mail className="w-3 h-3 text-[#F36B14] shrink-0" />
                                      <span className="truncate">{cand.email}</span>
                                    </div>
                                  )}
                                  {cand.phone && (
                                    <div className="flex items-center gap-1.5 font-mono tabular-nums">
                                      <Phone className="w-3 h-3 text-[#F36B14] shrink-0" />
                                      <span>{cand.phone}</span>
                                    </div>
                                  )}
                                  {regDateDisplay && (
                                    <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#111111]/70">
                                      <Calendar className="w-3 h-3 text-[#F36B14] shrink-0" />
                                      <span>Reg: {regDateDisplay}</span>
                                    </div>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex flex-col items-start gap-1.5">
                                  <StatusBadge status={status} size="xs" />
                                  {renderVoterEligibilitySummary(cand, true)}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-extrabold text-[#111111] tabular-nums whitespace-nowrap">
                                {cand.votesCount}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setRegistrationDetailsCandidate(cand)}
                                    className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg !py-1.5 !px-2.5 !min-h-[32px] text-xs"
                                    title="View, Download PDF, or Print Registration Details"
                                  >
                                    <FileText className="w-3.5 h-3.5" />
                                    <span>Registration Details</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setViewingCandidate(cand)}
                                    className="admin-cmd-btn admin-cmd-btn-icon !min-w-[32px] !min-h-[32px] !p-1.5"
                                    title="View Candidate Aspirant Profile"
                                    aria-label={`View ${cand.name}`}
                                  >
                                    <Eye className="w-3.5 h-3.5 text-[#111111]" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditCandModal(cand)}
                                    className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg !py-1.5 !px-2.5 !min-h-[32px] text-xs"
                                    title="Edit Candidate Aspirant"
                                  >
                                    <Edit2 className="w-3.5 h-3.5 text-[#F36B14]" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRequestDeleteCandidate(cand)}
                                    className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg !py-1.5 !px-2.5 !min-h-[32px] text-xs"
                                    title="Delete Candidate Aspirant"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Remove</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
                </>
              );
            }

            return (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredCandidates.map((cand) => {
                  const status = cand.status || 'cleared';
                  const regDateStr = (cand.registrationDate || cand.createdAt)
                    ? formatWatLongDate(cand.registrationDate || cand.createdAt || '')
                    : null;

                  return (
                    <div
                      key={cand.id}
                      className="bg-white p-4.5 rounded-2xl border border-[#F36B14]/15 space-y-3 relative group hover:border-[#F36B14]/35 hover:shadow-md transition-all flex flex-col justify-between shadow-xs"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start gap-3">
                          <div className="relative shrink-0">
                            <img
                              src={cand.photoUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400'}
                              alt={cand.name}
                              className="w-14 h-14 rounded-xl object-cover border-2 border-white shadow-sm"
                            />
                            <span
                              className={`absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-white shadow-xs ${
                                status === 'cleared'
                                  ? 'bg-[#F36B14]'
                                  : 'bg-[#F36B14]/55'
                              }`}
                              title={`Status: ${status}`}
                            />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap mb-1">
                              {(cand.candidateNumber || cand.candidate_number) && (
                                <span className="text-[10px] font-mono font-bold text-[#111111] bg-[#F36B14]/[0.05] px-1.5 py-0.5 rounded border border-[#F36B14]/20 tabular-nums">
                                  #{cand.candidateNumber || cand.candidate_number}
                                </span>
                              )}
                              <span className="text-[10px] uppercase font-bold text-[#C2510A] bg-[#F36B14]/10 border border-[#F36B14]/20 px-2 py-0.5 rounded-md inline-block">
                                {cand.positionTitle}
                              </span>
                              <StatusBadge status={status} />
                            </div>
                            <h4 className="font-extrabold text-[#111111] text-base truncate">{cand.name}</h4>
                            <p className="text-xs text-[#C2510A] font-semibold truncate">{cand.party}</p>
                          </div>
                        </div>

                        {/* Voting-Method Candidate Automation Status Strip */}
                        {(cand.voterRegistrationStatus || canonicalCandidateVotingMode === 'scratch_card_only') && (
                          <div className="bg-[#FFF1E6]/55 p-2.5 rounded-xl border border-[#F36B14]/20 space-y-1.5">
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#C2510A] block">
                              {canonicalCandidateVotingMode === 'registered_voters'
                                ? 'Official Voter Roll & Voter Card Status'
                                : canonicalCandidateVotingMode === 'scratch_card_phone'
                                ? 'Delegate Voting Eligibility Status'
                                : 'Scratch Card Election Registration'}
                            </span>
                            {renderVoterEligibilitySummary(cand, true)}
                          </div>
                        )}

                        {/* Contact & Registration Date */}
                        {(cand.email || cand.phone || regDateStr) && (
                          <div className="bg-[#F36B14]/[0.03] p-2.5 rounded-xl border border-[#F36B14]/15 text-xs space-y-1 text-[#111111]">
                            {cand.email && (
                              <div className="flex items-center gap-1.5 truncate">
                                <Mail className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                                <span className="truncate text-[11px] font-mono">{cand.email}</span>
                              </div>
                            )}
                            {cand.phone && (
                              <div className="flex items-center gap-1.5">
                                <Phone className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                                <span className="text-[11px] font-mono tabular-nums">{cand.phone}</span>
                              </div>
                            )}
                            {regDateStr && (
                              <div className="flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                                <span className="text-[11px] font-mono text-[#111111]/80">Registered: {regDateStr}</span>
                              </div>
                            )}
                          </div>
                        )}

                        {cand.manifesto && (
                          <div className="bg-[#F36B14]/[0.02] p-2.5 rounded-xl border border-[#F36B14]/10">
                            <p className="text-xs text-[#111111]/85 line-clamp-2 italic">"{cand.manifesto}"</p>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#F36B14]/15 text-xs mt-2">
                        <span className="font-mono font-bold text-[#111111] bg-[#F36B14]/[0.04] border border-[#F36B14]/15 px-2.5 py-1 rounded-lg text-[11px] tabular-nums">
                          {cand.votesCount} votes
                        </span>

                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setRegistrationDetailsCandidate(cand)}
                            className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg !py-1.5 !px-2.5 text-xs"
                            title="View, Download PDF, or Print Registration Details"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Registration Details</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setViewingCandidate(cand)}
                            className="admin-cmd-btn admin-cmd-btn-icon"
                            title="View Candidate Aspirant Profile"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#111111]" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenEditCandModal(cand)}
                            className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg !py-1.5 !px-2.5 text-xs"
                            title="Edit Candidate Aspirant"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-[#F36B14]" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRequestDeleteCandidate(cand)}
                            className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg !py-1.5 !px-2.5 text-xs"
                            title="Delete Candidate Aspirant"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* SUB TAB: ELECTIVE POSITIONS */}
      {activeSubTab === 'positions' && (
        <div className="space-y-6">
          {/* Header & Add Position Form Card */}
          <div className="bg-white border border-[#F36B14]/15 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#F36B14]/15 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-[#111111] flex items-center gap-2.5 flex-wrap">
                  <Award className="w-5 h-5 text-[#F36B14] shrink-0" />
                  <span>Elective Positions &amp; Contest Offices</span>
                  <span className="text-[11px] bg-[#F36B14]/10 text-[#C2510A] border border-[#F36B14]/25 px-2.5 py-0.5 rounded-lg font-mono font-bold tabular-nums">
                    {positions.length} Registered
                  </span>
                </h3>
                <p className="text-xs text-[#111111]/75 mt-1">
                  Create, edit, reorder, and configure elective contest positions. These positions structure the official ballot and aspirant registries.
                </p>
              </div>

              <div className="flex flex-col items-center gap-1.5 shrink-0 self-start sm:self-auto">
                <button
                  id="btn-add-elective-position"
                  type="button"
                  onClick={() => {
                    setPosTitle('');
                    setPosDesc('');
                    setPosDisplayOrder(positions.length + 1);
                    setAddPosError(null);
                    setShowAddPosModal(true);
                  }}
                  title="Add Elective Position"
                  aria-label="Add Elective Position"
                  className="admin-cmd-btn admin-cmd-btn-primary !w-11 !h-11 !p-0"
                >
                  <Plus className="w-5 h-5 text-white stroke-[2.5]" />
                </button>
                <label
                  htmlFor="btn-add-elective-position"
                  className="text-[10px] font-extrabold tracking-[0.14em] uppercase text-[#C2510A] leading-none cursor-pointer select-none"
                >
                  AEP
                </label>
              </div>
            </div>

            {/* Quick Add Position Form */}
            <form onSubmit={handleAddPosSubmit} className="bg-[#F36B14]/[0.03] p-4 rounded-xl border border-[#F36B14]/15 space-y-3">
              <span className="text-[11px] font-extrabold text-[#C2510A] uppercase tracking-wider block">
                Register New Elective Position
              </span>

              {addPosError && (
                <div className="p-3 bg-[#F36B14]/10 border border-[#F36B14]/30 text-[#C2510A] rounded-xl text-xs flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                    <span className="font-semibold">{addPosError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddPosError(null)}
                    className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg !py-1 !px-2.5 text-xs shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
                <div className="sm:col-span-4">
                  <label className="text-[11px] font-bold text-[#111111] block mb-1">Position Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. PRESIDENT, SECRETARY GENERAL"
                    value={posTitle}
                    onChange={(e) => {
                      setPosTitle(e.target.value);
                      if (addPosError) setAddPosError(null);
                    }}
                    className={`w-full bg-white border ${
                      (posTitle.trim() && positions.some(p => (p.title || (p as any).position_name || '').trim().replace(/\s+/g, ' ').toLowerCase() === posTitle.trim().replace(/\s+/g, ' ').toLowerCase())) || (addPosError && addPosError.includes(posTitle.trim()))
                        ? 'border-[#F36B14] ring-2 ring-[#F36B14]/25 bg-[#F36B14]/10 text-[#C2510A] font-bold'
                        : 'border-[#F36B14]/20 text-[#111111]'
                    } rounded-xl px-3.5 py-2.5 placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14]`}
                  />
                  {posTitle.trim() && positions.some(p => (p.title || (p as any).position_name || '').trim().replace(/\s+/g, ' ').toLowerCase() === posTitle.trim().replace(/\s+/g, ' ').toLowerCase()) && (
                    <p className="text-[11px] text-[#C2510A] font-semibold mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#F36B14]" />
                      <span>The position "{posTitle.trim()}" already exists and cannot be registered again.</span>
                    </p>
                  )}
                </div>
                <div className="sm:col-span-5">
                  <label className="text-[11px] font-bold text-[#111111] block mb-1">Short Description / Role</label>
                  <input
                    type="text"
                    placeholder="e.g. Executive leadership and representation..."
                    value={posDesc}
                    onChange={(e) => setPosDesc(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/20 rounded-xl px-3.5 py-2.5 text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14]"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="text-[11px] font-bold text-[#111111] block mb-1">Order</label>
                  <input
                    type="number"
                    min="1"
                    value={posDisplayOrder}
                    onChange={(e) => setPosDisplayOrder(parseInt(e.target.value) || 1)}
                    className="w-full bg-white border border-[#F36B14]/20 rounded-xl px-3 py-2.5 text-[#111111] text-center tabular-nums focus:outline-none focus:border-[#F36B14]"
                  />
                </div>
                <div className="sm:col-span-2 flex items-end">
                  <button
                    type="submit"
                    disabled={isAddingPos}
                    className="admin-cmd-btn admin-cmd-btn-primary w-full py-2.5 text-xs"
                  >
                    {isAddingPos ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-white" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4 text-white" />
                        <span>Save Position</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Registered Elective Positions Display */}
          <div className="bg-white border border-[#F36B14]/15 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-[#F36B14]/15 pb-4 gap-3">
              <div>
                <h4 className="text-base font-extrabold text-[#111111] tabular-nums">Registered Elective Positions ({positions.length})</h4>
                <p className="text-xs text-[#111111]/75 mt-0.5">Real-time contested and unopposed status monitoring with candidate linkages</p>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#111111]/70" />
                  <input
                    type="text"
                    placeholder="Search positions..."
                    value={positionSearchTerm}
                    onChange={(e) => setPositionSearchTerm(e.target.value)}
                    className="bg-[#F36B14]/[0.03] border border-[#F36B14]/20 rounded-xl pl-8 pr-3 py-2 text-xs text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14] focus:bg-white w-48 sm:w-60"
                  />
                </div>
                <span className="text-xs bg-[#F36B14]/10 text-[#C2510A] px-3 py-2 rounded-xl font-bold border border-[#F36B14]/25 shrink-0 tabular-nums">
                  {candidates.length} Candidates Linked
                </span>
              </div>
            </div>

            {/* Position Contest Status Filter Bar */}
            {positions.length > 0 && (
              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#FFF1E6]/65 rounded-xl border border-[#F36B14]/25">
                <button
                  type="button"
                  onClick={() => setPositionStatusFilter('all')}
                  className={`admin-cmd-btn !rounded-lg text-xs ${
                    positionStatusFilter === 'all'
                      ? 'admin-cmd-btn-primary'
                      : 'admin-cmd-btn-ghost text-[#111111]'
                  }`}
                >
                  <span>All Positions</span>
                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums ${positionStatusFilter === 'all' ? 'bg-white/20 text-white' : 'bg-[#FFF1E6] border border-[#F36B14]/20 text-[#C2510A]'}`}>{positions.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPositionStatusFilter('contested')}
                  className={`admin-cmd-btn !rounded-lg text-xs ${
                    positionStatusFilter === 'contested'
                      ? 'admin-cmd-btn-primary'
                      : 'admin-cmd-btn-ghost text-[#111111]'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Contested</span>
                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums ${positionStatusFilter === 'contested' ? 'bg-white/20 text-white' : 'bg-[#FFF1E6] border border-[#F36B14]/20 text-[#C2510A]'}`}>
                    {positions.filter((p) => candidates.filter((c) => c.positionId === p.id && c.status !== 'rejected' && c.status !== 'disqualified').length > 1).length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPositionStatusFilter('unopposed')}
                  className={`admin-cmd-btn !rounded-lg text-xs ${
                    positionStatusFilter === 'unopposed'
                      ? 'admin-cmd-btn-primary'
                      : 'admin-cmd-btn-ghost text-[#111111]'
                  }`}
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>Unopposed (Automatic Winners)</span>
                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums ${positionStatusFilter === 'unopposed' ? 'bg-white/20 text-white' : 'bg-[#FFF1E6] border border-[#F36B14]/20 text-[#C2510A]'}`}>
                    {positions.filter((p) => candidates.filter((c) => c.positionId === p.id && c.status !== 'rejected' && c.status !== 'disqualified').length === 1).length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPositionStatusFilter('vacant')}
                  className={`admin-cmd-btn !rounded-lg text-xs ${
                    positionStatusFilter === 'vacant'
                      ? 'admin-cmd-btn-primary'
                      : 'admin-cmd-btn-ghost text-[#111111]'
                  }`}
                >
                  <span>Vacant</span>
                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums ${positionStatusFilter === 'vacant' ? 'bg-white/20 text-white' : 'bg-[#FFF1E6] border border-[#F36B14]/20 text-[#C2510A]'}`}>
                    {positions.filter((p) => candidates.filter((c) => c.positionId === p.id && c.status !== 'rejected' && c.status !== 'disqualified').length === 0).length}
                  </span>
                </button>
              </div>
            )}

            {posTabNotice && (
              <div
                className={`p-4 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                  posTabNotice.type === 'success'
                    ? 'bg-[#F36B14]/[0.04] border-[#F36B14]/20 text-[#111111]'
                    : 'bg-[#F36B14]/10 border-[#F36B14]/30 text-[#C2510A]'
                }`}
              >
                <div className="flex items-center gap-2">
                  {posTabNotice.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-[#111111] shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                  )}
                  <span className="font-semibold">{posTabNotice.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPosTabNotice(null)}
                  className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg !py-1 !px-2.5 text-xs shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {positions.length === 0 ? (
              <div className="text-center py-12 bg-[#F36B14]/[0.02] rounded-xl border border-dashed border-[#F36B14]/20 space-y-2.5">
                <Award className="w-10 h-10 text-[#111111]/60 mx-auto" />
                <p className="text-[#111111] text-sm font-bold">No elective positions registered yet.</p>
                <p className="text-[#111111]/75 text-xs">Use the form above to register your first elective position.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {positions
                  .filter((p) => {
                    const q = positionSearchTerm.trim().toLowerCase();
                    const matchesSearch = !q ||
                      (p.title && p.title.toLowerCase().includes(q)) ||
                      (p.description && p.description.toLowerCase().includes(q));
                    if (!matchesSearch) return false;

                    const posApproved = candidates.filter(
                      (c) => c.positionId === p.id && c.status !== 'rejected' && c.status !== 'disqualified'
                    );

                    if (positionStatusFilter === 'contested') return posApproved.length > 1;
                    if (positionStatusFilter === 'unopposed') return posApproved.length === 1;
                    if (positionStatusFilter === 'vacant') return posApproved.length === 0;
                    return true;
                  })
                  .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0))
                  .map((pos) => {
                    const posCandidates = candidates
                      .filter((c) => c.positionId === pos.id)
                      .sort((a, b) => b.votesCount - a.votesCount);

                    const posApprovedCandidates = posCandidates.filter(
                      (c) => c.status !== 'rejected' && c.status !== 'disqualified'
                    );
                    const isUnopposed = posApprovedCandidates.length === 1;
                    const isContested = posApprovedCandidates.length > 1;
                    const isVacant = posApprovedCandidates.length === 0;

                    const posTotal = posCandidates.reduce((s, c) => s + c.votesCount, 0);
                    const winner = isUnopposed ? posApprovedCandidates[0] : posCandidates[0];

                    return (
                      <div key={pos.id} className="bg-white p-5 rounded-2xl border border-[#F36B14]/15 space-y-4 flex flex-col justify-between hover:border-[#F36B14]/35 hover:shadow-md transition-all shadow-xs">
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[10px] uppercase font-mono font-bold text-[#111111] bg-[#F36B14]/[0.05] border border-[#F36B14]/15 px-2 py-0.5 rounded-md">
                                  Elective Office
                                </span>
                                <span className="text-[10px] font-mono font-bold text-[#C2510A] bg-[#F36B14]/10 border border-[#F36B14]/20 px-2 py-0.5 rounded-md tabular-nums">
                                  Order #{pos.displayOrder || 1}
                                </span>
                                {isUnopposed && (
                                  <StatusBadge status="unopposed" label="Unopposed — Automatic Winner" />
                                )}
                                {isContested && (
                                  <StatusBadge status="contested" label={`Contested (${posApprovedCandidates.length} Candidates)`} />
                                )}
                                {isVacant && (
                                  <StatusBadge status="vacant" label="Vacant (0 Candidates)" />
                                )}
                              </div>
                              <h4 className="font-extrabold text-[#111111] text-lg">{pos.title}</h4>
                              <p className="text-xs text-[#111111]/75">{pos.description || 'No description provided.'}</p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleOpenEditPosition(pos)}
                                className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg !py-1.5 !px-2.5 text-xs"
                                title="Edit Elective Position"
                              >
                                <Edit2 className="w-3.5 h-3.5 text-[#F36B14]" />
                                <span>Edit</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleRequestDeletePosition(pos)}
                                className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg !py-1.5 !px-2.5 text-xs"
                                title="Remove Elective Position"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Remove</span>
                              </button>
                            </div>
                          </div>

                          {/* Registered Candidate Aspirants List under this position */}
                          <div className="space-y-2 pt-3 border-t border-[#F36B14]/15">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-[#111111] tabular-nums">
                                Registered Aspirants ({posCandidates.length})
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setCandPosId(pos.id);
                                  setShowAddCandModal(true);
                                }}
                                className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg !py-1 !px-2.5 text-[11px]"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Register Aspirant</span>
                              </button>
                            </div>

                            {posCandidates.length === 0 ? (
                              <p className="text-xs text-[#111111]/70 italic bg-[#F36B14]/[0.02] p-3 rounded-xl border border-[#F36B14]/10 text-center">
                                No candidate aspirants registered for this position yet.
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {posCandidates.map((cand) => (
                                  <div
                                    key={cand.id}
                                    className="bg-[#F36B14]/[0.03] p-2.5 rounded-xl border border-[#F36B14]/15 flex items-center justify-between gap-3"
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <img
                                        src={cand.photoUrl}
                                        alt={cand.name}
                                        className="w-8 h-8 rounded-lg object-cover border border-[#F36B14]/15 shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <p className="font-bold text-[#111111] text-xs truncate">{cand.name}</p>
                                        <p className="text-[10px] text-[#C2510A] truncate">{cand.party}</p>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span className="font-mono text-xs font-bold text-[#111111] tabular-nums mr-1">
                                        {cand.votesCount} votes
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEditCandModal(cand)}
                                        className="admin-cmd-btn admin-cmd-btn-icon text-[#F36B14]"
                                        title="Edit Candidate Aspirant"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRequestDeleteCandidate(cand)}
                                        className="admin-cmd-btn admin-cmd-btn-icon text-[#C2510A]"
                                        title="Delete Candidate Aspirant"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        {winner && (winner.votesCount > 0 || isUnopposed) && (
                          <div className="bg-[#F36B14]/[0.04] p-3.5 rounded-xl border border-[#F36B14]/15 space-y-2.5 mt-2">
                            <div className="flex items-center justify-between text-xs gap-2">
                              <span className="text-[10px] uppercase font-extrabold text-[#111111] flex items-center gap-1.5">
                                <Award className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                                <span>{isUnopposed ? 'Automatically Elected (Unopposed)' : 'Leading Aspirant / Winner'}</span>
                              </span>
                              <span className="font-mono text-[#C2510A] font-bold tabular-nums shrink-0">
                                {isUnopposed ? 'Elected Unopposed' : `${winner.votesCount} votes`}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setSignatoryPromptWinnerCert({
                                  candidateId: winner.id,
                                  candidateName: winner.name || 'Candidate',
                                  studentName: winner.name || 'Candidate',
                                  candidateParty: winner.party || 'N/A',
                                  className: winner.party || pos.title || 'Class',
                                  term: 'Final_Term',
                                  session: election.title?.match(/\b(20\d\d[-/]\d{2,4}|20\d\d)\b/)?.[0] || `${new Date().getFullYear()}_${new Date().getFullYear() + 1}`,
                                  candidatePhoto: winner.photoUrl || '',
                                  positionTitle: pos.title,
                                  votesCount: winner.votesCount || 0,
                                  totalPositionVotes: posTotal,
                                  votePercentage: posCandidates.length === 1 ? 100 : posTotal > 0 ? Math.round((winner.votesCount / posTotal) * 100) : 0,
                                  electionTitle: election.title,
                                  organization: election.organization,
                                  electionDate: election.endDate,
                                  email: winner.email,
                                  phone: winner.phone,
                                  candidateNumber: winner.candidateNumber,
                                  isUnopposed: posCandidates.length === 1,
                                })
                              }
                              className="admin-cmd-btn admin-cmd-btn-primary w-full text-xs"
                            >
                              <Award className="w-3.5 h-3.5 text-white" />
                              <span>Generate / View Return Certificate</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB TAB: ELECTION RESULTS TABLE & OFFICIAL RETURNS */}
      {activeSubTab === 'results' && (
        <div className="space-y-6">
          {/* Results Header Card */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-[#F36B14]/15 p-5 sm:p-6 rounded-2xl shadow-xs">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-3 py-1 bg-[#F36B14]/[0.06] text-[#111111] border border-[#F36B14]/20 text-[11px] font-extrabold uppercase tracking-wider rounded-lg inline-flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Certified Election Outcome Table</span>
                </span>
                <StatusBadge
                  status={(election?.status || 'active').toLowerCase()}
                  label={`Status: ${(election?.status || 'active').toUpperCase()}`}
                />
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-[#111111] tracking-tight">
                {election.title}
              </h2>
              <p className="text-xs text-[#111111]/75 flex items-center gap-2 flex-wrap tabular-nums">
                <span>Organization: <strong className="text-[#111111]">{election.organization}</strong></span>
                <span className="text-[#111111]/40">|</span>
                <span>Total Ballots Cast: <strong className="text-[#C2510A]">{systemStats.totalVotesCast}</strong></span>
                <span className="text-[#111111]/40">|</span>
                <span>Voter Turnout: <strong className="text-[#C2510A]">{systemStats.turnoutPercentage}%</strong></span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSubTab('reports_certificates')}
              className="admin-cmd-btn admin-cmd-btn-primary text-xs shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-white" />
              <span>Open Reports &amp; Certificate Centre</span>
            </button>
          </div>

          {/* Quick Metrics Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-[#F36B14]/15 p-4 rounded-2xl shadow-xs">
              <p className="text-[10px] sm:text-[11px] text-[#111111]/75 uppercase tracking-wider font-extrabold">Contest Positions</p>
              <p className="text-2xl sm:text-3xl font-black text-[#111111] mt-1 tabular-nums">{positions.length}</p>
              <p className="text-[10px] text-[#111111]/70 mt-0.5">Offices open for election</p>
            </div>

            <div className="bg-white border border-[#F36B14]/15 p-4 rounded-2xl shadow-xs">
              <p className="text-[10px] sm:text-[11px] text-[#111111]/75 uppercase tracking-wider font-extrabold">Total Aspirants</p>
              <p className="text-2xl sm:text-3xl font-black text-[#F36B14] mt-1 tabular-nums">{candidates.length}</p>
              <p className="text-[10px] text-[#C2510A] mt-0.5">Voted &amp; unvoted candidates</p>
            </div>

            <div className="bg-white border border-[#F36B14]/15 p-4 rounded-2xl shadow-xs">
              <p className="text-[10px] sm:text-[11px] text-[#111111]/75 uppercase tracking-wider font-extrabold">Unopposed Seats</p>
              <p className="text-2xl sm:text-3xl font-black text-[#111111] mt-1 tabular-nums">
                {positions.filter((p) => candidates.filter((c) => c.positionId === p.id).length === 1).length}
              </p>
              <p className="text-[10px] text-[#111111]/80 font-semibold mt-0.5">100% Unopposed Returns</p>
            </div>

            <div className="bg-white border border-[#F36B14]/15 p-4 rounded-2xl shadow-xs">
              <p className="text-[10px] sm:text-[11px] text-[#111111]/75 uppercase tracking-wider font-extrabold">Total Votes Cast</p>
              <p className="text-2xl sm:text-3xl font-black text-[#F36B14] mt-1 tabular-nums">{systemStats.totalVotesCast}</p>
              <p className="text-[10px] text-[#C2510A] mt-0.5 tabular-nums">Turnout: {systemStats.turnoutPercentage}%</p>
            </div>
          </div>

          {/* Search and Filters Bar */}
          <div className="bg-white border border-[#F36B14]/15 p-4 rounded-2xl shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#111111]/70 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search candidate or party..."
                value={resultsSearchTerm}
                onChange={(e) => setResultsSearchTerm(e.target.value)}
                className="w-full bg-[#F36B14]/[0.03] border border-[#F36B14]/20 rounded-xl pl-9 pr-8 py-2 text-xs text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14] focus:bg-white transition"
              />
              {resultsSearchTerm && (
                <button
                  type="button"
                  onClick={() => setResultsSearchTerm('')}
                  className="btn-input-icon absolute right-2.5 top-1/2 -translate-y-1/2 text-[#111111]/70 hover:text-[#F36B14] cursor-pointer p-1"
                  aria-label="Clear results search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5 flex-wrap w-full sm:w-auto justify-end">
              <select
                value={resultsPositionFilter}
                onChange={(e) => setResultsPositionFilter(e.target.value)}
                className="bg-[#F36B14]/[0.03] border border-[#F36B14]/20 rounded-xl px-3 py-2 text-xs text-[#111111] font-semibold focus:outline-none focus:border-[#F36B14] cursor-pointer"
              >
                <option value="all">All Positions ({positions.length})</option>
                {positions.map((pos) => (
                  <option key={pos.id} value={pos.id}>
                    {pos.title}
                  </option>
                ))}
              </select>

              <div className="inline-flex flex-wrap items-center gap-1 bg-[#FFF1E6]/65 p-1 rounded-xl border border-[#F36B14]/25 text-xs">
                <button
                  type="button"
                  onClick={() => setResultsStatusFilter('all')}
                  className={`admin-cmd-btn !rounded-lg !py-1.5 !px-3 text-[11px] ${
                    resultsStatusFilter === 'all' ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-ghost text-[#111111]'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setResultsStatusFilter('unopposed')}
                  className={`admin-cmd-btn !rounded-lg !py-1.5 !px-3 text-[11px] ${
                    resultsStatusFilter === 'unopposed' ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-ghost text-[#111111]'
                  }`}
                >
                  Unopposed
                </button>
                <button
                  type="button"
                  onClick={() => setResultsStatusFilter('winners')}
                  className={`admin-cmd-btn !rounded-lg !py-1.5 !px-3 text-[11px] ${
                    resultsStatusFilter === 'winners' ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-ghost text-[#111111]'
                  }`}
                >
                  Leading / Winners
                </button>
                <button
                  type="button"
                  onClick={() => setResultsStatusFilter('zero')}
                  className={`admin-cmd-btn !rounded-lg !py-1.5 !px-3 text-[11px] ${
                    resultsStatusFilter === 'zero' ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-ghost text-[#111111]'
                  }`}
                >
                  0 Votes
                </button>
              </div>
            </div>
          </div>

          {/* Position by Position Results Tables */}
          {positions.length === 0 ? (
            <div className="bg-white border border-dashed border-[#F36B14]/20 rounded-2xl p-12 text-center text-[#111111]/75 space-y-2.5">
              <Award className="w-12 h-12 text-[#111111]/50 mx-auto" />
              <h3 className="font-bold text-sm text-[#111111]">No Contest Positions Configured</h3>
              <p className="text-xs">Create contest positions and register candidate aspirants to generate results tables.</p>
            </div>
          ) : (
            <div className="space-y-6">
              {positions
                .filter((pos) => resultsPositionFilter === 'all' || pos.id === resultsPositionFilter)
                .map((pos) => {
                  const allPosCands = candidates
                    .filter((c) => c.positionId === pos.id)
                    .sort((a, b) => b.votesCount - a.votesCount);

                  const totalPosVotes = allPosCands.reduce((sum, c) => sum + c.votesCount, 0);
                  const isUnopposed = allPosCands.length === 1;

                  // Apply search and status filters
                  const filteredCands = allPosCands.filter((cand, index) => {
                    const matchesSearch =
                      !resultsSearchTerm ||
                      (cand.name || '').toLowerCase().includes(resultsSearchTerm.toLowerCase()) ||
                      (cand.party || '').toLowerCase().includes(resultsSearchTerm.toLowerCase()) ||
                      (pos.title || '').toLowerCase().includes(resultsSearchTerm.toLowerCase());

                    if (!matchesSearch) return false;

                    if (resultsStatusFilter === 'unopposed') return isUnopposed;
                    if (resultsStatusFilter === 'winners') {
                      if (isUnopposed) return true;
                      return index === 0 && cand.votesCount > 0;
                    }
                    if (resultsStatusFilter === 'voted') return cand.votesCount > 0;
                    if (resultsStatusFilter === 'zero') return cand.votesCount === 0;
                    return true;
                  });

                  if (filteredCands.length === 0 && resultsSearchTerm) {
                    return null;
                  }

                  const leadingCandidate = allPosCands[0];
                  const secondCandidate = allPosCands[1];
                  const isPosTied =
                    allPosCands.length > 1 &&
                    leadingCandidate &&
                    secondCandidate &&
                    leadingCandidate.votesCount === secondCandidate.votesCount &&
                    leadingCandidate.votesCount > 0;
                  const hasWinner = (isUnopposed && leadingCandidate) || (!isUnopposed && leadingCandidate && leadingCandidate.votesCount > 0 && !isPosTied);

                  return (
                    <div
                      key={pos.id}
                      className="bg-white border border-[#F36B14]/15 rounded-2xl overflow-hidden shadow-xs"
                    >
                      {/* Position Section Header */}
                      <div className="bg-[#F36B14]/[0.03] border-b border-[#F36B14]/15 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] uppercase font-mono font-bold text-[#C2510A] bg-[#F36B14]/10 border border-[#F36B14]/20 px-2.5 py-0.5 rounded-md tabular-nums">
                              Office #{pos.displayOrder || (pos as any).order || 1}
                            </span>
                            {isUnopposed ? (
                              <StatusBadge status="unopposed" label="Unopposed Contest (1 Aspirant)" />
                            ) : (
                              <StatusBadge status="contested" label={`Contested (${allPosCands.length} Aspirants)`} />
                            )}
                          </div>
                          <h3 className="text-base sm:text-lg font-black text-[#111111]">
                            {pos.title}
                          </h3>
                        </div>

                        <div className="flex items-center gap-2.5 flex-wrap">
                          <div className="text-right mr-1">
                            <span className="text-[10px] text-[#111111]/75 font-bold uppercase block">Position Total Votes</span>
                            <span className="text-base font-black font-mono text-[#C2510A] tabular-nums">
                              {totalPosVotes} votes
                            </span>
                          </div>

                          {/* Download Result Sheet Button (opens Signatory Configuration Modal first) */}
                          <button
                            type="button"
                            onClick={() => setSignatoryPromptPosition(pos)}
                            className="admin-cmd-btn admin-cmd-btn-surface text-xs shrink-0"
                            title="Configure official signatories, format, and download official A4 Portrait Result Sheet for this position"
                          >
                            <Download className="w-3.5 h-3.5 text-[#F36B14]" />
                            <span>Download Result Sheet</span>
                          </button>

                          {/* Issue Certificate to Winner Button */}
                          <button
                            type="button"
                            onClick={() => {
                              if (hasWinner && leadingCandidate) {
                                setSignatoryPromptWinnerCert({
                                  candidateId: leadingCandidate.id,
                                  candidateName: leadingCandidate.name || 'Candidate',
                                  studentName: leadingCandidate.name || 'Candidate',
                                  candidateParty: leadingCandidate.party || 'N/A',
                                  className: leadingCandidate.party || pos.title || 'Class',
                                  term: 'Final_Term',
                                  session: election.title?.match(/\b(20\d\d[-/]\d{2,4}|20\d\d)\b/)?.[0] || `${new Date().getFullYear()}_${new Date().getFullYear() + 1}`,
                                  candidatePhoto: leadingCandidate.photoUrl || '',
                                  positionTitle: pos.title,
                                  votesCount: leadingCandidate.votesCount || 0,
                                  totalPositionVotes: totalPosVotes,
                                  votePercentage: isUnopposed ? 100 : totalPosVotes > 0 ? Math.round((leadingCandidate.votesCount / totalPosVotes) * 100) : 0,
                                  electionTitle: election.title,
                                  organization: election.organization,
                                  electionDate: election.endDate,
                                  email: leadingCandidate.email,
                                  phone: leadingCandidate.phone,
                                  candidateNumber: leadingCandidate.candidateNumber,
                                  isUnopposed: isUnopposed,
                                });
                              }
                            }}
                            disabled={!hasWinner}
                            className={`admin-cmd-btn text-xs shrink-0 ${
                              hasWinner
                                ? 'admin-cmd-btn-primary'
                                : 'admin-cmd-btn-surface opacity-55'
                            }`}
                            title={
                              hasWinner
                                ? `Automatically issue Certificate of Return to winner: ${leadingCandidate?.name}`
                                : isPosTied
                                ? 'Cannot issue certificate: Position outcome is tied'
                                : 'Cannot issue certificate: No votes recorded for this position yet'
                            }
                          >
                            <Award className={`w-3.5 h-3.5 ${hasWinner ? 'text-white' : 'text-[#111111]/50'}`} />
                            <span>Issue Winner Certificate</span>
                          </button>
                        </div>
                      </div>

                      {/* Candidates Results: Mobile Cards + Desktop Table */}
                      {allPosCands.length === 0 ? (
                        <div className="p-8 text-center text-[#111111]/75 text-xs italic">
                          No candidate aspirants registered for this position yet.
                        </div>
                      ) : (
                        <>
                          {/* Mobile Candidate Tally Cards (< md) */}
                          <div className="md:hidden divide-y divide-[#F36B14]/15">
                            {filteredCands.map((cand) => {
                              const rank = allPosCands.findIndex((c) => c.id === cand.id) + 1;
                              const isTied =
                                allPosCands.length > 1 &&
                                allPosCands[0].votesCount === allPosCands[1].votesCount &&
                                allPosCands[0].votesCount > 0;
                              const isWinnerOfPosition = isUnopposed || (rank === 1 && cand.votesCount > 0 && !isTied);
                              let percentageNumber = 0;
                              let percentageText = '0.0%';
                              if (isUnopposed) {
                                percentageNumber = 100;
                                percentageText = '100.0%';
                              } else if (totalPosVotes > 0) {
                                percentageNumber = Math.round((cand.votesCount / totalPosVotes) * 100);
                                percentageText = `${((cand.votesCount / totalPosVotes) * 100).toFixed(1)}%`;
                              }

                              return (
                                <div key={cand.id} className="p-3.5 space-y-2.5 text-xs">
                                  <div className="flex items-center justify-between gap-2.5">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <span className="w-7 h-7 rounded-lg bg-[#FFF1E6] border border-[#F36B14]/25 font-mono font-extrabold text-[#C2510A] flex items-center justify-center shrink-0 tabular-nums">
                                        #{rank}
                                      </span>
                                      <img
                                        src={cand.photoUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop&crop=faces'}
                                        alt={cand.name}
                                        className="w-10 h-10 rounded-xl object-cover border border-[#F36B14]/20 shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <p className="font-extrabold text-[#111111] truncate">{cand.name}</p>
                                        <p className="text-[11px] font-semibold text-[#C2510A] truncate">{cand.party || 'Independent'}</p>
                                      </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                      <span className="font-mono text-sm font-black text-[#C2510A] tabular-nums block">
                                        {cand.votesCount || 0}
                                      </span>
                                      <span className="text-[10px] font-bold text-[#111111]/70 tabular-nums">{percentageText}</span>
                                    </div>
                                  </div>

                                  <div className="w-full bg-[#F36B14]/10 rounded-full h-2 overflow-hidden border border-[#F36B14]/15">
                                    <div
                                      className="h-full rounded-full bg-[#F36B14]"
                                      style={{ width: `${percentageNumber}%` }}
                                    />
                                  </div>

                                  {isWinnerOfPosition && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSignatoryPromptWinnerCert({
                                          candidateId: cand.id,
                                          candidateName: cand.name || 'Candidate',
                                          studentName: cand.name || 'Candidate',
                                          candidateParty: cand.party || 'N/A',
                                          className: cand.party || pos.title || 'Class',
                                          term: 'Final_Term',
                                          session: election.title?.match(/\b(20\d\d[-/]\d{2,4}|20\d\d)\b/)?.[0] || `${new Date().getFullYear()}_${new Date().getFullYear() + 1}`,
                                          candidatePhoto: cand.photoUrl || '',
                                          positionTitle: pos.title,
                                          votesCount: cand.votesCount || 0,
                                          totalPositionVotes: totalPosVotes,
                                          votePercentage: isUnopposed ? 100 : totalPosVotes > 0 ? Math.round((cand.votesCount / totalPosVotes) * 100) : 0,
                                          electionTitle: election.title,
                                          organization: election.organization,
                                          electionDate: election.endDate,
                                          email: cand.email,
                                          phone: cand.phone,
                                          candidateNumber: cand.candidateNumber,
                                          isUnopposed: isUnopposed,
                                        })
                                      }
                                      className="admin-cmd-btn admin-cmd-btn-primary w-full !py-2 text-xs"
                                    >
                                      <Award className="w-3.5 h-3.5 text-white" />
                                      <span>Issue Winner Certificate</span>
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* Tablet & Desktop Candidate Results Table */}
                          <div className="hidden md:block overflow-x-auto">
                            <table className="w-full text-left text-xs">
                            <thead className="bg-[#F36B14] text-white uppercase text-[10px] font-extrabold tracking-wider border-b border-[#F36B14]/30">
                              <tr>
                                <th className="py-3 px-4 w-12 text-center text-white font-extrabold">S/N</th>
                                <th className="py-3 px-4 text-white font-extrabold">Candidate Aspirant</th>
                                <th className="py-3 px-4 text-white font-extrabold">Party / Slate</th>
                                <th className="py-3 px-4 text-center text-white font-extrabold">Votes Recorded</th>
                                <th className="py-3 px-4 min-w-[160px] text-white font-extrabold">Vote Share (%)</th>
                                <th className="py-3 px-4 text-white font-extrabold">Outcome / Status</th>
                                <th className="py-3 px-4 text-right text-white font-extrabold">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F36B14]/10">
                              {filteredCands.map((cand) => {
                                const rank = allPosCands.findIndex((c) => c.id === cand.id) + 1;
                                const isTied =
                                  allPosCands.length > 1 &&
                                  allPosCands[0].votesCount === allPosCands[1].votesCount &&
                                  allPosCands[0].votesCount > 0;

                                const isWinnerOfPosition = isUnopposed || (rank === 1 && cand.votesCount > 0 && !isTied);

                                let percentageNumber = 0;
                                let percentageText = '0.0%';

                                if (isUnopposed) {
                                  percentageNumber = 100;
                                  percentageText = '100.0%';
                                } else if (totalPosVotes > 0) {
                                  percentageNumber = Math.round((cand.votesCount / totalPosVotes) * 100);
                                  percentageText = `${((cand.votesCount / totalPosVotes) * 100).toFixed(1)}%`;
                                }

                                let statusBadge = null;

                                if (isUnopposed) {
                                  statusBadge = <StatusBadge status="unopposed" label="Elected Unopposed" />;
                                } else if (totalPosVotes === 0) {
                                  statusBadge = <StatusBadge status="vacant" label="No Votes Recorded" />;
                                } else if (isTied && cand.votesCount === allPosCands[0].votesCount) {
                                  statusBadge = <StatusBadge status="pending" label="Tied Lead" />;
                                } else if (rank === 1 && cand.votesCount > (allPosCands[1]?.votesCount || 0)) {
                                  statusBadge = (
                                    <StatusBadge
                                      status="approved"
                                      label={election.status === 'closed' ? 'Winner / Elected' : 'Leading'}
                                    />
                                  );
                                } else if (cand.votesCount > 0) {
                                  statusBadge = <StatusBadge status="upcoming" label={`Contestant (#${rank})`} showIcon={false} />;
                                } else {
                                  statusBadge = <StatusBadge status="inactive" label="0 Votes" showIcon={false} />;
                                }

                                return (
                                  <tr
                                    key={cand.id}
                                    className={`hover:bg-[#F36B14]/[0.04] transition-colors ${
                                      isWinnerOfPosition
                                        ? 'bg-[#F36B14]/[0.03] font-medium'
                                        : ''
                                    }`}
                                  >
                                    {/* S/N */}
                                    <td className="py-3 px-4 text-center font-mono text-[#111111] font-bold tabular-nums">
                                      {rank}
                                    </td>

                                    {/* Candidate */}
                                    <td className="py-3 px-4">
                                      <div className="flex items-center gap-3">
                                        <img
                                          src={cand.photoUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop&crop=faces'}
                                          alt={cand.name}
                                          className="w-9 h-9 rounded-xl object-cover border border-[#F36B14]/15 shrink-0"
                                        />
                                        <div className="min-w-0">
                                          <p className="font-extrabold text-[#111111] truncate text-xs flex items-center gap-1.5">
                                            <span>{cand.name}</span>
                                            {isUnopposed && (
                                              <span className="text-[9px] bg-[#F36B14]/10 text-[#C2510A] border border-[#F36B14]/20 font-bold px-1.5 py-0.5 rounded">
                                                Unopposed
                                              </span>
                                            )}
                                          </p>
                                          {cand.email && (
                                            <p className="text-[10px] text-[#111111]/75 truncate font-mono">
                                              {cand.email}
                                            </p>
                                          )}
                                        </div>
                                      </div>
                                    </td>

                                    {/* Party */}
                                    <td className="py-3 px-4">
                                      <span className="bg-[#F36B14]/[0.04] border border-[#F36B14]/15 px-2.5 py-0.5 rounded-md text-[11px] font-bold text-[#111111]">
                                        {cand.party || 'Independent'}
                                      </span>
                                    </td>

                                    {/* Votes */}
                                    <td className="py-3 px-4 text-center">
                                      <span className="font-mono text-sm font-black text-[#C2510A] bg-[#F36B14]/10 border border-[#F36B14]/20 px-2.5 py-1 rounded-lg tabular-nums inline-block">
                                        {cand.votesCount || 0}
                                      </span>
                                    </td>

                                    {/* Share */}
                                    <td className="py-3 px-4">
                                      <div className="space-y-1">
                                        <div className="flex items-center justify-between text-[11px] font-mono font-bold tabular-nums">
                                          <span className="text-[#111111]">{percentageText}</span>
                                          <span className="text-[10px] text-[#111111]/75">
                                            {isUnopposed ? 'Unopposed' : `${cand.votesCount} of ${totalPosVotes}`}
                                          </span>
                                        </div>
                                        <div className="w-full bg-[#F36B14]/10 rounded-full h-2 overflow-hidden border border-[#F36B14]/15">
                                          <div
                                            className={`h-full rounded-full transition-all duration-300 ${
                                              isUnopposed || (rank === 1 && cand.votesCount > 0)
                                                ? 'bg-[#F36B14]'
                                                : 'bg-[#F36B14]/55'
                                            }`}
                                            style={{ width: `${percentageNumber}%` }}
                                          ></div>
                                        </div>
                                      </div>
                                    </td>

                                    {/* Status Badge */}
                                    <td className="py-3 px-4">
                                      {statusBadge}
                                    </td>

                                    {/* Action: Automatically Issue Certificate to Winner */}
                                    <td className="py-3 px-4 text-right">
                                      {isWinnerOfPosition ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSignatoryPromptWinnerCert({
                                              candidateId: cand.id,
                                              candidateName: cand.name || 'Candidate',
                                              studentName: cand.name || 'Candidate',
                                              candidateParty: cand.party || 'N/A',
                                              className: cand.party || pos.title || 'Class',
                                              term: 'Final_Term',
                                              session: election.title?.match(/\b(20\d\d[-/]\d{2,4}|20\d\d)\b/)?.[0] || `${new Date().getFullYear()}_${new Date().getFullYear() + 1}`,
                                              candidatePhoto: cand.photoUrl || '',
                                              positionTitle: pos.title,
                                              votesCount: cand.votesCount || 0,
                                              totalPositionVotes: totalPosVotes,
                                              votePercentage: isUnopposed ? 100 : totalPosVotes > 0 ? Math.round((cand.votesCount / totalPosVotes) * 100) : 0,
                                              electionTitle: election.title,
                                              organization: election.organization,
                                              electionDate: election.endDate,
                                              email: cand.email,
                                              phone: cand.phone,
                                              candidateNumber: cand.candidateNumber,
                                              isUnopposed: isUnopposed,
                                            })
                                          }
                                          className="admin-cmd-btn admin-cmd-btn-primary !py-1.5 !px-3 text-[11px]"
                                          title={`Automatically issue Certificate of Return to winner: ${cand.name}`}
                                        >
                                          <Award className="w-3.5 h-3.5 text-white" />
                                          <span>Issue Certificate</span>
                                        </button>
                                      ) : (
                                        <span className="text-[10px] text-[#111111]/65 font-semibold">Contestant</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                        </>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* SUB TAB: ELECTION MANAGEMENT (SINGLE ACTIVE ELECTION, SCHEDULE CONFIG, SAFE COMPLETE DELETION) */}
      {activeSubTab === 'election_management' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#E2E8F5] rounded-2xl p-5 sm:p-6 shadow-2xs space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#EEF2FA] pb-4">
              <div>
                <h3 className="text-lg sm:text-xl font-extrabold text-[#101B38] flex items-center gap-2.5">
                  <CalendarCheck2 className="w-5 h-5 text-[#FF6900] shrink-0" />
                  <span>Election Management &amp; Single Election Control</span>
                </h3>
                <p className="text-xs text-[#5B6783] mt-1">
                  G-VOX operates one authoritative election at a time. Configure schedules, monitor status, export backups, or permanently delete the current election before starting a new one.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={openCreateElectionWorkflow}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF6900] to-[#F45100] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Start New Election</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsBackupModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-white hover:bg-[#FFF6EE] border border-[#FF6900]/40 text-[#F45100] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Database className="w-4 h-4" />
                  <span>Backup &amp; Cycle Reset</span>
                </button>
                {hasConfiguredElection && canOpenSituationRoom && (
                  <button
                    type="button"
                    onClick={handleOpenSituationRoom}
                    className="px-4 py-2 rounded-xl bg-[#101B38] hover:bg-[#1E2E5C] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Radio className="w-4 h-4" />
                    <span>Open Situation Room</span>
                  </button>
                )}
              </div>
            </div>

            {settingsNotice && (
              <div className="p-3 rounded-xl bg-[#EAFBF0] border border-[#BBF7D0] text-xs font-semibold text-[#15803D] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{settingsNotice}</span>
              </div>
            )}
            {settingsError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{settingsError}</span>
              </div>
            )}

            {/* POST-DELETION COMPLETION SCREEN */}
            {!hasConfiguredElection && deletionCompletionSummary && (
              <div className="rounded-2xl border-2 border-[#FF6900]/35 bg-gradient-to-b from-[#FFF9F4] to-white p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#FF6900]/15 pb-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-[#EAFBF0] border border-[#BBF7D0] text-[#16A34A] flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-7 h-7" />
                    </div>
                    <div>
                      <span className="text-[11px] font-black uppercase tracking-wider text-[#16A34A] block">
                        Database Reset &amp; Clean State Verified
                      </span>
                      <h4 className="text-xl font-black text-[#101B38] tracking-tight mt-0.5">
                        ELECTION DELETED SUCCESSFULLY
                      </h4>
                      <p className="text-xs text-[#5B6783] mt-1">
                        The previous election and all operational records have been permanently deleted. The system is completely clean and ready for a new election.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={openCreateElectionWorkflow}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FF6900] to-[#F45100] text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>START NEW ELECTION</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-white border border-[#E2E8F5]">
                    <span className="text-[10px] font-bold uppercase text-[#5B6783] block">Previous Election Deleted</span>
                    <strong className="text-sm font-black text-[#101B38] block mt-0.5">
                      {deletionCompletionSummary.deletedElectionTitle}
                    </strong>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white border border-[#E2E8F5]">
                    <span className="text-[10px] font-bold uppercase text-[#5B6783] block">Deletion Timestamp (WAT)</span>
                    <strong className="text-sm font-black text-[#101B38] block mt-0.5 tabular-nums">
                      {formatWat12hDateTime(deletionCompletionSummary.completedAt, { shortMonth: true })}
                    </strong>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white border border-[#E2E8F5]">
                    <span className="text-[10px] font-bold uppercase text-[#5B6783] block">Records &amp; Tables Cleared</span>
                    <strong className="text-sm font-black text-[#F45100] block mt-0.5 tabular-nums">
                      {deletionCompletionSummary.totalRecordsCleared.toLocaleString()} records ({deletionCompletionSummary.affectedTablesCount} tables)
                    </strong>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#EAFBF0]/60 border border-[#BBF7D0]">
                    <span className="text-[10px] font-bold uppercase text-[#15803D] block">Administrator Accounts</span>
                    <strong className="text-sm font-black text-[#15803D] block mt-0.5 tabular-nums">
                      {deletionCompletionSummary.adminsPreservedCount} account{deletionCompletionSummary.adminsPreservedCount === 1 ? '' : 's'} preserved intact
                    </strong>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#F8FAFD] border border-[#E2E8F5] space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-[#101B38]">Affected Operational Tables Summary</span>
                    {deletionCompletionSummary.backupId && (
                      <span className="font-mono text-[11px] text-[#5B6783]">
                        Recoverable Backup ID: <strong className="text-[#101B38]">{deletionCompletionSummary.backupId}</strong>
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 pt-1">
                    {deletionCompletionSummary.affectedTables.slice(0, 12).map((tbl) => (
                      <div key={tbl.tableName} className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E2E8F5] flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#101B38] truncate">{tbl.tableName}</span>
                        <span className="font-mono text-[11px] font-bold text-[#F45100] tabular-nums">{tbl.deletedCount}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* CLEAN EMPTY STATE WHEN NO ELECTION EXISTS */}
            {!hasConfiguredElection && !deletionCompletionSummary && (
              <div className="rounded-2xl border-2 border-dashed border-[#FF6900]/35 bg-[#FFF9F4]/60 p-8 text-center space-y-4">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FFF2E5] border border-[#FF6900]/25 text-[#FF6900] flex items-center justify-center">
                  <CalendarCheck2 className="w-7 h-7" />
                </div>
                <div className="max-w-lg mx-auto space-y-1.5">
                  <h4 className="text-lg font-black text-[#101B38]">No Election Currently Configured</h4>
                  <p className="text-xs text-[#5B6783] leading-relaxed">
                    There is currently no active election record in the system. Voter registration, candidate portals, and ballot submission remain closed until you start a new election and configure its schedule.
                  </p>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={openCreateElectionWorkflow}
                    className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#FF6900] to-[#F45100] text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>START NEW ELECTION</span>
                  </button>
                </div>
              </div>
            )}

            {/* SINGLE ACTIVE ELECTION CARD */}
            {hasConfiguredElection && (
              <div className="space-y-5">
                {elections.slice(0, 1).map((el) => {
                  const elId = el._id || el.id || '';
                  const modeInfo = getVotingModeMeta(el.votingAuthMode);
                  const lifecycle = computeElectionScheduleLifecycleClient(el);
                  return (
                    <div
                      key={elId}
                      className="rounded-2xl border border-[#FF6900]/45 bg-[#FFF9F4] p-5 sm:p-6 shadow-sm space-y-5"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                        <div className="space-y-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2.5 py-0.5 rounded-md bg-[#FF6900] text-white text-[10px] font-black uppercase tracking-wider">
                              Current Single Election
                            </span>
                            <span className="px-2.5 py-0.5 rounded-md bg-white border border-[#E2E8F5] text-[#101B38] text-[10px] font-extrabold">
                              {el.electionType || 'General Election'}
                            </span>
                          </div>
                          <h4 className="text-lg sm:text-xl font-black text-[#101B38] leading-snug">
                            {el.title}
                          </h4>
                          <p className="text-xs font-semibold text-[#5B6783]">{el.organization}</p>
                          <p className="text-xs font-bold text-[#F45100]">
                            Voting Method: {modeInfo.optionLabel} — {modeInfo.title}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span
                            className={`px-3 py-1 rounded-lg border text-xs font-extrabold ${
                              lifecycle.registrationState === 'open'
                                ? 'bg-[#EAFBF0] border-[#BBF7D0] text-[#15803D]'
                                : lifecycle.registrationState === 'upcoming'
                                ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]'
                                : 'bg-white border-[#E2E8F5] text-[#475569]'
                            }`}
                          >
                            Registration: {lifecycle.registrationLabel}
                          </span>
                          <span
                            className={`px-3 py-1 rounded-lg border text-xs font-extrabold ${
                              lifecycle.votingState === 'open'
                                ? 'bg-[#EAFBF0] border-[#BBF7D0] text-[#15803D]'
                                : lifecycle.votingState === 'upcoming'
                                ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]'
                                : lifecycle.votingState === 'paused'
                                ? 'bg-amber-50 border-amber-200 text-amber-800'
                                : 'bg-white border-[#E2E8F5] text-[#475569]'
                            }`}
                          >
                            Voting: {lifecycle.votingLabel}
                          </span>
                        </div>
                      </div>

                      {/* Schedule Readout */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-white border border-[#E2E8F5]">
                          <span className="text-[10px] font-bold uppercase text-[#5B6783] block">Registration Opening</span>
                          <strong className="font-mono text-[#101B38] block mt-0.5 tabular-nums">
                            {el.votingAuthMode === 'scratch_card_only'
                              ? 'Not Required (Scratch Card Only)'
                              : el.voterRegistrationStartDate
                              ? formatWat12hDateTime(el.voterRegistrationStartDate, { shortMonth: true, includeTz: false })
                              : 'Schedule Not Configured'}
                          </strong>
                        </div>
                        <div className="p-3 rounded-xl bg-white border border-[#E2E8F5]">
                          <span className="text-[10px] font-bold uppercase text-[#5B6783] block">Registration Closing</span>
                          <strong className="font-mono text-[#101B38] block mt-0.5 tabular-nums">
                            {el.votingAuthMode === 'scratch_card_only'
                              ? 'Not Required (Scratch Card Only)'
                              : el.voterRegistrationEndDate
                              ? formatWat12hDateTime(el.voterRegistrationEndDate, { shortMonth: true, includeTz: false })
                              : 'Schedule Not Configured'}
                          </strong>
                        </div>
                        <div className="p-3 rounded-xl bg-white border border-[#E2E8F5]">
                          <span className="text-[10px] font-bold uppercase text-[#5B6783] block">Voting Opening</span>
                          <strong className="font-mono text-[#101B38] block mt-0.5 tabular-nums">
                            {el.startDate
                              ? formatWat12hDateTime(el.startDate, { shortMonth: true, includeTz: false })
                              : 'Schedule Not Configured'}
                          </strong>
                        </div>
                        <div className="p-3 rounded-xl bg-white border border-[#E2E8F5]">
                          <span className="text-[10px] font-bold uppercase text-[#5B6783] block">Voting Closing</span>
                          <strong className="font-mono text-[#101B38] block mt-0.5 tabular-nums">
                            {el.endDate
                              ? formatWat12hDateTime(el.endDate, { shortMonth: true, includeTz: false })
                              : 'Schedule Not Configured'}
                          </strong>
                        </div>
                      </div>

                      {/* Safe Management Actions vs Separated Danger Action */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#FF6900]/15">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              scheduleConfigRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }}
                            className="px-3.5 py-2 rounded-xl bg-[#FF6900] hover:bg-[#F45100] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>Configure Schedule</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleSelectElectionToEdit(el);
                              setActiveSubTab('election');
                            }}
                            className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#FFF6EE] border border-[#E2E8F5] text-[#101B38] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Sliders className="w-3.5 h-3.5 text-[#FF6900]" />
                            <span>Global Election Settings</span>
                          </button>
                          <button
                            type="button"
                            onClick={openCreateElectionWorkflow}
                            className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#FFF6EE] border border-[#E2E8F5] text-[#5B6783] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Start New Election</span>
                          </button>
                        </div>

                        {isSuperAdminAccount && (
                          <button
                            type="button"
                            onClick={() => openDeleteElectionWorkflow(el)}
                            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>DELETE ELECTION</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* DEDICATED CONFIGURE ELECTION SCHEDULE SECTION */}
                <div
                  ref={scheduleConfigRef}
                  className="rounded-2xl border border-[#E2E8F5] bg-white p-5 sm:p-6 space-y-5 shadow-2xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EEF2FA] pb-4">
                    <div>
                      <h4 className="text-base font-extrabold text-[#101B38] flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[#FF6900]" />
                        <span>CONFIGURE ELECTION SCHEDULE</span>
                      </h4>
                      <p className="text-xs text-[#5B6783] mt-0.5">
                        Configure or update Voter Registration and Voting Date &amp; Time using the standard 12-hour AM/PM clock (Africa/Lagos · WAT).
                      </p>
                    </div>
                    {(() => {
                      const previewLife = computeElectionScheduleLifecycleClient({
                        ...election,
                        status: mgmtStatus,
                        startDate: mgmtStartDate,
                        endDate: mgmtEndDate,
                        voterRegistrationStartDate: mgmtRegStartDate,
                        voterRegistrationEndDate: mgmtRegEndDate,
                      });
                      return (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold">
                          <span className="px-2.5 py-1 rounded-lg bg-[#FFF2E5] text-[#C2510A] border border-[#FF6900]/25">
                            Reg: {previewLife.registrationLabel}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-[#F5F7FC] text-[#101B38] border border-[#E2E8F5]">
                            Voting: {previewLife.votingLabel}
                          </span>
                        </div>
                      );
                    })()}
                  </div>

                  {mgmtScheduleError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{mgmtScheduleError}</span>
                    </div>
                  )}
                  {mgmtScheduleSuccess && (
                    <div className="p-3 rounded-xl bg-[#EAFBF0] border border-[#BBF7D0] text-xs font-semibold text-[#15803D] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{mgmtScheduleSuccess}</span>
                    </div>
                  )}

                  <form onSubmit={handleSaveMgmtSchedule} className="space-y-4 text-xs">
                    {normalizeCanonicalVotingMode(election?.votingAuthMode) !== 'scratch_card_only' ? (
                      <div className="p-4 rounded-xl bg-[#FFF9F4] border border-[#FF6900]/20 space-y-3">
                        <span className="block font-extrabold text-[#C2510A] uppercase tracking-wider">
                          Voter Registration Opening &amp; Closing (12-Hour WAT)
                        </span>
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          <WatDateTimePicker
                            label="Registration Opening Date & Time"
                            optionalHint="Leave blank if unconfigured"
                            value={mgmtRegStartDate}
                            onChange={(val) => {
                              setMgmtRegStartDate(val);
                              setMgmtScheduleError(null);
                              setMgmtScheduleSuccess(null);
                            }}
                            defaultHour12={8}
                            defaultMinute={0}
                            defaultPeriod="AM"
                          />
                          <WatDateTimePicker
                            label="Registration Closing Date & Time"
                            optionalHint="Leave blank if unconfigured"
                            value={mgmtRegEndDate}
                            onChange={(val) => {
                              setMgmtRegEndDate(val);
                              setMgmtScheduleError(null);
                              setMgmtScheduleSuccess(null);
                            }}
                            defaultHour12={11}
                            defaultMinute={59}
                            defaultPeriod="PM"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-xl bg-[#F8FAFD] border border-[#E2E8F5] text-xs font-semibold text-[#5B6783]">
                        Voter Registration Schedule is not required for Scratch Card Only elections.
                      </div>
                    )}

                    <div className="p-4 rounded-xl bg-[#FFF9F4] border border-[#FF6900]/20 space-y-3">
                      <span className="block font-extrabold text-[#C2510A] uppercase tracking-wider">
                        Voting Opening &amp; Closing (12-Hour WAT)
                      </span>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <WatDateTimePicker
                          label="Voting Opening Date & Time"
                          optionalHint="Leave blank if unconfigured"
                          value={mgmtStartDate}
                          onChange={(val) => {
                            setMgmtStartDate(val);
                            setMgmtScheduleError(null);
                            setMgmtScheduleSuccess(null);
                          }}
                          defaultHour12={8}
                          defaultMinute={0}
                          defaultPeriod="AM"
                        />
                        <WatDateTimePicker
                          label="Voting Closing Date & Time"
                          optionalHint="Leave blank if unconfigured"
                          value={mgmtEndDate}
                          onChange={(val) => {
                            setMgmtEndDate(val);
                            setMgmtScheduleError(null);
                            setMgmtScheduleSuccess(null);
                          }}
                          defaultHour12={5}
                          defaultMinute={0}
                          defaultPeriod="PM"
                        />
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#F8FAFD] border border-[#E2E8F5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <span className="font-bold text-[#101B38] block">
                          Candidate Registration Policy Preserved
                        </span>
                        <span className="text-[11px] text-[#5B6783]">
                          Position-linked aspirant nomination rules remain governed by authorized Administrators independently of ordinary voter cutoff timers.
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <label className="font-bold text-[#101B38]">Election Mode:</label>
                        <select
                          value={mgmtStatus}
                          onChange={(e) => setMgmtStatus(e.target.value as Election['status'])}
                          className="bg-white border border-[#E2E8F5] rounded-lg px-3 py-1.5 text-xs font-bold text-[#101B38] focus:outline-none focus:border-[#FF6900]"
                        >
                          <option value="draft">Draft / Schedule Not Configured</option>
                          <option value="upcoming">Upcoming (Follow Schedule)</option>
                          <option value="active">Active (Open Within Window)</option>
                          <option value="paused">Paused</option>
                          <option value="closed">Closed</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <button
                        type="button"
                        disabled={isSavingMgmtSchedule}
                        onClick={() => void handleClearMgmtSchedule()}
                        className="px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs cursor-pointer disabled:opacity-50"
                      >
                        Clear Schedule (Close Registration &amp; Voting)
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isSavingMgmtSchedule}
                          onClick={() => {
                            setMgmtRegStartDate(election?.voterRegistrationStartDate || '');
                            setMgmtRegEndDate(election?.voterRegistrationEndDate || '');
                            setMgmtStartDate(election?.startDate || '');
                            setMgmtEndDate(election?.endDate || '');
                            setMgmtStatus(election?.status || 'draft');
                            setMgmtScheduleError(null);
                            setMgmtScheduleSuccess(null);
                          }}
                          className="px-4 py-2 rounded-xl border border-[#E2E8F5] bg-white hover:bg-[#F8FAFD] text-[#5B6783] font-bold text-xs cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSavingMgmtSchedule}
                          className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#FF6900] to-[#F45100] text-white font-extrabold text-xs inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                        >
                          {isSavingMgmtSchedule ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>Saving Schedule...</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Save / Update Schedule</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB TAB: VOTING CONFIGURATION */}
      {activeSubTab === 'voting_config' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#E2E8F5] rounded-2xl p-5 sm:p-6 shadow-2xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EEF2FA] pb-4">
              <div>
                <h3 className="text-lg sm:text-xl font-extrabold text-[#101B38] flex items-center gap-2.5">
                  <Vote className="w-5 h-5 text-[#FF6900] shrink-0" />
                  <span>Voting Configuration &amp; Exclusive Method Rules</span>
                </h3>
                <p className="text-xs text-[#5B6783] mt-1">
                  Active method: <strong className="text-[#F45100]">{getVotingModeMeta(election?.votingAuthMode).optionLabel}: {getVotingModeMeta(election?.votingAuthMode).title}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveSubTab('election');
                  setSettingsPanelTab('security');
                }}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF6900] to-[#F45100] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Sliders className="w-4 h-4" />
                <span>Edit Voting Method &amp; Security Rules</span>
              </button>
            </div>

            <WorkflowPreviewCard votingAuthMode={election?.votingAuthMode || 'registered_voters'} />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() => setActiveSubTab('reg_settings')}
                className="p-4 rounded-2xl border border-[#E2E8F5] bg-[#F8FAFD] hover:bg-white hover:border-[#FF6900]/45 text-left space-y-1.5 transition-all cursor-pointer"
              >
                <p className="text-sm font-extrabold text-[#101B38]">Registration Channels</p>
                <p className="text-xs text-[#5B6783]">Control public self-registration, office enrollment, and biometric rules.</p>
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('team_leads')}
                className="p-4 rounded-2xl border border-[#E2E8F5] bg-[#F8FAFD] hover:bg-white hover:border-[#FF6900]/45 text-left space-y-1.5 transition-all cursor-pointer"
              >
                <p className="text-sm font-extrabold text-[#101B38]">Electoral Team Leads</p>
                <p className="text-xs text-[#5B6783]">Manage ward/unit team leads, delegate invites, and card allocations.</p>
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('positions')}
                className="p-4 rounded-2xl border border-[#E2E8F5] bg-[#F8FAFD] hover:bg-white hover:border-[#FF6900]/45 text-left space-y-1.5 transition-all cursor-pointer"
              >
                <p className="text-sm font-extrabold text-[#101B38]">Ballot Offices ({positions.length})</p>
                <p className="text-xs text-[#5B6783]">Configure contested elective positions and ballot ordering.</p>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB TAB: SYSTEM SETTINGS */}
      {activeSubTab === 'system_settings' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#E2E8F5] rounded-2xl p-5 sm:p-6 shadow-2xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EEF2FA] pb-4">
              <div>
                <h3 className="text-lg sm:text-xl font-extrabold text-[#101B38] flex items-center gap-2.5">
                  <Settings className="w-5 h-5 text-[#FF6900] shrink-0" />
                  <span>System Settings, Governance &amp; Backups</span>
                </h3>
                <p className="text-xs text-[#5B6783] mt-1">
                  Manage administrator permissions, staff work lock, database synchronization, and cycle backups.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className="px-4 py-2 rounded-xl bg-[#FFF2E5] hover:bg-[#FF6900] text-[#F45100] hover:text-white border border-[#FF6900]/30 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <User className="w-4 h-4" />
                <span>My Admin Profile</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => setActiveSubTab('admin')}
                className="p-4 rounded-2xl border border-[#E2E8F5] bg-[#F8FAFD] hover:bg-white hover:border-[#FF6900]/45 text-left space-y-1.5 transition-all cursor-pointer"
              >
                <ShieldCheck className="w-5 h-5 text-[#2563EB]" />
                <p className="text-sm font-extrabold text-[#101B38]">Admin Accounts ({admins.length})</p>
                <p className="text-xs text-[#5B6783]">Add, edit, enable, or revoke administrator credentials.</p>
              </button>

              <button
                type="button"
                onClick={() => setIsBackupModalOpen(true)}
                className="p-4 rounded-2xl border border-[#E2E8F5] bg-[#F8FAFD] hover:bg-white hover:border-[#FF6900]/45 text-left space-y-1.5 transition-all cursor-pointer"
              >
                <Database className="w-5 h-5 text-[#FF6900]" />
                <p className="text-sm font-extrabold text-[#101B38]">Backup &amp; Cycle Reset</p>
                <p className="text-xs text-[#5B6783]">Download election archive and start a fresh voting cycle.</p>
              </button>

              <button
                type="button"
                onClick={() => toggleWorkClosed()}
                className="p-4 rounded-2xl border border-[#E2E8F5] bg-[#F8FAFD] hover:bg-white hover:border-[#FF6900]/45 text-left space-y-1.5 transition-all cursor-pointer"
              >
                <Power className={`w-5 h-5 ${isWorkClosed ? 'text-red-600' : 'text-emerald-600'}`} />
                <p className="text-sm font-extrabold text-[#101B38]">
                  Staff Work Lock: {isWorkClosed ? 'CLOSED' : 'OPEN'}
                </p>
                <p className="text-xs text-[#5B6783]">Toggle whether electoral officers can register voters today.</p>
              </button>

              {isSuperAdminAccount ? (
                <button
                  type="button"
                  onClick={() => setActiveSubTab('cost_calculator')}
                  className="p-4 rounded-2xl border border-[#E2E8F5] bg-[#F8FAFD] hover:bg-white hover:border-[#FF6900]/45 text-left space-y-1.5 transition-all cursor-pointer"
                >
                  <Calculator className="w-5 h-5 text-[#7C3AED]" />
                  <p className="text-sm font-extrabold text-[#101B38]">Election Cost Calculator</p>
                  <p className="text-xs text-[#5B6783]">Estimate SMS, scratch card, and operational election budgets.</p>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveSubTab('election')}
                  className="p-4 rounded-2xl border border-[#E2E8F5] bg-[#F8FAFD] hover:bg-white hover:border-[#FF6900]/45 text-left space-y-1.5 transition-all cursor-pointer"
                >
                  <Sliders className="w-5 h-5 text-[#101B38]" />
                  <p className="text-sm font-extrabold text-[#101B38]">Election Parameters</p>
                  <p className="text-xs text-[#5B6783]">Adjust schedules, branding, and ballot security rules.</p>
                </button>
              )}
            </div>

            {resolvedSystemStatus && (
              <div className="p-4 rounded-2xl bg-[#F8FAFD] border border-[#E2E8F5] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                  <span className="font-bold text-[#101B38]">{resolvedSystemStatus.databaseMode}</span>
                </div>
                <div className="font-mono text-[#5B6783] tabular-nums">
                  Last Backup:{' '}
                  <strong className="text-[#101B38]">
                    {resolvedSystemStatus.lastBackupAt
                      ? formatWat12hDateTime(resolvedSystemStatus.lastBackupAt, { shortMonth: true })
                      : 'None recorded yet'}
                  </strong>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
        </div>
      </div>

      {/* ADMIN PROFILE MODAL */}
      {showProfileModal && (
        <AdminModalFrame
          onClose={() => setShowProfileModal(false)}
          title="Administrator Profile"
          subtitle={adminRoleLabelText}
          icon={<User className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="md"
          bodyClassName="p-5 space-y-4 text-xs"
          footer={
            <div className="w-full flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowProfileModal(false);
                  setActiveSubTab('admin');
                }}
                className="px-4 py-2 rounded-xl bg-[#FFF2E5] text-[#F45100] font-bold hover:bg-[#FF6900] hover:text-white transition-colors cursor-pointer"
              >
                Manage Admin Accounts
              </button>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="px-4 py-2 rounded-xl border border-[#CBD5E1] bg-white text-[#101B38] font-bold hover:bg-[#F5F7FC] cursor-pointer"
              >
                Close
              </button>
            </div>
          }
        >
          <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-[#FFF6EE] border border-[#FF6900]/20">
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#FF6900] to-[#F45100] text-white font-black text-base flex items-center justify-center shrink-0">
              {((authSession.user as Admin)?.name || 'SA').slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-extrabold text-[#101B38] truncate">
                {(authSession.user as Admin)?.name || 'System Administrator'}
              </p>
              <p className="text-xs font-bold text-[#F45100]">{adminRoleLabelText}</p>
              {(authSession.user as Admin)?.email && (
                <p className="text-[11px] font-mono text-[#5B6783] truncate">
                  {(authSession.user as Admin)?.email}
                </p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-[#F8FAFD] border border-[#E2E8F5]">
              <p className="text-[10px] font-bold uppercase text-[#5B6783]">Department</p>
              <p className="text-xs font-bold text-[#101B38] mt-0.5">
                {(authSession.user as Admin)?.department || 'Electoral Commission'}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[#F8FAFD] border border-[#E2E8F5]">
              <p className="text-[10px] font-bold uppercase text-[#5B6783]">Active Election</p>
              <p className="text-xs font-bold text-[#101B38] mt-0.5 truncate">{election?.title}</p>
            </div>
          </div>
        </AdminModalFrame>
      )}

      {/* View Candidate Modal */}
      {activeViewingCandidate && (
        <AdminModalFrame
          onClose={() => setViewingCandidate(null)}
          title="Candidate Aspirant Profile"
          subtitle={`${activeViewingCandidate.positionTitle} · ${activeViewingCandidate.party || 'Independent'}`}
          icon={<Users className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="lg"
          footerClassName="justify-between"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <>
              <button
                type="button"
                onClick={() => {
                  const c = activeViewingCandidate;
                  setViewingCandidate(null);
                  handleOpenEditCandModal(c);
                }}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                <Edit2 className="w-3.5 h-3.5 text-white" />
                <span>Edit Profile</span>
              </button>

              <button
                type="button"
                onClick={() => setViewingCandidate(null)}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Close
              </button>
            </>
          }
        >
          <div className="flex items-start gap-4 bg-[#FFF1E6]/45 p-4 rounded-2xl border border-[#F36B14]/15">
            <img
              src={activeViewingCandidate.photoUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400'}
              alt={activeViewingCandidate.name}
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-2xl object-cover border-2 border-white shadow-md shrink-0"
            />
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] uppercase font-bold text-[#C2510A]">
                  {activeViewingCandidate.positionTitle}
                </span>
                <span aria-hidden="true" className="text-[#111111]/35">·</span>
                <StatusBadge
                  status={
                    (activeViewingCandidate.status || 'cleared') === 'cleared'
                      ? 'cleared'
                      : (activeViewingCandidate.status || 'cleared') === 'pending'
                      ? 'pending'
                      : 'disqualified'
                  }
                  size="xs"
                />
              </div>
              <h3 className="text-lg font-extrabold text-[#111111] truncate">{activeViewingCandidate.name}</h3>
              <p className="text-xs text-[#111111] font-medium">{activeViewingCandidate.party}</p>
              <p className="text-[10px] font-mono text-[#111111]/80 tabular-nums">ID: {activeViewingCandidate.id}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/15 space-y-0.5">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Email Address</span>
              <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-[#111111] truncate">
                <Mail className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                <span className="truncate">{activeViewingCandidate.email || 'Not Provided'}</span>
              </div>
            </div>

            <div className="bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/15 space-y-0.5">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Phone Contact</span>
              <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-[#111111] tabular-nums">
                <Phone className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                <span>{activeViewingCandidate.phone || 'Not Provided'}</span>
              </div>
            </div>

            <div className="bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/15 space-y-0.5">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Date of Registration</span>
              <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-[#111111]">
                <Calendar className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                <span>
                  {activeViewingCandidate.registrationDate || activeViewingCandidate.createdAt
                    ? formatWat12hDateTime(activeViewingCandidate.registrationDate || activeViewingCandidate.createdAt || '', { shortMonth: true })
                    : 'Not Recorded'}
                </span>
              </div>
            </div>

            <div className="bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/15 space-y-0.5">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">
                {canonicalCandidateVotingMode === 'registered_voters'
                  ? 'Official Voter Roll & Card Status'
                  : canonicalCandidateVotingMode === 'scratch_card_phone'
                  ? 'Delegate Voting Credential Status'
                  : 'Voting Method Registration Policy'}
              </span>
              <div className="text-xs font-semibold text-[#111111] flex flex-wrap items-center gap-1.5">
                {canonicalCandidateVotingMode === 'scratch_card_only' ? (
                  <>
                    <StatusBadge status="cleared" label="Candidate Registration Only" size="xs" />
                    <span className="text-[11px] text-[#C2510A] font-bold">No Voter Card Required</span>
                  </>
                ) : canonicalCandidateVotingMode === 'scratch_card_phone' ? (
                  activeViewingCandidate.linkedDelegateMaskedSerial ? (
                    <>
                      <StatusBadge
                        status={activeViewingCandidate.candidateDelegateStatus === 'already_delegate' ? 'cleared' : 'synced'}
                        label={activeViewingCandidate.candidateDelegateStatus === 'already_delegate' ? 'Existing Delegate Linked' : 'Delegate Credential Created'}
                        size="xs"
                      />
                      <span className="font-mono font-bold text-[#C2510A]">{activeViewingCandidate.linkedDelegateMaskedSerial}</span>
                    </>
                  ) : (
                    <span>{activeViewingCandidate.voterRegistrationStatus ? activeViewingCandidate.voterRegistrationStatus.replace(/_/g, ' ').toUpperCase() : 'Pending Delegate Sync'}</span>
                  )
                ) : activeViewingCandidate.linkedVoterId ? (
                  <>
                    <StatusBadge
                      status={activeViewingCandidate.voterRegistrationStatus === 'already_registered' ? 'cleared' : 'synced'}
                      label={activeViewingCandidate.voterRegistrationStatus === 'already_registered' ? 'Existing Voter Linked' : 'Voter Record Created'}
                      size="xs"
                    />
                    <span className="font-mono font-bold text-[#C2510A]">{activeViewingCandidate.linkedVoterId}</span>
                    {activeViewingCandidate.voterCardGenerated !== false && (
                      <button
                        type="button"
                        onClick={() => handleOpenCandidateVoterCard(activeViewingCandidate)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#111111] hover:bg-[#F36B14] text-white text-[10px] font-bold transition cursor-pointer"
                      >
                        <Printer className="w-3 h-3" />
                        <span>View Voter Card</span>
                      </button>
                    )}
                  </>
                ) : (
                  <span>{activeViewingCandidate.voterRegistrationStatus ? activeViewingCandidate.voterRegistrationStatus.replace(/_/g, ' ').toUpperCase() : 'Not Linked'}</span>
                )}
              </div>
            </div>
          </div>

          <div className="bg-[#FFF1E6]/45 p-3.5 rounded-xl border border-[#F36B14]/15 flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#111111]">Total Valid Ballots Cast</span>
            <span className="font-mono font-extrabold text-[#111111] bg-white border border-[#F36B14]/15 px-3 py-1 rounded-lg text-sm tabular-nums">
              {activeViewingCandidate.votesCount} Votes
            </span>
          </div>

          {activeViewingCandidate.bio && (
            <div className="space-y-1">
              <span className="text-[10px] font-extrabold text-[#111111] uppercase tracking-wider">Candidate Bio</span>
              <p className="bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/15 text-xs text-[#111111] leading-relaxed">
                {activeViewingCandidate.bio}
              </p>
            </div>
          )}

          {activeViewingCandidate.manifesto && (
            <div className="space-y-1">
              <span className="text-[10px] font-extrabold text-[#111111] uppercase tracking-wider">Election Manifesto Agenda</span>
              <div className="bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/15 text-xs text-[#111111] italic leading-relaxed">
                "{activeViewingCandidate.manifesto}"
              </div>
            </div>
          )}
        </AdminModalFrame>
      )}

      {/* Candidate Registration Details & PDF Document Modal */}
      {activeRegistrationDetailsCandidate && (
        <CandidateRegistrationDetailsModal
          candidate={activeRegistrationDetailsCandidate}
          election={election}
          positions={positions}
          authToken={authSession.token}
          onClose={() => setRegistrationDetailsCandidate(null)}
          onAuditRefresh={() => {
            fetchFreshData(true);
          }}
        />
      )}

      {/* Inspect Linked Voter Record Modal */}
      {activeInspectingLinkedVoterCandidate && (() => {
        const linkedVoter =
          voters.find(
            (v) =>
              (activeInspectingLinkedVoterCandidate.linkedVoterRecordId && v.id === activeInspectingLinkedVoterCandidate.linkedVoterRecordId) ||
              (activeInspectingLinkedVoterCandidate.linkedVoterId && v.voterId === activeInspectingLinkedVoterCandidate.linkedVoterId)
          ) || null;
        return (
          <AdminModalFrame
            onClose={() => setInspectingLinkedVoterCandidate(null)}
            title="Linked Official Voter Record"
            subtitle={`Candidate: ${activeInspectingLinkedVoterCandidate.name}`}
            icon={<UserCheck className="w-5 h-5" />}
            headerTone="orange"
            defaultSize="md"
            bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
            footer={
              <div className="flex items-center justify-between w-full gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      const target = activeInspectingLinkedVoterCandidate;
                      setInspectingLinkedVoterCandidate(null);
                      void handleOpenCandidateVoterCard(target);
                    }}
                    className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                  >
                    <Printer className="w-3.5 h-3.5 text-white" />
                    <span>View / Print Voter Card</span>
                  </button>
                  {(!linkedVoter?.registrationSmsStatus ||
                    linkedVoter.registrationSmsStatus === 'pending' ||
                    linkedVoter.registrationSmsStatus === 'failed' ||
                    linkedVoter.registrationSmsStatus === 'rejected') && (
                    <button
                      type="button"
                      disabled={sendingCandSmsId === activeInspectingLinkedVoterCandidate.id}
                      onClick={() => void handleSendCandidateVoterSms(activeInspectingLinkedVoterCandidate, linkedVoter?.id)}
                      className="admin-cmd-btn admin-cmd-btn-orange text-xs"
                    >
                      <Send className={`w-3.5 h-3.5 ${sendingCandSmsId === activeInspectingLinkedVoterCandidate.id ? 'animate-pulse' : ''}`} />
                      <span>
                        {sendingCandSmsId === activeInspectingLinkedVoterCandidate.id
                          ? 'Sending...'
                          : linkedVoter?.registrationSmsStatus === 'failed' || linkedVoter?.registrationSmsStatus === 'rejected'
                          ? 'Resend Voter SMS'
                          : 'Send Voter SMS'}
                      </span>
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInspectingLinkedVoterCandidate(null);
                    setActiveSubTab('voters');
                  }}
                  className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                >
                  <Users className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Voters Registry</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectingLinkedVoterCandidate(null)}
                  className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                >
                  Close
                </button>
              </div>
            }
          >
            {linkedVoter ? (
              <div className="space-y-3">
                <div className="bg-[#FFF1E6]/55 border border-[#F36B14]/25 rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#C2510A] block">
                      Official Voter ID
                    </span>
                    <p className="text-lg font-mono font-extrabold text-[#111111] tabular-nums">
                      {linkedVoter.voterId}
                    </p>
                    {activeInspectingLinkedVoterCandidate.voterCardNumber && (
                      <p className="text-[11px] font-mono text-emerald-800 font-bold mt-0.5">
                        Card #: {activeInspectingLinkedVoterCandidate.voterCardNumber}
                      </p>
                    )}
                  </div>
                  <StatusBadge
                    status={linkedVoter.registrationSource === 'CANDIDATE_REGISTRATION' ? 'synced' : 'cleared'}
                    label={linkedVoter.registrationSource === 'CANDIDATE_REGISTRATION' ? 'Auto-Enrolled Voter + Card' : 'Existing Voter Linked'}
                    size="sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-[#FFF1E6]/35 p-3 rounded-xl border border-[#F36B14]/15">
                    <span className="text-[10px] font-bold text-[#111111]/70 uppercase block">Full Legal Name</span>
                    <p className="font-bold text-[#111111] mt-0.5">{linkedVoter.fullName || linkedVoter.name}</p>
                  </div>
                  <div className="bg-[#FFF1E6]/35 p-3 rounded-xl border border-[#F36B14]/15">
                    <span className="text-[10px] font-bold text-[#111111]/70 uppercase block">G-VOX Voting Access Code</span>
                    <p className="font-mono font-extrabold text-[#C2510A] mt-0.5 tabular-nums">
                      GVOX-••••-•••• (Protected · Available on Voter Card)
                    </p>
                  </div>
                  <div className="bg-[#FFF1E6]/35 p-3 rounded-xl border border-[#F36B14]/15">
                    <span className="text-[10px] font-bold text-[#111111]/70 uppercase block">Constituency / Unit</span>
                    <p className="font-semibold text-[#111111] mt-0.5">{linkedVoter.constituency || linkedVoter.department || 'General'}</p>
                  </div>
                  <div className="bg-[#FFF1E6]/35 p-3 rounded-xl border border-[#F36B14]/15">
                    <span className="text-[10px] font-bold text-[#111111]/70 uppercase block">Ballot Participation</span>
                    <p className="font-semibold text-[#111111] mt-0.5">{linkedVoter.hasVoted ? 'Ballot Cast' : 'Not Voted Yet'}</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[#FFF1E6]/50 border border-[#F36B14]/25 text-[#C2510A] font-semibold">
                Voter ID: {activeInspectingLinkedVoterCandidate.linkedVoterId || 'Pending Sync'}. Refresh data or open Voters Registry to inspect full record.
              </div>
            )}
          </AdminModalFrame>
        );
      })()}

      {/* Inspect Linked Delegate Credential Modal (Delegate Voting Mode) */}
      {activeInspectingDelegateCandidate && (
        <AdminModalFrame
          onClose={() => setInspectingDelegateCandidate(null)}
          title="Linked Delegate Voting Credential"
          subtitle={`Candidate: ${activeInspectingDelegateCandidate.name}`}
          icon={<KeyRound className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="md"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <div className="flex items-center justify-between w-full gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setInspectingDelegateCandidate(null);
                    setActiveSubTab('scratch_cards');
                  }}
                  className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                >
                  <Ticket className="w-3.5 h-3.5 text-white" />
                  <span>Open Scratch Card Centre</span>
                </button>
                <button
                  type="button"
                  disabled={sendingCandSmsId === activeInspectingDelegateCandidate.id}
                  onClick={() => void handleSendCandidateDelegateSms(activeInspectingDelegateCandidate)}
                  className="admin-cmd-btn admin-cmd-btn-orange text-xs"
                >
                  <Send className={`w-3.5 h-3.5 ${sendingCandSmsId === activeInspectingDelegateCandidate.id ? 'animate-pulse' : ''}`} />
                  <span>
                    {sendingCandSmsId === activeInspectingDelegateCandidate.id
                      ? 'Sending...'
                      : 'Send Delegate SMS'}
                  </span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setInspectingDelegateCandidate(null)}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Close
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <div className="bg-[#FFF1E6]/55 border border-[#F36B14]/25 rounded-2xl p-4 flex items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#C2510A] block">
                  Phone-Linked Delegate Scratch Card
                </span>
                <p className="text-lg font-mono font-extrabold text-[#111111] tabular-nums">
                  {activeInspectingDelegateCandidate.linkedDelegateMaskedSerial || 'Linked Credential'}
                </p>
              </div>
              <StatusBadge
                status={activeInspectingDelegateCandidate.candidateDelegateStatus === 'already_delegate' ? 'cleared' : 'synced'}
                label={
                  activeInspectingDelegateCandidate.candidateDelegateStatus === 'already_delegate'
                    ? 'Existing Delegate Linked'
                    : 'Auto-Enrolled Delegate'
                }
                size="sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-[#FFF1E6]/35 p-3 rounded-xl border border-[#F36B14]/15">
                <span className="text-[10px] font-bold text-[#111111]/70 uppercase block">Bound Delegate Phone</span>
                <p className="font-mono font-bold text-[#111111] mt-0.5 tabular-nums">
                  {activeInspectingDelegateCandidate.linkedDelegatePhone || activeInspectingDelegateCandidate.phone || 'Not Set'}
                </p>
              </div>
              <div className="bg-[#FFF1E6]/35 p-3 rounded-xl border border-[#F36B14]/15">
                <span className="text-[10px] font-bold text-[#111111]/70 uppercase block">Normal Voter Registry</span>
                <p className="font-semibold text-[#111111] mt-0.5">Not Used in Delegate Voting</p>
              </div>
            </div>
          </div>
        </AdminModalFrame>
      )}

      {/* Candidate Mode Synchronization Audit & Super Admin Reconciliation Modal */}
      {showReconcileAuditModal && (
        <AdminModalFrame
          onClose={() => !isReconcilingCandidates && setShowReconcileAuditModal(false)}
          closeDisabled={isReconcilingCandidates}
          title="Candidate Registration Mode Audit & Sync"
          subtitle={`${election?.title || 'Official Election'} · Method: ${activeVotingModeMeta.title}`}
          icon={<ShieldCheck className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="lg"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <div className="flex items-center justify-between w-full gap-2 flex-wrap">
              <button
                type="button"
                disabled={isLoadingCandidateAudit || isReconcilingCandidates}
                onClick={() => void refreshCandidateAuditReport()}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#F36B14] ${isLoadingCandidateAudit ? 'animate-spin' : ''}`} />
                <span>Re-Run Audit</span>
              </button>
              <div className="flex items-center gap-2">
                {isSuperAdminAccount && (candidateAuditReport?.mismatchCount || 0) > 0 && (
                  <button
                    type="button"
                    disabled={isReconcilingCandidates}
                    onClick={() => void handleConfirmReconcileCandidates()}
                    className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                  >
                    {isReconcilingCandidates ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                        <span>Reconciling...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5 text-white" />
                        <span>Confirm &amp; Reconcile Mismatches</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  disabled={isReconcilingCandidates}
                  onClick={() => setShowReconcileAuditModal(false)}
                  className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                >
                  Close
                </button>
              </div>
            </div>
          }
        >
          {!candidateAuditReport ? (
            <div className="p-6 text-center text-[#111111]/70">
              Checking candidate records against active voting method...
            </div>
          ) : candidateAuditReport.mismatchCount === 0 ? (
            <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-extrabold text-sm">All Candidate Records Synchronized</p>
                <p className="leading-relaxed">
                  Checked {candidateAuditReport.totalCandidatesChecked} candidate(s) under{' '}
                  <strong>{activeVotingModeMeta.title}</strong>. Zero cross-mode mismatches or missing enrollments detected.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 leading-relaxed">
                Detected <strong>{candidateAuditReport.mismatchCount}</strong> mismatch(es) across{' '}
                <strong>{candidateAuditReport.totalCandidatesChecked}</strong> candidate(s). Records with cast ballots or used scratch cards are automatically protected and never unlinked.
              </div>
              <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                {candidateAuditReport.mismatches.map((m, idx) => (
                  <div
                    key={`${m.candidateId}-${m.issueType}-${idx}`}
                    className="p-3 rounded-xl bg-white border border-[#F36B14]/20 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-extrabold text-[#111111]">
                        {m.candidateName} · <span className="text-[#C2510A]">{m.positionTitle}</span>
                      </span>
                      <StatusBadge
                        status={m.hasCastBallotOrUsedCard ? 'cleared' : 'pending'}
                        label={m.hasCastBallotOrUsedCard ? 'Protected (Voted)' : m.issueType.replace(/_/g, ' ')}
                        size="xs"
                      />
                    </div>
                    <p className="text-[11px] text-[#111111]/85">{m.summary}</p>
                  </div>
                ))}
              </div>
              {!isSuperAdminAccount && (
                <p className="text-[11px] text-[#C2510A] font-semibold">
                  Only a Super Administrator can trigger mode reconciliation.
                </p>
              )}
            </div>
          )}
        </AdminModalFrame>
      )}

      {/* Complete Missing Mandatory Voter or Delegate Details Modal */}
      {completingVoterRegCandidate && (
        <AdminModalFrame
          onClose={() => {
            setCompletingVoterRegCandidate(null);
            setCompleteVoterError(null);
          }}
          closeDisabled={isCompletingVoterReg}
          title={
            canonicalCandidateVotingMode === 'scratch_card_phone'
              ? 'Complete Candidate Delegate Registration'
              : 'Complete Candidate Voter Registration'
          }
          subtitle={
            canonicalCandidateVotingMode === 'scratch_card_phone'
              ? `Provide valid Nigerian phone number for ${completingVoterRegCandidate.name}`
              : `Provide missing mandatory voter eligibility fields for ${completingVoterRegCandidate.name}`
          }
          icon={<UserPlus className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="md"
          customBodyLayout
        >
          {completeVoterError && (
            <div className="shrink-0 mx-4 sm:mx-6 mt-4 p-3 rounded-xl bg-[#F36B14]/10 border border-[#F36B14]/30 text-[#C2510A] flex items-center gap-2 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span>{completeVoterError}</span>
            </div>
          )}

          <form onSubmit={handleCompleteVoterRegSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-3.5">
              <div className="p-3 rounded-xl bg-[#FFF1E6]/60 border border-[#F36B14]/25 text-[#111111]">
                <p className="font-bold text-[11px] text-[#C2510A]">
                  {canonicalCandidateVotingMode === 'scratch_card_phone'
                    ? 'Missing Delegate Phone Requirement'
                    : 'Missing / Unverified Voter Fields'}
                </p>
                <p className="text-[11px] mt-0.5 text-[#111111]/85">
                  {completingVoterRegCandidate.voterRegistrationError ||
                    (canonicalCandidateVotingMode === 'scratch_card_phone'
                      ? 'Delegate Voting requires a valid Nigerian phone number (+234) to issue a phone-linked scratch card credential.'
                      : 'All mandatory voter fields (Valid Email, Phone, Date of Birth 18+, Gender, Constituency) are required before issuing a Voter ID and Voter Card.')}
                </p>
              </div>

              {canonicalCandidateVotingMode === 'scratch_card_phone' ? (
                <div className="space-y-3">
                  <div>
                    <label className="text-[#111111] font-semibold block mb-1">Delegate Phone Number (+234) *</label>
                    <input
                      type="tel"
                      required
                      placeholder="08012345678 or +2348012345678"
                      value={completeVoterForm.phone}
                      onChange={(e) => setCompleteVoterForm((p) => ({ ...p, phone: e.target.value }))}
                      className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[#111111] font-semibold block mb-1">Email Address (Optional)</label>
                    <input
                      type="email"
                      value={completeVoterForm.email}
                      onChange={(e) => setCompleteVoterForm((p) => ({ ...p, email: e.target.value }))}
                      className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-mono text-xs"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[#111111] font-semibold block mb-1">Email Address *</label>
                      <input
                        type="email"
                        required
                        value={completeVoterForm.email}
                        onChange={(e) => setCompleteVoterForm((p) => ({ ...p, email: e.target.value }))}
                        className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[#111111] font-semibold block mb-1">Phone Number *</label>
                      <input
                        type="tel"
                        required
                        value={completeVoterForm.phone}
                        onChange={(e) => setCompleteVoterForm((p) => ({ ...p, phone: e.target.value }))}
                        className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[#111111] font-semibold block mb-1">Date of Birth (18+) *</label>
                      <input
                        type="date"
                        required
                        value={completeVoterForm.dateOfBirth}
                        onChange={(e) => setCompleteVoterForm((p) => ({ ...p, dateOfBirth: e.target.value }))}
                        className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[#111111] font-semibold block mb-1">Gender *</label>
                      <select
                        required
                        value={completeVoterForm.gender}
                        onChange={(e) => setCompleteVoterForm((p) => ({ ...p, gender: e.target.value }))}
                        className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white cursor-pointer"
                      >
                        <option value="">Select Gender</option>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-[#111111] font-semibold block mb-1">Constituency / Voting Area *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Ward A · Central Constituency"
                      value={completeVoterForm.constituency}
                      onChange={(e) => setCompleteVoterForm((p) => ({ ...p, constituency: e.target.value }))}
                      className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="shrink-0 flex justify-end gap-2.5 px-4 sm:px-6 py-3.5 border-t border-[#F36B14]/15 bg-[#FFFBF7]">
              <button
                type="button"
                disabled={isCompletingVoterReg}
                onClick={() => {
                  setCompletingVoterRegCandidate(null);
                  setCompleteVoterError(null);
                }}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCompletingVoterReg}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                {isCompletingVoterReg ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Enrolling...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 text-white" />
                    <span>
                      {canonicalCandidateVotingMode === 'scratch_card_phone'
                        ? 'Complete & Enroll as Delegate'
                        : 'Complete & Enroll as Voter'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* Add Candidate Modal */}
      {showAddCandModal && (
        <AdminModalFrame
          onClose={() => {
            setShowAddCandModal(false);
            setAddCandError(null);
          }}
          closeDisabled={isAddingCand}
          title="Register Candidate Aspirant"
          subtitle="Enroll verified aspirant details and portrait into the official registry"
          icon={<UserPlus className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="lg"
          customBodyLayout
        >
          {addCandError && (
            <div className="shrink-0 mx-4 sm:mx-6 mt-4 p-3.5 rounded-xl bg-[#F36B14]/10 border border-[#F36B14]/30 text-[#C2510A] flex items-center gap-2 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span>{addCandError}</span>
            </div>
          )}

          <form onSubmit={handleAddCandSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
              <div>
                <label className="text-[#111111] font-semibold block mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Honorable David K. O'Connor"
                  value={candName}
                  onChange={(e) => setCandName(e.target.value)}
                  className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[#111111] font-semibold block mb-1">Contest Office Position *</label>
                  {positions.length === 0 ? (
                    <div className="p-3 bg-[#F36B14]/10 border border-[#F36B14]/30 rounded-xl text-[#C2510A] text-xs flex flex-col gap-1.5">
                      <p className="font-bold flex items-center gap-1.5 text-[#C2510A]">
                        <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                        No Contest Office Positions Found
                      </p>
                      <p className="text-[11px] text-[#C2510A] leading-relaxed">
                        Before registering candidate aspirants, create at least one elective position in the <strong>Contest Positions</strong> tab.
                      </p>
                    </div>
                  ) : (
                    <select
                      value={candPosId || positions[0]?.id || ''}
                      onChange={(e) => setCandPosId(e.target.value)}
                      className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white cursor-pointer font-medium"
                    >
                      {positions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <WatDateTimePicker
                    label="Date of Registration"
                    required
                    value={candRegDate}
                    onChange={(val) => setCandRegDate(val)}
                    defaultHour12={9}
                    defaultMinute={0}
                    defaultPeriod="AM"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[#111111] font-semibold block mb-1">Email Address</label>
                  <input
                    type="email"
                    placeholder="candidate@elections.org"
                    value={candEmail}
                    onChange={(e) => {
                      setCandEmail(e.target.value);
                      if (addCandError) setAddCandError(null);
                    }}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="text-[#111111] font-semibold block mb-1 flex items-center justify-between">
                    <span>Phone Number</span>
                    <span className="text-[10px] text-[#111111]/80 font-normal">+234 format</span>
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    data-phone-input="true"
                    data-keep-case="true"
                    placeholder="08012345678 or +234..."
                    value={candPhone}
                    onChange={(e) => {
                      setCandPhone(e.target.value);
                      if (addCandError) setAddCandError(null);
                    }}
                    onBlur={() => {
                      if (candPhone.trim()) {
                        setCandPhone(formatNigerianPhone(candPhone));
                      }
                    }}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-mono text-xs"
                  />
                </div>
              </div>

              {/* Voter Eligibility Particulars for Automatic Candidate Voter Enrollment */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FFF1E6]/35 p-3.5 rounded-2xl border border-[#F36B14]/20">
                <div>
                  <label className="text-[#111111] font-semibold block mb-1">Date of Birth (18+ for Voter Roll)</label>
                  <input
                    type="date"
                    value={candDob}
                    onChange={(e) => setCandDob(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/20 rounded-xl px-3 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="text-[#111111] font-semibold block mb-1">Gender</label>
                  <select
                    value={candGender}
                    onChange={(e) => setCandGender(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/20 rounded-xl px-3 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] cursor-pointer font-medium"
                  >
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="text-[#111111] font-semibold block mb-1">Constituency / Voting Area</label>
                  <input
                    type="text"
                    placeholder="e.g. Ward A / Faculty of Science"
                    value={candConstituency}
                    onChange={(e) => setCandConstituency(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/20 rounded-xl px-3 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14]"
                  />
                </div>
              </div>

              {/* Voting-Method-Aware Candidate Registration Automation Notice */}
              <div className="p-3 bg-[#FFF1E6]/45 border border-[#F36B14]/20 rounded-xl text-[#111111] text-xs flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-[11px]">
                    {canonicalCandidateVotingMode === 'registered_voters'
                      ? 'Normal Voting Automation: Official Voter Record + Voter Card'
                      : canonicalCandidateVotingMode === 'scratch_card_phone'
                      ? 'Delegate Voting Automation: Phone-Linked Delegate Credential'
                      : 'Scratch Card Voting Mode: Candidate Registration Only'}
                  </p>
                  <p className="text-[11px] leading-relaxed text-[#111111]/85">
                    {canonicalCandidateVotingMode === 'registered_voters'
                      ? 'Cleared candidates with complete voter eligibility details (Email, Phone, 18+ Date of Birth, Gender, Constituency, Portrait) are automatically enrolled or linked in the Normal Voter Register with a generated Voter Card and G-VOX Voting Access Code.'
                      : canonicalCandidateVotingMode === 'scratch_card_phone'
                      ? 'Cleared candidates with a valid Nigerian phone number (+234) are automatically registered as Delegate voters with a phone-linked scratch card credential — without touching the Normal Voter Register or issuing a Voter Card.'
                      : 'This election uses Vote with Scratch Card Only. Saving an approved candidate registers them for the ballot only — no Voter Record, Voters Code, Voter Card, or Delegate credential is generated.'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[#111111] font-semibold block mb-1">Affiliation / Party Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Progressive Alliance"
                    value={candParty}
                    onChange={(e) => setCandParty(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="text-[#111111] font-semibold block mb-1">Aspirant Vetting Status</label>
                  <select
                    value={candStatus}
                    onChange={(e) => setCandStatus(e.target.value as 'cleared' | 'pending' | 'disqualified')}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white cursor-pointer font-medium"
                  >
                    <option value="cleared">Cleared</option>
                    <option value="pending">Pending Vetting</option>
                    <option value="disqualified">Disqualified</option>
                  </select>
                </div>
              </div>

              {/* Aspirant Picture Upload Provision */}
              <div className="space-y-2 bg-[#FFF1E6]/45 p-3.5 rounded-2xl border border-[#F36B14]/15">
                <label className="text-[#111111] font-bold text-xs flex items-center gap-2">
                  <Camera className="w-4 h-4 text-[#F36B14]" />
                  <span>Aspirant Official Picture / Photo</span>
                </label>

                <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
                  <div className="relative shrink-0">
                    <img
                      src={candPhoto || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400'}
                      alt="Aspirant preview"
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 rounded-2xl object-cover border-2 border-[#F36B14] shadow-sm"
                    />
                    <div className="absolute -bottom-1 -right-1 bg-[#F36B14] text-white p-1 rounded-full border border-white shadow">
                      <Camera className="w-3 h-3" />
                    </div>
                  </div>

                  <div className="space-y-2 flex-1 w-full">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAspirantCameraModal({ target: 'add' })}
                        className="px-3.5 py-2 bg-[#F36B14] hover:bg-[#D95A0B] text-white font-extrabold text-xs rounded-xl cursor-pointer inline-flex items-center gap-2 transition shadow-sm border border-[#F36B14]"
                      >
                        <Camera className="w-4 h-4 text-white" />
                        <span>Capture with Camera</span>
                      </button>

                      <label className="px-3.5 py-2 bg-white hover:bg-[#FFF1E6] text-[#C2510A] font-extrabold text-xs rounded-xl cursor-pointer inline-flex items-center gap-2 transition shadow-xs border border-[#F36B14]/35">
                        <Upload className="w-4 h-4 text-[#F36B14]" />
                        <span>Upload &amp; Crop</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              const reader = new FileReader();
                              reader.onloadend = () => {
                                if (typeof reader.result === 'string') {
                                  setShowAspirantCameraModal({
                                    target: 'add',
                                    initialPhoto: reader.result,
                                    initialStep: 'preview',
                                    defaultMode: 'upload',
                                  });
                                }
                              };
                              reader.readAsDataURL(file);
                              e.target.value = '';
                            }
                          }}
                        />
                      </label>
                    </div>

                    <p className="text-[10px] text-[#111111]/80 flex items-center gap-1">
                      <span>Capture using any connected device/USB/mobile camera or upload and crop an official portrait (PNG, JPG, WEBP).</span>
                    </p>
                  </div>
                </div>

                {/* Option to paste image URL */}
                <div className="pt-2 space-y-1">
                  <span className="text-[10px] font-bold text-[#C2510A] uppercase tracking-wider block">
                    Or Enter Image Web Address / URL:
                  </span>
                  <input
                    type="url"
                    placeholder="https://images.unsplash.com/photo-..."
                    value={candPhoto}
                    onChange={(e) => setCandPhoto(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/15 rounded-xl px-3 py-2 text-[#111111] font-mono text-[11px] focus:outline-none focus:border-[#F36B14]"
                  />
                </div>
              </div>

              <div>
                <label className="text-[#111111] font-semibold block mb-1">Brief Bio</label>
                <textarea
                  value={candBio}
                  onChange={(e) => setCandBio(e.target.value)}
                  placeholder="Provide brief background info..."
                  rows={2}
                  className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                />
              </div>

              <div>
                <label className="text-[#111111] font-semibold block mb-1">Manifesto Highlight / Key Policy Agenda</label>
                <textarea
                  value={candManifesto}
                  onChange={(e) => setCandManifesto(e.target.value)}
                  placeholder="State the aspirant's main election pledge..."
                  rows={2}
                  className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                />
              </div>
            </div>

            {/* Pinned Modal Footer Controls */}
            <div className="shrink-0 flex justify-end gap-2.5 px-4 sm:px-6 py-3.5 border-t border-[#F36B14]/15 bg-[#FFFBF7]">
              <button
                type="button"
                disabled={isAddingCand}
                onClick={() => {
                  setShowAddCandModal(false);
                  setAddCandError(null);
                }}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isAddingCand}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                {isAddingCand ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Saving to Database...</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 text-white" />
                    <span>Save Aspirant Profile</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* Edit Candidate Modal */}
      {editingCandidate && (
        <AdminModalFrame
          onClose={() => {
            setEditingCandidate(null);
            setEditCandError(null);
          }}
          closeDisabled={isUpdatingCand}
          title="Edit & Update Candidate Aspirant"
          subtitle={`${editingCandidate.name} · ${editingCandidate.positionTitle || 'Contest Office'}`}
          icon={<Edit2 className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="lg"
          customBodyLayout
        >
          {editCandError && (
            <div className="shrink-0 mx-4 sm:mx-6 mt-4 p-3.5 rounded-xl bg-[#F36B14]/10 border border-[#F36B14]/30 text-[#C2510A] flex items-center gap-2 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span>{editCandError}</span>
            </div>
          )}

          <form onSubmit={handleUpdateCandSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
              {/* Candidate Number / Key Display & Non-Editable Input */}
              <div className="p-3.5 bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-2xl">
                <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
                  <label className="text-[#111111] font-bold text-xs flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>Candidate Number (System Identifier)</span>
                    {isLoadingEditCandQuery && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-[#111111] font-normal">
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        <span>Loading query...</span>
                      </span>
                    )}
                  </label>
                  <span className="text-[10px] text-[#C2510A] font-mono font-extrabold">
                    candidate_number · Read-Only
                  </span>
                </div>
                <input
                  type="text"
                  readOnly
                  value={editCandNumber || editingCandidate.candidateNumber || editingCandidate.candidate_number || 'N/A'}
                  className="w-full bg-white border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-mono text-xs font-bold cursor-not-allowed select-all focus:outline-none tabular-nums"
                  title="Candidate Number is a system-locked primary identifier and cannot be modified."
                />
                <p className="text-[10px] text-[#111111]/80 mt-1 flex items-center gap-1">
                  <Lock className="w-3 h-3 text-[#111111]/80 shrink-0" />
                  <span>Candidate number is locked to preserve integrity. Updates use this candidate_number to sync all fields in the database.</span>
                </p>
              </div>

              <div>
                <label className="text-[#111111] font-semibold block mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Honorable David K. O'Connor"
                  value={editCandName}
                  onChange={(e) => setEditCandName(e.target.value)}
                  className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-medium"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[#111111] font-semibold block">Contest Office Position *</label>
                  </div>
                  <select
                    value={editCandPosId}
                    onChange={(e) => setEditCandPosId(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white cursor-pointer font-medium"
                  >
                    {positions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <WatDateTimePicker
                    label="Date of Registration"
                    required
                    value={editCandRegDate}
                    onChange={(val) => setEditCandRegDate(val)}
                    defaultHour12={9}
                    defaultMinute={0}
                    defaultPeriod="AM"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[#111111] font-semibold block mb-1">Email Address</label>
                  <input
                    type="email"
                    placeholder="candidate@domain.org"
                    value={editCandEmail}
                    onChange={(e) => setEditCandEmail(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="text-[#111111] font-semibold block mb-1 flex items-center justify-between">
                    <span>Phone Contact</span>
                    <span className="text-[10px] text-[#111111]/80 font-normal">+234 format</span>
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    data-phone-input="true"
                    data-keep-case="true"
                    placeholder="08012345678 or +234..."
                    value={editCandPhone}
                    onChange={(e) => setEditCandPhone(e.target.value)}
                    onBlur={() => {
                      if (editCandPhone.trim()) {
                        setEditCandPhone(formatNigerianPhone(editCandPhone));
                      }
                    }}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FFF1E6]/35 p-3.5 rounded-2xl border border-[#F36B14]/20">
                <div>
                  <label className="text-[#111111] font-semibold block mb-1">Date of Birth (18+)</label>
                  <input
                    type="date"
                    value={editCandDob}
                    onChange={(e) => setEditCandDob(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/20 rounded-xl px-3 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="text-[#111111] font-semibold block mb-1">Gender</label>
                  <select
                    value={editCandGender}
                    onChange={(e) => setEditCandGender(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/20 rounded-xl px-3 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] cursor-pointer font-medium"
                  >
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="text-[#111111] font-semibold block mb-1">Constituency / Voting Area</label>
                  <input
                    type="text"
                    placeholder="e.g. Ward A / Faculty of Science"
                    value={editCandConstituency}
                    onChange={(e) => setEditCandConstituency(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/20 rounded-xl px-3 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[#111111] font-semibold block mb-1">Affiliation / Party Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Progressive Alliance"
                    value={editCandParty}
                    onChange={(e) => setEditCandParty(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-medium"
                  />
                </div>

                <div>
                  <label className="text-[#111111] font-semibold block mb-1">Aspirant Vetting Status</label>
                  <select
                    value={editCandStatus}
                    onChange={(e) => setEditCandStatus(e.target.value as 'cleared' | 'pending' | 'disqualified')}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white cursor-pointer font-medium"
                  >
                    <option value="cleared">Cleared</option>
                    <option value="pending">Pending Vetting</option>
                    <option value="disqualified">Disqualified</option>
                  </select>
                </div>
              </div>

              {/* Aspirant Picture Upload / Change Provision */}
              <div className="space-y-2 bg-[#FFF1E6]/45 p-3.5 rounded-2xl border border-[#F36B14]/15">
                <label className="text-[#111111] font-bold text-xs flex items-center gap-2">
                  <Camera className="w-4 h-4 text-[#F36B14]" />
                  <span>Update Aspirant Official Picture / Photo</span>
                </label>

                <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
                  <div className="relative shrink-0">
                    <img
                      src={editCandPhoto || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400'}
                      alt="Aspirant preview"
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 rounded-2xl object-cover border-2 border-[#F36B14] shadow-sm"
                    />
                    <div className="absolute -bottom-1 -right-1 bg-[#F36B14] text-white p-1 rounded-full border border-white shadow">
                      <Camera className="w-3 h-3" />
                    </div>
                  </div>

                  <div className="space-y-2 flex-1 w-full">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAspirantCameraModal({ target: 'edit' })}
                        className="px-3.5 py-2 bg-[#F36B14] hover:bg-[#D95A0B] text-white font-extrabold text-xs rounded-xl cursor-pointer inline-flex items-center gap-2 transition shadow-sm border border-[#F36B14]"
                      >
                        <Camera className="w-4 h-4 text-white" />
                        <span>Capture with Camera</span>
                      </button>

                      <label className="px-3.5 py-2 bg-white hover:bg-[#FFF1E6] text-[#C2510A] font-extrabold text-xs rounded-xl cursor-pointer inline-flex items-center gap-2 transition shadow-xs border border-[#F36B14]/35">
                        <Upload className="w-4 h-4 text-[#F36B14]" />
                        <span>Replace &amp; Crop</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              const reader = new FileReader();
                              reader.onloadend = () => {
                                if (typeof reader.result === 'string') {
                                  setShowAspirantCameraModal({
                                    target: 'edit',
                                    initialPhoto: reader.result,
                                    initialStep: 'preview',
                                    defaultMode: 'upload',
                                  });
                                }
                              };
                              reader.readAsDataURL(file);
                              e.target.value = '';
                            }
                          }}
                        />
                      </label>
                    </div>

                    <p className="text-[10px] text-[#111111]/80 flex items-center gap-1">
                      <span>Capture replacement portrait with any detected camera or upload and crop an image file (PNG, JPG, WEBP).</span>
                    </p>
                  </div>
                </div>

                {/* Option to paste image URL */}
                <div className="pt-2 space-y-1">
                  <span className="text-[10px] font-bold text-[#C2510A] uppercase tracking-wider block">
                    Or Enter Image Web Address / URL:
                  </span>
                  <input
                    type="url"
                    placeholder="https://images.unsplash.com/photo-..."
                    value={editCandPhoto}
                    onChange={(e) => setEditCandPhoto(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/15 rounded-xl px-3 py-2 text-[#111111] font-mono text-[11px] focus:outline-none focus:border-[#F36B14]"
                  />
                </div>
              </div>

              <div>
                <label className="text-[#111111] font-semibold block mb-1">Aspirant Bio Profile</label>
                <textarea
                  value={editCandBio}
                  onChange={(e) => setEditCandBio(e.target.value)}
                  placeholder="Provide background bio..."
                  rows={2}
                  className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-medium"
                />
              </div>

              <div>
                <label className="text-[#111111] font-semibold block mb-1">Manifesto Highlight / Key Policy Agenda</label>
                <textarea
                  value={editCandManifesto}
                  onChange={(e) => setEditCandManifesto(e.target.value)}
                  placeholder="State the aspirant's main election pledge..."
                  rows={2}
                  className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-medium"
                />
              </div>
            </div>

            {/* Pinned Modal Footer Controls */}
            <div className="shrink-0 flex justify-end gap-2.5 px-4 sm:px-6 py-3.5 border-t border-[#F36B14]/15 bg-[#FFFBF7]">
              <button
                type="button"
                disabled={isUpdatingCand}
                onClick={() => {
                  setEditingCandidate(null);
                  setEditCandError(null);
                }}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUpdatingCand}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                {isUpdatingCand ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Updating Database...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 text-white" />
                    <span>Update Aspirant</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* Delete Candidate Confirmation Modal */}
      {candidateToDelete && (
        <AdminModalFrame
          onClose={() => {
            setCandidateToDelete(null);
            setDeleteCandError(null);
          }}
          closeDisabled={isDeletingCand}
          title="Delete Candidate Aspirant"
          subtitle="Permanent registry removal"
          icon={<Trash2 className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="md"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            deleteCandError ? (
              <button
                type="button"
                onClick={() => {
                  setCandidateToDelete(null);
                  setDeleteCandError(null);
                }}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Close
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isDeletingCand}
                  onClick={() => {
                    setCandidateToDelete(null);
                    setDeleteCandError(null);
                  }}
                  className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  disabled={isDeletingCand}
                  onClick={handleConfirmDeleteCandidate}
                  className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                >
                  {isDeletingCand ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin text-white" />
                      <span>Deleting from Database...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4 text-white" />
                      <span>Confirm Delete</span>
                    </>
                  )}
                </button>
              </>
            )
          }
        >
          {deleteCandError ? (
            <div className="p-4 rounded-2xl bg-[#F36B14]/10 border border-[#F36B14]/30 text-[#C2510A] space-y-2">
              <div className="flex items-center gap-2 font-bold text-[#C2510A] text-xs">
                <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                <span>Candidate Deletion Error</span>
              </div>
              <p className="text-xs text-[#C2510A] leading-relaxed">{deleteCandError}</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#FFF1E6]/45 border border-[#F36B14]/15 space-y-2 text-xs">
                <p className="font-extrabold text-[#111111] text-sm">
                  Are you sure you want to delete this candidate? This action cannot be undone.
                </p>
                <p className="text-[#111111] leading-relaxed">
                  This will permanently remove candidate aspirant <strong className="font-bold text-[#111111]">"{candidateToDelete?.name || 'Candidate'}"</strong> from the Supabase database, candidate register, voting portal, results, and dashboard stats.
                </p>
              </div>

              <div className="bg-[#FFF1E6]/45 p-3.5 rounded-2xl border border-[#F36B14]/15 flex items-start gap-3">
                <img
                  src={candidateToDelete?.photoUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400'}
                  alt={candidateToDelete?.name || 'Candidate'}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover border border-[#F36B14]/15 shrink-0"
                />
                <div className="space-y-0.5 min-w-0 flex-1">
                  <h4 className="font-bold text-[#111111] text-sm truncate">{candidateToDelete?.name || 'Candidate'}</h4>
                  <p className="text-xs text-[#C2510A] font-semibold">{candidateToDelete?.positionTitle || 'Position'}</p>
                  <p className="text-[11px] text-[#111111] tabular-nums">{candidateToDelete?.party || 'N/A'} · {candidateToDelete?.votesCount || 0} votes cast</p>
                </div>
              </div>
            </div>
          )}
        </AdminModalFrame>
      )}

      {/* Add Position Modal */}
      {showAddPosModal && (
        <AdminModalFrame
          onClose={() => setShowAddPosModal(false)}
          closeDisabled={isAddingPos}
          title="Create New Elective Position"
          subtitle="Define a contest office and its display sequence on the voter ballot"
          icon={<Award className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="md"
          customBodyLayout
        >
          <form onSubmit={handleAddPosSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
              {addPosError && (
                <div className="p-3.5 bg-[#F36B14]/10 border border-[#F36B14]/30 text-[#C2510A] rounded-xl text-xs flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                    <span className="font-semibold">{addPosError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddPosError(null)}
                    className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg !py-1 !px-2.5 text-xs shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              <div>
                <label className="text-[#111111] font-bold block mb-1">Position Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. PRESIDENT, VICE PRESIDENT, SECRETARY GENERAL"
                  value={posTitle}
                  onChange={(e) => {
                    setPosTitle(e.target.value);
                    if (addPosError) setAddPosError(null);
                  }}
                  className={`w-full bg-[#FFF1E6]/45 border ${
                    (posTitle.trim() && positions.some(p => (p.title || (p as any).position_name || '').trim().replace(/\s+/g, ' ').toLowerCase() === posTitle.trim().replace(/\s+/g, ' ').toLowerCase())) || (addPosError && addPosError.includes(posTitle.trim()))
                      ? 'border-[#F36B14] ring-2 ring-[#F36B14]/25 bg-[#F36B14]/10 text-[#C2510A] font-bold'
                      : 'border-[#F36B14]/15 text-[#111111] focus:border-[#F36B14] focus:bg-white font-bold'
                  } rounded-xl px-3.5 py-2.5 focus:outline-none`}
                />
                {posTitle.trim() && positions.some(p => (p.title || (p as any).position_name || '').trim().replace(/\s+/g, ' ').toLowerCase() === posTitle.trim().replace(/\s+/g, ' ').toLowerCase()) && (
                  <p className="text-[11px] text-[#C2510A] font-semibold mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#F36B14]" />
                    <span>The position "{posTitle.trim()}" already exists and cannot be registered again.</span>
                  </p>
                )}
              </div>

              <div>
                <label className="text-[#111111] font-bold block mb-1">Short Description / Role</label>
                <textarea
                  value={posDesc}
                  onChange={(e) => setPosDesc(e.target.value)}
                  rows={3}
                  placeholder="Describe the responsibilities and contest office overview..."
                  className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white text-xs"
                />
              </div>

              <div>
                <label className="text-[#111111] font-bold block mb-1">Ballot Display Order</label>
                <input
                  type="number"
                  min="1"
                  value={posDisplayOrder}
                  onChange={(e) => setPosDisplayOrder(parseInt(e.target.value) || 1)}
                  className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-mono text-xs tabular-nums"
                />
                <p className="text-[10px] text-[#111111]/80 mt-1">Determines the visual order on the voter ballot.</p>
              </div>
            </div>

            <div className="shrink-0 flex justify-end gap-2 px-4 sm:px-6 py-3.5 border-t border-[#F36B14]/15 bg-[#FFFBF7]">
              <button
                type="button"
                onClick={() => setShowAddPosModal(false)}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isAddingPos}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                {isAddingPos ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 text-white" />
                    <span>Save Position</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* Edit Position Modal */}
      {editingPosition && (
        <AdminModalFrame
          onClose={() => {
            setEditingPosition(null);
            setEditPosError(null);
          }}
          closeDisabled={isSavingEditPos}
          title="Edit Elective Position & Contest Office"
          subtitle={`${editingPosition.title} · ${candidates.filter((c) => c.positionId === editingPosition.id).length} Linked Aspirants`}
          icon={<Award className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="lg"
          customBodyLayout
        >
          <form onSubmit={handleSaveEditPosition} className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
              {editPosError && (
                <div className="p-3.5 rounded-xl bg-[#F36B14]/10 border border-[#F36B14]/30 text-[#C2510A] flex items-center gap-2 text-xs font-semibold">
                  <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                  <span>{editPosError}</span>
                </div>
              )}

              <div className="p-4 rounded-2xl bg-[#FFF1E6]/45 border border-[#F36B14]/15 text-xs space-y-1.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-mono text-[10px] text-[#111111] font-bold">POSITION ID: {editingPosition.id}</span>
                  <span className="text-[10px] text-[#C2510A] font-bold tabular-nums">
                    {candidates.filter((c) => c.positionId === editingPosition.id).length} Linked Aspirants
                  </span>
                </div>
                <p className="text-[#111111] text-[11px] leading-relaxed">
                  Updating this position title will automatically update all linked aspirant ballot badges and official election statistics.
                </p>
              </div>

              <div>
                <label className="text-[#111111] font-bold block mb-1">Position Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. PRESIDENT, SECRETARY GENERAL"
                  value={editPosTitle}
                  onChange={(e) => {
                    setEditPosTitle(e.target.value);
                    if (editPosError) setEditPosError(null);
                  }}
                  className={`w-full bg-[#FFF1E6]/45 border ${
                    (editPosTitle.trim() && positions.some(p => p.id !== editingPosition.id && (p as any)._id !== editingPosition.id && (p.title || (p as any).position_name || '').trim().replace(/\s+/g, ' ').toLowerCase() === editPosTitle.trim().replace(/\s+/g, ' ').toLowerCase())) || (editPosError && editPosError.includes(editPosTitle.trim()))
                      ? 'border-[#F36B14] ring-2 ring-[#F36B14]/25 bg-[#F36B14]/10 text-[#C2510A] font-bold'
                      : 'border-[#F36B14]/15 text-[#111111] focus:border-[#F36B14] focus:bg-white font-bold'
                  } rounded-xl px-3.5 py-2.5 focus:outline-none text-sm`}
                />
                {editPosTitle.trim() && positions.some(p => p.id !== editingPosition.id && (p as any)._id !== editingPosition.id && (p.title || (p as any).position_name || '').trim().replace(/\s+/g, ' ').toLowerCase() === editPosTitle.trim().replace(/\s+/g, ' ').toLowerCase()) && (
                  <p className="text-[11px] text-[#C2510A] font-semibold mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#F36B14]" />
                    <span>The position "{editPosTitle.trim()}" already exists and cannot be registered again.</span>
                  </p>
                )}
              </div>

              <div>
                <label className="text-[#111111] font-bold block mb-1">Short Description / Role Overview</label>
                <textarea
                  value={editPosDesc}
                  onChange={(e) => setEditPosDesc(e.target.value)}
                  rows={3}
                  placeholder="Describe the duties and scope of this contest office..."
                  className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white text-xs"
                />
              </div>

              <div>
                <label className="text-[#111111] font-bold block mb-1">Ballot Display Order</label>
                <input
                  type="number"
                  min="1"
                  value={editPosOrder}
                  onChange={(e) => setEditPosOrder(parseInt(e.target.value) || 1)}
                  className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-mono text-xs tabular-nums"
                />
                <p className="text-[10px] text-[#111111]/80 mt-1">Controls the sequence this position appears on voter ballots (1 is first).</p>
              </div>
            </div>

            <div className="shrink-0 flex justify-end gap-2.5 px-4 sm:px-6 py-3.5 border-t border-[#F36B14]/15 bg-[#FFFBF7]">
              <button
                type="button"
                disabled={isSavingEditPos}
                onClick={() => {
                  setEditingPosition(null);
                  setEditPosError(null);
                }}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingEditPos}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                {isSavingEditPos ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Saving Changes...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-white" />
                    <span>Update Position</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* PIN Slip Modal */}
      {activePinSlip && (
        <PinSlipCard
          voter={activePinSlip.voter}
          plainPin={activePinSlip.plainPin}
          onClose={() => setActivePinSlip(null)}
        />
      )}

      {/* Delete Position Confirmation & Validation Modal */}
      {positionToDelete && (
        <AdminModalFrame
          onClose={() => {
            setPositionToDelete(null);
            setDeletePosError(null);
          }}
          closeDisabled={isDeletingPos}
          title="Delete Elective Position"
          subtitle={positionToDelete.title}
          icon={<Trash2 className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="md"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            deletePosError ? (
              <button
                type="button"
                onClick={() => {
                  setPositionToDelete(null);
                  setDeletePosError(null);
                }}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Close
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isDeletingPos}
                  onClick={() => {
                    setPositionToDelete(null);
                    setDeletePosError(null);
                  }}
                  className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  disabled={isDeletingPos}
                  onClick={handleConfirmDeletePosition}
                  className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                >
                  {isDeletingPos ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin text-white" />
                      <span>Deleting Permanently...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4 text-white" />
                      <span>Delete Permanently</span>
                    </>
                  )}
                </button>
              </>
            )
          }
        >
          {deletePosError ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#F36B14]/10 border border-[#F36B14]/30 text-[#C2510A] space-y-2">
                <div className="flex items-center gap-2 font-bold text-[#C2510A] text-xs">
                  <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                  <span>Position Cannot Be Deleted</span>
                </div>
                <p className="text-xs text-[#C2510A] leading-relaxed">{deletePosError}</p>
              </div>

              <div className="bg-[#FFF1E6]/45 p-3.5 rounded-2xl border border-[#F36B14]/15 text-xs space-y-1">
                <span className="font-extrabold text-[#111111] block">{positionToDelete.title}</span>
                <p className="text-[#111111]">{positionToDelete.description || 'No description provided.'}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#F36B14]/10 border border-[#F36B14]/25 space-y-2 text-xs">
                <div className="flex items-center gap-2 text-[#C2510A] font-extrabold text-xs">
                  <AlertTriangle className="w-4 h-4 text-[#F36B14] shrink-0" />
                  <span>Confirm Permanent Deletion</span>
                </div>
                <p className="font-semibold text-[#111111] text-xs leading-relaxed">
                  WARNING: You are about to permanently delete this elective position. This action cannot be undone. Any position-related records may also be affected. Do you want to continue?
                </p>
              </div>

              <div className="bg-[#FFF1E6]/45 p-4 rounded-2xl border border-[#F36B14]/15 space-y-1.5">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-extrabold text-[#111111] text-sm">{positionToDelete.title}</span>
                  <span className="font-mono text-[10px] text-[#111111]/80">{positionToDelete.id}</span>
                </div>
                {positionToDelete.description && (
                  <p className="text-xs text-[#111111] italic">"{positionToDelete.description}"</p>
                )}
                <div className="pt-1 flex items-center gap-2 text-[11px] text-[#C2510A] tabular-nums">
                  <span>Display Order: #{positionToDelete.displayOrder || 1}</span>
                  <span>·</span>
                  <span>Permanent DB Deletion</span>
                </div>
              </div>
            </div>
          )}
        </AdminModalFrame>
      )}
      {/* View Admin Details Modal */}
      {activeViewingAdmin && (
        <AdminModalFrame
          onClose={() => setViewingAdminModal(null)}
          title="Administrator Account Profile"
          subtitle={`@${activeViewingAdmin?.username || (activeViewingAdmin?.email ? activeViewingAdmin.email.split('@')[0] : 'admin')} · ${activeViewingAdmin.id}`}
          icon={<ShieldCheck className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="lg"
          bodyClassName="p-4 sm:p-6 space-y-5 text-xs"
          footer={
            <>
              <button
                type="button"
                onClick={() => setViewingAdminModal(null)}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Close
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = activeViewingAdmin;
                  setViewingAdminModal(null);
                  openEditAdminModal(target);
                }}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                <Edit2 className="w-4 h-4 text-white" />
                <span>Edit Profile</span>
              </button>
            </>
          }
        >
          {/* Profile Header Badge */}
          <div className="flex items-center gap-4 bg-[#FFF1E6]/55 p-4 rounded-2xl border border-[#F36B14]/20">
            <div className="w-14 h-14 rounded-2xl bg-[#F36B14] text-white flex items-center justify-center font-black text-xl shadow-md shrink-0 overflow-hidden border-2 border-white">
              {activeViewingAdmin?.avatarUrl ? (
                <img
                  src={activeViewingAdmin.avatarUrl}
                  alt={activeViewingAdmin?.name || 'Admin'}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                (activeViewingAdmin?.name || 'A').charAt(0)
              )}
            </div>
            <div className="space-y-1 min-w-0">
              <h4 className="text-base font-extrabold text-[#111111] truncate">{activeViewingAdmin?.name || 'Admin'}</h4>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-[11px] text-[#C2510A] font-bold">
                  @{activeViewingAdmin?.username || (activeViewingAdmin?.email ? activeViewingAdmin.email.split('@')[0] : 'admin')}
                </span>
                <span className="text-[#111111]/40">·</span>
                <span className="font-mono text-[10px] text-[#111111]">{activeViewingAdmin.id}</span>
              </div>
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#C2510A]">
                  {activeViewingAdmin.role === 'super_admin' ? 'Super Admin' : 'Admin'}
                </span>
                <span className="text-[#111111]/35">·</span>
                <StatusBadge status={activeViewingAdmin.status === 'disabled' ? 'disabled' : 'active'} size="xs" />
              </div>
            </div>
          </div>

          {/* Profile Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="bg-[#FFF1E6]/45 p-3.5 rounded-xl border border-[#F36B14]/15 space-y-0.5">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Email Address</span>
              <span className="font-mono text-[#111111] font-bold block truncate">{activeViewingAdmin.email}</span>
            </div>

            <div className="bg-[#FFF1E6]/45 p-3.5 rounded-xl border border-[#F36B14]/15 space-y-0.5">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Phone Contact</span>
              <span className="font-mono text-[#111111] font-bold block tabular-nums">{activeViewingAdmin.phone || '+1 (555) 019-2831'}</span>
            </div>

            <div className="bg-[#FFF1E6]/45 p-3.5 rounded-xl border border-[#F36B14]/15 space-y-0.5">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Department / Office</span>
              <span className="text-[#111111] font-bold block">{activeViewingAdmin.department || 'Electoral Board'}</span>
            </div>

            <div className="bg-[#FFF1E6]/45 p-3.5 rounded-xl border border-[#F36B14]/15 space-y-0.5">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Passcode / Credentials</span>
              <span className="font-mono text-[#111111] font-bold block">{activeViewingAdmin.password || 'admin123'}</span>
            </div>

            <div className="bg-[#FFF1E6]/45 p-3.5 rounded-xl border border-[#F36B14]/15 space-y-0.5">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Registration Date</span>
              <span className="text-[#111111] font-mono block tabular-nums">
                {activeViewingAdmin.createdAt ? formatWat12hDateTime(activeViewingAdmin.createdAt, { shortMonth: true }) : '10 Jan 2026'}
              </span>
            </div>

            <div className="bg-[#FFF1E6]/45 p-3.5 rounded-xl border border-[#F36B14]/15 space-y-0.5">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Last Active Session</span>
              <span className="text-[#111111] font-mono block tabular-nums">
                {activeViewingAdmin.lastLogin ? formatWat12hDateTime(activeViewingAdmin.lastLogin, { shortMonth: true }) : 'Recently active'}
              </span>
            </div>
          </div>
        </AdminModalFrame>
      )}

      {/* Edit Admin Modal */}
      {editingAdminModal && (
        <AdminModalFrame
          onClose={() => setEditingAdminModal(null)}
          closeDisabled={isUpdatingAdmin}
          title="Edit Administrator Profile & Authorization"
          subtitle={editingAdminModal.email}
          icon={<Edit2 className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="xl"
          customBodyLayout
        >
          <form onSubmit={handleUpdateAdminSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
              {editAdminError && (
                <div className="p-3.5 rounded-xl bg-[#F36B14]/10 border border-[#F36B14]/30 text-[#C2510A] text-xs flex items-center gap-2 font-semibold">
                  <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                  <span>{editAdminError}</span>
                </div>
              )}

              {editAdminSuccess && (
                <div className="p-3.5 rounded-xl bg-[#FFF1E6]/45 border border-[#F36B14]/20 text-[#111111] text-xs flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-[#111111] shrink-0" />
                  <span>{editAdminSuccess}</span>
                </div>
              )}

              <div className="bg-[#FFF1E6]/45 p-3.5 rounded-2xl border border-[#F36B14]/15 flex flex-col sm:flex-row items-center gap-3.5">
                <div className="w-14 h-14 rounded-2xl bg-[#F36B14] text-white flex items-center justify-center font-black text-lg shrink-0 overflow-hidden border-2 border-white shadow-xs">
                  {editAdminAvatarUrl ? (
                    <img src={editAdminAvatarUrl} alt={editAdminName} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    (editAdminName.trim() || 'A').charAt(0).toUpperCase()
                  )}
                </div>
                <div className="flex-1 min-w-0 text-center sm:text-left">
                  <p className="font-bold text-[#111111] text-xs">Administrator Profile Photograph</p>
                  <p className="text-[11px] text-[#111111]/70">
                    Capture using camera or upload &amp; crop an image to update this administrator avatar.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowAspirantCameraModal({ target: 'edit-admin' })}
                    className="admin-cmd-btn admin-cmd-btn-primary text-xs px-3 py-2"
                  >
                    <Camera className="w-3.5 h-3.5 text-white" />
                    <span>Capture Photo</span>
                  </button>
                  <label className="admin-cmd-btn admin-cmd-btn-surface text-xs px-3 py-2 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>Upload &amp; Crop</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          if (typeof reader.result === 'string') {
                            setShowAspirantCameraModal({
                              target: 'edit-admin',
                              initialPhoto: reader.result,
                              initialStep: 'preview',
                              defaultMode: 'upload',
                            });
                          }
                        };
                        reader.readAsDataURL(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {editAdminAvatarUrl && (
                    <button
                      type="button"
                      onClick={() => setEditAdminAvatarUrl('')}
                      className="admin-cmd-btn admin-cmd-btn-surface text-xs px-2.5 py-2 text-[#C2510A]"
                      title="Remove profile photo"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Full Name */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={editAdminName}
                    onChange={(e) => setEditAdminName(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                {/* Email Address */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={editAdminEmail}
                    onChange={(e) => setEditAdminEmail(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                {/* Username */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Login Username</label>
                  <input
                    type="text"
                    value={editAdminUsername}
                    onChange={(e) => setEditAdminUsername(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-mono focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                {/* Password */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Passcode / Password</label>
                  <input
                    type="text"
                    value={editAdminPassword}
                    onChange={(e) => setEditAdminPassword(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-mono focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                {/* Phone */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1 flex items-center justify-between">
                    <span>Phone Number</span>
                    <span className="text-[10px] text-[#111111]/80 font-normal">+234 format</span>
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    data-phone-input="true"
                    data-keep-case="true"
                    placeholder="08012345678 or +234..."
                    value={editAdminPhone}
                    onChange={(e) => setEditAdminPhone(e.target.value)}
                    onBlur={() => {
                      if (editAdminPhone.trim()) {
                        setEditAdminPhone(formatNigerianPhone(editAdminPhone));
                      }
                    }}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                {/* Department */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Department / Office</label>
                  <input
                    type="text"
                    value={editAdminDepartment}
                    onChange={(e) => setEditAdminDepartment(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                {/* Authorization Role */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Authorization Role</label>
                  <select
                    value={editAdminRole}
                    onChange={(e) => setEditAdminRole(e.target.value as 'admin' | 'super_admin')}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-semibold focus:outline-none focus:border-[#F36B14] cursor-pointer"
                  >
                    <option value="admin">Admin</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                </div>

                {/* Account Status */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Account Status</label>
                  <select
                    value={editAdminStatus}
                    onChange={(e) => setEditAdminStatus(e.target.value as 'active' | 'disabled')}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-semibold focus:outline-none focus:border-[#F36B14] cursor-pointer"
                  >
                    <option value="active">Active (Access Granted)</option>
                    <option value="disabled">Disabled (Access Revoked)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2.5 px-4 sm:px-6 py-3.5 border-t border-[#F36B14]/15 bg-[#FFFBF7]">
              <button
                type="button"
                disabled={isUpdatingAdmin}
                onClick={() => setEditingAdminModal(null)}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={isUpdatingAdmin}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                {isUpdatingAdmin ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Saving Changes to Supabase...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-white" />
                    <span>Update Administrator Account</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* Delete Admin Confirmation Modal */}
      {deletingAdminModal && (
        <AdminModalFrame
          onClose={() => setDeletingAdminModal(null)}
          title="Delete Administrator Account"
          subtitle="Permanent authorization revocation"
          icon={<Trash2 className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="md"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <>
              <button
                type="button"
                onClick={() => setDeletingAdminModal(null)}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleDeleteAdminConfirm}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                <Trash2 className="w-4 h-4 text-white" />
                <span>Confirm Delete</span>
              </button>
            </>
          }
        >
          <div className="p-4 rounded-2xl bg-[#F36B14]/10 border border-[#F36B14]/25 space-y-2 text-xs">
            <p className="font-extrabold text-[#111111] text-sm">
              Are you sure you want to delete this administrator account? This action cannot be undone.
            </p>
            <p className="text-[#111111] leading-relaxed">
              This will permanently delete administrator account <strong className="font-bold text-[#111111]">"{deletingAdminModal?.name || 'Admin'}"</strong> (@{deletingAdminModal?.username || (deletingAdminModal?.email ? deletingAdminModal.email.split('@')[0] : 'admin')}) from the Supabase database and revoke all authorization privileges instantly.
            </p>
          </div>

          <div className="bg-[#FFF1E6]/45 p-4 rounded-2xl border border-[#F36B14]/15 space-y-1">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-extrabold text-[#111111] text-sm">{deletingAdminModal?.name || 'Admin'}</span>
              <span className="font-mono text-[10px] text-[#111111]">{deletingAdminModal?.id || ''}</span>
            </div>
            <p className="text-[#C2510A] font-mono text-[11px] font-bold">
              @{deletingAdminModal?.username || (deletingAdminModal?.email ? deletingAdminModal.email.split('@')[0] : 'admin')} · {deletingAdminModal?.email || ''}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <span className="text-[10px] font-bold text-[#111111] uppercase">Role: {deletingAdminModal.role}</span>
              <span className="text-[#111111]/40">·</span>
              <span className="text-[10px] font-bold text-[#111111] uppercase">Status: {deletingAdminModal.status || 'active'}</span>
            </div>
          </div>
        </AdminModalFrame>
      )}

      {/* View Staff Profile Modal */}
      {activeViewingStaff && (
        <AdminModalFrame
          onClose={() => setViewingStaffModal(null)}
          title="Electoral Staff Account Profile"
          subtitle={`ID: ${activeViewingStaff.staffId} · ${activeViewingStaff.role || 'Electoral Officer'}`}
          icon={<Users className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="lg"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <>
              <button
                type="button"
                onClick={() => setViewingStaffModal(null)}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const st = activeViewingStaff;
                  setViewingStaffModal(null);
                  openEditStaffModal(st);
                }}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                <Edit2 className="w-3.5 h-3.5 text-white" />
                <span>Edit Profile</span>
              </button>
            </>
          }
        >
          <div className="bg-[#FFF1E6]/55 p-4 rounded-2xl border border-[#F36B14]/20 flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#F36B14] text-white flex items-center justify-center font-extrabold text-xl shadow-md shrink-0 overflow-hidden border-2 border-white">
              {activeViewingStaff?.avatarUrl ? (
                <img
                  src={activeViewingStaff.avatarUrl}
                  alt={activeViewingStaff?.name || 'Staff'}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                (activeViewingStaff?.name || 'S').charAt(0)
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-extrabold text-[#111111] truncate">{activeViewingStaff?.name || 'Staff'}</h3>
                <StatusBadge status={activeViewingStaff?.status === 'disabled' ? 'disabled' : 'active'} size="xs" />
              </div>
              <p className="text-xs text-[#C2510A] font-mono font-semibold">
                @{activeViewingStaff?.username || (activeViewingStaff?.email ? activeViewingStaff.email.split('@')[0] : 'staff')}
              </p>
              <p className="text-[11px] text-[#111111] font-mono tabular-nums">ID: {activeViewingStaff.staffId}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/15">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Email Address</span>
              <p className="font-mono text-xs text-[#111111] font-medium truncate mt-0.5">{activeViewingStaff.email}</p>
            </div>

            <div className="bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/15">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Phone Number</span>
              <p className="font-mono text-xs text-[#111111] font-medium mt-0.5 tabular-nums">{activeViewingStaff.phone || 'N/A'}</p>
            </div>

            <div className="bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/15">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Department / Unit</span>
              <p className="text-xs text-[#111111] font-medium mt-0.5">{activeViewingStaff.department || 'Electoral Office'}</p>
            </div>

            <div className="bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/15">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Designated Role</span>
              <p className="text-xs text-[#C2510A] font-extrabold mt-0.5">{activeViewingStaff.role || 'Electoral Officer'}</p>
            </div>
          </div>

          <div className="bg-[#FFF1E6]/45 p-3.5 rounded-xl border border-[#F36B14]/15 flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#111111]">Total Voters Registered</span>
            <span className="font-mono font-extrabold text-[#111111] bg-white border border-[#F36B14]/15 px-3 py-1 rounded-lg text-xs tabular-nums">
              {activeViewingStaff.registeredCount} Voters
            </span>
          </div>
        </AdminModalFrame>
      )}

      {/* Edit Staff Account Modal */}
      {editingStaffModal && (
        <AdminModalFrame
          onClose={() => {
            setEditingStaffModal(null);
            setEditStaffError(null);
            setEditStaffSuccess(null);
          }}
          closeDisabled={isUpdatingStaff}
          title="Edit Electoral Staff Account Details"
          subtitle={`Staff ID: ${editStaffId} · ${editStaffEmail}`}
          icon={<Edit2 className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="xl"
          customBodyLayout
        >
          <form onSubmit={handleUpdateStaffSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
              {editStaffError && (
                <div className="p-3.5 rounded-xl bg-[#F36B14]/10 border border-[#F36B14]/30 text-[#C2510A] text-xs flex items-center gap-2 font-semibold">
                  <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                  <span>{editStaffError}</span>
                </div>
              )}

              {editStaffSuccess && (
                <div className="p-3.5 rounded-xl bg-[#FFF1E6]/45 border border-[#F36B14]/20 text-[#111111] text-xs flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-[#111111] shrink-0" />
                  <span>{editStaffSuccess}</span>
                </div>
              )}

              <div className="bg-[#FFF1E6]/45 p-3.5 rounded-2xl border border-[#F36B14]/15 flex flex-col sm:flex-row items-center gap-3.5">
                <div className="w-14 h-14 rounded-2xl bg-[#F36B14] text-white flex items-center justify-center font-extrabold text-lg shrink-0 overflow-hidden border-2 border-white shadow-xs">
                  {editStaffAvatarUrl ? (
                    <img src={editStaffAvatarUrl} alt={editStaffName} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    (editStaffName.trim() || 'S').charAt(0).toUpperCase()
                  )}
                </div>
                <div className="flex-1 min-w-0 text-center sm:text-left">
                  <p className="font-bold text-[#111111] text-xs">Electoral Staff Profile Photograph</p>
                  <p className="text-[11px] text-[#111111]/70">
                    Capture using camera or upload &amp; crop an official photograph for this staff member.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowAspirantCameraModal({ target: 'edit-staff' })}
                    className="admin-cmd-btn admin-cmd-btn-primary text-xs px-3 py-2"
                  >
                    <Camera className="w-3.5 h-3.5 text-white" />
                    <span>Capture Photo</span>
                  </button>
                  <label className="admin-cmd-btn admin-cmd-btn-surface text-xs px-3 py-2 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>Upload &amp; Crop</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          if (typeof reader.result === 'string') {
                            setShowAspirantCameraModal({
                              target: 'edit-staff',
                              initialPhoto: reader.result,
                              initialStep: 'preview',
                              defaultMode: 'upload',
                            });
                          }
                        };
                        reader.readAsDataURL(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {editStaffAvatarUrl && (
                    <button
                      type="button"
                      onClick={() => setEditStaffAvatarUrl('')}
                      className="admin-cmd-btn admin-cmd-btn-surface text-xs px-2.5 py-2 text-[#C2510A]"
                      title="Remove profile photo"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Staff ID */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1 flex items-center justify-between">
                    <span>Staff ID</span>
                    <span className="text-[10px] text-[#C2510A] font-bold">Read-Only</span>
                  </label>
                  <input
                    type="text"
                    required
                    readOnly
                    value={editStaffId}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-mono font-bold cursor-not-allowed select-all focus:outline-none tabular-nums"
                  />
                  <span className="text-[10px] text-[#111111]/80 block mt-0.5">Immutable staff identifier</span>
                </div>

                {/* Passcode / Password */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Passcode / Password</label>
                  <input
                    type="text"
                    value={editStaffPassword}
                    onChange={(e) => setEditStaffPassword(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-mono focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                  <span className="text-[10px] text-[#111111]/80 block mt-0.5">Synced with Staff ID</span>
                </div>

                {/* Full Name */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={editStaffName}
                    onChange={(e) => setEditStaffName(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                {/* Email Address */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={editStaffEmail}
                    onChange={(e) => setEditStaffEmail(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                {/* Username */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Username</label>
                  <input
                    type="text"
                    value={editStaffUsername}
                    onChange={(e) => setEditStaffUsername(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-mono focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                {/* Phone */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1 flex items-center justify-between">
                    <span>Phone Number</span>
                    <span className="text-[10px] text-[#111111]/80 font-normal">+234 format</span>
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    data-phone-input="true"
                    data-keep-case="true"
                    placeholder="08012345678 or +234..."
                    value={editStaffPhone}
                    onChange={(e) => setEditStaffPhone(e.target.value)}
                    onBlur={() => {
                      if (editStaffPhone.trim()) {
                        setEditStaffPhone(formatNigerianPhone(editStaffPhone));
                      }
                    }}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                {/* Department */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Department / Unit</label>
                  <input
                    type="text"
                    value={editStaffDepartment}
                    onChange={(e) => setEditStaffDepartment(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                {/* Role */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Designated Role</label>
                  <select
                    value={editStaffRole}
                    onChange={(e) => setEditStaffRole(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-semibold focus:outline-none focus:border-[#F36B14] cursor-pointer"
                  >
                    <option value="Electoral Officer">Electoral Officer</option>
                    <option value="Registration Clerk">Registration Clerk</option>
                    <option value="Verification Specialist">Verification Specialist</option>
                    <option value="Poll Worker">Poll Worker</option>
                    <option value="Electoral Staff">Electoral Staff</option>
                  </select>
                </div>

                {/* Status */}
                <div>
                  <label className="block text-[#111111] font-semibold mb-1">Account Status</label>
                  <select
                    value={editStaffStatus}
                    onChange={(e) => setEditStaffStatus(e.target.value as 'active' | 'disabled')}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-semibold focus:outline-none focus:border-[#F36B14] cursor-pointer"
                  >
                    <option value="active">Active (Access Granted)</option>
                    <option value="disabled">Disabled (Access Revoked)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2.5 px-4 sm:px-6 py-3.5 border-t border-[#F36B14]/15 bg-[#FFFBF7]">
              <button
                type="button"
                disabled={isUpdatingStaff}
                onClick={() => {
                  setEditingStaffModal(null);
                  setEditStaffError(null);
                  setEditStaffSuccess(null);
                }}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={isUpdatingStaff}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                {isUpdatingStaff ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Saving Changes...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-white" />
                    <span>Save Staff Changes</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* Delete Staff Confirmation Modal */}
      {deletingStaffModal && (
        <AdminModalFrame
          onClose={() => setDeletingStaffModal(null)}
          title="Confirm Staff Account Deletion"
          subtitle="Permanent database removal"
          icon={<Trash2 className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="md"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <>
              <button
                type="button"
                onClick={() => setDeletingStaffModal(null)}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleDeleteStaffConfirm}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                <Trash2 className="w-4 h-4 text-white" />
                <span>Confirm Delete</span>
              </button>
            </>
          }
        >
          <div className="p-4 rounded-2xl bg-[#F36B14]/10 border border-[#F36B14]/25 text-[#111111] space-y-2">
            <div className="flex items-center gap-2 font-bold text-[#C2510A] text-xs">
              <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span>Permanent Database Removal</span>
            </div>
            <p className="text-xs text-[#111111] leading-relaxed font-medium">
              Are you sure you want to permanently delete this Staff account? This action cannot be undone.
            </p>
          </div>

          <div className="bg-[#FFF1E6]/45 p-4 rounded-2xl border border-[#F36B14]/15 space-y-1">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-extrabold text-[#111111] text-sm">{deletingStaffModal?.name || 'Staff'}</span>
              <span className="font-mono text-[10px] text-[#111111]">{deletingStaffModal?.staffId || ''}</span>
            </div>
            <p className="text-[#C2510A] font-mono text-[11px] font-bold">
              @{deletingStaffModal?.username || (deletingStaffModal?.email ? deletingStaffModal.email.split('@')[0] : 'staff')} · {deletingStaffModal?.email || ''}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <span className="text-[10px] font-bold text-[#111111] uppercase">Role: {deletingStaffModal.role || 'Electoral Officer'}</span>
              <span className="text-[#111111]/40">·</span>
              <span className="text-[10px] font-bold text-[#111111] uppercase">Status: {deletingStaffModal.status || 'active'}</span>
            </div>
          </div>
        </AdminModalFrame>
      )}

      {/* Add New Staff Account Modal */}
      {showAddStaffModal && (
        <AdminModalFrame
          onClose={() => {
            setShowAddStaffModal(false);
            setAddStaffError(null);
          }}
          closeDisabled={isRegisteringStaff}
          title="Register Authorized Staff Account"
          subtitle="Electoral personnel credential issuance"
          icon={<UserPlus className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="xl"
          customBodyLayout
        >
          <form onSubmit={handleAddStaffSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
              {addStaffError && (
                <div className="p-3.5 rounded-xl bg-[#F36B14]/10 border border-[#F36B14]/30 text-[#C2510A] text-xs flex items-center gap-2 font-semibold">
                  <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                  <span>{addStaffError}</span>
                </div>
              )}

              {addStaffSuccess && (
                <div className="p-3.5 rounded-xl bg-[#FFF1E6]/45 border border-[#F36B14]/20 text-[#111111] text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#111111] shrink-0" />
                  <span className="font-semibold">{addStaffSuccess}</span>
                </div>
              )}

              <fieldset disabled={isRegisteringStaff} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Staff ID & Generator */}
                  <div className="sm:col-span-2 bg-[#FFF1E6]/45 p-3.5 rounded-2xl border border-[#F36B14]/15">
                    <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
                      <label className="block text-[#C2510A] font-bold text-xs flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[#F36B14]" />
                        <span>Official Staff ID *</span>
                        <span className="text-[10px] text-[#C2510A]/80 font-semibold">· Autogenerated · Read-Only</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => generateUniqueStaffId()}
                        className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg !py-1.5 !px-3 text-[11px]"
                        title="Generate fresh unique sequential Staff ID"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Regenerate ID</span>
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        required
                        readOnly
                        placeholder="e.g. STF-2026-0001"
                        value={staffIdInput}
                        className="w-full bg-white border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] font-mono font-black text-sm cursor-not-allowed select-all focus:outline-none tabular-nums"
                      />
                      <div className="absolute right-3 top-2.5 text-xs text-[#C2510A] font-bold flex items-center gap-1">
                        <Lock className="w-3.5 h-3.5 text-[#F36B14]" />
                        <span>Locked</span>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#111111] mt-1.5 flex items-center gap-1">
                      <span>Staff ID is strictly autogenerated by the electoral system and is read-only to prevent tampering. It also syncs automatically with the staff password.</span>
                    </p>
                  </div>

                  {/* Staff Profile Photograph */}
                  <div className="sm:col-span-2 bg-[#FFF1E6]/45 p-3.5 rounded-2xl border border-[#F36B14]/15 flex flex-col sm:flex-row items-center gap-3.5">
                    <div className="w-14 h-14 rounded-2xl bg-[#F36B14] text-white flex items-center justify-center font-extrabold text-lg shrink-0 overflow-hidden border-2 border-white shadow-xs">
                      {staffAvatarUrl ? (
                        <img src={staffAvatarUrl} alt="Staff avatar preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        (staffName.trim() || 'S').charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="flex-1 min-w-0 text-center sm:text-left">
                      <p className="font-bold text-[#111111] text-xs">Staff Profile Photograph (Optional)</p>
                      <p className="text-[11px] text-[#111111]/70">
                        Capture via any connected camera or upload &amp; crop an identification photo.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowAspirantCameraModal({ target: 'add-staff' })}
                        className="admin-cmd-btn admin-cmd-btn-primary text-xs px-3 py-2"
                      >
                        <Camera className="w-3.5 h-3.5 text-white" />
                        <span>Capture Photo</span>
                      </button>
                      <label className="admin-cmd-btn admin-cmd-btn-surface text-xs px-3 py-2 cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                        <span>Upload &amp; Crop</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onloadend = () => {
                              if (typeof reader.result === 'string') {
                                setShowAspirantCameraModal({
                                  target: 'add-staff',
                                  initialPhoto: reader.result,
                                  initialStep: 'preview',
                                  defaultMode: 'upload',
                                });
                              }
                            };
                            reader.readAsDataURL(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {staffAvatarUrl && (
                        <button
                          type="button"
                          onClick={() => setStaffAvatarUrl('')}
                          className="admin-cmd-btn admin-cmd-btn-surface text-xs px-2.5 py-2 text-[#C2510A]"
                          title="Remove profile photo"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Full Name */}
                  <div>
                    <label className="block text-[#111111] font-semibold mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Officer Sarah Jenkins"
                      value={staffName}
                      onChange={(e) => setStaffName(e.target.value)}
                      className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                    />
                  </div>

                  {/* Email Address */}
                  <div>
                    <label className="block text-[#111111] font-semibold mb-1">Email Address *</label>
                    <input
                      type="email"
                      required
                      placeholder="sarah.jenkins@elections.org"
                      value={staffEmail}
                      onChange={(e) => {
                        setStaffEmail(e.target.value);
                        if (addStaffError) setAddStaffError(null);
                      }}
                      className={`w-full rounded-xl px-3.5 py-2 transition-all focus:outline-none ${
                        addStaffError && (addStaffError.toLowerCase().includes('email') || addStaffError.toLowerCase().includes('registered'))
                          ? 'border-2 border-[#F36B14] ring-2 ring-[#F36B14]/25 bg-[#F36B14]/10 text-[#C2510A] font-semibold focus:border-[#F36B14]'
                          : 'bg-[#FFF1E6]/45 border border-[#F36B14]/15 text-[#111111] focus:border-[#F36B14] focus:bg-white'
                      }`}
                    />
                    {addStaffError && (addStaffError.toLowerCase().includes('email') || addStaffError.toLowerCase().includes('registered')) && (
                      <p className="text-[11px] text-[#C2510A] font-semibold mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#F36B14]" />
                        <span>{addStaffError}</span>
                      </p>
                    )}
                  </div>

                  {/* Username */}
                  <div>
                    <label className="block text-[#111111] font-semibold mb-1">Username</label>
                    <input
                      type="text"
                      placeholder="sarahj"
                      value={staffUsername}
                      onChange={(e) => setStaffUsername(e.target.value)}
                      className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-mono focus:outline-none focus:border-[#F36B14] focus:bg-white"
                    />
                  </div>

                  {/* Passcode / Password (Read-Only, Bound to Staff ID) */}
                  <div>
                    <label className="block text-[#111111] font-semibold mb-1 flex items-center justify-between">
                      <span>Staff Password</span>
                      <span className="text-[10px] text-[#C2510A] font-bold">Auto-synced (Read-Only)</span>
                    </label>
                    <input
                      type="text"
                      readOnly
                      placeholder="Auto-generated from Staff ID"
                      value={staffPassword || staffIdInput}
                      className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-mono font-bold cursor-not-allowed select-all tabular-nums"
                    />
                    <p className="text-[10px] text-[#111111]/80 mt-0.5">Password is locked to match Staff ID</p>
                  </div>

                  {/* Phone */}
                  <div>
                    <label className="block text-[#111111] font-semibold mb-1 flex items-center justify-between">
                      <span>Phone Number</span>
                      <span className="text-[10px] text-[#111111]/80 font-normal">+234 format</span>
                    </label>
                    <input
                      type="tel"
                      name="phone"
                      data-phone-input="true"
                      data-keep-case="true"
                      placeholder="08012345678 or +234..."
                      value={staffPhone}
                      onChange={(e) => setStaffPhone(e.target.value)}
                      onBlur={() => {
                        if (staffPhone.trim()) {
                          setStaffPhone(formatNigerianPhone(staffPhone));
                        }
                      }}
                      className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                    />
                  </div>

                  {/* Department */}
                  <div>
                    <label className="block text-[#111111] font-semibold mb-1">Department / Unit</label>
                    <input
                      type="text"
                      placeholder="Electoral Verification Unit"
                      value={staffDept}
                      onChange={(e) => setStaffDept(e.target.value)}
                      className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                    />
                  </div>

                  {/* Role */}
                  <div>
                    <label className="block text-[#111111] font-semibold mb-1">Designated Role</label>
                    <select
                      value={staffRole}
                      onChange={(e) => setStaffRole(e.target.value)}
                      className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-semibold focus:outline-none focus:border-[#F36B14] cursor-pointer"
                    >
                      <option value="Electoral Officer">Electoral Officer</option>
                      <option value="Registration Clerk">Registration Clerk</option>
                      <option value="Verification Specialist">Verification Specialist</option>
                      <option value="Poll Worker">Poll Worker</option>
                      <option value="Electoral Staff">Electoral Staff</option>
                    </select>
                  </div>

                  {/* Status */}
                  <div>
                    <label className="block text-[#111111] font-semibold mb-1">Account Status</label>
                    <select
                      value={staffStatus}
                      onChange={(e) => setStaffStatus(e.target.value as 'active' | 'disabled')}
                      className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2 text-[#111111] font-semibold focus:outline-none focus:border-[#F36B14] cursor-pointer"
                    >
                      <option value="active">Active (Access Granted)</option>
                      <option value="disabled">Disabled (Access Revoked)</option>
                    </select>
                  </div>
                </div>
              </fieldset>
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2.5 px-4 sm:px-6 py-3.5 border-t border-[#F36B14]/15 bg-[#FFFBF7]">
              <button
                type="button"
                disabled={isRegisteringStaff}
                onClick={() => {
                  setShowAddStaffModal(false);
                  setAddStaffError(null);
                  setAddStaffSuccess(null);
                }}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={isRegisteringStaff}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                {isRegisteringStaff ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Saving to Staff Collection & Refreshing...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-white" />
                    <span>Register Staff Account</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* RESET SETTINGS CONFIRMATION MODAL */}
      {showResetConfirmModal && (
        <AdminModalFrame
          onClose={() => setShowResetConfirmModal(false)}
          closeDisabled={isResettingSettings}
          title="Reset System Settings?"
          subtitle="Restore factory electoral configuration"
          icon={<RotateCcw className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="md"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowResetConfirmModal(false)}
                disabled={isResettingSettings}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmResetSettings}
                disabled={isResettingSettings}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                {isResettingSettings ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-white" />
                ) : (
                  <RotateCcw className="w-4 h-4 text-white" />
                )}
                <span>Confirm Reset Settings</span>
              </button>
            </>
          }
        >
          <p className="text-xs text-[#C2510A] leading-relaxed font-semibold">
            Are you sure you want to reset the system settings? This action will replace the current configuration.
          </p>

          <div className="p-3.5 rounded-xl bg-[#FFF1E6]/45 border border-[#F36B14]/15 text-[11px] text-[#111111] font-semibold space-y-1.5">
            <p>• Election Title, Description, Schedule Windows, Security Rules, and Public Results Visibility will be restored to factory default values.</p>
            <p>• All active sessions across the system will be synchronized immediately.</p>
          </div>
        </AdminModalFrame>
      )}

      {/* CREATE / START NEW ELECTION MODAL (SINGLE ELECTION, BLANK INITIAL SCHEDULES) */}
      {showCreateElectionModal && (
        <AdminModalFrame
          onClose={() => setShowCreateElectionModal(false)}
          closeDisabled={isCreatingElection}
          title="Start New Election"
          subtitle="Configure new single election details — date & time fields are blank and may be configured later"
          icon={<Plus className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="2xl"
          customBodyLayout
        >
          <form onSubmit={handleCreateElectionSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
              {settingsError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{settingsError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-[#111111]">Election Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 2026 Executive Council Election"
                    value={newElecTitle}
                    onChange={(e) => setNewElecTitle(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-[#111111]">Institution / Organization *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. National Electoral Body"
                    value={newElecOrg}
                    onChange={(e) => setNewElecOrg(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-[#111111]">Election Type</label>
                <input
                  type="text"
                  placeholder="e.g. Executive Council / Delegate Congress / Alumni Association"
                  value={newElecType}
                  onChange={(e) => setNewElecType(e.target.value)}
                  className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-[#111111]">Election Description</label>
                <textarea
                  rows={2}
                  placeholder="Overview of election goals and policies..."
                  value={newElecDesc}
                  onChange={(e) => setNewElecDesc(e.target.value)}
                  className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                />
              </div>

              {newElecVotingAuthMode !== 'scratch_card_only' && (
                <div className="p-3.5 rounded-xl bg-[#FFF1E6]/35 border border-[#F36B14]/15 space-y-3">
                  <div>
                    <span className="font-extrabold text-[#C2510A] text-xs uppercase tracking-wider block">
                      Voter Registration Schedule (Optional · 12-Hour Africa/Lagos · WAT)
                    </span>
                    <span className="text-[11px] text-[#5B6783]">
                      Leave blank to create with Schedule Not Configured; voter registration remains closed until set in Election Management.
                    </span>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <WatDateTimePicker
                      label="Registration Opening"
                      optionalHint="Optional · Configure later"
                      value={newElecRegStartDate}
                      onChange={(val) => setNewElecRegStartDate(val)}
                      defaultHour12={8}
                      defaultMinute={0}
                      defaultPeriod="AM"
                    />
                    <WatDateTimePicker
                      label="Registration Closing"
                      optionalHint="Optional · Configure later"
                      value={newElecRegEndDate}
                      onChange={(val) => setNewElecRegEndDate(val)}
                      defaultHour12={11}
                      defaultMinute={59}
                      defaultPeriod="PM"
                    />
                  </div>
                </div>
              )}

              <div className="p-3 rounded-xl bg-white border border-[#E2E8F5] flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <span className="font-extrabold text-[#101B38] block">Candidate Registration Schedule</span>
                  <span className="text-[11px] text-[#5B6783]">Preserves existing position-linked aspirant nomination rules without time-gate conflict.</span>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-[#FFF2E5] text-[#C2510A] font-bold text-[10px] uppercase">Preserved</span>
              </div>

              <div className="p-3.5 rounded-xl bg-[#FFF1E6]/35 border border-[#F36B14]/15 space-y-3">
                <div>
                  <span className="font-extrabold text-[#C2510A] text-xs uppercase tracking-wider block">
                    Voting Schedule (Optional · 12-Hour Africa/Lagos · WAT)
                  </span>
                  <span className="text-[11px] text-[#5B6783]">
                    Leave blank to keep polls closed (Schedule Not Configured) until dates are set in Election Management.
                  </span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <WatDateTimePicker
                    label="Voting Opening Date & Time"
                    optionalHint="Optional · Configure later"
                    value={newElecStartDate}
                    onChange={(val) => setNewElecStartDate(val)}
                    defaultHour12={8}
                    defaultMinute={0}
                    defaultPeriod="AM"
                  />
                  <WatDateTimePicker
                    label="Voting Closing Date & Time"
                    optionalHint="Optional · Configure later"
                    value={newElecEndDate}
                    onChange={(val) => setNewElecEndDate(val)}
                    defaultHour12={5}
                    defaultMinute={0}
                    defaultPeriod="PM"
                  />
                </div>
                {(() => {
                  const createVal = validateElectionScheduleClient({
                    startDate: newElecStartDate,
                    endDate: newElecEndDate,
                    voterRegistrationStartDate:
                      newElecVotingAuthMode === 'scratch_card_only' ? '' : newElecRegStartDate,
                    voterRegistrationEndDate:
                      newElecVotingAuthMode === 'scratch_card_only' ? '' : newElecRegEndDate,
                    votingAuthMode: newElecVotingAuthMode,
                  });
                  if (!createVal.valid && createVal.error) {
                    return (
                      <p className="text-xs font-bold text-[#DC2626] flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{createVal.error}</span>
                      </p>
                    );
                  }
                  return null;
                })()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-[#111111]">Initial Election Status</label>
                  <select
                    value={newElecStatus}
                    onChange={(e) => setNewElecStatus(e.target.value as any)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] font-bold cursor-pointer"
                  >
                    <option value="upcoming">Upcoming (Follow Configured Schedule)</option>
                    <option value="draft">Draft / Schedule Not Configured</option>
                    <option value="active">Active (Once Schedule Is Set)</option>
                    <option value="paused">Paused</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-[#111111]">Theme Accent Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={newElecTheme}
                      onChange={(e) => setNewElecTheme(e.target.value)}
                      className="w-10 h-10 rounded-xl border border-[#F36B14]/15 cursor-pointer p-1 bg-white"
                    />
                    <input
                      type="text"
                      value={newElecTheme}
                      onChange={(e) => setNewElecTheme(e.target.value)}
                      className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3 py-2.5 text-[#111111] font-mono focus:outline-none focus:border-[#F36B14] focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Biometric Security Option in Create Election */}
              <div className="p-3.5 rounded-xl bg-[#FFF1E6]/45 border border-[#F36B14]/15">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newElecRequireBiometric}
                    onChange={(e) => setNewElecRequireBiometric(e.target.checked)}
                    className="w-4 h-4 mt-0.5 text-[#111111] rounded border-[#F36B14]/15 focus:ring-[#F36B14] cursor-pointer accent-[#F36B14]"
                  />
                  <div>
                    <span className="font-extrabold text-[#111111] text-xs block">Mandate Biometric Verification for this Election</span>
                    <span className="text-[11px] text-[#111111] leading-relaxed font-medium block mt-0.5">
                      Enforce fingerprint touch ID or facial recognition verification prior to ballot submission to eliminate voter impersonation.
                    </span>
                  </div>
                </label>
              </div>

              {/* Voting Authentication Mode in Create Election */}
              <div className="p-4 rounded-xl bg-[#FFF1E6]/45 border border-[#F36B14]/15 space-y-2.5">
                <label className="font-extrabold text-[#111111] text-xs uppercase tracking-wider block">
                  SELECT ELECTION VOTING METHOD *
                </label>
                <div className="grid grid-cols-1 gap-2.5">
                  {VOTING_MODE_OPTIONS.map((opt) => {
                    const isSelected = newElecVotingAuthMode === opt.mode;
                    const IconComp =
                      opt.mode === 'registered_voters'
                        ? UserCheck
                        : opt.mode === 'scratch_card_phone'
                        ? Phone
                        : Ticket;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => setNewElecVotingAuthMode(opt.mode)}
                        className={`admin-cmd-btn !justify-start !text-left !p-3 ${
                          isSelected
                            ? 'admin-cmd-btn-soft ring-2 ring-[#F36B14]/25'
                            : 'admin-cmd-btn-surface'
                        }`}
                      >
                        <IconComp className="w-4 h-4 text-[#F36B14] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-black text-[#111111]">
                            {opt.optionLabel}: {opt.title}
                          </div>
                          <div className="text-[10px] text-[#C2510A] font-medium">
                            {opt.voterAuthSummary}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <WorkflowPreviewCard votingAuthMode={newElecVotingAuthMode} />
              </div>

              {/* Registration Process in Create Election */}
              <div className="p-4 rounded-xl bg-[#FFF1E6]/45 border border-[#F36B14]/15 space-y-2.5">
                <label className="font-extrabold text-[#111111] text-xs uppercase tracking-wider block">
                  Voter Registration Process
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setNewElecVoterRegProcess('with_biometrics')}
                    className={`admin-cmd-btn !justify-start !text-left !p-3 ${
                      newElecVoterRegProcess === 'with_biometrics'
                        ? 'admin-cmd-btn-soft ring-2 ring-[#F36B14]/25'
                        : 'admin-cmd-btn-surface'
                    }`}
                  >
                    <Fingerprint className="w-4 h-4 text-[#F36B14] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-black text-[#111111]">Register Voter with Biometrics</div>
                      <div className="text-[10px] text-[#C2510A] font-medium">Face + Fingerprint Enrollment</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewElecVoterRegProcess('without_biometrics')}
                    className={`admin-cmd-btn !justify-start !text-left !p-3 ${
                      newElecVoterRegProcess === 'without_biometrics'
                        ? 'admin-cmd-btn-soft ring-2 ring-[#F36B14]/25'
                        : 'admin-cmd-btn-surface'
                    }`}
                  >
                    <UserCheck className="w-4 h-4 text-[#F36B14] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-black text-[#111111]">Register Voters without Biometrics</div>
                      <div className="text-[10px] text-[#C2510A] font-medium">Standard Demographics & Voting Access Code</div>
                    </div>
                  </button>
                </div>
              </div>
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2.5 px-4 sm:px-6 py-3.5 border-t border-[#F36B14]/15 bg-[#FFFBF7]">
              <button
                type="button"
                onClick={() => setShowCreateElectionModal(false)}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreatingElection}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                {isCreatingElection ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Starting Election...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-white" />
                    <span>Start New Election</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* SINGLE ELECTION RULE NOTICE MODAL */}
      {showSingleElectionRuleModal && (
        <AdminModalFrame
          onClose={() => setShowSingleElectionRuleModal(false)}
          title="Single Active Election Rule"
          subtitle="Only one election may exist at a time in G-VOX"
          icon={<AlertCircle className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="lg"
          bodyClassName="p-5 space-y-4 text-xs"
          footer={
            <div className="w-full flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowSingleElectionRuleModal(false)}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSingleElectionRuleModal(false);
                  setIsBackupModalOpen(true);
                }}
                className="admin-cmd-btn admin-cmd-btn-soft text-xs gap-1.5"
              >
                <Database className="w-4 h-4" />
                <span>Backup Election First</span>
              </button>
              {isSuperAdminAccount && (
                <button
                  type="button"
                  onClick={() => {
                    setShowSingleElectionRuleModal(false);
                    setActiveSubTab('election_management');
                    openDeleteElectionWorkflow(election);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete Current Election</span>
                </button>
              )}
            </div>
          }
        >
          <div className="p-4 rounded-xl bg-[#FFF9F4] border border-[#FF6900]/30 space-y-2">
            <p className="font-extrabold text-sm text-[#101B38]">
              An election is already configured: &ldquo;{election?.title}&rdquo;
            </p>
            <p className="text-[#5B6783] leading-relaxed">
              G-VOX strictly allows only <strong>one election record</strong> at a time. Two elections cannot coexist simultaneously.
            </p>
            <p className="text-[#101B38] font-semibold leading-relaxed">
              To create a new election, please permanently delete the existing election (in Election Management) or use Backup &amp; Cycle Reset after downloading an archive.
            </p>
          </div>
        </AdminModalFrame>
      )}

      {/* COMPLETE ELECTION DELETION CONFIRMATION MODAL (SUPER ADMIN ONLY) */}
      {showDeleteElectionModal && electionToDelete && (
        <AdminModalFrame
          onClose={() => {
            if (!isDeletingElection) {
              setShowDeleteElectionModal(false);
              setElectionToDelete(null);
            }
          }}
          closeDisabled={isDeletingElection}
          title="ELECTION DELETION WARNING"
          subtitle="Super Admin Security Clearance · Complete Election & Database Reset"
          icon={<AlertTriangle className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="2xl"
          customBodyLayout
        >
          <form onSubmit={handleConfirmDeleteElection} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
              {deleteModalError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-bold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{deleteModalError}</span>
                </div>
              )}

              {/* Control 1: Exact Warning Message */}
              <div className="p-4 rounded-2xl bg-red-50 border-2 border-red-200 text-red-950 space-y-2">
                <div className="flex items-center gap-2 font-black text-sm text-red-700 uppercase tracking-wide">
                  <ShieldAlert className="w-5 h-5 shrink-0" />
                  <span>ELECTION DELETION WARNING</span>
                </div>
                <p className="text-xs leading-relaxed font-semibold text-red-900">
                  You are about to permanently delete this election and all operational information associated with it, including registered voters, candidates, voting records, results, voter codes, scratch cards and other election-related information. Your administrator login accounts will not be affected. This operation cannot be reversed unless a backup is available.
                </p>
              </div>

              {/* Impact Preview */}
              <div className="p-4 rounded-xl bg-[#F8FAFD] border border-[#E2E8F5] space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-extrabold text-[#101B38]">
                    Target Election: <span className="text-[#F45100]">{electionToDelete.title}</span>
                  </span>
                  {isLoadingDeletePreview ? (
                    <span className="inline-flex items-center gap-1.5 text-[#5B6783] font-semibold">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Calculating affected records...</span>
                    </span>
                  ) : deletePreviewData ? (
                    <span className="font-mono font-bold text-[#101B38] tabular-nums">
                      {deletePreviewData.totalRecordsToDelete.toLocaleString()} records across {deletePreviewData.affectedTableCount} tables · {deletePreviewData.adminsPreservedCount} Admins preserved
                    </span>
                  ) : null}
                </div>
                {deletePreviewData && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto pr-1">
                    {deletePreviewData.affectedTables.map((tbl) => (
                      <div key={tbl.tableName} className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E2E8F5] flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-[#101B38] truncate">{tbl.tableName}</span>
                        <span className="font-mono text-[11px] font-bold text-red-600 tabular-nums">{tbl.recordCount}</span>
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-[#15803D] font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>An automatic recoverable pre-deletion backup is saved before any record is deleted.</span>
                </p>
              </div>

              {/* Control 2: Confirmation Checkbox */}
              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#FFF9F4] border border-[#FF6900]/25 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={deleteConfirmChecked}
                  onChange={(e) => {
                    setDeleteConfirmChecked(e.target.checked);
                    setDeleteModalError(null);
                  }}
                  className="mt-0.5 w-4 h-4 rounded accent-red-600 cursor-pointer"
                />
                <span className="font-bold text-[#101B38] leading-snug">
                  I confirm that I have reviewed the warning and understand that this election and all associated operational data will be permanently deleted while administrator accounts remain intact.
                </span>
              </label>

              {/* Control 3: Exact Election Name Confirmation */}
              <div className="space-y-1.5">
                <label className="block font-bold text-[#101B38]">
                  Type the exact election title to confirm:{' '}
                  <span className="font-mono text-[#F45100] bg-[#FFF2E5] px-1.5 py-0.5 rounded select-all">
                    {electionToDelete.title}
                  </span>
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  placeholder={electionToDelete.title}
                  value={deleteConfirmTitle}
                  onChange={(e) => {
                    setDeleteConfirmTitle(e.target.value);
                    setDeleteModalError(null);
                  }}
                  className={`w-full bg-white border rounded-xl px-3.5 py-2.5 text-[#101B38] font-semibold focus:outline-none ${
                    deleteConfirmTitle.trim() === (electionToDelete.title || '').trim()
                      ? 'border-emerald-500 ring-2 ring-emerald-500/15'
                      : 'border-[#E2E8F5] focus:border-[#FF6900]'
                  }`}
                />
              </div>

              {/* Control 4: Super Admin Password with Eye Toggle (verified strictly on backend) */}
              <div className="space-y-1.5">
                <label className="block font-bold text-[#101B38]">
                  Enter Your Current Super Admin Password *
                </label>
                <div className="relative">
                  <input
                    type={showDeletePassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter Super Admin password"
                    value={deletePassword}
                    onChange={(e) => {
                      setDeletePassword(e.target.value);
                      setDeleteModalError(null);
                    }}
                    className="w-full bg-white border border-[#E2E8F5] focus:border-[#FF6900] rounded-xl pl-3.5 pr-10 py-2.5 text-[#101B38] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDeletePassword((prev) => !prev)}
                    aria-label={showDeletePassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5B6783] hover:text-[#101B38] cursor-pointer"
                  >
                    {showDeletePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Control 5: Footer with Final DELETE ELECTION Button */}
            <div className="shrink-0 flex items-center justify-end gap-2.5 px-4 sm:px-6 py-3.5 border-t border-[#E2E8F5] bg-[#F8FAFD]">
              <button
                type="button"
                disabled={isDeletingElection}
                onClick={() => {
                  setShowDeleteElectionModal(false);
                  setElectionToDelete(null);
                }}
                className="px-4 py-2.5 rounded-xl border border-[#E2E8F5] bg-white hover:bg-[#F1F5FA] text-[#5B6783] font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  isDeletingElection ||
                  !deleteConfirmChecked ||
                  deleteConfirmTitle.trim() !== (electionToDelete.title || '').trim() ||
                  !deletePassword.trim()
                }
                className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs inline-flex items-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {isDeletingElection ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Deleting Election &amp; Resetting Database...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4 text-white" />
                    <span>DELETE ELECTION</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* CERTIFICATE SIGNATORY MODAL (FORM WITH FIELD C) */}
      {signatoryPromptWinnerCert && (
        <CertificateSignatoryModal
          winner={signatoryPromptWinnerCert}
          initialChiefReturningOfficer={customChiefReturningOfficer}
          onProceed={(chiefOfficer) => {
            setCustomChiefReturningOfficer(chiefOfficer);
            setSelectedWinnerCert(signatoryPromptWinnerCert);
            setSignatoryPromptWinnerCert(null);
          }}
          onClose={() => setSignatoryPromptWinnerCert(null)}
        />
      )}

      {/* WINNER RETURN CERTIFICATE MODAL WITH A4 PDF DOWNLOAD */}
      {selectedWinnerCert && (
        <WinnerCertificateModal
          winner={selectedWinnerCert}
          chiefReturningOfficer={customChiefReturningOfficer}
          onClose={() => setSelectedWinnerCert(null)}
        />
      )}

      {/* REUSABLE UNIVERSAL CAMERA & CROP STUDIO FOR ASPIRANTS, STAFF & ADMINS */}
      {showAspirantCameraModal && (() => {
        const target = showAspirantCameraModal.target;
        const isAdminTarget = target === 'add-admin' || target === 'edit-admin';
        const isStaffTarget = target === 'add-staff' || target === 'edit-staff';
        const isProfileAvatar = isAdminTarget || isStaffTarget;
        const modalTitle = isAdminTarget
          ? 'Administrator Profile Photo Capture'
          : isStaffTarget
          ? 'Electoral Staff Profile Photo Capture'
          : 'Aspirant Official Photo Registration';
        const registrantLabel =
          target === 'add'
            ? candName.trim() || 'Aspirant'
            : target === 'edit'
            ? editCandName.trim() || 'Aspirant'
            : target === 'add-admin'
            ? adminName.trim() || 'Administrator'
            : target === 'edit-admin'
            ? editAdminName.trim() || 'Administrator'
            : target === 'add-staff'
            ? staffName.trim() || 'Staff Member'
            : editStaffName.trim() || 'Staff Member';

        const closeStudio = () => {
          stopAllGlobalMediaStreams();
          setShowAspirantCameraModal(null);
        };

        return (
          <AdminModalFrame
            zIndexClass="z-[75]"
            onClose={closeStudio}
            title={modalTitle}
            subtitle="Universal Camera Detection · External USB · Mobile Switch · Upload & Crop"
            icon={<Camera className="w-5 h-5" />}
            headerTone="orange"
            defaultSize="3xl"
            mobileFullScreen
            bodyClassName="p-0"
          >
            <ProfessionalCameraCapture
              registrantName={registrantLabel}
              registrantType={isAdminTarget ? 'admin' : isStaffTarget ? 'staff' : 'aspirant'}
              aspectRatio={isProfileAvatar ? '1/1' : '3/4'}
              defaultMode={showAspirantCameraModal.defaultMode}
              initialPhotoUrl={showAspirantCameraModal.initialPhoto}
              initialStep={showAspirantCameraModal.initialStep}
              hideHeader
              onCapture={(capturedPhotoUrl) => {
                if (target === 'add') setCandPhoto(capturedPhotoUrl);
                else if (target === 'edit') setEditCandPhoto(capturedPhotoUrl);
                else if (target === 'add-admin') setAdminAvatarUrl(capturedPhotoUrl);
                else if (target === 'edit-admin') setEditAdminAvatarUrl(capturedPhotoUrl);
                else if (target === 'add-staff') setStaffAvatarUrl(capturedPhotoUrl);
                else if (target === 'edit-staff') setEditStaffAvatarUrl(capturedPhotoUrl);
                closeStudio();
              }}
              onCancel={closeStudio}
            />
          </AdminModalFrame>
        );
      })()}

      {/* RESULT SHEET SIGNATORY MODAL (FORM WITH FIELD A & FIELD B) */}
      {signatoryPromptPosition && (
        <ResultSheetSignatoryModal
          position={signatoryPromptPosition}
          initialChiefReturningOfficer={customChiefReturningOfficer}
          initialElectoralSecretary={customElectoralSecretary}
          onProceed={(chiefOfficer, secretary) => {
            setCustomChiefReturningOfficer(chiefOfficer);
            setCustomElectoralSecretary(secretary);
            setSelectedResultSheetPosition(signatoryPromptPosition);
            setSignatoryPromptPosition(null);
          }}
          onClose={() => setSignatoryPromptPosition(null)}
        />
      )}

      {/* POSITION RESULT SHEET MODAL (A4 PORTRAIT PDF WITH DYNAMIC SIGNATORIES) */}
      {selectedResultSheetPosition && (
        <PositionResultSheetModal
          position={selectedResultSheetPosition}
          candidates={candidates}
          election={election}
          systemStats={systemStats}
          chiefReturningOfficer={customChiefReturningOfficer}
          electoralSecretary={customElectoralSecretary}
          onClose={() => setSelectedResultSheetPosition(null)}
          onIssueCertificate={(certData) => {
            setSignatoryPromptWinnerCert(certData);
          }}
        />
      )}
      {/* CANDIDATES REGISTER MODAL (A4 PORTRAIT PDF) */}
      {showCandidatesRegisterModal && (
        <CandidatesRegisterModal
          candidates={candidates}
          positions={positions}
          election={election}
          onClose={() => setShowCandidatesRegisterModal(false)}
        />
      )}

      {/* BACK UP ELECTION MODAL (PASSWORD AUTH & TWO BUTTONS) */}
      {isBackupModalOpen && (
        <BackupElectionModal
          election={election}
          positions={positions}
          candidates={candidates}
          voters={voters}
          staffList={staffList}
          admins={admins}
          auditLogs={auditLogs}
          votes={votes}
          checkouts={checkouts}
          authSession={authSession}
          loginAdmin={loginAdmin}
          startNewElection={startNewElection}
          selectedVotingAuthMode={stagedCycleVotingAuthMode || normalizeCanonicalVotingMode(votingAuthMode)}
          onSyncVotingAuthMode={handleSyncVotingMethodFromCycleModal}
          onClose={() => setIsBackupModalOpen(false)}
        />
      )}

      {/* ADMIN BIOMETRIC VOTER REGISTRATION MODAL */}
      {showAdminVoterRegisterModal && (
        <VoterRegistrationModal
          onClose={() => setShowAdminVoterRegisterModal(false)}
        />
      )}

      {/* CLEAR ALL AUDIT LOGS CONFIRMATION MODAL */}
      {showClearLogsModal && (
        <AdminModalFrame
          onClose={() => !isClearingLogs && setShowClearLogsModal(false)}
          closeDisabled={isClearingLogs}
          title="Clear Real-Time Audit Trail Logs"
          subtitle="Permanent & irreversible deletion"
          icon={<AlertTriangle className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="lg"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowClearLogsModal(false)}
                disabled={isClearingLogs}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearAllLogs}
                disabled={isClearingLogs}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                {isClearingLogs ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Clearing Audit Logs...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4 text-white" />
                    <span>Clear All Logs</span>
                  </>
                )}
              </button>
            </>
          }
        >
          <div className="bg-[#F36B14]/10 border border-[#F36B14]/30 rounded-2xl p-4 text-[#C2510A] space-y-2">
            <p className="text-sm font-black text-[#C2510A] leading-relaxed">
              WARNING: You are about to permanently delete ALL audit log records from the system. This action cannot be undone. Do you want to continue?
            </p>
            <div className="text-[11px] text-[#C2510A] space-y-1 font-medium pt-1 tabular-nums">
              <p>• Database Table: <span className="font-mono font-bold bg-white px-1.5 py-0.5 rounded border border-[#F36B14]/30 text-[#111111]">audit_logs</span></p>
              <p>• Total Records to Purge: <span className="font-bold text-[#111111]">{auditLogs.length}</span></p>
              <p>• Operation: Hard permanent deletion across database and all connected client sessions.</p>
            </div>
          </div>
        </AdminModalFrame>
      )}

      {/* SUPER ADMIN PRE-VOTE VOTING METHOD OVERRIDE MODAL */}
      {showOverrideModeModal && (
        <AdminModalFrame
          onClose={() => !isOverridingMode && setShowOverrideModeModal(false)}
          closeDisabled={isOverridingMode}
          title="Super Admin Pre-Vote Voting Method Override"
          subtitle="Permitted strictly before any ballot or receipt is recorded"
          icon={<ShieldCheck className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="lg"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
        >
          <form onSubmit={handleConfirmSuperAdminOverride} className="space-y-4">
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-medium leading-relaxed">
              This action updates <strong className="font-bold">{targetElectionRecord?.title}</strong> and logs a permanent Super Admin audit entry. Override is automatically rejected if any votes or checkouts exist.
            </div>
            <div className="space-y-2">
              <label className="font-bold text-[#111111] block">New Voting Method</label>
              <div className="grid grid-cols-1 gap-2">
                {VOTING_MODE_OPTIONS.map((opt) => (
                  <label
                    key={opt.mode}
                    className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 ${
                      overrideTargetMode === opt.mode
                        ? 'bg-[#FFF1E6]/80 border-[#F36B14]'
                        : 'bg-white border-[#111111]/15'
                    }`}
                  >
                    <input
                      type="radio"
                      name="overrideTargetMode"
                      checked={overrideTargetMode === opt.mode}
                      onChange={() => setOverrideTargetMode(opt.mode)}
                      className="mt-0.5 accent-[#F36B14]"
                    />
                    <div>
                      <div className="font-extrabold text-[#111111]">
                        {opt.optionLabel}: {opt.title}
                      </div>
                      <div className="text-[11px] text-[#111111]/70">{opt.voterAuthSummary}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="font-bold text-[#111111] block">
                Mandatory Audit Reason <span className="text-[#F36B14]">*</span>
              </label>
              <textarea
                rows={2}
                required
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="State why the election voting method is being overridden prior to voting..."
                className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2 text-[#111111] focus:outline-none focus:border-[#F36B14]"
              />
            </div>
            {overrideError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{overrideError}</span>
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isOverridingMode}
                onClick={() => setShowOverrideModeModal(false)}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isOverridingMode}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                {isOverridingMode ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                    <span>Applying Override...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-white" />
                    <span>Confirm Override</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* VOTING METHOD SWITCH CONFIRMATION MODAL (PRESERVES ALL EXISTING RECORDS) */}
      {pendingSwitchMode && (
        <AdminModalFrame
          onClose={() => setPendingSwitchMode(null)}
          title="Confirm Election Voting Method Change"
          subtitle="Exclusive registration workflows switch automatically without deleting existing records"
          icon={<AlertTriangle className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="lg"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <div className="w-full flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingSwitchMode(null)}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const chosen = pendingSwitchMode;
                  const chosenMeta = getVotingModeMeta(chosen);
                  setPendingSwitchMode(null);
                  setVotingAuthMode(chosen);
                  setNewElecVotingAuthMode(normalizeCanonicalVotingMode(chosen));
                  setStagedCycleVotingAuthMode(null);
                  handleSaveSingleSetting(
                    'votingAuthMode',
                    'Voting Authentication Method',
                    { votingAuthMode: chosen },
                    `Voting method updated to ${chosenMeta.optionLabel}: ${chosenMeta.title}.`
                  );
                }}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                <ShieldCheck className="w-4 h-4 text-white" />
                <span>Confirm Voting Method Change</span>
              </button>
            </div>
          }
        >
          {(() => {
            const prevWf = getExclusiveRegistrationWorkflowConfig(votingAuthMode);
            const nextWf = getExclusiveRegistrationWorkflowConfig(pendingSwitchMode);
            return (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1.5">
                  <p className="font-extrabold">
                    Switching from {prevWf.selectedTitle} to {nextWf.selectedTitle}
                  </p>
                  <p className="leading-relaxed">
                    Changing the voting method immediately activates <strong>{nextWf.activeWorkflowTitle}</strong> and deactivates all registration forms, buttons, and submission endpoints belonging to the other two voting methods.
                  </p>
                  <p className="font-bold text-emerald-800 pt-0.5">
                    Safe Preservation Guarantee: Existing voters, candidates, scratch cards, delegate submissions, and historical elections will NOT be deleted.
                  </p>
                </div>

                <WorkflowPreviewCard votingAuthMode={pendingSwitchMode} />
              </div>
            );
          })()}
        </AdminModalFrame>
      )}

      {/* LIVE ELECTION SITUATION ROOM: PASSWORD REAUTHENTICATION MODAL */}
      <SituationRoomAuthModal
        isOpen={isSituationRoomAuthOpen}
        onClose={() => {
          setIsSituationRoomAuthOpen(false);
          setSituationRoomReauthReason(null);
        }}
        onVerified={(verifiedSession) => {
          setIsSituationRoomAuthOpen(false);
          setSituationRoomReauthReason(null);
          setSituationRoomSession(verifiedSession);
        }}
        authToken={authSession.token || ''}
        adminName={currentAdminUser?.name || 'System Administrator'}
        adminEmail={currentAdminUser?.email || ''}
        adminRoleLabel={
          String(currentAdminUser?.role || '').toLowerCase() === 'super_admin'
            ? 'Super Admin'
            : 'Administrator'
        }
        election={election}
        reauthReason={situationRoomReauthReason}
      />

      {/* FULL-SCREEN LIVE ELECTION SITUATION ROOM */}
      {situationRoomSession && authSession.token && canOpenSituationRoom && (
        <LiveElectionSituationRoom
          authToken={authSession.token}
          session={situationRoomSession}
          adminName={currentAdminUser?.name || 'System Administrator'}
          adminRoleLabel={
            String(currentAdminUser?.role || '').toLowerCase() === 'super_admin'
              ? 'Super Admin'
              : 'Administrator'
          }
          initialElectionId={String(election?.id || election?._id || '')}
          onExit={() => {
            setSituationRoomSession(null);
            setSituationRoomReauthReason(null);
          }}
          onSessionExpired={(reason) => {
            setSituationRoomSession(null);
            setSituationRoomReauthReason(reason);
            setIsSituationRoomAuthOpen(true);
          }}
        />
      )}
    </div>
  );
};
