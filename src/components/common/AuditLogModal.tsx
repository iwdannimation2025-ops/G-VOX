import React, { useState } from 'react';
import { useVoting } from '../../context/VotingContext';
import { X, Search, Download, ShieldCheck, Filter, FileText, Trash2, AlertTriangle, AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { AuditLog } from '../../types';
import { AdminModalFrame } from '../admin/AdminModalFrame';
import { formatWat12hDateTime, formatWat12hTime, formatWatShortDate } from '../../utils/watTime';

interface AuditLogModalProps {
  onClose: () => void;
}

export const AuditLogModal: React.FC<AuditLogModalProps> = ({ onClose }) => {
  const { auditLogs, clearAuditLogs, authSession } = useVoting();
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [showClearLogsModal, setShowClearLogsModal] = useState(false);
  const [isClearingLogs, setIsClearingLogs] = useState(false);
  const [clearLogsFeedback, setClearLogsFeedback] = useState<{ type: 'success' | 'error'; message: string; submessage?: string } | null>(null);

  const pageSize = 25;
  const isAdmin = authSession.role === 'admin';

  const handleClearAllLogs = async () => {
    if (!isAdmin) {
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

  const filteredLogs = auditLogs.filter((log) => {
    const matchesSearch =
      log.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.details.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.actorName.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesType = typeFilter === 'all' || log.type === typeFilter;
    return matchesSearch && matchesType;
  });

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedLogs = filteredLogs.slice((safePage - 1) * pageSize, safePage * pageSize);

  const exportCSV = () => {
    const headers = ['Log ID', 'Timestamp', 'Actor', 'Role', 'Type', 'Action', 'Details'];
    const rows = filteredLogs.map((log) => [
      log.id,
      formatWat12hDateTime(log.timestamp, { shortMonth: true }),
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
    link.setAttribute('download', `G-VOX_Audit_Log_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getRoleBadge = (role: AuditLog['actorRole']) => {
    switch (role) {
      case 'Admin':
        return 'bg-[#F36B14] text-white border-[#F36B14] font-bold';
      case 'Staff':
        return 'bg-[#FFF1E6] text-[#C2510A] border-[#F36B14]/40 font-bold';
      case 'Voter':
        return 'bg-white text-[#111111] border-[#F36B14]/30 font-semibold';
      default:
        return 'bg-white text-[#111111] border-[#F36B14]/25';
    }
  };

  return (
    <>
      <AdminModalFrame
        onClose={onClose}
        title="G-VOX Security Audit Trail"
        subtitle={`${auditLogs.length} Entries · Immutable activity logs for electoral transparency`}
        icon={<ShieldCheck className="w-5 h-5" />}
        headerTone="orange"
        defaultSize="5xl"
        customBodyLayout
        footer={
          <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#111111]">
            <div className="tabular-nums">
              Showing <strong className="text-[#111111]">{paginatedLogs.length}</strong> of{' '}
              <strong className="text-[#111111]">{filteredLogs.length}</strong> entries
              <span className="hidden sm:inline text-[#111111]/40 mx-2">·</span>
              <span className="hidden sm:inline font-mono text-[11px] text-[#C2510A] font-semibold">
                HASH-GVOX-2026-X99
              </span>
            </div>

            <div className="flex items-center gap-2">
              {totalPages > 1 && (
                <div className="flex items-center gap-2 tabular-nums">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1 rounded-lg text-[11px] disabled:opacity-45"
                  >
                    Prev
                  </button>
                  <span className="text-[11px] font-bold">
                    Page {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1 rounded-lg text-[11px] disabled:opacity-45"
                  >
                    Next
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={onClose}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-1.5 text-xs"
              >
                Close
              </button>
            </div>
          </div>
        }
      >

        {/* Feedback Alert if present */}
        {clearLogsFeedback && (
          <div className="px-6 py-3 border-b border-[#F36B14]/25 bg-[#FFF1E6] flex items-start gap-2.5 text-xs font-semibold text-[#111111]">
            {clearLogsFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
            )}
            <div className="flex-1">
              <div>{clearLogsFeedback.message}</div>
              {clearLogsFeedback.submessage && (
                <div className="text-[11px] font-normal text-[#111111]/75 mt-0.5">
                  {clearLogsFeedback.submessage}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setClearLogsFeedback(null)}
              className="text-[#111111]/80 hover:text-[#F36B14] cursor-pointer"
              aria-label="Dismiss alert"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Toolbar */}
        <div className="shrink-0 p-4 bg-[#FFF1E6]/50 border-b border-[#F36B14]/20 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 text-xs">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#F36B14] pointer-events-none" />
            <input
              type="text"
              placeholder="Search action, actor, details..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full bg-white border border-[#F36B14]/30 rounded-xl pl-9 pr-3 py-2 text-[#111111] placeholder:text-[#111111]/45 focus:outline-none focus:border-[#F36B14]"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
            <div className="flex items-center gap-1.5 bg-white border border-[#F36B14]/30 rounded-xl px-2.5 py-1.5">
              <Filter className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              <select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="bg-transparent border-none text-[#111111] focus:outline-none focus:shadow-none text-xs cursor-pointer py-0.5 font-semibold"
              >
                <option value="all">All Categories ({auditLogs.length})</option>
                <option value="auth">Authentication</option>
                <option value="vote">Ballots &amp; Votes</option>
                <option value="voter">Voter Registry</option>
                <option value="candidate">Aspirants</option>
                <option value="election">Election Config</option>
                <option value="staff">Staff Admin</option>
              </select>
            </div>

            <button
              type="button"
              onClick={exportCSV}
              className="admin-cmd-btn admin-cmd-btn-primary px-3.5 py-2 text-xs gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setClearLogsFeedback(null);
                  setShowClearLogsModal(true);
                }}
                disabled={isClearingLogs || auditLogs.length === 0}
                className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs gap-1.5"
                title="Permanently delete all audit log records from database"
              >
                <Trash2 className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>Clear All Logs</span>
              </button>
            )}
          </div>
        </div>

        {/* Audit Log Table */}
        <div className="overflow-y-auto overscroll-contain flex-1 min-h-0 p-4 bg-white">
          {filteredLogs.length === 0 ? (
            <div className="text-center py-12 text-[#111111] space-y-2">
              <FileText className="w-10 h-10 mx-auto text-[#F36B14]/60" />
              <p className="font-bold text-sm text-[#111111]">No audit logs available.</p>
              <p className="text-xs text-[#111111]/75 max-w-md mx-auto">
                {auditLogs.length === 0
                  ? 'The audit trail is now empty. All previous security activity records have been permanently removed.'
                  : 'No audit logs matching current search or filter criteria.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#F36B14]/20">
              <table className="w-full text-left text-xs border-collapse tabular-nums">
                <thead>
                  <tr className="border-b border-[#F36B14]/20 text-[#111111] uppercase text-[11px] font-bold tracking-wider bg-[#FFF1E6]">
                    <th className="py-2.5 px-3">Timestamp</th>
                    <th className="py-2.5 px-3">Actor &amp; Role</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F36B14]/12">
                  {paginatedLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#FFF1E6]/50 transition">
                      <td className="py-2.5 px-3 whitespace-nowrap text-[#111111] font-mono text-[11px]">
                        <div className="font-semibold">
                          {formatWat12hTime(log.timestamp)}
                        </div>
                        <div className="text-[10px] text-[#111111]/65">
                          {formatWatShortDate(log.timestamp)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-bold text-[#111111]">{log.actorName}</div>
                        <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] border mt-0.5 ${getRoleBadge(log.actorRole)}`}>
                          {log.actorRole}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="uppercase text-[10px] font-bold text-[#C2510A] tracking-wider">
                          {log.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[#111111] font-bold text-[11px]">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-3 text-[#111111]/85 max-w-md leading-normal">
                        {log.details}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </AdminModalFrame>

      {/* CLEAR ALL LOGS CONFIRMATION MODAL */}
      {showClearLogsModal && (
        <AdminModalFrame
          onClose={() => !isClearingLogs && setShowClearLogsModal(false)}
          closeDisabled={isClearingLogs}
          zIndexClass="z-[60]"
          title="Clear All Audit Logs"
          subtitle="Permanent Database Deletion"
          icon={<AlertTriangle className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="md"
          bodyClassName="p-5 space-y-4 text-xs"
          footer={
            <div className="w-full flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowClearLogsModal(false)}
                disabled={isClearingLogs}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearAllLogs}
                disabled={isClearingLogs}
                className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs gap-1.5"
              >
                {isClearingLogs ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Clearing...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear All Logs</span>
                  </>
                )}
              </button>
            </div>
          }
        >
          <div className="bg-[#FFF1E6] border border-[#F36B14]/40 rounded-xl p-3.5 space-y-2">
            <p className="text-xs font-bold text-[#111111] leading-relaxed">
              WARNING: You are about to permanently delete ALL audit log records from the system. This action cannot be undone.
            </p>
            <p className="text-[11px] text-[#111111]">
              Target: <span className="font-mono font-bold bg-white px-1.5 py-0.5 rounded border border-[#F36B14]/25">audit_logs</span> ({auditLogs.length} records)
            </p>
          </div>
        </AdminModalFrame>
      )}
    </>
  );
};
