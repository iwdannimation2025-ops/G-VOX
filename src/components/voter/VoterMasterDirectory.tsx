import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useVoting } from '../../context/VotingContext';
import { Voter } from '../../types';
import { formatNigerianPhone, isValidNigerianPhone } from '../../utils/phoneUtils';
import {
  INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
  isScratchCardMode,
} from '../../utils/votingModeUtils';
import { InactiveWorkflowBanner } from '../common/InactiveWorkflowBanner';
import { getMaskedGovPinDisplay } from '../../utils/votingCodeUtils';
import { formatWat12hDateTime, formatWatShortDate } from '../../utils/watTime';
import {
  Search,
  Eye,
  Edit3,
  UserCheck,
  UserX,
  Trash2,
  Users,
  CheckCircle2,
  Clock,
  Download,
  Printer,
  RefreshCw,
  X,
  Check,
  AlertCircle,
  AlertTriangle,
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  Mail,
  Phone,
  Building,
  Calendar,
  Lock,
  UserPlus,
  Camera,
  Copy,
  Maximize2,
  Shield,
  Database,
  User,
  Upload,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Send,
} from 'lucide-react';
import { PinSlipCard } from '../staff/PinSlipCard';
import { VotersRegisterModal } from './VotersRegisterModal';
import { VoterRegistrationModal } from './VoterRegistrationModal';
import { VoterPhotoCaptureModal } from './VoterPhotoCaptureModal';
import { StatusBadge } from '../admin/StatusBadge';
import { AdminModalFrame } from '../admin/AdminModalFrame';

interface VoterMasterDirectoryProps {
  userRole: 'admin' | 'staff';
  isSuperAdmin?: boolean;
}

