import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  Search,
  RefreshCw,
  Download,
  Ticket,
  KeyRound,
  UserCheck,
  Users,
  Send,
  Clock,
  CheckCircle2,
  XCircle,
  Building2,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { CredentialManagementLedgerItem, CredentialManagementOverview } from '../../types';
import { formatWat12hDateTime } from '../../utils/watTime';

function sanitizeCsvCell(raw: unknown): string {
  const s = String(raw ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const formatted = formatWat12hDateTime(iso, { shortMonth: true, emptyLabel: '—' });
  return formatted === '—' ? '—' : formatted;
}

function StatusPill({ value }: { value: string }) {
  const norm = String(value || '').trim().toLowerCase();
  let cls = 'bg-[#111111]/5 border-[#111111]/15 text-[#111111]/75';
  if (
    ['approved', 'registered', 'voted', 'used', 'delivered', 'sent', 'active', 'unused', 'issued'].includes(
      norm
    )
  ) {
    cls = 'bg-emerald-50 border-emerald-200 text-emerald-800';
  } else if (['rejected', 'revoked', 'failed', 'expired', 'inactive'].includes(norm)) {
    cls = 'bg-red-50 border-red-200 text-red-700';
  } else if (
    ['pending', 'pending_approval', 'awaiting_approval', 'pending_review', 'queued', 'submitted', 'not_sent'].includes(
      norm
    )
  ) {
    cls = 'bg-[#FFF1E6] border-[#F36B14]/35 text-[#C2510A]';
  }
  return (
    <span
      className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wider whitespace-nowrap ${cls}`}
    >
      {String(value || '—').replace(/_/g, ' ')}
    </span>
  );
}

function CredentialTypeBadge({ type }: { type: CredentialManagementLedgerItem['credentialType'] }) {
  if (type === 'SCRATCH_CARD_ONLY') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#111111] text-white text-[10px] font-extrabold uppercase tracking-wider whitespace-nowrap">
        <Ticket className="w-3 h-3 text-[#F36B14]" />
        SCRATCH CARD ONLY
      </span>
    );
  }
  if (type === 'PHONE_LINKED_SCRATCH_CARD') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFF1E6] border border-[#F36B14]/35 text-[#C2510A] text-[10px] font-extrabold uppercase tracking-wider whitespace-nowrap">
        <Ticket className="w-3 h-3 text-[#F36B14]" />
        PHONE-LINKED CARD
      </span>
    );
  }
  if (type === 'REGISTRATION_INVITATION') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-extrabold uppercase tracking-wider whitespace-nowrap">
        <KeyRound className="w-3 h-3" />
        REG INVITATION (NOT VOTE)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-800 text-[10px] font-extrabold uppercase tracking-wider whitespace-nowrap">
      <UserCheck className="w-3 h-3" />
      NORMAL VOTER LOGIN
    </span>
  );
}

export const CredentialManagementPanel: React.FC = () => {
  const { authSession, election } = useVoting();

  const [electionId, setElectionId] = useState<string>('all');
  const [teamLeadId, setTeamLeadId] = useState<string>('all');
  const [registrationStatus, setRegistrationStatus] = useState<string>('all');
  const [cardStatus, setCardStatus] = useState<string>('ALL');
  const [smsStatus, setSmsStatus] = useState<string>('all');
  const [credentialType, setCredentialType] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');

  const [overview, setOverview] = useState<CredentialManagementOverview | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (!authSession.token) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (electionId && electionId !== 'all') params.set('electionId', electionId);
      if (teamLeadId && teamLeadId !== 'all') params.set('teamLeadId', teamLeadId);
      if (registrationStatus && registrationStatus !== 'all') {
        params.set('registrationStatus', registrationStatus);
      }
      if (cardStatus && cardStatus !== 'ALL') params.set('cardStatus', cardStatus);
      if (smsStatus && smsStatus !== 'all') params.set('smsStatus', smsStatus);
      if (credentialType && credentialType !== 'ALL') params.set('credentialType', credentialType);
      if (search.trim()) params.set('search', search.trim());

      const res = await fetch(
        `/api/admin/credential-management-overview?${params.toString()}`,
        {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${authSession.token}` },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Unable to load voter registration & credential overview.');
      }
      setOverview(data);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load credential management hub.');
    } finally {
      setIsLoading(false);
    }
  }, [
    authSession.token,
    electionId,
    teamLeadId,
    registrationStatus,
    cardStatus,
    smsStatus,
    credentialType,
    search,
  ]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    const onRefresh = () => void loadOverview();
    window.addEventListener('gvox_scratch_cards_sse', onRefresh);
    window.addEventListener('gvox_delegate_sse', onRefresh);
    return () => {
      window.removeEventListener('gvox_scratch_cards_sse', onRefresh);
      window.removeEventListener('gvox_delegate_sse', onRefresh);
    };
  }, [loadOverview]);

  const metrics = overview?.metrics;
  const records = overview?.records || [];

  const metricCards = useMemo(() => {
    const m = metrics;
    return [
      {
        label: 'Team Lead Delegates Submitted',
        value: m?.totalDelegatesSubmittedByTeamLeads ?? 0,
        icon: Users,
        tone: 'border-[#111111]/12 bg-white',
      },
      {
        label: 'Requests Awaiting Approval',
        value: m?.requestsAwaitingApproval ?? 0,
        icon: Clock,
        tone: 'border-[#F36B14]/35 bg-[#FFF1E6]/50',
      },
      {
        label: 'Approved Requests',
        value: m?.approvedRequests ?? 0,
        icon: CheckCircle2,
        tone: 'border-emerald-200 bg-emerald-50/50',
      },
      {
        label: 'Rejected Requests',
        value: m?.rejectedRequests ?? 0,
        icon: XCircle,
        tone: 'border-red-200 bg-red-50/40',
      },
      {
        label: 'Scratch Cards Generated',
        value: m?.scratchCardsGenerated ?? 0,
        icon: Ticket,
        tone: 'border-[#111111]/12 bg-white',
      },
      {
        label: 'Cards Awaiting SMS Distribution',
        value: m?.scratchCardsAwaitingDistribution ?? 0,
        icon: Clock,
        tone: 'border-amber-200 bg-amber-50/50',
      },
      {
        label: 'Scratch Cards Sent via SMS',
        value: m?.scratchCardsSent ?? 0,
        icon: Send,
        tone: 'border-emerald-200 bg-emerald-50/50',
      },
      {
        label: 'Scratch Cards Used (Voted)',
        value: m?.scratchCardsUsed ?? 0,
        icon: ShieldCheck,
        tone: 'border-blue-200 bg-blue-50/50',
      },
      {
        label: 'Reg Invitations Generated',
        value: m?.registrationInvitationsGenerated ?? 0,
        icon: KeyRound,
        tone: 'border-[#111111]/12 bg-white',
      },
      {
        label: 'Reg Invitations Sent',
        value: m?.registrationInvitationsSent ?? 0,
        icon: Send,
        tone: 'border-emerald-200 bg-emerald-50/50',
      },
      {
        label: 'Reg Invitations Used',
        value: m?.registrationInvitationsUsed ?? 0,
        icon: CheckCircle2,
        tone: 'border-blue-200 bg-blue-50/50',
      },
      {
        label: 'Voters Self-Registered',
        value: m?.votersSelfRegistered ?? 0,
        icon: UserCheck,
        tone: 'border-emerald-200 bg-emerald-50/60',
      },
      {
        label: 'Voters Registered at Office',
        value: m?.votersRegisteredByOfficeStaff ?? 0,
        icon: Building2,
        tone: 'border-[#F36B14]/30 bg-[#FFFBF7]',
      },
    ];
  }, [metrics]);

  const handleExportCsv = () => {
    const headers = [
      'Credential Type',
      'Election',
      'Delegate / Voter Name',
      'Phone',
      'Email',
      'Department / Unit',
      'Team Lead / Staff',
      'Reference',
      'Voter ID',
      'Approval Status',
      'Credential Status',
      'SMS Status',
      'Registration Status',
      'Masked Code',
      'Updated At',
    ];
    const rows = records.map((r) =>
      [
        r.credentialType,
        r.electionTitle,
        r.delegateName,
        r.phone,
        r.email || '',
        r.department || '',
        r.teamLeadName || r.registeredBy || '',
        r.requestReference,
        r.linkedVoterId || '',
        r.approvalStatus,
        r.credentialStatus,
        r.smsStatus,
        r.registrationStatus,
        r.maskedSerial || '',
        r.updatedAt || r.createdAt,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
    const csv = `\uFEFF${[headers.map(sanitizeCsvCell).join(','), ...rows].join('\r\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gvox_credential_ledger_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="bg-white border border-[#F36B14]/25 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#FFF1E6] border border-[#F36B14]/30 text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>Unified Electoral Audit &amp; Credential Hub</span>
              </span>
              {election?.title && (
                <span className="text-[11px] font-bold text-[#111111]/65 truncate max-w-xs">
                  Active: {election.title}
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-black text-[#111111] tracking-tight">
              VOTER REGISTRATION &amp; CREDENTIAL MANAGEMENT
            </h2>
            <p className="text-xs text-[#111111]/70 max-w-3xl">
              Live audit ledger separating anonymous bulk scratch cards, phone-linked delegate scratch cards, registration invitation codes (GVX), and office staff voter registrations without exposing confidential card codes.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => void loadOverview()}
              disabled={isLoading}
              className="admin-cmd-btn admin-cmd-btn-surface min-h-[40px] px-3.5 py-2 text-xs font-bold gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#F36B14] ${isLoading ? 'animate-spin' : ''}`} />
              <span>Sync Metrics</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={records.length === 0}
              className="admin-cmd-btn admin-cmd-btn-orange min-h-[40px] px-3.5 py-2 text-xs font-extrabold gap-1.5 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Filtered CSV</span>
            </button>
          </div>
        </div>

        {/* 13 Live Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 pt-1">
          {metricCards.map((card) => {
            const IconComp = card.icon;
            return (
              <div
                key={card.label}
                className={`rounded-xl border p-3.5 shadow-2xs flex flex-col justify-between gap-1.5 ${card.tone}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#111111]/65 leading-tight">
                    {card.label}
                  </span>
                  <IconComp className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                </div>
                <p className="text-xl sm:text-2xl font-mono font-black text-[#111111] tabular-nums">
                  {card.value.toLocaleString()}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Search & Multi-Criteria Filter Bar */}
      <section className="bg-white border border-[#111111]/10 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
          <div className="relative sm:col-span-2 lg:col-span-1 xl:col-span-2">
            <Search className="w-4 h-4 text-[#F36B14] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search delegate, voter, phone, Voter ID, or ref..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#111111]/15 text-xs focus:outline-none focus:border-[#F36B14]"
            />
          </div>

          <select
            aria-label="Filter by election"
            value={electionId}
            onChange={(e) => setElectionId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#111111]/15 text-xs font-bold bg-white focus:outline-none focus:border-[#F36B14]"
          >
            <option value="all">All Elections</option>
            {(overview?.filters?.elections || []).map((el) => (
              <option key={el.id} value={el.id}>
                {el.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Team Lead"
            value={teamLeadId}
            onChange={(e) => setTeamLeadId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#111111]/15 text-xs font-bold bg-white focus:outline-none focus:border-[#F36B14]"
          >
            <option value="all">All Team Leads</option>
            {(overview?.filters?.teamLeads || []).map((tl) => (
              <option key={tl.id} value={tl.id}>
                {tl.fullName} ({tl.community})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by credential type"
            value={credentialType}
            onChange={(e) => setCredentialType(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#111111]/15 text-xs font-bold bg-white focus:outline-none focus:border-[#F36B14]"
          >
            <option value="ALL">All Credential Types</option>
            <option value="SCRATCH_CARD_ONLY">Scratch Card Only</option>
            <option value="PHONE_LINKED_SCRATCH_CARD">Phone-Linked Scratch Card</option>
            <option value="REGISTRATION_INVITATION">Registration Invitation (GVX)</option>
            <option value="NORMAL_VOTER_LOGIN">Normal Registered Voter</option>
          </select>

          <div className="grid grid-cols-3 gap-1.5 sm:col-span-2 lg:col-span-3 xl:col-span-1">
            <select
              aria-label="Filter by registration status"
              value={registrationStatus}
              onChange={(e) => setRegistrationStatus(e.target.value)}
              className="px-2 py-2 rounded-xl border border-[#111111]/15 text-[11px] font-bold bg-white"
            >
              <option value="all">Reg: All</option>
              <option value="registered">Registered</option>
              <option value="voted">Voted</option>
              <option value="awaiting_approval">Awaiting Approval</option>
              <option value="scratch_card_allocated">Card Allocated</option>
              <option value="rejected">Rejected</option>
            </select>

            <select
              aria-label="Filter by card or credential status"
              value={cardStatus}
              onChange={(e) => setCardStatus(e.target.value)}
              className="px-2 py-2 rounded-xl border border-[#111111]/15 text-[11px] font-bold bg-white"
            >
              <option value="ALL">Cred: All</option>
              <option value="UNUSED">Unused</option>
              <option value="USED">Used</option>
              <option value="ISSUED">Issued</option>
              <option value="REVOKED">Revoked</option>
              <option value="PENDING_APPROVAL">Pending</option>
            </select>

            <select
              aria-label="Filter by SMS status"
              value={smsStatus}
              onChange={(e) => setSmsStatus(e.target.value)}
              className="px-2 py-2 rounded-xl border border-[#111111]/15 text-[11px] font-bold bg-white"
            >
              <option value="all">SMS: All</option>
              <option value="delivered">Delivered</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
              <option value="not_sent">Not Sent</option>
              <option value="pending">Pending</option>
            </select>
          </div>
        </div>

        {/* Ledger Table */}
        <div className="border border-[#111111]/12 rounded-xl overflow-hidden">
          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#111111] text-white z-10">
                <tr className="text-[11px] font-extrabold uppercase tracking-wider">
                  <th className="py-3 px-3.5">Credential Type</th>
                  <th className="py-3 px-3.5">Delegate / Voter</th>
                  <th className="py-3 px-3.5">Election &amp; Source</th>
                  <th className="py-3 px-3.5">Ref / Voter ID</th>
                  <th className="py-3 px-3.5">Approval</th>
                  <th className="py-3 px-3.5">Credential</th>
                  <th className="py-3 px-3.5">SMS Status</th>
                  <th className="py-3 px-3.5">Registration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#111111]/8">
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-[#111111]/60">
                      {isLoading
                        ? 'Synchronizing credential ledger...'
                        : 'No registration or credential records match the current filters.'}
                    </td>
                  </tr>
                ) : (
                  records.map((row) => (
                    <tr key={row.id} className="hover:bg-[#FFFBF7]">
                      <td className="py-3 px-3.5">
                        <CredentialTypeBadge type={row.credentialType} />
                      </td>
                      <td className="py-3 px-3.5">
                        <div className="font-bold text-[#111111]">{row.delegateName}</div>
                        <div className="font-mono text-[11px] text-[#111111]/70">{row.phone}</div>
                        {(row.email || row.department) && (
                          <div className="text-[10px] text-[#C2510A] truncate max-w-[200px]">
                            {[row.department, row.email].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3.5">
                        <div className="font-semibold text-[#111111] max-w-[200px] truncate">
                          {row.electionTitle}
                        </div>
                        <div className="text-[11px] text-[#111111]/65">
                          {row.teamLeadName || row.registeredBy || 'Administrator'}
                        </div>
                      </td>
                      <td className="py-3 px-3.5 font-mono text-[11px]">
                        <div className="font-bold text-[#111111]">{row.requestReference || '—'}</div>
                        {row.linkedVoterId && (
                          <div className="text-emerald-800 font-bold">Voter: {row.linkedVoterId}</div>
                        )}
                        {row.maskedSerial && (
                          <div className="text-[#C2510A]">{row.maskedSerial}</div>
                        )}
                      </td>
                      <td className="py-3 px-3.5">
                        <StatusPill value={row.approvalStatus} />
                      </td>
                      <td className="py-3 px-3.5">
                        <StatusPill value={row.credentialStatus} />
                      </td>
                      <td className="py-3 px-3.5">
                        <StatusPill value={row.smsStatus} />
                      </td>
                      <td className="py-3 px-3.5">
                        <StatusPill value={row.registrationStatus} />
                        <div className="text-[10px] text-[#111111]/55 mt-0.5 tabular-nums">
                          {formatDateTime(row.updatedAt || row.createdAt)}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
