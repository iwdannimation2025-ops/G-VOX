import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Ticket,
  CheckCircle2,
  XCircle,
  Send,
  Printer,
  Eye,
  RefreshCw,
  Search,
  Edit3,
  AlertTriangle,
  ShieldCheck,
  Download,
  RotateCcw,
  Users,
  MessageSquare,
  Bell,
  Clock,
  FileSpreadsheet,
  Sliders,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { AdminModalFrame } from './AdminModalFrame';
import { printGvoxDocumentElement } from '../../utils/electionCostCalculatorUtils';
import {
  TeamLeadScratchCardRequest,
  DelegateScratchCardAllocation,
  ScratchCardSmsLog,
  ScratchCardAllocationReportSummary,
  ScratchCardStatus,
  ScratchCardSmsDeliveryStatus,
} from '../../types';
import { getExclusiveRegistrationWorkflowConfig } from '../../utils/votingModeUtils';
import { InactiveWorkflowBanner } from '../common/InactiveWorkflowBanner';
import { formatWat12hDateTime } from '../../utils/watTime';

interface AdminAllocationRow extends DelegateScratchCardAllocation {
  maskedSerial?: string;
}

interface PrintableCardItem {
  serialOrder: number;
  allocationId: string;
  delegateName: string;
  phone: string;
  normalizedPhone: string;
  cardId: string;
  serialNumber: string;
  maskedSerial: string;
  cardStatus: ScratchCardStatus | 'UNKNOWN';
  smsStatus: ScratchCardSmsDeliveryStatus;
  activatedAt?: string | null;
  usedAt?: string | null;
}

interface SmsPreviewResult {
  totalRecipients: number;
  validCount: number;
  blockedCount: number;
  allValid: boolean;
  maxUnitsObserved: number;
  officialLink: string;
  sampleMessage: string;
  errorMessage?: string;
  blockedRecipients: Array<{
    serialOrder: number;
    delegateName: string;
    phone: string;
    lengthUnits: number;
    maxUnits: number;
    segments: number;
    encoding: string;
  }>;
}

interface SmsEnvironmentInfo {
  provider: string;
  providerDisplayName: string;
  configured: boolean;
  senderId: string;
  mode: string;
  officialLink: string;
  defaultTemplate: string;
}

const EMPTY_REPORT_SUMMARY: ScratchCardAllocationReportSummary = {
  electionId: '',
  totalGenerated: 0,
  totalAllocatedToDelegates: 0,
  approvedAllocations: 0,
  pendingRequestsCount: 0,
  approvedRequestsCount: 0,
  rejectedRequestsCount: 0,
  completedDistributionsCount: 0,
  distributedViaSmsCount: 0,
  deliveredSmsCount: 0,
  failedSmsCount: 0,
  pendingDlrSmsCount: 0,
  unusedCardsCount: 0,
  usedCardsCount: 0,
  revokedCardsCount: 0,
  pendingApprovalCardsCount: 0,
  totalSmsCost: 0,
};

function sanitizeCsvCell(raw: unknown): string {
  const s = String(raw ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]) {
  const lines = [headers.map(sanitizeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(sanitizeCsvCell).join(','));
  }
  const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const formatted = formatWat12hDateTime(iso, { shortMonth: true, emptyLabel: '—' });
  return formatted === '—' ? '—' : formatted;
}

function RequestStatusBadge({ status }: { status: TeamLeadScratchCardRequest['status'] }) {
  if (status === 'PENDING_ADMIN_APPROVAL') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF1E6] border border-[#F36B14]/40 text-[#C2510A] text-[11px] font-extrabold uppercase tracking-wider">
        <Clock className="w-3 h-3" />
        Pending Approval
      </span>
    );
  }
  if (status === 'APPROVED_PENDING_SMS') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 text-[11px] font-extrabold uppercase tracking-wider">
        <Clock className="w-3 h-3" />
        Approved · Pending SMS
      </span>
    );
  }
  if (status === 'PARTIALLY_APPROVED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold uppercase tracking-wider">
        <CheckCircle2 className="w-3 h-3" />
        Partially Approved
      </span>
    );
  }
  if (status === 'APPROVED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold uppercase tracking-wider">
        <CheckCircle2 className="w-3 h-3" />
        Approved (Ready for SMS)
      </span>
    );
  }
  if (status === 'SMS_DISTRIBUTION_COMPLETED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-extrabold uppercase tracking-wider">
        <Send className="w-3 h-3" />
        SMS Distribution Done
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-extrabold uppercase tracking-wider">
      <XCircle className="w-3 h-3" />
      Rejected
    </span>
  );
}