export const VoterMasterDirectory: React.FC<VoterMasterDirectoryProps> = ({
  userRole,
  isSuperAdmin = false,
}) => {
  const {
    voters,
    updateVoter,
    toggleVoterStatus,
    deleteVoter,
    regenerateVoterPin,
    election,
    authSession,
    addAuditLog,
    fetchFreshData,
  } = useVoting();

  const directoryContainerRef = useRef<HTMLDivElement>(null);

  // Access Denied Notification State for Staff restrictions
  const [accessDeniedToast, setAccessDeniedToast] = useState<{ show: boolean; message: string; timestamp: number } | null>(null);

  const triggerAccessDeniedNotice = (customMsg?: string) => {
    const msg = customMsg || 'Access Denied. You do not have permission to copy, export, download, or print voter registration records.';
    setAccessDeniedToast({
      show: true,
      message: msg,
      timestamp: Date.now(),
    });
  };

  useEffect(() => {
    if (accessDeniedToast?.show) {
      const timer = setTimeout(() => {
        setAccessDeniedToast(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [accessDeniedToast?.timestamp]);

  // Anti-Copy, Anti-Export, Anti-Print event listeners for Staff users
  useEffect(() => {
    if (userRole !== 'staff') return;

    const handleCopy = (e: ClipboardEvent) => {
      e.preventDefault();
      triggerAccessDeniedNotice();
    };

    const handleContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (directoryContainerRef.current && directoryContainerRef.current.contains(target)) {
        e.preventDefault();
        triggerAccessDeniedNotice();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const isCtrlOrCmd = e.ctrlKey || e.metaKey;
      // Block Ctrl+C / Cmd+C (Copy), Ctrl+Insert (Copy), Ctrl+P / Cmd+P (Print), Ctrl+S (Save)
      if (
        (isCtrlOrCmd && (e.key === 'c' || e.key === 'C')) ||
        (isCtrlOrCmd && (e.key === 'Insert' || e.code === 'Insert')) ||
        (isCtrlOrCmd && (e.key === 'p' || e.key === 'P')) ||
        (isCtrlOrCmd && (e.key === 's' || e.key === 'S'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        triggerAccessDeniedNotice();
      }
    };

    const handleSelectStart = (e: Event) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (directoryContainerRef.current && directoryContainerRef.current.contains(target)) {
        e.preventDefault();
      }
    };

    const handleDragStart = (e: DragEvent) => {
      if (directoryContainerRef.current && directoryContainerRef.current.contains(e.target as HTMLElement)) {
        e.preventDefault();
        triggerAccessDeniedNotice();
      }
    };

    window.addEventListener('copy', handleCopy);
    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('selectstart', handleSelectStart);
    window.addEventListener('dragstart', handleDragStart);

    return () => {
      window.removeEventListener('copy', handleCopy);
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('selectstart', handleSelectStart);
      window.removeEventListener('dragstart', handleDragStart);
    };
  }, [userRole]);

  // Search and Filters State
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending_approval' | 'disabled'>('all');
  const [votingStatusFilter, setVotingStatusFilter] = useState<'all' | 'voted' | 'unvoted'>('all');

  // Modal States
  const [viewVoter, setViewVoter] = useState<Voter | null>(null);
  const [editVoter, setEditVoter] = useState<Voter | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<Voter | null>(null);
  const [activePinSlip, setActivePinSlip] = useState<{ voter: Voter; plainPin: string } | null>(null);
  const [showVotersRegisterModal, setShowVotersRegisterModal] = useState(false);
  const [showRegisterVoterModal, setShowRegisterVoterModal] = useState(false);
  const [photoCaptureVoter, setPhotoCaptureVoter] = useState<Voter | null>(null);
  const [showPhotoCaptureModal, setShowPhotoCaptureModal] = useState(false);
  const [resendingVoterId, setResendingVoterId] = useState<string | null>(null);
  const [smsActionToast, setSmsActionToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleResendRegistrationSms = async (voter: Voter) => {
    if (userRole !== 'admin' || resendingVoterId) return;
    const token = authSession?.token || '';
    const isInitialSend = !voter.registrationSmsStatus || voter.registrationSmsStatus === 'pending';
    setResendingVoterId(voter.id);
    setSmsActionToast(null);
    try {
      const res = await fetch(`/api/admin/registration-sms-notifications/${encodeURIComponent(voter.id)}/resend`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setSmsActionToast({
          type: 'success',
          message:
            data.message ||
            `Registration SMS ${isInitialSend ? 'sent' : 'resent'} to ${voter.name} (${voter.voterId}).`,
        });
        await fetchFreshData(true);
      } else {
        setSmsActionToast({
          type: 'error',
          message: data.message || `Could not ${isInitialSend ? 'send' : 'resend'} registration SMS.`,
        });
      }
    } catch (err: any) {
      setSmsActionToast({
        type: 'error',
        message: err?.message || 'Network error while sending SMS.',
      });
    } finally {
      setResendingVoterId(null);
      setTimeout(() => setSmsActionToast(null), 5000);
    }
  };

  // Profile View Helpers
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isPhotoEnlarged, setIsPhotoEnlarged] = useState(false);

  // Edit Form Fields
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editPin, setEditPin] = useState('');
  const [editPassportPhoto, setEditPassportPhoto] = useState('');
  const [editAccountStatus, setEditAccountStatus] = useState<'active' | 'disabled'>('active');
  const [editError, setEditError] = useState<string | null>(null);

  const handleCopyText = (text: string, fieldName: string) => {
    if (userRole === 'staff') {
      triggerAccessDeniedNotice();
      return;
    }
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  // Open Edit Modal
  const handleOpenEdit = (voter: Voter) => {
    setEditVoter(voter);
    setEditName(voter.name || voter.fullName || '');
    setEditEmail(voter.email || '');
    setEditPhone(voter.phone || voter.phoneNumber || '');
    setEditDept(voter.department || '');
    setEditPin(`${getMaskedGovPinDisplay()} (Protected)`);
    setEditPassportPhoto(voter.passportPhoto || voter.photo || '');
    setEditAccountStatus(voter.status === 'disabled' ? 'disabled' : 'active');
    setEditError(null);
  };

  // Submit Edit Form
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);

    if (!editVoter) return;

    // Validations
    if (!editName.trim()) {
      setEditError('Full Name is required.');
      return;
    }
    if (!editEmail.trim() || !editEmail.includes('@')) {
      setEditError('A valid Email Address is required.');
      return;
    }
    if (!editPhone.trim()) {
      setEditError('Phone Number is required.');
      return;
    }
    if (!isValidNigerianPhone(editPhone)) {
      setEditError('Please enter a valid 11-digit Nigerian phone number (e.g. 08012345678 or +2348012345678).');
      return;
    }
    if (!editDept.trim()) {
      setEditError('Department/Unit is required.');
      return;
    }

    try {
      await updateVoter(editVoter.id, {
        name: editName.trim(),
        fullName: editName.trim(),
        email: editEmail.trim(),
        phone: formatNigerianPhone(editPhone),
        phoneNumber: formatNigerianPhone(editPhone),
        department: editDept.trim(),
        passportPhoto: editPassportPhoto || editVoter.passportPhoto || editVoter.photo,
        photo: editPassportPhoto || editVoter.passportPhoto || editVoter.photo,
        pin: editVoter.pin, // Voting Access Code is strictly immutable once registered
        status: editAccountStatus,
      });

      setEditVoter(null);
    } catch (err: any) {
      setEditError(err.message || 'Failed to update voter record.');
    }
  };

  // Toggle Enable / Disable
  const handleToggleStatus = async (voter: Voter) => {
    const isCurrentlyDisabled = voter?.status === 'disabled';
    const nextStatus = isCurrentlyDisabled ? 'active' : 'disabled';
    const actionWord = isCurrentlyDisabled ? 'enable' : 'disable';

    if (
      window.confirm(
        `Are you sure you want to ${actionWord} the voter account for ${voter?.name || 'Voter'} (${voter?.voterId || ''})?`
      )
    ) {
      try {
        await toggleVoterStatus(voter.id, nextStatus);
      } catch {
        // Error feedback is already displayed via global CRUD notification
      }
    }
  };

  // Delete Action
  const handleDeleteClick = (voter: Voter) => {
    if (userRole !== 'admin') {
      alert('Security Restriction: Only authorized Administrators can permanently delete voter records.');
      return;
    }
    setShowDeleteConfirm(voter);
  };

  const handleConfirmDelete = async () => {
    if (!showDeleteConfirm) return;
    try {
      await deleteVoter(showDeleteConfirm.id);
      setShowDeleteConfirm(null);
    } catch (err: any) {
      alert(err.message || 'Failed to delete voter record.');
    }
  };

  // CSV Export (Voting Access Codes strictly masked — never exported in reports)
  const exportVotersCSV = () => {
    if (userRole === 'staff') {
      triggerAccessDeniedNotice();
      return;
    }
    const sorted = [...voters].filter((v) => v && v.name).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    const headers = ['Voter ID', 'Full Name', 'Email', 'Phone', 'Department', 'Credential Status', 'SMS Delivery', 'Account Status', 'Voting Status', 'Registered At', 'Registered By'];
    
    const rows = sorted.map((v) => [
      `"${v.voterId || ''}"`,
      `"${(v.name || '').replace(/"/g, '""')}"`,
      `"${(v.email || '').replace(/"/g, '""')}"`,
      `"${(v.phone || '').replace(/"/g, '""')}"`,
      `"${(v.department || '').replace(/"/g, '""')}"`,
      `"${v.credentialsActive ? 'ACTIVE' : 'INACTIVE_UNTIL_VOTING'}"`,
      `"${String(v.registrationSmsStatus || 'pending').toUpperCase()}"`,
      `"${(v.status || 'active').toUpperCase()}"`,
      `"${v.hasVoted ? 'VOTED' : 'PENDING'}"`,
      `"${v.registeredAt || ''}"`,
      `"${(v.registeredByStaffName || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `VOTER_MASTER_DIRECTORY_${election.organization.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Memoized Filter Logic for Sub-Millisecond Responsiveness
  const filteredVoters = useMemo(() => {
    return voters.filter((v) => {
      if (!v) return false;
      const term = searchTerm.toLowerCase().trim();
      const nameStr = (v.name || v.fullName || '').toLowerCase();
      const idStr = (v.voterId || '').toLowerCase();
      const emailStr = (v.email || '').toLowerCase();
      const phoneStr = (v.phone || v.phoneNumber || '').toLowerCase();
      const deptStr = (v.department || '').toLowerCase();

      const matchesSearch =
        !term ||
        nameStr.includes(term) ||
        idStr.includes(term) ||
        emailStr.includes(term) ||
        phoneStr.includes(term) ||
        deptStr.includes(term);

      const isAccountDisabled = v.status === 'disabled';
      const isPendingApproval = v.status === 'pending_approval';
      const matchesAccountStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && !isAccountDisabled && !isPendingApproval) ||
        (statusFilter === 'pending_approval' && isPendingApproval) ||
        (statusFilter === 'disabled' && isAccountDisabled);

      const matchesVotingStatus =
        votingStatusFilter === 'all' ||
        (votingStatusFilter === 'voted' && v.hasVoted) ||
        (votingStatusFilter === 'unvoted' && !v.hasVoted);

      return matchesSearch && matchesAccountStatus && matchesVotingStatus;
    });
  }, [voters, searchTerm, statusFilter, votingStatusFilter]);

  // Reset to page 1 whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, votingStatusFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredVoters.length / pageSize));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const activeViewVoter = viewVoter
    ? voters.find((v) => v.id === viewVoter.id || (viewVoter.voterId && v.voterId === viewVoter.voterId)) || viewVoter
    : null;

  // Slice only the visible page
  const paginatedVoters = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredVoters.slice(start, start + pageSize);
  }, [filteredVoters, currentPage, pageSize]);

  const activeCount = useMemo(
    () => voters.filter((v) => v && v.status !== 'disabled' && v.status !== 'pending_approval').length,
    [voters]
  );
  const pendingApprovalCount = useMemo(
    () => voters.filter((v) => v && v.status === 'pending_approval').length,
    [voters]
  );
  const disabledCount = useMemo(() => voters.filter((v) => v && v.status === 'disabled').length, [voters]);
  const votedCount = useMemo(() => voters.filter((v) => v && v.hasVoted).length, [voters]);
  const pendingCount = Math.max(0, voters.length - votedCount);

  const [voterViewMode, setVoterViewMode] = useState<'table' | 'cards'>('table');

  return (
    <div
      ref={directoryContainerRef}
      className={`bg-white border border-[#F36B14]/20 rounded-2xl p-4 sm:p-6 shadow-[0_4px_16px_-6px_rgba(243,107,20,0.08)] space-y-5 ${
        userRole === 'staff' ? 'voter-directory-protected select-none' : ''
      }`}
      style={
        userRole === 'staff'
          ? {
              userSelect: 'none',
              WebkitUserSelect: 'none',
              MozUserSelect: 'none',
              msUserSelect: 'none',
            }
          : undefined
      }
      onCopy={(e) => {
        if (userRole === 'staff') {
          e.preventDefault();
          triggerAccessDeniedNotice();
        }
      }}
      onContextMenu={(e) => {
        if (userRole === 'staff') {
          e.preventDefault();
          triggerAccessDeniedNotice();
        }
      }}
      onDragStart={(e) => {
        if (userRole === 'staff') {
          e.preventDefault();
          triggerAccessDeniedNotice();
        }
      }}
    >
      {/* Top Header - Responsive */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-[#F36B14]/15 pb-4">
        <div>
          <h3 className="text-base sm:text-lg font-extrabold text-[#111111] flex items-center gap-2.5 flex-wrap">
            <Users className="w-5 h-5 text-[#F36B14]" />
            <span>Voter Master Directory</span>
            <span className="text-xs bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/25 px-2.5 py-0.5 rounded-lg font-mono font-bold tabular-nums">
              {voters.length} Registered
            </span>
          </h3>
          <p className="text-xs text-[#111111]/70 mt-1">
            Complete voter registry management with account status control, credential verification, and profile editing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto justify-between lg:justify-end">
          {/* Table / Cards toggle for tablet & desktop */}
          <div className="hidden md:flex items-center bg-[#FFF1E6]/75 border border-[#F36B14]/25 rounded-xl p-1 gap-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setVoterViewMode('table')}
              className={`admin-cmd-btn !rounded-lg px-3 py-1.5 text-xs gap-1 ${
                voterViewMode === 'table'
                  ? 'admin-cmd-btn-primary'
                  : 'admin-cmd-btn-ghost text-[#111111]'
              }`}
              title="Table View"
            >
              <span>Table</span>
            </button>
            <button
              type="button"
              onClick={() => setVoterViewMode('cards')}
              className={`admin-cmd-btn !rounded-lg px-3 py-1.5 text-xs gap-1 ${
                voterViewMode === 'cards'
                  ? 'admin-cmd-btn-primary'
                  : 'admin-cmd-btn-ghost text-[#111111]'
              }`}
              title="Responsive Cards View"
            >
              <span>Cards</span>
            </button>
          </div>

          {/* Register Voter at Office */}
          {(() => {
            const isScratchLocked = isScratchCardMode(election?.votingAuthMode);
            return (
              <button
                type="button"
                disabled={isScratchLocked}
                onClick={() => {
                  if (isScratchLocked) return;
                  setShowRegisterVoterModal(true);
                }}
                className={`admin-cmd-btn px-4 py-2 text-xs font-bold flex items-center gap-2 shrink-0 ${
                  isScratchLocked
                    ? 'bg-neutral-100 text-neutral-400 border border-neutral-200 cursor-not-allowed'
                    : 'admin-cmd-btn-primary cursor-pointer'
                }`}
                title={
                  isScratchLocked
                    ? INACTIVE_REGISTRATION_WORKFLOW_MESSAGE
                    : 'Register Voter at Office (Normal Registered Voters mode)'
                }
              >
                <UserPlus className="w-4 h-4" />
                <span>REGISTER VOTER AT OFFICE</span>
              </button>
            );
          })()}

          {/* Download Voters Register Button - Only Visible to Administrators */}
          {userRole === 'admin' && (
            <button
              type="button"
              onClick={() => setShowVotersRegisterModal(true)}
              className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0"
              title="Preview and download official A4 Portrait Voters Register PDF (alphabetically sorted, S/N, Image/Photo, Full Name, Contact Number, Department/Faculty/Ward/Unit)"
            >
              <Download className="w-4 h-4" />
              <span>Download Voters Register</span>
            </button>
          )}
        </div>
      </div>

      {/* Staff Security Policy Banner */}
      {userRole === 'staff' && (
        <div className="bg-[#FFF1E6]/60 border border-[#F36B14]/20 text-[#111111] p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-semibold">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-[#FFF1E6] text-[#F36B14] rounded-lg border border-[#F36B14]/25 shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <span className="font-bold text-[#111111]">Staff Read-Only Directory View</span>
              <p className="text-[11px] text-[#111111]/70 font-normal mt-0.5">
                Voter registration records cannot be copied, printed, downloaded, or exported to external spreadsheets.
              </p>
            </div>
          </div>
          <StatusBadge status="pending" label="Protected Mode" size="sm" />
        </div>
      )}

      {isScratchCardMode(election?.votingAuthMode) && (
        <InactiveWorkflowBanner
          votingAuthMode={election?.votingAuthMode}
          electionTitle={election?.title}
          processLabel="Office Voter Registration"
        />
      )}

      {/* Stats Summary Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-[#FFF1E6]/50 border border-[#F36B14]/20 rounded-xl p-3.5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-[#111111]/70">Total Registry</p>
            <p className="text-xl font-extrabold text-[#111111] mt-0.5 tabular-nums">{voters.length}</p>
          </div>
          <Users className="w-5 h-5 text-[#F36B14]" />
        </div>

        <div className="bg-[#FFF1E6]/50 border border-[#F36B14]/20 rounded-xl p-3.5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-[#111111]/70">Active Voters</p>
            <p className="text-xl font-extrabold text-[#111111] mt-0.5 tabular-nums">{activeCount}</p>
          </div>
          <UserCheck className="w-5 h-5 text-[#F36B14]" />
        </div>

        <div className="bg-[#FFF1E6] border border-[#F36B14]/25 rounded-xl p-3.5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-[#C2510A]">Disabled Voters</p>
            <p className="text-xl font-extrabold text-[#F36B14] mt-0.5 tabular-nums">{disabledCount}</p>
          </div>
          <UserX className="w-5 h-5 text-[#C2510A]" />
        </div>

        <div className="bg-[#FFF1E6]/50 border border-[#F36B14]/20 rounded-xl p-3.5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-[#111111]/70">Ballots Cast</p>
            <p className="text-xl font-extrabold text-[#F36B14] mt-0.5 tabular-nums">{votedCount} / {voters.length}</p>
          </div>
          <CheckCircle2 className="w-5 h-5 text-[#F36B14]" />
        </div>
      </div>

      {/* Search and Filters Toolbar */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-3 bg-[#FFF1E6]/45 p-3.5 rounded-xl border border-[#F36B14]/20 text-xs">
        {/* Search Input */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#F36B14]" />
          <input
            type="text"
            placeholder="Search voter name, ID, email, phone, dept..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-white border border-[#F36B14]/25 rounded-xl pl-9 pr-8 py-2 text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14] text-xs"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="btn-input-icon absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#111111]/60 hover:text-[#F36B14] rounded-md cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filter Dropdowns */}
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 w-full md:w-auto justify-start md:justify-end">
          {/* Account Status Filter */}
          <div className="flex items-center justify-between sm:justify-start gap-1.5 w-full sm:w-auto">
            <span className="text-[#111111] font-semibold text-[11px] shrink-0">Account:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="flex-1 sm:flex-none bg-white border border-[#F36B14]/25 rounded-xl px-3 py-2 text-[#111111] font-semibold focus:outline-none focus:border-[#F36B14] cursor-pointer text-xs"
            >
              <option value="all">All Accounts ({voters.length})</option>
              <option value="active">Active ({activeCount})</option>
              <option value="pending_approval">Awaiting Approval ({pendingApprovalCount})</option>
              <option value="disabled">Disabled ({disabledCount})</option>
            </select>
          </div>

          {/* Voting Status Filter */}
          <div className="flex items-center justify-between sm:justify-start gap-1.5 w-full sm:w-auto">
            <span className="text-[#111111] font-semibold text-[11px] shrink-0">Voting:</span>
            <select
              value={votingStatusFilter}
              onChange={(e) => setVotingStatusFilter(e.target.value as any)}
              className="flex-1 sm:flex-none bg-white border border-[#F36B14]/25 rounded-xl px-3 py-2 text-[#111111] font-semibold focus:outline-none focus:border-[#F36B14] cursor-pointer text-xs"
            >
              <option value="all">All Ballots</option>
              <option value="unvoted">Pending ({pendingCount})</option>
              <option value="voted">Ballot Cast ({votedCount})</option>
            </select>
          </div>
        </div>
      </div>

      {/* Voters Cards View (Always active on < md smartphones, optional on md+) */}
      <div className={voterViewMode === 'cards' ? 'block' : 'md:hidden'}>
        <div className="space-y-3">
          {paginatedVoters.length === 0 ? (
            <div className="py-10 text-center text-[#111111]/70 bg-[#FFF1E6]/35 rounded-xl border border-dashed border-[#F36B14]/25">
              No voter records matching search or filter criteria.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {paginatedVoters.map((voter) => {
                const isDisabled = voter.status === 'disabled';
                const photoSrc = voter.photoThumbnail || voter.passportPhoto || voter.photo;
                return (
                  <div
                    key={voter.id}
                    className={`bg-white border ${
                      isDisabled ? 'border-[#F36B14]/35 bg-[#FFF1E6]/40' : 'border-[#F36B14]/20'
                    } hover:border-[#F36B14]/45 rounded-2xl p-4 shadow-xs transition hover:shadow-md flex flex-col justify-between gap-3 text-[#111111]`}
                  >
                    {/* Card Top */}
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => setViewVoter(voter)}
                          className="btn-inline-toggle w-12 h-14 rounded-xl overflow-hidden border border-[#F36B14]/25 bg-[#FFF1E6] shrink-0 shadow-xs cursor-pointer hover:ring-2 hover:ring-[#F36B14]/35 transition relative group text-left p-0"
                          title="Click to view complete voter profile and official photograph"
                        >
                          {photoSrc ? (
                            <img
                              src={photoSrc}
                              alt={voter.name}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[#F36B14] font-black text-sm bg-[#FFF1E6]">
                              {(voter.name || 'V').charAt(0).toUpperCase()}
                            </div>
                          )}
                        </button>

                        <div className="min-w-0">
                          <span className="font-mono font-extrabold text-[#C2510A] text-xs block truncate tracking-wide">
                            {voter.voterId}
                          </span>
                          <button
                            type="button"
                            onClick={() => setViewVoter(voter)}
                            className="btn-inline-toggle font-bold text-sm text-[#111111] truncate mt-0.5 hover:text-[#F36B14] cursor-pointer block text-left w-full p-0"
                            title="Click to view complete voter profile"
                          >
                            {voter.name}
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                        {(voter.isCandidateVoter || voter.registrationSource === 'CANDIDATE_REGISTRATION') && (
                          <StatusBadge
                            status="synced"
                            label="Candidate Voter"
                            size="xs"
                          />
                        )}
                        <StatusBadge
                          status={
                            isDisabled
                              ? 'disabled'
                              : voter.status === 'pending_approval'
                              ? 'pending'
                              : 'active'
                          }
                          label={voter.status === 'pending_approval' ? 'Awaiting Approval' : undefined}
                          size="xs"
                        />
                        <StatusBadge
                          status={voter.hasVoted ? 'completed' : 'pending'}
                          label={voter.hasVoted ? 'Voted' : 'Pending'}
                          size="xs"
                        />
                      </div>
                    </div>

                    {/* Card Details */}
                    <div className="bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/15 text-xs space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#111111]/70">Dept/Unit:</span>
                        <span className="font-semibold text-[#111111] truncate max-w-[170px]">
                          {voter.department || 'General'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#111111]/70">Contact:</span>
                        <span className="font-mono text-[#111111] truncate max-w-[170px] tabular-nums">
                          {voter.phone || voter.email || 'N/A'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#F36B14]/15">
                        <span className="text-[#111111]/70">SMS &amp; Access:</span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                              voter.registrationSmsStatus === 'delivered'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : voter.registrationSmsStatus === 'failed' || voter.registrationSmsStatus === 'rejected'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : voter.registrationSmsStatus === 'submitted' || voter.registrationSmsStatus === 'sent'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            SMS: {voter.registrationSmsStatus || 'pending'}
                          </span>
                          <span className="font-mono font-bold text-[#C2510A] bg-white px-2 py-0.5 rounded-md border border-[#F36B14]/20 tabular-nums">
                            {voter.credentialsActive ? 'ACTIVE' : 'INACTIVE'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Card Action Buttons */}
                    <div className="flex items-center justify-between pt-2 border-t border-[#F36B14]/15 gap-1.5 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewVoter(voter)}
                          className="admin-cmd-btn admin-cmd-btn-icon text-[#F36B14]"
                          title="View Profile"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(voter)}
                          className="admin-cmd-btn admin-cmd-btn-icon text-[#111111] hover:text-[#F36B14]"
                          title="Edit Voter"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPhotoCaptureVoter(voter);
                            setShowPhotoCaptureModal(true);
                          }}
                          className="admin-cmd-btn admin-cmd-btn-icon text-[#F36B14]"
                          title="720p Voter Photo Capture & Face Template"
                        >
                          <Camera className="w-4 h-4" />
                        </button>
                        {userRole === 'admin' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteClick(voter)}
                            className="admin-cmd-btn admin-cmd-btn-icon text-[#C2510A]"
                            title="Delete Voter"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {voter.status === 'pending_approval' && userRole === 'admin' && (
                          <button
                            type="button"
                            onClick={() => void toggleVoterStatus(voter.id, 'active')}
                            className="admin-cmd-btn !rounded-lg px-2.5 py-1 text-[11px] gap-1 bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600"
                            title="Approve voter registration and activate voting account"
                          >
                            <UserCheck className="w-3 h-3 shrink-0" />
                            <span>Approve</span>
                          </button>
                        )}
                        {userRole === 'admin' &&
                          voter.status !== 'disabled' &&
                          voter.status !== 'pending_approval' &&
                          (!voter.registrationSmsStatus ||
                            voter.registrationSmsStatus === 'pending' ||
                            voter.registrationSmsStatus === 'failed' ||
                            voter.registrationSmsStatus === 'rejected') && (
                          <button
                            type="button"
                            disabled={resendingVoterId === voter.id}
                            onClick={() => void handleResendRegistrationSms(voter)}
                            className="admin-cmd-btn admin-cmd-btn-orange !rounded-lg px-2.5 py-1 text-[11px] gap-1"
                            title={
                              !voter.registrationSmsStatus || voter.registrationSmsStatus === 'pending'
                                ? 'Send voter registration confirmation & credentials SMS'
                                : 'Resend failed registration confirmation & credentials SMS'
                            }
                          >
                            {!voter.registrationSmsStatus || voter.registrationSmsStatus === 'pending' ? (
                              <Send className={`w-3 h-3 shrink-0 ${resendingVoterId === voter.id ? 'animate-pulse' : ''}`} />
                            ) : (
                              <RefreshCw className={`w-3 h-3 shrink-0 ${resendingVoterId === voter.id ? 'animate-spin' : ''}`} />
                            )}
                            <span>
                              {resendingVoterId === voter.id
                                ? 'Sending...'
                                : !voter.registrationSmsStatus || voter.registrationSmsStatus === 'pending'
                                ? 'Send SMS'
                                : 'Resend SMS'}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setActivePinSlip({
                              voter,
                              plainPin: getMaskedGovPinDisplay(),
                            })
                          }
                          className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg px-2.5 py-1 text-[11px] gap-1"
                          title="Print Accreditation Card"
                        >
                          <Printer className="w-3 h-3 shrink-0" />
                          <span>Credential Slip</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Voters Table (Tablet & Desktop when voterViewMode === 'table') */}
      {voterViewMode === 'table' && (
        <div
          className={`hidden md:block overflow-x-auto text-xs border border-[#F36B14]/20 rounded-2xl bg-white ${
            userRole === 'staff' ? 'select-none voter-directory-protected' : ''
          }`}
          style={
            userRole === 'staff'
              ? {
                  userSelect: 'none',
                  WebkitUserSelect: 'none',
                  MozUserSelect: 'none',
                  msUserSelect: 'none',
                }
              : undefined
          }
        >
          <table
            className={`w-full text-left border-collapse ${
              userRole === 'staff' ? 'select-none voter-directory-protected' : ''
            }`}
            style={
              userRole === 'staff'
                ? {
                    userSelect: 'none',
                    WebkitUserSelect: 'none',
                    MozUserSelect: 'none',
                    msUserSelect: 'none',
                  }
                : undefined
            }
          >
            <thead>
              <tr className="uppercase text-[11px] font-bold tracking-wider bg-[#F36B14] text-white">
                <th className="py-3 px-4">Voter ID</th>
                <th className="py-3 px-4">Full Name & Contact</th>
                <th className="py-3 px-4">Department / Faculty/Ward/Unit</th>
                <th className="py-3 px-4">Credentials &amp; SMS</th>
                <th className="py-3 px-4">Account Status</th>
                <th className="py-3 px-4">Voting Status</th>
                <th className="py-3 px-4">Registered Date</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F36B14]/15">
              {paginatedVoters.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#111111]/70">
                    No voter records matching search or filter criteria.
                  </td>
                </tr>
              ) : (
                paginatedVoters.map((voter) => {
                  const isDisabled = voter.status === 'disabled';
                  const photoSrc = voter.photoThumbnail || voter.passportPhoto || voter.photo;
                  return (
                    <tr
                      key={voter.id}
                      className={`transition hover:bg-[#FFF1E6]/40 ${
                        isDisabled ? 'bg-[#FFF1E6]/50' : ''
                      }`}
                    >
                      {/* Voter ID */}
                      <td className="py-3.5 px-4 font-mono font-extrabold text-[#C2510A] whitespace-nowrap tabular-nums">
                        {voter?.voterId || ''}
                      </td>

                      {/* Name & Contact */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setViewVoter(voter)}
                            className="btn-inline-toggle w-9 h-11 rounded-lg overflow-hidden border border-[#F36B14]/25 bg-[#FFF1E6] shrink-0 cursor-pointer hover:ring-2 hover:ring-[#F36B14]/35 transition group p-0 block"
                            title="Click to view complete voter profile and official photograph"
                          >
                            {photoSrc ? (
                              <img
                                src={photoSrc}
                                alt={voter.name}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[#F36B14] font-bold text-xs bg-[#FFF1E6]">
                                {(voter.name || 'V').charAt(0).toUpperCase()}
                              </div>
                            )}
                          </button>
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => setViewVoter(voter)}
                                className="btn-inline-toggle font-bold text-[#111111] hover:text-[#F36B14] hover:underline cursor-pointer text-left block p-0"
                                title="Click to view complete profile"
                              >
                                {voter.name}
                              </button>
                              {(voter.isCandidateVoter || voter.registrationSource === 'CANDIDATE_REGISTRATION') && (
                                <StatusBadge
                                  status="synced"
                                  label="Candidate Voter"
                                  size="xs"
                                />
                              )}
                            </div>
                            <div className="text-[11px] text-[#111111]/70 flex items-center gap-2 mt-0.5">
                              <span>{voter.email}</span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{voter.phone}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Department / Unit */}
                      <td className="py-3.5 px-4 text-[#111111] font-medium">
                        {voter.constituency || voter.department}
                      </td>

                      {/* Credentials & Registration SMS Status (Code Protected) */}
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1 items-start">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-[#C2510A] bg-[#FFF1E6] border border-[#F36B14]/20 px-2 py-0.5 rounded-md tabular-nums text-[11px]">
                              {getMaskedGovPinDisplay()}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border ${
                                voter.credentialsActive
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {voter.credentialsActive ? 'Active' : 'Locked'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border ${
                                voter.registrationSmsStatus === 'delivered'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : voter.registrationSmsStatus === 'failed' || voter.registrationSmsStatus === 'rejected'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : voter.registrationSmsStatus === 'submitted' || voter.registrationSmsStatus === 'sent'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                              title={voter.registrationSmsError || undefined}
                            >
                              SMS: {voter.registrationSmsStatus || 'pending'}
                            </span>
                            {userRole === 'admin' &&
                              !isDisabled &&
                              voter.status !== 'pending_approval' &&
                              (!voter.registrationSmsStatus ||
                                voter.registrationSmsStatus === 'pending' ||
                                voter.registrationSmsStatus === 'failed' ||
                                voter.registrationSmsStatus === 'rejected') && (
                              <button
                                type="button"
                                disabled={resendingVoterId === voter.id}
                                onClick={() => void handleResendRegistrationSms(voter)}
                                className="px-2 py-0.5 rounded bg-[#F36B14] hover:bg-[#D95A0B] text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                title={
                                  !voter.registrationSmsStatus || voter.registrationSmsStatus === 'pending'
                                    ? 'Send registration confirmation SMS'
                                    : 'Resend failed registration confirmation SMS'
                                }
                              >
                                {!voter.registrationSmsStatus || voter.registrationSmsStatus === 'pending' ? (
                                  <Send className={`w-2.5 h-2.5 ${resendingVoterId === voter.id ? 'animate-pulse' : ''}`} />
                                ) : (
                                  <RefreshCw className={`w-2.5 h-2.5 ${resendingVoterId === voter.id ? 'animate-spin' : ''}`} />
                                )}
                                <span>
                                  {resendingVoterId === voter.id
                                    ? 'Sending...'
                                    : !voter.registrationSmsStatus || voter.registrationSmsStatus === 'pending'
                                    ? 'Send SMS'
                                    : 'Resend'}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Account Status Badge */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StatusBadge
                          status={
                            isDisabled
                              ? 'disabled'
                              : voter.status === 'pending_approval'
                              ? 'pending'
                              : 'active'
                          }
                          label={voter.status === 'pending_approval' ? 'Awaiting Approval' : undefined}
                          size="xs"
                        />
                      </td>

                      {/* Voting Status Badge */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StatusBadge
                          status={voter.hasVoted ? 'completed' : 'pending'}
                          label={voter.hasVoted ? 'Voted' : 'Not Voted'}
                          size="xs"
                        />
                      </td>

                      {/* Registration Date */}
                      <td className="py-3.5 px-4 text-[#111111]/75 text-[11px] whitespace-nowrap font-mono tabular-nums">
                        {voter.registeredAt ? formatWatShortDate(voter.registeredAt) : 'N/A'}
                      </td>

                      {/* Action Buttons */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewVoter(voter)}
                            className="admin-cmd-btn admin-cmd-btn-icon text-[#F36B14]"
                            title="View complete voter profile details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenEdit(voter)}
                            className="admin-cmd-btn admin-cmd-btn-icon text-[#111111] hover:text-[#F36B14]"
                            title="Edit voter information"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setPhotoCaptureVoter(voter);
                              setShowPhotoCaptureModal(true);
                            }}
                            className="admin-cmd-btn admin-cmd-btn-icon text-[#F36B14]"
                            title="Capture 720p Passport Photo & Biometric Face Template"
                          >
                            <Camera className="w-4 h-4" />
                          </button>

                          {voter.status === 'pending_approval' && userRole === 'admin' ? (
                            <button
                              type="button"
                              onClick={() => void toggleVoterStatus(voter.id, 'active')}
                              className="admin-cmd-btn !rounded-lg px-2.5 py-1 text-[11px] gap-1 bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600"
                              title="Approve voter registration and activate voting account"
                            >
                              <UserCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>Approve</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(voter)}
                              className={`admin-cmd-btn !rounded-lg px-2.5 py-1 text-[11px] gap-1 ${
                                isDisabled
                                  ? 'admin-cmd-btn-primary'
                                  : 'admin-cmd-btn-soft'
                              }`}
                              title={isDisabled ? 'Enable voter account' : 'Disable voter account'}
                            >
                              {isDisabled ? (
                                <>
                                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                                  <span>Enable</span>
                                </>
                              ) : (
                                <>
                                  <UserX className="w-3.5 h-3.5 shrink-0" />
                                  <span>Disable</span>
                                </>
                              )}
                            </button>
                          )}

                          {userRole === 'admin' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteClick(voter)}
                              className="admin-cmd-btn admin-cmd-btn-icon text-[#C2510A]"
                              title="Permanently delete voter record from database"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setActivePinSlip({
                                voter,
                                plainPin: getMaskedGovPinDisplay(),
                              })
                            }
                            className="admin-cmd-btn admin-cmd-btn-icon text-[#F36B14]"
                            title="Print official Accreditation Card"
                          >
                            <Printer className="w-4 h-4" />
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
      )}

      {/* High-Performance Pagination Navigation Bar */}
      {filteredVoters.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-[#F36B14]/15 text-xs text-[#111111]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[#111111] font-medium tabular-nums">
              Showing <span className="font-bold text-[#111111]">{(currentPage - 1) * pageSize + 1}</span> to{' '}
              <span className="font-bold text-[#111111]">
                {Math.min(currentPage * pageSize, filteredVoters.length)}
              </span>{' '}
              of <span className="font-bold text-[#F36B14]">{filteredVoters.length}</span> voters
              {filteredVoters.length !== voters.length && ` (${voters.length} total in roll)`}
            </span>
            <div className="flex items-center gap-1.5 ml-2">
              <span className="text-[#111111]/70 text-[11px]">Per page:</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="bg-white border border-[#F36B14]/25 rounded-lg px-2 py-1 text-xs font-bold text-[#111111] focus:outline-none focus:border-[#F36B14] cursor-pointer"
              >
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCurrentPage(1)}
              disabled={currentPage === 1}
              className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
              title="First Page"
            >
              <ChevronsLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
              title="Previous Page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1 px-2">
              <span className="font-semibold text-xs tabular-nums">
                Page <span className="font-bold text-[#F36B14]">{currentPage}</span> of{' '}
                <span className="font-bold">{totalPages}</span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
              title="Next Page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage(totalPages)}
              disabled={currentPage === totalPages}
              className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
              title="Last Page"
            >
              <ChevronsRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* MODAL 1: VIEW COMPLETE VOTER PROFILE & OFFICIAL PASSPORT PHOTOGRAPH */}
      {activeViewVoter && (
        <AdminModalFrame
          onClose={() => {
            setViewVoter(null);
            setIsPhotoEnlarged(false);
          }}
          title="Complete Voter Profile Record"
          subtitle={`G-VOX Official Dossier · ${activeViewVoter.voterId}`}
          icon={<Shield className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="xl"
          bodyClassName="p-4 sm:p-6 space-y-5 text-xs"
          footer={
            <div className="w-full flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    const target = activeViewVoter;
                    setViewVoter(null);
                    handleOpenEdit(target);
                  }}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Edit Profile</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActivePinSlip({
                      voter: activeViewVoter,
                      plainPin: getMaskedGovPinDisplay(),
                    });
                  }}
                  className="admin-cmd-btn admin-cmd-btn-orange px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Voter Card</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setViewVoter(null);
                  setIsPhotoEnlarged(false);
                }}
                className="admin-cmd-btn admin-cmd-btn-surface px-5 py-2 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          }
        >
          {/* Card 1: Official Voter Identity Card with Passport Photo */}
          <div className="bg-[#FFF1E6]/50 rounded-2xl p-4 sm:p-5 border border-[#F36B14]/20 shadow-xs relative overflow-hidden">
                <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                  {/* Passport Photograph Frame */}
                  <div className="flex flex-col items-center gap-2 shrink-0">
                    <div
                      onClick={() => {
                        if (activeViewVoter.passportPhoto || activeViewVoter.photo) {
                          setIsPhotoEnlarged(true);
                        }
                      }}
                      className="w-28 h-36 sm:w-32 sm:h-40 rounded-xl overflow-hidden border-2 border-[#F36B14]/30 bg-white shadow-md relative group cursor-pointer flex items-center justify-center"
                      title={activeViewVoter.passportPhoto || activeViewVoter.photo ? 'Click to inspect full-size photo' : 'No photo uploaded'}
                    >
                      {activeViewVoter.passportPhoto || activeViewVoter.photo ? (
                        <>
                          <img
                            src={activeViewVoter.passportPhoto || activeViewVoter.photo}
                            alt={activeViewVoter.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                            referrerPolicy="no-referrer"
                          />
                          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white gap-1">
                            <Maximize2 className="w-4 h-4 text-white" />
                            <span className="text-[10px] font-bold">Enlarge</span>
                          </div>
                          <div className="absolute bottom-0 inset-x-0 bg-[#F36B14] text-white text-[8px] font-bold text-center py-0.5 tracking-wider uppercase">
                            Passport Photo
                          </div>
                        </>
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-[#F36B14] p-2 text-center bg-[#FFF1E6]">
                          <User className="w-10 h-10 text-[#F36B14] mb-1" />
                          <span className="text-[10px] font-bold text-[#C2510A]">No Photo</span>
                          <span className="text-[9px] text-[#111111]/70">In Database</span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const target = activeViewVoter;
                        setViewVoter(null);
                        setPhotoCaptureVoter(target);
                        setShowPhotoCaptureModal(true);
                      }}
                      className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg text-[11px] px-3 py-1.5 gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                      <span>{activeViewVoter.passportPhoto || activeViewVoter.photo ? 'Retake Photo' : 'Capture Photo'}</span>
                    </button>
                  </div>

                  {/* Primary Voter Identity Details */}
                  <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left w-full">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#C2510A] block">
                        Registered Full Name
                      </span>
                      <h4 className="text-base sm:text-lg font-extrabold text-[#111111] leading-snug">
                        {activeViewVoter.name || activeViewVoter.fullName}
                      </h4>
                    </div>

                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                      {/* Short Voter ID */}
                      <div className="inline-flex items-center gap-1.5 bg-[#F36B14] text-white px-3 py-1 rounded-lg font-mono tabular-nums text-xs font-bold shadow-xs">
                        <span>{activeViewVoter.voterId}</span>
                        <button
                          type="button"
                          onClick={() => handleCopyText(activeViewVoter.voterId, 'voterId')}
                          className="btn-inline-toggle text-white/90 hover:text-white transition cursor-pointer p-0.5 rounded"
                          title="Copy Voter ID"
                        >
                          {copiedField === 'voterId' ? (
                            <Check className="w-3.5 h-3.5 text-white" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {/* Account Status Badge */}
                      {activeViewVoter.status === 'disabled' ? (
                        <span className="px-2.5 py-1 rounded-lg bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/35 text-[10px] font-bold inline-flex items-center gap-1">
                          <UserX className="w-3 h-3 text-[#F36B14]" />
                          Disabled
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg bg-white text-[#111111] border border-[#F36B14]/25 text-[10px] font-bold inline-flex items-center gap-1">
                          <UserCheck className="w-3 h-3 text-[#F36B14]" />
                          Active Voter
                        </span>
                      )}

                      {(activeViewVoter.isCandidateVoter || activeViewVoter.registrationSource === 'CANDIDATE_REGISTRATION') && (
                        <StatusBadge
                          status="synced"
                          label={
                            activeViewVoter.registrationSource === 'CANDIDATE_REGISTRATION'
                              ? 'Candidate Auto-Enrolled Voter'
                              : 'Linked Candidate Voter'
                          }
                          size="xs"
                        />
                      )}

                      {/* Voting Status Badge */}
                      {activeViewVoter.hasVoted ? (
                        <span className="px-2.5 py-1 rounded-lg bg-[#F36B14] text-white text-[10px] font-bold inline-flex items-center gap-1 shadow-2xs">
                          <CheckCircle2 className="w-3 h-3 text-white" />
                          Ballot Cast
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/35 text-[10px] font-bold inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[#F36B14]" />
                          Pending Ballot
                        </span>
                      )}
                    </div>

                    {/* Database Persistence Verified */}
                    <div className="pt-2 flex items-center justify-center sm:justify-start gap-1.5 text-[11px] text-[#111111]/80 font-medium">
                      <Database className="w-3.5 h-3.5 text-[#F36B14]" />
                      <span>Saved in Database:</span>
                      <span className="font-semibold text-[#C2510A]">
                        {activeViewVoter.passportPhoto || activeViewVoter.photo ? 'Photo & Biographical Data Persisted' : 'Biographical Data Persisted'}
                      </span>
                    </div>

                    {/* Polling Unit / Dept */}
                    <div className="pt-0.5 text-[11px] text-[#111111]">
                      <span className="text-[#111111]/70 font-medium">Polling Unit: </span>
                      <span className="font-bold">{activeViewVoter.department || 'General Electoral Roll'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Complete Biographical & Security Tabular Breakdown */}
              <div className="bg-white rounded-2xl border border-[#F36B14]/20 overflow-hidden shadow-xs divide-y divide-[#F36B14]/15">
                <div className="bg-[#FFF1E6]/60 px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-[#111111] flex items-center justify-between">
                  <span>Official Registration Particulars</span>
                  <span className="text-[#C2510A] font-mono tabular-nums">Format: Short ID ({activeViewVoter.voterId})</span>
                </div>

                <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="text-[#111111]/65 font-medium text-[10px] block">Full Legal Name</span>
                    <p className="font-bold text-[#111111] text-xs mt-0.5">{activeViewVoter.name || activeViewVoter.fullName}</p>
                  </div>

                  <div>
                    <span className="text-[#111111]/65 font-medium text-[10px] block">Official Voter ID</span>
                    <p className="font-mono tabular-nums font-bold text-[#111111] text-xs mt-0.5">{activeViewVoter.voterId}</p>
                  </div>

                  <div>
                    <span className="text-[#111111]/65 font-medium text-[10px] block">Gender</span>
                    <p className="font-semibold text-[#111111] text-xs mt-0.5">{activeViewVoter.gender || 'Not Specified'}</p>
                  </div>

                  <div>
                    <span className="text-[#111111]/65 font-medium text-[10px] block">Department / Faculty / Ward</span>
                    <p className="font-semibold text-[#111111] text-xs mt-0.5">{activeViewVoter.department || 'General'}</p>
                  </div>

                  <div>
                    <span className="text-[#111111]/65 font-medium text-[10px] block">Phone Number (+234)</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <p className="font-mono tabular-nums font-semibold text-[#111111] text-xs">{activeViewVoter.phone || activeViewVoter.phoneNumber || 'N/A'}</p>
                      {activeViewVoter.phone && (
                        <button
                          type="button"
                          onClick={() => handleCopyText(activeViewVoter.phone || '', 'phone')}
                          className="admin-cmd-btn admin-cmd-btn-icon !min-w-[1.5rem] !min-h-[1.5rem] !p-1 text-[#F36B14]"
                          title="Copy Phone Number"
                        >
                          {copiedField === 'phone' ? (
                            <Check className="w-3 h-3 text-[#F36B14]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <span className="text-[#111111]/65 font-medium text-[10px] block">Email Address</span>
                    <p className="font-semibold text-[#111111] text-xs mt-0.5 truncate">{activeViewVoter.email || 'N/A'}</p>
                  </div>
                </div>

                {/* Protected Credentials & SMS Status Row */}
                <div className="p-3.5 bg-[#FFF1E6]/45 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-[#111111] font-bold flex items-center gap-1 text-xs">
                      <KeyRound className="w-3.5 h-3.5 text-[#F36B14]" />
                      <span>G-VOX Voting Access Code &amp; SMS Status</span>
                    </span>
                    <p className="text-[10px] text-[#111111]/70">
                      G-VOX Voting Access Codes are stored securely hashed and delivered solely via the voter&apos;s SMS. Login access{' '}
                      {activeViewVoter.credentialsActive ? 'is currently ACTIVE.' : 'remains INACTIVE until the official voting date.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono tabular-nums font-black text-xs text-[#C2510A] bg-white px-3 py-1 rounded-xl border border-[#F36B14]/20">
                      {getMaskedGovPinDisplay()} (Protected)
                    </span>
                    <span
                      className={`px-2.5 py-1 rounded-xl text-[10px] font-bold uppercase border ${
                        activeViewVoter.registrationSmsStatus === 'delivered'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : activeViewVoter.registrationSmsStatus === 'failed' ||
                            activeViewVoter.registrationSmsStatus === 'rejected'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : activeViewVoter.registrationSmsStatus === 'submitted' ||
                            activeViewVoter.registrationSmsStatus === 'sent'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      SMS: {activeViewVoter.registrationSmsStatus || 'pending'}
                    </span>
                    {userRole === 'admin' &&
                      activeViewVoter.status !== 'disabled' &&
                      activeViewVoter.status !== 'pending_approval' &&
                      (!activeViewVoter.registrationSmsStatus ||
                        activeViewVoter.registrationSmsStatus === 'pending' ||
                        activeViewVoter.registrationSmsStatus === 'failed' ||
                        activeViewVoter.registrationSmsStatus === 'rejected') && (
                      <button
                        type="button"
                        disabled={resendingVoterId === activeViewVoter.id}
                        onClick={() => void handleResendRegistrationSms(activeViewVoter)}
                        className="admin-cmd-btn admin-cmd-btn-orange px-3 py-1 text-[11px] font-bold gap-1"
                      >
                        {!activeViewVoter.registrationSmsStatus || activeViewVoter.registrationSmsStatus === 'pending' ? (
                          <Send className={`w-3 h-3 ${resendingVoterId === activeViewVoter.id ? 'animate-pulse' : ''}`} />
                        ) : (
                          <RefreshCw className={`w-3 h-3 ${resendingVoterId === activeViewVoter.id ? 'animate-spin' : ''}`} />
                        )}
                        <span>
                          {resendingVoterId === activeViewVoter.id
                            ? 'Sending...'
                            : !activeViewVoter.registrationSmsStatus || activeViewVoter.registrationSmsStatus === 'pending'
                            ? 'Send SMS'
                            : 'Resend SMS'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Audit & Device Metadata */}
                <div className="p-3.5 bg-white space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#111111]/70 font-medium flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#F36B14]" /> Registration Timestamp
                    </span>
                    <span className="font-semibold text-[#111111] tabular-nums">
                      {activeViewVoter.registeredAt ? formatWat12hDateTime(activeViewVoter.registeredAt, { shortMonth: true }) : 'Official Register'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#111111]/70 font-medium flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#F36B14]" /> Accrediting Officer
                    </span>
                    <span className="font-semibold text-[#111111]">{activeViewVoter.registeredByStaffName || 'Electoral Officer'}</span>
                  </div>

                  {(activeViewVoter.isCandidateVoter || activeViewVoter.registrationSource === 'CANDIDATE_REGISTRATION' || activeViewVoter.linkedCandidateName) && (
                    <div className="flex items-center justify-between text-[11px] bg-[#FFF1E6]/50 px-2.5 py-1.5 rounded-xl border border-[#F36B14]/20">
                      <span className="text-[#111111]/80 font-semibold flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-[#F36B14]" /> Registration Source
                      </span>
                      <span className="font-bold text-[#C2510A] text-right">
                        {activeViewVoter.registrationSource === 'CANDIDATE_REGISTRATION'
                          ? 'Candidate Privilege (Auto-Enrolled)'
                          : 'Existing Voter Linked to Candidate'}
                        {activeViewVoter.linkedCandidateName ? ` · ${activeViewVoter.linkedCandidateName}` : ''}
                      </span>
                    </div>
                  )}

                  {activeViewVoter.hasVoted && activeViewVoter.votedAt && (
                    <div className="flex items-center justify-between text-[11px] bg-[#FFF1E6]/60 p-2 rounded-xl border border-[#F36B14]/20">
                      <span className="text-[#111111] font-bold flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#F36B14]" /> Ballot Verification Cast At
                      </span>
                      <span className="font-mono tabular-nums font-bold text-[#C2510A]">
                        {formatWat12hDateTime(activeViewVoter.votedAt, { shortMonth: true })}
                      </span>
                    </div>
                  )}
                </div>
              </div>
        </AdminModalFrame>
      )}

      {/* FULL-SIZE PHOTO LIGHTBOX MODAL */}
      {isPhotoEnlarged && activeViewVoter && (activeViewVoter.passportPhoto || activeViewVoter.photo) && (
        <AdminModalFrame
          onClose={() => setIsPhotoEnlarged(false)}
          zIndexClass="z-[60]"
          allowBackdropClose
          title={activeViewVoter.name || activeViewVoter.fullName || 'Official Passport Photograph'}
          subtitle={`Voter ID: ${activeViewVoter.voterId} · Database Persisted`}
          icon={<Camera className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="md"
          bodyClassName="p-4 bg-[#111111] flex flex-col items-center space-y-3"
          footer={
            <div className="w-full flex items-center justify-between gap-2 text-xs">
              <span className="text-[#111111]/70 font-medium">Official Passport Photograph</span>
              <button
                type="button"
                onClick={() => setIsPhotoEnlarged(false)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Close Preview
              </button>
            </div>
          }
        >
          <div className="w-full rounded-xl overflow-hidden border-2 border-[#F36B14] bg-white shadow-inner flex items-center justify-center">
            <img
              src={activeViewVoter.passportPhoto || activeViewVoter.photo}
              alt="Full Passport Photo"
              className="w-full h-auto max-h-[65dvh] object-contain"
              referrerPolicy="no-referrer"
            />
          </div>
        </AdminModalFrame>
      )}

      {/* MODAL 2: EDIT VOTER INFORMATION */}
      {editVoter && (
        <AdminModalFrame
          onClose={() => setEditVoter(null)}
          title="Edit Voter Information"
          subtitle={`Voter ID: ${editVoter?.voterId || ''}`}
          icon={<Edit3 className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="lg"
          bodyClassName="p-4 sm:p-6"
          footer={
            <div className="w-full flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditVoter(null)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="edit-voter-directory-form"
                className="admin-cmd-btn admin-cmd-btn-orange px-6 py-2 text-xs font-bold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          }
        >
          <form id="edit-voter-directory-form" onSubmit={handleSaveEdit} className="space-y-4 text-xs">
            {editError && (
              <div className="p-3 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/35 text-[#C2510A] flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                <span>{editError}</span>
              </div>
            )}

              {/* Full Name */}
              <div className="space-y-1">
                <label className="block text-[#111111] font-bold">Full Name *</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20 text-xs font-semibold"
                />
              </div>

              {/* Email & Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[#111111] font-bold">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20 text-xs font-semibold"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[#111111] font-bold flex items-center justify-between">
                    <span>Phone Number *</span>
                    <span className="text-[10px] text-[#111111]/65 font-normal">+234 format</span>
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    data-phone-input="true"
                    data-keep-case="true"
                    required
                    placeholder="08012345678 or +2348012345678"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    onBlur={() => {
                      if (editPhone.trim()) {
                        setEditPhone(formatNigerianPhone(editPhone));
                      }
                    }}
                    className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3.5 py-2.5 text-[#111111] font-mono tabular-nums focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20 text-xs font-semibold"
                  />
                </div>
              </div>

              {/* Department & Voting Access Code */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[#111111] font-bold">Department / Faculty / Ward / Unit *</label>
                  <input
                    type="text"
                    required
                    value={editDept}
                    onChange={(e) => setEditDept(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20 text-xs font-semibold"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="block text-[#111111] font-bold">G-VOX Voting Access Code</label>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#C2510A] bg-[#FFF1E6] border border-[#F36B14]/25 px-2 py-0.5 rounded-lg">
                      <Lock className="w-2.5 h-2.5" />
                      Read-Only
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      name="pin"
                      readOnly
                      tabIndex={-1}
                      value={editPin}
                      className="w-full bg-[#FFF1E6]/55 border border-[#F36B14]/20 rounded-xl px-3.5 py-2.5 text-[#111111] font-mono tabular-nums font-bold text-xs cursor-not-allowed select-all focus:outline-none"
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 text-[#F36B14]">
                      <Lock className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <p className="text-[10px] text-[#111111]/70 leading-tight">
                    Your G-VOX Voting Access Code is permanently assigned upon registration and cannot be modified here to protect ballot confidentiality.
                  </p>
                </div>
              </div>

              {/* Passport Photograph */}
              <div className="space-y-1.5 pt-2 border-t border-[#F36B14]/15">
                <label className="block text-[#111111] font-bold">Voter Passport Photograph</label>
                <div className="flex items-center gap-3 bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/20">
                  <div className="w-14 h-18 rounded-xl overflow-hidden border-2 border-[#F36B14]/25 bg-white shrink-0 shadow-xs flex items-center justify-center">
                    {editPassportPhoto ? (
                      <img src={editPassportPhoto} alt="Voter" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <User className="w-6 h-6 text-[#F36B14]" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <p className="text-[11px] text-[#111111]/80 font-medium">
                      {editPassportPhoto ? 'Passport photograph attached and will be updated in database.' : 'No photograph attached for this voter.'}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoCaptureVoter(editVoter);
                          setShowPhotoCaptureModal(true);
                        }}
                        className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg px-3 py-1.5 text-xs gap-1.5"
                      >
                        <Camera className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                        <span>Camera / Upload &amp; Crop</span>
                      </button>
                      {editPassportPhoto && (
                        <button
                          type="button"
                          onClick={() => setEditPassportPhoto('')}
                          className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg px-2.5 py-1.5 text-xs"
                        >
                          Remove Photo
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Account Status */}
              <div className="space-y-1 pt-2 border-t border-[#F36B14]/15">
                <label className="block text-[#111111] font-bold">Account Access Status *</label>
                <select
                  value={editAccountStatus}
                  onChange={(e) => setEditAccountStatus(e.target.value as any)}
                  className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3.5 py-2.5 text-[#111111] font-semibold focus:outline-none focus:border-[#F36B14] cursor-pointer text-xs"
                >
                  <option value="active">Active (Login & Voting Permitted)</option>
                  <option value="disabled">Disabled (Login & Voting Access Revoked)</option>
                </select>
              </div>

            </form>
        </AdminModalFrame>
      )}

      {/* MODAL 3: PERMANENT DELETE CONFIRMATION DIALOG */}
      {showDeleteConfirm && (
        <AdminModalFrame
          onClose={() => setShowDeleteConfirm(null)}
          title="Confirm Permanent Deletion"
          subtitle="Irreversible Electoral Registry Removal"
          icon={<Trash2 className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="md"
          bodyClassName="p-5 sm:p-6 space-y-4"
          footer={
            <div className="w-full flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(null)}
                className="admin-cmd-btn admin-cmd-btn-surface flex-1 py-2.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="admin-cmd-btn admin-cmd-btn-primary flex-1 py-2.5 text-xs"
              >
                Permanently Delete Record
              </button>
            </div>
          }
        >
          <p className="text-xs text-[#C2510A] font-semibold bg-[#FFF1E6] p-3.5 rounded-xl border border-[#F36B14]/25 leading-relaxed">
            Are you sure you want to permanently delete this voter record? This action cannot be undone.
          </p>

          <div className="bg-[#FFF1E6]/45 border border-[#F36B14]/20 p-4 rounded-xl text-xs space-y-1.5 font-mono text-[#111111]">
            <p><strong className="text-[#C2510A]">Voter ID:</strong> {showDeleteConfirm?.voterId || ''}</p>
            <p><strong className="text-[#C2510A]">Full Name:</strong> {showDeleteConfirm?.name || ''}</p>
            <p><strong className="text-[#C2510A]">Email:</strong> {showDeleteConfirm?.email || ''}</p>
          </div>
        </AdminModalFrame>
      )}

      {/* CREDENTIAL SLIP MODAL */}
      {activePinSlip && (
        <PinSlipCard
          voter={activePinSlip.voter}
          plainPin={activePinSlip.plainPin}
          onClose={() => setActivePinSlip(null)}
        />
      )}

      {/* OFFICIAL VOTERS REGISTER MODAL */}
      {showVotersRegisterModal && (
        <VotersRegisterModal
          voters={voters}
          election={election}
          onClose={() => setShowVotersRegisterModal(false)}
        />
      )}

      {/* BIOMETRIC VOTER REGISTRATION MODAL */}
      {showRegisterVoterModal && (
        <VoterRegistrationModal
          onClose={() => setShowRegisterVoterModal(false)}
          onRegisteredSuccess={(voter, pin) => {
            setActivePinSlip({ voter, plainPin: pin });
          }}
        />
      )}

      {/* 720p VOTER PHOTO CAPTURE TERMINAL MODAL */}
      {showPhotoCaptureModal && (
        <VoterPhotoCaptureModal
          voterId={photoCaptureVoter?.voterId || photoCaptureVoter?.id || (voters[0]?.voterId ?? 'UNASSIGNED')}
          voterName={photoCaptureVoter?.name || 'Voter Profile'}
          currentPassportPhoto={photoCaptureVoter?.passportPhoto || photoCaptureVoter?.photo}
          onClose={() => {
            setShowPhotoCaptureModal(false);
            setPhotoCaptureVoter(null);
          }}
          onCaptureSuccess={async (result) => {
            const target = photoCaptureVoter || voters.find((v) => v.voterId === result.voterId) || voters[0];
            if (target) {
              await updateVoter(target.id || target.voterId, {
                passportPhoto: result.passportPhoto,
                photo: result.passportPhoto,
                faceTemplate: result.faceTemplate,
                facialTemplate: result.faceTemplate,
                faceEmbedding: result.faceEmbedding,
                faceCaptured: true,
                cameraDeviceUsed: result.deviceInformation,
                captureDate: result.captureDate,
                captureTime: result.captureTime,
                registrationOfficerId: result.registrationOfficerId,
              });
              if (editVoter && (editVoter.id === target.id || editVoter.voterId === target.voterId)) {
                setEditPassportPhoto(result.passportPhoto);
              }
            }
            setShowPhotoCaptureModal(false);
            setPhotoCaptureVoter(null);
          }}
        />
      )}

      {/* ACCESS DENIED SECURITY TOAST NOTIFICATION FOR STAFF */}
      {accessDeniedToast?.show && (
        <div className="fixed bottom-6 right-6 z-50 max-w-md bg-white border-2 border-[#F36B14]/35 rounded-2xl p-4 shadow-2xl animate-in slide-in-from-bottom-5 fade-in duration-200">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FFF1E6] text-[#F36B14] flex items-center justify-center shrink-0 border border-[#F36B14]/25">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="space-y-1 flex-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black text-[#C2510A] uppercase tracking-wider">
                  Access Restriction Policy
                </span>
                <button
                  onClick={() => setAccessDeniedToast(null)}
                  className="admin-cmd-btn admin-cmd-btn-icon !min-w-[1.75rem] !min-h-[1.75rem] !p-1 text-[#111111]/70 hover:text-[#F36B14]"
                  title="Dismiss notification"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs font-bold text-[#111111] leading-snug">
                {accessDeniedToast.message}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* REGISTRATION SMS RESEND STATUS TOAST */}
      {smsActionToast && (
        <div
          className={`fixed bottom-6 left-6 z-50 max-w-md bg-white border-2 rounded-2xl p-4 shadow-2xl animate-in slide-in-from-bottom-5 fade-in duration-200 ${
            smsActionToast.type === 'success' ? 'border-emerald-300' : 'border-red-300'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                smsActionToast.type === 'success'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-red-50 text-red-700 border-red-200'
              }`}
            >
              {smsActionToast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <AlertCircle className="w-4 h-4" />
              )}
            </div>
            <div className="space-y-1 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-[#111111]">
                  Registration SMS Notification
                </span>
                <button
                  type="button"
                  onClick={() => setSmsActionToast(null)}
                  className="admin-cmd-btn admin-cmd-btn-icon !min-w-[1.5rem] !min-h-[1.5rem] !p-1 text-[#111111]/70 hover:text-[#F36B14]"
                  title="Dismiss notification"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs font-semibold text-[#111111]/85 leading-snug">
                {smsActionToast.message}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
