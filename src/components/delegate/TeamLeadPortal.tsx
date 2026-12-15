import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyRound,
  Phone,
  ShieldCheck,
  Users,
  CheckCircle2,
  XCircle,
  Send,
  FilePlus2,
  Save,
  Trash2,
  Download,
  Upload,
  ClipboardPaste,
  AlertTriangle,
  RefreshCw,
  LogOut,
  Plus,
  MinusCircle,
  Search,
  Lock,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileSpreadsheet,
  MapPin,
  Ticket,
  UserCheck,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { CommunityDelegate, DelegateSubmission, ElectoralTeamLead, VotingAuthMode } from '../../types';
import { formatNigerianPhone, isValidNigerianPhone } from '../../utils/phoneUtils';
import {
  getVotingModeMeta,
  getExclusiveRegistrationWorkflowConfig,
  isScratchCardMode,
  isScratchCardOnlyMode,
  isScratchCardPhoneMode,
} from '../../utils/votingModeUtils';
import { AdminModalFrame } from '../admin/AdminModalFrame';
import { TeamLeadScratchCardWorkspace } from './TeamLeadScratchCardWorkspace';
import { InactiveWorkflowBanner } from '../common/InactiveWorkflowBanner';

interface TeamLeadPortalProps {
  onNavigateHome: () => void;
  onOpenSelfRegister: () => void;
}

interface EditableDelegateRow {
  id?: string;
  serialNumber: number;
  fullName: string;
  phone: string;
  email?: string;
  department?: string;
  validationStatus?:
    | 'valid'
    | 'duplicate_in_list'
    | 'duplicate_voter'
    | 'duplicate_other_team_lead'
    | 'invalid';
  validationMessage?: string;
}

interface ValidationReport {
  totalSubmitted: number;
  validCount: number;
  duplicateCount: number;
  invalidCount: number;
  rows: Array<{
    id?: string;
    serialNumber: number;
    fullName: string;
    phone: string;
    normalizedPhone: string;
    email?: string;
    department?: string;
    validationStatus: EditableDelegateRow['validationStatus'];
    validationMessage: string;
  }>;
}

const ROWS_PER_PAGE = 50;

