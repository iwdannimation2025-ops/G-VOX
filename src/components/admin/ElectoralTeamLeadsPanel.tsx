import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  UserPlus,
  Search,
  RefreshCw,
  KeyRound,
  Ban,
  CheckCircle2,
  ShieldAlert,
  History,
  Copy,
  Check,
  Send,
  MapPin,
  Phone,
  Award,
  FileSpreadsheet,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { DelegateSubmission, ElectoralTeamLead } from '../../types';
import { formatNigerianPhone, isValidNigerianPhone } from '../../utils/phoneUtils';
import { AdminModalFrame } from './AdminModalFrame';
import {
  INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
  getExclusiveRegistrationWorkflowConfig,
} from '../../utils/votingModeUtils';
import { InactiveWorkflowBanner } from '../common/InactiveWorkflowBanner';

export const ElectoralTeamLeadsPanel: React.FC = () => {
  const { authSession, election, elections, notifyCrudFeedback } = useVoting();

  const [teamLeads, setTeamLeads] = useState<ElectoralTeamLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'revoked'>('all');

  // Create Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [community, setCommunity] = useState('');
  const [selectedElectionId, setSelectedElectionId] = useState(election?.id || '');
  const [sendSmsOnCreate, setSendSmsOnCreate] = useState(true);
  const [formError, setFormError] = useState('');

  // One-time Issued Code Reveal Modal
  const [issuedCodeModal, setIssuedCodeModal] = useState<{
    teamLeadName: string;
    phone: string;
    community: string;
    authorizationCode: string;
    expiresAt: string;
    smsMessage: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Submission History Modal
  const [historyModalLead, setHistoryModalLead] = useState<ElectoralTeamLead | null>(null);
  const [leadSubmissions, setLeadSubmissions] = useState<DelegateSubmission[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedElectionId && election?.id) {
      setSelectedElectionId(election.id);
    }
  }, [election?.id, selectedElectionId]);

  const fetchTeamLeads = useCallback(async () => {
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
    } catch {
      // silent background error
    } finally {
      setLoading(false);
    }
  }, [authSession.token]);

  useEffect(() => {
    void fetchTeamLeads();
  }, [fetchTeamLeads]);

  useEffect(() => {
    const handleSse = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (
        detail?.type === 'team_lead_created' ||
        detail?.type === 'team_lead_updated' ||
        detail?.type === 'delegate_submission_updated'
      ) {
        void fetchTeamLeads();
      }
    };
    window.addEventListener('gvox_delegate_sse', handleSse);
    return () => window.removeEventListener('gvox_delegate_sse', handleSse);
  }, [fetchTeamLeads]);

  const filteredLeads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return teamLeads.filter((lead) => {
      if (statusFilter !== 'all' && lead.status !== statusFilter) return false;
      if (!q) return true;
      return (
        lead.fullName.toLowerCase().includes(q) ||
        lead.phone.toLowerCase().includes(q) ||
        lead.community.toLowerCase().includes(q) ||
        (lead.electionTitle || '').toLowerCase().includes(q)
      );
    });
  }, [teamLeads, searchTerm, statusFilter]);

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!fullName.trim() || fullName.trim().length < 2) {
      setFormError('Full name is required.');
      return;
    }
    if (!isValidNigerianPhone(phone)) {
      setFormError('Enter a valid Nigerian mobile number (e.g. 08012345678 or +2348012345678).');
      return;
    }
    if (!community.trim() || community.trim().length < 2) {
      setFormError('Community or Electoral Area is required.');
      return;
    }
    if (!selectedElectionId) {
      setFormError('Please assign an election to this Electoral Team Lead.');
      return;
    }

    setCreating(true);
    try {
      const res = await fetch('/api/admin/team-leads', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.token || ''}`,
        },
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: formatNigerianPhone(phone),
          community: community.trim(),
          electionId: selectedElectionId,
          sendSms: sendSmsOnCreate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setFormError(data.message || 'Failed to create Electoral Team Lead.');
        return;
      }

      setShowCreateModal(false);
      setFullName('');
      setPhone('');
      setCommunity('');
      notifyCrudFeedback('success', data.message || 'Electoral Team Lead created and authorized.');
      await fetchTeamLeads();

      const revealedCode = data.oneTimeAccessCode || data.authorizationCode;
      if (revealedCode && data.teamLead) {
        setIssuedCodeModal({
          teamLeadName: data.teamLead.fullName,
          phone: data.teamLead.phone,
          community: data.teamLead.community,
          authorizationCode: revealedCode,
          expiresAt: data.teamLead.latestAccessCodeExpiresAt || data.codeMeta?.expiresAt || '',
          smsMessage: data.smsResult?.message || (data.smsResult?.sandboxMode ? 'Queued in Server SMS Sandbox.' : 'Dispatched.'),
        });
      }
    } catch (err: any) {
      setFormError(err?.message || 'Unable to reach server.');
    } finally {
      setCreating(false);
    }
  };

  const handleGenerateNewCode = async (lead: ElectoralTeamLead) => {
    setActionBusyId(lead.id);
    try {
      const res = await fetch(`/api/admin/team-leads/${encodeURIComponent(lead.id)}/generate-code`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.token || ''}`,
        },
        body: JSON.stringify({ sendSms: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        notifyCrudFeedback('error', data.message || 'Unable to generate new authorization code.');
        return;
      }
      notifyCrudFeedback('success', data.message || 'Single-use authorization code generated.');
      await fetchTeamLeads();
      const revealedCode = data.oneTimeAccessCode || data.authorizationCode;
      if (revealedCode) {
        setIssuedCodeModal({
          teamLeadName: lead.fullName,
          phone: lead.phone,
          community: lead.community,
          authorizationCode: revealedCode,
          expiresAt: data.codeMeta?.expiresAt || '',
          smsMessage: data.smsResult?.message || (data.smsResult?.sandboxMode ? 'Queued in Server SMS Sandbox.' : 'Dispatched.'),
        });
      }
    } finally {
      setActionBusyId(null);
    }
  };

  const handleUpdateStatus = async (
    lead: ElectoralTeamLead,
    nextStatus: 'active' | 'suspended' | 'revoked'
  ) => {
    setActionBusyId(lead.id);
    try {
      const res = await fetch(`/api/admin/team-leads/${encodeURIComponent(lead.id)}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.token || ''}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        notifyCrudFeedback('error', data.message || 'Unable to update Team Lead status.');
        return;
      }
      notifyCrudFeedback('success', data.message || `Team Lead updated to ${nextStatus}.`);
      await fetchTeamLeads();
    } finally {
      setActionBusyId(null);
    }
  };

  const handleViewHistory = async (lead: ElectoralTeamLead) => {
    setHistoryModalLead(lead);
    setLoadingHistory(true);
    setLeadSubmissions([]);
    try {
      const res = await fetch(
        `/api/admin/team-leads/${encodeURIComponent(lead.id)}/submissions`,
        {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${authSession.token || ''}` },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setLeadSubmissions(Array.isArray(data.submissions) ? data.submissions : []);
      }
    } finally {
      setLoadingHistory(false);
    }
  };

  const renderLeadStatusBadge = (status: ElectoralTeamLead['status']) => {
    if (status === 'active') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
          <CheckCircle2 className="w-3 h-3" />
          Active
        </span>
      );
    }
    if (status === 'suspended') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
          <ShieldAlert className="w-3 h-3" />
          Suspended
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-red-800 text-[11px] font-bold">
        <Ban className="w-3 h-3" />
        Revoked
      </span>
    );
  };

  const electionList = elections.length > 0 ? elections : election ? [election] : [];
  const workflowCfg = getExclusiveRegistrationWorkflowConfig(election?.votingAuthMode);

  return (
    <div className="space-y-5">
      {!workflowCfg.allowTeamLeadPortal && (
        <InactiveWorkflowBanner
          votingAuthMode={election?.votingAuthMode}
          electionTitle={election?.title}
          processLabel="Electoral Team Lead Management"
        />
      )}
      {/* Header Toolbar */}
      <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-base sm:text-lg font-extrabold text-[#111111]">
            Electoral Team Leads Directory ({teamLeads.length})
          </h3>
          <p className="text-xs text-[#111111]/70 mt-0.5">
            Authorize community Team Leads with unique single-use SMS codes scoped to a single assigned election and community.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void fetchTeamLeads()}
            className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#F36B14]" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            disabled={!workflowCfg.allowTeamLeadPortal}
            title={!workflowCfg.allowTeamLeadPortal ? INACTIVE_REGISTRATION_WORKFLOW_MESSAGE : undefined}
            onClick={() => {
              if (!workflowCfg.allowTeamLeadPortal) return;
              setFormError('');
              setShowCreateModal(true);
            }}
            className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-extrabold gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <UserPlus className="w-4 h-4" />
            <span>Create &amp; Authorize Team Lead</span>
          </button>
        </div>
      </div>

      {/* Filter Strip */}
      <div className="bg-white border border-[#111111]/10 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[#111111]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by Team Lead name, phone, community, or election..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#111111]/15 text-xs sm:text-sm focus:outline-none focus:border-[#F36B14]"
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(['all', 'active', 'suspended', 'revoked'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-2 rounded-xl text-xs font-bold capitalize border transition cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#111111] text-white border-[#111111]'
                  : 'bg-[#FFFBF7] text-[#111111] border-[#111111]/12 hover:border-[#F36B14]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Team Leads Table / Cards */}
      <div className="bg-white border border-[#F36B14]/20 rounded-2xl shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs font-semibold text-[#111111]/70">
            Loading Electoral Team Leads...
          </div>
        ) : filteredLeads.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <KeyRound className="w-8 h-8 text-[#F36B14]/45 mx-auto" />
            <p className="text-sm font-bold text-[#111111]">No Electoral Team Leads found</p>
            <p className="text-xs text-[#111111]/65 max-w-md mx-auto">
              Authorize a community Electoral Team Lead to generate a unique single-use access code and receive community delegate lists.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#111111] text-white text-[11px] font-extrabold uppercase tracking-wider">
                    <th className="py-3.5 px-4">Team Lead</th>
                    <th className="py-3.5 px-4">Community / Area</th>
                    <th className="py-3.5 px-4">Assigned Election</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Access Code</th>
                    <th className="py-3.5 px-4 text-right">Submissions</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111111]/8 text-xs">
                  {filteredLeads.map((lead) => {
                    const busy = actionBusyId === lead.id;
                    return (
                      <tr key={lead.id} className="hover:bg-[#FFFBF7] transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-extrabold text-[#111111]">{lead.fullName}</div>
                          <div className="font-mono text-[11px] text-[#111111]/70 mt-0.5">
                            {lead.phone}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-[#111111]">{lead.community}</td>
                        <td className="py-3.5 px-4">
                          <span className="font-semibold text-[#111111] line-clamp-2">
                            {lead.electionTitle || lead.electionId}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">{renderLeadStatusBadge(lead.status)}</td>
                        <td className="py-3.5 px-4">
                          {lead.latestAccessCodeStatus && lead.latestAccessCodeStatus !== 'none' ? (
                            <div className="space-y-0.5">
                              <span className="font-mono font-bold text-[11px] text-[#111111] uppercase">
                                {lead.latestAccessCodeStatus} · {lead.latestAccessCodeMasked || '****'}
                              </span>
                              {lead.latestAccessCodeExpiresAt && (
                                <div className="text-[10px] text-[#111111]/60">
                                  Exp: {new Date(lead.latestAccessCodeExpiresAt).toLocaleDateString()}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-[#111111]/50">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          <div className="font-extrabold text-[#111111]">
                            {lead.submissionCount ?? 0} lists
                          </div>
                          <div className="text-[11px] text-[#C2510A] font-semibold">
                            {(lead.submittedDelegatesCount ?? 0).toLocaleString()} delegates
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleViewHistory(lead)}
                              title="View submission history"
                              className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1.5 text-[11px] font-bold gap-1"
                            >
                              <History className="w-3.5 h-3.5 text-[#F36B14]" />
                              <span>History</span>
                            </button>
                            {lead.status !== 'revoked' && (
                              <button
                                type="button"
                                disabled={busy || !workflowCfg.allowTeamLeadPortal}
                                onClick={() => void handleGenerateNewCode(lead)}
                                title={
                                  !workflowCfg.allowTeamLeadPortal
                                    ? INACTIVE_REGISTRATION_WORKFLOW_MESSAGE
                                    : 'Generate fresh single-use authorization code & send via SMS'
                                }
                                className="admin-cmd-btn admin-cmd-btn-soft px-2.5 py-1.5 text-[11px] font-bold gap-1 disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                <KeyRound className="w-3.5 h-3.5 text-[#F36B14]" />
                                <span>New Code</span>
                              </button>
                            )}
                            {lead.status === 'active' ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUpdateStatus(lead, 'suspended')}
                                className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1.5 text-[11px] font-bold text-amber-800"
                              >
                                Suspend
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUpdateStatus(lead, 'active')}
                                className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1.5 text-[11px] font-bold text-emerald-800"
                              >
                                Reactivate
                              </button>
                            )}
                            {lead.status !== 'revoked' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUpdateStatus(lead, 'revoked')}
                                className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1.5 text-[11px] font-bold text-red-700"
                              >
                                Revoke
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

            {/* Mobile / Tablet Card Layout */}
            <div className="lg:hidden divide-y divide-[#111111]/10">
              {filteredLeads.map((lead) => {
                const busy = actionBusyId === lead.id;
                return (
                  <div key={lead.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="text-sm font-extrabold text-[#111111] truncate">
                          {lead.fullName}
                        </h4>
                        <p className="text-xs font-mono text-[#111111]/70">{lead.phone}</p>
                      </div>
                      {renderLeadStatusBadge(lead.status)}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-[#FFFBF7] rounded-xl p-3 border border-[#F36B14]/15">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-[#C2510A] block">
                          Community
                        </span>
                        <span className="font-bold text-[#111111]">{lead.community}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-[#C2510A] block">
                          Submissions
                        </span>
                        <span className="font-mono font-bold text-[#111111]">
                          {lead.submissionCount ?? 0} ({(lead.submittedDelegatesCount ?? 0).toLocaleString()} del.)
                        </span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-[10px] font-bold uppercase text-[#C2510A] block">
                          Assigned Election
                        </span>
                        <span className="font-semibold text-[#111111]">
                          {lead.electionTitle || lead.electionId}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleViewHistory(lead)}
                        className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-xs font-bold gap-1"
                      >
                        <History className="w-3.5 h-3.5 text-[#F36B14]" />
                        History
                      </button>
                      {lead.status !== 'revoked' && (
                        <button
                          type="button"
                          disabled={busy || !workflowCfg.allowTeamLeadPortal}
                          title={!workflowCfg.allowTeamLeadPortal ? INACTIVE_REGISTRATION_WORKFLOW_MESSAGE : undefined}
                          onClick={() => void handleGenerateNewCode(lead)}
                          className="admin-cmd-btn admin-cmd-btn-soft px-3 py-1.5 text-xs font-bold gap-1 disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-[#F36B14]" />
                          New Code
                        </button>
                      )}
                      {lead.status === 'active' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleUpdateStatus(lead, 'suspended')}
                          className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-xs font-bold text-amber-800"
                        >
                          Suspend
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleUpdateStatus(lead, 'active')}
                          className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-xs font-bold text-emerald-800"
                        >
                          Reactivate
                        </button>
                      )}
                      {lead.status !== 'revoked' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleUpdateStatus(lead, 'revoked')}
                          className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-xs font-bold text-red-700"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Create & Authorize Team Lead Modal */}
      {showCreateModal && (
        <AdminModalFrame
          onClose={() => setShowCreateModal(false)}
          title="Authorize New Electoral Team Lead"
          subtitle="Creates an isolated Team Lead account and generates a unique single-use authorization code"
          icon={<UserPlus className="w-5 h-5" />}
          defaultSize="lg"
          footer={
            <div className="w-full flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="create-team-lead-form"
                disabled={creating}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-extrabold gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{creating ? 'Authorizing...' : 'Authorize & Issue Code'}</span>
              </button>
            </div>
          }
        >
          <form id="create-team-lead-form" onSubmit={handleCreateLead} className="space-y-4">
            {formError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-800">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#111111]">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Amina Bello"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm focus:outline-none focus:border-[#F36B14]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#111111] flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-[#F36B14]" />
                Mobile Phone Number (Nigerian Format) *
              </label>
              <input
                type="tel"
                required
                data-keep-case="true"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 08031234567 or +2348031234567"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm font-mono focus:outline-none focus:border-[#F36B14]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#111111] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#F36B14]" />
                Community / Electoral Area *
              </label>
              <input
                type="text"
                required
                value={community}
                onChange={(e) => setCommunity(e.target.value)}
                placeholder="e.g. Ward 04 Central Community"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm focus:outline-none focus:border-[#F36B14]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#111111] flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-[#F36B14]" />
                Assigned Election *
              </label>
              <select
                required
                value={selectedElectionId}
                onChange={(e) => setSelectedElectionId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm font-semibold bg-white focus:outline-none focus:border-[#F36B14]"
              >
                {electionList.map((el) => (
                  <option key={el.id} value={el.id}>
                    {el.title} ({el.status.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2.5 p-3 rounded-xl border border-[#F36B14]/20 bg-[#FFFBF7] cursor-pointer text-xs font-bold text-[#111111]">
              <input
                type="checkbox"
                checked={sendSmsOnCreate}
                onChange={(e) => setSendSmsOnCreate(e.target.checked)}
                className="w-4 h-4 accent-[#F36B14]"
              />
              <span>Dispatch unique single-use authorization code via SMS gateway immediately</span>
            </label>
          </form>
        </AdminModalFrame>
      )}

      {/* One-Time Issued Code Modal */}
      {issuedCodeModal && (
        <AdminModalFrame
          onClose={() => {
            setIssuedCodeModal(null);
            setCopiedCode(false);
          }}
          title="Single-Use Authorization Code Issued"
          subtitle="Copy or verify SMS delivery now — this plaintext code is hashed and will not be shown again"
          icon={<KeyRound className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="md"
          footer={
            <div className="w-full flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setIssuedCodeModal(null);
                  setCopiedCode(false);
                }}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-bold"
              >
                Done
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-[#F36B14]/25 bg-[#FFF1E6]/60 p-4 space-y-2 text-xs">
              <div className="font-extrabold text-[#111111] text-sm">
                {issuedCodeModal.teamLeadName}
              </div>
              <div className="font-mono text-[#111111]/75">
                {issuedCodeModal.phone} · {issuedCodeModal.community}
              </div>
              <div className="text-[11px] text-[#C2510A] font-semibold">
                SMS Gateway Status: {issuedCodeModal.smsMessage}
              </div>
            </div>

            <div className="rounded-xl border-2 border-dashed border-[#F36B14] bg-white p-4 text-center space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                Single-Use Team Lead Authorization Code
              </p>
              <div
                data-keep-case="true"
                className="text-xl sm:text-2xl font-mono font-black tracking-widest text-[#111111] select-all"
              >
                {issuedCodeModal.authorizationCode}
              </div>
              {issuedCodeModal.expiresAt && (
                <p className="text-[11px] text-[#111111]/65">
                  Expires: {new Date(issuedCodeModal.expiresAt).toLocaleString()}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(issuedCodeModal.authorizationCode);
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 2500);
                }}
                className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-1.5 text-xs font-bold gap-1.5 mx-auto mt-1"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Copied to Clipboard</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>Copy Authorization Code</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </AdminModalFrame>
      )}

      {/* Submission History Modal */}
      {historyModalLead && (
        <AdminModalFrame
          onClose={() => setHistoryModalLead(null)}
          title={`Submission History — ${historyModalLead.fullName}`}
          subtitle={`${historyModalLead.community} · ${historyModalLead.electionTitle || ''}`}
          icon={<FileSpreadsheet className="w-5 h-5" />}
          defaultSize="2xl"
          footer={
            <div className="w-full flex justify-end">
              <button
                type="button"
                onClick={() => setHistoryModalLead(null)}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-bold"
              >
                Close
              </button>
            </div>
          }
        >
          {loadingHistory ? (
            <div className="py-10 text-center text-xs font-semibold text-[#111111]/70">
              Loading Team Lead submissions...
            </div>
          ) : leadSubmissions.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#111111]/65">
              This Team Lead has not created or submitted any delegate lists yet.
            </div>
          ) : (
            <div className="space-y-3">
              {leadSubmissions.map((sub) => (
                <div
                  key={sub.id}
                  className="rounded-xl border border-[#111111]/12 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FFFBF7]"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-extrabold text-[#111111]">
                        {sub.submissionReference}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white border border-black/10 text-[10px] font-bold uppercase">
                        {sub.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-[#111111]/75">
                      Requested: {sub.targetQuantity} · Submitted: {sub.submittedCount} · Valid: {sub.validCount}
                    </p>
                    {sub.rejectionReason && (
                      <p className="text-[11px] font-semibold text-red-700">
                        Reason: {sub.rejectionReason}
                      </p>
                    )}
                  </div>
                  <div className="text-right text-[11px] font-mono text-[#111111]/65 shrink-0">
                    {new Date(sub.submittedAt || sub.updatedAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </AdminModalFrame>
      )}
    </div>
  );
};
