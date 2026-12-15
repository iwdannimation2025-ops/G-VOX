import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Eye,
  Send,
  RefreshCw,
  Search,
  Edit3,
  Download,
  FileSpreadsheet,
  AlertTriangle,
  KeyRound,
  RotateCcw,
  Ban,
  BarChart3,
  ClipboardCheck,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckSquare,
  Square,
  History,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import {
  CommunityDelegate,
  DelegateMonitoringAnalytics,
  DelegateSubmission,
  ElectoralTeamLead,
  RegistrationAuditLog,
  SmsDispatchBatch,
} from '../../types';
import { formatNigerianPhone, isValidNigerianPhone } from '../../utils/phoneUtils';
import { AdminModalFrame } from './AdminModalFrame';
import { getExclusiveRegistrationWorkflowConfig } from '../../utils/votingModeUtils';
import { InactiveWorkflowBanner } from '../common/InactiveWorkflowBanner';

interface DispatchPreviewData {
  submissionId: string;
  submissionReference: string;
  community: string;
  electionTitle: string;
  totalSubmitted: number;
  totalApproved: number;
  eligibleToDispatch: number;
  alreadyIssuedOrRegistered: number;
  codeExpiryHours: number;
  smsProvider: string;
  smsSandboxMode: boolean;
}

interface DuplicatePhoneConflict {
  delegateId: string;
  serialNumber: number;
  fullName: string;
  phone: string;
  conflictingContacts: Array<{
    source: 'approved_delegate' | 'registered_voter' | 'selected_batch';
    id: string;
    fullName: string;
    phone: string;
    serialNumber?: number;
    submissionReference?: string;
    community?: string;
    teamLeadName?: string;
    voterId?: string;
  }>;
}

const DELEGATES_PAGE_SIZE = 50;