export const TeamLeadPortal: React.FC<TeamLeadPortalProps> = ({
  onNavigateHome,
  onOpenSelfRegister,
}) => {
  const {
    authSession,
    election,
    elections,
    loginTeamLead,
    logout,
    communityDelegateRegistrationEnabled,
    registrationSettings,
    notifyCrudFeedback,
  } = useVoting();

  // Login Form State
  const [authCodeInput, setAuthCodeInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Workspace Data State
  const [teamLeadInfo, setTeamLeadInfo] = useState<ElectoralTeamLead | null>(null);
  const [summary, setSummary] = useState({
    totalSubmitted: 0,
    approved: 0,
    rejected: 0,
    invitationsSent: 0,
    registered: 0,
    pending: 0,
  });
  const [submissions, setSubmissions] = useState<DelegateSubmission[]>([]);
  const [ownDelegates, setOwnDelegates] = useState<CommunityDelegate[]>([]);
  const [maxPerSubmission, setMaxPerSubmission] = useState<number>(
    registrationSettings.maxDelegatesPerSubmission || 5000
  );
  const [loadingOverview, setLoadingOverview] = useState(false);

  // Dynamic Form Generator State
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [quantityInput, setQuantityInput] = useState<string>('150');
  const [quantityError, setQuantityError] = useState('');
  const [generatedLimit, setGeneratedLimit] = useState<number>(0);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [rows, setRows] = useState<EditableDelegateRow[]>([]);
  const [rowSearch, setRowSearch] = useState('');
  const [showErrorsOnly, setShowErrorsOnly] = useState(false);
  const [formPage, setFormPage] = useState(1);

  // Import & Bulk Paste State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState('');

  // Validation Summary & Submission State
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);
  const [showValidationModal, setShowValidationModal] = useState(false);
  const [validating, setValidating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lastSubmittedNotice, setLastSubmittedNotice] = useState<{
    submissionReference: string;
    count: number;
  } | null>(null);

  // View Submitted List Status Modal
  const [inspectingSubmission, setInspectingSubmission] = useState<DelegateSubmission | null>(null);

  const isTeamLeadAuth = authSession.role === 'team_lead' && Boolean(authSession.token);
  const [overviewElection, setOverviewElection] = useState<{
    id: string;
    title: string;
    organization?: string;
    status?: string;
    votingAuthMode?: VotingAuthMode;
  } | null>(null);

  const assignedElectionObj = useMemo(() => {
    const tlElectionId = teamLeadInfo?.electionId || (authSession.user as ElectoralTeamLead)?.electionId;
    if (tlElectionId && Array.isArray(elections)) {
      const matched = elections.find((e) => e.id === tlElectionId || e._id === tlElectionId);
      if (matched) return matched;
    }
    return election;
  }, [elections, election, teamLeadInfo?.electionId, authSession.user]);

  const authoritativeVotingMode: VotingAuthMode =
    overviewElection?.votingAuthMode ||
    teamLeadInfo?.votingAuthMode ||
    assignedElectionObj?.votingAuthMode ||
    'registered_voters';
  const authoritativeModeMeta = getVotingModeMeta(authoritativeVotingMode);
  const isOnlyScratchElection = isScratchCardOnlyMode(authoritativeVotingMode);
  const isPhoneScratchElection =
    isScratchCardPhoneMode(authoritativeVotingMode) || authoritativeVotingMode === 'scratch_card';

  const fetchOverview = useCallback(async () => {
    if (!authSession.token || authSession.role !== 'team_lead') return;
    setLoadingOverview(true);
    try {
      const res = await fetch('/api/team-lead-portal/overview', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authSession.token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setTeamLeadInfo(data.teamLead || null);
        setOverviewElection(data.election || null);
        if (data.summary) setSummary(data.summary);
        setSubmissions(Array.isArray(data.submissions) ? data.submissions : []);
        setOwnDelegates(Array.isArray(data.delegates) ? data.delegates : []);
        if (data.limits?.maxDelegatesPerSubmission) {
          setMaxPerSubmission(Number(data.limits.maxDelegatesPerSubmission));
        }
      } else if (res.status === 401 || res.status === 403) {
        notifyCrudFeedback('error', data.message || 'Team Lead session ended.');
      }
    } finally {
      setLoadingOverview(false);
    }
  }, [authSession.token, authSession.role, notifyCrudFeedback]);

  useEffect(() => {
    if (isTeamLeadAuth) {
      void fetchOverview();
      setRows((prev) => {
        if (prev.length > 0 || lastSubmittedNotice) return prev;
        return Array.from({ length: 5 }, (_, idx) => ({
          serialNumber: idx + 1,
          fullName: '',
          phone: '',
        }));
      });
    } else {
      setRows([]);
      setGeneratedLimit(0);
      setActiveDraftId(null);
      setLastSubmittedNotice(null);
    }
  }, [isTeamLeadAuth, fetchOverview, lastSubmittedNotice]);

  useEffect(() => {
    if (!isTeamLeadAuth) return;
    const onSse = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (
        detail?.type === 'delegate_submission_updated' ||
        detail?.type === 'delegate_updated' ||
        detail?.type === 'team_lead_updated'
      ) {
        void fetchOverview();
      }
    };
    window.addEventListener('gvox_delegate_sse', onSse);
    return () => window.removeEventListener('gvox_delegate_sse', onSse);
  }, [isTeamLeadAuth, fetchOverview]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    if (!authCodeInput.trim() || !phoneInput.trim()) {
      setLoginError('Both your single-use Authorization Code and registered Mobile Phone are required.');
      return;
    }
    setLoginBusy(true);
    try {
      const result = await loginTeamLead(authCodeInput.trim(), phoneInput.trim());
      if (!result.success) {
        setLoginError(result.message || 'Authentication failed.');
        return;
      }
      setAuthCodeInput('');
      setPhoneInput('');
    } finally {
      setLoginBusy(false);
    }
  };

  // Generate exactly N delegate entry forms
  const handleGenerateRows = (e: React.FormEvent) => {
    e.preventDefault();
    setQuantityError('');
    const qty = Math.floor(Number(quantityInput));
    if (!Number.isFinite(qty) || qty < 1) {
      setQuantityError('Enter a valid number of delegates (minimum 1).');
      return;
    }
    if (qty > maxPerSubmission) {
      setQuantityError(`Maximum allowed per submission is ${maxPerSubmission.toLocaleString()}.`);
      return;
    }

    const nextRows: EditableDelegateRow[] = Array.from({ length: qty }, (_, idx) => ({
      serialNumber: idx + 1,
      fullName: '',
      phone: '',
      email: '',
      department: '',
    }));
    setGeneratedLimit(qty);
    setActiveDraftId(null);
    setRows(nextRows);
    setFormPage(1);
    setShowErrorsOnly(false);
    setRowSearch('');
    setLastSubmittedNotice(null);
    setShowGenerateModal(false);
    notifyCrudFeedback('success', `Generated ${qty.toLocaleString()} delegate entry forms.`);
  };

  const handleAddRowWithinLimit = () => {
    const effectiveLimit = generatedLimit > 0 ? generatedLimit : maxPerSubmission;
    if (rows.length >= effectiveLimit) {
      notifyCrudFeedback(
        'info',
        generatedLimit > 0
          ? `Row limit (${generatedLimit}) reached. Click "GENERATE DELEGATE LIST" to regenerate with a larger quantity.`
          : `Maximum allowed per submission (${maxPerSubmission.toLocaleString()}) reached.`
      );
      return;
    }
    setRows((prev) => [
      ...prev,
      {
        serialNumber: prev.length + 1,
        fullName: '',
        phone: '',
        email: '',
        department: '',
      },
    ]);
  };

  const handleRemoveRow = (serialNumber: number) => {
    setRows((prev) =>
      prev
        .filter((r) => r.serialNumber !== serialNumber)
        .map((r, idx) => ({ ...r, serialNumber: idx + 1 }))
    );
  };

  const handleUpdateRow = (
    serialNumber: number,
    field: 'fullName' | 'phone' | 'email' | 'department',
    value: string
  ) => {
    setRows((prev) =>
      prev.map((r) =>
        r.serialNumber === serialNumber
          ? {
              ...r,
              [field]: value,
              validationStatus: undefined,
              validationMessage: undefined,
            }
          : r
      )
    );
  };

  const handleClearForm = () => {
    setRows((prev) =>
      prev.map((r) => ({
        serialNumber: r.serialNumber,
        fullName: '',
        phone: '',
        email: '',
        department: '',
      }))
    );
    setValidationReport(null);
    setShowErrorsOnly(false);
    notifyCrudFeedback('info', 'Cleared delegate entry fields.');
  };

  const handleDownloadTemplate = () => {
    const count = generatedLimit > 0 ? Math.min(generatedLimit, 250) : 25;
    const lines = ['Serial Number,Full Name,Mobile Phone Number,Email (Optional),Department (Optional)'];
    for (let i = 1; i <= count; i++) {
      lines.push(`${i},,,,`);
    }
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gvox_delegate_template_${count}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const applyImportedPairs = (
    pairs: Array<{ fullName: string; phone: string; email?: string; department?: string }>,
    sourceLabel: string
  ) => {
    if (pairs.length === 0) {
      notifyCrudFeedback('error', `No valid rows found in ${sourceLabel}.`);
      return;
    }

    const limit = generatedLimit > 0 ? generatedLimit : Math.min(pairs.length, maxPerSubmission);
    if (generatedLimit > 0 && pairs.length > generatedLimit) {
      notifyCrudFeedback(
        'info',
        `${pairs.length} rows detected, truncated to your generated form quantity (${generatedLimit}). Regenerate form to increase quantity.`
      );
    }

    const effectiveCount = Math.min(pairs.length, limit);
    const baseLen = generatedLimit > 0 ? generatedLimit : effectiveCount;
    const nextRows: EditableDelegateRow[] = Array.from({ length: baseLen }, (_, idx) => {
      const existing = rows[idx];
      const imported = pairs[idx];
      if (imported) {
        return {
          serialNumber: idx + 1,
          fullName: imported.fullName,
          phone: imported.phone,
          email: imported.email || '',
          department: imported.department || '',
        };
      }
      return (
        existing || {
          serialNumber: idx + 1,
          fullName: '',
          phone: '',
          email: '',
          department: '',
        }
      );
    });

    if (generatedLimit === 0) setGeneratedLimit(baseLen);
    setRows(nextRows);
    setFormPage(1);
    setShowErrorsOnly(false);
    notifyCrudFeedback('success', `Populated ${effectiveCount.toLocaleString()} row(s) from ${sourceLabel}.`);
  };

  const parseDelimitedLines = (
    text: string
  ): Array<{ fullName: string; phone: string; email?: string; department?: string }> => {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const results: Array<{ fullName: string; phone: string; email?: string; department?: string }> = [];

    lines.forEach((line, idx) => {
      // Split tab, semicolon, or CSV with quotes
      const rawCells = line.includes('\t')
        ? line.split('\t')
        : line.includes(';')
        ? line.split(';')
        : line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
      const cells = rawCells.map((c) => c.trim().replace(/^"|"$/g, '').trim());

      // Skip obvious header line
      if (
        idx === 0 &&
        cells.some((c) => /full\s*name|delegate\s*name|mobile|phone/i.test(c))
      ) {
        return;
      }

      if (cells.length >= 3 && /^\d+$/.test(cells[0])) {
        // S/N, Name, Phone, [Email], [Department]
        results.push({
          fullName: cells[1] || '',
          phone: cells[2] || '',
          email: cells[3] || '',
          department: cells[4] || '',
        });
      } else if (cells.length >= 2) {
        results.push({
          fullName: cells[0] || '',
          phone: cells[1] || '',
          email: cells[2] || '',
          department: cells[3] || '',
        });
      }
    });
    return results;
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      // Support SpreadsheetML XML (.xls) as well as CSV/TSV
      if (content.includes('<Workbook') && content.includes('<Row>')) {
        try {
          const doc = new DOMParser().parseFromString(content, 'text/xml');
          const rowEls = Array.from(doc.getElementsByTagName('Row'));
          const pairs: Array<{ fullName: string; phone: string }> = [];
          rowEls.forEach((rowEl, rIdx) => {
            const cells = Array.from(rowEl.getElementsByTagName('Data')).map((d) =>
              (d.textContent || '').trim()
            );
            if (rIdx === 0 && cells.some((c) => /name|phone|mobile/i.test(c))) return;
            if (cells.length >= 3 && /^\d+$/.test(cells[0])) {
              pairs.push({ fullName: cells[1] || '', phone: cells[2] || '' });
            } else if (cells.length >= 2) {
              pairs.push({ fullName: cells[0] || '', phone: cells[1] || '' });
            }
          });
          applyImportedPairs(pairs, file.name);
        } catch {
          notifyCrudFeedback('error', 'Unable to parse XML spreadsheet. Save as CSV UTF-8 and retry.');
        }
      } else {
        const pairs = parseDelimitedLines(content);
        applyImportedPairs(pairs, file.name);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleApplyBulkPaste = () => {
    const pairs = parseDelimitedLines(pasteText);
    applyImportedPairs(pairs, 'Bulk Paste');
    setShowPasteModal(false);
    setPasteText('');
  };

  const handleSaveDraft = async () => {
    if (!authSession.token || rows.length === 0) return;
    const nonEmpty = rows.filter((r) => r.fullName.trim() || r.phone.trim());
    if (nonEmpty.length === 0) {
      notifyCrudFeedback('error', 'Enter at least one delegate name or phone before saving a draft.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/team-lead-portal/submissions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.token}`,
        },
        body: JSON.stringify({
          mode: 'draft',
          draftId: activeDraftId || undefined,
          targetQuantity: generatedLimit || nonEmpty.length,
          delegates: nonEmpty,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        notifyCrudFeedback('error', data.message || 'Unable to save draft.');
        return;
      }
      setActiveDraftId(data.submission?.id || null);
      notifyCrudFeedback('success', data.message || 'Draft saved successfully.');
      await fetchOverview();
    } finally {
      setSubmitting(false);
    }
  };

  const getEffectiveSubmissionRows = () => {
    if (generatedLimit > 0) return rows;
    return rows
      .filter((r) => r.fullName.trim() || r.phone.trim())
      .map((r, idx) => ({
        ...r,
        serialNumber: idx + 1,
      }));
  };

  const handleValidateBeforeSubmit = async () => {
    if (!authSession.token || rows.length === 0) return;
    const targetRows = getEffectiveSubmissionRows();
    if (targetRows.length === 0) {
      notifyCrudFeedback('error', 'Enter at least one delegate full name and mobile phone number.');
      return;
    }
    setValidating(true);
    try {
      const res = await fetch('/api/team-lead-portal/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.token}`,
        },
        body: JSON.stringify({
          delegates: targetRows,
          draftId: activeDraftId || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.report) {
        notifyCrudFeedback('error', data.message || 'Validation check failed.');
        return;
      }
      const report: ValidationReport = data.report;
      setValidationReport(report);
      // Sync normalized phones & validation messages onto visible rows without silently discarding anything
      setRows(
        report.rows.map((r) => ({
          id: r.id,
          serialNumber: r.serialNumber,
          fullName: r.fullName,
          phone: r.normalizedPhone || r.phone,
          email: r.email || '',
          department: r.department || '',
          validationStatus: r.validationStatus,
          validationMessage: r.validationMessage,
        }))
      );
      setShowValidationModal(true);
    } finally {
      setValidating(false);
    }
  };

  const handleConfirmFinalSubmit = async () => {
    if (!authSession.token || rows.length === 0) return;
    const targetRows = getEffectiveSubmissionRows();
    if (targetRows.length === 0) {
      notifyCrudFeedback('error', 'Enter at least one delegate full name and mobile phone number.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/team-lead-portal/submissions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.token}`,
        },
        body: JSON.stringify({
          mode: 'submit',
          draftId: activeDraftId || undefined,
          targetQuantity: generatedLimit || targetRows.length,
          delegates: targetRows,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        if (data.report) {
          setValidationReport(data.report);
        }
        notifyCrudFeedback('error', data.message || 'Submission could not be completed.');
        return;
      }

      setShowValidationModal(false);
      setLastSubmittedNotice({
        submissionReference: data.submission?.submissionReference || 'SUBMITTED',
        count: data.submission?.submittedCount || targetRows.length,
      });
      setRows([]);
      setGeneratedLimit(0);
      setActiveDraftId(null);
      setValidationReport(null);
      notifyCrudFeedback('success', data.message || 'Delegate list submitted successfully!');
      await fetchOverview();
    } finally {
      setSubmitting(false);
    }
  };

  const handleResumeDraft = (sub: DelegateSubmission) => {
    const draftDelegates = ownDelegates
      .filter((d) => d.submissionId === sub.id)
      .sort((a, b) => a.serialNumber - b.serialNumber);
    const limit = Math.max(sub.targetQuantity || draftDelegates.length, draftDelegates.length);
    const restored: EditableDelegateRow[] = Array.from({ length: limit }, (_, idx) => {
      const matched = draftDelegates[idx];
      return {
        id: matched?.id,
        serialNumber: idx + 1,
        fullName: matched?.fullName || '',
        phone: matched?.normalizedPhone || matched?.phone || '',
        email: matched?.email || '',
        department: matched?.department || '',
      };
    });
    setActiveDraftId(sub.id);
    setGeneratedLimit(limit);
    setRows(restored);
    setFormPage(1);
    setShowErrorsOnly(false);
    notifyCrudFeedback('info', `Loaded draft ${sub.submissionReference} (${limit} rows).`);
  };

  const filteredRows = useMemo(() => {
    const q = rowSearch.trim().toLowerCase();
    return rows.filter((r) => {
      if (showErrorsOnly && (!r.validationStatus || r.validationStatus === 'valid')) return false;
      if (!q) return true;
      return (
        r.fullName.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        (r.email || '').toLowerCase().includes(q) ||
        (r.department || '').toLowerCase().includes(q) ||
        String(r.serialNumber).includes(q)
      );
    });
  }, [rows, rowSearch, showErrorsOnly]);

  const totalFormPages = Math.max(1, Math.ceil(filteredRows.length / ROWS_PER_PAGE));
  const pagedRows = useMemo(() => {
    const safePage = Math.min(formPage, totalFormPages);
    const start = (safePage - 1) * ROWS_PER_PAGE;
    return filteredRows.slice(start, start + ROWS_PER_PAGE);
  }, [filteredRows, formPage, totalFormPages]);

  const liveClientIssuesCount = useMemo(() => {
    return rows.filter(
      (r) => r.validationStatus && r.validationStatus !== 'valid'
    ).length;
  }, [rows]);

  // Suspension Gate (only blocks normal self-registration when election is not scratch-card and Team Lead is not already signed in)
  if (!communityDelegateRegistrationEnabled && !isScratchCardMode(authoritativeVotingMode) && !isTeamLeadAuth) {
    return (
      <div className="max-w-3xl mx-auto py-8 px-4">
        <div className="bg-white border border-[#F36B14]/25 rounded-2xl p-6 sm:p-10 text-center space-y-5 shadow-md">
          <div className="w-16 h-16 rounded-2xl bg-[#FFF1E6] border border-[#F36B14]/30 flex items-center justify-center mx-auto text-[#F36B14]">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <span className="px-3 py-1 rounded-lg bg-[#111111] text-white text-[11px] font-extrabold uppercase tracking-wider">
              Channel Temporarily Suspended
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#111111]">
              Community Delegate Registration Is Currently Off
            </h1>
            <p className="text-xs sm:text-sm text-[#111111]/75 max-w-lg mx-auto leading-relaxed">
              The Super Administrator has turned off the Community Delegate Self-Registration channel. Electoral Team Lead submissions and self-registrations will resume once enabled.
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateHome}
            className="admin-cmd-btn admin-cmd-btn-orange px-5 py-2.5 text-xs font-extrabold"
          >
            Return to Election Home
          </button>
        </div>
      </div>
    );
  }

  // Unauthenticated Team Lead Login View
  if (!isTeamLeadAuth) {
    const publicWf = getExclusiveRegistrationWorkflowConfig(election?.votingAuthMode);
    if (!publicWf.allowTeamLeadPortal) {
      return (
        <div className="max-w-xl mx-auto py-8 sm:py-12 px-4 space-y-4 animate-in fade-in duration-300">
          <InactiveWorkflowBanner
            votingAuthMode={election?.votingAuthMode}
            electionTitle={election?.title}
            processLabel="Electoral Team Lead Portal"
          />
          <div className="flex justify-center">
            <button
              type="button"
              onClick={onNavigateHome}
              className="admin-cmd-btn admin-cmd-btn-orange px-5 py-2.5 text-xs font-extrabold"
            >
              Return to Election Home
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="max-w-xl mx-auto py-6 sm:py-10 px-4 space-y-5 animate-in fade-in duration-300">
        <div className="bg-white border border-[#F36B14]/25 rounded-2xl shadow-[0_20px_50px_-15px_rgba(17,17,17,0.16)] overflow-hidden">
          <div className="bg-[#111111] text-white px-6 py-5 border-b border-white/10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F36B14] text-white flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#F36B14]">
                  Isolated Community Portal
                </p>
                <h1 className="text-lg sm:text-xl font-extrabold text-white">
                  Electoral Team Lead Access
                </h1>
              </div>
            </div>
          </div>

          <form onSubmit={handleLoginSubmit} className="p-6 space-y-4">
            <p className="text-xs text-[#111111]/75 leading-relaxed">
              Enter the unique single-use authorization code sent to your SMS inbox and confirm your registered mobile phone number to access your assigned community delegate workspace.
            </p>

            {loginError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-800">
                {loginError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#111111] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#F36B14]" />
                Single-Use Authorization Code *
              </label>
              <input
                type="text"
                required
                data-keep-case="true"
                value={authCodeInput}
                onChange={(e) => setAuthCodeInput(e.target.value)}
                placeholder="e.g. GOV-XXXXX-XXXXX"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm font-mono font-bold tracking-wider focus:outline-none focus:border-[#F36B14]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#111111] flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-[#F36B14]" />
                Registered Phone Number (Identity Verification) *
              </label>
              <input
                type="tel"
                required
                data-keep-case="true"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="e.g. 08031234567 or +2348031234567"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm font-mono focus:outline-none focus:border-[#F36B14]"
              />
            </div>

            <button
              type="submit"
              disabled={loginBusy}
              className="w-full admin-cmd-btn admin-cmd-btn-orange py-3 text-sm font-extrabold gap-2 justify-center"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{loginBusy ? 'Verifying Single-Use Code...' : 'Verify & Open Team Lead Portal'}</span>
            </button>

            {publicWf.allowDelegateSelfRegistrationInvitations && (
              <div className="pt-3 border-t border-[#111111]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <span className="text-[#111111]/70">Are you an invited community delegate?</span>
                <button
                  type="button"
                  onClick={onOpenSelfRegister}
                  className="font-extrabold text-[#C2510A] hover:text-[#F36B14] inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Open Delegate Self-Registration</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    );
  }

  // Authenticated Team Lead Dashboard
  const tl = teamLeadInfo || (authSession.user as ElectoralTeamLead);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Team Lead Workspace Header */}
      <div className="bg-[#111111] text-white rounded-2xl p-5 sm:p-6 border border-[#F36B14]/30 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-md bg-[#F36B14] text-white text-[11px] font-extrabold uppercase tracking-wider">
              Electoral Team Lead Workspace
            </span>
            <span className="px-2.5 py-1 rounded-md bg-white/10 text-[#FFF1E6] text-[11px] font-bold inline-flex items-center gap-1">
              <MapPin className="w-3 h-3 text-[#F36B14]" />
              {tl?.community || 'Assigned Community'}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate">
            Welcome, {tl?.fullName || tl?.name || 'Team Lead'}
          </h1>
          <p className="text-xs text-white/80">
            Assigned Election:{' '}
            <strong className="text-white">{tl?.electionTitle || tl?.electionId}</strong> · Phone:{' '}
            <span className="font-mono">{tl?.normalizedPhone || tl?.phone}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!isOnlyScratchElection && !isPhoneScratchElection && communityDelegateRegistrationEnabled && (
            <button
              type="button"
              onClick={() => {
                setQuantityError('');
                setShowGenerateModal(true);
              }}
              className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2.5 text-xs sm:text-sm font-extrabold gap-2 shadow-md"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>GENERATE DELEGATE LIST</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void fetchOverview()}
            className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>

          <button
            type="button"
            onClick={() => {
              logout();
              onNavigateHome();
            }}
            className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-red-600/80 border border-white/20 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Authoritative Admin Election Voting Method Banner (Locked to Election Configuration) */}
      <div className="bg-white border border-[#F36B14]/25 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/30 text-[#F36B14] flex items-center justify-center shrink-0">
            {isScratchCardMode(authoritativeVotingMode) ? (
              <Ticket className="w-5 h-5" />
            ) : (
              <UserCheck className="w-5 h-5" />
            )}
          </div>
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
              Administrator Configured Voting Method (Locked)
            </p>
            <h2 className="text-sm sm:text-base font-extrabold text-[#111111]">
              {authoritativeModeMeta.title}
            </h2>
            <p className="text-xs text-[#111111]/70 mt-0.5">
              {authoritativeModeMeta.description}
            </p>
          </div>
        </div>
        <span className="px-3 py-1.5 rounded-lg bg-[#111111] text-white text-[11px] font-extrabold uppercase tracking-wider shrink-0 self-start sm:self-center">
          {authoritativeModeMeta.shortLabel}
        </span>
      </div>

      {isOnlyScratchElection ? (
        <InactiveWorkflowBanner
          votingAuthMode={authoritativeVotingMode}
          electionTitle={overviewElection?.title || assignedElectionObj?.title || tl?.electionTitle}
          processLabel="Electoral Team Lead Portal & Delegate Submissions"
        />
      ) : isPhoneScratchElection && authSession.token && tl ? (
        <TeamLeadScratchCardWorkspace
          token={authSession.token}
          teamLead={tl}
          onNotify={notifyCrudFeedback}
        />
      ) : !communityDelegateRegistrationEnabled ? (
        <div className="bg-white border border-[#F36B14]/25 rounded-2xl p-6 text-center space-y-3">
          <Lock className="w-7 h-7 text-[#F36B14] mx-auto" />
          <h3 className="text-sm font-extrabold text-[#111111]">
            Community Delegate Self-Registration Is Currently Suspended
          </h3>
          <p className="text-xs text-[#111111]/70 max-w-md mx-auto">
            Normal delegate submission is turned off by the Super Administrator.
          </p>
        </div>
      ) : (
        <>

      <div className="bg-[#FFF1E6]/75 border border-[#F36B14]/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div>
          <h3 className="font-extrabold text-[#111111] uppercase tracking-wide">
            SUBMIT DELEGATES FOR VOTER REGISTRATION
          </h3>
          <p className="text-[#111111]/75 mt-0.5">
            After Administrator approval, approved delegates receive a single-use <span className="font-mono font-bold text-[#C2510A]">GOV</span> registration invitation code via SMS. Invitation codes are for self-registration only and cannot be used to vote (voting requires Voter ID + G-VOX Voting Access Code).
          </p>
        </div>
      </div>

      {/* Team Lead KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Submitted', value: summary.totalSubmitted },
          { label: 'Approved', value: summary.approved },
          { label: 'Rejected', value: summary.rejected },
          { label: 'SMS Invites Sent', value: summary.invitationsSent },
          { label: 'Registered Voters', value: summary.registered },
          { label: 'Pending Completion', value: summary.pending },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-[#F36B14]/20 rounded-2xl p-4 shadow-2xs">
            <p className="text-[11px] font-bold text-[#111111]/70 truncate">{k.label}</p>
            <p className="text-xl sm:text-2xl font-mono font-black text-[#111111] tabular-nums mt-1">
              {k.value.toLocaleString()}
            </p>
          </div>
        ))}
      </div>

      {/* Success Reference Confirmation Banner */}
      {lastSubmittedNotice && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-extrabold text-emerald-950">
                Delegate List Submitted for Super Admin Approval!
              </h3>
              <p className="text-xs text-emerald-900 mt-0.5">
                Submission Reference:{' '}
                <span className="font-mono font-black select-all">
                  {lastSubmittedNotice.submissionReference}
                </span>{' '}
                · Total Records: {lastSubmittedNotice.count.toLocaleString()}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastSubmittedNotice(null)}
            className="text-xs font-bold text-emerald-900 underline cursor-pointer self-start sm:self-center"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Dynamic Delegate Registration Form Builder */}
      {rows.length > 0 && (
        <div className="bg-white border border-[#F36B14]/25 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-[#F36B14]/15 pb-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-extrabold text-[#111111]">
                  Delegate Entry Form (
                  {generatedLimit > 0
                    ? `${rows.length.toLocaleString()} / ${generatedLimit.toLocaleString()} Slots`
                    : `${rows.length.toLocaleString()} Ready Slots`}
                  )
                </h2>
                {activeDraftId && (
                  <span className="px-2 py-0.5 rounded bg-[#FFF1E6] border border-[#F36B14]/25 text-[10px] font-bold text-[#C2510A]">
                    ACTIVE DRAFT
                  </span>
                )}
              </div>
              <p className="text-xs text-[#111111]/70 mt-0.5">
                Enter delegate legal full names and Nigerian mobile phone numbers. Import CSV/SpreadsheetML or paste bulk columns directly.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>Download Template</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,.tsv,.xls"
                onChange={handleImportFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>Import Excel/CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setShowPasteModal(true)}
                className="admin-cmd-btn admin-cmd-btn-soft px-3 py-2 text-xs font-bold gap-1.5"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>Bulk Paste</span>
              </button>

              <button
                type="button"
                disabled={rows.length >= (generatedLimit > 0 ? generatedLimit : maxPerSubmission)}
                onClick={handleAddRowWithinLimit}
                title={
                  rows.length >= (generatedLimit > 0 ? generatedLimit : maxPerSubmission)
                    ? 'Reached generated slot count. Click GENERATE DELEGATE LIST to change quantity.'
                    : 'Add another delegate entry row'
                }
                className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold gap-1 disabled:opacity-45"
              >
                <Plus className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>Add Entry</span>
              </button>

              <button
                type="button"
                onClick={handleClearForm}
                className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold text-red-700 gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Form</span>
              </button>
            </div>
          </div>

          {/* Search & Error Filter Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#111111]/45 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rowSearch}
                onChange={(e) => {
                  setRowSearch(e.target.value);
                  setFormPage(1);
                }}
                placeholder="Search rows by serial number, full name, or phone..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#111111]/15 text-xs focus:outline-none focus:border-[#F36B14]"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {liveClientIssuesCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowErrorsOnly((p) => !p);
                    setFormPage(1);
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    showErrorsOnly
                      ? 'bg-red-600 text-white border-red-700'
                      : 'bg-red-50 text-red-800 border-red-200'
                  }`}
                >
                  {showErrorsOnly ? 'Showing Flagged Only' : `Show Flagged (${liveClientIssuesCount})`}
                </button>
              )}
              <span className="text-xs font-mono text-[#111111]/70">
                Page {formPage} / {totalFormPages}
              </span>
            </div>
          </div>

          {/* Paginated Delegate Rows Table */}
          <div className="border border-[#111111]/12 rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#111111] text-white z-10">
                  <tr className="text-[11px] font-extrabold uppercase tracking-wider">
                    <th className="py-2.5 px-3 w-16">S/N</th>
                    <th className="py-2.5 px-3 min-w-[200px]">Full Name *</th>
                    <th className="py-2.5 px-3 min-w-[160px]">Mobile Phone Number *</th>
                    <th className="py-2.5 px-3 min-w-[180px]">Email (Optional)</th>
                    <th className="py-2.5 px-3 min-w-[160px]">Department / Unit</th>
                    <th className="py-2.5 px-3">Validation Status</th>
                    <th className="py-2.5 px-3 w-14 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111111]/8">
                  {pagedRows.map((row) => {
                    const hasIssue =
                      row.validationStatus && row.validationStatus !== 'valid';
                    return (
                      <tr
                        key={row.serialNumber}
                        className={hasIssue ? 'bg-red-50/60' : 'hover:bg-[#FFFBF7]'}
                      >
                        <td className="py-2 px-3 font-mono font-bold text-[#111111]">
                          {row.serialNumber}
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            autoFocus={row.serialNumber === 1 && !row.fullName && generatedLimit === 0}
                            value={row.fullName}
                            onChange={(e) =>
                              handleUpdateRow(row.serialNumber, 'fullName', e.target.value)
                            }
                            placeholder={`Delegate #${row.serialNumber} full name`}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#111111]/15 bg-white text-xs focus:outline-none focus:border-[#F36B14]"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="tel"
                            data-keep-case="true"
                            value={row.phone}
                            onChange={(e) =>
                              handleUpdateRow(row.serialNumber, 'phone', e.target.value)
                            }
                            onBlur={(e) => {
                              const raw = e.target.value.trim();
                              if (raw && isValidNigerianPhone(raw)) {
                                handleUpdateRow(
                                  row.serialNumber,
                                  'phone',
                                  formatNigerianPhone(raw)
                                );
                              }
                            }}
                            placeholder="080xxxxxxxx"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#111111]/15 bg-white font-mono text-xs focus:outline-none focus:border-[#F36B14]"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="email"
                            data-keep-case="true"
                            value={row.email || ''}
                            onChange={(e) =>
                              handleUpdateRow(row.serialNumber, 'email', e.target.value)
                            }
                            placeholder="optional@email.com"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#111111]/15 bg-white text-xs focus:outline-none focus:border-[#F36B14]"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={row.department || ''}
                            onChange={(e) =>
                              handleUpdateRow(row.serialNumber, 'department', e.target.value)
                            }
                            placeholder="Optional unit/ward"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#111111]/15 bg-white text-xs focus:outline-none focus:border-[#F36B14]"
                          />
                        </td>
                        <td className="py-2 px-3">
                          {row.validationStatus === 'valid' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Valid
                            </span>
                          ) : row.validationStatus ? (
                            <span className="inline-flex items-center gap-1 text-red-700 font-bold">
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{row.validationMessage}</span>
                            </span>
                          ) : (
                            <span className="text-[#111111]/45">Ready</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.serialNumber)}
                            title="Remove this row"
                            className="p-1 text-[#111111]/55 hover:text-red-700 cursor-pointer"
                          >
                            <MinusCircle className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalFormPages > 1 && (
              <div className="px-4 py-2.5 border-t border-[#111111]/10 flex items-center justify-between text-xs bg-[#FFFBF7]">
                <span className="font-mono text-[#111111]/70">
                  Showing rows {(formPage - 1) * ROWS_PER_PAGE + 1}–
                  {Math.min(formPage * ROWS_PER_PAGE, filteredRows.length)} of{' '}
                  {filteredRows.length.toLocaleString()}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={formPage <= 1}
                    onClick={() => setFormPage((p) => Math.max(1, p - 1))}
                    className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1 text-xs disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={formPage >= totalFormPages}
                    onClick={() => setFormPage((p) => Math.min(totalFormPages, p + 1))}
                    className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1 text-xs disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Save Draft & Submit Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <p className="text-xs text-[#111111]/70">
              All entries undergo Nigerian format normalization, intra-list duplicate checks, and cross-election voter/Team Lead duplicate detection before submission.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSaveDraft()}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2.5 text-xs font-bold gap-1.5"
              >
                <Save className="w-4 h-4 text-[#F36B14]" />
                <span>Save as Draft</span>
              </button>
              <button
                type="button"
                disabled={validating || submitting}
                onClick={() => void handleValidateBeforeSubmit()}
                className="admin-cmd-btn admin-cmd-btn-orange px-5 py-2.5 text-xs sm:text-sm font-extrabold gap-2"
              >
                <Send className="w-4 h-4" />
                <span>{validating ? 'Validating List...' : 'Submit Delegate List'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submission History & Live Progress Tracker */}
      <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#111111]">
              Your Delegate Submissions ({submissions.length})
            </h2>
            <p className="text-xs text-[#111111]/70">
              Resume saved drafts or monitor Super Admin approval and voter registration completion progress.
            </p>
          </div>
          {rows.length === 0 && (
            <button
              type="button"
              onClick={() => setShowGenerateModal(true)}
              className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-2 text-xs font-bold gap-1.5"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-[#F36B14]" />
              <span>New List</span>
            </button>
          )}
        </div>

        {submissions.length === 0 ? (
          <div className="py-10 text-center space-y-2 border border-dashed border-[#F36B14]/30 rounded-xl bg-[#FFFBF7]">
            <FileSpreadsheet className="w-8 h-8 text-[#F36B14]/50 mx-auto" />
            <p className="text-sm font-bold text-[#111111]">No delegate lists generated yet</p>
            <p className="text-xs text-[#111111]/65 max-w-md mx-auto">
              Click <strong>GENERATE DELEGATE LIST</strong> above to specify how many delegates you want to submit for {tl?.community || 'your community'}.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {submissions.map((sub) => (
              <div
                key={sub.id}
                className="rounded-xl border border-[#111111]/12 bg-[#FFFBF7] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-extrabold text-[#111111]">
                      {sub.submissionReference}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white border border-black/10 text-[10px] font-bold uppercase text-[#C2510A]">
                      {sub.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-[#111111]/75 font-mono tabular-nums">
                    Submitted: {sub.submittedCount} · Approved: {sub.approvedCount ?? 0} · Rejected:{' '}
                    {sub.rejectedCount ?? 0} · Registered Voters: {sub.registeredCount ?? 0}
                  </p>
                  {sub.rejectionReason && (
                    <p className="text-xs font-bold text-red-700">
                      Rejection Reason: {sub.rejectionReason}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {sub.status === 'draft' ? (
                    <button
                      type="button"
                      onClick={() => handleResumeDraft(sub)}
                      className="admin-cmd-btn admin-cmd-btn-orange px-3.5 py-2 text-xs font-bold"
                    >
                      Resume Draft
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setInspectingSubmission(sub)}
                      className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#F36B14]" />
                      <span>Track Status</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
        </>
      )}

      {/* GENERATE DELEGATE LIST MODAL */}
      {showGenerateModal && (
        <AdminModalFrame
          onClose={() => setShowGenerateModal(false)}
          title="Generate Delegate Registration Form"
          subtitle={`Supports dynamic bulk entry up to ${maxPerSubmission.toLocaleString()} delegates`}
          icon={<FilePlus2 className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="md"
          footer={
            <div className="w-full flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGenerateModal(false)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="generate-qty-form"
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-extrabold"
              >
                Generate Form
              </button>
            </div>
          }
        >
          <form id="generate-qty-form" onSubmit={handleGenerateRows} className="space-y-4">
            <label className="block space-y-2">
              <span className="text-sm font-extrabold text-[#111111] block">
                How many delegates do you want to submit?
              </span>
              <input
                type="number"
                min={1}
                max={maxPerSubmission}
                required
                value={quantityInput}
                onChange={(e) => setQuantityInput(e.target.value)}
                placeholder="Example: 150"
                className="w-full px-4 py-3 rounded-xl border border-[#111111]/20 text-lg font-mono font-black focus:outline-none focus:border-[#F36B14]"
              />
            </label>
            {quantityError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-800">
                {quantityError}
              </div>
            )}
            <p className="text-xs text-[#111111]/70">
              Exactly that number of numbered delegate rows (Serial Number, Full Name, Mobile Phone Number) will be generated cleanly without page freeze.
            </p>
          </form>
        </AdminModalFrame>
      )}

      {/* BULK PASTE MODAL */}
      {showPasteModal && (
        <AdminModalFrame
          onClose={() => setShowPasteModal(false)}
          title="Bulk Paste Delegate List"
          subtitle="Paste rows copied directly from Excel, Google Sheets, or CSV (Full Name, Phone Number)"
          icon={<ClipboardPaste className="w-5 h-5" />}
          defaultSize="2xl"
          footer={
            <div className="w-full flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyBulkPaste}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-extrabold"
              >
                Populate Form Rows
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <textarea
              rows={10}
              data-keep-case="true"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={'Amina Bello, 08031234567\nChinedu Okafor\t08123456789'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 font-mono text-xs focus:outline-none focus:border-[#F36B14]"
            />
          </div>
        </AdminModalFrame>
      )}

      {/* PRE-SUBMISSION VALIDATION SUMMARY MODAL */}
      {showValidationModal && validationReport && (
        <AdminModalFrame
          onClose={() => setShowValidationModal(false)}
          title="Delegate List Validation Summary"
          subtitle="Every record was checked — no rows were silently discarded"
          icon={<ShieldCheck className="w-5 h-5" />}
          headerTone={
            validationReport.invalidCount > 0 || validationReport.duplicateCount > 0
              ? 'executive-dark'
              : 'orange'
          }
          defaultSize="lg"
          footer={
            <div className="w-full flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setShowValidationModal(false);
                  if (validationReport.invalidCount > 0 || validationReport.duplicateCount > 0) {
                    setShowErrorsOnly(true);
                    setFormPage(1);
                  }
                }}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Back to Form &amp; Edit
              </button>
              <button
                type="button"
                disabled={
                  submitting ||
                  validationReport.validCount === 0 ||
                  validationReport.invalidCount > 0 ||
                  validationReport.duplicateCount > 0
                }
                onClick={() => void handleConfirmFinalSubmit()}
                className="admin-cmd-btn admin-cmd-btn-orange px-5 py-2 text-xs font-extrabold gap-1.5 disabled:opacity-45"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Submitting...' : 'Confirm & Submit Delegate List'}</span>
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="rounded-xl border border-[#111111]/12 p-3">
                <span className="text-[10px] font-bold uppercase text-[#111111]/65 block">
                  Total Delegates Submitted
                </span>
                <span className="text-xl font-mono font-black text-[#111111]">
                  {validationReport.totalSubmitted.toLocaleString()}
                </span>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <span className="text-[10px] font-bold uppercase text-emerald-800 block">
                  Valid Entries
                </span>
                <span className="text-xl font-mono font-black text-emerald-900">
                  {validationReport.validCount.toLocaleString()}
                </span>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <span className="text-[10px] font-bold uppercase text-amber-800 block">
                  Duplicate Entries
                </span>
                <span className="text-xl font-mono font-black text-amber-900">
                  {validationReport.duplicateCount.toLocaleString()}
                </span>
              </div>
              <div className="rounded-xl border border-red-200 bg-red-50 p-3">
                <span className="text-[10px] font-bold uppercase text-red-800 block">
                  Invalid Entries
                </span>
                <span className="text-xl font-mono font-black text-red-900">
                  {validationReport.invalidCount.toLocaleString()}
                </span>
              </div>
            </div>

            {validationReport.invalidCount > 0 || validationReport.duplicateCount > 0 ? (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 space-y-2 text-xs text-red-900">
                <div className="font-extrabold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                  <span>
                    Please correct the flagged duplicate or invalid entries before final submission:
                  </span>
                </div>
                <ul className="max-h-48 overflow-y-auto space-y-1 pl-4 list-disc">
                  {validationReport.rows
                    .filter((r) => r.validationStatus !== 'valid')
                    .slice(0, 50)
                    .map((r) => (
                      <li key={r.serialNumber}>
                        <strong>Row #{r.serialNumber}</strong> ({r.fullName || 'Unnamed'} ·{' '}
                        {r.phone || 'No Phone'}): {r.validationMessage}
                      </li>
                    ))}
                </ul>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">
                All {validationReport.validCount.toLocaleString()} delegate entries passed Nigerian phone normalization and duplicate checks across the entire election. Click &quot;Confirm &amp; Submit Delegate List&quot; to send for Super Admin approval.
              </div>
            )}
          </div>
        </AdminModalFrame>
      )}

      {/* INSPECT SUBMISSION STATUS MODAL (NO REGISTRATION CODES EXPOSED) */}
      {inspectingSubmission && (
        <AdminModalFrame
          onClose={() => setInspectingSubmission(null)}
          title={`Submission Status · ${inspectingSubmission.submissionReference}`}
          subtitle="Submitted lists are locked from direct edits; registration codes remain private to delegates"
          icon={<Users className="w-5 h-5" />}
          defaultSize="3xl"
          footer={
            <div className="w-full flex justify-end">
              <button
                type="button"
                onClick={() => setInspectingSubmission(null)}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-bold"
              >
                Close
              </button>
            </div>
          }
        >
          <div className="border border-[#111111]/12 rounded-xl overflow-hidden max-h-[420px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#111111] text-white">
                <tr className="text-[11px] font-extrabold uppercase">
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-3">Full Name</th>
                  <th className="py-2.5 px-3">Phone</th>
                  <th className="py-2.5 px-3">Approval</th>
                  <th className="py-2.5 px-3">SMS Invite</th>
                  <th className="py-2.5 px-3">Voter Registration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#111111]/8">
                {ownDelegates
                  .filter((d) => d.submissionId === inspectingSubmission.id)
                  .sort((a, b) => a.serialNumber - b.serialNumber)
                  .map((d) => (
                    <tr key={d.id}>
                      <td className="py-2 px-3 font-mono">{d.serialNumber}</td>
                      <td className="py-2 px-3 font-bold text-[#111111]">{d.fullName}</td>
                      <td className="py-2 px-3 font-mono">{d.normalizedPhone}</td>
                      <td className="py-2 px-3 uppercase font-bold">{d.approvalStatus}</td>
                      <td className="py-2 px-3 uppercase">{d.smsStatus.replace(/_/g, ' ')}</td>
                      <td className="py-2 px-3 uppercase font-semibold">
                        {d.registrationStatus.replace(/_/g, ' ')}
                        {d.linkedVoterId ? ` (${d.linkedVoterId})` : ''}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </AdminModalFrame>
      )}
    </div>
  );
};