function CardStatusPill({ status }: { status?: string }) {
  if (status === 'UNUSED') {
    return (
      <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold uppercase">
        UNUSED
      </span>
    );
  }
  if (status === 'USED') {
    return (
      <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-extrabold uppercase">
        USED
      </span>
    );
  }
  if (status === 'REVOKED') {
    return (
      <span className="px-2 py-0.5 rounded bg-red-50 border border-red-200 text-red-700 text-[10px] font-extrabold uppercase">
        REVOKED
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded bg-[#FFF1E6] border border-[#F36B14]/35 text-[#C2510A] text-[10px] font-extrabold uppercase">
      PENDING APPROVAL
    </span>
  );
}

function SmsStatusPill({ status }: { status?: string }) {
  const s = (status || 'not_sent').toLowerCase();
  if (s === 'delivered') {
    return (
      <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold uppercase">
        Delivered
      </span>
    );
  }
  if (s === 'sent' || s === 'submitted' || s === 'pending') {
    return (
      <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-extrabold uppercase">
        {s === 'submitted' ? 'Submitted' : s === 'sent' ? 'Sent' : 'Pending DLR'}
      </span>
    );
  }
  if (s === 'failed' || s === 'rejected') {
    return (
      <span className="px-2 py-0.5 rounded bg-red-50 border border-red-200 text-red-700 text-[10px] font-extrabold uppercase">
        Failed
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded bg-[#111111]/5 border border-[#111111]/15 text-[#111111]/70 text-[10px] font-extrabold uppercase">
      Not Sent
    </span>
  );
}

export const TeamLeadScratchRequestsPanel: React.FC = () => {
  const { authSession, election, elections, notifyCrudFeedback } = useVoting();

  const electionOptions = useMemo(() => {
    const list =
      Array.isArray(elections) && elections.length > 0
        ? elections
        : election
        ? [election]
        : [];
    const seen = new Set<string>();
    return list.filter((e) => {
      const id = e?.id || e?._id || '';
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [elections, election]);

  const [selectedElectionId, setSelectedElectionId] = useState<string>(
    () => election?.id || election?._id || electionOptions[0]?.id || ''
  );

  const selectedElectionObj = useMemo(
    () => electionOptions.find((e) => (e.id || e._id) === selectedElectionId) || election,
    [electionOptions, selectedElectionId, election]
  );
  const scratchReqWorkflow = getExclusiveRegistrationWorkflowConfig(
    selectedElectionObj?.votingAuthMode
  );

  useEffect(() => {
    if (!selectedElectionId && (election?.id || election?._id)) {
      setSelectedElectionId(election.id || election._id || '');
    }
  }, [election?.id, election?._id, selectedElectionId]);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);
  const [requests, setRequests] = useState<TeamLeadScratchCardRequest[]>([]);
  const [allocations, setAllocations] = useState<AdminAllocationRow[]>([]);
  const [smsLogs, setSmsLogs] = useState<ScratchCardSmsLog[]>([]);
  const [reportSummary, setReportSummary] = useState<ScratchCardAllocationReportSummary>(
    EMPTY_REPORT_SUMMARY
  );
  const [smsEnv, setSmsEnv] = useState<SmsEnvironmentInfo | null>(null);

  // Active Request Inspection Drawer/Modal
  const [inspectingRequestId, setInspectingRequestId] = useState<string | null>(null);
  const [delegateSearch, setDelegateSearch] = useState('');
  const [allowDupOnApprove, setAllowDupOnApprove] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [selectedAllocationIds, setSelectedAllocationIds] = useState<Set<string>>(new Set());
  const [partialRejectReason, setPartialRejectReason] = useState('');
  const [recentlyApprovedRequest, setRecentlyApprovedRequest] =
    useState<TeamLeadScratchCardRequest | null>(null);

  // Reject Modal
  const [rejectTargetRequest, setRejectTargetRequest] =
    useState<TeamLeadScratchCardRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [isRejecting, setIsRejecting] = useState(false);

  // Edit Delegate Modal
  const [editingAllocation, setEditingAllocation] = useState<AdminAllocationRow | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAllowDup, setEditAllowDup] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Replace Unused Card Modal
  const [replacingAllocation, setReplacingAllocation] =
    useState<AdminAllocationRow | null>(null);
  const [replaceReason, setReplaceReason] = useState('');
  const [isReplacingCard, setIsReplacingCard] = useState(false);

  // Send Card Codes via SMS Modal
  const [smsModalRequest, setSmsModalRequest] =
    useState<TeamLeadScratchCardRequest | null>(null);
  const [smsOnlyFailed, setSmsOnlyFailed] = useState(false);
  const [smsElectionLabel, setSmsElectionLabel] = useState('');
  const [smsCustomTemplate, setSmsCustomTemplate] = useState('');
  const [smsPreview, setSmsPreview] = useState<SmsPreviewResult | null>(null);
  const [isPreviewingSms, setIsPreviewingSms] = useState(false);
  const [isSendingSms, setIsSendingSms] = useState(false);
  const [smsDispatchError, setSmsDispatchError] = useState<string | null>(null);
  const [isRefreshingDlr, setIsRefreshingDlr] = useState(false);

  // Admin-Only Printable Scratch Card List Modal
  const [printListData, setPrintListData] = useState<{
    request: TeamLeadScratchCardRequest;
    items: PrintableCardItem[];
  } | null>(null);
  const [isLoadingPrintList, setIsLoadingPrintList] = useState(false);

  // Printable Summary Report Modal
  const [showPrintSummaryModal, setShowPrintSummaryModal] = useState(false);

  const loadData = useCallback(async () => {
    if (!authSession.token) return;
    setIsLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (selectedElectionId) params.set('electionId', selectedElectionId);
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (searchTerm.trim()) params.set('search', searchTerm.trim());

      const res = await fetch(`/api/admin/team-lead-scratch-requests?${params.toString()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authSession.token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to load Team Lead scratch card requests.');
      }

      setPendingRequestsCount(Number(data.pendingRequestsCount || 0));
      setRequests(Array.isArray(data.requests) ? data.requests : []);
      setAllocations(Array.isArray(data.allocations) ? data.allocations : []);
      setSmsLogs(Array.isArray(data.smsLogs) ? data.smsLogs : []);
      setReportSummary(data.reportSummary || EMPTY_REPORT_SUMMARY);
      setSmsEnv(data.smsEnvironment || null);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load Team Lead scratch card requests.');
    } finally {
      setIsLoading(false);
    }
  }, [authSession.token, selectedElectionId, statusFilter, searchTerm]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const handleSse = () => {
      void loadData();
    };
    window.addEventListener('gvox_scratch_cards_sse', handleSse);
    return () => window.removeEventListener('gvox_scratch_cards_sse', handleSse);
  }, [loadData]);

  const inspectingRequest = useMemo(
    () => requests.find((r) => r.id === inspectingRequestId) || null,
    [requests, inspectingRequestId]
  );

  const inspectingAllocations = useMemo(() => {
    if (!inspectingRequest) return [];
    const term = delegateSearch.trim().toLowerCase();
    return allocations.filter((a) => {
      if (a.requestId !== inspectingRequest.id) return false;
      if (!term) return true;
      return (
        a.delegateName.toLowerCase().includes(term) ||
        a.normalizedPhone.toLowerCase().includes(term) ||
        (a.maskedSerial || '').toLowerCase().includes(term)
      );
    });
  }, [allocations, inspectingRequest, delegateSearch]);

  const inspectingLogs = useMemo(() => {
    if (!inspectingRequest) return [];
    return smsLogs.filter((l) => l.requestId === inspectingRequest.id);
  }, [smsLogs, inspectingRequest]);

  // Approve Request (full or partial -> APPROVED_PENDING_SMS / PARTIALLY_APPROVED)
  const handleApproveRequest = async (
    reqItem: TeamLeadScratchCardRequest,
    partialSelectedIds?: string[]
  ) => {
    if (!authSession.token) return;
    setIsApproving(true);
    try {
      const payload: Record<string, any> = {
        allowDuplicatePhonesException: allowDupOnApprove,
      };
      if (Array.isArray(partialSelectedIds) && partialSelectedIds.length > 0) {
        payload.selectedAllocationIds = partialSelectedIds;
        payload.rejectUnselected = true;
        if (partialRejectReason.trim()) {
          payload.rejectionReason = partialRejectReason.trim();
        }
      }
      const res = await fetch(
        `/api/admin/team-lead-scratch-requests/${encodeURIComponent(reqItem.id)}/approve`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSession.token}`,
          },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Unable to approve request.');
      }
      notifyCrudFeedback('success', data.message || 'SCRATCH CARD APPROVED – READY FOR SMS DISTRIBUTION.');
      setAllowDupOnApprove(false);
      setSelectedAllocationIds(new Set());
      setPartialRejectReason('');
      setRecentlyApprovedRequest(data.request || reqItem);
      await loadData();
    } catch (err: any) {
      notifyCrudFeedback('error', err?.message || 'Approval failed.');
    } finally {
      setIsApproving(false);
    }
  };

  // Reject Request with mandatory reason
  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTargetRequest || !authSession.token) return;
    if (rejectReason.trim().length < 3) {
      notifyCrudFeedback('error', 'Please enter a clear rejection reason (at least 3 characters).');
      return;
    }
    setIsRejecting(true);
    try {
      const res = await fetch(
        `/api/admin/team-lead-scratch-requests/${encodeURIComponent(
          rejectTargetRequest.id
        )}/reject`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSession.token}`,
          },
          body: JSON.stringify({ reason: rejectReason.trim() }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to reject request.');
      }
      notifyCrudFeedback('success', data.message || 'Request rejected and cards revoked.');
      setRejectTargetRequest(null);
      setRejectReason('');
      await loadData();
    } catch (err: any) {
      notifyCrudFeedback('error', err?.message || 'Rejection failed.');
    } finally {
      setIsRejecting(false);
    }
  };

  // Edit Delegate Details
  const handleSaveEditDelegate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAllocation || !authSession.token) return;
    setIsSavingEdit(true);
    try {
      const res = await fetch(
        `/api/admin/team-lead-scratch-requests/${encodeURIComponent(
          editingAllocation.requestId
        )}/allocations/${encodeURIComponent(editingAllocation.id)}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSession.token}`,
          },
          body: JSON.stringify({
            fullName: editFullName.trim(),
            phone: editPhone.trim(),
            allowDuplicateException: editAllowDup,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to update delegate details.');
      }
      notifyCrudFeedback('success', data.message || 'Delegate allocation updated.');
      setEditingAllocation(null);
      await loadData();
    } catch (err: any) {
      notifyCrudFeedback('error', err?.message || 'Unable to update delegate details.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Replace an UNUSED Scratch Card
  const handleConfirmReplaceCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replacingAllocation?.cardId || !authSession.token) return;
    setIsReplacingCard(true);
    try {
      const res = await fetch(
        `/api/admin/scratch-cards/${encodeURIComponent(replacingAllocation.cardId)}/replace`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSession.token}`,
          },
          body: JSON.stringify({
            reason: replaceReason.trim() || 'Replaced by Administrator',
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to replace unused scratch card.');
      }
      notifyCrudFeedback('success', data.message || 'Replacement scratch card issued.');
      setReplacingAllocation(null);
      setReplaceReason('');
      await loadData();
    } catch (err: any) {
      notifyCrudFeedback('error', err?.message || 'Unable to replace card.');
    } finally {
      setIsReplacingCard(false);
    }
  };

  // Fetch 1-page validation preview for SMS modal
  const runSmsPreview = useCallback(
    async (
      reqItem: TeamLeadScratchCardRequest,
      labelOverride?: string,
      templateOverride?: string,
      onlyFailedFlag?: boolean
    ) => {
      if (!authSession.token) return;
      setIsPreviewingSms(true);
      setSmsDispatchError(null);
      try {
        const res = await fetch(
          `/api/admin/team-lead-scratch-requests/${encodeURIComponent(reqItem.id)}/preview-sms`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authSession.token}`,
            },
            body: JSON.stringify({
              electionDisplayName: (labelOverride ?? smsElectionLabel).trim() || reqItem.electionTitle,
              customTemplate: (templateOverride ?? smsCustomTemplate).trim() || undefined,
              onlyFailed: onlyFailedFlag ?? smsOnlyFailed,
            }),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Failed to validate 1-page SMS limits.');
        }
        setSmsPreview({
          totalRecipients: Number(data.totalRecipients || 0),
          validCount: Number(data.validCount || 0),
          blockedCount: Number(data.blockedCount || 0),
          allValid: Boolean(data.allValid),
          maxUnitsObserved: Number(data.maxUnitsObserved || 0),
          officialLink: String(data.officialLink || smsEnv?.officialLink || 'www.gvox.ng'),
          sampleMessage: String(data.sampleMessage || ''),
          errorMessage: data.errorMessage,
          blockedRecipients: Array.isArray(data.blockedRecipients) ? data.blockedRecipients : [],
        });
      } catch (err: any) {
        setSmsDispatchError(err?.message || 'Unable to preview SMS messages.');
      } finally {
        setIsPreviewingSms(false);
      }
    },
    [authSession.token, smsElectionLabel, smsCustomTemplate, smsOnlyFailed, smsEnv?.officialLink]
  );

  const openSmsModal = (reqItem: TeamLeadScratchCardRequest, onlyFailed: boolean) => {
    const initialLabel = reqItem.electionTitle || 'Election';
    const initialTemplate =
      smsEnv?.defaultTemplate ||
      'G-VOX: Hello {{delegateName}}, your voting card for {{electionName}} is {{cardCode}}. Keep it private. Use your registered phone number and card code to vote.';
    setSmsModalRequest(reqItem);
    setSmsOnlyFailed(onlyFailed);
    setSmsElectionLabel(initialLabel);
    setSmsCustomTemplate(initialTemplate);
    setSmsPreview(null);
    setSmsDispatchError(null);
    void runSmsPreview(reqItem, initialLabel, initialTemplate, onlyFailed);
  };

  const handleConfirmSendSms = async () => {
    if (!smsModalRequest || !authSession.token) return;
    setIsSendingSms(true);
    setSmsDispatchError(null);
    try {
      const endpoint = smsOnlyFailed ? 'retry-sms' : 'send-sms';
      const res = await fetch(
        `/api/admin/team-lead-scratch-requests/${encodeURIComponent(
          smsModalRequest.id
        )}/${endpoint}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSession.token}`,
          },
          body: JSON.stringify({
            electionDisplayName: smsElectionLabel.trim() || smsModalRequest.electionTitle,
            customTemplate: smsCustomTemplate.trim() || undefined,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        if (data.code === 'ONE_PAGE_SMS_LIMIT_EXCEEDED') {
          setSmsPreview((prev) =>
            prev
              ? {
                  ...prev,
                  validCount: Number(data.validCount || 0),
                  blockedCount: Number(data.blockedCount || 0),
                  allValid: false,
                  errorMessage: data.message,
                  blockedRecipients: Array.isArray(data.blockedRecipients)
                    ? data.blockedRecipients
                    : prev.blockedRecipients,
                }
              : prev
          );
        }
        throw new Error(data.message || 'SMS distribution failed.');
      }

      notifyCrudFeedback(
        'success',
        data.message || `Sent ${data.sentCount || 0} individual delegate SMS message(s).`
      );
      setSmsModalRequest(null);
      await loadData();
    } catch (err: any) {
      setSmsDispatchError(err?.message || 'Unable to dispatch SMS notifications.');
    } finally {
      setIsSendingSms(false);
    }
  };

  const handleRefreshDlr = async (requestId: string) => {
    if (!authSession.token) return;
    setIsRefreshingDlr(true);
    try {
      const res = await fetch(
        `/api/admin/team-lead-scratch-requests/${encodeURIComponent(requestId)}/refresh-dlr`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${authSession.token}` },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Unable to refresh delivery status.');
      }
      notifyCrudFeedback(
        'success',
        `Checked ${data.checkedCount || 0} pending log(s), updated ${data.updatedCount || 0}.`
      );
      await loadData();
    } catch (err: any) {
      notifyCrudFeedback('error', err?.message || 'Failed to check delivery reports.');
    } finally {
      setIsRefreshingDlr(false);
    }
  };

  // Admin-Only Print List Fetch
  const handleOpenPrintList = async (reqItem: TeamLeadScratchCardRequest) => {
    if (!authSession.token) return;
    setIsLoadingPrintList(true);
    try {
      const res = await fetch(
        `/api/admin/team-lead-scratch-requests/${encodeURIComponent(reqItem.id)}/print-list`,
        {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${authSession.token}` },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Unable to load printable scratch card list.');
      }
      setPrintListData({
        request: data.request || reqItem,
        items: Array.isArray(data.items) ? data.items : [],
      });
    } catch (err: any) {
      notifyCrudFeedback('error', err?.message || 'Could not load print list.');
    } finally {
      setIsLoadingPrintList(false);
    }
  };

  const handleExportAllocationReportCsv = () => {
    const filename = `gvox-scratch-allocation-report-${new Date().toISOString().slice(0, 10)}.csv`;
    const headers = [
      'Request Ref',
      'Election',
      'Team Lead',
      'Community',
      'Order #',
      'Delegate Name',
      'Registered Phone',
      'Masked Serial',
      'Card Status',
      'SMS Status',
      'SMS Attempts',
      'Last SMS Sent',
      'Delivery Confirmed',
      'SMS Error',
    ];
    const reqLookup = new Map<string, TeamLeadScratchCardRequest>(requests.map((r) => [r.id, r]));
    const rows = allocations.map((a) => {
      const r = reqLookup.get(a.requestId);
      return [
        r?.requestReference || a.requestId,
        r?.electionTitle || '',
        r?.teamLeadName || '',
        r?.community || '',
        a.serialOrder,
        a.delegateName,
        a.normalizedPhone,
        a.maskedSerial || 'GVOX••••••',
        a.cardStatus || 'PENDING_APPROVAL',
        a.smsStatus,
        a.smsAttempts,
        a.lastSmsSentAt || '',
        a.lastSmsDeliveredAt || '',
        a.lastSmsError || '',
      ];
    });
    downloadCsvFile(filename, headers, rows);
  };

  const handleExportAdminPrintListCsv = () => {
    if (!printListData) return;
    const filename = `gvox-admin-cards-${printListData.request.requestReference}.csv`;
    const headers = [
      '#',
      'Delegate Full Name',
      'Registered Phone',
      'G-VOX Scratch Card Code',
      'Card Status',
      'SMS Delivery Status',
    ];
    const rows = printListData.items.map((item) => [
      item.serialOrder,
      item.delegateName,
      item.normalizedPhone,
      item.serialNumber,
      item.cardStatus,
      item.smsStatus,
    ]);
    downloadCsvFile(filename, headers, rows);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {!scratchReqWorkflow.allowTeamLeadScratchCards && (
        <InactiveWorkflowBanner
          votingAuthMode={selectedElectionObj?.votingAuthMode}
          electionTitle={selectedElectionObj?.title}
          processLabel="Team Lead Scratch Card Requests"
        />
      )}

      {/* Explicit Post-Approval SMS Choice Banner */}
      {recentlyApprovedRequest && (
        <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-black text-emerald-950 uppercase tracking-tight">
                SCRATCH CARD APPROVED – READY FOR SMS DISTRIBUTION
              </p>
              <p className="text-xs text-emerald-900 mt-0.5">
                Request <strong className="font-mono">{recentlyApprovedRequest.requestReference}</strong> ({recentlyApprovedRequest.teamLeadName}) is approved and locked against SMS duplication. Choose when to dispatch individual card codes to delegates:
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const target =
                  requests.find((r) => r.id === recentlyApprovedRequest.id) ||
                  recentlyApprovedRequest;
                setRecentlyApprovedRequest(null);
                openSmsModal(target, false);
              }}
              className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>SEND SMS NOW</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRecentlyApprovedRequest(null);
                notifyCrudFeedback(
                  'info',
                  'Request kept in Approved (Pending SMS) state. You may dispatch card SMS codes later.'
                );
              }}
              className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
            >
              SEND SMS LATER
            </button>
          </div>
        </div>
      )}

      {/* Pending Admin Approval Alert Banner */}
      {pendingRequestsCount > 0 && (
        <div className="bg-[#FFF1E6] border border-[#F36B14]/45 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F36B14] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-[#111111]">
                {pendingRequestsCount} Team Lead Scratch Card Request
                {pendingRequestsCount === 1 ? '' : 's'} Pending Super Admin Approval
              </p>
              <p className="text-xs text-[#111111]/75 mt-0.5">
                Bound scratch card serials were automatically generated in a locked state. Review delegate entries and click Approve before distributing card codes via SMS or printing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('PENDING_ADMIN_APPROVAL')}
            className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold shrink-0"
          >
            View Pending Queue ({pendingRequestsCount})
          </button>
        </div>
      )}

      {/* Header Controls Card */}
      <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-extrabold text-[#111111] flex items-center gap-2">
              <Ticket className="w-5 h-5 text-[#F36B14]" />
              <span>Team Lead Scratch Card Requests &amp; Distribution Control</span>
            </h2>
            <p className="text-xs text-[#111111]/70">
              Approve delegate card requests, issue individual SMS card notifications via {smsEnv?.providerDisplayName || 'SMSLive247'} (1-page enforced), monitor delivery, and print official card sheets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {electionOptions.length > 0 && (
              <select
                value={selectedElectionId}
                onChange={(e) => setSelectedElectionId(e.target.value)}
                aria-label="Select election"
                className="bg-white border border-[#F36B14]/30 rounded-xl px-3 py-2 text-xs font-bold text-[#111111] focus:outline-none focus:border-[#F36B14]"
              >
                {electionOptions.map((elec) => {
                  const id = elec.id || elec._id || '';
                  return (
                    <option key={id} value={id}>
                      {elec.title}
                    </option>
                  );
                })}
              </select>
            )}

            <button
              type="button"
              onClick={handleExportAllocationReportCsv}
              disabled={allocations.length === 0}
              className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#F36B14]" />
              <span>Export Report CSV</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPrintSummaryModal(true)}
              className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
            >
              <Printer className="w-3.5 h-3.5 text-[#F36B14]" />
              <span>Print Summary Report</span>
            </button>

            <button
              type="button"
              onClick={() => void loadData()}
              disabled={isLoading}
              className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-2 text-xs font-bold gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Allocation & Distribution Report KPI Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-[#111111]/10">
          <div className="rounded-xl border border-[#111111]/10 bg-[#FFF1E6]/40 p-3">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#111111]/60">
              Cards Generated
            </p>
            <p className="text-xl font-black text-[#111111] tabular-nums mt-0.5">
              {reportSummary.totalGenerated.toLocaleString()}
            </p>
            <p className="text-[10px] text-[#111111]/65 mt-0.5">
              {reportSummary.totalAllocatedToDelegates.toLocaleString()} bound to delegates
            </p>
          </div>

          <div className="rounded-xl border border-[#F36B14]/25 bg-[#FFF1E6] p-3">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
              Pending Approval
            </p>
            <p className="text-xl font-black text-[#C2510A] tabular-nums mt-0.5">
              {reportSummary.pendingRequestsCount}
            </p>
            <p className="text-[10px] text-[#C2510A]/80 mt-0.5">
              {reportSummary.pendingApprovalCardsCount.toLocaleString()} locked cards
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
              Unused / Ready
            </p>
            <p className="text-xl font-black text-emerald-800 tabular-nums mt-0.5">
              {reportSummary.unusedCardsCount.toLocaleString()}
            </p>
            <p className="text-[10px] text-emerald-700/80 mt-0.5">
              {reportSummary.usedCardsCount.toLocaleString()} voted · {reportSummary.revokedCardsCount} revoked
            </p>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700">
              Sent via SMS
            </p>
            <p className="text-xl font-black text-blue-800 tabular-nums mt-0.5">
              {reportSummary.distributedViaSmsCount.toLocaleString()}
            </p>
            <p className="text-[10px] text-blue-700/80 mt-0.5">
              {reportSummary.deliveredSmsCount.toLocaleString()} delivered
            </p>
          </div>

          <div className="rounded-xl border border-red-200 bg-red-50/70 p-3">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-red-700">
              SMS Failed / Pending
            </p>
            <p className="text-xl font-black text-red-700 tabular-nums mt-0.5">
              {reportSummary.failedSmsCount.toLocaleString()}
            </p>
            <p className="text-[10px] text-red-700/80 mt-0.5">
              {reportSummary.pendingDlrSmsCount.toLocaleString()} awaiting DLR
            </p>
          </div>

          <div className="rounded-xl border border-[#111111]/10 bg-white p-3">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#111111]/60">
              SMS Spend Logged
            </p>
            <p className="text-xl font-black text-[#111111] tabular-nums mt-0.5">
              ₦{reportSummary.totalSmsCost.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </p>
            <p className="text-[10px] text-[#111111]/60 mt-0.5">
              {smsEnv?.providerDisplayName || 'SMSLive247'} ({smsEnv?.mode || 'sandbox'})
            </p>
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-[#111111]/10 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#F36B14] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by request ref, Team Lead name, phone, or community..."
            className="w-full bg-white border border-[#111111]/15 rounded-xl pl-9 pr-3 py-2 text-xs text-[#111111] focus:outline-none focus:border-[#F36B14]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'ALL', label: 'All Requests' },
            { id: 'PENDING_ADMIN_APPROVAL', label: 'Pending Approval' },
            { id: 'APPROVED_PENDING_SMS', label: 'Approved (Pending SMS)' },
            { id: 'PARTIALLY_APPROVED', label: 'Partially Approved' },
            { id: 'APPROVED', label: 'Approved' },
            { id: 'SMS_DISTRIBUTION_COMPLETED', label: 'SMS Sent' },
            { id: 'REJECTED', label: 'Rejected' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors border ${
                statusFilter === tab.id
                  ? 'bg-[#F36B14] text-white border-[#F36B14]'
                  : 'bg-[#FFF1E6]/50 text-[#111111] border-[#F36B14]/20 hover:border-[#F36B14]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loadError && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Requests List */}
      {requests.length === 0 ? (
        <div className="bg-white border border-[#111111]/10 rounded-2xl p-10 text-center space-y-2">
          <Ticket className="w-10 h-10 text-[#F36B14]/45 mx-auto" />
          <h3 className="text-sm font-extrabold text-[#111111]">
            No Team Lead Scratch Card Requests Found
          </h3>
          <p className="text-xs text-[#111111]/65 max-w-md mx-auto">
            When authorized Team Leads sign in under Scratch Card + Phone mode and submit delegate allocation lists, their requests will appear here for approval and SMS distribution.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((reqItem) => {
            const st = reqItem.stats;
            const unsentUnused =
              (st?.unusedCards || 0) > 0 &&
              ((st?.smsNotSent || 0) > 0 || (st?.smsFailed || 0) > 0);
            const canDistribute =
              reqItem.status === 'APPROVED' ||
              reqItem.status === 'APPROVED_PENDING_SMS' ||
              reqItem.status === 'PARTIALLY_APPROVED' ||
              reqItem.status === 'SMS_DISTRIBUTION_COMPLETED';

            return (
              <div
                key={reqItem.id}
                className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 shadow-2xs space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-[#C2510A] bg-[#FFF1E6] px-2.5 py-1 rounded-lg border border-[#F36B14]/30">
                        {reqItem.requestReference}
                      </span>
                      <RequestStatusBadge status={reqItem.status} />
                      <span className="text-[11px] font-semibold text-[#111111]/60">
                        Submitted {formatDateTime(reqItem.submittedAt)}
                      </span>
                    </div>

                    <h3 className="text-base font-extrabold text-[#111111]">
                      {reqItem.teamLeadName}{' '}
                      <span className="text-xs font-semibold text-[#111111]/65 font-mono">
                        ({reqItem.teamLeadPhone})
                      </span>
                    </h3>

                    <p className="text-xs text-[#111111]/75 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        <strong>Community/Unit:</strong> {reqItem.community}
                      </span>
                      <span>·</span>
                      <span>
                        <strong>Election:</strong> {reqItem.electionTitle}
                      </span>
                      <span>·</span>
                      <span>
                        <strong>Requested Quantity:</strong>{' '}
                        <span className="font-extrabold text-[#C2510A]">
                          {reqItem.requestedQuantity}
                        </span>{' '}
                        ({reqItem.totalGenerated} generated)
                      </span>
                    </p>

                    {reqItem.status === 'REJECTED' && reqItem.rejectionReason && (
                      <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5 inline-block mt-1">
                        <strong>Rejection Reason:</strong> {reqItem.rejectionReason}
                      </p>
                    )}
                  </div>

                  {/* Quick Metrics */}
                  <div className="grid grid-cols-4 gap-2 shrink-0">
                    <div className="rounded-xl bg-[#FFF1E6]/60 border border-[#F36B14]/20 px-3 py-2 text-center">
                      <p className="text-[10px] font-bold text-[#111111]/60 uppercase">Unused</p>
                      <p className="text-sm font-black text-[#111111] tabular-nums">
                        {st?.unusedCards ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl bg-blue-50 border border-blue-200 px-3 py-2 text-center">
                      <p className="text-[10px] font-bold text-blue-700 uppercase">Voted</p>
                      <p className="text-sm font-black text-blue-800 tabular-nums">
                        {st?.usedCards ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-center">
                      <p className="text-[10px] font-bold text-emerald-700 uppercase">SMS Sent</p>
                      <p className="text-sm font-black text-emerald-800 tabular-nums">
                        {st?.smsSent ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-center">
                      <p className="text-[10px] font-bold text-red-700 uppercase">Failed</p>
                      <p className="text-sm font-black text-red-700 tabular-nums">
                        {st?.smsFailed ?? 0}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#111111]/10">
                  <button
                    type="button"
                    onClick={() => {
                      setDelegateSearch('');
                      setSelectedAllocationIds(new Set());
                      setPartialRejectReason('');
                      setInspectingRequestId(reqItem.id);
                    }}
                    className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>VIEW ALLOCATION DETAILS ({reqItem.requestedQuantity})</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    {reqItem.status === 'PENDING_ADMIN_APPROVAL' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleApproveRequest(reqItem)}
                          disabled={isApproving}
                          className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve Request</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectTargetRequest(reqItem);
                            setRejectReason('');
                          }}
                          className="admin-cmd-btn admin-cmd-btn-surface !border-red-300 !text-red-700 hover:!bg-red-50 px-3.5 py-2 text-xs font-bold gap-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </>
                    )}

                    {canDistribute && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleOpenPrintList(reqItem)}
                          disabled={isLoadingPrintList}
                          className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#F36B14]" />
                          <span>PRINT SCRATCH CARD LIST</span>
                        </button>

                        {(st?.smsFailed || 0) > 0 && (
                          <button
                            type="button"
                            onClick={() => openSmsModal(reqItem, true)}
                            className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-2 text-xs font-bold gap-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Retry Failed ({st?.smsFailed})</span>
                          </button>
                        )}

                        {unsentUnused && (
                          <button
                            type="button"
                            onClick={() => openSmsModal(reqItem, false)}
                            className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold gap-1.5"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>SEND CARD CODES TO DELEGATES</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: VIEW ALLOCATION DETAILS (INSPECT, EDIT, REPLACE, LOGS)      */}
      {/* =================================================================== */}
      {inspectingRequest && (
        <AdminModalFrame
          onClose={() => setInspectingRequestId(null)}
          title={`Allocation Details: ${inspectingRequest.requestReference}`}
          subtitle={`${inspectingRequest.teamLeadName} · ${inspectingRequest.community} · ${inspectingRequest.requestedQuantity} Delegate(s)`}
          icon={<Users className="w-5 h-5" />}
          headerTone="dark"
          defaultSize="2xl"
          bodyClassName="p-5 space-y-5"
          footer={
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex flex-wrap items-center gap-2">
                {inspectingRequest.status === 'PENDING_ADMIN_APPROVAL' && (
                  <>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#111111] mr-2">
                      <input
                        type="checkbox"
                        checked={allowDupOnApprove}
                        onChange={(e) => setAllowDupOnApprove(e.target.checked)}
                      />
                      <span>Allow duplicate phone exception</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleApproveRequest(inspectingRequest)}
                      disabled={isApproving}
                      className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve All &amp; Activate</span>
                    </button>
                    {selectedAllocationIds.size > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleApproveRequest(
                            inspectingRequest,
                            Array.from(selectedAllocationIds)
                          )
                        }
                        disabled={isApproving}
                        className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-2 text-xs font-extrabold gap-1.5"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Approve Selected ({selectedAllocationIds.size})</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRejectTargetRequest(inspectingRequest);
                        setRejectReason('');
                      }}
                      className="admin-cmd-btn admin-cmd-btn-surface !border-red-300 !text-red-700 px-3.5 py-2 text-xs font-bold gap-1.5"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject Request</span>
                    </button>
                  </>
                )}

                {(inspectingRequest.status === 'APPROVED' ||
                  inspectingRequest.status === 'APPROVED_PENDING_SMS' ||
                  inspectingRequest.status === 'PARTIALLY_APPROVED' ||
                  inspectingRequest.status === 'SMS_DISTRIBUTION_COMPLETED') && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleOpenPrintList(inspectingRequest)}
                      className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#F36B14]" />
                      <span>PRINT SCRATCH CARD LIST</span>
                    </button>

                    {(inspectingRequest.stats?.smsPending || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleRefreshDlr(inspectingRequest.id)}
                        disabled={isRefreshingDlr}
                        className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 text-[#F36B14] ${isRefreshingDlr ? 'animate-spin' : ''}`}
                        />
                        <span>Refresh SMS DLR</span>
                      </button>
                    )}

                    {(inspectingRequest.stats?.smsFailed || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => openSmsModal(inspectingRequest, true)}
                        className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-2 text-xs font-bold gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Retry Failed SMS</span>
                      </button>
                    )}

                    {(inspectingRequest.stats?.unusedCards || 0) > 0 &&
                      ((inspectingRequest.stats?.smsNotSent || 0) > 0 ||
                        (inspectingRequest.stats?.smsFailed || 0) > 0) && (
                        <button
                          type="button"
                          onClick={() => openSmsModal(inspectingRequest, false)}
                          className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold gap-1.5"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>SEND CARD CODES TO DELEGATES</span>
                        </button>
                      )}
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setInspectingRequestId(null)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Close
              </button>
            </div>
          }
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#F36B14] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={delegateSearch}
                onChange={(e) => setDelegateSearch(e.target.value)}
                placeholder="Filter delegates by name, phone, or serial mask..."
                className="w-full bg-white border border-[#111111]/15 rounded-xl pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[#F36B14]"
              />
            </div>

            <div className="text-xs text-[#111111]/75 flex items-center gap-3">
              <span>
                Approved by: <strong>{inspectingRequest.approvedBy || 'Pending'}</strong>
              </span>
              <span>·</span>
              <span>
                SMS Cost:{' '}
                <strong>
                  ₦
                  {(inspectingRequest.stats?.totalSmsCost || 0).toLocaleString(undefined, {
                    maximumFractionDigits: 2,
                  })}
                </strong>
              </span>
            </div>
          </div>

          {inspectingRequest.status === 'PENDING_ADMIN_APPROVAL' && (
            <div className="rounded-xl border border-[#F36B14]/25 bg-[#FFF1E6]/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="text-[#111111]/80">
                Select specific delegates to <strong>partially approve</strong> (unselected entries are rejected cleanly), or click <strong>Approve All &amp; Activate</strong>.
              </div>
              {selectedAllocationIds.size > 0 && (
                <input
                  type="text"
                  value={partialRejectReason}
                  onChange={(e) => setPartialRejectReason(e.target.value)}
                  placeholder="Optional rejection note for unselected rows..."
                  className="bg-white border border-[#111111]/15 rounded-lg px-2.5 py-1.5 text-xs sm:w-64 focus:outline-none focus:border-[#F36B14]"
                />
              )}
            </div>
          )}

          {/* Delegate Rows Table */}
          <div className="brand-table-container max-h-[340px] overflow-y-auto">
            <table>
              <thead className="sticky top-0 z-10">
                <tr>
                  {inspectingRequest.status === 'PENDING_ADMIN_APPROVAL' && (
                    <th className="w-9">
                      <input
                        type="checkbox"
                        aria-label="Select all delegates"
                        checked={
                          inspectingAllocations.length > 0 &&
                          inspectingAllocations.every((a) => selectedAllocationIds.has(a.id))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedAllocationIds(new Set(inspectingAllocations.map((a) => a.id)));
                          } else {
                            setSelectedAllocationIds(new Set());
                          }
                        }}
                        className="w-4 h-4 accent-[#F36B14] cursor-pointer"
                      />
                    </th>
                  )}
                  <th>#</th>
                  <th>Delegate Name</th>
                  <th>Bound Phone</th>
                  <th>Card Serial</th>
                  <th>Card Status</th>
                  <th>SMS Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {inspectingAllocations.map((alloc) => {
                  const canEdit =
                    inspectingRequest.status !== 'REJECTED' &&
                    alloc.cardStatus !== 'USED' &&
                    alloc.cardStatus !== 'REVOKED';
                  const canReplace = alloc.cardStatus === 'UNUSED';

                  return (
                    <tr key={alloc.id}>
                      {inspectingRequest.status === 'PENDING_ADMIN_APPROVAL' && (
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedAllocationIds.has(alloc.id)}
                            onChange={() => {
                              setSelectedAllocationIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(alloc.id)) next.delete(alloc.id);
                                else next.add(alloc.id);
                                return next;
                              });
                            }}
                            className="w-4 h-4 accent-[#F36B14] cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="font-mono text-xs font-bold">{alloc.serialOrder}</td>
                      <td>
                        <div className="text-xs font-bold text-[#111111]">
                          {alloc.delegateName}
                        </div>
                        {alloc.editedBy && (
                          <div className="text-[10px] text-[#111111]/55">
                            Edited by {alloc.editedBy}
                          </div>
                        )}
                      </td>
                      <td className="font-mono text-xs">{alloc.normalizedPhone}</td>
                      <td className="font-mono text-xs font-bold text-[#C2510A]">
                        {alloc.maskedSerial || 'GVOX••••••'}
                      </td>
                      <td>
                        <CardStatusPill status={alloc.cardStatus} />
                      </td>
                      <td>
                        <div className="space-y-0.5">
                          <SmsStatusPill status={alloc.smsStatus} />
                          {alloc.lastSmsError && (
                            <p className="text-[10px] text-red-600 max-w-[180px] truncate" title={alloc.lastSmsError}>
                              {alloc.lastSmsError}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAllocation(alloc);
                                setEditFullName(alloc.delegateName);
                                setEditPhone(alloc.normalizedPhone);
                                setEditAllowDup(false);
                              }}
                              title="Edit delegate name or phone"
                              className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-[#F36B14]" />
                            </button>
                          )}
                          {canReplace && (
                            <button
                              type="button"
                              onClick={() => {
                                setReplacingAllocation(alloc);
                                setReplaceReason('');
                              }}
                              title="Revoke unused card and issue fresh replacement"
                              className="admin-cmd-btn admin-cmd-btn-surface px-2 py-1 text-[10px] font-bold text-[#C2510A]"
                            >
                              Replace Card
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

          {/* SMS Delivery Logs Section for this Request */}
          <div className="space-y-2 pt-2 border-t border-[#111111]/10">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#111111] flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-[#F36B14]" />
              <span>SMS Dispatch &amp; Delivery Log ({inspectingLogs.length})</span>
            </h4>
            {inspectingLogs.length === 0 ? (
              <p className="text-xs text-[#111111]/60 bg-[#FFF1E6]/40 border border-[#F36B14]/15 rounded-xl p-3">
                No SMS messages have been dispatched yet for this request. Approve the request and click &ldquo;SEND CARD CODES TO DELEGATES&rdquo; when ready.
              </p>
            ) : (
              <div className="brand-table-container max-h-[200px] overflow-y-auto">
                <table>
                  <thead>
                    <tr>
                      <th>Recipient</th>
                      <th>Phone</th>
                      <th>Provider ID</th>
                      <th>Delivery</th>
                      <th>Attempts</th>
                      <th>Sent At</th>
                      <th>Error / Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inspectingLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="text-xs font-bold">{log.recipientName}</td>
                        <td className="font-mono text-xs">{log.recipientPhone}</td>
                        <td className="font-mono text-[11px] text-[#111111]/70">
                          {log.providerMessageId || '—'}
                        </td>
                        <td>
                          <SmsStatusPill status={log.deliveryStatus} />
                        </td>
                        <td className="font-mono text-xs">{log.retryHistory?.length || 1}</td>
                        <td className="text-[11px]">{formatDateTime(log.sentAt)}</td>
                        <td className="text-[11px] text-red-600 max-w-[200px] truncate">
                          {log.errorDescription || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </AdminModalFrame>
      )}

      {/* =================================================================== */}
      {/* MODAL: REJECT REQUEST (MANDATORY REASON)                            */}
      {/* =================================================================== */}
      {rejectTargetRequest && (
        <AdminModalFrame
          onClose={() => !isRejecting && setRejectTargetRequest(null)}
          closeDisabled={isRejecting}
          title="Reject Team Lead Scratch Card Request"
          subtitle={`${rejectTargetRequest.requestReference} · ${rejectTargetRequest.teamLeadName}`}
          icon={<XCircle className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="md"
          bodyClassName="p-5"
        >
          <form onSubmit={(e) => void handleConfirmReject(e)} className="space-y-4 text-xs">
            <p className="text-[#111111]/80 leading-relaxed">
              Rejecting this request will permanently mark all{' '}
              <strong>{rejectTargetRequest.requestedQuantity}</strong> generated scratch card(s) as{' '}
              <strong className="text-red-700">REVOKED</strong> and inform the Team Lead of the reason.
            </p>
            <div className="space-y-1.5">
              <label className="font-extrabold text-[#111111] uppercase tracking-wider block">
                Mandatory Rejection Reason *
              </label>
              <textarea
                rows={3}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain why this delegate allocation request was rejected..."
                className="w-full bg-white border border-[#F36B14]/30 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#F36B14]"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#111111]/10">
              <button
                type="button"
                onClick={() => setRejectTargetRequest(null)}
                disabled={isRejecting}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isRejecting || rejectReason.trim().length < 3}
                className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold gap-1.5"
              >
                {isRejecting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                <span>Confirm Rejection</span>
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* =================================================================== */}
      {/* MODAL: EDIT DELEGATE DETAILS                                        */}
      {/* =================================================================== */}
      {editingAllocation && (
        <AdminModalFrame
          onClose={() => !isSavingEdit && setEditingAllocation(null)}
          closeDisabled={isSavingEdit}
          title={`Edit Delegate Entry #${editingAllocation.serialOrder}`}
          subtitle="Update bound delegate name or registered mobile number"
          icon={<Edit3 className="w-5 h-5" />}
          headerTone="dark"
          defaultSize="md"
          bodyClassName="p-5"
        >
          <form onSubmit={(e) => void handleSaveEditDelegate(e)} className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <label className="font-extrabold text-[#111111] uppercase tracking-wider block">
                Delegate Full Name *
              </label>
              <input
                type="text"
                required
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                className="w-full bg-white border border-[#F36B14]/30 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#F36B14]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-extrabold text-[#111111] uppercase tracking-wider block">
                Registered Phone Number *
              </label>
              <input
                type="text"
                required
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="w-full bg-white border border-[#F36B14]/30 rounded-xl px-3.5 py-2.5 text-xs font-mono focus:outline-none focus:border-[#F36B14]"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#111111]">
              <input
                type="checkbox"
                checked={editAllowDup}
                onChange={(e) => setEditAllowDup(e.target.checked)}
              />
              <span>Override election duplicate-phone check for this update</span>
            </label>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#111111]/10">
              <button
                type="button"
                onClick={() => setEditingAllocation(null)}
                disabled={isSavingEdit}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold"
              >
                {isSavingEdit ? 'Saving...' : 'Save Delegate Update'}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* =================================================================== */}
      {/* MODAL: REPLACE UNUSED SCRATCH CARD                                  */}
      {/* =================================================================== */}
      {replacingAllocation && (
        <AdminModalFrame
          onClose={() => !isReplacingCard && setReplacingAllocation(null)}
          closeDisabled={isReplacingCard}
          title="Replace Unused Scratch Card"
          subtitle={`${replacingAllocation.delegateName} (${replacingAllocation.normalizedPhone})`}
          icon={<RotateCcw className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="md"
          bodyClassName="p-5"
        >
          <form onSubmit={(e) => void handleConfirmReplaceCard(e)} className="space-y-4 text-xs">
            <p className="text-[#111111]/80 leading-relaxed">
              This will permanently revoke <strong className="font-mono text-[#C2510A]">{replacingAllocation.maskedSerial}</strong> and bind a brand-new unique G-VOX scratch card to <strong>{replacingAllocation.delegateName}</strong>.
            </p>
            <div className="space-y-1.5">
              <label className="font-extrabold text-[#111111] uppercase tracking-wider block">
                Replacement Reason
              </label>
              <input
                type="text"
                value={replaceReason}
                onChange={(e) => setReplaceReason(e.target.value)}
                placeholder="e.g. Suspected code exposure or delegate phone update"
                className="w-full bg-white border border-[#F36B14]/30 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#F36B14]"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#111111]/10">
              <button
                type="button"
                onClick={() => setReplacingAllocation(null)}
                disabled={isReplacingCard}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isReplacingCard}
                className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold"
              >
                {isReplacingCard ? 'Issuing Replacement...' : 'Revoke & Issue Replacement'}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* =================================================================== */}
      {/* MODAL: SEND CARD CODES VIA SMS (1-PAGE VALIDATED + OFFICIAL LINK)   */}
      {/* =================================================================== */}
      {smsModalRequest && (
        <AdminModalFrame
          onClose={() => !isSendingSms && setSmsModalRequest(null)}
          closeDisabled={isSendingSms}
          title={
            smsOnlyFailed
              ? 'Retry Failed Delegate Scratch Card SMS'
              : 'Send Scratch Card Codes via Bulk SMS'
          }
          subtitle={`${smsModalRequest.requestReference} · ${smsModalRequest.teamLeadName} (${smsEnv?.providerDisplayName || 'SMSLive247'})`}
          icon={<Send className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="xl"
          bodyClassName="p-5 space-y-4"
          footer={
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <button
                type="button"
                onClick={() => void runSmsPreview(smsModalRequest)}
                disabled={isPreviewingSms || isSendingSms}
                className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#F36B14] ${isPreviewingSms ? 'animate-spin' : ''}`} />
                <span>Re-Validate 1-Page Length</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSmsModalRequest(null)}
                  disabled={isSendingSms}
                  className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmSendSms()}
                  disabled={
                    isSendingSms ||
                    isPreviewingSms ||
                    !smsPreview ||
                    smsPreview.totalRecipients === 0 ||
                    smsPreview.blockedCount > 0
                  }
                  className="admin-cmd-btn admin-cmd-btn-primary px-5 py-2 text-xs font-extrabold gap-1.5"
                >
                  {isSendingSms ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Sending Individual SMS...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        Send Card Codes ({smsPreview?.validCount ?? 0} Delegate
                        {smsPreview?.validCount === 1 ? '' : 's'})
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <label className="font-extrabold text-[#111111] uppercase tracking-wider block">
                Short Election Label for SMS ({'{{electionName}}'})
              </label>
              <input
                type="text"
                value={smsElectionLabel}
                onChange={(e) => setSmsElectionLabel(e.target.value)}
                placeholder="e.g. G-VOX 2026"
                className="w-full bg-white border border-[#F36B14]/30 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-[#F36B14]"
              />
              <p className="text-[11px] text-[#111111]/65">
                Shorten the election label if long titles cause personalized SMS messages to exceed 160 GSM-7 characters.
              </p>
            </div>

            <div className="rounded-xl bg-[#FFF1E6]/70 border border-[#F36B14]/25 p-3 space-y-1">
              <p className="font-extrabold text-[#C2510A] flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5" />
                <span>SMSLive247 &amp; 1-Page Policy</span>
              </p>
              <p className="text-[11px] text-[#111111]/80">
                Sender ID: <strong className="font-mono">{smsEnv?.senderId || 'G-VOX'}</strong> · Appended Link:{' '}
                <strong className="font-mono text-[#C2510A]">{smsEnv?.officialLink || 'www.gvox.ng'}</strong>
              </p>
              <p className="text-[11px] text-[#111111]/70">
                Each delegate receives only their single bound scratch card code individually. Messages exceeding 1 page are strictly blocked without truncation.
              </p>
            </div>
          </div>

          <div className="space-y-1.5 text-xs">
            <label className="font-extrabold text-[#111111] uppercase tracking-wider block">
              Message Template (Supports {'{{delegateName}}'}, {'{{electionName}}'}, {'{{cardCode}}'})
            </label>
            <textarea
              rows={2}
              value={smsCustomTemplate}
              onChange={(e) => setSmsCustomTemplate(e.target.value)}
              className="w-full bg-white border border-[#F36B14]/30 rounded-xl px-3.5 py-2 text-xs font-mono focus:outline-none focus:border-[#F36B14]"
            />
          </div>

          {smsPreview && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl border border-[#111111]/10 bg-white p-2.5">
                  <p className="text-[10px] font-bold uppercase text-[#111111]/60">Eligible</p>
                  <p className="text-base font-black text-[#111111] tabular-nums">
                    {smsPreview.totalRecipients}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
                  <p className="text-[10px] font-bold uppercase text-emerald-700">1-Page Valid</p>
                  <p className="text-base font-black text-emerald-800 tabular-nums">
                    {smsPreview.validCount}
                  </p>
                </div>
                <div className="rounded-xl border border-red-200 bg-red-50/70 p-2.5">
                  <p className="text-[10px] font-bold uppercase text-red-700">Blocked (&gt;1 Page)</p>
                  <p className="text-base font-black text-red-700 tabular-nums">
                    {smsPreview.blockedCount}
                  </p>
                </div>
                <div className="rounded-xl border border-[#F36B14]/25 bg-[#FFF1E6]/50 p-2.5">
                  <p className="text-[10px] font-bold uppercase text-[#C2510A]">Max Length</p>
                  <p className="text-base font-black text-[#111111] tabular-nums">
                    {smsPreview.maxUnitsObserved} / 160
                  </p>
                </div>
              </div>

              {smsPreview.sampleMessage && (
                <div className="rounded-xl border border-[#111111]/15 bg-[#FFF1E6]/35 p-3 text-xs space-y-1">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                    Masked Sample Output (Card code decrypted only during send)
                  </p>
                  <p className="font-mono text-xs text-[#111111] break-words">
                    {smsPreview.sampleMessage}
                  </p>
                </div>
              )}

              {smsPreview.blockedCount > 0 && (
                <div className="rounded-xl border border-red-300 bg-red-50 p-3.5 space-y-2 text-xs">
                  <p className="font-extrabold text-red-700 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      {smsPreview.errorMessage ||
                        'Message exceeds the one-page SMS limit. Please shorten the message before sending.'}
                    </span>
                  </p>
                  <div className="max-h-36 overflow-y-auto bg-white rounded-lg border border-red-200 p-2 space-y-1">
                    {smsPreview.blockedRecipients.map((b) => (
                      <div
                        key={b.serialOrder}
                        className="flex items-center justify-between text-[11px] font-mono text-red-700"
                      >
                        <span>
                          #{b.serialOrder} {b.delegateName} ({b.phone})
                        </span>
                        <span>
                          {b.lengthUnits} / {b.maxUnits} ({b.encoding}, {b.segments} pgs)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {smsDispatchError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">
              {smsDispatchError}
            </div>
          )}
        </AdminModalFrame>
      )}

      {/* =================================================================== */}
      {/* MODAL: ADMIN-ONLY PRINTABLE SCRATCH CARD LIST                       */}
      {/* =================================================================== */}
      {printListData && (
        <AdminModalFrame
          onClose={() => setPrintListData(null)}
          title={`Printable Delegate Scratch Card List · ${printListData.request.requestReference}`}
          subtitle={`${printListData.request.teamLeadName} (${printListData.request.community}) · ${printListData.items.length} Delegate Cards`}
          icon={<Printer className="w-5 h-5" />}
          headerTone="dark"
          defaultSize="2xl"
          bodyClassName="p-5 space-y-4"
          footer={
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportAdminPrintListCsv}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => void printGvoxDocumentElement('admin-scratch-card-print-sheet')}
                  className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Official Sheet</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPrintListData(null)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Close
              </button>
            </div>
          }
        >
          <div className="p-3 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/35 text-xs text-[#111111] flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
            <div>
              <strong className="font-extrabold text-[#C2510A] block">
                Confidential Administrator Printout Only
              </strong>
              Serial numbers printed below remain permanently restricted from Team Lead accounts. Distribute securely via SMS or sealed physical slips only.
            </div>
          </div>

          <div
            id="admin-scratch-card-print-sheet"
            className="bg-white border border-[#111111]/15 rounded-xl p-5 space-y-4 max-h-[430px] overflow-y-auto"
          >
            <div className="border-b-2 border-[#F36B14] pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#C2510A]">
                  G-VOX Official Administrator Card Allocation Register
                </p>
                <h3 className="text-base font-black text-[#111111]">
                  {printListData.request.electionTitle}
                </h3>
                <p className="text-xs text-[#111111]/75">
                  Request: {printListData.request.requestReference} · Team Lead:{' '}
                  {printListData.request.teamLeadName} ({printListData.request.community})
                </p>
              </div>
              <div className="text-xs font-mono text-[#111111]/75">
                Total Cards: <strong>{printListData.items.length}</strong>
              </div>
            </div>

            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Delegate Full Name</th>
                  <th>Registered Phone</th>
                  <th>Scratch Card Code</th>
                  <th>Card Status</th>
                  <th>SMS Status</th>
                </tr>
              </thead>
              <tbody>
                {printListData.items.map((item) => (
                  <tr key={item.allocationId}>
                    <td className="font-mono font-bold">{item.serialOrder}</td>
                    <td className="font-bold">{item.delegateName}</td>
                    <td className="font-mono">{item.normalizedPhone}</td>
                    <td className="font-mono font-black tracking-wider text-[#C2510A]">
                      {item.serialNumber}
                    </td>
                    <td>{item.cardStatus}</td>
                    <td className="uppercase">{item.smsStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AdminModalFrame>
      )}

      {/* =================================================================== */}
      {/* MODAL: PRINTABLE ALLOCATION & DISTRIBUTION SUMMARY REPORT           */}
      {/* =================================================================== */}
      {showPrintSummaryModal && (
        <AdminModalFrame
          onClose={() => setShowPrintSummaryModal(false)}
          title="Scratch Card Allocation & Distribution Report"
          subtitle="Executive Election Audit Summary"
          icon={<FileSpreadsheet className="w-5 h-5" />}
          headerTone="dark"
          defaultSize="xl"
          bodyClassName="p-5 space-y-4"
          footer={
            <div className="flex items-center justify-between w-full">
              <button
                type="button"
                onClick={() => void printGvoxDocumentElement('admin-allocation-report-print-sheet')}
                className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Report</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPrintSummaryModal(false)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Close
              </button>
            </div>
          }
        >
          <div
            id="admin-allocation-report-print-sheet"
            className="bg-white border border-[#111111]/15 rounded-xl p-5 space-y-4 text-xs"
          >
            <div className="border-b-2 border-[#F36B14] pb-3">
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#C2510A]">
                G-VOX Scratch Card Allocation &amp; SMS Distribution Summary
              </p>
              <h3 className="text-base font-black text-[#111111]">
                {electionOptions.find((e) => (e.id || e._id) === selectedElectionId)?.title ||
                  election?.title ||
                  'Election'}
              </h3>
              <p className="text-[11px] text-[#111111]/70">
                Generated on {formatWat12hDateTime(new Date().toISOString())}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="border border-[#111111]/15 rounded-lg p-3">
                <span className="text-[#111111]/65 block">Total Scratch Cards Generated</span>
                <strong className="text-lg">{reportSummary.totalGenerated}</strong>
              </div>
              <div className="border border-[#111111]/15 rounded-lg p-3">
                <span className="text-[#111111]/65 block">Allocated to Delegates</span>
                <strong className="text-lg">{reportSummary.totalAllocatedToDelegates}</strong>
              </div>
              <div className="border border-[#111111]/15 rounded-lg p-3">
                <span className="text-[#111111]/65 block">Approved Allocations</span>
                <strong className="text-lg">{reportSummary.approvedAllocations}</strong>
              </div>
              <div className="border border-[#111111]/15 rounded-lg p-3">
                <span className="text-[#111111]/65 block">Distributed via SMS</span>
                <strong className="text-lg">{reportSummary.distributedViaSmsCount}</strong>
              </div>
              <div className="border border-[#111111]/15 rounded-lg p-3">
                <span className="text-[#111111]/65 block">Confirmed Delivered / Failed</span>
                <strong className="text-lg">
                  {reportSummary.deliveredSmsCount} / {reportSummary.failedSmsCount}
                </strong>
              </div>
              <div className="border border-[#111111]/15 rounded-lg p-3">
                <span className="text-[#111111]/65 block">Unused / Used / Revoked</span>
                <strong className="text-lg">
                  {reportSummary.unusedCardsCount} / {reportSummary.usedCardsCount} /{' '}
                  {reportSummary.revokedCardsCount}
                </strong>
              </div>
            </div>

            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th>Request Ref</th>
                  <th>Team Lead</th>
                  <th>Community</th>
                  <th>Qty</th>
                  <th>Status</th>
                  <th>SMS Sent</th>
                  <th>Delivered</th>
                  <th>Failed</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="font-mono font-bold">{r.requestReference}</td>
                    <td>{r.teamLeadName}</td>
                    <td>{r.community}</td>
                    <td className="font-mono">{r.requestedQuantity}</td>
                    <td>{r.status}</td>
                    <td className="font-mono">{r.stats?.smsSent ?? 0}</td>
                    <td className="font-mono">{r.stats?.smsDelivered ?? 0}</td>
                    <td className="font-mono">{r.stats?.smsFailed ?? 0}</td>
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
