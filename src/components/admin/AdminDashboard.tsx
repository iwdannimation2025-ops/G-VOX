import React, { useState, useEffect } from 'react';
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
} from 'lucide-react';
import { Admin, Staff, Candidate, Position, Voter, Election } from '../../types';
import { WinnerCertificateModal, CandidateWinnerData } from './WinnerCertificateModal';
import { PositionResultSheetModal } from './PositionResultSheetModal';
import { ResultSheetSignatoryModal } from './ResultSheetSignatoryModal';
import { CertificateSignatoryModal } from './CertificateSignatoryModal';
import { CandidatesRegisterModal } from './CandidatesRegisterModal';
import { BackupElectionModal } from './BackupElectionModal';
import { PinSlipCard } from '../staff/PinSlipCard';
import { VoterRegistrationModal } from '../voter/VoterRegistrationModal';
import { ProfessionalCameraCapture } from '../camera/ProfessionalCameraCapture';
import { ContextualFeedbackBadge, FeedbackState } from '../common/ContextualFeedbackBadge';
import { CheckoutsManager } from './CheckoutsManager';
import { AdminSidebar, AdminSubTab } from './AdminSidebar';
import { AdminHeader } from './AdminHeader';
import { AdminOverviewAnalytics } from './AdminOverviewAnalytics';
import { HeroBannerManager } from './HeroBannerManager';
import { StatusBadge } from './StatusBadge';
import { AdminModalFrame } from './AdminModalFrame';
import { CandidateRegistrationDetailsModal } from './CandidateRegistrationDetailsModal';