export const DelegateApprovalMonitoringPanel: React.FC = () => {
  const { authSession, election, elections, voters, toggleVoterStatus, notifyCrudFeedback } =
    useVoting();

  const [subTab, setSubTab] = useState<'submissions' | 'monitoring'>('submissions');

  // Submissions Queue State
  const [submissions, setSubmissions] = useState<DelegateSubmission[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(true);
  const [subSearch, setSubSearch] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState<string>('all');

  // Review Submission Modal State
  const [reviewSubmission, setReviewSubmission] = useState<DelegateSubmission | null>(null);
  const [reviewDelegates, setReviewDelegates] = useState<CommunityDelegate[]>([]);
  const [reviewBatches, setReviewBatches] = useState<SmsDispatchBatch[]>([]);
  const [loadingReview, setLoadingReview] = useState(false);
  const [reviewSearch, setReviewSearch] = useState('');
  const [reviewPage, setReviewPage] = useState(1);
  const [selectedDelegateIds, setSelectedDelegateIds] = useState<Set<string>>(new Set());
  const [reviewBusy, setReviewBusy] = useState(false);
  const [duplicatePhoneConflicts, setDuplicatePhoneConflicts] = useState<DuplicatePhoneConflict[]>([]);
  const [duplicatePhoneErrorMsg, setDuplicatePhoneErrorMsg] = useState<string>('');
  const duplicateAlertRef = React.useRef<HTMLDivElement | null>(null);

  // Reject Reason Modal
  const [rejectModalTarget, setRejectModalTarget] = useState<{
    submissionId: string;
    mode: 'reject_all' | 'partial_reject_selected';
  } | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');

  // Edit Delegate Modal
  const [editingDelegate, setEditingDelegate] = useState<CommunityDelegate | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Dispatch Confirmation Modal & Post-Approval Prompt
  const [dispatchPreview, setDispatchPreview] = useState<DispatchPreviewData | null>(null);
  const [dispatchingCodes, setDispatchingCodes] = useState(false);
  const [recentlyApprovedSubmission, setRecentlyApprovedSubmission] =
    useState<DelegateSubmission | null>(null);

  // Monitoring & Analytics State
  const [teamLeads, setTeamLeads] = useState<ElectoralTeamLead[]>([]);
  const [analytics, setAnalytics] = useState<DelegateMonitoringAnalytics | null>(null);
  const [monitorDelegates, setMonitorDelegates] = useState<CommunityDelegate[]>([]);
  const [monitorBatches, setMonitorBatches] = useState<SmsDispatchBatch[]>([]);
  const [communities, setCommunities] = useState<string[]>([]);
  const [auditLogs, setAuditLogs] = useState<RegistrationAuditLog[]>([]);
  const [loadingMonitor, setLoadingMonitor] = useState(false);

  // Monitoring Filters
  const [filterElectionId, setFilterElectionId] = useState<string>('all');
  const [filterCommunity, setFilterCommunity] = useState<string>('all');
  const [filterTeamLeadId, setFilterTeamLeadId] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterDateFrom, setFilterDateFrom] = useState<string>('');
  const [filterDateTo, setFilterDateTo] = useState<string>('');
  const [filterSearch, setFilterSearch] = useState<string>('');
  const [monitorPage, setMonitorPage] = useState(1);
  const [showAuditDrawer, setShowAuditDrawer] = useState(false);

  const authHeaders = useMemo(
    () => ({
      Authorization: `Bearer ${authSession.token || ''}`,
      'Content-Type': 'application/json',
    }),
    [authSession.token]
  );

  const fetchSubmissions = useCallback(async () => {
    if (!authSession.token) return;
    try {
      const params = new URLSearchParams();
      if (subStatusFilter !== 'all') params.set('status', subStatusFilter);
      if (subSearch.trim()) params.set('search', subSearch.trim());
      const res = await fetch(`/api/admin/delegate-submissions?${params.toString()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authSession.token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setSubmissions(Array.isArray(data.submissions) ? data.submissions : []);
      }
    } finally {
      setLoadingSubs(false);
    }
  }, [authSession.token, subStatusFilter, subSearch]);

  const fetchTeamLeadsForFilter = useCallback(async () => {
    if (!authSession.token) return;
    try {
      const res = await fetch('/api/admin/team-leads', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authSession.token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setTeamLeads(Array.isArray(data.teamLeads) ? data.teamLeads : []);
      }
    } catch {}
  }, [authSession.token]);

  const fetchMonitoring = useCallback(async () => {
    if (!authSession.token) return;
    setLoadingMonitor(true);
    try {
      const params = new URLSearchParams();
      if (filterElectionId !== 'all') params.set('electionId', filterElectionId);
      if (filterCommunity !== 'all') params.set('community', filterCommunity);
      if (filterTeamLeadId !== 'all') params.set('teamLeadId', filterTeamLeadId);
      if (filterStatus !== 'all') params.set('status', filterStatus);
      if (filterDateFrom) params.set('dateFrom', filterDateFrom);
      if (filterDateTo) params.set('dateTo', filterDateTo);
      if (filterSearch.trim()) params.set('search', filterSearch.trim());

      const res = await fetch(`/api/admin/delegate-monitoring?${params.toString()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authSession.token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setAnalytics(data.analytics || null);
        setMonitorDelegates(Array.isArray(data.delegates) ? data.delegates : []);
        setMonitorBatches(Array.isArray(data.batches) ? data.batches : []);
        setCommunities(Array.isArray(data.communities) ? data.communities : []);
        setAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
      }
    } finally {
      setLoadingMonitor(false);
    }
  }, [
    authSession.token,
    filterElectionId,
    filterCommunity,
    filterTeamLeadId,
    filterStatus,
    filterDateFrom,
    filterDateTo,
    filterSearch,
  ]);

  const loadSubmissionDetail = useCallback(
    async (submissionId: string) => {
      if (!authSession.token) return;
      setLoadingReview(true);
      try {
        const res = await fetch(`/api/admin/delegate-submissions/${encodeURIComponent(submissionId)}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${authSession.token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
          setReviewSubmission(data.submission);
          setReviewDelegates(Array.isArray(data.delegates) ? data.delegates : []);
          setReviewBatches(Array.isArray(data.batches) ? data.batches : []);
        }
      } finally {
        setLoadingReview(false);
      }
    },
    [authSession.token]
  );

  useEffect(() => {
    void fetchSubmissions();
    void fetchTeamLeadsForFilter();
  }, [fetchSubmissions, fetchTeamLeadsForFilter]);

  useEffect(() => {
    void fetchMonitoring();
  }, [fetchMonitoring]);

  // Listen to real-time SSE delegate & SMS queue progress events
  useEffect(() => {
    const handleSse = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (!detail?.type) return;
      if (
        detail.type === 'delegate_submission_updated' ||
        detail.type === 'delegate_updated' ||
        detail.type === 'sms_batch_started' ||
        detail.type === 'sms_batch_progress' ||
        detail.type === 'sms_batch_completed'
      ) {
        void fetchSubmissions();
        if (subTab === 'monitoring') {
          void fetchMonitoring();
        }
        if (reviewSubmission) {
          void loadSubmissionDetail(reviewSubmission.id);
        }
      }
    };
    window.addEventListener('gvox_delegate_sse', handleSse);
    return () => window.removeEventListener('gvox_delegate_sse', handleSse);
  }, [fetchSubmissions, fetchMonitoring, loadSubmissionDetail, reviewSubmission, subTab]);

  // Poll gently if any SMS dispatch batch is still in progress
  const hasRunningBatch = useMemo(
    () =>
      reviewBatches.some((b) => b.status === 'queued' || b.status === 'processing') ||
      monitorBatches.some((b) => b.status === 'queued' || b.status === 'processing'),
    [reviewBatches, monitorBatches]
  );

  useEffect(() => {
    if (!hasRunningBatch) return;
    const id = setInterval(() => {
      if (reviewSubmission) void loadSubmissionDetail(reviewSubmission.id);
      if (subTab === 'monitoring') void fetchMonitoring();
    }, 1800);
    return () => clearInterval(id);
  }, [hasRunningBatch, reviewSubmission, loadSubmissionDetail, subTab, fetchMonitoring]);

  const openReviewModal = (sub: DelegateSubmission) => {
    setReviewSubmission(sub);
    setReviewSearch('');
    setReviewPage(1);
    setSelectedDelegateIds(new Set());
    setDuplicatePhoneConflicts([]);
    setDuplicatePhoneErrorMsg('');
    void loadSubmissionDetail(sub.id);
  };

  const filteredReviewDelegates = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    if (!q) return reviewDelegates;
    return reviewDelegates.filter(
      (d) =>
        d.fullName.toLowerCase().includes(q) ||
        d.normalizedPhone.toLowerCase().includes(q) ||
        String(d.serialNumber).includes(q) ||
        (d.linkedVoterId || '').toLowerCase().includes(q)
    );
  }, [reviewDelegates, reviewSearch]);

  const reviewTotalPages = Math.max(1, Math.ceil(filteredReviewDelegates.length / DELEGATES_PAGE_SIZE));
  const pagedReviewDelegates = useMemo(() => {
    const safePage = Math.min(reviewPage, reviewTotalPages);
    const start = (safePage - 1) * DELEGATES_PAGE_SIZE;
    return filteredReviewDelegates.slice(start, start + DELEGATES_PAGE_SIZE);
  }, [filteredReviewDelegates, reviewPage, reviewTotalPages]);

  const toggleSelectDelegate = (id: string) => {
    setSelectedDelegateIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectPage = () => {
    const pageIds = pagedReviewDelegates.map((d) => d.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedDelegateIds.has(id));
    setSelectedDelegateIds((prev) => {
      const next = new Set(prev);
      pageIds.forEach((id) => {
        if (allSelected) next.delete(id);
        else next.add(id);
      });
      return next;
    });
  };

  const runReviewAction = async (payload: {
    submissionId: string;
    action: 'approve_all' | 'reject_all' | 'partial_approve';
    reason?: string;
    approvedDelegateIds?: string[];
    rejectedDelegateIds?: string[];
  }) => {
    setReviewBusy(true);
    setDuplicatePhoneConflicts([]);
    setDuplicatePhoneErrorMsg('');
    try {
      const res = await fetch(
        `/api/admin/delegate-submissions/${encodeURIComponent(payload.submissionId)}/review`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        if (Array.isArray(data.duplicatePhoneConflicts) && data.duplicatePhoneConflicts.length > 0) {
          setDuplicatePhoneConflicts(data.duplicatePhoneConflicts);
          setDuplicatePhoneErrorMsg(
            data.message ||
              'Approval blocked: Duplicate mobile phone number detected. Duplicate numbers are not allowed.'
          );
          setTimeout(() => {
            duplicateAlertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }, 50);
        }
        notifyCrudFeedback('error', data.message || 'Review update failed.');
        return;
      }
      setDuplicatePhoneConflicts([]);
      setDuplicatePhoneErrorMsg('');
      notifyCrudFeedback('success', data.message || 'Submission updated.');
      setSelectedDelegateIds(new Set());
      setRejectModalTarget(null);
      setRejectReasonInput('');
      if (
        (payload.action === 'approve_all' || payload.action === 'partial_approve') &&
        data.submission &&
        (data.submission.approvedCount ?? 0) > 0
      ) {
        setRecentlyApprovedSubmission(data.submission);
      } else {
        setRecentlyApprovedSubmission(null);
      }
      await Promise.all([
        fetchSubmissions(),
        loadSubmissionDetail(payload.submissionId),
        fetchMonitoring(),
      ]);
    } finally {
      setReviewBusy(false);
    }
  };

  const handleSaveDelegateEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDelegate) return;
    setEditError('');
    if (!editFullName.trim() || editFullName.trim().length < 2) {
      setEditError('Full name is required.');
      return;
    }
    if (!isValidNigerianPhone(editPhone)) {
      setEditError('Enter a valid Nigerian mobile phone number.');
      return;
    }
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/admin/delegates/${encodeURIComponent(editingDelegate.id)}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          fullName: editFullName.trim(),
          phone: formatNigerianPhone(editPhone),
          email: editEmail.trim() || undefined,
          department: editDepartment.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setEditError(data.message || 'Failed to save delegate edit.');
        return;
      }
      notifyCrudFeedback('success', data.message || 'Delegate updated and logged.');
      const editedId = editingDelegate.id;
      const subId = editingDelegate.submissionId;
      setEditingDelegate(null);
      setDuplicatePhoneConflicts((prev) => prev.filter((c) => c.delegateId !== editedId));
      await Promise.all([loadSubmissionDetail(subId), fetchMonitoring()]);
    } finally {
      setSavingEdit(false);
    }
  };

  const openDispatchPreview = async (submissionId: string) => {
    setReviewBusy(true);
    try {
      const res = await fetch(
        `/api/admin/delegate-submissions/${encodeURIComponent(submissionId)}/preview-dispatch`,
        {
          method: 'POST',
          headers: authHeaders,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        notifyCrudFeedback('error', data.message || 'Unable to prepare code dispatch preview.');
        return;
      }
      setDispatchPreview(data.preview);
    } finally {
      setReviewBusy(false);
    }
  };

  const handleConfirmGenerateAndDispatch = async () => {
    if (!dispatchPreview) return;
    setDispatchingCodes(true);
    try {
      const res = await fetch(
        `/api/admin/delegate-submissions/${encodeURIComponent(
          dispatchPreview.submissionId
        )}/generate-and-dispatch`,
        {
          method: 'POST',
          headers: authHeaders,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        const countSuffix =
          typeof data.blockedCount === 'number' && data.blockedCount > 0
            ? ` (Valid: ${data.validCount ?? 0}, Blocked: ${data.blockedCount})`
            : '';
        notifyCrudFeedback('error', `${data.message || 'Failed to generate and queue SMS codes.'}${countSuffix}`);
        return;
      }
      notifyCrudFeedback('success', data.message || 'Registration codes generated and SMS queue started.');
      const subId = dispatchPreview.submissionId;
      setDispatchPreview(null);
      await Promise.all([fetchSubmissions(), loadSubmissionDetail(subId), fetchMonitoring()]);
    } finally {
      setDispatchingCodes(false);
    }
  };

  const handleRetryFailedBatch = async (batchId: string) => {
    setReviewBusy(true);
    try {
      const res = await fetch(
        `/api/admin/sms-batches/${encodeURIComponent(batchId)}/retry-failed`,
        {
          method: 'POST',
          headers: authHeaders,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        const countSuffix =
          typeof data.blockedCount === 'number' && data.blockedCount > 0
            ? ` (Valid: ${data.validCount ?? 0}, Blocked: ${data.blockedCount})`
            : '';
        notifyCrudFeedback('error', `${data.message || 'Unable to retry failed SMS deliveries.'}${countSuffix}`);
        return;
      }
      notifyCrudFeedback('success', data.message || 'Retry queue started.');
      if (reviewSubmission) await loadSubmissionDetail(reviewSubmission.id);
      await fetchMonitoring();
    } finally {
      setReviewBusy(false);
    }
  };

  const handleRevokeCode = async (codeId: string, submissionId: string) => {
    setReviewBusy(true);
    try {
      const res = await fetch(`/api/admin/delegate-codes/${encodeURIComponent(codeId)}/revoke`, {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        notifyCrudFeedback('error', data.message || 'Failed to revoke code.');
        return;
      }
      notifyCrudFeedback('success', data.message || 'Registration code revoked.');
      await Promise.all([loadSubmissionDetail(submissionId), fetchMonitoring()]);
    } finally {
      setReviewBusy(false);
    }
  };

  const exportMonitoringCsv = () => {
    const headers = [
      'Serial',
      'Submission Reference',
      'Team Lead',
      'Community',
      'Election',
      'Full Name',
      'Phone',
      'Approval Status',
      'Code Status',
      'SMS Status',
      'Registration Status',
      'Linked Voter ID',
    ];
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = monitorDelegates.map((d) =>
      [
        d.serialNumber,
        d.submissionReference,
        d.teamLeadName,
        d.community,
        d.electionTitle || d.electionId,
        d.fullName,
        d.normalizedPhone,
        d.approvalStatus,
        d.codeStatus,
        d.smsStatus,
        d.registrationStatus,
        d.linkedVoterId || '',
      ]
        .map(escape)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gvox_community_delegates_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportMonitoringExcel = () => {
    const escXml = (s: unknown) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const cols = [
      'Serial',
      'Submission Ref',
      'Team Lead',
      'Community',
      'Election',
      'Full Name',
      'Phone',
      'Approval',
      'Code Status',
      'SMS Status',
      'Registration',
      'Voter ID',
    ];
    const headerRow = `<Row>${cols
      .map((c) => `<Cell><Data ss:Type="String">${escXml(c)}</Data></Cell>`)
      .join('')}</Row>`;
    const dataRows = monitorDelegates
      .map((d) => {
        const vals = [
          d.serialNumber,
          d.submissionReference,
          d.teamLeadName,
          d.community,
          d.electionTitle || d.electionId,
          d.fullName,
          d.normalizedPhone,
          d.approvalStatus,
          d.codeStatus,
          d.smsStatus,
          d.registrationStatus,
          d.linkedVoterId || '',
        ];
        return `<Row>${vals
          .map((v) => `<Cell><Data ss:Type="String">${escXml(v)}</Data></Cell>`)
          .join('')}</Row>`;
      })
      .join('');
    const xml = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Community Delegates"><Table>${headerRow}${dataRows}</Table></Worksheet></Workbook>`;
    const blob = new Blob([xml], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gvox_community_delegates_${new Date().toISOString().slice(0, 10)}.xls`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const renderStatusPill = (val: string) => {
    const v = String(val || '').toLowerCase();
    let cls = 'bg-slate-100 text-slate-800 border-slate-200';
    if (v === 'approved' || v === 'registered' || v === 'sent' || v === 'delivered' || v === 'used') {
      cls = 'bg-emerald-50 text-emerald-800 border-emerald-200';
    } else if (v === 'rejected' || v === 'failed' || v === 'revoked' || v === 'expired') {
      cls = 'bg-red-50 text-red-800 border-red-200';
    } else if (
      v === 'pending_review' ||
      v === 'pending' ||
      v === 'partially_approved' ||
      v === 'queued' ||
      v === 'pending_retry' ||
      v === 'generated'
    ) {
      cls = 'bg-amber-50 text-amber-800 border-amber-200';
    }
    return (
      <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${cls}`}>
        {v.replace(/_/g, ' ')}
      </span>
    );
  };

  const monitorTotalPages = Math.max(1, Math.ceil(monitorDelegates.length / DELEGATES_PAGE_SIZE));
  const pagedMonitorDelegates = useMemo(() => {
    const safePage = Math.min(monitorPage, monitorTotalPages);
    const start = (safePage - 1) * DELEGATES_PAGE_SIZE;
    return monitorDelegates.slice(start, start + DELEGATES_PAGE_SIZE);
  }, [monitorDelegates, monitorPage, monitorTotalPages]);

  const pct = (num: number, den: number) =>
    den > 0 ? `${((num / den) * 100).toFixed(1)}%` : '0.0%';

  const electionList = elections.length > 0 ? elections : election ? [election] : [];
  const workflowCfg = getExclusiveRegistrationWorkflowConfig(election?.votingAuthMode);

  return (
    <div className="space-y-5">
      {!workflowCfg.allowDelegateSelfRegistrationInvitations && (
        <InactiveWorkflowBanner
          votingAuthMode={election?.votingAuthMode}
          electionTitle={election?.title}
          processLabel="Delegate Invitations & Self-Registration Approval Queue"
        />
      )}

      {/* Top Sub-Tab Switcher */}
      <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-2 shadow-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setSubTab('submissions')}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 transition cursor-pointer ${
              subTab === 'submissions'
                ? 'bg-[#F36B14] text-white shadow-xs'
                : 'text-[#111111] hover:bg-[#FFF1E6]'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>Delegate Submissions &amp; Code Dispatch ({submissions.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSubTab('monitoring');
              void fetchMonitoring();
            }}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 transition cursor-pointer ${
              subTab === 'monitoring'
                ? 'bg-[#F36B14] text-white shadow-xs'
                : 'text-[#111111] hover:bg-[#FFF1E6]'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Monitoring Analytics &amp; Export</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            void fetchSubmissions();
            void fetchMonitoring();
          }}
          className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#F36B14] ${loadingMonitor ? 'animate-spin' : ''}`} />
          <span>Sync All</span>
        </button>
      </div>

      {/* Post-Approval Explicit Registration Invitation Choice Banner */}
      {recentlyApprovedSubmission && (
        <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
          <div className="space-y-1">
            <p className="text-sm font-black text-emerald-950 uppercase tracking-tight">
              DELEGATE LIST APPROVED – READY FOR REGISTRATION INVITATION SMS
            </p>
            <p className="text-xs text-emerald-900">
              Submission <strong className="font-mono">{recentlyApprovedSubmission.submissionReference}</strong> ({recentlyApprovedSubmission.approvedCount ?? 0} approved) is ready. Choose whether to dispatch self-registration invitation codes now or later.
            </p>
            <p className="text-[11px] font-bold text-[#C2510A]">
              Note: GOV-... invitation codes are for self-registration only and CANNOT be used directly for voting.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const subId = recentlyApprovedSubmission.id;
                setRecentlyApprovedSubmission(null);
                void openDispatchPreview(subId);
              }}
              className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-extrabold gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>SEND REGISTRATION INVITATIONS NOW</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRecentlyApprovedSubmission(null);
                notifyCrudFeedback(
                  'info',
                  'Submission kept approved with registration invitation SMS pending for later dispatch.'
                );
              }}
              className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
            >
              SEND REGISTRATION INVITATIONS LATER
            </button>
          </div>
        </div>
      )}

      {/* SUB-TAB 1: SUBMISSIONS APPROVAL QUEUE */}
      {subTab === 'submissions' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#111111]/10 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#111111]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={subSearch}
                onChange={(e) => setSubSearch(e.target.value)}
                placeholder="Search by submission reference, Team Lead, community, or election..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#111111]/15 text-xs sm:text-sm focus:outline-none focus:border-[#F36B14]"
              />
            </div>

            <select
              value={subStatusFilter}
              onChange={(e) => setSubStatusFilter(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-xs font-bold bg-white focus:outline-none focus:border-[#F36B14]"
            >
              <option value="all">All Statuses</option>
              <option value="pending_review">Pending Review</option>
              <option value="approved">Approved</option>
              <option value="partially_approved">Partially Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>

          <div className="bg-white border border-[#F36B14]/20 rounded-2xl shadow-xs overflow-hidden">
            {loadingSubs ? (
              <div className="p-10 text-center text-xs font-semibold text-[#111111]/70">
                Loading delegate submissions...
              </div>
            ) : submissions.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <ClipboardCheck className="w-8 h-8 text-[#F36B14]/45 mx-auto" />
                <p className="text-sm font-bold text-[#111111]">No delegate submissions yet</p>
                <p className="text-xs text-[#111111]/65">
                  Lists submitted by authorized Electoral Team Leads will appear here for approval and code dispatch.
                </p>
              </div>
            ) : (
              <>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#111111] text-white text-[11px] font-extrabold uppercase tracking-wider">
                        <th className="py-3.5 px-4">Submission Reference</th>
                        <th className="py-3.5 px-4">Team Lead</th>
                        <th className="py-3.5 px-4">Community</th>
                        <th className="py-3.5 px-4">Election</th>
                        <th className="py-3.5 px-4 text-right">Submitted</th>
                        <th className="py-3.5 px-4">Submitted Date</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#111111]/8 text-xs">
                      {submissions.map((sub) => (
                        <tr key={sub.id} className="hover:bg-[#FFFBF7]">
                          <td className="py-3.5 px-4 font-mono font-extrabold text-[#111111]">
                            {sub.submissionReference}
                          </td>
                          <td className="py-3.5 px-4 font-bold text-[#111111]">{sub.teamLeadName}</td>
                          <td className="py-3.5 px-4 font-semibold text-[#111111]">{sub.community}</td>
                          <td className="py-3.5 px-4 text-[#111111]/80 max-w-[200px] truncate">
                            {sub.electionTitle || sub.electionId}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                            <span className="font-extrabold text-[#111111]">
                              {sub.submittedCount.toLocaleString()}
                            </span>
                            {(sub.approvedCount ?? 0) > 0 && (
                              <span className="block text-[10px] text-emerald-700 font-bold">
                                {(sub.approvedCount ?? 0).toLocaleString()} approved
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[11px] text-[#111111]/70">
                            {new Date(sub.submittedAt || sub.updatedAt).toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4">{renderStatusPill(sub.status)}</td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openReviewModal(sub)}
                                className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-[11px] font-bold gap-1"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#F36B14]" />
                                <span>Review</span>
                              </button>
                              {(sub.approvedCount ?? 0) > 0 && (
                                <button
                                  type="button"
                                  disabled={reviewBusy}
                                  onClick={() => void openDispatchPreview(sub.id)}
                                  className="admin-cmd-btn admin-cmd-btn-orange px-3 py-1.5 text-[11px] font-bold gap-1"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>Send Codes</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="lg:hidden divide-y divide-[#111111]/10">
                  {submissions.map((sub) => (
                    <div key={sub.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-mono text-xs font-extrabold text-[#111111]">
                            {sub.submissionReference}
                          </div>
                          <div className="text-xs font-bold text-[#C2510A]">
                            {sub.teamLeadName} · {sub.community}
                          </div>
                        </div>
                        {renderStatusPill(sub.status)}
                      </div>
                      <div className="flex items-center justify-between text-xs text-[#111111]/75">
                        <span className="font-mono font-bold">
                          {sub.submittedCount} submitted · {sub.approvedCount ?? 0} approved
                        </span>
                        <span>{new Date(sub.submittedAt || sub.updatedAt).toLocaleDateString()}</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openReviewModal(sub)}
                          className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-xs font-bold gap-1"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#F36B14]" />
                          Review List
                        </button>
                        {(sub.approvedCount ?? 0) > 0 && (
                          <button
                            type="button"
                            disabled={reviewBusy}
                            onClick={() => void openDispatchPreview(sub.id)}
                            className="admin-cmd-btn admin-cmd-btn-orange px-3 py-1.5 text-xs font-bold gap-1"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Send Codes
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: MONITORING ANALYTICS & EXPORT */}
      {subTab === 'monitoring' && (
        <div className="space-y-5">
          {/* KPI Grid (Counts + Percentages) */}
          {analytics && (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
              {[
                {
                  label: 'Submitted Delegates',
                  value: analytics.totalSubmitted,
                  sub: '100% of intake',
                  tone: 'border-[#111111]/12',
                },
                {
                  label: 'Approved Delegates',
                  value: analytics.approved,
                  sub: pct(analytics.approved, analytics.totalSubmitted),
                  tone: 'border-emerald-200 bg-emerald-50/40',
                },
                {
                  label: 'Rejected Delegates',
                  value: analytics.rejected,
                  sub: pct(analytics.rejected, analytics.totalSubmitted),
                  tone: 'border-red-200 bg-red-50/40',
                },
                {
                  label: 'Codes Generated',
                  value: analytics.codesGenerated,
                  sub: pct(analytics.codesGenerated, analytics.approved),
                  tone: 'border-[#F36B14]/25 bg-[#FFFBF7]',
                },
                {
                  label: 'SMS Sent',
                  value: analytics.smsSent,
                  sub: pct(analytics.smsSent, analytics.codesGenerated),
                  tone: 'border-[#F36B14]/25 bg-[#FFFBF7]',
                },
                {
                  label: 'SMS Delivered',
                  value: analytics.smsDelivered,
                  sub: pct(analytics.smsDelivered, analytics.codesGenerated),
                  tone: 'border-emerald-200 bg-emerald-50/40',
                },
                {
                  label: 'SMS Failed',
                  value: analytics.smsFailed,
                  sub: pct(analytics.smsFailed, analytics.codesGenerated),
                  tone: analytics.smsFailed > 0 ? 'border-red-300 bg-red-50' : 'border-[#111111]/12',
                },
                {
                  label: 'Registered Voters',
                  value: analytics.registeredVoters,
                  sub: `${analytics.rates.registrationConversionRate}% conversion`,
                  tone: 'border-emerald-300 bg-emerald-50',
                },
                {
                  label: 'Pending Registrations',
                  value: analytics.pendingRegistrations,
                  sub: pct(analytics.pendingRegistrations, analytics.approved),
                  tone: 'border-amber-200 bg-amber-50/40',
                },
                {
                  label: 'Expired / Unused Codes',
                  value: analytics.expiredCodes + analytics.unusedCodes,
                  sub: `${analytics.expiredCodes} exp · ${analytics.unusedCodes} unused`,
                  tone: 'border-[#111111]/12',
                },
              ].map((kpi) => (
                <div key={kpi.label} className={`rounded-2xl border p-4 bg-white shadow-2xs ${kpi.tone}`}>
                  <p className="text-[11px] font-bold text-[#111111]/70 truncate">{kpi.label}</p>
                  <p className="text-xl sm:text-2xl font-mono font-black text-[#111111] tabular-nums mt-1">
                    {kpi.value.toLocaleString()}
                  </p>
                  <p className="text-[11px] font-semibold text-[#C2510A] mt-0.5 tabular-nums">
                    {kpi.sub}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Active / Recent SMS Queue Progress Cards */}
          {monitorBatches.length > 0 && (
            <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-extrabold text-[#111111] flex items-center gap-2">
                  <Send className="w-4 h-4 text-[#F36B14]" />
                  <span>Bulk SMS Dispatch Batches ({monitorBatches.length})</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setShowAuditDrawer((p) => !p)}
                  className="admin-cmd-btn admin-cmd-btn-soft px-3 py-1.5 text-xs font-bold gap-1.5"
                >
                  <History className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>{showAuditDrawer ? 'Hide Audit Log' : `Audit Trail (${auditLogs.length})`}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {monitorBatches.slice(0, 6).map((batch) => {
                  const progressPct =
                    batch.totalQueued > 0
                      ? Math.min(100, Math.round((batch.processedCount / batch.totalQueued) * 100))
                      : 100;
                  return (
                    <div
                      key={batch.id}
                      className="rounded-xl border border-[#111111]/12 bg-[#FFFBF7] p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-extrabold text-[#111111]">
                          {batch.submissionReference}
                        </span>
                        {renderStatusPill(batch.status)}
                      </div>
                      <div className="w-full h-2 rounded-full bg-[#111111]/10 overflow-hidden">
                        <div
                          className="h-full bg-[#F36B14] transition-all duration-300"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#111111]/75">
                        <span>
                          {batch.processedCount}/{batch.totalQueued} processed · {batch.sentCount} sent ·{' '}
                          {batch.failedCount} failed
                        </span>
                        {batch.failedCount > 0 && batch.status !== 'processing' && (
                          <button
                            type="button"
                            onClick={() => void handleRetryFailedBatch(batch.id)}
                            className="text-[#C2510A] hover:text-[#F36B14] font-sans font-extrabold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Retry Failed
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Optional Registration Audit Trail Panel */}
          {showAuditDrawer && (
            <div className="bg-white border border-[#111111]/12 rounded-2xl p-4 sm:p-5 space-y-3">
              <h4 className="text-sm font-extrabold text-[#111111]">
                Delegate Registration &amp; Edit Audit Trail
              </h4>
              <div className="max-h-72 overflow-y-auto divide-y divide-[#111111]/8">
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-[#111111]/65 py-4">No audit trail entries yet.</p>
                ) : (
                  auditLogs.map((log) => (
                    <div key={log.id} className="py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <div>
                        <span className="font-mono font-extrabold text-[#C2510A] mr-2">
                          {log.action}
                        </span>
                        <span className="font-semibold text-[#111111]">{log.details}</span>
                      </div>
                      <span className="text-[11px] font-mono text-[#111111]/60 shrink-0">
                        {log.actorName} · {new Date(log.timestamp).toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Filters & Export Bar */}
          <div className="bg-white border border-[#111111]/10 rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <select
                value={filterElectionId}
                onChange={(e) => {
                  setFilterElectionId(e.target.value);
                  setMonitorPage(1);
                }}
                className="px-3 py-2 rounded-xl border border-[#111111]/15 text-xs font-bold bg-white"
              >
                <option value="all">All Elections</option>
                {electionList.map((el) => (
                  <option key={el.id} value={el.id}>
                    {el.title}
                  </option>
                ))}
              </select>

              <select
                value={filterCommunity}
                onChange={(e) => {
                  setFilterCommunity(e.target.value);
                  setMonitorPage(1);
                }}
                className="px-3 py-2 rounded-xl border border-[#111111]/15 text-xs font-bold bg-white"
              >
                <option value="all">All Communities</option>
                {communities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={filterTeamLeadId}
                onChange={(e) => {
                  setFilterTeamLeadId(e.target.value);
                  setMonitorPage(1);
                }}
                className="px-3 py-2 rounded-xl border border-[#111111]/15 text-xs font-bold bg-white"
              >
                <option value="all">All Team Leads</option>
                {teamLeads.map((tl) => (
                  <option key={tl.id} value={tl.id}>
                    {tl.fullName} ({tl.community})
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => {
                  setFilterStatus(e.target.value);
                  setMonitorPage(1);
                }}
                className="px-3 py-2 rounded-xl border border-[#111111]/15 text-xs font-bold bg-white"
              >
                <option value="all">All Delegate Statuses</option>
                <option value="pending_review">Pending Review</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="registered">Registered Voters</option>
                <option value="pending_registration">Pending Self-Registration</option>
                <option value="sms_failed">SMS Failed</option>
                <option value="expired_code">Expired Code</option>
              </select>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-[#111111]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={filterSearch}
                    onChange={(e) => {
                      setFilterSearch(e.target.value);
                      setMonitorPage(1);
                    }}
                    placeholder="Search delegate name, phone, reference, or Voter ID..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#111111]/15 text-xs focus:outline-none focus:border-[#F36B14]"
                  />
                </div>
                <input
                  type="date"
                  value={filterDateFrom}
                  onChange={(e) => setFilterDateFrom(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[#111111]/15 text-xs"
                  title="Filter from date"
                />
                <input
                  type="date"
                  value={filterDateTo}
                  onChange={(e) => setFilterDateTo(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[#111111]/15 text-xs"
                  title="Filter to date"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={exportMonitoringCsv}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={exportMonitoringExcel}
                  className="admin-cmd-btn admin-cmd-btn-orange px-3.5 py-2 text-xs font-bold gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Export Excel (.xls)</span>
                </button>
              </div>
            </div>
          </div>

          {/* Filtered Delegates Table */}
          <div className="bg-white border border-[#F36B14]/20 rounded-2xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#111111] text-white text-[11px] font-extrabold uppercase tracking-wider">
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">Delegate</th>
                    <th className="py-3 px-4">Ref &amp; Community</th>
                    <th className="py-3 px-4">Approval</th>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">SMS</th>
                    <th className="py-3 px-4">Registration / Voter ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111111]/8 text-xs">
                  {pagedMonitorDelegates.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-[#111111]/65">
                        No delegate records match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    pagedMonitorDelegates.map((d) => {
                      const matchedVoter = d.linkedVoterId
                        ? voters.find((v) => v.voterId === d.linkedVoterId)
                        : null;
                      return (
                        <tr key={d.id} className="hover:bg-[#FFFBF7]">
                          <td className="py-3 px-4 font-mono text-[#111111]/65">{d.serialNumber}</td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#111111]">{d.fullName}</div>
                            <div className="font-mono text-[11px] text-[#111111]/70">
                              {d.normalizedPhone}
                            </div>
                            {(d.department || d.email) && (
                              <div className="text-[10px] text-[#C2510A]">
                                {[d.department, d.email].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-mono text-[11px] font-bold text-[#111111]">
                              {d.submissionReference}
                            </div>
                            <div className="text-[11px] text-[#C2510A]">
                              {d.community} · {d.teamLeadName}
                            </div>
                          </td>
                          <td className="py-3 px-4">{renderStatusPill(d.approvalStatus)}</td>
                          <td className="py-3 px-4">
                            {renderStatusPill(d.codeStatus)}
                            {d.codeMaskedPrefix && (
                              <span className="block font-mono text-[10px] text-[#111111]/60 mt-0.5">
                                {d.codeMaskedPrefix}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">{renderStatusPill(d.smsStatus)}</td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2 flex-wrap">
                              {renderStatusPill(d.registrationStatus)}
                              {d.linkedVoterId && (
                                <span className="font-mono text-[11px] font-bold text-[#111111]">
                                  {d.linkedVoterId}
                                </span>
                              )}
                              {matchedVoter && matchedVoter.status === 'pending_approval' && (
                                <button
                                  type="button"
                                  onClick={() => void toggleVoterStatus(matchedVoter.id, 'active')}
                                  className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold hover:bg-emerald-700 cursor-pointer"
                                >
                                  Activate Voter
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {monitorTotalPages > 1 && (
              <div className="px-4 py-3 border-t border-[#111111]/10 flex items-center justify-between text-xs">
                <span className="font-mono text-[#111111]/70">
                  Page {monitorPage} of {monitorTotalPages} ({monitorDelegates.length} records)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={monitorPage <= 1}
                    onClick={() => setMonitorPage((p) => Math.max(1, p - 1))}
                    className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1.5 text-xs disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={monitorPage >= monitorTotalPages}
                    onClick={() => setMonitorPage((p) => Math.min(monitorTotalPages, p + 1))}
                    className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1.5 text-xs disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* REVIEW SUBMISSION MODAL */}
      {reviewSubmission && (
        <AdminModalFrame
          onClose={() => {
            setReviewSubmission(null);
            setDuplicatePhoneConflicts([]);
            setDuplicatePhoneErrorMsg('');
          }}
          title={`Review Submission · ${reviewSubmission.submissionReference}`}
          subtitle={`${reviewSubmission.teamLeadName} · ${reviewSubmission.community} · ${reviewSubmission.electionTitle || ''}`}
          icon={<ClipboardCheck className="w-5 h-5" />}
          defaultSize="5xl"
          footer={
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={reviewBusy || reviewDelegates.length === 0}
                  onClick={() =>
                    void runReviewAction({
                      submissionId: reviewSubmission.id,
                      action: 'approve_all',
                    })
                  }
                  className="admin-cmd-btn px-3.5 py-2 text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Approve Submission</span>
                </button>

                <button
                  type="button"
                  disabled={reviewBusy || selectedDelegateIds.size === 0}
                  onClick={() =>
                    void runReviewAction({
                      submissionId: reviewSubmission.id,
                      action: 'partial_approve',
                      approvedDelegateIds: Array.from(selectedDelegateIds),
                    })
                  }
                  className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-2 text-xs font-bold gap-1.5 disabled:opacity-45"
                >
                  <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
                  <span>Approve Selected ({selectedDelegateIds.size})</span>
                </button>

                <button
                  type="button"
                  disabled={reviewBusy || selectedDelegateIds.size === 0}
                  onClick={() => {
                    setRejectReasonInput('');
                    setRejectModalTarget({
                      submissionId: reviewSubmission.id,
                      mode: 'partial_reject_selected',
                    });
                  }}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-45"
                >
                  Reject Selected ({selectedDelegateIds.size})
                </button>

                <button
                  type="button"
                  disabled={reviewBusy}
                  onClick={() => {
                    setRejectReasonInput('');
                    setRejectModalTarget({
                      submissionId: reviewSubmission.id,
                      mode: 'reject_all',
                    });
                  }}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold text-red-700 gap-1"
                >
                  <XCircle className="w-4 h-4" />
                  <span>Reject Submission</span>
                </button>
              </div>

              <button
                type="button"
                disabled={reviewBusy || (reviewSubmission.approvedCount ?? 0) === 0}
                onClick={() => void openDispatchPreview(reviewSubmission.id)}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-extrabold gap-1.5 disabled:opacity-45"
              >
                <KeyRound className="w-4 h-4" />
                <span>GENERATE AND SEND REGISTRATION CODES</span>
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            {/* Review Stats + Batch Status */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-[#111111]/12 bg-[#FFFBF7] p-3">
                <span className="text-[10px] font-bold uppercase text-[#C2510A] block">
                  Submitted
                </span>
                <span className="text-lg font-mono font-black text-[#111111]">
                  {reviewSubmission.submittedCount.toLocaleString()}
                </span>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                <span className="text-[10px] font-bold uppercase text-emerald-800 block">
                  Approved
                </span>
                <span className="text-lg font-mono font-black text-emerald-900">
                  {(reviewSubmission.approvedCount ?? 0).toLocaleString()}
                </span>
              </div>
              <div className="rounded-xl border border-red-200 bg-red-50/50 p-3">
                <span className="text-[10px] font-bold uppercase text-red-800 block">
                  Rejected
                </span>
                <span className="text-lg font-mono font-black text-red-900">
                  {(reviewSubmission.rejectedCount ?? 0).toLocaleString()}
                </span>
              </div>
              <div className="rounded-xl border border-[#F36B14]/25 bg-[#FFF1E6]/50 p-3">
                <span className="text-[10px] font-bold uppercase text-[#C2510A] block">
                  Status
                </span>
                <div className="mt-1">{renderStatusPill(reviewSubmission.status)}</div>
              </div>
            </div>

            {duplicatePhoneConflicts.length > 0 && (
              <div
                ref={duplicateAlertRef}
                role="alert"
                className="rounded-xl border-2 border-red-300 bg-red-50 p-4 space-y-3 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-xs sm:text-sm font-extrabold text-red-900">
                        Approval Blocked — Duplicate Mobile Phone Number Detected ({duplicatePhoneConflicts.length})
                      </h4>
                      <p className="text-xs text-red-800 mt-0.5">
                        Duplicate mobile phone numbers are not allowed. None of the selected contacts were approved. Resolve or uncheck the conflicting contact(s) below:
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDuplicatePhoneConflicts([]);
                      setDuplicatePhoneErrorMsg('');
                    }}
                    className="text-xs font-bold text-red-800 hover:text-red-950 underline shrink-0 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>

                {duplicatePhoneErrorMsg && (
                  <div className="sr-only">{duplicatePhoneErrorMsg}</div>
                )}

                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {duplicatePhoneConflicts.map((conflict) => {
                    const targetDelegate = reviewDelegates.find((d) => d.id === conflict.delegateId);
                    const isStillSelected = selectedDelegateIds.has(conflict.delegateId);
                    return (
                      <div
                        key={conflict.delegateId}
                        className="rounded-lg border border-red-200 bg-white p-3 text-xs space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-[#111111]">
                            <span className="font-mono text-red-700 mr-1.5">
                              #{conflict.serialNumber}
                            </span>
                            <span>{conflict.fullName}</span>
                            <span className="ml-2 px-2 py-0.5 rounded bg-red-100 text-red-900 font-mono text-[11px] font-extrabold">
                              {conflict.phone}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {isStillSelected && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDelegateIds((prev) => {
                                    const next = new Set(prev);
                                    next.delete(conflict.delegateId);
                                    return next;
                                  });
                                }}
                                className="px-2 py-1 rounded-md border border-red-300 bg-red-50 hover:bg-red-100 text-red-900 text-[11px] font-bold cursor-pointer"
                              >
                                Uncheck Contact
                              </button>
                            )}
                            {targetDelegate && targetDelegate.registrationStatus !== 'registered' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDelegate(targetDelegate);
                                  setEditFullName(targetDelegate.fullName);
                                  setEditPhone(targetDelegate.normalizedPhone);
                                  setEditEmail(targetDelegate.email || '');
                                  setEditDepartment(targetDelegate.department || '');
                                  setEditError('');
                                }}
                                className="px-2 py-1 rounded-md border border-[#F36B14]/40 bg-[#FFF1E6] hover:bg-[#FFE3CC] text-[#C2510A] text-[11px] font-bold cursor-pointer"
                              >
                                Edit Phone
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="pl-2 border-l-2 border-red-300 space-y-1 text-[11px] text-[#111111]/85">
                          <div className="font-semibold text-red-900">
                            Contacts having the same mobile number:
                          </div>
                          {conflict.conflictingContacts.map((match) => (
                            <div key={`${conflict.delegateId}-${match.source}-${match.id}`} className="flex flex-wrap items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-900 font-bold text-[10px] uppercase">
                                {match.source === 'approved_delegate'
                                  ? 'Previously Approved'
                                  : match.source === 'registered_voter'
                                  ? 'Registered Voter'
                                  : 'Duplicate in Selection'}
                              </span>
                              <span className="font-bold text-[#111111]">
                                {match.serialNumber !== undefined ? `#${match.serialNumber} ` : ''}
                                {match.fullName}
                              </span>
                              <span className="font-mono text-[#111111]/75">({match.phone})</span>
                              {match.submissionReference && (
                                <span className="text-[#111111]/70">
                                  · Ref: <strong className="font-mono">{match.submissionReference}</strong>
                                </span>
                              )}
                              {match.community && (
                                <span className="text-[#111111]/70">· {match.community}</span>
                              )}
                              {match.teamLeadName && (
                                <span className="text-[#111111]/70">· Lead: {match.teamLeadName}</span>
                              )}
                              {match.voterId && (
                                <span className="text-emerald-800 font-mono font-bold">
                                  · Voter ID: {match.voterId}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {reviewBatches.length > 0 && (
              <div className="rounded-xl border border-[#F36B14]/25 bg-[#FFFBF7] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-extrabold text-[#111111]">
                  <span>SMS Dispatch History for this Submission</span>
                  <span className="font-mono text-[#C2510A]">
                    Latest: {reviewBatches[0].processedCount}/{reviewBatches[0].totalQueued}
                  </span>
                </div>
                {reviewBatches.slice(0, 2).map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-2 text-xs bg-white border border-black/8 rounded-lg px-3 py-2"
                  >
                    <span className="font-mono">
                      {b.sentCount} sent · {b.failedCount} failed · {b.status.toUpperCase()}
                    </span>
                    {b.failedCount > 0 && b.status !== 'processing' && (
                      <button
                        type="button"
                        onClick={() => void handleRetryFailedBatch(b.id)}
                        className="admin-cmd-btn admin-cmd-btn-soft px-2.5 py-1 text-[11px] font-bold gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Retry Failed Messages
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Search bar */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-[#111111]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={reviewSearch}
                  onChange={(e) => {
                    setReviewSearch(e.target.value);
                    setReviewPage(1);
                  }}
                  placeholder="Filter delegates by serial #, name, or phone..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#111111]/15 text-xs focus:outline-none focus:border-[#F36B14]"
                />
              </div>
              <span className="text-xs font-mono text-[#111111]/70">
                Showing {pagedReviewDelegates.length} of {filteredReviewDelegates.length}
              </span>
            </div>

            {loadingReview ? (
              <div className="py-10 text-center text-xs text-[#111111]/70">
                Loading delegate roster...
              </div>
            ) : (
              <div className="border border-[#111111]/12 rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-[#111111] text-white z-10">
                      <tr className="text-[11px] font-extrabold uppercase">
                        <th className="py-2.5 px-3 w-10">
                          <button
                            type="button"
                            onClick={toggleSelectPage}
                            title="Toggle select all on page"
                            className="inline-flex items-center cursor-pointer"
                          >
                            {pagedReviewDelegates.length > 0 &&
                            pagedReviewDelegates.every((d) => selectedDelegateIds.has(d.id)) ? (
                              <CheckSquare className="w-4 h-4 text-[#F36B14]" />
                            ) : (
                              <Square className="w-4 h-4 text-white/70" />
                            )}
                          </button>
                        </th>
                        <th className="py-2.5 px-3">S/N</th>
                        <th className="py-2.5 px-3">Full Name</th>
                        <th className="py-2.5 px-3">Mobile Phone</th>
                        <th className="py-2.5 px-3">Approval</th>
                        <th className="py-2.5 px-3">Code / SMS</th>
                        <th className="py-2.5 px-3">Voter</th>
                        <th className="py-2.5 px-3 text-right">Manage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#111111]/8">
                      {pagedReviewDelegates.map((d) => {
                        const rowConflict = duplicatePhoneConflicts.find((c) => c.delegateId === d.id);
                        return (
                        <tr
                          key={d.id}
                          className={rowConflict ? 'bg-red-50/85 hover:bg-red-100/70' : 'hover:bg-[#FFFBF7]'}
                        >
                          <td className="py-2.5 px-3">
                            <input
                              type="checkbox"
                              checked={selectedDelegateIds.has(d.id)}
                              onChange={() => toggleSelectDelegate(d.id)}
                              className="w-4 h-4 accent-[#F36B14] cursor-pointer"
                            />
                          </td>
                          <td className="py-2.5 px-3 font-mono">{d.serialNumber}</td>
                          <td className="py-2.5 px-3 font-bold text-[#111111]">
                            <div>{d.fullName}</div>
                            {(d.department || d.email) && (
                              <div className="text-[10px] font-medium text-[#C2510A]">
                                {[d.department, d.email].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{d.normalizedPhone}</span>
                              {rowConflict && (
                                <span className="px-1.5 py-0.5 rounded bg-red-100 border border-red-300 text-red-800 font-sans text-[10px] font-extrabold uppercase">
                                  Duplicate #
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">{renderStatusPill(d.approvalStatus)}</td>
                          <td className="py-2.5 px-3 space-y-0.5">
                            <div className="flex items-center gap-1 flex-wrap">
                              {renderStatusPill(d.codeStatus)}
                              {renderStatusPill(d.smsStatus)}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            {d.linkedVoterId ? (
                              <span className="font-mono font-bold text-emerald-800">
                                {d.linkedVoterId}
                              </span>
                            ) : (
                              <span className="text-[#111111]/45">Pending</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              {d.registrationStatus !== 'registered' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingDelegate(d);
                                    setEditFullName(d.fullName);
                                    setEditPhone(d.normalizedPhone);
                                    setEditEmail(d.email || '');
                                    setEditDepartment(d.department || '');
                                    setEditError('');
                                  }}
                                  title="Edit delegate record (logged to audit trail)"
                                  className="admin-cmd-btn admin-cmd-btn-surface px-2 py-1 text-[11px] font-bold gap-1"
                                >
                                  <Edit3 className="w-3 h-3 text-[#F36B14]" />
                                  Edit
                                </button>
                              )}
                              {d.codeId && (d.codeStatus === 'generated' || d.codeStatus === 'sent') && (
                                <button
                                  type="button"
                                  disabled={reviewBusy}
                                  onClick={() => void handleRevokeCode(d.codeId!, reviewSubmission.id)}
                                  title="Revoke unused code"
                                  className="admin-cmd-btn admin-cmd-btn-surface px-2 py-1 text-[11px] font-bold text-red-700"
                                >
                                  <Ban className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {reviewTotalPages > 1 && (
                  <div className="px-4 py-2.5 border-t border-[#111111]/10 flex items-center justify-between text-xs bg-[#FFFBF7]">
                    <span className="font-mono">
                      Page {reviewPage} of {reviewTotalPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={reviewPage <= 1}
                        onClick={() => setReviewPage((p) => Math.max(1, p - 1))}
                        className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1 text-xs disabled:opacity-40"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={reviewPage >= reviewTotalPages}
                        onClick={() => setReviewPage((p) => Math.min(reviewTotalPages, p + 1))}
                        className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1 text-xs disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </AdminModalFrame>
      )}

      {/* REJECT WITH REASON MODAL */}
      {rejectModalTarget && (
        <AdminModalFrame
          onClose={() => setRejectModalTarget(null)}
          title="Provide Rejection Reason"
          subtitle="Rejection reasons are recorded in the audit trail and shown to the Team Lead"
          icon={<AlertTriangle className="w-5 h-5" />}
          defaultSize="md"
          zIndexClass="z-[60]"
          footer={
            <div className="w-full flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModalTarget(null)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reviewBusy || !rejectReasonInput.trim()}
                onClick={() => {
                  if (rejectModalTarget.mode === 'reject_all') {
                    void runReviewAction({
                      submissionId: rejectModalTarget.submissionId,
                      action: 'reject_all',
                      reason: rejectReasonInput.trim(),
                    });
                  } else {
                    void runReviewAction({
                      submissionId: rejectModalTarget.submissionId,
                      action: 'partial_approve',
                      rejectedDelegateIds: Array.from(selectedDelegateIds),
                      reason: rejectReasonInput.trim(),
                    });
                  }
                }}
                className="admin-cmd-btn px-4 py-2 text-xs font-extrabold bg-red-600 hover:bg-red-700 text-white border-red-700 disabled:opacity-45"
              >
                Confirm Rejection
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <label className="text-xs font-bold text-[#111111] block">
              Rejection Reason *
            </label>
            <textarea
              rows={3}
              value={rejectReasonInput}
              onChange={(e) => setRejectReasonInput(e.target.value)}
              placeholder="Explain why these delegate records were rejected..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm focus:outline-none focus:border-[#F36B14]"
            />
          </div>
        </AdminModalFrame>
      )}

      {/* EDIT DELEGATE RECORD MODAL */}
      {editingDelegate && (
        <AdminModalFrame
          onClose={() => setEditingDelegate(null)}
          title={`Edit Delegate #${editingDelegate.serialNumber}`}
          subtitle="All edits are tracked with before/after values in the immutable Registration Audit Log"
          icon={<Edit3 className="w-5 h-5" />}
          defaultSize="md"
          zIndexClass="z-[60]"
          footer={
            <div className="w-full flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingDelegate(null)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="edit-delegate-form"
                disabled={savingEdit}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-extrabold"
              >
                {savingEdit ? 'Saving...' : 'Save Correction'}
              </button>
            </div>
          }
        >
          <form id="edit-delegate-form" onSubmit={handleSaveDelegateEdit} className="space-y-4">
            {editError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-800">
                {editError}
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#111111]">Full Name *</label>
              <input
                type="text"
                required
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm focus:outline-none focus:border-[#F36B14]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#111111]">Mobile Phone Number *</label>
              <input
                type="tel"
                required
                data-keep-case="true"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm font-mono focus:outline-none focus:border-[#F36B14]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#111111]">Email (Optional)</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="delegate@example.com"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#111111]/15 text-xs focus:outline-none focus:border-[#F36B14]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#111111]">Department / Unit (Optional)</label>
                <input
                  type="text"
                  value={editDepartment}
                  onChange={(e) => setEditDepartment(e.target.value)}
                  placeholder="Ward / Unit"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#111111]/15 text-xs focus:outline-none focus:border-[#F36B14]"
                />
              </div>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* CONFIRMATION SUMMARY MODAL FOR CODE GENERATION & SMS DISPATCH */}
      {dispatchPreview && (
        <AdminModalFrame
          onClose={() => setDispatchPreview(null)}
          title="Confirm Registration Code Generation & SMS Dispatch"
          subtitle="Review eligible delegate counts before minting unique single-use codes"
          icon={<Send className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="lg"
          zIndexClass="z-[60]"
          footer={
            <div className="w-full flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDispatchPreview(null)}
                disabled={dispatchingCodes}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={dispatchingCodes || dispatchPreview.eligibleToDispatch === 0}
                onClick={() => void handleConfirmGenerateAndDispatch()}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-extrabold gap-1.5 disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4" />
                <span>
                  {dispatchingCodes
                    ? 'Queuing SMS Dispatch...'
                    : 'GENERATE AND SEND REGISTRATION CODES'}
                </span>
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-[#F36B14]/25 bg-[#FFF1E6]/55 p-4 space-y-1.5 text-xs">
              <div className="font-mono font-extrabold text-[#111111]">
                Submission: {dispatchPreview.submissionReference}
              </div>
              <div className="font-bold text-[#111111]">
                {dispatchPreview.community} · {dispatchPreview.electionTitle}
              </div>
              <div className="text-[#C2510A] font-semibold flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Code Lifetime: {dispatchPreview.codeExpiryHours} hours · Gateway:{' '}
                {dispatchPreview.smsSandboxMode
                  ? 'Sandbox Simulation'
                  : dispatchPreview.smsProvider.toUpperCase()}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl border border-[#111111]/12 p-3">
                <span className="text-[10px] font-bold uppercase text-[#111111]/65 block">
                  Total Approved
                </span>
                <span className="text-xl font-mono font-black text-[#111111]">
                  {dispatchPreview.totalApproved.toLocaleString()}
                </span>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <span className="text-[10px] font-bold uppercase text-emerald-800 block">
                  Eligible for New Codes
                </span>
                <span className="text-xl font-mono font-black text-emerald-900">
                  {dispatchPreview.eligibleToDispatch.toLocaleString()}
                </span>
              </div>
              <div className="rounded-xl border border-[#111111]/12 p-3">
                <span className="text-[10px] font-bold uppercase text-[#111111]/65 block">
                  Already Issued / Voters
                </span>
                <span className="text-xl font-mono font-black text-[#111111]">
                  {dispatchPreview.alreadyIssuedOrRegistered.toLocaleString()}
                </span>
              </div>
            </div>

            {dispatchPreview.eligibleToDispatch === 0 ? (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">
                All approved delegates in this submission already hold active registration invitation codes or have completed voter registration.
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-[#FFFBF7] border border-[#F36B14]/20 text-xs text-[#111111]/80 leading-relaxed space-y-1">
                <p>
                  Each eligible delegate will receive a unique, cryptographically random, single-use{' '}
                  <span className="font-mono font-bold">GOV-XXXXX-XXXXX</span> invitation code hashed on the server and dispatched via SMSLive247 (strictly 1 page).
                </p>
                <p className="font-bold text-[#C2510A]">
                  Important: Registration invitation codes are strictly for voter registration only — delegates receive their Voter ID &amp; G-VOX Voting Access Code upon completing registration to cast votes.
                </p>
              </div>
            )}
          </div>
        </AdminModalFrame>
      )}
    </div>
  );
};
