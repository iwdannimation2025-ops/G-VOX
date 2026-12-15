import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ticket,
  Users,
  CheckCircle2,
  XCircle,
  Send,
  Upload,
  Download,
  ClipboardPaste,
  Search,
  RefreshCw,
  AlertTriangle,
  Eye,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Lock,
  ArrowRight,
  FileSpreadsheet,
} from 'lucide-react';
import {
  DelegateScratchCardAllocation,
  ElectoralTeamLead,
  TeamLeadScratchCardRequest,
} from '../../types';
import { formatNigerianPhone, isValidNigerianPhone } from '../../utils/phoneUtils';
import { AdminModalFrame } from '../admin/AdminModalFrame';
import { formatWat12hDateTime } from '../../utils/watTime';

interface TeamLeadScratchCardWorkspaceProps {
  token: string;
  teamLead: ElectoralTeamLead;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface EditableScratchDelegateRow {
  serialOrder: number;
  fullName: string;
  phone: string;
  validationStatus?: 'valid' | 'invalid' | 'duplicate_in_list' | 'duplicate_in_election';
  validationMessage?: string;
}

interface ScratchValidationReport {
  totalSubmitted: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  rows: Array<{
    serialOrder: number;
    fullName: string;
    phone: string;
    normalizedPhone: string;
    validationStatus: EditableScratchDelegateRow['validationStatus'];
    validationMessage: string;
  }>;
}

const ROWS_PER_PAGE = 50;

export const TeamLeadScratchCardWorkspace: React.FC<TeamLeadScratchCardWorkspaceProps> = ({
  token,
  teamLead,
  onNotify,
}) => {
  const [loading, setLoading] = useState(false);
  const [electionInfo, setElectionInfo] = useState<{
    id: string;
    title: string;
    votingAuthMode: string;
  } | null>(null);
  const [requests, setRequests] = useState<TeamLeadScratchCardRequest[]>([]);
  const [allocations, setAllocations] = useState<DelegateScratchCardAllocation[]>([]);
  const [maxLimit, setMaxLimit] = useState<number>(5000);

  // Request Builder State
  const [quantityInput, setQuantityInput] = useState<string>('10');
  const [activeQuantity, setActiveQuantity] = useState<number>(0);
  const [rows, setRows] = useState<EditableScratchDelegateRow[]>([]);
  const [rowSearch, setRowSearch] = useState('');
  const [showFlaggedOnly, setShowFlaggedOnly] = useState(false);
  const [formPage, setFormPage] = useState(1);

  // Bulk Paste & File Import State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState('');

  // Validation & Submit State
  const [validating, setValidating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [validationReport, setValidationReport] = useState<ScratchValidationReport | null>(null);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [lastSubmittedReq, setLastSubmittedReq] = useState<TeamLeadScratchCardRequest | null>(null);

  // View Delegates Modal (Strictly confidential: NO card codes shown)
  const [inspectingRequest, setInspectingRequest] = useState<TeamLeadScratchCardRequest | null>(null);

  const fetchScratchRequests = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch('/api/team-lead-portal/scratch-card-requests', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setElectionInfo(data.election || null);
        setRequests(Array.isArray(data.requests) ? data.requests : []);
        setAllocations(Array.isArray(data.allocations) ? data.allocations : []);
        if (data.limits?.maxDelegatesPerSubmission) {
          setMaxLimit(Number(data.limits.maxDelegatesPerSubmission));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchScratchRequests();
  }, [fetchScratchRequests]);

  useEffect(() => {
    const onSse = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (
        detail?.type === 'team_lead_scratch_request_created' ||
        detail?.type === 'team_lead_scratch_request_updated'
      ) {
        void fetchScratchRequests();
      }
    };
    window.addEventListener('gvox_scratch_cards_sse', onSse);
    return () => window.removeEventListener('gvox_scratch_cards_sse', onSse);
  }, [fetchScratchRequests]);

  const handleContinueQuantity = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.floor(Number(quantityInput));
    if (!Number.isFinite(qty) || qty < 1) {
      onNotify('error', 'Enter a valid number of delegates (minimum 1).');
      return;
    }
    if (qty > maxLimit) {
      onNotify('error', `Maximum allowed delegates per request is ${maxLimit.toLocaleString()}.`);
      return;
    }

    const generatedRows: EditableScratchDelegateRow[] = Array.from({ length: qty }, (_, idx) => {
      const existing = rows[idx];
      return {
        serialOrder: idx + 1,
        fullName: existing?.fullName || '',
        phone: existing?.phone || '',
      };
    });
    setActiveQuantity(qty);
    setRows(generatedRows);
    setFormPage(1);
    setShowFlaggedOnly(false);
    setRowSearch('');
    setLastSubmittedReq(null);
    onNotify('success', `Prepared ${qty.toLocaleString()} delegate entry slot(s) for scratch card allocation.`);
  };

