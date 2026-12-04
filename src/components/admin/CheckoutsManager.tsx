import React, { useState, useMemo, useEffect } from 'react';
import { CheckoutRecord, Election, Position, Candidate } from '../../types';
import {
  Layers,
  Search,
  Download,
  ShieldCheck,
  Clock,
  Check,
  Copy,
  FileSpreadsheet,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { StatusBadge } from './StatusBadge';

interface CheckoutsManagerProps {
  checkouts?: CheckoutRecord[];
  election?: Election;
  positions?: Position[];
  candidates?: Candidate[];
}

export const CheckoutsManager: React.FC<CheckoutsManagerProps> = ({
  checkouts: propCheckouts,
  election: propElection,
  positions: propPositions,
  candidates: propCandidates,
}) => {
  const {
    checkouts: ctxCheckouts,
    election: ctxElection,
    positions: ctxPositions,
    candidates: ctxCandidates,
    fetchFreshData,
  } = useVoting();

  const checkouts = propCheckouts ?? ctxCheckouts ?? [];
  const election = propElection ?? ctxElection;
  const positions = propPositions ?? ctxPositions ?? [];
  const candidates = propCandidates ?? ctxCandidates ?? [];

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'CONFIRMED' | 'PENDING'>('all');
  const [copiedReceiptId, setCopiedReceiptId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const getPositionTitle = (posId: string) => {
    return positions.find((p) => p.id === posId)?.title || 'Position';
  };

  const getCandidateName = (candId: string) => {
    return candidates.find((c) => c.id === candId)?.name || 'Candidate';
  };

  const filteredCheckouts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return checkouts.filter((chk) => {
      const normalizedStatus = (chk.status || 'CONFIRMED').toUpperCase();
      if (statusFilter !== 'all' && normalizedStatus !== statusFilter) {
        return false;
      }
      if (!term) return true;
      return (
        (chk.receiptId && chk.receiptId.toLowerCase().includes(term)) ||
        (chk.voterId && chk.voterId.toLowerCase().includes(term)) ||
        (chk.voterName && chk.voterName.toLowerCase().includes(term)) ||
        (chk.electionTitle && chk.electionTitle.toLowerCase().includes(term))
      );
    });
  }, [checkouts, searchTerm, statusFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredCheckouts.length / pageSize));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);
  const paginatedCheckouts = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredCheckouts.slice(start, start + pageSize);
  }, [filteredCheckouts, currentPage, pageSize]);

  const confirmedCount = useMemo(
    () => checkouts.filter((c) => (c.status || 'CONFIRMED').toUpperCase() === 'CONFIRMED').length,
    [checkouts]
  );

  const handleCopyReceipt = (receiptId: string) => {
    navigator.clipboard.writeText(receiptId);
    setCopiedReceiptId(receiptId);
    setTimeout(() => setCopiedReceiptId(null), 2000);
  };

  const exportCheckoutsCSV = () => {
    if (checkouts.length === 0) return;

    const headers = ['Receipt ID', 'Voter ID', 'Voter Name', 'Election Title', 'Timestamp', 'Status'];
    const rows = checkouts.map((chk) => [
      `"${chk.receiptId}"`,
      `"${chk.voterId}"`,
      `"${chk.voterName || 'Verified Voter'}"`,
      `"${chk.electionTitle || election?.title || 'Active Election'}"`,
      `"${new Date(chk.timestamp).toISOString()}"`,
      `"${chk.status || 'CONFIRMED'}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `ballot_checkouts_${election?.id || 'election'}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleManualRefresh = async () => {
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      await fetchFreshData(false);
      setSyncFeedback({ type: 'success', text: 'Ballot checkout records synchronized successfully.' });
      setTimeout(() => setSyncFeedback(null), 3500);
    } catch {
      setSyncFeedback({ type: 'error', text: 'Failed to synchronize records. Please try again.' });
      setTimeout(() => setSyncFeedback(null), 3500);
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Action & KPI Card */}
      <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 shadow-[0_4px_16px_-6px_rgba(243,107,20,0.08)] space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#F36B14]/15 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/25 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5 text-[#F36B14]" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-extrabold text-[#111111]">
                  Ballot Checkout &amp; Receipt Records
                </h2>
                <StatusBadge status="confirmed" label="Audited Ledger" size="xs" />
              </div>
              <p className="text-xs text-[#111111]/70 mt-0.5">
                Immutable ballot submission receipts, voter verification IDs, and timestamped records.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isSyncing}
              className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-bold gap-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Refreshing...' : 'Refresh Records'}</span>
            </button>

            <button
              type="button"
              onClick={exportCheckoutsCSV}
              disabled={checkouts.length === 0}
              className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold gap-2"
            >
              <Download className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
          <div className="bg-white border border-[#F36B14]/20 rounded-xl p-3 sm:p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[10px] sm:text-[11px] font-bold text-[#111111]/70">Total Checkouts</p>
              <p className="text-xl sm:text-2xl font-extrabold text-[#111111] mt-0.5 tabular-nums">
                {checkouts.length}
              </p>
            </div>
            <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5 text-[#F36B14]" />
          </div>

          <div className="bg-white border border-[#F36B14]/20 rounded-xl p-3 sm:p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[10px] sm:text-[11px] font-bold text-[#111111]/70">Confirmed</p>
              <p className="text-xl sm:text-2xl font-extrabold text-[#111111] mt-0.5 tabular-nums">
                {confirmedCount}
              </p>
            </div>
            <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-[#F36B14]" />
          </div>

          <div className="col-span-2 sm:col-span-1 bg-[#FFF1E6]/70 border border-[#F36B14]/25 rounded-xl p-3 sm:p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[10px] sm:text-[11px] font-bold text-[#C2510A]">Filtered Results</p>
              <p className="text-xl sm:text-2xl font-extrabold text-[#F36B14] mt-0.5 tabular-nums">
                {filteredCheckouts.length}
              </p>
            </div>
            <FileSpreadsheet className="w-4 h-4 sm:w-5 sm:h-5 text-[#F36B14]" />
          </div>
        </div>

        {syncFeedback && (
          <div
            className={`p-3 rounded-xl text-xs font-bold border flex items-center justify-between gap-2 ${
              syncFeedback.type === 'success'
                ? 'bg-[#FFF1E6]/70 border-[#F36B14]/25 text-[#111111]'
                : 'bg-[#FFF1E6] border-[#F36B14]/35 text-[#C2510A]'
            }`}
          >
            <div className="flex items-center gap-2">
              {syncFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#F36B14]" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 text-[#F36B14]" />
              )}
              <span>{syncFeedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setSyncFeedback(null)}
              className="admin-cmd-btn admin-cmd-btn-icon !min-w-[28px] !min-h-[28px] p-1 text-[#111111]"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-4 shadow-[0_2px_10px_-4px_rgba(243,107,20,0.06)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="w-4 h-4 text-[#F36B14]/70 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search receipt ID, voter ID, voter name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-8 py-2 bg-white border border-[#F36B14]/25 rounded-xl text-xs text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14]"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="btn-input-icon absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#111111]/60 hover:text-[#F36B14]"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:gap-2.5 flex-wrap justify-between sm:justify-end">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'CONFIRMED' | 'PENDING')}
            className="w-full sm:w-auto bg-white border border-[#F36B14]/25 rounded-xl px-3 py-2 text-xs font-semibold text-[#111111] cursor-pointer"
          >
            <option value="all">All Statuses ({checkouts.length})</option>
            <option value="CONFIRMED">Confirmed ({confirmedCount})</option>
            <option value="PENDING">Pending</option>
          </select>

          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="w-full sm:w-auto bg-white border border-[#F36B14]/25 rounded-xl px-3 py-2 text-xs font-semibold text-[#111111] cursor-pointer"
          >
            <option value={15}>15 / page</option>
            <option value={25}>25 / page</option>
            <option value={50}>50 / page</option>
          </select>
        </div>
      </div>

      {/* Checkouts Table */}
      <div className="bg-white rounded-2xl border border-[#F36B14]/20 shadow-[0_4px_16px_-6px_rgba(243,107,20,0.08)] overflow-hidden">
        {filteredCheckouts.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <FileSpreadsheet className="w-10 h-10 mx-auto text-[#F36B14]/40" />
            <p className="font-bold text-sm text-[#111111]">No checkout records found</p>
            <p className="text-xs text-[#111111]/65 max-w-md mx-auto">
              When certified voters submit their ballots, immutable receipt records will appear here automatically.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Stacked Receipt Cards (< md) */}
            <div className="md:hidden divide-y divide-[#F36B14]/15">
              {paginatedCheckouts.map((chk) => (
                <div key={chk.id || chk.receiptId} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="bg-[#FFF1E6]/80 px-2 py-0.5 rounded-md text-[11px] font-mono font-bold border border-[#F36B14]/25 text-[#111111] tabular-nums truncate">
                        {chk.receiptId}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyReceipt(chk.receiptId)}
                        className="admin-cmd-btn admin-cmd-btn-icon !min-w-[36px] !min-h-[36px] p-1 text-[#111111]/75 hover:text-[#F36B14]"
                        title="Copy receipt ID"
                      >
                        {copiedReceiptId === chk.receiptId ? (
                          <Check className="w-3.5 h-3.5 text-[#F36B14]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <StatusBadge status={chk.status || 'confirmed'} size="xs" />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-extrabold text-[#111111] truncate">
                        {chk.voterName || 'Verified Voter'}
                      </p>
                      <p className="text-[11px] font-mono font-bold text-[#C2510A] tabular-nums">
                        {chk.voterId}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-[#111111]/70 tabular-nums text-right shrink-0">
                      {new Date(chk.timestamp).toLocaleDateString()}
                      <span className="block">{new Date(chk.timestamp).toLocaleTimeString()}</span>
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {chk.selections && Object.keys(chk.selections).length > 0 ? (
                      Object.entries(chk.selections).map(([posId, candId]) => (
                        <span
                          key={posId}
                          className="inline-block bg-[#FFF1E6]/70 text-[#111111] text-[10px] px-2 py-0.5 rounded-md border border-[#F36B14]/20"
                        >
                          <strong>{getPositionTitle(posId)}:</strong> {getCandidateName(candId as string)}
                        </span>
                      ))
                    ) : (
                      <span className="text-[#111111]/70 text-[11px] font-medium">
                        {chk.positionsCount || 0} position(s) voted
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Tablet/Desktop Receipts Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="uppercase text-[11px] tracking-wider bg-[#F36B14] text-white">
                    <th className="py-3 px-4">Receipt ID</th>
                    <th className="py-3 px-4">Voter ID &amp; Name</th>
                    <th className="py-3 px-4">Election</th>
                    <th className="py-3 px-4">Ballot Selections</th>
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F36B14]/15">
                  {paginatedCheckouts.map((chk) => (
                    <tr key={chk.id || chk.receiptId}>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="bg-[#FFF1E6]/70 px-2 py-0.5 rounded-md text-[11px] font-mono font-bold border border-[#F36B14]/20 text-[#111111] tabular-nums">
                            {chk.receiptId}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyReceipt(chk.receiptId)}
                            className="admin-cmd-btn admin-cmd-btn-icon !min-w-[28px] !min-h-[28px] p-1 text-[#111111]/75 hover:text-[#F36B14]"
                            title="Copy receipt ID"
                          >
                            {copiedReceiptId === chk.receiptId ? (
                              <Check className="w-3.5 h-3.5 text-[#F36B14]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-bold text-[#111111]">
                          {chk.voterName || 'Verified Voter'}
                        </div>
                        <div className="text-[11px] text-[#C2510A] font-mono font-semibold tabular-nums">
                          {chk.voterId}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-[200px] truncate text-[#111111]/80 font-medium">
                        {chk.electionTitle || election?.title || 'Active Election'}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1 max-w-[300px]">
                          {chk.selections && Object.keys(chk.selections).length > 0 ? (
                            Object.entries(chk.selections).map(([posId, candId]) => (
                              <span
                                key={posId}
                                className="inline-block bg-[#FFF1E6]/70 text-[#111111] text-[10px] px-2 py-0.5 rounded-md border border-[#F36B14]/20"
                              >
                                <strong>{getPositionTitle(posId)}:</strong> {getCandidateName(candId as string)}
                              </span>
                            ))
                          ) : (
                            <span className="text-[#111111]/70 text-[11px] font-medium">
                              {chk.positionsCount || 0} position(s) voted
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[#111111]/75 text-[11px] whitespace-nowrap font-mono tabular-nums">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                          <span>{new Date(chk.timestamp).toLocaleString()}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <StatusBadge status={chk.status || 'confirmed'} size="xs" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-[#F36B14]/15 bg-[#FFF1E6]/40 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#111111]">
              <span className="font-medium tabular-nums">
                Showing{' '}
                <strong className="text-[#111111]">{(currentPage - 1) * pageSize + 1}</strong> to{' '}
                <strong className="text-[#111111]">
                  {Math.min(currentPage * pageSize, filteredCheckouts.length)}
                </strong>{' '}
                of <strong className="text-[#C2510A]">{filteredCheckouts.length}</strong> receipts
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2 font-semibold tabular-nums">
                  Page <strong className="text-[#C2510A]">{currentPage}</strong> of {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
                  aria-label="Next page"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
