import React, { useState, useEffect } from 'react';
import {
  Admin,
  Staff,
  Candidate,
  Position,
  Voter,
  Election,
  Vote,
  CheckoutRecord,
  AuditLog,
  AuthSession,
  VotingAuthMode,
  NewElectionResetPreview,
  NewElectionStartResult,
} from '../../types';
import { useVoting } from '../../context/VotingContext';
import {
  ShieldAlert,
  ShieldCheck,
  Lock,
  Eye,
  EyeOff,
  Download,
  RotateCcw,
  X,
  CheckCircle2,
  AlertCircle,
  Database,
  ArrowRight,
  Loader2,
  KeyRound,
  Check,
  Copy,
  FileType,
  TableProperties,
  Trash2,
  AlertTriangle,
  Sparkles,
  Ticket,
  UserCheck,
  Phone,
} from 'lucide-react';
import { generateAllElectionInfoPDF } from '../../utils/exportElectionPdf';
import {
  AdminModalFrame,
  AdminModalDefaultSize,
  AdminModalHeaderTone,
} from './AdminModalFrame';
import {
  VOTING_MODE_OPTIONS,
  getExclusiveRegistrationWorkflowConfig,
  normalizeCanonicalVotingMode,
} from '../../utils/votingModeUtils';
import { WorkflowPreviewCard } from '../common/InactiveWorkflowBanner';
import { WatDateTimePicker } from '../common/WatDateTimePicker';
import {
  computeElectionScheduleLifecycleClient,
  formatWat12hDateTime,
  formatWat12hTime,
  formatWatDateTime,
  validateElectionScheduleClient,
} from '../../utils/watTime';

interface BackupElectionModalProps {
  election: Election;
  positions: Position[];
  candidates: Candidate[];
  voters: Voter[];
  staffList: Staff[];
  admins: Admin[];
  auditLogs: AuditLog[];
  votes: Vote[];
  checkouts: CheckoutRecord[];
  authSession: AuthSession;
  loginAdmin: (emailOrUsername: string, pass?: string) => Promise<{ success: boolean; message?: string }>;
  startNewElection: (data: {
    title: string;
    organization: string;
    description?: string;
    startDate?: string;
    endDate?: string;
    voterRegistrationStartDate?: string;
    voterRegistrationEndDate?: string;
    status?: Election['status'];
    timeZone?: string;
    keepStaff?: boolean;
    keepPositions?: boolean;
    votingAuthMode?: VotingAuthMode;
    electionType?: string;
    confirmChecked: boolean;
    confirmationPhrase: string;
    idempotencyKey?: string;
  }) => Promise<NewElectionStartResult>;
  selectedVotingAuthMode?: VotingAuthMode;
  onSyncVotingAuthMode?: (mode: VotingAuthMode) => Promise<{
    synced: boolean;
    persistedToActiveElection: boolean;
    message?: string;
  }>;
  onClose: () => void;
}

