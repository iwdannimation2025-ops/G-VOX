import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  Lock,
  MessageSquare,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  Users,
  XCircle,
} from 'lucide-react';
import { Election } from '../../types';
import { AdminModalFrame } from './AdminModalFrame';

export type CanonicalCredentialSmsStatus =
  | 'not_sent'
  | 'queued'
  | 'processing'
  | 'sent_to_provider'
  | 'delivered'
  | 'failed'
  | 'retry_required';

export interface CredentialVoterRow {
  id: string;
  recipientType: 'voter' | 'delegate';
  fullName: string;
  phoneNumber: string;
  providerPhone: string;
  phoneValid: boolean;
  voterId: string;
  hasVoterId: boolean;
  hasVotersCode: boolean;
  votersCodeMasked: string;
  credentialsComplete: boolean;
  electionId: string;
  electionName: string;
  registrationStatus: string;
  isCandidateVoter: boolean;
  canonicalSmsStatus: CanonicalCredentialSmsStatus;
  smsStatusLabel: string;
  rawSmsStatus: string;
  attempts: number;
  sentAt: string | null;
  deliveredAt: string | null;
  providerMessageId: string | null;
  errorMessage: string | null;
  initiatedBy: string | null;
  registeredAt: string | null;
}

interface CredentialOverviewStats {
  totalRegisteredVoters: number;
  totalWithVoterIds: number;
  totalWithVotersCodes: number;
  credentialsSuccessfullySent: number;
  credentialsNotYetSent: number;
  failedSmsDeliveries: number;
}

interface IndividualPreviewData extends CredentialVoterRow {
  votersCode: string;
  renderedMessage: string;
  segments: number;
}

interface BulkPreviewSummary {
  selectedCount: number;
  validPhoneCount: number;
  completeCredentialsCount: number;
  invalidCount: number;
  alreadySentCount: number;
  effectiveSendCount: number;
  estimatedSegments: number;
  estimatedCost: number | null;
  currency: string;
  templateFormat: string;
  sampleRenderedMessage: string;
  invalidRecipients: { id: string; fullName: string; phoneNumber: string; reason: string }[];
  alreadySentRecipients: { id: string; fullName: string; voterId: string; smsStatusLabel: string }[];
}

interface BatchProgressState {
  id: string;
  electionId: string;
  electionTitle: string;
  totalSelected: number;
  queuedCount: number;
  processingCount: number;
  sentToProviderCount: number;
  deliveredCount: number;
  failedCount: number;
  retryRequiredCount: number;
  skippedDuplicateCount: number;
  status: 'queued' | 'processing' | 'completed' | 'completed_with_errors';
  initiatedBy: string;
}

interface DeliveryHistoryItem {
  id: string;
  recipientRecordId: string;
  recipientName: string;
  registeredPhone: string;
  voterId: string;
  electionId: string;
  electionName: string;
  sentAt: string;
  deliveredAt: string | null;
  providerReference: string;
  provider: string;
  providerResponse: string | null;
  deliveryStatus: CanonicalCredentialSmsStatus;
  deliveryStatusLabel: string;
  attempts: number;
  errorMessage: string | null;
  initiatedBy: string;
}

interface VoterCredentialsSmsWorkspaceProps {
  token: string;
  selectedElectionId: string;
  onElectionChange: (electionId: string) => void;
  elections: Election[];
  isSuperAdmin: boolean;
  notifyCrudFeedback: (type: 'success' | 'error' | 'info', message: string) => void;
  onDispatchCompleted?: () => void;
}