  const handleUpdateRow = (serialOrder: number, field: 'fullName' | 'phone', value: string) => {
    setRows((prev) =>
      prev.map((r) =>
        r.serialOrder === serialOrder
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

  const parseDelimitedLines = (text: string): Array<{ fullName: string; phone: string }> => {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const results: Array<{ fullName: string; phone: string }> = [];

    lines.forEach((line, idx) => {
      const rawCells = line.includes('\t')
        ? line.split('\t')
        : line.includes(';')
        ? line.split(';')
        : line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
      const cells = rawCells.map((c) => c.trim().replace(/^"|"$/g, '').trim());

      if (
        idx === 0 &&
        cells.some((c) => /full\s*name|delegate\s*name|mobile|phone/i.test(c))
      ) {
        return;
      }

      if (cells.length >= 3 && /^\d+$/.test(cells[0])) {
        results.push({ fullName: cells[1] || '', phone: cells[2] || '' });
      } else if (cells.length >= 2) {
        results.push({ fullName: cells[0] || '', phone: cells[1] || '' });
      }
    });
    return results;
  };

  const applyImportedPairs = (pairs: Array<{ fullName: string; phone: string }>, sourceLabel: string) => {
    if (pairs.length === 0) {
      onNotify('error', `No valid delegate entries found in ${sourceLabel}.`);
      return;
    }

    const targetLen = activeQuantity > 0 ? activeQuantity : Math.min(pairs.length, maxLimit);
    if (activeQuantity > 0 && pairs.length > activeQuantity) {
      onNotify(
        'info',
        `${pairs.length} rows detected; applied the first ${activeQuantity} to match your requested card quantity.`
      );
    }

    const nextRows: EditableScratchDelegateRow[] = Array.from({ length: targetLen }, (_, idx) => {
      const imp = pairs[idx];
      const prev = rows[idx];
      return {
        serialOrder: idx + 1,
        fullName: imp ? imp.fullName : prev?.fullName || '',
        phone: imp ? imp.phone : prev?.phone || '',
      };
    });

    if (activeQuantity === 0) {
      setActiveQuantity(targetLen);
      setQuantityInput(String(targetLen));
    }
    setRows(nextRows);
    setFormPage(1);
    setShowFlaggedOnly(false);
    onNotify('success', `Imported ${Math.min(pairs.length, targetLen)} delegate record(s) from ${sourceLabel}.`);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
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
          onNotify('error', 'Unable to parse spreadsheet XML. Please export as CSV UTF-8.');
        }
      } else {
        const pairs = parseDelimitedLines(content);
        applyImportedPairs(pairs, file.name);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadCsvTemplate = () => {
    const count = activeQuantity > 0 ? Math.min(activeQuantity, 250) : 20;
    const lines = ['Delegate,Full name,Phone number'];
    for (let i = 1; i <= count; i++) {
      lines.push(`${i},,`);
    }
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gvox-scratch-delegates-template-${count}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleValidateAndReview = async () => {
    if (!token || rows.length === 0) return;
    setValidating(true);
    try {
      const res = await fetch('/api/team-lead-portal/scratch-card-requests/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ delegates: rows }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.report) {
        onNotify('error', data.message || 'Unable to validate delegate list.');
        return;
      }
      const report: ScratchValidationReport = data.report;
      setValidationReport(report);
      setRows(
        report.rows.map((r) => ({
          serialOrder: r.serialOrder,
          fullName: r.fullName,
          phone: r.normalizedPhone || r.phone,
          validationStatus: r.validationStatus,
          validationMessage: r.validationMessage,
        }))
      );
      setShowReviewModal(true);
    } finally {
      setValidating(false);
    }
  };

  const handleSubmitScratchRequest = async () => {
    if (!token || rows.length === 0) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/team-lead-portal/scratch-card-requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          quantity: activeQuantity || rows.length,
          delegates: rows.map((r) => ({
            fullName: r.fullName,
            phone: r.phone,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        if (data.report) setValidationReport(data.report);
        onNotify('error', data.message || 'Failed to submit scratch card request.');
        return;
      }

      setShowReviewModal(false);
      setLastSubmittedReq(data.request || null);
      setRows([]);
      setActiveQuantity(0);
      setValidationReport(null);
      onNotify(
        'success',
        data.message || 'Scratch card request submitted for Administrator approval.'
      );
      await fetchScratchRequests();
    } finally {
      setSubmitting(false);
    }
  };

  const filteredRows = useMemo(() => {
    const q = rowSearch.trim().toLowerCase();
    return rows.filter((r) => {
      if (showFlaggedOnly && (!r.validationStatus || r.validationStatus === 'valid')) return false;
      if (!q) return true;
      return (
        r.fullName.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        String(r.serialOrder).includes(q)
      );
    });
  }, [rows, rowSearch, showFlaggedOnly]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / ROWS_PER_PAGE));
  const pagedRows = useMemo(() => {
    const safe = Math.min(formPage, totalPages);
    const start = (safe - 1) * ROWS_PER_PAGE;
    return filteredRows.slice(start, start + ROWS_PER_PAGE);
  }, [filteredRows, formPage, totalPages]);

  const flaggedCount = useMemo(
    () => rows.filter((r) => r.validationStatus && r.validationStatus !== 'valid').length,
    [rows]
  );

  const summaryStats = useMemo(() => {
    const totalDelegates = requests.reduce((sum, r) => sum + Number(r.requestedQuantity || 0), 0);
    const totalCards = requests.reduce((sum, r) => sum + Number(r.totalGenerated || 0), 0);
    const pending = requests.filter((r) => r.status === 'PENDING_ADMIN_APPROVAL').length;
    const approved = requests.filter(
      (r) => r.status === 'APPROVED' || r.status === 'SMS_DISTRIBUTION_COMPLETED'
    ).length;
    const smsSent = requests.reduce((sum, r) => sum + Number(r.stats?.smsSent || 0), 0);
    const smsDelivered = requests.reduce((sum, r) => sum + Number(r.stats?.smsDelivered || 0), 0);
    return { totalDelegates, totalCards, pending, approved, smsSent, smsDelivered };
  }, [requests]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* KPI Summary (Strictly Confidental: NO card serial codes shown to Team Lead) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Requests', value: requests.length },
          { label: 'Total Delegates', value: summaryStats.totalDelegates },
          { label: 'Cards Generated', value: summaryStats.totalCards },
          { label: 'Pending Approval', value: summaryStats.pending },
          { label: 'Approved Batches', value: summaryStats.approved },
          { label: 'SMS Delivered', value: summaryStats.smsDelivered },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white border border-[#F36B14]/20 rounded-2xl p-4 shadow-2xs"
          >
            <p className="text-[11px] font-bold text-[#111111]/70 truncate">{kpi.label}</p>
            <p className="text-xl sm:text-2xl font-mono font-black text-[#111111] tabular-nums mt-1">
              {kpi.value.toLocaleString()}
            </p>
          </div>
        ))}
      </div>

      {/* Submission Confirmation Notice (Zero card codes exposed) */}
      {lastSubmittedReq && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-extrabold text-emerald-950">
                Scratch Card Request Submitted for Administrator Approval
              </h3>
              <p className="text-xs text-emerald-900">
                Reference:{' '}
                <strong className="font-mono select-all">{lastSubmittedReq.requestReference}</strong>{' '}
                · Delegates Registered: <strong>{lastSubmittedReq.requestedQuantity}</strong> · Cards Generated:{' '}
                <strong>{lastSubmittedReq.totalGenerated}</strong> · Status:{' '}
                <strong>PENDING ADMIN APPROVAL</strong>
              </p>
              <p className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Security Policy: Generated card serial codes remain strictly confidential and will be distributed directly to each delegate by the Administrator after approval.
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastSubmittedReq(null)}
            className="text-xs font-bold text-emerald-900 underline cursor-pointer self-start sm:self-center"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* STEP 1: TEAM LEAD SCRATCH CARD REQUEST FORM */}
      <div className="bg-white border border-[#F36B14]/25 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F36B14]/15 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/30 text-[#F36B14] flex items-center justify-center shrink-0">
              <Ticket className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#111111] uppercase tracking-tight">
                SUBMIT DELEGATES FOR SCRATCH CARD GENERATION
              </h2>
              <p className="text-xs text-[#111111]/70">
                Register delegates for phone-linked scratch card voting. Each approved delegate receives one unique G-VOX card directly via SMS after Administrator approval.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void fetchScratchRequests()}
            className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#F36B14] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Status</span>
          </button>
        </div>

        <form onSubmit={handleContinueQuantity} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div className="space-y-1">
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#111111]/70">
              Election Name
            </label>
            <input
              type="text"
              readOnly
              value={electionInfo?.title || teamLead.electionTitle || teamLead.electionId}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/12 bg-[#F8F8F8] text-xs font-bold text-[#111111]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#111111]/70">
              Team Lead Name
            </label>
            <input
              type="text"
              readOnly
              value={teamLead.fullName || teamLead.name || ''}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/12 bg-[#F8F8F8] text-xs font-bold text-[#111111]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#111111]/70">
              Team Lead Identification
            </label>
            <input
              type="text"
              readOnly
              value={`${teamLead.normalizedPhone || teamLead.phone} · ${teamLead.community || 'Community Lead'}`}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/12 bg-[#F8F8F8] text-xs font-mono font-bold text-[#111111]"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="tl-scratch-qty"
              className="block text-[11px] font-extrabold uppercase tracking-wider text-[#111111]"
            >
              Total Delegates to Register *
            </label>
            <div className="flex items-center gap-2">
              <input
                id="tl-scratch-qty"
                type="number"
                min={1}
                max={maxLimit}
                required
                value={quantityInput}
                onChange={(e) => setQuantityInput(e.target.value)}
                placeholder="e.g. 50"
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-[#F36B14]/40 text-sm font-mono font-black focus:outline-none focus:border-[#F36B14]"
              />
              <button
                type="submit"
                id="btn-tl-scratch-continue"
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2.5 text-xs font-extrabold gap-1.5 shrink-0"
              >
                <span>CONTINUE</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </form>

        {/* STEP 2: EXACT N DELEGATE REGISTRATION ROWS */}
        {rows.length > 0 && (
          <div className="pt-4 border-t border-[#F36B14]/15 space-y-4">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#111111]">
                  Delegate Registration Table ({rows.length.toLocaleString()} Delegates · 1 Card Per Delegate)
                </h3>
                <p className="text-xs text-[#111111]/70">
                  Enter each delegate&apos;s full name and Nigerian mobile phone number (080XXXXXXXX / +234...) or import CSV/Excel.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCsvTemplate}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>CSV Template</span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt,.tsv,.xls"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Import CSV/Excel</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowPasteModal(true)}
                  className="admin-cmd-btn admin-cmd-btn-soft px-3 py-2 text-xs font-bold gap-1.5"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Bulk Paste</span>
                </button>
              </div>
            </div>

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
                  placeholder="Search delegate rows by #, full name, or phone..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#111111]/15 text-xs focus:outline-none focus:border-[#F36B14]"
                />
              </div>

              <div className="flex items-center gap-2">
                {flaggedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowFlaggedOnly((p) => !p);
                      setFormPage(1);
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      showFlaggedOnly
                        ? 'bg-red-600 text-white border-red-700'
                        : 'bg-red-50 text-red-800 border-red-200'
                    }`}
                  >
                    {showFlaggedOnly ? 'Showing Flagged Only' : `Show Flagged (${flaggedCount})`}
                  </button>
                )}
                <span className="text-xs font-mono text-[#111111]/70">
                  Page {formPage} / {totalPages}
                </span>
              </div>
            </div>

            <div className="border border-[#111111]/12 rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#111111] text-white z-10">
                    <tr className="text-[11px] font-extrabold uppercase tracking-wider">
                      <th className="py-2.5 px-3 w-20">Delegate</th>
                      <th className="py-2.5 px-3 min-w-[220px]">Full name *</th>
                      <th className="py-2.5 px-3 min-w-[180px]">Phone number *</th>
                      <th className="py-2.5 px-3">Check Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#111111]/8">
                    {pagedRows.map((row) => {
                      const hasErr = row.validationStatus && row.validationStatus !== 'valid';
                      return (
                        <tr
                          key={row.serialOrder}
                          className={hasErr ? 'bg-red-50/60' : 'hover:bg-[#FFFBF7]'}
                        >
                          <td className="py-2 px-3 font-mono font-bold text-[#111111]">
                            #{row.serialOrder}
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={row.fullName}
                              onChange={(e) =>
                                handleUpdateRow(row.serialOrder, 'fullName', e.target.value)
                              }
                              placeholder={`Delegate #${row.serialOrder} Full Name`}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[#111111]/15 bg-white text-xs focus:outline-none focus:border-[#F36B14]"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="tel"
                              data-keep-case="true"
                              value={row.phone}
                              onChange={(e) =>
                                handleUpdateRow(row.serialOrder, 'phone', e.target.value)
                              }
                              onBlur={(e) => {
                                const raw = e.target.value.trim();
                                if (raw && isValidNigerianPhone(raw)) {
                                  handleUpdateRow(
                                    row.serialOrder,
                                    'phone',
                                    formatNigerianPhone(raw)
                                  );
                                }
                              }}
                              placeholder="080XXXXXXXX"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[#111111]/15 bg-white font-mono text-xs focus:outline-none focus:border-[#F36B14]"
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
                              <span className="text-[#111111]/45">Pending check</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="px-4 py-2.5 border-t border-[#111111]/10 flex items-center justify-between text-xs bg-[#FFFBF7]">
                  <span className="font-mono text-[#111111]/70">
                    Showing {(formPage - 1) * ROWS_PER_PAGE + 1}–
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
                      disabled={formPage >= totalPages}
                      onClick={() => setFormPage((p) => Math.min(totalPages, p + 1))}
                      className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1 text-xs disabled:opacity-40"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <p className="text-xs text-[#111111]/70 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                <span>
                  Duplicate phone numbers across delegates are blocked. Card codes are generated strictly on the server and withheld from Team Leads.
                </span>
              </p>
              <button
                type="button"
                id="btn-tl-scratch-review-submit"
                disabled={validating || submitting}
                onClick={() => void handleValidateAndReview()}
                className="admin-cmd-btn admin-cmd-btn-orange px-5 py-2.5 text-xs sm:text-sm font-extrabold gap-2 shrink-0"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{validating ? 'Validating Delegates...' : 'Review & Submit Request'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* REQUEST SUBMISSION HISTORY (NO CARD CODES VISIBLE) */}
      <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-[#111111]">
            Your Scratch Card Allocation Requests ({requests.length})
          </h2>
          <p className="text-xs text-[#111111]/70">
            Track request references, quantities generated, Administrator approval decisions, and delegate SMS delivery counts. Card serial numbers remain confidential.
          </p>
        </div>

        {requests.length === 0 ? (
          <div className="py-10 text-center space-y-2 border border-dashed border-[#F36B14]/30 rounded-xl bg-[#FFFBF7]">
            <FileSpreadsheet className="w-8 h-8 text-[#F36B14]/50 mx-auto" />
            <p className="text-sm font-bold text-[#111111]">No scratch card requests submitted yet</p>
            <p className="text-xs text-[#111111]/65 max-w-md mx-auto">
              Enter the number of delegates above and click <strong>CONTINUE</strong> to prepare your first scratch card delegate allocation list.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {requests.map((reqItem) => {
              const badgeTone =
                reqItem.status === 'SMS_DISTRIBUTION_COMPLETED'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : reqItem.status === 'APPROVED' ||
                    reqItem.status === 'APPROVED_PENDING_SMS' ||
                    reqItem.status === 'PARTIALLY_APPROVED'
                  ? 'bg-blue-50 border-blue-300 text-blue-900'
                  : reqItem.status === 'REJECTED'
                  ? 'bg-red-50 border-red-300 text-red-900'
                  : 'bg-[#FFF1E6] border-[#F36B14]/35 text-[#C2510A]';
              return (
                <div
                  key={reqItem.id}
                  className="rounded-xl border border-[#111111]/12 bg-[#FFFBF7] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-black text-[#111111]">
                        {reqItem.requestReference}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-md border text-[10px] font-extrabold uppercase ${badgeTone}`}>
                        {reqItem.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-[#111111]/80 font-mono tabular-nums">
                      Delegates: <strong>{reqItem.requestedQuantity}</strong> · Cards Generated:{' '}
                      <strong>{reqItem.totalGenerated}</strong> · SMS Sent:{' '}
                      <strong>{reqItem.stats?.smsSent ?? 0}</strong> · Delivered:{' '}
                      <strong>{reqItem.stats?.smsDelivered ?? 0}</strong> · Failed:{' '}
                      <strong>{reqItem.stats?.smsFailed ?? 0}</strong>
                    </p>
                    <p className="text-[11px] text-[#111111]/60">
                      Submitted {formatWat12hDateTime(reqItem.submittedAt, { shortMonth: true })}
                      {reqItem.approvedAt ? ` · Approved ${formatWat12hDateTime(reqItem.approvedAt, { shortMonth: true })}` : ''}
                    </p>
                    {reqItem.rejectionReason && (
                      <p className="text-xs font-bold text-red-700">
                        Rejection Reason: {reqItem.rejectionReason}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setInspectingRequest(reqItem)}
                    className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5 self-start lg:self-center shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>View Delegates</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* BULK PASTE MODAL */}
      {showPasteModal && (
        <AdminModalFrame
          onClose={() => setShowPasteModal(false)}
          title="Bulk Paste Delegate List"
          subtitle="Paste rows from Excel, Google Sheets, or CSV (Full Name, Phone Number)"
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
                onClick={() => {
                  const pairs = parseDelimitedLines(pasteText);
                  applyImportedPairs(pairs, 'Bulk Paste');
                  setShowPasteModal(false);
                  setPasteText('');
                }}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-extrabold"
              >
                Populate Entries
              </button>
            </div>
          }
        >
          <textarea
            rows={10}
            data-keep-case="true"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={'Amina Bello, 08031234567\nChinedu Okafor\t08123456789'}
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 font-mono text-xs focus:outline-none focus:border-[#F36B14]"
          />
        </AdminModalFrame>
      )}

      {/* PRE-SUBMISSION VALIDATION & REVIEW MODAL */}
      {showReviewModal && validationReport && (
        <AdminModalFrame
          onClose={() => setShowReviewModal(false)}
          title="Review Scratch Card Delegate Request"
          subtitle="Verify delegate names and phone numbers before generating cards"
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
                  setShowReviewModal(false);
                  if (validationReport.invalidCount > 0 || validationReport.duplicateCount > 0) {
                    setShowFlaggedOnly(true);
                    setFormPage(1);
                  }
                }}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Back to Edit
              </button>
              <button
                type="button"
                id="btn-tl-scratch-confirm-submit"
                disabled={
                  submitting ||
                  validationReport.validCount === 0 ||
                  validationReport.invalidCount > 0 ||
                  validationReport.duplicateCount > 0
                }
                onClick={() => void handleSubmitScratchRequest()}
                className="admin-cmd-btn admin-cmd-btn-orange px-5 py-2 text-xs font-extrabold gap-1.5 disabled:opacity-45"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Submitting Request...' : 'Confirm & Submit Request'}</span>
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="rounded-xl border border-[#111111]/12 p-3">
                <span className="text-[10px] font-bold uppercase text-[#111111]/65 block">
                  Requested Cards
                </span>
                <span className="text-xl font-mono font-black text-[#111111]">
                  {validationReport.totalSubmitted}
                </span>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <span className="text-[10px] font-bold uppercase text-emerald-800 block">
                  Valid Delegates
                </span>
                <span className="text-xl font-mono font-black text-emerald-900">
                  {validationReport.validCount}
                </span>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <span className="text-[10px] font-bold uppercase text-amber-800 block">
                  Duplicates
                </span>
                <span className="text-xl font-mono font-black text-amber-900">
                  {validationReport.duplicateCount}
                </span>
              </div>
              <div className="rounded-xl border border-red-200 bg-red-50 p-3">
                <span className="text-[10px] font-bold uppercase text-red-800 block">
                  Invalid Rows
                </span>
                <span className="text-xl font-mono font-black text-red-900">
                  {validationReport.invalidCount}
                </span>
              </div>
            </div>

            {validationReport.invalidCount > 0 || validationReport.duplicateCount > 0 ? (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 space-y-2 text-xs text-red-900">
                <div className="font-extrabold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                  <span>Fix flagged rows before submitting your request:</span>
                </div>
                <ul className="max-h-48 overflow-y-auto space-y-1 pl-4 list-disc">
                  {validationReport.rows
                    .filter((r) => r.validationStatus !== 'valid')
                    .slice(0, 50)
                    .map((r) => (
                      <li key={r.serialOrder}>
                        <strong>Delegate #{r.serialOrder}</strong> ({r.fullName || 'Unnamed'} ·{' '}
                        {r.phone || 'No Phone'}): {r.validationMessage}
                      </li>
                    ))}
                </ul>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">
                All {validationReport.validCount} delegate(s) passed validation. Submitting will auto-generate {validationReport.validCount} unique G-VOX scratch cards in PENDING ADMIN APPROVAL status. Card codes will not be shown to Team Leads.
              </div>
            )}
          </div>
        </AdminModalFrame>
      )}

      {/* VIEW DELEGATES MODAL (CONFIDENTIAL: ZERO CARD SERIALS OR IDs) */}
      {inspectingRequest && (
        <AdminModalFrame
          onClose={() => setInspectingRequest(null)}
          title={`Allocated Delegates · ${inspectingRequest.requestReference}`}
          subtitle="Scratch card codes remain confidential and are sent directly to delegates upon Admin approval"
          icon={<Users className="w-5 h-5" />}
          defaultSize="2xl"
          footer={
            <div className="w-full flex justify-end">
              <button
                type="button"
                onClick={() => setInspectingRequest(null)}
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
                  <th className="py-2.5 px-3">Delegate Full Name</th>
                  <th className="py-2.5 px-3">Phone Number</th>
                  <th className="py-2.5 px-3">SMS Dispatch Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#111111]/8">
                {allocations
                  .filter((a) => a.requestId === inspectingRequest.id)
                  .sort((a, b) => a.serialOrder - b.serialOrder)
                  .map((a) => (
                    <tr key={a.id}>
                      <td className="py-2 px-3 font-mono">{a.serialOrder}</td>
                      <td className="py-2 px-3 font-bold text-[#111111]">{a.delegateName}</td>
                      <td className="py-2 px-3 font-mono">{a.normalizedPhone}</td>
                      <td className="py-2 px-3 uppercase font-bold">
                        {(a.smsStatus || 'not_sent').replace(/_/g, ' ')}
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
