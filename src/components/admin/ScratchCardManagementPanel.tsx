import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Ticket,
  Plus,
  RefreshCw,
  Search,
  Ban,
  CheckCircle2,
  AlertCircle,
  Download,
  FileText,
  Printer,
  ShieldCheck,
  Lock,
  Layers,
  Calendar,
  Sliders,
  Eye,
  X,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { AdminModalFrame } from './AdminModalFrame';
import {
  GeneratedScratchCardPrintable,
  ScratchCardBatch,
  ScratchCardRecord,
  ScratchCardStatus,
  ScratchCardSummary,
} from '../../types';
import {
  INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
  getExclusiveRegistrationWorkflowConfig,
  getVotingModeMeta,
} from '../../utils/votingModeUtils';
import { InactiveWorkflowBanner } from '../common/InactiveWorkflowBanner';

interface ScratchCardManagementPanelProps {
  onNavigateToConfig?: () => void;
}

const EMPTY_SUMMARY: ScratchCardSummary = {
  electionId: '',
  totalGenerated: 0,
  totalRequested: 0,
  unusedCount: 0,
  usedCount: 0,
  revokedCount: 0,
  totalBatches: 0,
  latestGeneratedAt: null,
};

function sanitizeCsvCell(raw: unknown): string {
  const s = String(raw ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-NG', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ScratchCardManagementPanel: React.FC<ScratchCardManagementPanelProps> = ({
  onNavigateToConfig,
}) => {
  const { authSession, election, elections, notifyCrudFeedback } = useVoting();

  const electionOptions = useMemo(() => {
    const list = Array.isArray(elections) && elections.length > 0 ? elections : election ? [election] : [];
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

  useEffect(() => {
    if (!selectedElectionId && (election?.id || election?._id)) {
      setSelectedElectionId(election.id || election._id || '');
    }
  }, [election?.id, election?._id, selectedElectionId]);

  const targetElection = useMemo(() => {
    return (
      electionOptions.find((e) => (e.id || e._id) === selectedElectionId) || election
    );
  }, [electionOptions, selectedElectionId, election]);

  const targetMode = targetElection?.votingAuthMode || 'registered_voters';
  const workflowCfg = getExclusiveRegistrationWorkflowConfig(targetMode);
  const isScratchModeEnabled = workflowCfg.allowBulkScratchCards;
  const targetModeMeta = getVotingModeMeta(targetMode);

  const [summary, setSummary] = useState<ScratchCardSummary>(EMPTY_SUMMARY);
  const [batches, setBatches] = useState<ScratchCardBatch[]>([]);
  const [cards, setCards] = useState<ScratchCardRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Inventory Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ScratchCardStatus>('ALL');
  const [batchFilter, setBatchFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Generate Modal State
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [genQuantity, setGenQuantity] = useState('50');
  const [genBatchName, setGenBatchName] = useState('');
  const [genDescription, setGenDescription] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  // One-time Generated Plaintext Distribution Sheet Modal
  const [printableResult, setPrintableResult] = useState<{
    batch: ScratchCardBatch;
    cards: GeneratedScratchCardPrintable[];
    electionTitle: string;
  } | null>(null);

  // Revoke Confirmation Modals (Card & Batch)
  const [cardToRevoke, setCardToRevoke] = useState<ScratchCardRecord | null>(null);
  const [batchToRevoke, setBatchToRevoke] = useState<ScratchCardBatch | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [isRevoking, setIsRevoking] = useState(false);

  const loadScratchCards = useCallback(async () => {
    if (!authSession.token || !selectedElectionId) return;
    setIsLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams({ electionId: selectedElectionId });
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (batchFilter !== 'ALL') params.set('batchId', batchFilter);
      if (searchTerm.trim()) params.set('search', searchTerm.trim());
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await fetch(`/api/admin/scratch-cards?${params.toString()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authSession.token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to load scratch card records.');
      }
      setSummary(data.summary || EMPTY_SUMMARY);
      setBatches(Array.isArray(data.batches) ? data.batches : []);
      setCards(Array.isArray(data.cards) ? data.cards : []);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load scratch card data.');
    } finally {
      setIsLoading(false);
    }
  }, [authSession.token, selectedElectionId, statusFilter, batchFilter, searchTerm, dateFrom, dateTo]);

  useEffect(() => {
    void loadScratchCards();
  }, [loadScratchCards]);

  // Real-time refresh when cards are generated, used, or revoked via SSE
  useEffect(() => {
    const handleSse = (ev: Event) => {
      const custom = ev as CustomEvent<{ type?: string; payload?: any }>;
      const payloadElecId = custom.detail?.payload?.electionId;
      if (!payloadElecId || payloadElecId === selectedElectionId) {
        void loadScratchCards();
      }
    };
    window.addEventListener('gvox_scratch_cards_sse', handleSse);
    return () => window.removeEventListener('gvox_scratch_cards_sse', handleSse);
  }, [selectedElectionId, loadScratchCards]);

  const handleGenerateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenError(null);

    const qtyNum = Number(genQuantity);
    if (!Number.isInteger(qtyNum) || qtyNum < 1 || qtyNum > 10000) {
      setGenError('Please enter a whole number of scratch cards between 1 and 10,000.');
      return;
    }
    if (!authSession.token) {
      setGenError('Administrator session token missing. Please re-sign in.');
      return;
    }

    setIsGenerating(true);
    try {
      const res = await fetch('/api/admin/scratch-cards/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.token}`,
        },
        body: JSON.stringify({
          electionId: selectedElectionId,
          quantity: qtyNum,
          batchName: genBatchName.trim() || undefined,
          description: genDescription.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to generate scratch cards.');
      }

      setShowGenerateModal(false);
      setGenBatchName('');
      setGenDescription('');
      setGenQuantity('50');
      notifyCrudFeedback(
        'success',
        `Generated ${data.generatedCards?.length || qtyNum} unique G-VOX scratch cards.`
      );

      setPrintableResult({
        batch: data.batch,
        cards: Array.isArray(data.generatedCards) ? data.generatedCards : [],
        electionTitle: targetElection?.title || 'G-VOX Election',
      });

      void loadScratchCards();
    } catch (err: any) {
      setGenError(err?.message || 'Unable to generate scratch cards.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRevokeSingleCard = async () => {
    if (!cardToRevoke || !authSession.token) return;
    setIsRevoking(true);
    try {
      const res = await fetch(
        `/api/admin/scratch-cards/${encodeURIComponent(cardToRevoke.id)}/revoke`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSession.token}`,
          },
          body: JSON.stringify({ reason: revokeReason.trim() || undefined }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to revoke scratch card.');
      }
      notifyCrudFeedback('success', `Scratch card ${cardToRevoke.maskedSerial} revoked.`);
      setCardToRevoke(null);
      setRevokeReason('');
      void loadScratchCards();
    } catch (err: any) {
      notifyCrudFeedback('error', err?.message || 'Unable to revoke scratch card.');
    } finally {
      setIsRevoking(false);
    }
  };

  const handleRevokeBatchUnused = async () => {
    if (!batchToRevoke || !authSession.token) return;
    setIsRevoking(true);
    try {
      const res = await fetch(
        `/api/admin/scratch-cards/batches/${encodeURIComponent(batchToRevoke.id)}/revoke-unused`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSession.token}`,
          },
          body: JSON.stringify({ reason: revokeReason.trim() || undefined }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to revoke batch cards.');
      }
      notifyCrudFeedback('success', data.message || 'Unused batch cards revoked.');
      setBatchToRevoke(null);
      setRevokeReason('');
      void loadScratchCards();
    } catch (err: any) {
      notifyCrudFeedback('error', err?.message || 'Unable to revoke unused batch cards.');
    } finally {
      setIsRevoking(false);
    }
  };

  const handleExportCsv = () => {
    if (!printableResult) return;
    const header = ['Card ID', 'Serial Number', 'Batch Name', 'Election', 'Created At'].map(sanitizeCsvCell).join(',');
    const rows = printableResult.cards.map((c) =>
      [
        c.id,
        c.serialNumber,
        printableResult.batch.batchName,
        printableResult.electionTitle,
        c.createdAt,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gvox-scratch-cards-${printableResult.batch.id}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportTxt = () => {
    if (!printableResult) return;
    const lines = [
      `G-VOX SCRATCH CARD DISTRIBUTION SHEET`,
      `Election: ${printableResult.electionTitle}`,
      `Batch: ${printableResult.batch.batchName} (${printableResult.batch.id})`,
      `Total Generated: ${printableResult.cards.length}`,
      `Generated At: ${formatDateTime(printableResult.batch.createdAt)}`,
      `------------------------------------------------------------`,
      ...printableResult.cards.map(
        (c, idx) => `${String(idx + 1).padStart(4, ' ')}.  ${c.serialNumber}   [${c.id}]`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gvox-scratch-cards-${printableResult.batch.id}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Top Control Header */}
      <section className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#FFF1E6] border border-[#F36B14]/25 text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                <Ticket className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>{targetModeMeta.optionLabel} · Scratch Card Control</span>
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider border ${
                  isScratchModeEnabled
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-[#111111]/5 border-[#111111]/15 text-[#111111]/75'
                }`}
              >
                {targetModeMeta.shortLabel} Active
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#111111] tracking-tight">
              Election Scratch Card Generator &amp; Inventory
            </h2>
            <p className="text-xs text-[#111111]/70">
              Generate anonymous bulk GVOX scratch cards for Option 1 elections (no phone binding), monitor usage across all scratch card batches, and revoke unused cards.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              aria-label="Select election for scratch cards"
              value={selectedElectionId}
              onChange={(e) => {
                setSelectedElectionId(e.target.value);
                setBatchFilter('ALL');
              }}
              className="min-h-[42px] bg-[#FFF1E6]/45 border border-[#F36B14]/25 rounded-xl px-3 py-2 text-xs font-bold text-[#111111] focus:outline-none focus:border-[#F36B14] max-w-[260px]"
            >
              {electionOptions.map((el) => {
                const elId = el.id || el._id || '';
                return (
                  <option key={elId} value={elId}>
                    {el.title} ({el.status})
                  </option>
                );
              })}
            </select>

            <button
              type="button"
              onClick={() => void loadScratchCards()}
              disabled={isLoading}
              className="admin-cmd-btn admin-cmd-btn-surface min-h-[42px] px-3.5 py-2 text-xs font-bold gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#F36B14] ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              id="btn-open-generate-scratch-cards"
              onClick={() => {
                if (!isScratchModeEnabled) return;
                setGenError(null);
                setShowGenerateModal(true);
              }}
              disabled={!isScratchModeEnabled}
              title={!isScratchModeEnabled ? INACTIVE_REGISTRATION_WORKFLOW_MESSAGE : undefined}
              className="admin-cmd-btn admin-cmd-btn-primary min-h-[42px] px-4 py-2 text-xs font-extrabold gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4 text-white shrink-0" />
              <span>GENERATE SCRATCH CARDS</span>
            </button>
          </div>
        </div>

        {/* Mode Notice if selected election does not allow bulk anonymous card generation */}
        {!isScratchModeEnabled && (
          <InactiveWorkflowBanner
            votingAuthMode={targetMode}
            electionTitle={targetElection?.title}
            processLabel="Bulk Anonymous Scratch Card Generation"
            onConfigureMode={onNavigateToConfig}
            configureLabel="Configure Voting Mode"
          />
        )}
      </section>

      {/* Summary KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
        {[
          { label: 'Total Generated', value: summary.totalGenerated, accent: 'text-[#111111]' },
          { label: 'Unused / Ready', value: summary.unusedCount, accent: 'text-[#F36B14]' },
          { label: 'Used (Voted)', value: summary.usedCount, accent: 'text-emerald-700' },
          { label: 'Revoked', value: summary.revokedCount, accent: 'text-rose-700' },
          { label: 'Batches', value: summary.totalBatches, accent: 'text-[#111111]' },
          {
            label: 'Last Batch',
            value: summary.latestGeneratedAt ? formatDateTime(summary.latestGeneratedAt) : 'None yet',
            isText: true,
            accent: 'text-[#C2510A]',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white border border-[#F36B14]/20 rounded-xl p-4 shadow-2xs space-y-1"
          >
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#111111]/60">
              {kpi.label}
            </p>
            <p
              className={`${
                kpi.isText ? 'text-xs font-bold pt-1' : 'text-2xl font-extrabold tabular-nums'
              } ${kpi.accent} truncate`}
            >
              {typeof kpi.value === 'number' ? kpi.value.toLocaleString() : kpi.value}
            </p>
          </div>
        ))}
      </section>

      {loadError && (
        <div className="p-4 rounded-xl bg-white border border-rose-300 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Generation Batches Table */}
      <section className="bg-white border border-[#F36B14]/20 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-[#F36B14]/15 bg-[#FAFAFA] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#F36B14]" />
            <h3 className="text-sm font-extrabold text-[#111111]">
              Generation Batches ({batches.length})
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-[#111111]/65">
            Linked strictly to {targetElection?.title || 'Selected Election'}
          </span>
        </div>

        {batches.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#111111]/65">
            No scratch card batches have been generated for this election yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FFF1E6]/50 text-[#111111]/75 uppercase text-[10px] font-extrabold tracking-wider border-b border-[#F36B14]/15">
                <tr>
                  <th className="px-4 py-3">Batch Name &amp; Description</th>
                  <th className="px-4 py-3">Requested / Generated</th>
                  <th className="px-4 py-3">Status Breakdown</th>
                  <th className="px-4 py-3">Generated By</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#111111]/8">
                {batches.map((b) => (
                  <tr key={b.id} className="hover:bg-[#FFF1E6]/25 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-extrabold text-[#111111]">{b.batchName}</div>
                      {b.description && (
                        <div className="text-[11px] text-[#111111]/65 mt-0.5">{b.description}</div>
                      )}
                      <div className="text-[10px] font-mono text-[#111111]/55 mt-0.5">{b.id}</div>
                    </td>
                    <td className="px-4 py-3 font-mono font-bold tabular-nums text-[#111111]">
                      {b.totalRequested.toLocaleString()} / {b.totalGenerated.toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums">
                        <span className="px-2 py-0.5 rounded bg-[#FFF1E6] text-[#C2510A] font-bold">
                          {b.unusedCount ?? 0} Unused
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold">
                          {b.usedCount ?? 0} Used
                        </span>
                        <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-bold">
                          {b.revokedCount ?? 0} Revoked
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#111111]">{b.createdByName || 'Administrator'}</div>
                      <div className="text-[11px] text-[#111111]/60">{formatDateTime(b.createdAt)}</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setBatchFilter(b.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-[#F36B14]/25 bg-white hover:bg-[#FFF1E6] text-[#111111] text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3 text-[#F36B14]" />
                          <span>Filter</span>
                        </button>
                        {(b.unusedCount ?? 0) > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setRevokeReason('');
                              setBatchToRevoke(b);
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Ban className="w-3 h-3" />
                            <span>Revoke Unused</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Scratch Cards Inventory Table */}
      <section className="bg-white border border-[#F36B14]/20 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-[#F36B14]/15 bg-[#FAFAFA] flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#111111] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
              <span>Scratch Card Inventory &amp; Audit Records ({cards.length})</span>
            </h3>
            <p className="text-[11px] text-[#111111]/65 mt-0.5">
              Plaintext codes are hashed before storage. Masked references and lifecycle timestamps preserve strict ballot secrecy.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#111111]/50 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search ID, mask, batch..."
                className="min-h-[36px] pl-8 pr-3 py-1.5 bg-white border border-[#111111]/15 rounded-lg text-xs text-[#111111] focus:outline-none focus:border-[#F36B14]"
              />
            </div>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="min-h-[36px] bg-white border border-[#111111]/15 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#111111] focus:outline-none focus:border-[#F36B14]"
            >
              <option value="ALL">All Statuses</option>
              <option value="UNUSED">Unused</option>
              <option value="USED">Used (Voted)</option>
              <option value="REVOKED">Revoked</option>
            </select>

            <select
              aria-label="Filter by batch"
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="min-h-[36px] bg-white border border-[#111111]/15 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#111111] focus:outline-none focus:border-[#F36B14] max-w-[180px]"
            >
              <option value="ALL">All Batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batchName}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 text-[11px]">
              <Calendar className="w-3.5 h-3.5 text-[#F36B14]" />
              <input
                type="date"
                aria-label="Date from"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="min-h-[36px] bg-white border border-[#111111]/15 rounded-lg px-2 py-1 text-xs text-[#111111]"
              />
              <span className="text-[#111111]/50">to</span>
              <input
                type="date"
                aria-label="Date to"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="min-h-[36px] bg-white border border-[#111111]/15 rounded-lg px-2 py-1 text-xs text-[#111111]"
              />
            </div>
          </div>
        </div>

        {cards.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#111111]/65">
            No scratch cards match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#FFF1E6] text-[#111111]/80 uppercase text-[10px] font-extrabold tracking-wider border-b border-[#F36B14]/20">
                <tr>
                  <th className="px-4 py-3">Card ID</th>
                  <th className="px-4 py-3">Masked Code</th>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created At</th>
                  <th className="px-4 py-3">Used / Revoked At</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#111111]/8">
                {cards.map((card) => {
                  const batchObj = batches.find((b) => b.id === card.batchId);
                  return (
                    <tr key={card.id} className="hover:bg-[#FFF1E6]/20 transition-colors">
                      <td className="px-4 py-3 font-mono text-[11px] font-semibold text-[#111111]">
                        {card.id}
                      </td>
                      <td className="px-4 py-3 font-mono font-extrabold text-[#C2510A] tracking-wider">
                        {card.maskedSerial}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#111111]">
                        {batchObj?.batchName || card.batchId}
                      </td>
                      <td className="px-4 py-3">
                        {card.status === 'USED' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold uppercase">
                            <CheckCircle2 className="w-3 h-3" />
                            USED
                          </span>
                        ) : card.status === 'REVOKED' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-extrabold uppercase">
                            <Ban className="w-3 h-3" />
                            REVOKED
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFF1E6] border border-[#F36B14]/30 text-[#C2510A] text-[10px] font-extrabold uppercase">
                            UNUSED
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#111111]/75 tabular-nums">
                        {formatDateTime(card.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-[#111111]/75 tabular-nums">
                        {card.status === 'USED'
                          ? formatDateTime(card.usedAt)
                          : card.status === 'REVOKED'
                          ? formatDateTime(card.revokedAt)
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {card.status === 'UNUSED' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setRevokeReason('');
                              setCardToRevoke(card);
                            }}
                            className="px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Ban className="w-3 h-3" />
                            <span>Revoke</span>
                          </button>
                        ) : card.status === 'USED' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#111111]/55">
                            <Lock className="w-3 h-3" />
                            <span>Consumed</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-rose-600">Revoked</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* GENERATE SCRATCH CARDS MODAL */}
      {showGenerateModal && (
        <AdminModalFrame
          onClose={() => !isGenerating && setShowGenerateModal(false)}
          closeDisabled={isGenerating}
          title="Generate Election Scratch Cards"
          subtitle="Create cryptographically unique single-use GVOX serial numbers"
          icon={<Ticket className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="md"
          bodyClassName="p-5 space-y-4"
        >
          <form onSubmit={handleGenerateSubmit} className="space-y-4 text-xs">
            {genError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{genError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="font-extrabold text-[#111111] uppercase tracking-wider block">
                Election Name
              </label>
              <input
                type="text"
                readOnly
                value={targetElection?.title || 'Selected Election'}
                className="w-full bg-[#FAFAFA] border border-[#111111]/15 rounded-xl px-3.5 py-2.5 font-bold text-[#111111] cursor-not-allowed"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="scratch-gen-quantity"
                className="font-extrabold text-[#111111] uppercase tracking-wider block"
              >
                Number of Scratch Cards to Generate *
              </label>
              <input
                id="scratch-gen-quantity"
                type="number"
                min={1}
                max={10000}
                step={1}
                required
                value={genQuantity}
                onChange={(e) => setGenQuantity(e.target.value)}
                placeholder="e.g. 250"
                className="w-full bg-white border border-[#F36B14]/25 focus:border-[#F36B14] rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-[#111111] focus:outline-none"
              />
              <p className="text-[11px] text-[#111111]/65">
                Generates exact requested quantity (1 to 10,000) with prefix <span className="font-mono font-bold text-[#C2510A]">GVOX</span>, 4 cryptographic digits, and randomized surrounding letters.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="scratch-gen-batch-name"
                className="font-extrabold text-[#111111] uppercase tracking-wider block"
              >
                Batch Name (Optional)
              </label>
              <input
                id="scratch-gen-batch-name"
                type="text"
                value={genBatchName}
                onChange={(e) => setGenBatchName(e.target.value)}
                placeholder="e.g. Faculty of Science Batch A"
                className="w-full bg-white border border-[#F36B14]/25 focus:border-[#F36B14] rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="scratch-gen-description"
                className="font-extrabold text-[#111111] uppercase tracking-wider block"
              >
                Generation Description (Optional)
              </label>
              <textarea
                id="scratch-gen-description"
                rows={2}
                value={genDescription}
                onChange={(e) => setGenDescription(e.target.value)}
                placeholder="Distribution unit or notes for audit records..."
                className="w-full bg-white border border-[#F36B14]/25 focus:border-[#F36B14] rounded-xl px-3.5 py-2.5 text-[#111111] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#111111]/10">
              <button
                type="button"
                onClick={() => setShowGenerateModal(false)}
                disabled={isGenerating}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isGenerating}
                className="admin-cmd-btn admin-cmd-btn-primary px-5 py-2 text-xs font-extrabold gap-2"
              >
                {isGenerating ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                    <span>Generating Cards...</span>
                  </>
                ) : (
                  <>
                    <Ticket className="w-3.5 h-3.5 text-white" />
                    <span>Generate Cards Now</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </AdminModalFrame>
      )}

      {/* ONE-TIME PRINTABLE / EXPORTABLE DISTRIBUTION SHEET MODAL */}
      {printableResult && (
        <AdminModalFrame
          onClose={() => setPrintableResult(null)}
          title="Generated Scratch Cards Distribution Sheet"
          subtitle={`${printableResult.batch.batchName} · ${printableResult.cards.length} Cards Ready`}
          icon={<CheckCircle2 className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="2xl"
          bodyClassName="p-5 space-y-4"
          footer={
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportTxt}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Export TXT</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-2 text-xs font-bold gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Sheet</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPrintableResult(null)}
                className="admin-cmd-btn admin-cmd-btn-primary px-5 py-2 text-xs font-extrabold"
              >
                Done &amp; Close
              </button>
            </div>
          }
        >
          <div className="p-3.5 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/35 text-xs text-[#111111] flex items-start gap-2.5 print:hidden">
            <ShieldCheck className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
            <div>
              <strong className="font-extrabold text-[#C2510A] block">
                Export or Print Now — One-Time Plaintext Display
              </strong>
              For voter and election security, full plaintext serial numbers are shown only immediately upon generation. The database stores cryptographic HMAC-SHA256 hashes and masked references only.
            </div>
          </div>

          <div
            id="scratch-card-print-sheet"
            className="printable-area grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[420px] overflow-y-auto print:max-h-none print:overflow-visible pr-1"
          >
            {printableResult.cards.map((card, idx) => (
              <div
                key={card.id}
                className="border-2 border-dashed border-[#F36B14]/45 rounded-xl p-3 bg-white space-y-1.5 break-inside-avoid"
              >
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#C2510A]">
                  <span>G-VOX Ballot Card #{idx + 1}</span>
                  <span className="font-mono text-[#111111]/60">{printableResult.batch.batchName}</span>
                </div>
                <p className="text-[11px] font-bold text-[#111111] truncate">
                  {printableResult.electionTitle}
                </p>
                <div className="bg-[#FFF1E6] border border-[#F36B14]/30 rounded-lg px-2.5 py-2 text-center font-mono text-base font-black tracking-widest text-[#111111] select-all">
                  {card.serialNumber}
                </div>
                <div className="flex items-center justify-between text-[9px] font-mono text-[#111111]/60">
                  <span>{card.id}</span>
                  <span>One-Time Use Only</span>
                </div>
              </div>
            ))}
          </div>
        </AdminModalFrame>
      )}

      {/* REVOKE SINGLE CARD CONFIRM MODAL */}
      {cardToRevoke && (
        <AdminModalFrame
          onClose={() => !isRevoking && setCardToRevoke(null)}
          closeDisabled={isRevoking}
          title="Revoke Unused Scratch Card"
          subtitle={`Invalidate ${cardToRevoke.maskedSerial} permanently`}
          icon={<Ban className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="md"
          bodyClassName="p-5 space-y-4 text-xs"
          footer={
            <div className="flex items-center justify-end gap-2.5 w-full">
              <button
                type="button"
                onClick={() => setCardToRevoke(null)}
                disabled={isRevoking}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleRevokeSingleCard()}
                disabled={isRevoking}
                className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold gap-1.5"
              >
                {isRevoking ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
                <span>Confirm Revoke</span>
              </button>
            </div>
          }
        >
          <p className="text-[#111111]/80 leading-relaxed">
            Revoking <strong className="font-mono text-[#C2510A]">{cardToRevoke.maskedSerial}</strong> ({cardToRevoke.id}) will immediately prevent it from being verified or used to submit a ballot.
          </p>
          <div className="space-y-1.5">
            <label className="font-bold text-[#111111] block">Revocation Reason (Optional)</label>
            <input
              type="text"
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="e.g. Damaged print or lost voucher"
              className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#F36B14]"
            />
          </div>
        </AdminModalFrame>
      )}

      {/* REVOKE BATCH UNUSED CONFIRM MODAL */}
      {batchToRevoke && (
        <AdminModalFrame
          onClose={() => !isRevoking && setBatchToRevoke(null)}
          closeDisabled={isRevoking}
          title="Revoke Unused Batch Scratch Cards"
          subtitle={batchToRevoke.batchName}
          icon={<Ban className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="md"
          bodyClassName="p-5 space-y-4 text-xs"
          footer={
            <div className="flex items-center justify-end gap-2.5 w-full">
              <button
                type="button"
                onClick={() => setBatchToRevoke(null)}
                disabled={isRevoking}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleRevokeBatchUnused()}
                disabled={isRevoking}
                className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold gap-1.5"
              >
                {isRevoking ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
                <span>Revoke All Unused ({batchToRevoke.unusedCount ?? 0})</span>
              </button>
            </div>
          }
        >
          <p className="text-[#111111]/80 leading-relaxed">
            This will revoke all <strong>{batchToRevoke.unusedCount ?? 0}</strong> unused scratch cards in batch <strong>{batchToRevoke.batchName}</strong>. Already used ballots remain unaffected and preserved.
          </p>
          <div className="space-y-1.5">
            <label className="font-bold text-[#111111] block">Revocation Reason (Optional)</label>
            <input
              type="text"
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="e.g. Batch replaced after distribution change"
              className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#F36B14]"
            />
          </div>
        </AdminModalFrame>
      )}
    </div>
  );
};