function renderCredentialStatusBadgeClass(status: CanonicalCredentialSmsStatus): string {
  switch (status) {
    case 'delivered':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'sent_to_provider':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'queued':
    case 'processing':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'failed':
    case 'retry_required':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'not_sent':
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const VoterCredentialsSmsWorkspace: React.FC<VoterCredentialsSmsWorkspaceProps> = ({
  token,
  selectedElectionId,
  onElectionChange,
  elections,
  isSuperAdmin,
  notifyCrudFeedback,
  onDispatchCompleted,
}) => {
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [votingMode, setVotingMode] = useState<string>('registered_voters');
  const [votingMethodLabel, setVotingMethodLabel] = useState<string>('Normal Voting');
  const [supportedForSmsDispatch, setSupportedForSmsDispatch] = useState<boolean>(true);
  const [modeNotice, setModeNotice] = useState<string>('');
  const [activeElectionTitle, setActiveElectionTitle] = useState<string>('');
  const [stats, setStats] = useState<CredentialOverviewStats>({
    totalRegisteredVoters: 0,
    totalWithVoterIds: 0,
    totalWithVotersCodes: 0,
    credentialsSuccessfullySent: 0,
    credentialsNotYetSent: 0,
    failedSmsDeliveries: 0,
  });
  const [rows, setRows] = useState<CredentialVoterRow[]>([]);

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [registrationStatusFilter, setRegistrationStatusFilter] = useState<string>('all');
  const [smsStatusFilter, setSmsStatusFilter] = useState<string>('all');

  // Selection for Bulk Dispatch
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Focused Voter Credential Preview
  const [inspectedRowId, setInspectedRowId] = useState<string | null>(null);
  const [inspectedPreview, setInspectedPreview] = useState<IndividualPreviewData | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [revealVotersCode, setRevealVotersCode] = useState(false);

  // Individual Confirmation Modal
  const [individualModalData, setIndividualModalData] = useState<IndividualPreviewData | null>(null);
  const [individualAllowResend, setIndividualAllowResend] = useState(false);
  const [individualConfirmed, setIndividualConfirmed] = useState(false);
  const [sendingIndividual, setSendingIndividual] = useState(false);

  // Bulk Confirmation Modal
  const [bulkModalSummary, setBulkModalSummary] = useState<BulkPreviewSummary | null>(null);
  const [bulkAllowResend, setBulkAllowResend] = useState(false);
  const [bulkConfirmed, setBulkConfirmed] = useState(false);
  const [loadingBulkPreview, setLoadingBulkPreview] = useState(false);
  const [sendingBulk, setSendingBulk] = useState(false);
  const [activeBatch, setActiveBatch] = useState<BatchProgressState | null>(null);
  const [retryingFailed, setRetryingFailed] = useState(false);

  // Live Delivery History & Exports
  const [historyItems, setHistoryItems] = useState<DeliveryHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>('all');
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyFromDate, setHistoryFromDate] = useState<string>('');
  const [historyToDate, setHistoryToDate] = useState<string>('');
  const [exportReportType, setExportReportType] = useState<'all' | 'unsent' | 'failed'>('all');
  const [includeCodesInExport, setIncludeCodesInExport] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'excel' | null>(null);

  // Per-voter History Modal
  const [voterHistoryTarget, setVoterHistoryTarget] = useState<CredentialVoterRow | null>(null);
  const [voterHistoryItems, setVoterHistoryItems] = useState<DeliveryHistoryItem[]>([]);
  const [loadingVoterHistory, setLoadingVoterHistory] = useState(false);

  const loadOverviewList = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setLoadingOverview(true);
      try {
        const qs = new URLSearchParams();
        if (selectedElectionId) qs.set('electionId', selectedElectionId);
        if (registrationStatusFilter !== 'all') qs.set('registrationStatus', registrationStatusFilter);
        if (smsStatusFilter !== 'all') qs.set('smsStatus', smsStatusFilter);
        if (searchTerm.trim()) qs.set('search', searchTerm.trim());

        const res = await fetch(`/api/sms-centre/credentials/overview-list?${qs.toString()}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success) {
          setVotingMode(String(json.votingMode || 'registered_voters'));
          setVotingMethodLabel(String(json.votingMethodLabel || 'Normal Voting'));
          setSupportedForSmsDispatch(json.supportedForSmsDispatch !== false);
          setModeNotice(String(json.modeNotice || ''));
          setActiveElectionTitle(String(json.election?.title || ''));
          if (json.stats) setStats(json.stats);
          setRows(Array.isArray(json.records) ? json.records : []);
        }
      } finally {
        if (!silent) setLoadingOverview(false);
      }
    },
    [token, selectedElectionId, registrationStatusFilter, smsStatusFilter, searchTerm]
  );

  const loadDeliveryHistory = useCallback(async () => {
    if (!token) return;
    setLoadingHistory(true);
    try {
      const qs = new URLSearchParams();
      if (selectedElectionId) qs.set('electionId', selectedElectionId);
      if (historyStatusFilter !== 'all') qs.set('status', historyStatusFilter);
      if (historyFromDate) qs.set('fromDate', historyFromDate);
      if (historyToDate) qs.set('toDate', historyToDate);
      if (historySearch.trim()) qs.set('search', historySearch.trim());

      const res = await fetch(`/api/sms-centre/credentials/history?${qs.toString()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setHistoryItems(Array.isArray(json.history) ? json.history : []);
      }
    } finally {
      setLoadingHistory(false);
    }
  }, [token, selectedElectionId, historyStatusFilter, historyFromDate, historyToDate, historySearch]);

  useEffect(() => {
    void loadOverviewList(false);
  }, [loadOverviewList]);

  useEffect(() => {
    void loadDeliveryHistory();
  }, [loadDeliveryHistory]);

  // Listen for SSE broadcasts so live status transitions update automatically
  useEffect(() => {
    const onSse = () => {
      void loadOverviewList(true);
      void loadDeliveryHistory();
    };
    window.addEventListener('gvox_sms_centre_sse', onSse);
    return () => window.removeEventListener('gvox_sms_centre_sse', onSse);
  }, [loadOverviewList, loadDeliveryHistory]);

  // Poll active async bulk batch if running
  useEffect(() => {
    if (!activeBatch || (activeBatch.status !== 'queued' && activeBatch.status !== 'processing')) {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(
          `/api/sms-centre/credentials/batches/${encodeURIComponent(activeBatch.id)}`,
          {
            cache: 'no-store',
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success && json.batch) {
          setActiveBatch(json.batch);
          void loadOverviewList(true);
          void loadDeliveryHistory();
          if (json.batch.status === 'completed' || json.batch.status === 'completed_with_errors') {
            onDispatchCompleted?.();
          }
        }
      } catch {
        // ignore transient poll error
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [activeBatch, token, loadOverviewList, loadDeliveryHistory, onDispatchCompleted]);

  const fetchCredentialPreview = useCallback(
    async (recipientIds: string[], allowResend = false) => {
      const res = await fetch('/api/sms-centre/credentials/preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          recipientIds,
          electionId: selectedElectionId || undefined,
          allowResend,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Could not load credential preview.');
      }
      return json as {
        individualPreview: IndividualPreviewData | null;
        summary: BulkPreviewSummary;
      };
    },
    [token, selectedElectionId]
  );

  const handleInspectVoter = async (row: CredentialVoterRow) => {
    setInspectedRowId(row.id);
    setRevealVotersCode(false);
    setLoadingPreview(true);
    try {
      const data = await fetchCredentialPreview([row.id], true);
      if (data.individualPreview) {
        setInspectedPreview(data.individualPreview);
      } else {
        setInspectedPreview(null);
        const reason = data.summary?.invalidRecipients?.[0]?.reason;
        notifyCrudFeedback('error', reason || 'Voter phone or credential record is incomplete.');
      }
    } catch (err: any) {
      setInspectedPreview(null);
      notifyCrudFeedback('error', err?.message || 'Unable to load voter credential preview.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleOpenIndividualConfirm = async (row: CredentialVoterRow) => {
    setLoadingPreview(true);
    try {
      const data = await fetchCredentialPreview([row.id], true);
      if (!data.individualPreview) {
        const reason = data.summary?.invalidRecipients?.[0]?.reason;
        notifyCrudFeedback('error', reason || 'Cannot dispatch SMS: phone number or credentials invalid.');
        return;
      }
      setInspectedRowId(row.id);
      setInspectedPreview(data.individualPreview);
      const alreadySent =
        data.individualPreview.canonicalSmsStatus === 'sent_to_provider' ||
        data.individualPreview.canonicalSmsStatus === 'delivered';
      setIndividualAllowResend(alreadySent);
      setIndividualConfirmed(false);
      setIndividualModalData(data.individualPreview);
    } catch (err: any) {
      notifyCrudFeedback('error', err?.message || 'Unable to prepare credential SMS preview.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleConfirmSendIndividual = async () => {
    if (!individualModalData || !individualConfirmed) return;
    setSendingIndividual(true);
    try {
      const res = await fetch('/api/sms-centre/credentials/send-individual', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          recipientId: individualModalData.id,
          electionId: selectedElectionId || undefined,
          confirmSend: true,
          allowResend: individualAllowResend,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        notifyCrudFeedback('success', json.message || 'Voter credentials SMS dispatched.');
        setIndividualModalData(null);
        await Promise.all([loadOverviewList(true), loadDeliveryHistory()]);
        // Refresh inspected preview card if matching
        if (inspectedRowId === individualModalData.id) {
          void fetchCredentialPreview([individualModalData.id], true)
            .then((d) => d.individualPreview && setInspectedPreview(d.individualPreview))
            .catch(() => {});
        }
        onDispatchCompleted?.();
      } else {
        notifyCrudFeedback('error', json.message || 'Failed to dispatch voter credentials SMS.');
      }
    } finally {
      setSendingIndividual(false);
    }
  };

  const openBulkConfirmModal = async (allowResendFlag = false) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) {
      notifyCrudFeedback('error', 'Select at least one registered voter first.');
      return;
    }
    setLoadingBulkPreview(true);
    try {
      const data = await fetchCredentialPreview(ids, allowResendFlag);
      setBulkAllowResend(allowResendFlag);
      setBulkConfirmed(false);
      setBulkModalSummary(data.summary);
    } catch (err: any) {
      notifyCrudFeedback('error', err?.message || 'Unable to prepare bulk SMS preview.');
    } finally {
      setLoadingBulkPreview(false);
    }
  };

  const handleToggleBulkAllowResend = async (nextAllowResend: boolean) => {
    setBulkAllowResend(nextAllowResend);
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    try {
      const data = await fetchCredentialPreview(ids, nextAllowResend);
      setBulkModalSummary(data.summary);
    } catch {
      // ignore
    }
  };

  const handleConfirmSendBulk = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || !bulkConfirmed) return;
    setSendingBulk(true);
    try {
      const res = await fetch('/api/sms-centre/credentials/send-bulk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          recipientIds: ids,
          electionId: selectedElectionId || undefined,
          confirmSend: true,
          allowResend: bulkAllowResend,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        notifyCrudFeedback('success', json.message || 'Bulk credential SMS dispatch started.');
        if (json.batch) {
          setActiveBatch(json.batch);
        }
        setBulkModalSummary(null);
        setSelectedIds(new Set());
        await Promise.all([loadOverviewList(true), loadDeliveryHistory()]);
        onDispatchCompleted?.();
      } else {
        notifyCrudFeedback('error', json.message || 'Bulk credential SMS dispatch failed.');
      }
    } finally {
      setSendingBulk(false);
    }
  };

  const handleRetryFailed = async (specificRecipientIds?: string[]) => {
    setRetryingFailed(true);
    try {
      const res = await fetch('/api/sms-centre/credentials/retry-failed', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          electionId: selectedElectionId || undefined,
          recipientIds: specificRecipientIds,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        notifyCrudFeedback('success', json.message || 'Retry completed.');
        await Promise.all([loadOverviewList(true), loadDeliveryHistory()]);
        onDispatchCompleted?.();
      } else {
        notifyCrudFeedback('error', json.message || 'Retry failed.');
      }
    } finally {
      setRetryingFailed(false);
    }
  };

  const handleOpenVoterHistory = async (row: CredentialVoterRow) => {
    setVoterHistoryTarget(row);
    setVoterHistoryItems([]);
    setLoadingVoterHistory(true);
    try {
      const res = await fetch(
        `/api/sms-centre/credentials/history/${encodeURIComponent(row.id)}`,
        {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setVoterHistoryItems(Array.isArray(json.history) ? json.history : []);
      }
    } finally {
      setLoadingVoterHistory(false);
    }
  };

  const handleExportReport = async (format: 'csv' | 'excel') => {
    setExportingFormat(format);
    try {
      const qs = new URLSearchParams();
      qs.set('format', format);
      qs.set('reportType', exportReportType);
      if (selectedElectionId) qs.set('electionId', selectedElectionId);
      if (historyFromDate) qs.set('fromDate', historyFromDate);
      if (historyToDate) qs.set('toDate', historyToDate);
      if (isSuperAdmin && includeCodesInExport) qs.set('includeCodes', 'true');

      const res = await fetch(`/api/sms-centre/credentials/export?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        notifyCrudFeedback('error', err.message || 'Report export failed.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const ext = format === 'excel' ? 'xls' : 'csv';
      a.href = url;
      a.download = `gvox_voter_credentials_sms_${exportReportType}_${new Date().toISOString().slice(0, 10)}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notifyCrudFeedback(
        'success',
        `Downloaded ${exportReportType.toUpperCase()} credential SMS report (${format.toUpperCase()}).`
      );
    } finally {
      setExportingFormat(null);
    }
  };

  const visibleIds = useMemo(() => rows.map((r) => r.id), [rows]);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleIds));
    }
  };

  const selectOnlyUnsent = () => {
    const unsent = rows
      .filter((r) => r.canonicalSmsStatus === 'not_sent')
      .map((r) => r.id);
    setSelectedIds(new Set(unsent));
    notifyCrudFeedback(
      'info',
      unsent.length > 0
        ? `Selected ${unsent.length} voter(s) with unsent credentials.`
        : 'No unsent voter credentials found in the current view.'
    );
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const kpiCards = [
    {
      label: 'Total Registered Voters',
      value: stats.totalRegisteredVoters,
      icon: Users,
      tone: 'text-[#101B38]',
      accent: 'bg-[#FFF1E6] text-[#F36B14]',
    },
    {
      label: 'With Voter IDs',
      value: stats.totalWithVoterIds,
      icon: ShieldCheck,
      tone: 'text-[#101B38]',
      accent: 'bg-[#FFF1E6] text-[#F36B14]',
    },
    {
      label: 'With Voters Codes',
      value: stats.totalWithVotersCodes,
      icon: Lock,
      tone: 'text-[#101B38]',
      accent: 'bg-blue-50 text-blue-700',
    },
    {
      label: 'Credentials Sent',
      value: stats.credentialsSuccessfullySent,
      icon: CheckCircle2,
      tone: 'text-emerald-700',
      accent: 'bg-emerald-50 text-emerald-700',
    },
    {
      label: 'Not Yet Sent',
      value: stats.credentialsNotYetSent,
      icon: Clock,
      tone: 'text-amber-700',
      accent: 'bg-amber-50 text-amber-700',
    },
    {
      label: 'Failed Deliveries',
      value: stats.failedSmsDeliveries,
      icon: XCircle,
      tone: 'text-red-700',
      accent: 'bg-red-50 text-red-700',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Voting Method & Manual Dispatch Governance Banner */}
      <div
        className={`rounded-2xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
          supportedForSmsDispatch
            ? 'bg-white border-[#F36B14]/25'
            : 'bg-amber-50 border-amber-300'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              supportedForSmsDispatch
                ? 'bg-[#FFF1E6] text-[#F36B14]'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {supportedForSmsDispatch ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <ShieldAlert className="w-5 h-5" />
            )}
          </div>
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-extrabold text-[#101B38]">
                VOTER CREDENTIALS &amp; SMS CENTRE
              </span>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#FFF1E6] text-[#C85007] border border-[#F36B14]/25">
                {votingMethodLabel}
              </span>
              {activeElectionTitle && (
                <span className="text-xs font-semibold text-[#101B38]/70">
                  · {activeElectionTitle}
                </span>
              )}
            </div>
            <p className="text-xs text-[#101B38]/75">
              {modeNotice ||
                'Automatic registration SMS is disabled. Only Super Admin and authorized Admin users can dispatch Voter ID and Voters Code SMS notifications after explicit verification.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {stats.failedSmsDeliveries > 0 && supportedForSmsDispatch && (
            <button
              type="button"
              disabled={retryingFailed}
              onClick={() => void handleRetryFailed()}
              className="admin-cmd-btn admin-cmd-btn-orange px-3.5 py-2 text-xs font-bold gap-1.5"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${retryingFailed ? 'animate-spin' : ''}`} />
              <span>
                {retryingFailed ? 'Retrying...' : `Retry Failed (${stats.failedSmsDeliveries})`}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void loadOverviewList(false);
              void loadDeliveryHistory();
            }}
            disabled={loadingOverview}
            className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#F36B14] ${loadingOverview ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 6 Dashboard KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white border border-[#101B38]/10 rounded-2xl p-4 shadow-xs flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-[#101B38]/65 leading-tight">
                  {card.label}
                </span>
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${card.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className={`text-2xl font-black tabular-nums ${card.tone}`}>
                {card.value.toLocaleString()}
              </div>
            </div>
          );
        })}
      </div>

      {/* Active Bulk Batch Progress Strip */}
      {activeBatch && (
        <div className="bg-white border border-[#F36B14]/30 rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#101B38]">
              <Send className="w-4 h-4 text-[#F36B14]" />
              <span>
                Batch Credential Dispatch ({activeBatch.status.replace(/_/g, ' ').toUpperCase()})
              </span>
            </div>
            <span className="text-xs font-bold tabular-nums text-[#101B38]/75">
              Sent to Provider: {activeBatch.sentToProviderCount + activeBatch.deliveredCount} /{' '}
              {activeBatch.totalSelected} · Failed:{' '}
              {activeBatch.failedCount + activeBatch.retryRequiredCount} · Skipped:{' '}
              {activeBatch.skippedDuplicateCount}
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#FFF1E6] overflow-hidden">
            <div
              className="h-full bg-[#F36B14] transition-all duration-300"
              style={{
                width: `${
                  activeBatch.totalSelected > 0
                    ? Math.min(
                        100,
                        Math.round(
                          ((activeBatch.totalSelected - activeBatch.queuedCount) /
                            activeBatch.totalSelected) *
                            100
                        )
                      )
                    : 100
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Main Split: Directory + Individual Credential Preview */}
      {!supportedForSmsDispatch ? (
        <div className="bg-white border border-[#101B38]/12 rounded-2xl p-8 text-center space-y-2">
          <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
          <h3 className="text-base font-extrabold text-[#101B38]">
            Credential SMS Dispatch Disabled in Scratch Card Voting Mode
          </h3>
          <p className="text-xs text-[#101B38]/70 max-w-xl mx-auto leading-relaxed">
            {modeNotice} Physical scratch cards are issued independently in Scratch Card Management and are never combined with registered Voter ID or Voters Code SMS dispatch.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left/Main 8 cols: Search, Filters, Bulk Toolbar & Voters Table */}
          <div className="xl:col-span-8 bg-white border border-[#101B38]/12 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#101B38]">
                  Registered Voters &amp; Credential Dispatch Directory
                </h3>
                <p className="text-xs text-[#101B38]/65">
                  Search by full name, phone number, Voter ID, or Voters Code. Select a voter to preview credentials or select multiple voters for controlled bulk dispatch.
                </p>
              </div>
              <button
                type="button"
                disabled={selectedIds.size === 0 || loadingBulkPreview}
                onClick={() => void openBulkConfirmModal(false)}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2.5 text-xs font-extrabold gap-2 shrink-0 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {loadingBulkPreview
                    ? 'Validating...'
                    : `SEND CREDENTIALS TO SELECTED VOTERS (${selectedIds.size})`}
                </span>
              </button>
            </div>

            {/* Search & Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="relative sm:col-span-2">
                <Search className="w-3.5 h-3.5 text-[#101B38]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search name, phone, Voter ID, or Voters Code..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#101B38]/15 text-xs bg-[#FFFBF7] focus:bg-white focus:outline-none focus:border-[#F36B14]"
                />
              </div>

              <select
                value={registrationStatusFilter}
                onChange={(e) => setRegistrationStatusFilter(e.target.value)}
                aria-label="Filter by registration status"
                className="px-3 py-2 rounded-xl border border-[#101B38]/15 text-xs font-semibold bg-white text-[#101B38] focus:outline-none focus:border-[#F36B14]"
              >
                <option value="all">All Reg. Statuses</option>
                <option value="active">Registered / Active</option>
                <option value="approved">Approved</option>
                <option value="pending">Pending</option>
              </select>

              <select
                value={smsStatusFilter}
                onChange={(e) => setSmsStatusFilter(e.target.value)}
                aria-label="Filter by SMS delivery status"
                className="px-3 py-2 rounded-xl border border-[#101B38]/15 text-xs font-semibold bg-white text-[#101B38] focus:outline-none focus:border-[#F36B14]"
              >
                <option value="all">All SMS Statuses</option>
                <option value="not_sent">Not Sent</option>
                <option value="queued">Queued</option>
                <option value="processing">Processing</option>
                <option value="sent_to_provider">Sent to Provider</option>
                <option value="delivered">Delivered</option>
                <option value="failed">Failed</option>
                <option value="retry_required">Retry Required</option>
              </select>
            </div>

            {/* Bulk Quick Selection Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#101B38]/10">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleSelectAllVisible}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#FFFBF7] border border-[#F36B14]/25 text-[#101B38] hover:border-[#F36B14] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {allVisibleSelected ? (
                    <CheckSquare className="w-3.5 h-3.5 text-[#F36B14]" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-[#F36B14]" />
                  )}
                  <span>
                    {allVisibleSelected
                      ? 'Deselect All Visible'
                      : `Select All Registered Voters (${rows.length})`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={selectOnlyUnsent}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#FFF1E6] border border-[#F36B14]/30 text-[#C85007] hover:bg-[#FFE3CC] cursor-pointer"
                >
                  Select Only Unsent Credentials
                </button>

                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-bold text-[#101B38]/70 hover:text-[#101B38] cursor-pointer"
                  >
                    Clear ({selectedIds.size})
                  </button>
                )}
              </div>

              <span className="text-[11px] font-bold text-[#101B38]/60 tabular-nums">
                Showing {rows.length} record(s)
              </span>
            </div>

            {/* Credentials Table */}
            <div className="overflow-x-auto border border-[#101B38]/10 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#FFFBF7] border-b border-[#101B38]/10 text-[10px] uppercase tracking-wide text-[#101B38]/70">
                  <tr>
                    <th className="py-2.5 px-3 w-9">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        aria-label="Select all visible voters"
                        className="w-4 h-4 accent-[#F36B14] cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-3">Name</th>
                    <th className="py-2.5 px-3">Phone Number</th>
                    <th className="py-2.5 px-3">Voter ID</th>
                    <th className="py-2.5 px-3">Voters Code</th>
                    <th className="py-2.5 px-3">SMS Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#101B38]/10">
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-[#101B38]/60">
                        {loadingOverview
                          ? 'Loading registered voters & credentials...'
                          : 'No registered voters match your search or filter criteria.'}
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => {
                      const isSelected = selectedIds.has(row.id);
                      const isInspected = inspectedRowId === row.id;
                      const isFailed =
                        row.canonicalSmsStatus === 'failed' ||
                        row.canonicalSmsStatus === 'retry_required';
                      const isSent =
                        row.canonicalSmsStatus === 'sent_to_provider' ||
                        row.canonicalSmsStatus === 'delivered';

                      return (
                        <tr
                          key={row.id}
                          onClick={() => void handleInspectVoter(row)}
                          className={`cursor-pointer transition-colors ${
                            isInspected
                              ? 'bg-[#FFF1E6]/70'
                              : isSelected
                              ? 'bg-[#FFFBF7]'
                              : 'hover:bg-[#FFFBF7]/75'
                          }`}
                        >
                          <td
                            className="py-2.5 px-3"
                            onClick={(e) => {
                              e.stopPropagation();
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleRow(row.id)}
                              aria-label={`Select ${row.fullName}`}
                              className="w-4 h-4 accent-[#F36B14] cursor-pointer"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-[#101B38]">{row.fullName}</div>
                            <div className="text-[10px] text-[#101B38]/60">
                              {row.isCandidateVoter ? 'Candidate Voter · ' : ''}
                              {row.registrationStatus.toUpperCase()}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                            {row.phoneNumber ? (
                              <span className={row.phoneValid ? 'text-[#101B38]' : 'text-red-700 font-bold'}>
                                {row.phoneNumber}
                              </span>
                            ) : (
                              <span className="text-red-600 font-bold">Missing Phone</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-[#C85007] tabular-nums whitespace-nowrap">
                            {row.voterId || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-[#101B38]/80">
                            {row.votersCodeMasked}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border uppercase whitespace-nowrap ${renderCredentialStatusBadgeClass(
                                row.canonicalSmsStatus
                              )}`}
                            >
                              {row.smsStatusLabel}
                            </span>
                            {row.errorMessage && isFailed && (
                              <div className="text-[10px] text-red-700 mt-0.5 max-w-[180px] truncate">
                                {row.errorMessage}
                              </div>
                            )}
                          </td>
                          <td
                            className="py-2.5 px-3 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleInspectVoter(row)}
                                title="Preview Credentials"
                                className="px-2.5 py-1 rounded-lg border border-[#101B38]/15 bg-white hover:border-[#F36B14] text-[11px] font-bold text-[#101B38] cursor-pointer"
                              >
                                Preview
                              </button>
                              {isFailed ? (
                                <button
                                  type="button"
                                  onClick={() => void handleRetryFailed([row.id])}
                                  disabled={retryingFailed}
                                  className="admin-cmd-btn admin-cmd-btn-orange px-2.5 py-1 text-[11px] font-bold gap-1"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Retry</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!row.phoneValid || !row.hasVoterId || loadingPreview}
                                  onClick={() => void handleOpenIndividualConfirm(row)}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 ${
                                    isSent
                                      ? 'bg-white border border-[#F36B14]/40 text-[#C85007] hover:bg-[#FFF1E6]'
                                      : 'admin-cmd-btn admin-cmd-btn-orange'
                                  }`}
                                >
                                  <Send className="w-3 h-3" />
                                  <span>{isSent ? 'Resend' : 'Send'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleOpenVoterHistory(row)}
                                title="View SMS Delivery History"
                                className="p-1.5 rounded-lg border border-[#101B38]/15 bg-white hover:border-[#F36B14] text-[#101B38]/75 cursor-pointer"
                              >
                                <History className="w-3.5 h-3.5" />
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

          {/* Right 4 cols: Selected Voter Credential Preview & Individual Send Panel */}
          <div className="xl:col-span-4 bg-white border border-[#F36B14]/25 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#101B38]/10">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#F36B14]" />
                <h3 className="text-sm font-extrabold text-[#101B38]">
                  Individual Credential Preview
                </h3>
              </div>
              {inspectedPreview && (
                <button
                  type="button"
                  onClick={() => void handleOpenVoterHistory(inspectedPreview)}
                  className="text-[11px] font-bold text-[#C85007] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>SMS History</span>
                </button>
              )}
            </div>

            {loadingPreview && !inspectedPreview ? (
              <div className="py-10 text-center text-xs text-[#101B38]/60">
                Loading credential preview...
              </div>
            ) : !inspectedPreview ? (
              <div className="py-10 px-4 text-center space-y-2 bg-[#FFFBF7] rounded-xl border border-dashed border-[#F36B14]/30">
                <Users className="w-8 h-8 text-[#F36B14]/60 mx-auto" />
                <p className="text-xs font-bold text-[#101B38]">
                  Select any voter from the directory
                </p>
                <p className="text-[11px] text-[#101B38]/65 leading-relaxed">
                  Review their Full Name, Registered Phone Number, Voter ID, Voters Code, and SMS delivery status before confirming dispatch.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-[#FFFBF7] border border-[#101B38]/10 rounded-xl p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#101B38]/65">Full Name</span>
                    <span className="font-extrabold text-[#101B38] text-right">
                      {inspectedPreview.fullName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#101B38]/65">Registered Phone</span>
                    <span className="font-mono font-bold text-[#101B38] inline-flex items-center gap-1">
                      <Phone className="w-3 h-3 text-[#F36B14]" />
                      {inspectedPreview.phoneNumber}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#101B38]/65">Voter ID</span>
                    <span className="font-mono font-extrabold text-[#C85007]">
                      {inspectedPreview.voterId}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#101B38]/65">Voters Code</span>
                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-mono font-extrabold text-[#101B38] px-2 py-0.5 rounded bg-white border border-[#101B38]/15">
                        {revealVotersCode
                          ? inspectedPreview.votersCode
                          : inspectedPreview.votersCodeMasked}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRevealVotersCode((v) => !v)}
                        title={revealVotersCode ? 'Hide Voters Code' : 'Reveal Voters Code for verification'}
                        className="p-1 rounded-md hover:bg-white text-[#101B38]/70 cursor-pointer"
                      >
                        {revealVotersCode ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#101B38]/65">Election</span>
                    <span className="font-bold text-[#101B38] text-right">
                      {inspectedPreview.electionName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#101B38]/10">
                    <span className="text-[#101B38]/65">SMS Delivery Status</span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border uppercase ${renderCredentialStatusBadgeClass(
                        inspectedPreview.canonicalSmsStatus
                      )}`}
                    >
                      {inspectedPreview.smsStatusLabel}
                    </span>
                  </div>
                </div>

                {/* Rendered Official Message Preview */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#101B38]/70">
                    <span>Official SMS Payload Preview</span>
                    <span className="tabular-nums">{inspectedPreview.segments} segment(s)</span>
                  </div>
                  <pre className="p-3 rounded-xl bg-[#F5F7FC] border border-[#101B38]/10 font-mono text-[11px] text-[#101B38] whitespace-pre-wrap leading-relaxed">
                    {revealVotersCode
                      ? inspectedPreview.renderedMessage
                      : inspectedPreview.renderedMessage.replace(
                          inspectedPreview.votersCode,
                          inspectedPreview.votersCodeMasked
                        )}
                  </pre>
                </div>

                <button
                  type="button"
                  onClick={() => void handleOpenIndividualConfirm(inspectedPreview)}
                  disabled={loadingPreview}
                  className="w-full admin-cmd-btn admin-cmd-btn-orange py-2.5 px-4 text-xs font-extrabold gap-2 justify-center"
                >
                  <Send className="w-4 h-4" />
                  <span>SEND VOTER CREDENTIALS</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* LIVE SMS DELIVERY HISTORY & EXPORT REPORTING                      */}
      {/* ================================================================= */}
      <div className="bg-white border border-[#101B38]/12 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#101B38]">
              Live SMS Delivery Tracking &amp; Export Centre
            </h3>
            <p className="text-xs text-[#101B38]/65">
              Real-time credential dispatch telemetry, carrier references, failure diagnostics, and CSV/Excel reporting.
            </p>
          </div>

          {/* Export Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={exportReportType}
              onChange={(e) => setExportReportType(e.target.value as 'all' | 'unsent' | 'failed')}
              aria-label="Export report scope"
              className="px-3 py-2 rounded-xl border border-[#101B38]/15 text-xs font-bold bg-white text-[#101B38]"
            >
              <option value="all">Report: All Credential Records</option>
              <option value="unsent">Report: Credentials Not Yet Sent</option>
              <option value="failed">Report: Failed SMS Deliveries</option>
            </select>

            {isSuperAdmin && (
              <label className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-[#101B38]/15 bg-[#FFFBF7] text-[11px] font-bold text-[#101B38] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCodesInExport}
                  onChange={(e) => setIncludeCodesInExport(e.target.checked)}
                  className="accent-[#F36B14]"
                />
                <span>Include Voters Codes (Super Admin)</span>
              </label>
            )}

            <button
              type="button"
              disabled={exportingFormat !== null}
              onClick={() => void handleExportReport('csv')}
              className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[#F36B14]" />
              <span>{exportingFormat === 'csv' ? 'Exporting...' : 'Export CSV'}</span>
            </button>

            <button
              type="button"
              disabled={exportingFormat !== null}
              onClick={() => void handleExportReport('excel')}
              className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>{exportingFormat === 'excel' ? 'Exporting...' : 'Export Excel'}</span>
            </button>
          </div>
        </div>

        {/* History Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-[#101B38]/10">
          <select
            value={selectedElectionId}
            onChange={(e) => onElectionChange(e.target.value)}
            aria-label="Filter history by election"
            className="px-3 py-2 rounded-xl border border-[#101B38]/15 text-xs font-semibold bg-white text-[#101B38]"
          >
            {elections.map((el) => (
              <option key={el.id} value={el.id}>
                {el.title}
              </option>
            ))}
          </select>

          <select
            value={historyStatusFilter}
            onChange={(e) => setHistoryStatusFilter(e.target.value)}
            aria-label="Filter history by delivery status"
            className="px-3 py-2 rounded-xl border border-[#101B38]/15 text-xs font-semibold bg-white text-[#101B38]"
          >
            <option value="all">All Delivery Statuses</option>
            <option value="queued">Queued</option>
            <option value="processing">Processing</option>
            <option value="sent_to_provider">Sent to Provider</option>
            <option value="delivered">Delivered</option>
            <option value="failed">Failed</option>
            <option value="retry_required">Retry Required</option>
          </select>

          <input
            type="date"
            value={historyFromDate}
            onChange={(e) => setHistoryFromDate(e.target.value)}
            aria-label="History from date"
            className="px-3 py-2 rounded-xl border border-[#101B38]/15 text-xs bg-white text-[#101B38]"
          />

          <input
            type="date"
            value={historyToDate}
            onChange={(e) => setHistoryToDate(e.target.value)}
            aria-label="History to date"
            className="px-3 py-2 rounded-xl border border-[#101B38]/15 text-xs bg-white text-[#101B38]"
          />

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#101B38]/45 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search name, phone, ref..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#101B38]/15 text-xs bg-white"
            />
          </div>
        </div>

        {/* History Table */}
        <div className="overflow-x-auto border border-[#101B38]/10 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#FFFBF7] border-b border-[#101B38]/10 text-[10px] uppercase tracking-wide text-[#101B38]/70">
              <tr>
                <th className="py-2.5 px-3">Recipient</th>
                <th className="py-2.5 px-3">Registered Phone</th>
                <th className="py-2.5 px-3">Voter ID</th>
                <th className="py-2.5 px-3">Sent Date/Time</th>
                <th className="py-2.5 px-3">Provider Ref</th>
                <th className="py-2.5 px-3">Delivery Status</th>
                <th className="py-2.5 px-3">Attempts &amp; Error</th>
                <th className="py-2.5 px-3">Initiated By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#101B38]/10">
              {historyItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-[#101B38]/60">
                    {loadingHistory
                      ? 'Loading SMS delivery history...'
                      : 'No credential SMS dispatch records recorded yet.'}
                  </td>
                </tr>
              ) : (
                historyItems.map((item) => (
                  <tr key={item.id} className="hover:bg-[#FFFBF7]/60">
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-[#101B38]">{item.recipientName}</div>
                      <div className="text-[10px] text-[#101B38]/60">{item.electionName}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                      {item.registeredPhone || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold text-[#C85007] whitespace-nowrap">
                      {item.voterId}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-[#101B38]/80">
                      {formatDateTime(item.sentAt)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#101B38]/75">
                      {item.providerReference}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold border uppercase whitespace-nowrap ${renderCredentialStatusBadgeClass(
                          item.deliveryStatus
                        )}`}
                      >
                        {item.deliveryStatusLabel}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[11px]">
                      <span className="font-mono font-bold tabular-nums">
                        {item.attempts}
                      </span>{' '}
                      attempt(s)
                      {item.errorMessage && (
                        <div className="text-[10px] text-red-700 mt-0.5 max-w-[200px]">
                          {item.errorMessage}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-[11px] font-semibold text-[#101B38]">
                      {item.initiatedBy}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ================================================================= */}
      {/* INDIVIDUAL CREDENTIAL DISPATCH CONFIRMATION MODAL                 */}
      {/* ================================================================= */}
      {individualModalData && (
        <AdminModalFrame
          title="Confirm Individual Voter Credentials SMS"
          subtitle="Verify recipient phone number and message content before sending"
          headerTone="orange"
          icon={<Send className="w-5 h-5" />}
          onClose={() => !sendingIndividual && setIndividualModalData(null)}
          closeDisabled={sendingIndividual}
          defaultSize="lg"
          footer={
            <div className="flex items-center justify-end gap-2.5 w-full">
              <button
                type="button"
                disabled={sendingIndividual}
                onClick={() => setIndividualModalData(null)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingIndividual || !individualConfirmed}
                onClick={() => void handleConfirmSendIndividual()}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-extrabold gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {sendingIndividual ? 'Sending Credentials...' : 'Confirm & Send Credentials'}
                </span>
              </button>
            </div>
          }
        >
          <div className="space-y-4 text-xs">
            <div className="bg-[#FFFBF7] border border-[#F36B14]/25 rounded-xl p-4 space-y-2">
              <div className="flex justify-between gap-2">
                <span className="text-[#101B38]/70">Recipient Name:</span>
                <span className="font-extrabold text-[#101B38]">
                  {individualModalData.fullName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#101B38]/70">Registered Phone Number:</span>
                <span className="font-mono font-extrabold text-[#C85007]">
                  {individualModalData.phoneNumber}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#101B38]/70">Voter ID:</span>
                <span className="font-mono font-bold text-[#101B38]">
                  {individualModalData.voterId}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#101B38]/70">Segments:</span>
                <span className="font-bold tabular-nums">
                  {individualModalData.segments} SMS segment(s)
                </span>
              </div>
            </div>

            {(individualModalData.canonicalSmsStatus === 'sent_to_provider' ||
              individualModalData.canonicalSmsStatus === 'delivered') && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 space-y-2">
                <div className="flex items-start gap-2 font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    Credentials were previously dispatched ({individualModalData.smsStatusLabel}). Confirm below to authorize a manual resend.
                  </span>
                </div>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={individualAllowResend}
                    onChange={(e) => setIndividualAllowResend(e.target.checked)}
                    className="accent-[#F36B14]"
                  />
                  <span>Authorize resend to this voter</span>
                </label>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#101B38]/70">
                Exact SMS Message Content
              </div>
              <pre className="p-3.5 rounded-xl border border-[#101B38]/15 bg-[#F5F7FC] font-mono text-[11px] text-[#101B38] whitespace-pre-wrap leading-relaxed">
                {individualModalData.renderedMessage}
              </pre>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FFF1E6]/70 border border-[#F36B14]/30 cursor-pointer">
              <input
                type="checkbox"
                checked={individualConfirmed}
                onChange={(e) => setIndividualConfirmed(e.target.checked)}
                className="w-4 h-4 accent-[#F36B14] mt-0.5 shrink-0"
              />
              <span className="font-semibold text-[#101B38]">
                I have verified the registered phone number and confirm dispatch of these confidential voting credentials via SMS.
              </span>
            </label>
          </div>
        </AdminModalFrame>
      )}

      {/* ================================================================= */}
      {/* BULK CREDENTIALS DISPATCH CONFIRMATION MODAL                      */}
      {/* ================================================================= */}
      {bulkModalSummary && (
        <AdminModalFrame
          title="Confirm Bulk Voter Credentials SMS Dispatch"
          subtitle="Verify recipient counts, SMS segment estimates, and message format"
          headerTone="orange"
          icon={<Users className="w-5 h-5" />}
          onClose={() => !sendingBulk && setBulkModalSummary(null)}
          closeDisabled={sendingBulk}
          defaultSize="lg"
          footer={
            <div className="flex items-center justify-end gap-2.5 w-full">
              <button
                type="button"
                disabled={sendingBulk}
                onClick={() => setBulkModalSummary(null)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  sendingBulk || !bulkConfirmed || bulkModalSummary.effectiveSendCount === 0
                }
                onClick={() => void handleConfirmSendBulk()}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-extrabold gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {sendingBulk
                    ? 'Dispatching Batch...'
                    : `Confirm & Send (${bulkModalSummary.effectiveSendCount})`}
                </span>
              </button>
            </div>
          }
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-[#FFFBF7] border border-[#101B38]/10">
                <div className="text-[10px] font-bold uppercase text-[#101B38]/60">
                  Selected Voters
                </div>
                <div className="text-lg font-black tabular-nums text-[#101B38]">
                  {bulkModalSummary.selectedCount}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FFFBF7] border border-[#101B38]/10">
                <div className="text-[10px] font-bold uppercase text-[#101B38]/60">
                  Valid Phone &amp; Creds
                </div>
                <div className="text-lg font-black tabular-nums text-emerald-700">
                  {bulkModalSummary.completeCredentialsCount}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FFFBF7] border border-[#101B38]/10">
                <div className="text-[10px] font-bold uppercase text-[#101B38]/60">
                  To Dispatch Now
                </div>
                <div className="text-lg font-black tabular-nums text-[#F36B14]">
                  {bulkModalSummary.effectiveSendCount}
                </div>
              </div>
            </div>

            <div className="bg-[#FFFBF7] border border-[#101B38]/10 rounded-xl p-3.5 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#101B38]/70">Estimated SMS Segments:</span>
                <span className="font-extrabold tabular-nums text-[#101B38]">
                  {bulkModalSummary.estimatedSegments.toLocaleString()} segment(s)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#101B38]/70">Estimated SMS Cost:</span>
                <span className="font-extrabold tabular-nums text-[#101B38]">
                  {bulkModalSummary.estimatedCost !== null
                    ? `${bulkModalSummary.currency} ${bulkModalSummary.estimatedCost.toLocaleString(
                        undefined,
                        { minimumFractionDigits: 2 }
                      )}`
                    : 'Configured per carrier rate'}
                </span>
              </div>
              {bulkModalSummary.invalidCount > 0 && (
                <div className="flex justify-between text-red-700 font-bold">
                  <span>Invalid Phone / Disabled Accounts (Skipped):</span>
                  <span className="tabular-nums">{bulkModalSummary.invalidCount}</span>
                </div>
              )}
            </div>

            {bulkModalSummary.alreadySentCount > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 space-y-2">
                <div className="flex items-start gap-2 font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    {bulkModalSummary.alreadySentCount} selected voter(s) have already received credentials. By default they will be skipped to prevent duplicate charges.
                  </span>
                </div>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkAllowResend}
                    onChange={(e) => void handleToggleBulkAllowResend(e.target.checked)}
                    className="accent-[#F36B14]"
                  />
                  <span>Include already-sent voters and resend their credentials</span>
                </label>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#101B38]/70">
                Official Message Format Preview
              </div>
              <pre className="p-3 rounded-xl border border-[#101B38]/15 bg-[#F5F7FC] font-mono text-[11px] text-[#101B38] whitespace-pre-wrap leading-relaxed">
                {bulkModalSummary.templateFormat}
              </pre>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FFF1E6]/70 border border-[#F36B14]/30 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkConfirmed}
                onChange={(e) => setBulkConfirmed(e.target.checked)}
                className="w-4 h-4 accent-[#F36B14] mt-0.5 shrink-0"
              />
              <span className="font-semibold text-[#101B38]">
                I authorize G-VOX to send each selected voter their own individual Voter ID and confidential Voters Code to their registered phone number via SMS.
              </span>
            </label>
          </div>
        </AdminModalFrame>
      )}

      {/* ================================================================= */}
      {/* PER-VOTER SMS HISTORY MODAL                                       */}
      {/* ================================================================= */}
      {voterHistoryTarget && (
        <AdminModalFrame
          title={`SMS History · ${voterHistoryTarget.fullName}`}
          subtitle={`Voter ID: ${voterHistoryTarget.voterId} · Phone: ${voterHistoryTarget.phoneNumber}`}
          headerTone="executive-dark"
          icon={<History className="w-5 h-5" />}
          onClose={() => setVoterHistoryTarget(null)}
          defaultSize="xl"
          footer={
            <div className="flex justify-end w-full">
              <button
                type="button"
                onClick={() => setVoterHistoryTarget(null)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Close
              </button>
            </div>
          }
        >
          <div className="space-y-3 text-xs">
            {loadingVoterHistory ? (
              <div className="py-8 text-center text-[#101B38]/60">
                Loading dispatch attempts...
              </div>
            ) : voterHistoryItems.length === 0 ? (
              <div className="py-8 text-center text-[#101B38]/60">
                No credential SMS attempts have been dispatched for this voter yet.
              </div>
            ) : (
              <div className="overflow-x-auto border border-[#101B38]/10 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#FFFBF7] border-b border-[#101B38]/10 text-[10px] uppercase text-[#101B38]/70">
                    <tr>
                      <th className="py-2 px-3">Sent At</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Provider Ref</th>
                      <th className="py-2 px-3">Attempts</th>
                      <th className="py-2 px-3">Initiated By</th>
                      <th className="py-2 px-3">Error / Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#101B38]/10">
                    {voterHistoryItems.map((h) => (
                      <tr key={h.id}>
                        <td className="py-2 px-3 whitespace-nowrap">{formatDateTime(h.sentAt)}</td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border uppercase ${renderCredentialStatusBadgeClass(
                              h.deliveryStatus
                            )}`}
                          >
                            {h.deliveryStatusLabel}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px]">{h.providerReference}</td>
                        <td className="py-2 px-3 font-mono tabular-nums">{h.attempts}</td>
                        <td className="py-2 px-3 font-semibold">{h.initiatedBy}</td>
                        <td className="py-2 px-3 text-red-700">{h.errorMessage || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </AdminModalFrame>
      )}
    </div>
  );
};