interface AdminDashboardProps {
  onViewResults?: () => void;
  onNavigate?: (view: 'dashboard' | 'voter' | 'staff' | 'admin' | 'results') => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onViewResults, onNavigate }) => {
  const {
    authSession,
    election,
    createElection,
    updateElection,
    deleteElection,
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
    startNewElection,
    allHeroBanners,
  } = useVoting();

  const [activeSubTab, setActiveSubTab] = useState<AdminSubTab>('overview');
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [auditPage, setAuditPage] = useState(1);
  const [authReportPage, setAuthReportPage] = useState(1);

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
      });

      setAdminFormSuccess('Account created successfully.');
      setAdminName('');
      setAdminEmail('');
      setAdminUsername('');
      setAdminPassword('');
      setAdminPhone('');
      setAdminDepartment('');
      setAdminRole('admin');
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
  const [startDate, setStartDate] = useState((election?.startDate || new Date().toISOString()).substring(0, 16));
  const [endDate, setEndDate] = useState((election?.endDate || new Date(Date.now() + 86400000 * 7).toISOString()).substring(0, 16));
  const [voterRegStartDate, setVoterRegStartDate] = useState(
    election?.voterRegistrationStartDate
      ? election.voterRegistrationStartDate.substring(0, 16)
      : new Date(Date.now() - 86400000).toISOString().substring(0, 16)
  );
  const [voterRegEndDate, setVoterRegEndDate] = useState(
    election?.voterRegistrationEndDate
      ? election.voterRegistrationEndDate.substring(0, 16)
      : new Date(Date.now() + 86400000 * 3).toISOString().substring(0, 16)
  );
  const [voterRegistrationProcess, setVoterRegistrationProcess] = useState<'with_biometrics' | 'without_biometrics'>(
    election?.voterRegistrationProcess || 'with_biometrics'
  );
  const [electionStatus, setElectionStatus] = useState(election?.status || 'active');

  // Multi-Election CRUD State
  const [selectedElectionId, setSelectedElectionId] = useState<string | null>(election._id || election.id || null);
  const [showCreateElectionModal, setShowCreateElectionModal] = useState(false);
  const [isCreatingElection, setIsCreatingElection] = useState(false);
  const [showDeleteElectionModal, setShowDeleteElectionModal] = useState(false);
  const [electionToDelete, setElectionToDelete] = useState<Election | null>(null);
  const [isDeletingElection, setIsDeletingElection] = useState(false);
  const [isActivatingElection, setIsActivatingElection] = useState<string | null>(null);

  // New Election Creation Form State
  const [newElecTitle, setNewElecTitle] = useState('');
  const [newElecOrg, setNewElecOrg] = useState('');
  const [newElecDesc, setNewElecDesc] = useState('');
  const [newElecStartDate, setNewElecStartDate] = useState(new Date().toISOString().substring(0, 16));
  const [newElecEndDate, setNewElecEndDate] = useState(new Date(Date.now() + 86400000 * 7).toISOString().substring(0, 16));
  const [newElecRegStartDate, setNewElecRegStartDate] = useState(new Date(Date.now() - 86400000).toISOString().substring(0, 16));
  const [newElecRegEndDate, setNewElecRegEndDate] = useState(new Date(Date.now() + 86400000 * 3).toISOString().substring(0, 16));
  const [newElecStatus, setNewElecStatus] = useState<'active' | 'upcoming' | 'paused' | 'closed'>('active');
  const [newElecBallotInst, setNewElecBallotInst] = useState('Select one candidate for each position on your ballot. Double check your choices before final submission.');
  const [newElecTheme, setNewElecTheme] = useState('#F36B14');
  const [newElecLogo, setNewElecLogo] = useState('');
  const [newElecHeroImg, setNewElecHeroImg] = useState('/voting_people_background.jpg');
  const [newElecHeroBrightness, setNewElecHeroBrightness] = useState<number>(130);
  const [newElecHeroOpacity, setNewElecHeroOpacity] = useState<number>(45);
  const [newElecEnforceOnePerson, setNewElecEnforceOnePerson] = useState(true);
  const [newElecRequireBiometric, setNewElecRequireBiometric] = useState(false);
  const [newElecVoterRegProcess, setNewElecVoterRegProcess] = useState<'with_biometrics' | 'without_biometrics'>('with_biometrics');
  const [newElecRestrictLogin, setNewElecRestrictLogin] = useState(true);
  const [newElecAllowPublicRes, setNewElecAllowPublicRes] = useState(true);
  const [newElecShowResCloseOnly, setNewElecShowResCloseOnly] = useState(false);

  // Sync state automatically when global election settings change
  useEffect(() => {
    if (election) {
      setElectionTitle(election.title);
      setOrgName(election.organization);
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
      setEnforceOnePersonOneVote(election.enforceOnePersonOneVote ?? true);
      setEnablePinVerification(election.enablePinVerification ?? true);
      setMaxLoginAttempts(election.maxLoginAttempts ?? 3);
      setRestrictVoterLogin(election.restrictVoterLogin ?? true);
      if (election?.startDate) setStartDate(election.startDate.substring(0, 16));
      if (election?.endDate) setEndDate(election.endDate.substring(0, 16));
      if (election?.voterRegistrationStartDate) {
        setVoterRegStartDate(election.voterRegistrationStartDate.substring(0, 16));
      }
      if (election?.voterRegistrationEndDate) {
        setVoterRegEndDate(election.voterRegistrationEndDate.substring(0, 16));
      }
      if (election?.voterRegistrationProcess) {
        setVoterRegistrationProcess(election.voterRegistrationProcess);
      }
      if (election?.status) setElectionStatus(election.status);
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
    election.enforceOnePersonOneVote,
    election.enablePinVerification,
    election.maxLoginAttempts,
    election.restrictVoterLogin,
    election.startDate,
    election.endDate,
    election.voterRegistrationStartDate,
    election.voterRegistrationEndDate,
    election.voterRegistrationProcess,
    election.status,
  ]);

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
      new Date(log.timestamp).toLocaleString(),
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
      rec.loginTime ? new Date(rec.loginTime).toLocaleString() : '',
      `"${(rec.deviceInfo || '').replace(/"/g, '""')}"`,
      rec.ipAddress || '',
      rec.votingTime ? new Date(rec.votingTime).toLocaleString() : 'Not Yet Cast',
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

  const handleAdminWhatsAppStaff = (st: Staff) => {
    const cleanPhone = (st.phone || '').replace(/[^0-9]/g, '');
    const message = `Hello ${st.name || 'Officer'},\n\n` +
      `You have been authorized as an Electoral Officer for ${election?.organization || 'Electoral Commission'}.\n\n` +
      `📋 *Official Electoral Staff Credentials*\n` +
      `• Staff Officer: ${st.name || 'Officer'}\n` +
      `• Staff ID: ${st.staffId || 'N/A'}\n` +
      `• Email: ${st.email || 'N/A'}\n` +
      `• Contact: ${st.phone || 'N/A'}\n` +
      `• Department: ${st.department || 'General'}\n` +
      `• Status: ${(st.status || 'active').toUpperCase()}\n\n` +
      `🌐 *Portal Link*: ${window.location.origin}\n\n` +
      `Please log in to manage voter registrations and verification.`;

    const encoded = encodeURIComponent(message);
    const url = cleanPhone
      ? `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encoded}`
      : `https://api.whatsapp.com/send?text=${encoded}`;

    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // WhatsApp Admin Account Credentials Handler
  const handleSendAdminAccountWhatsApp = (targetAdmin: Admin) => {
    const cleanPhone = (targetAdmin.phone || '').replace(/[^0-9]/g, '');
    const usernameDisplay = targetAdmin.username || targetAdmin.email.split('@')[0];
    const passwordDisplay = targetAdmin.password || 'admin123';
    const roleDisplay = targetAdmin.role === 'super_admin' ? '👑 Super Admin' : '🔑 Admin';

    const message = `🏛️ *OFFICIAL SYSTEM ADMINISTRATOR CREDENTIALS*\n` +
      `-----------------------------------------\n` +
      `Hello ${targetAdmin.name},\n\n` +
      `Below are your official administrative account details and credentials for the *${election.organization}* G-VOX Management System:\n\n` +
      `📋 *Administrator Account Credentials*\n` +
      `• Administrator: ${targetAdmin.name}\n` +
      `• Username: @${usernameDisplay}\n` +
      `• Email Address: ${targetAdmin.email}\n` +
      `• Login Password: ${passwordDisplay}\n` +
      `• Role Authorization: ${roleDisplay}\n` +
      `• Department: ${targetAdmin.department || 'Electoral Commission Board'}\n` +
      `• Registered Phone: ${targetAdmin.phone || 'N/A'}\n` +
      `• Account Status: ACTIVE & AUTHORIZED\n\n` +
      `🌐 *Management Portal*: ${window.location.origin}\n\n` +
      `Please keep these login credentials secure and confidential.`;

    const encoded = encodeURIComponent(message);
    const url = cleanPhone
      ? `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encoded}`
      : `https://api.whatsapp.com/send?text=${encoded}`;

    window.open(url, '_blank', 'noopener,noreferrer');
  };


  const formatLocalDatetimeValue = (isoOrDate?: string | Date | null): string => {
    const d = isoOrDate ? new Date(isoOrDate) : new Date();
    const valid = Number.isNaN(d.getTime()) ? new Date() : d;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${valid.getFullYear()}-${pad(valid.getMonth() + 1)}-${pad(valid.getDate())}T${pad(valid.getHours())}:${pad(valid.getMinutes())}`;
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
  const [showAspirantCameraModal, setShowAspirantCameraModal] = useState<'add' | 'edit' | null>(null);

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
      const regDateIso = editCandRegDate && !Number.isNaN(new Date(editCandRegDate).getTime())
        ? new Date(editCandRegDate).toISOString()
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
      const autoSummary = autoReg?.message ? ` · Voter Roll: ${autoReg.message}` : '';

      setEditingCandidate(null);
      setCandTabNotice({
        type: 'success',
        message: `Candidate aspirant "${trimmedName}" (Candidate #${lockedCandNumber || candidateId}) updated successfully!${autoSummary}`,
      });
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
        setCompleteVoterError(res.message || 'Please provide all required mandatory voter details.');
        return;
      }

      const assignedId = res.candidate?.linkedVoterId || res.autoVoterRegistration?.voter?.voterId;
      setCompletingVoterRegCandidate(null);
      setCandTabNotice({
        type: 'success',
        message: `${completingVoterRegCandidate.name} is now enrolled in the official Voter Register${assignedId ? ` (${assignedId})` : ''}.`,
      });
    } catch (err: any) {
      setCompleteVoterError(err?.message || 'Unable to complete automatic voter registration.');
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
        message: res.message || (res.success ? 'Automatic voter registration succeeded.' : 'Automatic voter registration remains incomplete or failed.'),
      });
    } finally {
      setRetryingVoterCandId(null);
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
        candRegDate && !Number.isNaN(new Date(candRegDate).getTime())
          ? new Date(candRegDate).toISOString()
          : new Date().toISOString();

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
        if (autoReg.status === 'automatically_registered' && autoReg.voter) {
          autoNote = ` Automatically enrolled as Voter ${autoReg.voter.voterId}${autoReg.plainPin ? ` (PIN: ${autoReg.plainPin})` : ''}.`;
        } else if (autoReg.status === 'already_registered' && autoReg.voter) {
          autoNote = ` Linked to existing Voter ${autoReg.voter.voterId} (no duplicate created).`;
        } else {
          autoNote = ` Voter Enrollment: ${autoReg.message}`;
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
    setElectionDescription(selectedElec.description || '');
    setLogoUrl(selectedElec.logoUrl || '');
    setHeroImageUrl(selectedElec.heroImageUrl || selectedElec.imageUrl || '/voting_people_background.jpg');
    setHeroImageBrightness(selectedElec.heroImageBrightness ?? 130);
    setHeroImageOpacity(selectedElec.heroImageOpacity ?? 45);
    setThemeColor(selectedElec.themeColor || '#F36B14');
    setBallotInstructions(selectedElec.ballotInstructions || 'Select one candidate for each position on your ballot.');
    setAllowPublicResults(selectedElec.allowPublicResults ?? true);
    setShowResultsAfterCloseOnly(selectedElec.showResultsAfterCloseOnly ?? false);
    setEnforceOnePersonOneVote(selectedElec.enforceOnePersonOneVote ?? true);
    setRestrictVoterLogin(selectedElec.restrictVoterLogin ?? true);
    if (selectedElec?.startDate) setStartDate(selectedElec.startDate.substring(0, 16));
    if (selectedElec?.endDate) setEndDate(selectedElec.endDate.substring(0, 16));
    if (selectedElec?.voterRegistrationStartDate) setVoterRegStartDate(selectedElec.voterRegistrationStartDate.substring(0, 16));
    if (selectedElec?.voterRegistrationEndDate) setVoterRegEndDate(selectedElec.voterRegistrationEndDate.substring(0, 16));
    setVoterRegistrationProcess(selectedElec.voterRegistrationProcess || 'with_biometrics');
    setElectionStatus(selectedElec.status || 'active');
    setSettingsNotice(`Loaded election "${selectedElec.title}" for editing.`);
    setSettingsError(null);
  };

  const handleCreateElectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newElecTitle.trim() || !newElecOrg.trim()) {
      setSettingsError('Election Title and Organization Name are required.');
      return;
    }
    setIsCreatingElection(true);
    setSettingsError(null);
    setSettingsNotice(null);
    try {
      const created = await createElection({
        title: newElecTitle.trim(),
        organization: newElecOrg.trim(),
        description: newElecDesc.trim(),
        startDate: new Date(newElecStartDate).toISOString(),
        endDate: new Date(newElecEndDate).toISOString(),
        voterRegistrationStartDate: new Date(newElecRegStartDate).toISOString(),
        voterRegistrationEndDate: new Date(newElecRegEndDate).toISOString(),
        voterRegistrationProcess: newElecVoterRegProcess,
        status: newElecStatus,
        ballotInstructions: newElecBallotInst.trim() || 'Select one candidate for each position on your ballot.',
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

      setSettingsNotice(`New election "${created.title}" created successfully.`);
      setShowCreateElectionModal(false);
      setNewElecTitle('');
      setNewElecOrg('');
      setNewElecDesc('');
      handleSelectElectionToEdit(created);
    } catch (err: any) {
      setSettingsError(err.message || 'Failed to create election document.');
    } finally {
      setIsCreatingElection(false);
    }
  };

  const handleConfirmDeleteElection = async () => {
    if (!electionToDelete) return;
    setIsDeletingElection(true);
    setSettingsError(null);
    setSettingsNotice(null);
    try {
      const targetId = electionToDelete._id || electionToDelete.id;
      await deleteElection(targetId);
      setSettingsNotice(`Election "${electionToDelete.title}" permanently deleted.`);
      setElectionToDelete(null);
      setShowDeleteElectionModal(false);
    } catch (err: any) {
      setSettingsError(err.message || 'Failed to delete election record.');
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
    if (!startDate || isNaN(new Date(startDate).getTime())) {
      setContextualFeedback('startDate', 'error', 'Please select a valid Start Date.');
      hasValidationError = true;
    }
    if (!endDate || isNaN(new Date(endDate).getTime()) || new Date(endDate) <= new Date(startDate)) {
      setContextualFeedback('endDate', 'error', 'Closing date must be after Start date.');
      hasValidationError = true;
    }
    if (new Date(voterRegEndDate) <= new Date(voterRegStartDate)) {
      setContextualFeedback('voterRegEndDate', 'error', 'Registration closing date must be after opening date.');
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
        description: electionDescription.trim(),
        startDate: new Date(startDate).toISOString(),
        endDate: new Date(endDate).toISOString(),
        voterRegistrationStartDate: new Date(voterRegStartDate).toISOString(),
        voterRegistrationEndDate: new Date(voterRegEndDate).toISOString(),
        voterRegistrationProcess,
        status: electionStatus,
        allowPublicResults,
        showResultsAfterCloseOnly,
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
    if (fieldKey === 'startDate' || fieldKey === 'endDate') {
      const sDate = fieldPatch.startDate ? new Date(fieldPatch.startDate) : new Date(startDate);
      const eDate = fieldPatch.endDate ? new Date(fieldPatch.endDate) : new Date(endDate);
      if (isNaN(sDate.getTime())) {
        setContextualFeedback('startDate', 'error', 'Please select a valid Start Date.');
        return;
      }
      if (isNaN(eDate.getTime()) || eDate <= sDate) {
        setContextualFeedback('endDate', 'error', 'Closing date must be after Start date.');
        return;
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
        else if (fieldKey === 'allowPublicResults' || fieldKey === 'showResultsAfterCloseOnly') successMsg = 'Results Visibility settings updated successfully.';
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
      const sDate = sectionPatch.startDate ? new Date(sectionPatch.startDate) : new Date(startDate);
      const eDate = sectionPatch.endDate ? new Date(sectionPatch.endDate) : new Date(endDate);
      if (isNaN(sDate.getTime()) || isNaN(eDate.getTime()) || eDate <= sDate) {
        setContextualFeedback('endDate', 'error', 'Closing date must be after Start date.');
        setContextualFeedback(sectionKey, 'error', 'Closing date must be after Start date.');
        return;
      }
    }

    if (sectionKey === 'voterReg-section') {
      const regS = sectionPatch.voterRegistrationStartDate ? new Date(sectionPatch.voterRegistrationStartDate) : new Date(voterRegStartDate);
      const regE = sectionPatch.voterRegistrationEndDate ? new Date(sectionPatch.voterRegistrationEndDate) : new Date(voterRegEndDate);
      if (isNaN(regS.getTime()) || isNaN(regE.getTime()) || regE <= regS) {
        setContextualFeedback('voterRegEndDate', 'error', 'Closing date must be after Opening date.');
        setContextualFeedback(sectionKey, 'error', 'Registration closing date must be after start date.');
        return;
      }
    }

    if (sectionKey === 'auth-methods-section') {
      const pin = sectionPatch.enablePinVerification !== undefined ? sectionPatch.enablePinVerification : enablePinVerification;
      if (!pin) {
        setContextualFeedback(sectionKey, 'error', 'Voter PIN verification must remain enabled for voter security.');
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

  const handleAdminWhatsAppNotice = (voter: Voter) => {
    const cleanPhone = voter.phone.replace(/[^0-9]/g, '');
    const startStr = new Date(election.startDate).toLocaleString();
    const endStr = new Date(election.endDate).toLocaleString();
    
    const message = `Hello ${voter.name},\n\nThis is an official voting notification regarding ${election.title} (${election.organization}).\n\nVoting Schedule:\nStart Date & Time: ${startStr}\nClosing Date & Time: ${endStr}\n\nPlease cast your secret ballot online at:\n${window.location.origin}`;
    
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  const handleAdminWhatsAppPin = (voter: Voter) => {
    const cleanPhone = voter.phone.replace(/[^0-9]/g, '');
    const message = `Hello ${voter.name},\n\nYour official voter registration details for ${election.title} (${election.organization}):\n\nFull Name: ${voter.name}\nOfficial Voter ID: ${voter.voterId}\nCONFIDENTIAL VOTING PIN: ${voter.pin}\n\nKeep this 6-digit PIN secret. It is required to authenticate your secret ballot.\n\nCast your vote online at:\n${window.location.origin}`;
    
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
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

  return (
    <div className="admin-dashboard-shell flex flex-col lg:flex-row items-start gap-5 xl:gap-6 pb-6 lg:pb-8 animate-in fade-in duration-300">
      <AdminSidebar
        activeSubTab={activeSubTab}
        onSelectTab={(tab) => setActiveSubTab(tab)}
        onOpenBackup={() => setIsBackupModalOpen(true)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        counts={{
          positions: positions.length,
          candidates: candidates.length,
          voters: voters.length,
          staff: staffList.length,
          admins: admins.length,
          auditLogs: auditLogs.length,
          checkouts: checkouts.length,
          banners: allHeroBanners.length,
        }}
        organizationName={election?.organization || 'Electoral Board'}
      />

      <div className="flex-1 min-w-0 w-full space-y-5">
        <AdminHeader
          activeSubTab={activeSubTab}
          election={election}
          isWorkClosed={isWorkClosed}
          onToggleWorkClosed={toggleWorkClosed}
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          adminName={(authSession.user as Admin)?.name || 'System Administrator'}
          adminRoleLabel={(authSession.user as Admin)?.role === 'super_admin' ? 'Super Admin' : 'Administrator'}
          adminEmail={(authSession.user as Admin)?.email}
          auditLogs={auditLogs}
          onNavigateTab={(tab) => setActiveSubTab(tab)}
          onRefreshData={() => fetchFreshData(false)}
          onViewLiveResults={onViewResults}
          onOpenBackup={() => setIsBackupModalOpen(true)}
        />

        {/* Mobile App Module Strip (< lg) */}
        <div className="lg:hidden bg-white border border-[#F36B14]/20 rounded-2xl p-2 shadow-2xs">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
            {(
              [
                { id: 'overview', label: 'Overview', icon: LayoutDashboard },
                { id: 'positions', label: `Positions (${positions.length})`, icon: Award },
                { id: 'candidates', label: `Aspirants (${candidates.length})`, icon: Users },
                { id: 'voters', label: `Voters (${voters.length})`, icon: UserCheck },
                { id: 'staff', label: `Staff (${staffList.length})`, icon: UserCog },
                { id: 'election', label: 'Settings', icon: Sliders },
                { id: 'banners', label: 'Banners', icon: Image },
                { id: 'results', label: 'Results', icon: BarChart3 },
                { id: 'checkouts', label: `Receipts (${checkouts.length})`, icon: Database },
                { id: 'audit', label: 'Audit Logs', icon: ShieldCheck },
                { id: 'admin', label: 'Admins', icon: Key },
              ] as { id: AdminSubTab; label: string; icon: React.ComponentType<any> }[]
            ).map((item) => {
              const IconComp = item.icon;
              const isCurrent = activeSubTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSubTab(item.id)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer border ${
                    isCurrent
                      ? 'bg-[#F36B14] text-white border-[#F36B14] shadow-xs'
                      : 'bg-[#FFF1E6]/65 text-[#111111] border-[#F36B14]/20 hover:border-[#F36B14]'
                  }`}
                >
                  <IconComp className={`w-3.5 h-3.5 shrink-0 ${isCurrent ? 'text-white' : 'text-[#F36B14]'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setIsBackupModalOpen(true)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 bg-white text-[#C2510A] border border-[#F36B14]/30 cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              <span>Backup</span>
            </button>
          </div>
        </div>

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
            onRegisterVoter={() => setShowAdminVoterRegisterModal(true)}
            onNavigateTab={(tab) => setActiveSubTab(tab)}
          />
        )}

      {/* SUB TAB: HERO BANNER MANAGEMENT */}
      {activeSubTab === 'banners' && <HeroBannerManager />}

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
                    Mode: <strong className="text-[#111111]">{voterRegistrationProcess === 'without_biometrics' ? 'Standard PIN' : 'Biometric Enforced'}</strong>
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
                  onClick={() => setShowCreateElectionModal(true)}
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

            {/* Panel 2: Election Schedule & Status Control */}
            {(settingsPanelTab === 'all' || settingsPanelTab === 'schedule') && (
              <section className="bg-white border border-[#111111]/10 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#111111]/8 bg-[#FAFAFA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-extrabold text-[#111111] flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#F36B14] shrink-0" />
                      <span>02. Election Schedule & Voting Status</span>
                    </h4>
                    <p className="text-xs text-[#111111]/65 mt-0.5">
                      Control when balloting opens and closes, or switch the live election state immediately.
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
                            startDate: new Date(startDate).toISOString(),
                            endDate: new Date(endDate).toISOString(),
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
                  <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-[#111111]">Voting Start Date & Time</label>
                      <input
                        type="datetime-local"
                        required
                        value={startDate}
                        onChange={(e) => {
                          setStartDate(e.target.value);
                          if (fieldFeedback['startDate']?.type === 'error') {
                            setFieldFeedback((prev) => {
                              const n = { ...prev };
                              delete n['startDate'];
                              return n;
                            });
                          }
                        }}
                        className={`w-full bg-white border ${fieldFeedback['startDate']?.type === 'error' ? 'border-[#DC2626] ring-2 ring-[#DC2626]/20' : 'border-[#111111]/15'} rounded-lg px-3.5 py-2.5 text-sm tabular-nums text-[#111111] focus:outline-none focus:border-[#F36B14] transition`}
                      />
                      {fieldFeedback['startDate']?.type === 'error' && (
                        <p className="text-xs text-[#DC2626] font-semibold flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{fieldFeedback['startDate'].message}</span>
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-[#111111]">Voting Closing Date & Time</label>
                      <input
                        type="datetime-local"
                        required
                        value={endDate}
                        onChange={(e) => {
                          setEndDate(e.target.value);
                          if (fieldFeedback['endDate']?.type === 'error') {
                            setFieldFeedback((prev) => {
                              const n = { ...prev };
                              delete n['endDate'];
                              return n;
                            });
                          }
                        }}
                        className={`w-full bg-white border ${fieldFeedback['endDate']?.type === 'error' ? 'border-[#DC2626] ring-2 ring-[#DC2626]/20' : 'border-[#111111]/15'} rounded-lg px-3.5 py-2.5 text-sm tabular-nums text-[#111111] focus:outline-none focus:border-[#F36B14] transition`}
                      />
                      {fieldFeedback['endDate']?.type === 'error' && (
                        <p className="text-xs text-[#DC2626] font-semibold flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{fieldFeedback['endDate'].message}</span>
                        </p>
                      )}
                    </div>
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
                      <span>03. Voter Registration Window & Process Mode</span>
                    </h4>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#111111]/65 mt-0.5">
                      <span>
                        Window:{' '}
                        <strong className={isVoterRegistrationOpen ? 'text-emerald-700' : 'text-[#C2510A]'}>
                          {isVoterRegistrationOpen ? 'Currently Open' : 'Currently Closed'}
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
                            voterRegistrationStartDate: new Date(voterRegStartDate).toISOString(),
                            voterRegistrationEndDate: new Date(voterRegEndDate).toISOString(),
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
                  <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-[#111111]">Registration Opening Date & Time</label>
                      <input
                        type="datetime-local"
                        required
                        value={voterRegStartDate}
                        onChange={(e) => {
                          setVoterRegStartDate(e.target.value);
                          if (fieldFeedback['voterRegStartDate']?.type === 'error') {
                            setFieldFeedback((prev) => {
                              const n = { ...prev };
                              delete n['voterRegStartDate'];
                              return n;
                            });
                          }
                        }}
                        className={`w-full bg-white border ${fieldFeedback['voterRegStartDate']?.type === 'error' ? 'border-[#DC2626] ring-2 ring-[#DC2626]/20' : 'border-[#111111]/15'} rounded-lg px-3.5 py-2.5 text-sm tabular-nums text-[#111111] focus:outline-none focus:border-[#F36B14] transition`}
                      />
                      {fieldFeedback['voterRegStartDate']?.type === 'error' && (
                        <p className="text-xs text-[#DC2626] font-semibold flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{fieldFeedback['voterRegStartDate'].message}</span>
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-[#111111]">Registration Closing Date & Time</label>
                      <input
                        type="datetime-local"
                        required
                        value={voterRegEndDate}
                        onChange={(e) => {
                          setVoterRegEndDate(e.target.value);
                          if (fieldFeedback['voterRegEndDate']?.type === 'error') {
                            setFieldFeedback((prev) => {
                              const n = { ...prev };
                              delete n['voterRegEndDate'];
                              return n;
                            });
                          }
                        }}
                        className={`w-full bg-white border ${fieldFeedback['voterRegEndDate']?.type === 'error' ? 'border-[#DC2626] ring-2 ring-[#DC2626]/20' : 'border-[#111111]/15'} rounded-lg px-3.5 py-2.5 text-sm tabular-nums text-[#111111] focus:outline-none focus:border-[#F36B14] transition`}
                      />
                      {fieldFeedback['voterRegEndDate']?.type === 'error' && (
                        <p className="text-xs text-[#DC2626] font-semibold flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{fieldFeedback['voterRegEndDate'].message}</span>
                        </p>
                      )}
                    </div>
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
                          Requires multi-angle facial template capture and fingerprint sensor verification before credentials and Voting PIN are issued.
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
                                Fast Demographic & PIN Issuance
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
                          Enrolls voters with verified personal details and immediately issues unique Voter IDs and 6-digit PINs without biometric hardware.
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
                      Ballot guidance text, duplicate vote prevention, voter PIN policy, and brute-force lockout threshold.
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

                  {/* Rule Toggle 3: Voter PIN Verification */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111111] flex items-center gap-2">
                        <span>Voter 6-Digit PIN Verification</span>
                        <span className={`text-[11px] font-bold ${enablePinVerification ? 'text-emerald-700' : 'text-[#111111]/55'}`}>
                          · {enablePinVerification ? 'Enabled' : 'Disabled'}
                        </span>
                      </p>
                      <p className="text-xs text-[#111111]/65 mt-0.5">
                        Require voters to authenticate with their assigned confidential 6-digit PIN hash.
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
                          handleSaveSingleSetting('enablePinVerification', 'Voter PIN Verification', { enablePinVerification: val }, 'Voter PIN Verification status updated.');
                        }}
                        aria-label="Voter 6-Digit PIN Verification"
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
                        <div className="w-9 h-9 rounded-lg bg-[#F36B14] text-white flex items-center justify-center font-extrabold text-xs shrink-0">
                          {st.name.charAt(0)}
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
                          onClick={() => handleAdminWhatsAppStaff(st)}
                          className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
                          title="Send login details via WhatsApp"
                        >
                          <MessageSquare className="w-4 h-4" />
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
                            <div className="w-8 h-8 rounded-lg bg-[#F36B14] text-white flex items-center justify-center font-extrabold text-xs shrink-0 shadow-xs">
                              {st.name.charAt(0)}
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

                            <button
                              type="button"
                              onClick={() => handleAdminWhatsAppStaff(st)}
                              className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
                              title={`Send official staff login details to ${st.phone || st.name} via WhatsApp`}
                            >
                              <MessageSquare className="w-4 h-4 text-[#111111]" />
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
                          <div className={`w-9 h-9 rounded-lg border flex items-center justify-center font-black shrink-0 ${
                            isDisabled
                              ? 'bg-[#FFF1E6]/45 border-[#F36B14]/15 text-[#111111]'
                              : 'bg-[#F36B14]/10 border-[#F36B14]/25 text-[#C2510A]'
                          }`}>
                            {adm.name.charAt(0)}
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
                            <div className={`w-8 h-8 rounded-lg border flex items-center justify-center font-black shrink-0 ${
                              isDisabled
                                ? 'bg-[#FFF1E6]/45 border-[#F36B14]/15 text-[#111111]'
                                : 'bg-[#F36B14]/10 border-[#F36B14]/25 text-[#C2510A]'
                            }`}>
                              {adm.name.charAt(0)}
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
                            {adm.createdAt ? new Date(adm.createdAt).toLocaleDateString() : 'Jan 10, 2026'}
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
                Immutable security logs tracking biometric verifications, PIN validations, account lockouts, ballot casting, and administrative activities.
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
                    <Key className="w-3 h-3 text-[#F36B14]" /> Voter PIN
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
                    <option value="pin">Voter PIN</option>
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
                                  {rec.loginTime ? new Date(rec.loginTime).toLocaleString() : 'N/A'}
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
                                    Attempts will appear here as voters verify using Face Recognition, Fingerprint, or Voter PIN.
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
                                    {rec.loginTime ? new Date(rec.loginTime).toLocaleString() : 'N/A'}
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
                                        <span>Voter PIN</span>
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
                                        {new Date(rec.votingTime).toLocaleTimeString()}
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
                                  {new Date(log.timestamp).toLocaleString()}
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
                                  {new Date(log.timestamp).toLocaleString()}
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
              const linkedVoter =
                voters.find(
                  (v) =>
                    (cand.linkedVoterRecordId && v.id === cand.linkedVoterRecordId) ||
                    (cand.linkedVoterId && v.voterId === cand.linkedVoterId)
                ) || null;
              const effectiveVoterId = linkedVoter?.voterId || cand.linkedVoterId;

              if (vStatus === 'automatically_registered') {
                return (
                  <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                    <StatusBadge status="synced" label="Automatically Registered as Voter" size="xs" />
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
                  </div>
                );
              }
              if (vStatus === 'already_registered') {
                return (
                  <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
                    <StatusBadge status="cleared" label="Already Registered as Voter" size="xs" />
                    {effectiveVoterId && (
                      <button
                        type="button"
                        onClick={() => setInspectingLinkedVoterCandidate(cand)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFF1E6] hover:bg-[#F36B14] text-[#C2510A] hover:text-white border border-[#F36B14]/30 font-mono text-[10px] font-bold transition cursor-pointer"
                        title="Inspect linked existing Voter record"
                      >
                        <UserCheck className="w-3 h-3" />
                        <span>{effectiveVoterId}</span>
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
                            ? new Date(cand.registrationDate || cand.createdAt || '').toLocaleDateString()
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
                    ? new Date(cand.registrationDate || cand.createdAt || '').toLocaleDateString()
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

                        {/* Automatic Voter Registration Status Strip */}
                        {cand.voterRegistrationStatus && (
                          <div className="bg-[#FFF1E6]/55 p-2.5 rounded-xl border border-[#F36B14]/20 space-y-1.5">
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#C2510A] block">
                              Official Voter Roll Status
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
      </div>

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
                    ? new Date(activeViewingCandidate.registrationDate || activeViewingCandidate.createdAt || '').toLocaleString()
                    : 'Not Recorded'}
                </span>
              </div>
            </div>

            <div className="bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/15 space-y-0.5">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Official Voter Roll Status</span>
              <div className="text-xs font-semibold text-[#111111] flex flex-wrap items-center gap-1.5">
                {activeViewingCandidate.linkedVoterId ? (
                  <>
                    <StatusBadge
                      status={activeViewingCandidate.voterRegistrationStatus === 'already_registered' ? 'cleared' : 'synced'}
                      label={activeViewingCandidate.voterRegistrationStatus === 'already_registered' ? 'Already Registered' : 'Auto-Enrolled'}
                      size="xs"
                    />
                    <span className="font-mono font-bold text-[#C2510A]">{activeViewingCandidate.linkedVoterId}</span>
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
              <div className="flex items-center justify-between w-full gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setInspectingLinkedVoterCandidate(null);
                    setActiveSubTab('voters');
                  }}
                  className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                >
                  <Users className="w-3.5 h-3.5 text-white" />
                  <span>Open Voters Registry</span>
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
                  </div>
                  <StatusBadge
                    status={linkedVoter.registrationSource === 'CANDIDATE_REGISTRATION' ? 'synced' : 'cleared'}
                    label={linkedVoter.registrationSource === 'CANDIDATE_REGISTRATION' ? 'Auto-Enrolled Candidate Voter' : 'Existing Voter Linked'}
                    size="sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-[#FFF1E6]/35 p-3 rounded-xl border border-[#F36B14]/15">
                    <span className="text-[10px] font-bold text-[#111111]/70 uppercase block">Full Legal Name</span>
                    <p className="font-bold text-[#111111] mt-0.5">{linkedVoter.fullName || linkedVoter.name}</p>
                  </div>
                  <div className="bg-[#FFF1E6]/35 p-3 rounded-xl border border-[#F36B14]/15">
                    <span className="text-[10px] font-bold text-[#111111]/70 uppercase block">6-Digit Voting PIN</span>
                    <p className="font-mono font-extrabold text-[#C2510A] mt-0.5 tabular-nums">
                      {linkedVoter.pin || linkedVoter.voterPin || 'Encrypted'}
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

      {/* Complete Missing Mandatory Voter Details Modal */}
      {completingVoterRegCandidate && (
        <AdminModalFrame
          onClose={() => {
            setCompletingVoterRegCandidate(null);
            setCompleteVoterError(null);
          }}
          closeDisabled={isCompletingVoterReg}
          title="Complete Candidate Voter Registration"
          subtitle={`Provide missing mandatory voter eligibility fields for ${completingVoterRegCandidate.name}`}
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
                <p className="font-bold text-[11px] text-[#C2510A]">Missing / Unverified Voter Fields</p>
                <p className="text-[11px] mt-0.5 text-[#111111]/85">
                  {completingVoterRegCandidate.voterRegistrationError ||
                    'All mandatory voter fields (Valid Email, Phone, Date of Birth 18+, Gender, Constituency) are required before issuing a Voter ID.'}
                </p>
              </div>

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
                    <span>Enrolling Voter...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 text-white" />
                    <span>Complete &amp; Enroll as Voter</span>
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
                  <label className="text-[#111111] font-semibold block mb-1 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>Date of Registration *</span>
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={candRegDate}
                    onChange={(e) => setCandRegDate(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-mono text-xs"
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

              {/* Aspirant Uniqueness & Automatic Voter Privilege Policy Notice */}
              <div className="p-3 bg-[#FFF1E6]/45 border border-[#F36B14]/20 rounded-xl text-[#111111] text-xs flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-[11px]">Aspirant Uniqueness &amp; Exclusive Automatic Voter Privilege</p>
                  <p className="text-[11px] leading-relaxed text-[#111111]/85">
                    Cleared candidates with complete voter eligibility details (Email, Phone, 18+ Date of Birth, Gender, Constituency, Portrait) are automatically enrolled or linked in the official Voter Register — even outside ordinary voter registration windows.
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
                      <label className="px-3.5 py-2 bg-[#F36B14] hover:bg-[#D95A0B] text-white font-extrabold text-xs rounded-xl cursor-pointer inline-flex items-center gap-2 transition shadow-sm border border-[#F36B14]">
                        <Upload className="w-4 h-4 text-white" />
                        <span>Upload File</span>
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
                                  setCandPhoto(reader.result);
                                }
                              };
                              reader.readAsDataURL(file);
                            }
                          }}
                        />
                      </label>
                    </div>

                    <p className="text-[10px] text-[#111111]/80 flex items-center gap-1">
                      <span>Upload the aspirant's official passport photograph or portrait image (PNG, JPG, WEBP).</span>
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
                  <label className="text-[#111111] font-semibold block mb-1 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>Date of Registration *</span>
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={editCandRegDate}
                    onChange={(e) => setEditCandRegDate(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white font-mono text-xs"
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
                      <label className="px-3.5 py-2 bg-[#F36B14] hover:bg-[#D95A0B] text-white font-extrabold text-xs rounded-xl cursor-pointer inline-flex items-center gap-2 transition shadow-sm border border-[#F36B14]">
                        <Upload className="w-4 h-4 text-white" />
                        <span>Replace File</span>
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
                                  setEditCandPhoto(reader.result);
                                }
                              };
                              reader.readAsDataURL(file);
                            }
                          }}
                        />
                      </label>
                    </div>

                    <p className="text-[10px] text-[#111111]/80 flex items-center gap-1">
                      <span>Upload replacement official portrait from device gallery or computer files (PNG, JPG, WEBP).</span>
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
            <div className="w-14 h-14 rounded-2xl bg-[#F36B14] text-white flex items-center justify-center font-black text-xl shadow-md shrink-0">
              {(activeViewingAdmin?.name || 'A').charAt(0)}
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
                {activeViewingAdmin.createdAt ? new Date(activeViewingAdmin.createdAt).toLocaleString() : 'Jan 10, 2026'}
              </span>
            </div>

            <div className="bg-[#FFF1E6]/45 p-3.5 rounded-xl border border-[#F36B14]/15 space-y-0.5">
              <span className="text-[10px] font-bold text-[#111111]/80 uppercase tracking-wider block">Last Active Session</span>
              <span className="text-[#111111] font-mono block tabular-nums">
                {activeViewingAdmin.lastLogin ? new Date(activeViewingAdmin.lastLogin).toLocaleString() : 'Recently active'}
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
            <div className="w-14 h-14 rounded-2xl bg-[#F36B14] text-white flex items-center justify-center font-extrabold text-xl shadow-md shrink-0">
              {(activeViewingStaff?.name || 'S').charAt(0)}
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

      {/* CREATE ELECTION MODAL */}
      {showCreateElectionModal && (
        <AdminModalFrame
          onClose={() => setShowCreateElectionModal(false)}
          closeDisabled={isCreatingElection}
          title="Create New Election Document"
          subtitle="Add a new election record with customized parameters"
          icon={<Plus className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="2xl"
          customBodyLayout
        >
          <form onSubmit={handleCreateElectionSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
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
                <label className="font-semibold text-[#111111]">Election Description</label>
                <textarea
                  rows={2}
                  placeholder="Overview of election goals and policies..."
                  value={newElecDesc}
                  onChange={(e) => setNewElecDesc(e.target.value)}
                  className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-[#111111]">Voting Start Date & Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={newElecStartDate}
                    onChange={(e) => setNewElecStartDate(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-[#111111]">Voting Closing Date & Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={newElecEndDate}
                    onChange={(e) => setNewElecEndDate(e.target.value)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-[#111111]">Election Status</label>
                  <select
                    value={newElecStatus}
                    onChange={(e) => setNewElecStatus(e.target.value as any)}
                    className="w-full bg-[#FFF1E6]/45 border border-[#F36B14]/15 rounded-xl px-3 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] font-bold cursor-pointer"
                  >
                    <option value="active">Active (Set as Active Election)</option>
                    <option value="upcoming">Upcoming</option>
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
                      <div className="text-[10px] text-[#C2510A] font-medium">Standard Demographics & PIN</div>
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
                    <span>Creating Record...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-white" />
                    <span>Create Election Record</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* DELETE ELECTION CONFIRMATION MODAL */}
      {showDeleteElectionModal && electionToDelete && (
        <AdminModalFrame
          onClose={() => {
            setShowDeleteElectionModal(false);
            setElectionToDelete(null);
          }}
          closeDisabled={isDeletingElection}
          title="Delete Election Document"
          subtitle="Permanent database action"
          icon={<AlertTriangle className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="md"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <>
              <button
                type="button"
                disabled={isDeletingElection}
                onClick={() => {
                  setShowDeleteElectionModal(false);
                  setElectionToDelete(null);
                }}
                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingElection}
                onClick={handleConfirmDeleteElection}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                {isDeletingElection ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4 text-white" />
                    <span>Confirm Delete</span>
                  </>
                )}
              </button>
            </>
          }
        >
          <div className="p-4 bg-[#FFF1E6]/45 border border-[#F36B14]/20 rounded-2xl text-xs text-[#111111] space-y-2">
            <p className="font-bold text-sm text-[#111111]">
              Are you sure you want to permanently delete this election?
            </p>
            <p className="text-[#111111]">
              Target Record: <strong className="text-[#111111]">{electionToDelete.title}</strong> ({electionToDelete.organization})
            </p>
            <p className="text-[11px] text-[#111111]/85 leading-relaxed">
              This operation will permanently delete the election document. If this is currently the active election, the system will automatically reassign active status to another available election.
            </p>
          </div>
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

      {/* PROFESSIONAL CAMERA CAPTURE STUDIO FOR ASPIRANT REGISTRATION */}
      {showAspirantCameraModal && (
        <AdminModalFrame
          zIndexClass="z-[60]"
          onClose={() => setShowAspirantCameraModal(null)}
          title="Aspirant Official Photo Registration"
          subtitle="Device Camera · External USB Camera · Phone Camera via QR link"
          icon={<Camera className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="3xl"
          bodyClassName="p-0"
        >
          <ProfessionalCameraCapture
            registrantName={
              showAspirantCameraModal === 'add'
                ? candName.trim() || 'Aspirant'
                : editCandName.trim() || 'Aspirant'
            }
            registrantType="aspirant"
            hideHeader
            onCapture={(capturedPhotoUrl) => {
              if (showAspirantCameraModal === 'add') {
                setCandPhoto(capturedPhotoUrl);
              } else {
                setEditCandPhoto(capturedPhotoUrl);
              }
              setShowAspirantCameraModal(null);
            }}
            onCancel={() => setShowAspirantCameraModal(null)}
          />
        </AdminModalFrame>
      )}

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

    </div>
  );
};