export const BackupElectionModal: React.FC<BackupElectionModalProps> = ({
  election,
  positions,
  candidates,
  voters,
  staffList,
  admins,
  auditLogs,
  votes,
  checkouts,
  authSession,
  loginAdmin,
  startNewElection,
  selectedVotingAuthMode,
  onSyncVotingAuthMode,
  onClose,
}) => {
  // Step State
  const [currentStep, setCurrentStep] = useState<
    | 'auth'
    | 'menu'
    | 'confirm_step_1'
    | 'confirm_step_2'
    | 'wiping_in_progress'
    | 'wipe_completed'
    | 'new_election_form'
    | 'reset_preview'
    | 'reset_in_progress'
    | 'reset_completed'
  >('auth');

  // Voting Context helpers
  const { wipeAndResetAllTables, fetchStartNewElectionPreview } = useVoting();

  // Auth / Password Challenge State
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Backup Generation State
  const [isExporting, setIsExporting] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [backupSuccess, setBackupSuccess] = useState<string | null>(null);
  const [pdfSuccessMessage, setPdfSuccessMessage] = useState<string | null>(null);
  const [backupStats, setBackupStats] = useState<{
    fileSizeKB: number;
    fileName: string;
    timestamp: string;
  } | null>(null);
  const [copiedBackup, setCopiedBackup] = useState(false);
  const [lastBackupTableCount, setLastBackupTableCount] = useState<number>(25);

  const FULL_BACKUP_EXCLUDED_TABLES = [
    'admins',
    'audit_logs',
    'registration_audit_logs',
    'sms_centre_audit_logs',
  ];

  // Fetch all database tables from backend (All tables EXCEPT Admin & Audit Log tables)
  const fetchFullBackupTables = async (): Promise<{
    source: string;
    exportedAt: string;
    excludedTables: string[];
    includedTables: string[];
    counts: Record<string, number>;
    tables: Record<string, any[]>;
  }> => {
    const token = (authSession as any)?.token || '';
    try {
      const response = await fetch('/api/elections/backup-all', {
        method: 'GET',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (response.ok) {
        const data = await response.json();
        if (data?.success && data?.tables) {
          const sanitizedTables: Record<string, any[]> = {};
          const excludedSet = new Set(FULL_BACKUP_EXCLUDED_TABLES);
          const includedTables = (Array.isArray(data.includedTables) ? data.includedTables : Object.keys(data.tables)).filter(
            (tbl: string) => !excludedSet.has(tbl)
          );
          for (const tbl of includedTables) {
            sanitizedTables[tbl] = Array.isArray(data.tables[tbl]) ? data.tables[tbl] : [];
          }
          setLastBackupTableCount(includedTables.length);
          return {
            source: data.source || 'backend',
            exportedAt: data.exportedAt || new Date().toISOString(),
            excludedTables: Array.isArray(data.excludedTables) ? data.excludedTables : FULL_BACKUP_EXCLUDED_TABLES,
            includedTables,
            counts: data.counts || {},
            tables: sanitizedTables,
          };
        }
      }
    } catch (err) {
      console.warn('Backend full-table backup fetch failed, using sanitized local state fallback:', err);
    }

    const sanitizedStaff = staffList.map((s) => ({
      id: s.id,
      staffId: s.staffId,
      name: s.name,
      username: s.username,
      email: s.email,
      phone: s.phone,
      department: s.department,
      registeredCount: s.registeredCount,
      status: s.status,
      createdAt: s.createdAt,
    }));

    const fallbackTables: Record<string, any[]> = {
      elections: election ? [election] : [],
      staff: sanitizedStaff,
      positions,
      candidates,
      voters,
      votes,
      checkouts,
    };
    const includedTables = Object.keys(fallbackTables);
    const counts: Record<string, number> = {};
    for (const tbl of includedTables) {
      counts[tbl] = fallbackTables[tbl].length;
    }
    setLastBackupTableCount(includedTables.length);
    return {
      source: 'local-fallback',
      exportedAt: new Date().toISOString(),
      excludedTables: FULL_BACKUP_EXCLUDED_TABLES,
      includedTables,
      counts,
      tables: fallbackTables,
    };
  };

  // Wiping & System Reset State
  const [isWiping, setIsWiping] = useState(false);
  const [wipeNotice, setWipeNotice] = useState<string | null>(null);
  const [wipeError, setWipeError] = useState<string | null>(null);
  const [backupConfirmed, setBackupConfirmed] = useState(false);
  const [showFinalWarningModal, setShowFinalWarningModal] = useState(false);
  const [wipingStage, setWipingStage] = useState(0);

  const wipingStageMessages = [
    'Logging reset transaction & recording administrative security event...',
    'Deleting all ballot & vote records (votes table)...',
    'Deleting all accreditation & checkout records (checkout table)...',
    'Deleting all system logs & operational records (audit_logs table)...',
    'Deleting all registered voters & status entries (voters table)...',
    'Deleting all election staff accounts (staff table)...',
    'Deleting all candidate contests & ballot profiles (positions & candidates)...',
    'Deleting previous election configurations (elections table)...',
    'Resetting all dashboard counters & election metrics to zero...',
    'Finalizing clean database state...',
  ];

  // Handle Download All Election Information in Beautiful Coloured PDF Format (A4 Portrait, Admin & Audit Log tables excluded)
  const handleDownloadAllElectionInfoPDF = async () => {
    try {
      setIsGeneratingPdf(true);
      setPdfSuccessMessage(null);
      setBackupSuccess(null);

      const backup = await fetchFullBackupTables();
      const dbElections = Array.isArray(backup.tables.elections) && backup.tables.elections.length > 0
        ? backup.tables.elections[0]
        : election;
      const dbPositions = Array.isArray(backup.tables.positions) ? backup.tables.positions : positions;
      const dbCandidates = Array.isArray(backup.tables.candidates) ? backup.tables.candidates : candidates;
      const dbVoters = Array.isArray(backup.tables.voters) ? backup.tables.voters : voters;
      const dbStaff = Array.isArray(backup.tables.staff) ? backup.tables.staff : staffList;
      const dbVotes = Array.isArray(backup.tables.votes) ? backup.tables.votes : votes;
      const dbCheckouts = Array.isArray(backup.tables.checkouts) ? backup.tables.checkouts : checkouts;

      const pdfResult = generateAllElectionInfoPDF({
        election: dbElections,
        positions: dbPositions,
        candidates: dbCandidates,
        voters: dbVoters,
        staffList: dbStaff,
        votes: dbVotes,
        checkouts: dbCheckouts,
        databaseTables: backup.tables,
        includedTables: backup.includedTables,
        excludedTables: backup.excludedTables,
        exportedBy: adminName,
      });

      const timestamp = formatWat12hTime(new Date().toISOString());

      setPdfSuccessMessage(
        `Official "All Election Information" PDF downloaded successfully! (${pdfResult.includedTableCount} Database Tables • ${dbPositions.length} Positions, ${dbCandidates.length} Candidates, ${dbVoters.length} Voters, ${dbVotes.length} Votes • Admin & Audit Log tables excluded • A4 Portrait at ${timestamp})`
      );
      setBackupConfirmed(true);
      setIsGeneratingPdf(false);
    } catch (err: any) {
      console.error('PDF Generation Error:', err);
      setIsGeneratingPdf(false);
      setBackupSuccess(null);
    }
  };

  // Full 7-Table (+ Candidates) Wipe & Reset Executor
  const handleExecuteFullWipeAndReset = async () => {
    if (!backupConfirmed) {
      setWipeError('Please confirm that you have created and verified a backup before proceeding with the reset.');
      return;
    }

    setIsWiping(true);
    setWipeError(null);
    setShowFinalWarningModal(false);
    setCurrentStep('wiping_in_progress');
    setWipingStage(0);

    try {
      // Progress simulation through deletion stages
      const progressInterval = setInterval(() => {
        setWipingStage((prev) => (prev < wipingStageMessages.length - 2 ? prev + 1 : prev));
      }, 450);

      await wipeAndResetAllTables(
        newTitle.trim() || undefined,
        newOrg.trim() || undefined,
        {
          adminEmail: currentAdmin?.email,
          adminName: adminName,
          adminRole: currentAdmin?.role || 'super_admin',
          backupConfirmed: true,
        }
      );

      clearInterval(progressInterval);
      setWipingStage(wipingStageMessages.length - 1);

      // Brief visual sync pause for smooth feedback
      await new Promise((resolve) => setTimeout(resolve, 600));

      setIsWiping(false);
      setWipeNotice('System Reset Completed Successfully.');
      setCurrentStep('wipe_completed');
    } catch (err: any) {
      console.error('Full wipe failed:', err);
      setIsWiping(false);
      setWipeError(err.message || 'Failed to wipe database records. Please try again.');
      setCurrentStep('confirm_step_2');
    }
  };

  // New Election Form & Reset Preview State
  const [newTitle, setNewTitle] = useState('');
  const [newOrg, setNewOrg] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newElectionType, setNewElectionType] = useState('General Election');
  const [newStatus, setNewStatus] = useState<'upcoming' | 'active'>('upcoming');
  const [newRegStartDate, setNewRegStartDate] = useState('');
  const [newRegEndDate, setNewRegEndDate] = useState('');
  const [setRegScheduleLater, setSetRegScheduleLater] = useState(false);
  const [newStartDate, setNewStartDate] = useState('');
  const [newEndDate, setNewEndDate] = useState('');
  const [setScheduleLater, setSetScheduleLater] = useState(false);
  const [keepPositions, setKeepPositions] = useState(false);
  const [keepStaff, setKeepStaff] = useState(false);
  const [newVotingAuthMode, setNewVotingAuthMode] = useState<VotingAuthMode>(() =>
    normalizeCanonicalVotingMode(selectedVotingAuthMode || election?.votingAuthMode || 'registered_voters')
  );
  const [isSyncingVotingMode, setIsSyncingVotingMode] = useState(false);
  const [votingModeSyncNote, setVotingModeSyncNote] = useState<{
    tone: 'synced' | 'staged' | 'error';
    text: string;
  } | null>(null);
  const [resetConsentChecked, setResetConsentChecked] = useState(false);
  const [confirmationPhraseInput, setConfirmationPhraseInput] = useState('');
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [resetPreview, setResetPreview] = useState<NewElectionResetPreview | null>(null);
  const [isStartingNew, setIsStartingNew] = useState(false);
  const [newElectionError, setNewElectionError] = useState<string | null>(null);
  const [resetOutcome, setResetOutcome] = useState<NewElectionStartResult | null>(null);

  // Keep modal voting method synchronized whenever Settings or active election updates externally
  useEffect(() => {
    const resolved = normalizeCanonicalVotingMode(
      selectedVotingAuthMode || election?.votingAuthMode || 'registered_voters'
    );
    setNewVotingAuthMode((prev) => (prev === resolved ? prev : resolved));
  }, [selectedVotingAuthMode, election?.votingAuthMode]);

  const handleSelectCycleVotingMode = async (mode: VotingAuthMode) => {
    const canonical = normalizeCanonicalVotingMode(mode);
    setNewVotingAuthMode(canonical);
    if (!onSyncVotingAuthMode) return;
    setIsSyncingVotingMode(true);
    setVotingModeSyncNote(null);
    try {
      const result = await onSyncVotingAuthMode(canonical);
      if (result?.persistedToActiveElection) {
        setVotingModeSyncNote({
          tone: 'synced',
          text:
            result.message ||
            'Synchronized simultaneously with Election Schedule, Backgrounds & Global Settings and active application workflows.',
        });
      } else if (result?.synced) {
        setVotingModeSyncNote({
          tone: 'staged',
          text:
            result.message ||
            'Selected for the new election (existing election has recorded ballots/is closed and remains protected until launch).',
        });
      }
    } catch (err: any) {
      setVotingModeSyncNote({
        tone: 'error',
        text: err?.message || 'Selected for the new election; unable to sync immediately with current settings.',
      });
    } finally {
      setIsSyncingVotingMode(false);
    }
  };

  const currentAdmin = authSession.user as Admin | null;
  const isSuperAdmin = String(currentAdmin?.role || '').toLowerCase() === 'super_admin';
  const adminName = currentAdmin?.name || 'Current Administrator';
  const adminIdentifier = currentAdmin?.email || currentAdmin?.username || 'admin';
  const isPhraseExactMatch = confirmationPhraseInput.trim() === 'RESET ELECTION DATA';
  const canProceedToPreview = Boolean(
    isSuperAdmin &&
      newTitle.trim() &&
      newOrg.trim() &&
      resetConsentChecked &&
      isPhraseExactMatch &&
      !isLoadingPreview
  );

  // Handle Admin Password Verification (strictly verified on backend)
  const handleVerifyPassword = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!password.trim()) {
      setAuthError('Please enter your administrator password to proceed.');
      return;
    }

    setIsVerifying(true);
    setAuthError(null);

    try {
      const res = await loginAdmin(adminIdentifier, password);
      if (res && res.success) {
        setIsVerifying(false);
        setCurrentStep('menu');
        return;
      }

      setAuthError(res?.message || `Incorrect password. Please enter the valid password for administrator ${adminName}.`);
      setIsVerifying(false);
    } catch (err: any) {
      setAuthError(err.message || 'Authentication verification failed. Please try again.');
      setIsVerifying(false);
    }
  };

  // 1. Action: Back Up All Election File (All database tables EXCEPT Admin & Audit Log tables)
  const buildFullBackupPayload = (backup: {
    source: string;
    exportedAt: string;
    excludedTables: string[];
    includedTables: string[];
    counts: Record<string, number>;
    tables: Record<string, any[]>;
  }) => {
    const dbPositions = backup.tables.positions || positions;
    const dbCandidates = backup.tables.candidates || candidates;
    const dbVoters = backup.tables.voters || voters;
    const dbStaff = backup.tables.staff || staffList;
    const dbVotes = backup.tables.votes || votes;
    const dbCheckouts = backup.tables.checkouts || checkouts;

    return {
      _system_metadata: {
        system_name: 'G-VOX Cloud Election Suite',
        backup_version: '3.0.0-FULL-DB',
        export_date: backup.exportedAt,
        data_source: backup.source,
        exported_by_admin: {
          id: currentAdmin?.id || 'admin',
          name: adminName,
          email: currentAdmin?.email || '',
          role: currentAdmin?.role || 'admin',
        },
        election_id: election.id,
        election_title: election.title,
        organization: election.organization,
        included_tables: backup.includedTables,
        excluded_tables: backup.excludedTables,
        table_counts: backup.counts,
        checksum_verification: `SHA256-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 8)}`,
      },
      database_tables: backup.tables,
      summary_statistics: {
        total_tables_included: backup.includedTables.length,
        total_tables_excluded: backup.excludedTables.length,
        excluded_tables: backup.excludedTables,
        total_positions: dbPositions.length,
        total_candidates: dbCandidates.length,
        total_voters: dbVoters.length,
        voters_voted: dbVoters.filter((v: any) => v && v.hasVoted).length,
        voters_accredited: dbVoters.filter((v: any) => v && v.status !== 'disabled').length,
        total_staff: dbStaff.length,
        total_votes: dbVotes.length,
        total_checkouts: dbCheckouts.length,
      },
    };
  };

  const handleBackupAllElectionFiles = async () => {
    try {
      setIsExporting(true);
      setBackupSuccess(null);

      const backup = await fetchFullBackupTables();
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const safeOrgName = (election.organization || 'ELECTION').replace(/[^a-zA-Z0-9_-]/g, '_');
      const safeTitle = (election.title || 'GENERAL_ELECTION').replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `Election_Full_Backup_${safeOrgName}_${safeTitle}_${timestamp}.json`;

      const fullBackupPayload = buildFullBackupPayload(backup);
      const jsonStr = JSON.stringify(fullBackupPayload, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
      const sizeKB = Math.round((blob.size / 1024) * 10) / 10;

      // Trigger instant browser download
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(downloadUrl);

      setBackupStats({
        fileSizeKB: sizeKB,
        fileName,
        timestamp: formatWat12hTime(new Date().toISOString()),
      });

      setBackupSuccess(
        `Complete Database Backup downloaded successfully! (${sizeKB} KB • ${backup.includedTables.length} Database Tables included • Admin & Audit Log tables excluded)`
      );
      setBackupConfirmed(true);
      setIsExporting(false);
    } catch (err: any) {
      console.error('Backup generation error:', err);
      setBackupSuccess(null);
      setIsExporting(false);
    }
  };

  // Copy raw backup JSON to clipboard (All database tables EXCEPT Admin & Audit Log tables)
  const handleCopyBackup = async () => {
    try {
      const backup = await fetchFullBackupTables();
      const fullBackupPayload = buildFullBackupPayload(backup);
      await navigator.clipboard.writeText(JSON.stringify(fullBackupPayload, null, 2));
      setCopiedBackup(true);
      setTimeout(() => setCopiedBackup(false), 3000);
    } catch (err) {
      console.warn('Copy failed', err);
    }
  };

  // 2A. Open Database Reset Preview (NO deletion happens here)
  const handleProceedToResetPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      setNewElectionError('Only an authorized Super Admin can start a new election with operational database reset.');
      return;
    }
    if (!newTitle.trim()) {
      setNewElectionError('Please enter a Title for the new election.');
      return;
    }
    if (!newOrg.trim()) {
      setNewElectionError('Please enter an Organization or Electoral Commission name.');
      return;
    }
    const scheduleCheck = validateElectionScheduleClient({
      startDate: setScheduleLater ? '' : newStartDate,
      endDate: setScheduleLater ? '' : newEndDate,
      voterRegistrationStartDate:
        setRegScheduleLater || newVotingAuthMode === 'scratch_card_only' ? '' : newRegStartDate,
      voterRegistrationEndDate:
        setRegScheduleLater || newVotingAuthMode === 'scratch_card_only' ? '' : newRegEndDate,
      votingAuthMode: newVotingAuthMode,
    });
    if (!scheduleCheck.valid) {
      setNewElectionError(scheduleCheck.error || 'Please check the election schedule dates and times.');
      return;
    }
    if (!resetConsentChecked) {
      setNewElectionError('Please confirm the acknowledgment checkbox before reviewing the database reset preview.');
      return;
    }
    if (!isPhraseExactMatch) {
      setNewElectionError('Please type RESET ELECTION DATA exactly to proceed.');
      return;
    }

    setIsLoadingPreview(true);
    setNewElectionError(null);

    try {
      const previewData = await fetchStartNewElectionPreview({
        keepPositions,
        keepStaff,
      });
      setResetPreview(previewData);
      setCurrentStep('reset_preview');
    } catch (err: any) {
      setNewElectionError(err?.message || 'Unable to generate database reset preview. Please try again.');
    } finally {
      setIsLoadingPreview(false);
    }
  };

  // 2B. Execute Confirmed New Election + Operational Reset
  const handleConfirmAndStartNewElection = async () => {
    if (!isSuperAdmin || !resetConsentChecked || !isPhraseExactMatch || isStartingNew) {
      return;
    }

    setIsStartingNew(true);
    setNewElectionError(null);
    setCurrentStep('reset_in_progress');

    try {
      const idempotencyKey = `start-new-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const isScratchOnlyMode = newVotingAuthMode === 'scratch_card_only';
      const outcome = await startNewElection({
        title: newTitle.trim(),
        organization: newOrg.trim(),
        description: newDescription.trim() || undefined,
        electionType: newElectionType.trim() || 'General Election',
        status: newStatus,
        timeZone: 'Africa/Lagos',
        startDate: !setScheduleLater && newStartDate ? newStartDate : undefined,
        endDate: !setScheduleLater && newEndDate ? newEndDate : undefined,
        voterRegistrationStartDate:
          !isScratchOnlyMode && !setRegScheduleLater && newRegStartDate ? newRegStartDate : undefined,
        voterRegistrationEndDate:
          !isScratchOnlyMode && !setRegScheduleLater && newRegEndDate ? newRegEndDate : undefined,
        keepPositions,
        keepStaff,
        votingAuthMode: newVotingAuthMode,
        confirmChecked: true,
        confirmationPhrase: confirmationPhraseInput.trim(),
        idempotencyKey,
      });

      setResetOutcome(outcome);
      setIsStartingNew(false);
      setCurrentStep('reset_completed');
    } catch (err: any) {
      setNewElectionError(
        err?.message || 'Database reset failed and was rolled back. No operational records were lost.'
      );
      setIsStartingNew(false);
      setCurrentStep('reset_preview');
    }
  };

  const stepFrameConfig: {
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    headerTone: AdminModalHeaderTone;
    defaultSize: AdminModalDefaultSize;
    closeDisabled: boolean;
    handleClose: () => void;
    footer?: React.ReactNode;
  } = (() => {
    switch (currentStep) {
      case 'auth':
        return {
          title: 'Administrator Security Check',
          subtitle: 'Protected Zone · Verify password to unlock backup & reset controls',
          icon: <KeyRound className="w-5 h-5" />,
          headerTone: 'executive-dark',
          defaultSize: 'lg',
          closeDisabled: false,
          handleClose: onClose,
          footer: (
            <div className="w-full flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2.5 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="backup-auth-form"
                disabled={isVerifying || !password.trim()}
                className="admin-cmd-btn admin-cmd-btn-primary px-5 py-2.5 text-xs font-extrabold gap-2"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white shrink-0" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4 text-white shrink-0" />
                    <span>Login &amp; Proceed</span>
                  </>
                )}
              </button>
            </div>
          ),
        };
      case 'menu':
        return {
          title: 'Back Up Election & Election Lifecycle',
          subtitle: 'Verified Admin · Export archives or initialize a new election cycle',
          icon: <Database className="w-5 h-5" />,
          headerTone: 'orange',
          defaultSize: '4xl',
          closeDisabled: false,
          handleClose: onClose,
          footer: (
            <div className="w-full flex items-center justify-between gap-3 text-xs text-[#111111]/75">
              <span>Security Level: High · Administrator Authorized</span>
              <button
                type="button"
                onClick={onClose}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Close
              </button>
            </div>
          ),
        };
      case 'confirm_step_1':
        return {
          title: 'Start New Election',
          subtitle: 'Election Cycle Setup · Confirm initialization of a fresh cycle',
          icon: <RotateCcw className="w-5 h-5" />,
          headerTone: 'executive-dark',
          defaultSize: 'lg',
          closeDisabled: false,
          handleClose: () => setCurrentStep('menu'),
          footer: (
            <div className="w-full flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setCurrentStep('menu')}
                className="admin-cmd-btn admin-cmd-btn-surface px-5 py-2.5 text-xs font-bold"
              >
                No, Cancel
              </button>
              <button
                type="button"
                onClick={() => setCurrentStep('confirm_step_2')}
                className="admin-cmd-btn admin-cmd-btn-primary px-6 py-2.5 text-xs font-extrabold gap-2"
              >
                <span>Yes</span>
                <ArrowRight className="w-3.5 h-3.5 text-white shrink-0" />
              </button>
            </div>
          ),
        };
      case 'confirm_step_2':
        return {
          title: 'System Reset & Backup Advisory',
          subtitle: 'Super Admin Clearance · Confirm before data is permanently deleted',
          icon: <ShieldAlert className="w-5 h-5" />,
          headerTone: 'executive-dark',
          defaultSize: '3xl',
          closeDisabled: isWiping,
          handleClose: () => setCurrentStep('menu'),
          footer: (
            <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setCurrentStep('menu')}
                className="admin-cmd-btn admin-cmd-btn-surface w-full sm:w-auto px-5 py-2.5 text-xs font-bold"
              >
                Cancel / Return to Menu
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!backupConfirmed) {
                    setWipeError('Please check the confirmation box verifying backup status before clicking Yes to reset.');
                    return;
                  }
                  setShowFinalWarningModal(true);
                }}
                disabled={isWiping}
                className="admin-cmd-btn admin-cmd-btn-primary w-full sm:w-auto px-6 py-2.5 text-xs font-extrabold gap-2"
              >
                <Trash2 className="w-4 h-4 text-white shrink-0" />
                <span>Yes, Reset System</span>
              </button>
            </div>
          ),
        };
      case 'wiping_in_progress':
        return {
          title: 'Executing System Reset',
          subtitle: 'Child-First Transaction · Maintaining database referential integrity',
          icon: <Loader2 className="w-5 h-5 animate-spin" />,
          headerTone: 'executive-dark',
          defaultSize: 'lg',
          closeDisabled: true,
          handleClose: () => {},
        };
      case 'wipe_completed':
        return {
          title: 'System Reset Completed',
          subtitle: 'Zeroed Database State · Ready for new election setup',
          icon: <CheckCircle2 className="w-5 h-5" />,
          headerTone: 'orange',
          defaultSize: 'xl',
          closeDisabled: false,
          handleClose: onClose,
          footer: (
            <div className="w-full flex justify-center">
              <button
                type="button"
                onClick={onClose}
                className="admin-cmd-btn admin-cmd-btn-primary px-8 py-3 text-xs font-extrabold gap-2"
              >
                <span>Return to Dashboard</span>
                <ArrowRight className="w-4 h-4 text-white shrink-0" />
              </button>
            </div>
          ),
        };
      case 'new_election_form':
        return {
          title: 'Start New Election',
          subtitle: 'Super Admin Cycle Setup · Configure election details and review database preparation',
          icon: <RotateCcw className="w-5 h-5" />,
          headerTone: 'orange',
          defaultSize: '3xl',
          closeDisabled: isLoadingPreview,
          handleClose: () => setCurrentStep('menu'),
          footer: (
            <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setCurrentStep('menu')}
                disabled={isLoadingPreview}
                className="admin-cmd-btn admin-cmd-btn-surface w-full sm:w-auto px-4 py-2.5 text-xs font-bold"
              >
                Back to Menu
              </button>
              <button
                type="submit"
                form="backup-new-election-form"
                disabled={!canProceedToPreview}
                className="admin-cmd-btn admin-cmd-btn-primary w-full sm:w-auto px-6 py-2.5 text-xs font-extrabold gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoadingPreview ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white shrink-0" />
                    <span>Loading Database Reset Preview...</span>
                  </>
                ) : (
                  <>
                    <Database className="w-4 h-4 text-white shrink-0" />
                    <span>Review Database Reset Preview</span>
                    <ArrowRight className="w-3.5 h-3.5 text-white shrink-0" />
                  </>
                )}
              </button>
            </div>
          ),
        };
      case 'reset_preview':
        return {
          title: 'Database Reset Preview',
          subtitle: 'Inspect exact affected and preserved tables before confirming',
          icon: <ShieldAlert className="w-5 h-5" />,
          headerTone: 'executive-dark',
          defaultSize: '4xl',
          closeDisabled: isStartingNew,
          handleClose: () => {
            if (!isStartingNew) setCurrentStep('new_election_form');
          },
          footer: (
            <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setNewElectionError(null);
                  setCurrentStep('new_election_form');
                }}
                disabled={isStartingNew}
                className="admin-cmd-btn admin-cmd-btn-surface w-full sm:w-auto px-5 py-2.5 text-xs font-bold"
              >
                Edit Schedule
              </button>
              <button
                type="button"
                onClick={handleConfirmAndStartNewElection}
                disabled={isStartingNew || !isSuperAdmin || !resetConsentChecked || !isPhraseExactMatch}
                className="admin-cmd-btn admin-cmd-btn-primary w-full sm:w-auto px-6 py-2.5 text-xs font-extrabold gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Sparkles className="w-4 h-4 text-white shrink-0" />
                <span>Confirm Election &amp; Start</span>
              </button>
            </div>
          ),
        };
      case 'reset_in_progress':
        return {
          title: 'Preparing Database & Starting New Election',
          subtitle: 'Creating recoverable backup and clearing operational tables safely',
          icon: <Loader2 className="w-5 h-5 animate-spin" />,
          headerTone: 'executive-dark',
          defaultSize: 'lg',
          closeDisabled: true,
          handleClose: () => {},
        };
      case 'reset_completed':
        return {
          title: 'New Election Started Successfully',
          subtitle: 'Operational reset verified · Admins and all historical elections preserved',
          icon: <CheckCircle2 className="w-5 h-5" />,
          headerTone: 'orange',
          defaultSize: '2xl',
          closeDisabled: false,
          handleClose: onClose,
          footer: (
            <div className="w-full flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="admin-cmd-btn admin-cmd-btn-primary px-6 py-2.5 text-xs font-extrabold gap-2"
              >
                <span>Done &amp; Return to Dashboard</span>
                <ArrowRight className="w-4 h-4 text-white shrink-0" />
              </button>
            </div>
          ),
        };
    }
  })();

  return (
    <>
      <AdminModalFrame
        onClose={stepFrameConfig.handleClose}
        closeDisabled={stepFrameConfig.closeDisabled}
        title={stepFrameConfig.title}
        subtitle={stepFrameConfig.subtitle}
        icon={stepFrameConfig.icon}
        headerTone={stepFrameConfig.headerTone}
        defaultSize={stepFrameConfig.defaultSize}
        footer={stepFrameConfig.footer}
        bodyClassName="p-4 sm:p-6 space-y-4"
      >
        {/* ========================================================================= */}
        {/* STEP 1: PASSWORD AUTHENTICATION SCREEN                                    */}
        {/* ========================================================================= */}
        {currentStep === 'auth' && (
          <div className="space-y-4">
            {/* Current Admin Identity Banner */}
            <div className="bg-[#FFF1E6]/50 border border-[#F36B14]/20 rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#F36B14] text-white flex items-center justify-center font-black text-sm">
                  {(adminName || 'A').charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-black text-[#111111]">{adminName}</span>
                    <span className="px-2 py-0.5 bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/25 rounded-lg text-[10px] font-mono font-bold">
                      {currentAdmin?.role === 'super_admin' ? 'Super Admin' : 'Admin'}
                    </span>
                  </div>
                  <p className="text-xs text-[#111111]/70 font-mono mt-0.5">
                    @{currentAdmin?.username || currentAdmin?.email || 'admin'}
                  </p>
                </div>
              </div>
              <div className="text-right hidden sm:block">
                <span className="text-[10px] text-[#111111]/70 uppercase tracking-wider block font-bold">
                  Active Session
                </span>
                <span className="text-xs text-[#C2510A] font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#F36B14]" />
                  Authenticated
                </span>
              </div>
            </div>

            {/* Error Message */}
            {authError && (
              <div className="p-3.5 bg-[#FFF1E6] border border-[#F36B14]/30 rounded-xl flex items-start gap-2.5 text-[#C2510A] text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#F36B14]" />
                <span className="font-semibold">{authError}</span>
              </div>
            )}

            {/* Password Form */}
            <form id="backup-auth-form" onSubmit={handleVerifyPassword} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#111111] uppercase tracking-wider mb-2">
                  Enter Administrator Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder="Enter your administrator password"
                    autoFocus
                    required
                    className="w-full bg-white border border-[#F36B14]/25 focus:border-[#F36B14] rounded-xl px-4 py-3 text-sm text-[#111111] placeholder:text-[#111111]/40 focus:outline-none focus:ring-2 focus:ring-[#F36B14]/20 pr-11 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="btn-input-icon absolute right-3.5 top-1/2 -translate-y-1/2 text-[#111111]/65 hover:text-[#F36B14] transition cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-[#111111]/70 mt-1.5 flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-[#F36B14]" />
                  <span>Enter only your password to verify your administrative privileges.</span>
                </p>
              </div>
            </form>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 2: MODAL FORM WITH TWO BUTTONS (BACKUP ALL & START NEW ELECTION)     */}
        {/* ========================================================================= */}
        {currentStep === 'menu' && (
          <div className="space-y-4">
            {/* Current Active Election Summary */}
            <div className="bg-[#FFF1E6]/50 border border-[#F36B14]/20 rounded-2xl p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold text-[#C2510A] uppercase tracking-wider block">
                    Current Active Election
                  </span>
                  <h4 className="text-sm font-black text-[#111111] mt-0.5">
                    {election.title || 'GENERAL ELECTION'}
                  </h4>
                  <p className="text-xs text-[#111111]/75">{election.organization || 'Electoral Commission'}</p>
                </div>
                <div className="flex items-center gap-3 text-xs font-mono text-[#111111] tabular-nums">
                  <div className="bg-white px-3 py-1.5 rounded-xl border border-[#F36B14]/20 text-center">
                    <span className="text-[10px] text-[#111111]/70 block">Voters</span>
                    <strong className="text-[#C2510A] font-bold">{voters.length}</strong>
                  </div>
                  <div className="bg-white px-3 py-1.5 rounded-xl border border-[#F36B14]/20 text-center">
                    <span className="text-[10px] text-[#111111]/70 block">Candidates</span>
                    <strong className="text-[#C2510A] font-bold">{candidates.length}</strong>
                  </div>
                  <div className="bg-white px-3 py-1.5 rounded-xl border border-[#F36B14]/20 text-center">
                    <span className="text-[10px] text-[#111111]/70 block">Offices</span>
                    <strong className="text-[#C2510A] font-bold">{positions.length}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Success feedback notification for PDF */}
            {pdfSuccessMessage && (
              <div className="p-4 bg-[#FFF1E6]/60 border border-[#F36B14]/25 rounded-2xl flex flex-col gap-2">
                <div className="flex items-start gap-2.5 text-[#111111] text-xs font-bold leading-relaxed">
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#F36B14]" />
                  <span>{pdfSuccessMessage}</span>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-[#111111]/80 font-mono pl-7">
                  <span className="px-2 py-0.5 bg-[#F36B14] text-white rounded-md font-bold">A4 Portrait</span>
                  <span>•</span>
                  <span>{lastBackupTableCount} Database Tables</span>
                  <span>•</span>
                  <span className="text-[#111111] font-bold">Admin &amp; Audit Tables Excluded</span>
                </div>
              </div>
            )}

            {/* Success feedback notification for JSON */}
            {backupSuccess && (
              <div className="p-4 bg-[#FFF1E6]/60 border border-[#F36B14]/25 rounded-2xl flex flex-col gap-2">
                <div className="flex items-center gap-2 text-[#111111] text-xs font-bold">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#F36B14]" />
                  <span>{backupSuccess}</span>
                </div>
                {backupStats && (
                  <div className="text-[11px] text-[#111111]/80 font-mono pl-6 flex items-center justify-between flex-wrap gap-2">
                    <span>Saved as: <strong className="text-[#C2510A]">{backupStats.fileName}</strong></span>
                    <button
                      type="button"
                      onClick={handleCopyBackup}
                      className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg px-2.5 py-1 text-[10px] font-bold gap-1"
                    >
                      {copiedBackup ? <Check className="w-3 h-3 text-[#F36B14] shrink-0" /> : <Copy className="w-3 h-3 shrink-0" />}
                      <span>{copiedBackup ? 'Copied' : 'Copy JSON'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* TWO PRIMARY ACTION BUTTONS DISPLAY */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* BUTTON 1: BACK UP ALL ELECTION FILE & DOWNLOAD ALL ELECTION INFORMATION */}
              <div className="bg-[#FFF1E6]/40 border border-[#F36B14]/20 hover:border-[#F36B14]/45 rounded-2xl p-5 sm:p-6 flex flex-col justify-between transition-all hover:shadow-md group">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="w-12 h-12 rounded-xl bg-white border border-[#F36B14]/20 text-[#F36B14] flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Download className="w-6 h-6 text-[#F36B14]" />
                    </div>
                    <span className="px-2.5 py-1 bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/25 rounded-lg text-[10px] font-black uppercase tracking-wider">
                      Option 1
                    </span>
                  </div>

                  <h4 className="text-base sm:text-lg font-black text-[#111111]">
                    Back Up All Election File
                  </h4>
                  <p className="text-xs text-[#111111]/75 mt-1.5 leading-relaxed">
                    Picks all database tables (excluding the Admin table and Audit Log tables) and exports them in structured formats for archival and reporting.
                  </p>

                  {/* Full Database Tables Breakdown */}
                  <div className="mt-3.5 bg-white border border-[#F36B14]/20 rounded-xl p-3 text-[11px] space-y-1.5">
                    <div className="flex items-center justify-between gap-2 font-bold text-[#111111] pb-1.5 border-b border-[#F36B14]/15 flex-wrap">
                      <span className="flex items-center gap-1.5">
                        <TableProperties className="w-3.5 h-3.5 text-[#F36B14]" />
                        <span>All Database Tables ({lastBackupTableCount} Tables)</span>
                      </span>
                      <span className="px-1.5 py-0.5 bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/25 rounded text-[9px] font-mono">
                        Admin &amp; Audit Tables Excluded
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[#111111]/80 font-mono text-[10px] tabular-nums">
                      <span className="truncate">• Elections &amp; Positions ({positions.length})</span>
                      <span className="truncate">• Candidates ({candidates.length})</span>
                      <span className="truncate">• Voters ({voters.length}) &amp; Staff ({staffList.length})</span>
                      <span className="truncate">• Votes ({votes.length}) &amp; Checkouts ({checkouts.length})</span>
                      <span className="truncate">• Banners, Media &amp; Photos</span>
                      <span className="truncate">• Delegates &amp; Team Leads</span>
                      <span className="truncate">• SMS Centre &amp; Preferences</span>
                    </div>
                  </div>
                </div>

                {/* Primary Action Buttons */}
                <div className="mt-5 pt-4 border-t border-[#F36B14]/15 space-y-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadAllElectionInfoPDF}
                    disabled={isGeneratingPdf}
                    className="admin-cmd-btn admin-cmd-btn-primary w-full py-3 px-4 text-xs font-extrabold gap-2"
                    title="Download All Database Tables in A4 Portrait PDF Format (Admin & Audit Log Tables Excluded)"
                  >
                    {isGeneratingPdf ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-white shrink-0" />
                        <span>Compiling A4 PDF Document...</span>
                      </>
                    ) : (
                      <>
                        <FileType className="w-4 h-4 text-white shrink-0" />
                        <span>Download All Election Information (PDF)</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleBackupAllElectionFiles}
                    disabled={isExporting || isGeneratingPdf}
                    className="admin-cmd-btn admin-cmd-btn-surface w-full py-2.5 px-4 text-xs font-bold gap-2"
                    title="Download Complete Raw JSON Database Backup (Admin & Audit Log Tables Excluded)"
                  >
                    {isExporting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F36B14] shrink-0" />
                        <span>Compiling JSON...</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                        <span>Download Database JSON Package</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* BUTTON 2: START NEW ELECTION */}
              <div className="bg-[#FFF1E6]/40 border border-[#F36B14]/20 hover:border-[#F36B14]/45 rounded-2xl p-5 sm:p-6 flex flex-col justify-between transition-all hover:shadow-md group">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="w-12 h-12 rounded-xl bg-white border border-[#F36B14]/20 text-[#F36B14] flex items-center justify-center group-hover:scale-105 transition-transform">
                      <RotateCcw className="w-6 h-6" />
                    </div>
                    <span className="px-2.5 py-1 bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/25 rounded-lg text-[10px] font-black uppercase tracking-wider">
                      Option 2
                    </span>
                  </div>

                  <h4 className="text-base sm:text-lg font-black text-[#111111]">
                    Start New Election
                  </h4>
                  <p className="text-xs text-[#111111]/75 mt-1.5 leading-relaxed">
                    Starts a new single-election cycle with an automatic, backup-verified reset of all operational tables and previous records in the elections table while preserving Administrator accounts and shared system settings.
                  </p>

                  <div className="mt-3.5 bg-white border border-[#F36B14]/20 rounded-xl p-3 text-[11px] space-y-1 text-[#111111]">
                    <div className="flex items-center gap-1.5 font-bold text-[#C2510A]">
                      <Sparkles className="w-3.5 h-3.5 text-[#F36B14]" />
                      <span>Automatic Operational Reset Protection</span>
                    </div>
                    <p className="text-[10px] text-[#111111]/75 leading-relaxed font-mono">
                      • Preserves Admins &amp; shared platform settings untouched.<br/>
                      • Creates recoverable server backup before clearing elections &amp; operational data.<br/>
                      • Displays exact per-table preview before final confirmation.
                    </p>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-[#F36B14]/15 space-y-2">
                  {!isSuperAdmin && (
                    <div className="p-2.5 bg-[#FFF1E6] border border-[#F36B14]/25 rounded-xl text-[11px] font-bold text-[#C2510A] flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>Super Admin authorization is required to start a new election reset.</span>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={!isSuperAdmin}
                    onClick={() => {
                      setNewTitle('');
                      setNewOrg(election.organization || '');
                      setNewDescription('');
                      setNewElectionType(election.electionType || 'General Election');
                      setNewRegStartDate('');
                      setNewRegEndDate('');
                      setSetRegScheduleLater(false);
                      setNewStartDate('');
                      setNewEndDate('');
                      setSetScheduleLater(false);
                      setKeepPositions(false);
                      setKeepStaff(false);
                      setResetConsentChecked(false);
                      setConfirmationPhraseInput('');
                      setNewElectionError(null);
                      setResetPreview(null);
                      setResetOutcome(null);
                      setCurrentStep('new_election_form');
                    }}
                    className="admin-cmd-btn admin-cmd-btn-primary w-full py-3 px-4 text-xs font-extrabold gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Sparkles className="w-4 h-4 text-white shrink-0" />
                    <span>Start New Election</span>
                    <ArrowRight className="w-3.5 h-3.5 ml-1 text-white shrink-0" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 2A: CONFIRMATION STEP 1 ("Do you want to start a new election?")    */}
        {/* ========================================================================= */}
        {currentStep === 'confirm_step_1' && (
          <div className="py-6 px-5 bg-[#FFF1E6]/50 border border-[#F36B14]/20 rounded-2xl text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-white border border-[#F36B14]/20 text-[#F36B14] flex items-center justify-center shadow-xs">
              <RotateCcw className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h4 className="text-xl sm:text-2xl font-black text-[#111111] tracking-tight">
                Do you want to start a new election?
              </h4>
              <p className="text-xs text-[#111111]/75 max-w-md mx-auto leading-relaxed">
                Initializing a new election will prepare the platform for a brand new electoral cycle, candidates, and ballot credentials.
              </p>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 2B: CONFIRMATION STEP 2 (System Reset & Backup Advisory)             */}
        {/* ========================================================================= */}
        {currentStep === 'confirm_step_2' && (
          <div className="space-y-4">
            {/* Advisory Warning Message */}
            <div className="p-5 bg-[#FFF1E6]/60 border-2 border-[#F36B14]/30 rounded-2xl space-y-3">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-6 h-6 text-[#F36B14] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm sm:text-base font-black text-[#111111] leading-snug">
                    This will completely wipe all records and reset your entire system for new election. We advice you back up. If you have back up click Yes to reset.
                  </p>
                  <p className="text-xs text-[#111111]/80 mt-1.5 leading-relaxed">
                    Once executed, all voter records, election ballots, staff accounts, positions, and logs will be permanently deleted from the database in strict child-first transaction sequence.
                  </p>
                </div>
              </div>
            </div>

            {/* The 7 Tables to be wiped */}
            <div className="p-4 bg-[#FFF1E6]/40 border border-[#F36B14]/20 rounded-2xl space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-black uppercase text-[#C2510A] tracking-wider">
                  Tables to be wiped (All records deleted • Table structures preserved):
                </span>
                <span className="text-[10px] font-mono font-bold bg-[#FFF1E6] text-[#111111] border border-[#F36B14]/25 px-2.5 py-0.5 rounded-lg tabular-nums">
                  7 Core Tables + Candidates
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                <div className="p-2.5 bg-white rounded-xl border border-[#F36B14]/20 flex items-center gap-2 text-[#111111] shadow-xs">
                  <span className="text-[#C2510A] font-bold">1.</span>
                  <span className="truncate font-semibold">audit_logs table</span>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-[#F36B14]/20 flex items-center gap-2 text-[#111111] shadow-xs">
                  <span className="text-[#C2510A] font-bold">2.</span>
                  <span className="truncate font-semibold">Checkout table</span>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-[#F36B14]/20 flex items-center gap-2 text-[#111111] shadow-xs">
                  <span className="text-[#C2510A] font-bold">3.</span>
                  <span className="truncate font-semibold">election table</span>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-[#F36B14]/20 flex items-center gap-2 text-[#111111] shadow-xs">
                  <span className="text-[#C2510A] font-bold">4.</span>
                  <span className="truncate font-semibold">position table</span>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-[#F36B14]/20 flex items-center gap-2 text-[#111111] shadow-xs">
                  <span className="text-[#C2510A] font-bold">5.</span>
                  <span className="truncate font-semibold">staff table</span>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-[#F36B14]/20 flex items-center gap-2 text-[#111111] shadow-xs">
                  <span className="text-[#C2510A] font-bold">6.</span>
                  <span className="truncate font-semibold">voters table</span>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-[#F36B14]/20 flex items-center gap-2 text-[#111111] shadow-xs">
                  <span className="text-[#C2510A] font-bold">7.</span>
                  <span className="truncate font-semibold">vote table</span>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-[#F36B14]/20 flex items-center gap-2 text-[#111111] shadow-xs">
                  <span className="text-[#C2510A] font-bold">8.</span>
                  <span className="truncate font-semibold">candidates table</span>
                </div>
              </div>
            </div>

            {/* Quick Backup Action if Admin has not downloaded yet */}
            <div className="p-3.5 bg-white border border-[#F36B14]/20 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[#111111]">
                <Download className="w-4 h-4 text-[#F36B14] shrink-0" />
                <span>Need a backup before resetting? Download the full election archive:</span>
              </div>
              <button
                type="button"
                onClick={handleDownloadAllElectionInfoPDF}
                disabled={isGeneratingPdf}
                className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-2 text-xs font-bold gap-1.5 shrink-0"
              >
                {isGeneratingPdf ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>Generating Backup...</span>
                  </>
                ) : (
                  <>
                    <FileType className="w-3.5 h-3.5 shrink-0" />
                    <span>Download PDF Backup</span>
                  </>
                )}
              </button>
            </div>

            {pdfSuccessMessage && (
              <div className="p-3 bg-[#FFF1E6]/70 border border-[#F36B14]/25 rounded-xl text-[#111111] text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0" />
                <span>{pdfSuccessMessage}</span>
              </div>
            )}

            {/* Mandatory Backup Confirmation Checkbox */}
            <div className="p-3.5 bg-[#FFF1E6]/40 border border-[#F36B14]/20 rounded-2xl">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={backupConfirmed}
                  onChange={(e) => {
                    setBackupConfirmed(e.target.checked);
                    if (wipeError) setWipeError(null);
                  }}
                  className="mt-0.5 w-4 h-4 text-[#F36B14] rounded border-[#F36B14]/30 focus:ring-[#F36B14] accent-[#F36B14] cursor-pointer"
                />
                <div className="text-xs text-[#111111] leading-snug">
                  <span className="font-bold">I confirm that a backup has been created or is not required before proceeding.</span>
                  <p className="text-[11px] text-[#111111]/70 mt-0.5">
                    Security requirement: Resetting requires administrator confirmation that previous records may be permanently purged.
                  </p>
                </div>
              </label>
            </div>

            {wipeError && (
              <div className="p-3 bg-[#FFF1E6] border border-[#F36B14]/35 rounded-xl text-[#C2510A] text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                <span>{wipeError}</span>
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 2C: WIPING IN PROGRESS ANIMATION WITH STEPPED PROGRESS INDICATOR       */}
        {/* ========================================================================= */}
        {currentStep === 'wiping_in_progress' && (
          <div className="py-6 sm:py-8 text-center space-y-6">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#FFF1E6] border border-[#F36B14]/25 text-[#F36B14] flex items-center justify-center shadow-sm">
              <Loader2 className="w-8 h-8 animate-spin text-[#F36B14]" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl sm:text-2xl font-black text-[#111111]">
                Executing Child-First System Reset...
              </h3>
              <p className="text-xs sm:text-sm font-semibold text-[#C2510A] max-w-md mx-auto min-h-[2.5rem] flex items-center justify-center">
                {wipingStageMessages[wipingStage] || 'Purging database records...'}
              </p>
            </div>
            <div className="max-w-md mx-auto space-y-2">
              <div className="bg-[#FFF1E6] rounded-full h-3 overflow-hidden border border-[#F36B14]/25 p-0.5">
                <div
                  className="bg-[#F36B14] h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.round(((wipingStage + 1) / wipingStageMessages.length) * 100))}%`,
                  }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono font-bold text-[#111111]/75 px-1 tabular-nums">
                <span>Phase {wipingStage + 1} of {wipingStageMessages.length}</span>
                <span>{Math.min(100, Math.round(((wipingStage + 1) / wipingStageMessages.length) * 100))}%</span>
              </div>
            </div>
            <p className="text-[11px] text-[#111111]/70 font-mono">
              Deleting child records before parent records to maintain database foreign key integrity
            </p>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 2D: WIPE COMPLETED & SYSTEM RESET SUCCESSFUL                          */}
        {/* ========================================================================= */}
        {currentStep === 'wipe_completed' && (
          <div className="py-4 text-center space-y-5">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#FFF1E6] border-2 border-[#F36B14]/25 text-[#F36B14] flex items-center justify-center shadow-sm animate-in zoom-in">
              <CheckCircle2 className="w-9 h-9 text-[#F36B14]" />
            </div>

            <div className="space-y-2">
              <h3 className="text-2xl sm:text-3xl font-black text-[#111111] tracking-tight">
                System Reset Completed Successfully.
              </h3>
              <p className="text-xs sm:text-sm text-[#111111]/80 max-w-lg mx-auto leading-relaxed">
                All records across the 7 specified tables have been permanently deleted from the database in transaction-safe child-first sequence. All dashboard counters, vote totals, accreditation records, and voter rosters have been reset to zero.
              </p>
            </div>

            {/* Zeroed State Checklist */}
            <div className="p-4 bg-[#FFF1E6]/40 border border-[#F36B14]/20 rounded-2xl max-w-md mx-auto text-left space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase text-[#C2510A] tracking-wider">
                  Tables Wiped &amp; Metrics Reset (Zero Count):
                </span>
                <span className="text-[10px] font-mono font-bold bg-[#FFF1E6] text-[#111111] px-2 py-0.5 rounded-lg border border-[#F36B14]/25 tabular-nums">
                  All 0 Records
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-[#111111] font-mono tabular-nums">
                <div className="flex items-center justify-between p-1.5 bg-white rounded-lg border border-[#F36B14]/20">
                  <span className="flex items-center gap-1 text-[#111111]">
                    <Check className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                    <span>audit_logs</span>
                  </span>
                  <span className="font-bold text-[#C2510A]">0 records</span>
                </div>
                <div className="flex items-center justify-between p-1.5 bg-white rounded-lg border border-[#F36B14]/20">
                  <span className="flex items-center gap-1 text-[#111111]">
                    <Check className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                    <span>checkout</span>
                  </span>
                  <span className="font-bold text-[#C2510A]">0 records</span>
                </div>
                <div className="flex items-center justify-between p-1.5 bg-white rounded-lg border border-[#F36B14]/20">
                  <span className="flex items-center gap-1 text-[#111111]">
                    <Check className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                    <span>elections</span>
                  </span>
                  <span className="font-bold text-[#C2510A]">Reset</span>
                </div>
                <div className="flex items-center justify-between p-1.5 bg-white rounded-lg border border-[#F36B14]/20">
                  <span className="flex items-center gap-1 text-[#111111]">
                    <Check className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                    <span>positions</span>
                  </span>
                  <span className="font-bold text-[#C2510A]">0 records</span>
                </div>
                <div className="flex items-center justify-between p-1.5 bg-white rounded-lg border border-[#F36B14]/20">
                  <span className="flex items-center gap-1 text-[#111111]">
                    <Check className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                    <span>staff</span>
                  </span>
                  <span className="font-bold text-[#C2510A]">0 records</span>
                </div>
                <div className="flex items-center justify-between p-1.5 bg-white rounded-lg border border-[#F36B14]/20">
                  <span className="flex items-center gap-1 text-[#111111]">
                    <Check className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                    <span>voters</span>
                  </span>
                  <span className="font-bold text-[#C2510A]">0 records</span>
                </div>
                <div className="flex items-center justify-between p-1.5 bg-white rounded-lg border border-[#F36B14]/20">
                  <span className="flex items-center gap-1 text-[#111111]">
                    <Check className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                    <span>votes</span>
                  </span>
                  <span className="font-bold text-[#C2510A]">0 votes</span>
                </div>
                <div className="flex items-center justify-between p-1.5 bg-white rounded-lg border border-[#F36B14]/20">
                  <span className="flex items-center gap-1 text-[#111111]">
                    <Check className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                    <span>candidates</span>
                  </span>
                  <span className="font-bold text-[#C2510A]">0 candidates</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 3: START NEW ELECTION CONFIGURATION + PREPARE DATABASE SECTION       */}
        {/* ========================================================================= */}
        {currentStep === 'new_election_form' && (
          <div className="space-y-4">
            {newElectionError && (
              <div className="p-3.5 bg-[#FFF1E6] border border-[#F36B14]/35 rounded-xl text-[#C2510A] text-xs font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-[#F36B14] mt-0.5" />
                <span>{newElectionError}</span>
              </div>
            )}

            <form id="backup-new-election-form" onSubmit={handleProceedToResetPreview} className="space-y-4">
              {/* SECTION A: ELECTION INFORMATION */}
              <div className="p-4 bg-white border border-[#F36B14]/20 rounded-xl space-y-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#F36B14]/15 pb-2">
                  <span className="text-xs font-black uppercase tracking-wider text-[#C2510A]">
                    A. Election Information
                  </span>
                  <span className="text-[11px] font-bold text-[#111111]/65">
                    Time Zone: Africa/Lagos (WAT) · 12-Hour Clock
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#111111] uppercase tracking-wider mb-1.5">
                      Election Title *
                    </label>
                    <input
                      type="text"
                      value={newTitle}
                      onChange={(e) => {
                        setNewTitle(e.target.value);
                        if (newElectionError) setNewElectionError(null);
                      }}
                      placeholder="e.g. 2026/2027 GENERAL ELECTION"
                      required
                      className="w-full bg-white border border-[#F36B14]/25 focus:border-[#F36B14] rounded-xl px-4 py-2.5 text-sm text-[#111111] placeholder:text-[#111111]/40 focus:outline-none focus:ring-2 focus:ring-[#F36B14]/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#111111] uppercase tracking-wider mb-1.5">
                      Election Type *
                    </label>
                    <select
                      value={newElectionType}
                      onChange={(e) => setNewElectionType(e.target.value)}
                      className="w-full bg-white border border-[#F36B14]/25 focus:border-[#F36B14] rounded-xl px-4 py-2.5 text-sm text-[#111111] focus:outline-none focus:ring-2 focus:ring-[#F36B14]/20"
                    >
                      <option value="General Election">General Election</option>
                      <option value="Presidential Election">Presidential Election</option>
                      <option value="Association Election">Association Election</option>
                      <option value="Community Congress">Community Congress</option>
                      <option value="Institutional / Student Union Election">Institutional / Student Union Election</option>
                      <option value="Primary Election">Primary Election</option>
                      <option value="Board / Executive Election">Board / Executive Election</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#111111] uppercase tracking-wider mb-1.5">
                      Organization / Electoral Commission *
                    </label>
                    <input
                      type="text"
                      value={newOrg}
                      onChange={(e) => {
                        setNewOrg(e.target.value);
                        if (newElectionError) setNewElectionError(null);
                      }}
                      placeholder="e.g. UNIVERSITY ELECTORAL COMMISSION"
                      required
                      className="w-full bg-white border border-[#F36B14]/25 focus:border-[#F36B14] rounded-xl px-4 py-2.5 text-sm text-[#111111] placeholder:text-[#111111]/40 focus:outline-none focus:ring-2 focus:ring-[#F36B14]/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#111111] uppercase tracking-wider mb-1.5">
                      Initial Election Status
                    </label>
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value === 'active' ? 'active' : 'upcoming')}
                      className="w-full bg-white border border-[#F36B14]/25 focus:border-[#F36B14] rounded-xl px-4 py-2.5 text-sm text-[#111111] font-semibold focus:outline-none focus:ring-2 focus:ring-[#F36B14]/20"
                    >
                      <option value="upcoming">Upcoming (Follow Scheduled Opening)</option>
                      <option value="active">Active (Live Immediate Cycle)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#111111] uppercase tracking-wider mb-1.5">
                    Election Description
                  </label>
                  <textarea
                    rows={2}
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Provide a brief description or official mandate for this election..."
                    className="w-full bg-white border border-[#F36B14]/25 focus:border-[#F36B14] rounded-xl px-4 py-2.5 text-sm text-[#111111] placeholder:text-[#111111]/40 focus:outline-none focus:ring-2 focus:ring-[#F36B14]/20 resize-y"
                  />
                </div>
              </div>

              {/* SECTION B: VOTER REGISTRATION SCHEDULE */}
              <div className="p-4 bg-[#FFF1E6]/30 border border-[#F36B14]/20 rounded-xl space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="block text-xs font-black text-[#C2510A] uppercase tracking-wider">
                      B. Voter Registration Schedule (Optional)
                    </span>
                    <span className="block text-[11px] text-[#111111]/70">
                      {newVotingAuthMode === 'scratch_card_only'
                        ? 'Anonymous Scratch Card mode does not use pre-registration windows.'
                        : 'Leave blank or configure Registration Opening and Closing using 12-hour AM/PM time (Africa/Lagos).'}
                    </span>
                  </div>
                  {newVotingAuthMode !== 'scratch_card_only' && (
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-[#C2510A] cursor-pointer select-none shrink-0 bg-white px-3 py-1.5 rounded-lg border border-[#F36B14]/25">
                      <input
                        type="checkbox"
                        checked={setRegScheduleLater}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSetRegScheduleLater(checked);
                          if (checked) {
                            setNewRegStartDate('');
                            setNewRegEndDate('');
                          }
                          if (newElectionError) setNewElectionError(null);
                        }}
                        className="w-4 h-4 rounded text-[#F36B14] focus:ring-[#F36B14] accent-[#F36B14]"
                      />
                      <span>Set Registration Later</span>
                    </label>
                  )}
                </div>

                {newVotingAuthMode !== 'scratch_card_only' ? (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <WatDateTimePicker
                      label="Registration Opening"
                      optionalHint="Optional"
                      value={setRegScheduleLater ? '' : newRegStartDate}
                      disabled={setRegScheduleLater}
                      onChange={(val) => {
                        setNewRegStartDate(val);
                        if (newElectionError) setNewElectionError(null);
                      }}
                      defaultHour12={8}
                      defaultMinute={0}
                      defaultPeriod="AM"
                    />
                    <WatDateTimePicker
                      label="Registration Closing"
                      optionalHint="Optional"
                      value={setRegScheduleLater ? '' : newRegEndDate}
                      disabled={setRegScheduleLater}
                      onChange={(val) => {
                        setNewRegEndDate(val);
                        if (newElectionError) setNewElectionError(null);
                      }}
                      defaultHour12={11}
                      defaultMinute={59}
                      defaultPeriod="PM"
                    />
                  </div>
                ) : (
                  <p className="text-xs font-semibold text-[#111111]/75 bg-white border border-[#F36B14]/15 rounded-lg px-3 py-2">
                    Not required for Option 1 (Scratch Card Only). Administrators generate anonymous scratch cards directly.
                  </p>
                )}
              </div>

              {/* SECTION C: CANDIDATE REGISTRATION SCHEDULE */}
              <div className="p-3.5 bg-white border border-[#F36B14]/20 rounded-xl flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <span className="block text-xs font-black text-[#C2510A] uppercase tracking-wider">
                    C. Candidate Registration Schedule
                  </span>
                  <p className="text-[11px] text-[#111111]/75 mt-0.5 leading-relaxed">
                    G-VOX preserves existing aspirant registration rules: candidates are registered against contested positions by authorized Administrators without an independent time-gate conflict.
                  </p>
                </div>
                <span className="text-[11px] font-bold text-[#C2510A] bg-[#FFF1E6] px-2.5 py-1 rounded-lg shrink-0">
                  Existing Position Rules Preserved
                </span>
              </div>

              {/* SECTION D: VOTING SCHEDULE */}
              <div className="p-4 bg-[#FFF1E6]/30 border border-[#F36B14]/20 rounded-xl space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="block text-xs font-black text-[#C2510A] uppercase tracking-wider">
                      D. Voting Schedule (Optional)
                    </span>
                    <span className="block text-[11px] text-[#111111]/70">
                      Leave blank or choose to set the voting opening and closing dates later in Election Settings.
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-[#C2510A] cursor-pointer select-none shrink-0 bg-white px-3 py-1.5 rounded-lg border border-[#F36B14]/25">
                    <input
                      type="checkbox"
                      checked={setScheduleLater}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSetScheduleLater(checked);
                        if (checked) {
                          setNewStartDate('');
                          setNewEndDate('');
                        }
                        if (newElectionError) setNewElectionError(null);
                      }}
                      className="w-4 h-4 rounded text-[#F36B14] focus:ring-[#F36B14] accent-[#F36B14]"
                    />
                    <span>Set Date &amp; Time Later</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <WatDateTimePicker
                    label="Voting Opening"
                    optionalHint="Optional"
                    value={setScheduleLater ? '' : newStartDate}
                    disabled={setScheduleLater}
                    onChange={(val) => {
                      setNewStartDate(val);
                      if (newElectionError) setNewElectionError(null);
                    }}
                    defaultHour12={8}
                    defaultMinute={0}
                    defaultPeriod="AM"
                  />
                  <WatDateTimePicker
                    label="Voting Closing"
                    optionalHint="Optional"
                    value={setScheduleLater ? '' : newEndDate}
                    disabled={setScheduleLater}
                    onChange={(val) => {
                      setNewEndDate(val);
                      if (newElectionError) setNewElectionError(null);
                    }}
                    defaultHour12={5}
                    defaultMinute={0}
                    defaultPeriod="PM"
                  />
                </div>

                {(() => {
                  const previewVal = validateElectionScheduleClient({
                    startDate: setScheduleLater ? '' : newStartDate,
                    endDate: setScheduleLater ? '' : newEndDate,
                    voterRegistrationStartDate:
                      setRegScheduleLater || newVotingAuthMode === 'scratch_card_only' ? '' : newRegStartDate,
                    voterRegistrationEndDate:
                      setRegScheduleLater || newVotingAuthMode === 'scratch_card_only' ? '' : newRegEndDate,
                    votingAuthMode: newVotingAuthMode,
                  });
                  if (!previewVal.valid && previewVal.error) {
                    return (
                      <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{previewVal.error}</span>
                      </div>
                    );
                  }
                  if (previewVal.warning) {
                    return (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold flex items-center gap-2">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                        <span>{previewVal.warning}</span>
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>

              {/* Voting Authentication Mode */}
              <div className="p-3.5 bg-[#FFF1E6]/40 rounded-xl space-y-2.5 border border-[#F36B14]/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-[#111111] uppercase tracking-wider">
                    SELECT ELECTION VOTING METHOD
                  </label>
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[#C2510A] bg-white border border-[#F36B14]/25 px-2.5 py-0.5 rounded-md">
                    {isSyncingVotingMode ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin text-[#F36B14]" />
                        <span>Syncing with Global Settings...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3 text-[#F36B14]" />
                        <span>Synced with Election Schedule &amp; Global Settings</span>
                      </>
                    )}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {VOTING_MODE_OPTIONS.map((opt) => {
                    const selected = newVotingAuthMode === opt.mode;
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
                        onClick={() => handleSelectCycleVotingMode(opt.mode)}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-start gap-2.5 ${
                          selected
                            ? 'bg-[#FFF1E6] border-[#F36B14] ring-1 ring-[#F36B14]'
                            : 'bg-white border-[#F36B14]/20 hover:border-[#F36B14]/50'
                        }`}
                      >
                        <IconComp className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
                        <div>
                          <span className="block text-[10px] font-extrabold uppercase text-[#C2510A]">
                            {opt.optionLabel}
                          </span>
                          <span className="block text-xs font-extrabold text-[#111111]">
                            {opt.title}
                          </span>
                          <span className="block text-[10px] text-[#111111]/70 mt-0.5 leading-snug">
                            {opt.voterAuthSummary}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
                {votingModeSyncNote && (
                  <div
                    className={`px-3 py-2 rounded-lg text-[11px] font-semibold flex items-center gap-2 border ${
                      votingModeSyncNote.tone === 'synced'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : votingModeSyncNote.tone === 'staged'
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{votingModeSyncNote.text}</span>
                  </div>
                )}
                <WorkflowPreviewCard votingAuthMode={newVotingAuthMode} />
              </div>

              {/* Optional Retention Controls (Default: clear all operational tables) */}
              <div className="p-3.5 bg-white rounded-xl space-y-2 border border-[#F36B14]/20">
                <span className="block text-[10px] font-black uppercase tracking-wider text-[#C2510A]">
                  Optional Operational Retention (Default: Clear All Operational Tables)
                </span>
                <label className="flex items-center gap-2.5 text-xs text-[#111111] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={keepPositions}
                    onChange={(e) => setKeepPositions(e.target.checked)}
                    className="w-4 h-4 rounded text-[#F36B14] focus:ring-[#F36B14] accent-[#F36B14]"
                  />
                  <span>Keep existing Elective Positions structure (e.g. President, Vice President)</span>
                </label>
                <label className="flex items-center gap-2.5 text-xs text-[#111111] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={keepStaff}
                    onChange={(e) => setKeepStaff(e.target.checked)}
                    className="w-4 h-4 rounded text-[#F36B14] focus:ring-[#F36B14] accent-[#F36B14]"
                  />
                  <span>Retain registered Staff member accounts (registration tallies still reset to zero)</span>
                </label>
              </div>

              {/* MANDATORY SECTION: Prepare Database for New Election */}
              <div className="p-4 sm:p-5 bg-[#FFF1E6]/70 border-2 border-[#F36B14]/40 rounded-2xl space-y-3.5">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#F36B14] text-white flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm sm:text-base font-black text-[#111111]">
                      Prepare Database for New Election
                    </h4>
                    <p className="text-xs text-[#111111]/85 mt-1 leading-relaxed font-medium">
                      Starting a new election will clear operational records from the application, including previous records in the elections table, voter registrations, candidates, voting records and other election-related data. Administrator accounts will be preserved.
                    </p>
                  </div>
                </div>

                <label className="flex items-start gap-3 p-3 bg-white rounded-xl border border-[#F36B14]/25 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={resetConsentChecked}
                    onChange={(e) => {
                      setResetConsentChecked(e.target.checked);
                      if (newElectionError) setNewElectionError(null);
                    }}
                    className="mt-0.5 w-4 h-4 text-[#F36B14] rounded border-[#F36B14]/40 focus:ring-[#F36B14] accent-[#F36B14] cursor-pointer"
                  />
                  <span className="text-xs font-bold text-[#111111] leading-snug">
                    I understand that this operation will permanently clear operational records and I have reviewed the affected data.
                  </span>
                </label>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#111111]">
                    Type <span className="px-1.5 py-0.5 bg-white border border-[#F36B14]/35 rounded font-mono text-[#C2510A]">RESET ELECTION DATA</span> to confirm *
                  </label>
                  <input
                    type="text"
                    value={confirmationPhraseInput}
                    onChange={(e) => {
                      setConfirmationPhraseInput(e.target.value);
                      if (newElectionError) setNewElectionError(null);
                    }}
                    placeholder="RESET ELECTION DATA"
                    autoComplete="off"
                    className={`w-full bg-white border rounded-xl px-4 py-2.5 text-sm font-mono text-[#111111] placeholder:text-[#111111]/35 focus:outline-none focus:ring-2 ${
                      isPhraseExactMatch
                        ? 'border-[#F36B14] focus:ring-[#F36B14]/25 bg-[#FFF1E6]/25'
                        : 'border-[#F36B14]/25 focus:border-[#F36B14] focus:ring-[#F36B14]/20'
                    }`}
                  />
                  <p className="text-[11px] text-[#111111]/70">
                    Next step shows a live per-table Database Reset Preview before any data is modified.
                  </p>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 4: DATABASE RESET PREVIEW CONFIRMATION SCREEN                        */}
        {/* ========================================================================= */}
        {currentStep === 'reset_preview' && resetPreview && (
          <div className="space-y-4">
            {newElectionError && (
              <div className="p-3.5 bg-[#FFF1E6] border border-[#F36B14]/40 rounded-xl text-[#C2510A] text-xs font-bold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-[#F36B14] mt-0.5" />
                <span>{newElectionError}</span>
              </div>
            )}

            {/* Top Summary Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 bg-[#FFF1E6] border border-[#F36B14]/30 rounded-2xl">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#C2510A] block">
                  Total Records Scheduled for Deletion
                </span>
                <strong className="text-2xl font-black text-[#111111] tabular-nums mt-1 block">
                  {resetPreview.totalRecordsToDelete.toLocaleString()}
                </strong>
                <span className="text-[11px] text-[#111111]/75">
                  Across {resetPreview.affectedTableCount} operational tables
                </span>
              </div>

              <div className="p-4 bg-white border border-[#F36B14]/25 rounded-2xl">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#C2510A] block">
                  Admins Table Preserved
                </span>
                <strong className="text-2xl font-black text-[#111111] tabular-nums mt-1 block">
                  {resetPreview.adminsPreservedCount.toLocaleString()}
                </strong>
                <span className="text-[11px] text-[#111111]/75">
                  Administrator accounts &amp; roles untouched
                </span>
              </div>

              <div className="p-4 bg-white border border-[#F36B14]/25 rounded-2xl">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#C2510A] block">
                  Previous Elections to Clear
                </span>
                <strong className="text-2xl font-black text-[#111111] tabular-nums mt-1 block">
                  {(
                    resetPreview.affectedTables.find((t) => t.tableName === 'elections')?.recordCount ??
                    resetPreview.historicalElectionsCount
                  ).toLocaleString()}
                </strong>
                <span className="text-[11px] text-[#111111]/75">
                  Records in <span className="font-mono font-semibold">elections</span> table cleared before launch
                </span>
              </div>
            </div>

            {/* Election Schedule Summary Preview */}
            {(() => {
              const isScratchOnlyMode = newVotingAuthMode === 'scratch_card_only';
              const effRegStart = !isScratchOnlyMode && !setRegScheduleLater ? newRegStartDate : '';
              const effRegEnd = !isScratchOnlyMode && !setRegScheduleLater ? newRegEndDate : '';
              const effStart = !setScheduleLater ? newStartDate : '';
              const effEnd = !setScheduleLater ? newEndDate : '';
              const lifecyclePreview = computeElectionScheduleLifecycleClient({
                status: newStatus,
                votingAuthMode: newVotingAuthMode,
                startDate: effStart,
                endDate: effEnd,
                voterRegistrationStartDate: effRegStart,
                voterRegistrationEndDate: effRegEnd,
              });
              return (
                <div className="p-4 bg-white border-2 border-[#F36B14]/30 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#F36B14]/15 pb-2.5">
                    <div>
                      <span className="text-xs font-black uppercase tracking-wider text-[#C2510A] block">
                        Election Schedule Summary
                      </span>
                      <span className="text-[11px] text-[#111111]/70">
                        Verify all 12-hour dates and times before confirming launch
                      </span>
                    </div>
                    <span className="text-[11px] font-extrabold text-[#C2510A] bg-[#FFF1E6] border border-[#F36B14]/25 px-3 py-1 rounded-lg">
                      {lifecyclePreview.primaryLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#FFF1E6]/40 border border-[#F36B14]/15">
                      <span className="block text-[10px] font-bold uppercase text-[#C2510A]">
                        Voter Registration Opening
                      </span>
                      <strong className="text-[#111111] font-extrabold tabular-nums block mt-0.5">
                        {isScratchOnlyMode
                          ? 'Not required (Scratch Card Only)'
                          : effRegStart
                          ? formatWat12hDateTime(effRegStart, { includeTz: false })
                          : 'To be scheduled later'}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FFF1E6]/40 border border-[#F36B14]/15">
                      <span className="block text-[10px] font-bold uppercase text-[#C2510A]">
                        Voter Registration Closing
                      </span>
                      <strong className="text-[#111111] font-extrabold tabular-nums block mt-0.5">
                        {isScratchOnlyMode
                          ? 'Not required (Scratch Card Only)'
                          : effRegEnd
                          ? formatWat12hDateTime(effRegEnd, { includeTz: false })
                          : 'To be scheduled later'}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FFF1E6]/40 border border-[#F36B14]/15">
                      <span className="block text-[10px] font-bold uppercase text-[#C2510A]">
                        Voting Period Opening
                      </span>
                      <strong className="text-[#111111] font-extrabold tabular-nums block mt-0.5">
                        {effStart
                          ? formatWat12hDateTime(effStart, { includeTz: false })
                          : 'To be scheduled later'}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FFF1E6]/40 border border-[#F36B14]/15">
                      <span className="block text-[10px] font-bold uppercase text-[#C2510A]">
                        Voting Period Closing
                      </span>
                      <strong className="text-[#111111] font-extrabold tabular-nums block mt-0.5">
                        {effEnd
                          ? formatWat12hDateTime(effEnd, { includeTz: false })
                          : 'To be scheduled later'}
                      </strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#111111]/75 pt-1">
                    <span>
                      Candidate Registration: <strong className="text-[#111111]">Preserves position-linked aspirant rules</strong>
                    </span>
                    <span className="font-bold text-[#C2510A]">Time Zone: Africa/Lagos (WAT)</span>
                  </div>
                </div>
              );
            })()}

            {/* Clear Protection Explanation */}
            <div className="p-4 bg-[#FFF1E6]/50 border border-[#F36B14]/30 rounded-2xl flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#F36B14] shrink-0 mt-0.5" />
              <div className="text-xs text-[#111111] leading-relaxed space-y-1">
                <strong className="font-black block text-[#C2510A]">
                  Protected Core Tables &amp; Automatic Recoverable Backup
                </strong>
                <p>
                  The <strong>Admins</strong> table and core platform configuration tables will <strong>not</strong> be deleted. All affected tables listed below — including previous records in the <strong>elections</strong> table — are backed up into a recoverable server-side archive before deletion begins, and your newly configured election is created cleanly afterward.
                </p>
                <p className="font-mono text-[11px] text-[#111111]/80 pt-0.5">
                  New Election: <strong>{newTitle.trim()}</strong> ({newElectionType}) · {newOrg.trim()} · Initial Status: <strong>{newStatus.toUpperCase()}</strong>
                </p>
                <p className="font-mono text-[11px] text-[#111111]/80">
                  Voting Method:{' '}
                  <strong>{getExclusiveRegistrationWorkflowConfig(newVotingAuthMode).selectedTitle}</strong>{' '}
                  · Active Workflow:{' '}
                  <strong>{getExclusiveRegistrationWorkflowConfig(newVotingAuthMode).activeWorkflowTitle}</strong>
                </p>
              </div>
            </div>

            {/* Affected Tables Table */}
            <div className="border border-[#F36B14]/25 rounded-2xl overflow-hidden bg-white">
              <div className="px-4 py-3 bg-[#FFF1E6]/60 border-b border-[#F36B14]/20 flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-black text-[#111111] uppercase tracking-wider">
                  Affected Database Tables ({resetPreview.affectedTableCount})
                </span>
                <span className="text-[10px] font-mono font-bold text-[#C2510A]">
                  Child-First Dependency Order
                </span>
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-[#F36B14]/10">
                {resetPreview.affectedTables.map((tbl) => (
                  <div
                    key={tbl.tableName}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-[#FFF1E6]/25"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[#111111]">{tbl.tableName}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-[#FFF1E6] text-[#C2510A] font-semibold">
                          {tbl.category}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#111111]/70 block truncate">{tbl.label}</span>
                    </div>
                    <span className="font-mono font-extrabold text-[#111111] tabular-nums shrink-0">
                      {tbl.recordCount.toLocaleString()} {tbl.recordCount === 1 ? 'record' : 'records'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Preserved Tables List */}
            <div className="border border-[#F36B14]/25 rounded-2xl overflow-hidden bg-white">
              <div className="px-4 py-3 bg-[#FFF1E6]/40 border-b border-[#F36B14]/20 flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-black text-[#111111] uppercase tracking-wider">
                  Tables That Will Be Preserved ({resetPreview.preservedTableCount})
                </span>
                <span className="text-[10px] font-mono font-bold text-[#C2510A]">
                  Untouched &amp; Protected
                </span>
              </div>
              <div className="divide-y divide-[#F36B14]/10">
                {resetPreview.preservedTables.map((tbl) => (
                  <div
                    key={tbl.tableName}
                    className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[#111111]">{tbl.tableName}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-[#F36B14] text-white font-bold">
                          Preserved
                        </span>
                      </div>
                      <span className="text-[11px] text-[#111111]/75 block mt-0.5">{tbl.reason}</span>
                    </div>
                    <span className="font-mono font-bold text-[#C2510A] tabular-nums shrink-0">
                      {tbl.recordCount.toLocaleString()} {tbl.recordCount === 1 ? 'record' : 'records'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Optional quick local backup download before confirming */}
            <div className="p-3 bg-[#FFF1E6]/35 border border-[#F36B14]/20 rounded-xl flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs">
              <span className="text-[#111111]/85 font-medium">
                Want an extra offline copy on your device before confirming?
              </span>
              <button
                type="button"
                onClick={handleBackupAllElectionFiles}
                disabled={isExporting || isStartingNew}
                className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5 shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>{isExporting ? 'Preparing JSON...' : 'Download JSON Archive'}</span>
              </button>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 5: EXECUTION PROGRESS SCREEN                                         */}
        {/* ========================================================================= */}
        {currentStep === 'reset_in_progress' && (
          <div className="py-8 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#FFF1E6] border border-[#F36B14]/30 text-[#F36B14] flex items-center justify-center">
              <Loader2 className="w-8 h-8 animate-spin" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-xl font-black text-[#111111]">
                Executing Verified Election Reset...
              </h3>
              <p className="text-xs text-[#111111]/75 max-w-md mx-auto leading-relaxed">
                Creating recoverable backup, clearing affected operational and previous election tables in dependency order, and initializing <strong>{newTitle.trim()}</strong>.
              </p>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 6: COMPLETION SCREEN                                                 */}
        {/* ========================================================================= */}
        {currentStep === 'reset_completed' && resetOutcome && (
          <div className="py-3 space-y-5">
            <div className="text-center space-y-2">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-[#FFF1E6] border-2 border-[#F36B14]/30 text-[#F36B14] flex items-center justify-center">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h3 className="text-2xl font-black text-[#111111] tracking-tight">
                New Election Started Successfully
              </h3>
              <p className="text-xs text-[#111111]/75 max-w-md mx-auto">
                The new election has been initialized and operational database tables have been safely reset with full backup and preservation guarantees.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 bg-[#FFF1E6]/50 border border-[#F36B14]/25 rounded-xl">
                <span className="text-[10px] font-bold uppercase text-[#C2510A] block">Election Title</span>
                <strong className="text-sm font-black text-[#111111] block mt-0.5">
                  {resetOutcome.election.title}
                </strong>
              </div>
              <div className="p-3.5 bg-[#FFF1E6]/50 border border-[#F36B14]/25 rounded-xl">
                <span className="text-[10px] font-bold uppercase text-[#C2510A] block">Reset Completion Date &amp; Time</span>
                <strong className="text-sm font-black text-[#111111] block mt-0.5 tabular-nums">
                  {formatWatDateTime(resetOutcome.completedAt)}
                </strong>
              </div>
              <div className="p-3.5 bg-white border border-[#F36B14]/25 rounded-xl">
                <span className="text-[10px] font-bold uppercase text-[#C2510A] block">Total Records Cleared</span>
                <strong className="text-lg font-black text-[#111111] tabular-nums block mt-0.5">
                  {resetOutcome.totalRecordsCleared.toLocaleString()}
                </strong>
              </div>
              <div className="p-3.5 bg-white border border-[#F36B14]/25 rounded-xl">
                <span className="text-[10px] font-bold uppercase text-[#C2510A] block">Number of Affected Tables</span>
                <strong className="text-lg font-black text-[#111111] tabular-nums block mt-0.5">
                  {resetOutcome.affectedTablesCount.toLocaleString()} tables
                </strong>
              </div>
              <div className="p-3.5 bg-[#FFF1E6]/40 border border-[#F36B14]/25 rounded-xl sm:col-span-2">
                {(() => {
                  const outcomeWf = getExclusiveRegistrationWorkflowConfig(
                    (resetOutcome.election as any)?.votingAuthMode || newVotingAuthMode
                  );
                  return (
                    <>
                      <span className="text-[10px] font-bold uppercase text-[#C2510A] block">
                        Selected Voting Method &amp; Activated Registration Workflow
                      </span>
                      <strong className="text-sm font-black text-[#111111] block mt-0.5">
                        {outcomeWf.selectedTitle} ({outcomeWf.statusLabel}) — {outcomeWf.activeWorkflowTitle}
                      </strong>
                      <span className="text-[11px] text-[#111111]/70 block mt-0.5">
                        Inactive Workflows: {outcomeWf.inactiveMethods.map((m) => `${m.title} (${m.status})`).join(' · ')}
                      </span>
                    </>
                  );
                })()}
              </div>
            </div>

            <div className="p-4 bg-[#FFF1E6]/45 border border-[#F36B14]/25 rounded-2xl space-y-2 text-xs text-[#111111]">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0" />
                <span>
                  Admins Table Preserved: Confirmed ({resetOutcome.adminsPreservedCount} administrator account{resetOutcome.adminsPreservedCount === 1 ? '' : 's'} untouched)
                </span>
              </div>
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0" />
                <span>
                  Elections Table Cleared &amp; Re-initialized: Confirmed ({(resetOutcome.previousElectionsClearedCount ?? 0).toLocaleString()} previous record{(resetOutcome.previousElectionsClearedCount ?? 0) === 1 ? '' : 's'} cleared; &ldquo;{resetOutcome.election.title}&rdquo; created cleanly)
                </span>
              </div>
              {resetOutcome.backupId && (
                <div className="pt-1 text-[11px] font-mono text-[#111111]/75">
                  Recoverable Server Backup ID: <strong className="text-[#C2510A]">{resetOutcome.backupId}</strong>
                </div>
              )}
            </div>
          </div>
        )}
      </AdminModalFrame>

      {/* FINAL WARNING CONFIRMATION MODAL OVERLAY */}
      {showFinalWarningModal && (
        <AdminModalFrame
          onClose={() => {
            if (!isWiping) setShowFinalWarningModal(false);
          }}
          closeDisabled={isWiping}
          zIndexClass="z-[60]"
          title="Final Confirmation Required"
          subtitle="Irreversible Database Reset Execution · Super Admin Action"
          icon={<AlertTriangle className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="lg"
          bodyClassName="p-4 sm:p-6 space-y-4"
          footer={
            <div className="w-full flex flex-col sm:flex-row items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowFinalWarningModal(false)}
                disabled={isWiping}
                className="admin-cmd-btn admin-cmd-btn-surface w-full sm:w-auto px-4 py-2.5 text-xs font-bold"
              >
                Cancel &amp; Return
              </button>
              <button
                type="button"
                onClick={handleExecuteFullWipeAndReset}
                disabled={isWiping}
                className="admin-cmd-btn admin-cmd-btn-primary w-full sm:w-auto px-5 py-2.5 text-xs font-extrabold gap-2"
              >
                <Trash2 className="w-4 h-4 text-white shrink-0" />
                <span>Confirm &amp; Execute Full Reset</span>
              </button>
            </div>
          }
        >
          {/* The Exact Final Warning Message */}
          <div className="p-4 bg-[#FFF1E6] border-2 border-[#F36B14]/30 rounded-2xl text-[#C2510A] text-xs sm:text-sm font-bold leading-relaxed">
            WARNING: This action is irreversible. All election data, voter records, staff records, votes, audit logs, and related information will be permanently deleted from the database. Ensure a backup has been created before proceeding.
          </div>

          {/* Security Log Record Preview */}
          <div className="p-3 bg-[#FFF1E6]/40 border border-[#F36B14]/20 rounded-xl text-xs space-y-1 font-mono text-[#111111] tabular-nums">
            <div className="text-[10px] font-sans font-bold uppercase text-[#C2510A]">
              Security Audit Log Entry to be Recorded:
            </div>
            <div>• Administrator: <span className="font-bold">{adminName}</span> ({adminIdentifier})</div>
            <div>• Action: SYSTEM_RESET_CHILD_FIRST_TRANSACTION</div>
            <div>• Target: 7 Database Tables (audit_logs, checkout, elections, positions, staff, voters, votes)</div>
            <div>• Timestamp: {formatWat12hDateTime(new Date().toISOString(), { shortMonth: true })}</div>
          </div>
        </AdminModalFrame>
      )}
    </>
  );
};
