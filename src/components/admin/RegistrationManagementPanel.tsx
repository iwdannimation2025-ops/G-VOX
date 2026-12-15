import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  Save,
  RefreshCw,
  MessageSquare,
  Clock,
  Users,
  AlertTriangle,
  CheckCircle2,
  Inbox,
  Trash2,
  Sliders,
  Lock,
  Radio,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { RegistrationSettings } from '../../types';
import { AdminModalFrame } from './AdminModalFrame';
import {
  INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
  getExclusiveRegistrationWorkflowConfig,
} from '../../utils/votingModeUtils';
import { InactiveWorkflowBanner } from '../common/InactiveWorkflowBanner';
import { formatWat12hDateTime } from '../../utils/watTime';

interface SandboxSmsMessage {
  id: string;
  to: string;
  body: string;
  provider: string;
  providerMessageId: string;
  createdAt: string;
}

export const RegistrationManagementPanel: React.FC = () => {
  const {
    authSession,
    election,
    registrationSettings,
    refreshRegistrationSettings,
    updateRegistrationSettings,
    notifyCrudFeedback,
  } = useVoting();
  const wf = getExclusiveRegistrationWorkflowConfig(election?.votingAuthMode);

  const [formState, setFormState] = useState<RegistrationSettings>(registrationSettings);
  const [saving, setSaving] = useState(false);
  const [togglingChannel, setTogglingChannel] = useState<'staff' | 'community' | null>(null);
  const [showOutboxModal, setShowOutboxModal] = useState(false);
  const [outboxMessages, setOutboxMessages] = useState<SandboxSmsMessage[]>([]);
  const [loadingOutbox, setLoadingOutbox] = useState(false);

  useEffect(() => {
    setFormState(registrationSettings);
  }, [registrationSettings]);

  useEffect(() => {
    void refreshRegistrationSettings();
  }, [refreshRegistrationSettings]);

  const handleQuickChannelToggle = async (channel: 'staff' | 'community') => {
    setTogglingChannel(channel);
    try {
      const nextVal =
        channel === 'staff'
          ? !formState.staffRegistrationEnabled
          : !formState.communityDelegateRegistrationEnabled;
      const payload =
        channel === 'staff'
          ? { staffRegistrationEnabled: nextVal }
          : { communityDelegateRegistrationEnabled: nextVal };
      await updateRegistrationSettings(payload);
    } finally {
      setTogglingChannel(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateRegistrationSettings({
        staffRegistrationEnabled: formState.staffRegistrationEnabled,
        communityDelegateRegistrationEnabled: formState.communityDelegateRegistrationEnabled,
        teamLeadCodeExpiryHours: Number(formState.teamLeadCodeExpiryHours) || 48,
        delegateCodeExpiryHours: Number(formState.delegateCodeExpiryHours) || 72,
        requireOtpVerification: false,
        otpExpiryMinutes: Number(formState.otpExpiryMinutes) || 10,
        requireAdminApprovalForSelfRegisteredVoters: Boolean(
          formState.requireAdminApprovalForSelfRegisteredVoters
        ),
        maxDelegatesPerSubmission: Math.min(
          5000,
          Math.max(1, Number(formState.maxDelegatesPerSubmission) || 5000)
        ),
        smsBatchSize: Math.min(200, Math.max(10, Number(formState.smsBatchSize) || 50)),
        smsBatchRatePerSecond: Math.min(100, Math.max(1, Number(formState.smsBatchRatePerSecond) || 20)),
      });
    } finally {
      setSaving(false);
    }
  };

  const fetchOutbox = async () => {
    if (!authSession.token) return;
    setLoadingOutbox(true);
    try {
      const res = await fetch('/api/admin/sms-sandbox-outbox', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authSession.token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setOutboxMessages(Array.isArray(data.messages) ? data.messages : []);
      }
    } catch {
      notifyCrudFeedback('error', 'Failed to load SMS sandbox outbox.');
    } finally {
      setLoadingOutbox(false);
    }
  };

  const clearOutbox = async () => {
    if (!authSession.token) return;
    try {
      const res = await fetch('/api/admin/sms-sandbox-outbox', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authSession.token}` },
      });
      if (res.ok) {
        setOutboxMessages([]);
        notifyCrudFeedback('success', 'Sandbox SMS outbox cleared.');
      }
    } catch {
      notifyCrudFeedback('error', 'Unable to clear sandbox SMS outbox.');
    }
  };

  const staffOn = formState.staffRegistrationEnabled;
  const communityOn = formState.communityDelegateRegistrationEnabled;

  const channelSummary =
    staffOn && communityOn
      ? {
          title: 'Dual Registration Active (Staff + Community Delegates)',
          description:
            'Both Staff-Assisted Voter Registration and Community Delegate Self-Registration channels are active and accepting registrations.',
          tone: 'border-emerald-200 bg-emerald-50 text-emerald-950',
          badge: 'BOTH ACTIVE',
        }
      : staffOn && !communityOn
      ? {
          title: 'Staff-Assisted Registration Only',
          description:
            'Only authorized Staff Officers may register voters. Community Delegate portals and self-registration links are currently suspended.',
          tone: 'border-[#F36B14]/30 bg-[#FFF1E6] text-[#111111]',
          badge: 'STAFF ONLY',
        }
      : !staffOn && communityOn
      ? {
          title: 'Community Delegate Self-Registration Only',
          description:
            'Only verified Electoral Team Leads and invited Community Delegates may register. Staff-assisted voter desk registration is paused.',
          tone: 'border-[#F36B14]/30 bg-[#FFF1E6] text-[#111111]',
          badge: 'COMMUNITY ONLY',
        }
      : {
          title: 'All Voter Registrations Suspended',
          description:
            'Both Staff-Assisted Registration and Community Delegate Self-Registration are OFF. No new voter registrations can take place.',
          tone: 'border-red-200 bg-red-50 text-red-950',
          badge: 'ALL SUSPENDED',
        };

  return (
    <div className="space-y-5">
      {(!wf.allowOfficeVoterRegistration || !wf.allowDelegateSelfRegistrationInvitations) && (
        <InactiveWorkflowBanner
          votingAuthMode={election?.votingAuthMode}
          electionTitle={election?.title}
          processLabel="Office Voter & Delegate Invitation Registration Channels"
        />
      )}

      {/* Live Channel Status Matrix Banner */}
      <div className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${channelSummary.tone}`}>
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-white/90 border border-black/10 flex items-center justify-center shrink-0">
            {!staffOn && !communityOn ? (
              <AlertTriangle className="w-5 h-5 text-red-600" />
            ) : (
              <Radio className="w-5 h-5 text-[#F36B14]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-extrabold tracking-tight">{channelSummary.title}</h3>
              <span className="px-2 py-0.5 rounded-md bg-white/90 border border-black/10 text-[10px] font-mono font-extrabold tracking-wider uppercase">
                {channelSummary.badge}
              </span>
            </div>
            <p className="text-xs opacity-85 mt-1 leading-relaxed">{channelSummary.description}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refreshRegistrationSettings()}
          className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5 shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#F36B14]" />
          <span>Refresh State</span>
        </button>
      </div>

      {/* Independent Registration Channel Switches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Channel 1: Staff-Assisted Voter Registration */}
        <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/25 flex items-center justify-center text-[#F36B14] shrink-0">
                  <Users className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                    Channel 1 · Accredited Desk
                  </p>
                  <h4 className="text-sm sm:text-base font-extrabold text-[#111111]">
                    Staff-Assisted Voter Registration
                  </h4>
                </div>
              </div>
              <p className="text-xs text-[#111111]/75 leading-relaxed pt-1">
                Controls whether accredited Electoral Staff Officers and Admins can enroll voters directly through the Voter Registration Desk and batch uploader.
              </p>
            </div>

            <button
              type="button"
              disabled={togglingChannel === 'staff' || !wf.allowOfficeVoterRegistration}
              title={!wf.allowOfficeVoterRegistration ? INACTIVE_REGISTRATION_WORKFLOW_MESSAGE : undefined}
              onClick={() => void handleQuickChannelToggle('staff')}
              aria-pressed={staffOn}
              className={`shrink-0 px-3.5 py-2 rounded-xl border text-xs font-extrabold inline-flex items-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed ${
                staffOn
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-xs'
                  : 'bg-[#111111]/5 hover:bg-[#111111]/10 text-[#111111] border-[#111111]/20'
              } ${wf.allowOfficeVoterRegistration ? 'cursor-pointer' : ''}`}
            >
              {staffOn ? (
                <ToggleRight className="w-5 h-5 text-white" />
              ) : (
                <ToggleLeft className="w-5 h-5 text-[#111111]/60" />
              )}
              <span>{staffOn ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          <div className="pt-3 border-t border-[#F36B14]/15 flex items-center justify-between text-xs">
            <span className="font-semibold text-[#111111]/70">Live Enforcement</span>
            <span
              className={`font-bold ${staffOn ? 'text-emerald-700' : 'text-red-700'}`}
            >
              {staffOn ? 'Accepting Staff Enrollments' : 'Desk Enrollment Locked'}
            </span>
          </div>
        </div>

        {/* Channel 2: Community Delegate Self-Registration */}
        <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/25 flex items-center justify-center text-[#F36B14] shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                    Channel 2 · Team Leads & Invites
                  </p>
                  <h4 className="text-sm sm:text-base font-extrabold text-[#111111]">
                    Community Delegate Self-Registration
                  </h4>
                </div>
              </div>
              <p className="text-xs text-[#111111]/75 leading-relaxed pt-1">
                Controls access to the Electoral Team Lead Portal and the Public Community Delegate Self-Registration page using cryptographic single-use SMS codes.
              </p>
            </div>

            <button
              type="button"
              disabled={togglingChannel === 'community' || !wf.allowDelegateSelfRegistrationInvitations}
              title={!wf.allowDelegateSelfRegistrationInvitations ? INACTIVE_REGISTRATION_WORKFLOW_MESSAGE : undefined}
              onClick={() => void handleQuickChannelToggle('community')}
              aria-pressed={communityOn}
              className={`shrink-0 px-3.5 py-2 rounded-xl border text-xs font-extrabold inline-flex items-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed ${
                communityOn
                  ? 'bg-[#F36B14] hover:bg-[#D95A0B] text-white border-[#C85007] shadow-xs'
                  : 'bg-[#111111]/5 hover:bg-[#111111]/10 text-[#111111] border-[#111111]/20'
              } ${wf.allowDelegateSelfRegistrationInvitations ? 'cursor-pointer' : ''}`}
            >
              {communityOn ? (
                <ToggleRight className="w-5 h-5 text-white" />
              ) : (
                <ToggleLeft className="w-5 h-5 text-[#111111]/60" />
              )}
              <span>{communityOn ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          <div className="pt-3 border-t border-[#F36B14]/15 flex items-center justify-between text-xs">
            <span className="font-semibold text-[#111111]/70">Live Enforcement</span>
            <span
              className={`font-bold ${communityOn ? 'text-emerald-700' : 'text-red-700'}`}
            >
              {communityOn ? 'Team Leads & Delegate Self-Reg Active' : 'Self-Registration Suspended'}
            </span>
          </div>
        </div>
      </div>

      {/* Security Policies, Expiry & SMS Gateway Configuration */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F36B14]/15 pb-4">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-[#F36B14] shrink-0" />
            <div>
              <h4 className="text-sm sm:text-base font-extrabold text-[#111111]">
                Delegate Policy, Code Expiry & SMS Queue Settings
              </h4>
              <p className="text-xs text-[#111111]/70">
                Configure single-use code lifetimes, OTP enforcement, voter activation workflow, and bulk SMS throughput.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!formState.smsProviderConfigured && (
              <button
                type="button"
                onClick={() => {
                  setShowOutboxModal(true);
                  void fetchOutbox();
                }}
                className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-2 text-xs font-bold gap-1.5"
              >
                <Inbox className="w-4 h-4 text-[#F36B14]" />
                <span>View Sandbox SMS Outbox</span>
              </button>
            )}
            <button
              type="submit"
              disabled={saving || (!wf.allowOfficeVoterRegistration && !wf.allowDelegateSelfRegistrationInvitations)}
              title={
                !wf.allowOfficeVoterRegistration && !wf.allowDelegateSelfRegistrationInvitations
                  ? INACTIVE_REGISTRATION_WORKFLOW_MESSAGE
                  : undefined
              }
              className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-extrabold gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving Policy...' : 'Save Policy Settings'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#111111] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#F36B14]" />
              Team Lead Auth Code Expiry (Hours)
            </label>
            <input
              type="number"
              min={1}
              max={720}
              value={formState.teamLeadCodeExpiryHours}
              onChange={(e) =>
                setFormState((p) => ({ ...p, teamLeadCodeExpiryHours: Number(e.target.value) }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm font-mono font-bold focus:outline-none focus:border-[#F36B14]"
            />
            <p className="text-[11px] text-[#111111]/65">
              Valid lifetime for single-use GOV access codes issued to Team Leads (1–720 hrs).
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#111111] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#F36B14]" />
              Delegate Registration Code Expiry (Hours)
            </label>
            <input
              type="number"
              min={1}
              max={720}
              value={formState.delegateCodeExpiryHours}
              onChange={(e) =>
                setFormState((p) => ({ ...p, delegateCodeExpiryHours: Number(e.target.value) }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm font-mono font-bold focus:outline-none focus:border-[#F36B14]"
            />
            <p className="text-[11px] text-[#111111]/65">
              Valid lifetime for single-use GOV registration codes sent to delegates.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#111111] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#F36B14]" />
              Max Delegates Per Submission
            </label>
            <input
              type="number"
              min={1}
              max={5000}
              value={formState.maxDelegatesPerSubmission}
              onChange={(e) =>
                setFormState((p) => ({ ...p, maxDelegatesPerSubmission: Number(e.target.value) }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm font-mono font-bold focus:outline-none focus:border-[#F36B14]"
            />
            <p className="text-[11px] text-[#111111]/65">
              Maximum rows a Team Lead may generate in a single batch (up to 5,000).
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#111111]">
              SMS Queue Batch Size
            </label>
            <input
              type="number"
              min={10}
              max={200}
              value={formState.smsBatchSize}
              onChange={(e) =>
                setFormState((p) => ({ ...p, smsBatchSize: Number(e.target.value) }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm font-mono font-bold focus:outline-none focus:border-[#F36B14]"
            />
            <p className="text-[11px] text-[#111111]/65">
              Recipients processed per background chunk (10–200).
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#111111]">
              SMS Dispatch Rate Limit (Msg / Sec)
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={formState.smsBatchRatePerSecond}
              onChange={(e) =>
                setFormState((p) => ({ ...p, smsBatchRatePerSecond: Number(e.target.value) }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#111111]/15 text-sm font-mono font-bold focus:outline-none focus:border-[#F36B14]"
            />
            <p className="text-[11px] text-[#111111]/65">
              Throttle ceiling to protect carrier delivery rates.
            </p>
          </div>
        </div>

        {/* Boolean Governance Checkboxes */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="flex items-start gap-3 p-4 rounded-xl border border-[#F36B14]/25 bg-[#FFF1E6]/40">
            <ShieldCheck className="mt-0.5 w-4 h-4 text-[#F36B14] shrink-0" />
            <div>
              <span className="text-xs font-extrabold text-[#111111] block">
                Direct 3-Step Delegate Self-Registration Flow Active
              </span>
              <span className="text-[11px] text-[#111111]/70 block mt-0.5">
                Delegates validate their single-use GOV invitation code and open the prepopulated Voter Registration Form directly (no intermediate phone OTP step).
              </span>
            </div>
          </div>

          <label className="flex items-start gap-3 p-4 rounded-xl border border-[#111111]/12 bg-[#FFFBF7] cursor-pointer">
            <input
              type="checkbox"
              checked={formState.requireAdminApprovalForSelfRegisteredVoters}
              onChange={(e) =>
                setFormState((p) => ({
                  ...p,
                  requireAdminApprovalForSelfRegisteredVoters: e.target.checked,
                }))
              }
              className="mt-0.5 w-4 h-4 accent-[#F36B14] rounded"
            />
            <div>
              <span className="text-xs font-extrabold text-[#111111] block">
                Require Final Admin Activation After Delegate Self-Registration
              </span>
              <span className="text-[11px] text-[#111111]/70 block mt-0.5">
                If enabled, completed delegates enter &quot;Pending Approval&quot; until activated in the Voter Directory. If unchecked, they become immediately eligible to vote.
              </span>
            </div>
          </label>
        </div>

        {/* Server SMS Gateway Diagnostics Bar */}
        <div className="rounded-xl border border-[#F36B14]/20 bg-[#FFF1E6]/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-4 h-4 text-[#F36B14] shrink-0" />
            <span className="font-bold text-[#111111]">Server SMS Gateway:</span>
            {formState.smsProviderConfigured ? (
              <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Live ({String(formState.smsProviderName || '').toUpperCase()} · Sender ID: {formState.smsSenderId || 'G-VOX'})
              </span>
            ) : (
              <span className="font-semibold text-[#C2510A]">
                SMSLive247 Not Configured (Set SMS_PROVIDER=smslive247, SMS_API_URL=https://api.smslive247.com &amp; SMS_API_KEY on server)
              </span>
            )}
          </div>
          <span className="text-[11px] font-mono text-[#111111]/65 shrink-0">
            Updated: {formState.updatedAt ? formatWat12hDateTime(formState.updatedAt, { shortMonth: true }) : '—'}
          </span>
        </div>
      </form>

      {/* Admin-Only Sandbox Outbox Viewer Modal */}
      {showOutboxModal && (
        <AdminModalFrame
          onClose={() => setShowOutboxModal(false)}
          title="Server Sandbox SMS Outbox"
          subtitle="Secure Administrator-only delivery preview when no external SMS carrier key is active"
          icon={<Inbox className="w-5 h-5" />}
          defaultSize="3xl"
          footer={
            <div className="w-full flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => void clearOutbox()}
                className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold text-red-700 gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Outbox</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void fetchOutbox()}
                  className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-2 text-xs font-bold gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingOutbox ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowOutboxModal(false)}
                  className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-bold"
                >
                  Close
                </button>
              </div>
            </div>
          }
        >
          {loadingOutbox ? (
            <div className="py-10 text-center text-xs font-semibold text-[#111111]/70">
              Loading sandbox SMS messages...
            </div>
          ) : outboxMessages.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Inbox className="w-8 h-8 text-[#F36B14]/40 mx-auto" />
              <p className="text-sm font-bold text-[#111111]">No SMS messages in sandbox outbox yet.</p>
              <p className="text-xs text-[#111111]/65">
                Create a Team Lead, dispatch delegate registration codes, or request an OTP to inspect dispatched messages here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {outboxMessages.map((msg) => (
                <div
                  key={msg.id}
                  className="rounded-xl border border-[#F36B14]/20 bg-[#FFFBF7] p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-extrabold text-[#111111]">To: {msg.to}</span>
                    <span className="font-mono text-[11px] text-[#C2510A]">
                      {formatWat12hDateTime(msg.createdAt, { shortMonth: true })}
                    </span>
                  </div>
                  <p className="text-xs text-[#111111] whitespace-pre-wrap font-medium leading-relaxed bg-white border border-black/8 rounded-lg p-2.5 select-all">
                    {msg.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </AdminModalFrame>
      )}
    </div>
  );
};
