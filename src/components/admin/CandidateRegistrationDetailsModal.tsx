import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  History,
  Loader2,
  Mail,
  Phone,
  Printer,
  ShieldCheck,
  User,
} from 'lucide-react';
import { Candidate, Election, Position } from '../../types';
import { AdminModalFrame } from './AdminModalFrame';
import { StatusBadge } from './StatusBadge';
import {
  CandidateDeliveryRecord,
  extractCandidateRegistrationProfile,
  generateCandidateRegistrationPdf,
} from '../../utils/candidateRegistrationPdf';
import { formatWat12hDateTime } from '../../utils/watTime';

interface ChannelOutcome {
  channel: 'PDF' | 'Print';
  ok: boolean;
  tone: 'success' | 'info' | 'error';
  headline: string;
  detail: string;
  launchUrl?: string;
}

interface CandidateRegistrationDetailsModalProps {
  candidate: Candidate;
  election: Election;
  positions: Position[];
  authToken?: string;
  onClose: () => void;
  onAuditRefresh?: () => void;
}

const DEFAULT_AVATAR =
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400';

export const CandidateRegistrationDetailsModal: React.FC<CandidateRegistrationDetailsModalProps> = ({
  candidate,
  election,
  positions,
  authToken,
  onClose,
  onAuditRefresh,
}) => {
  const [activeView, setActiveView] = useState<'details' | 'history'>('details');
  const [deliveries, setDeliveries] = useState<CandidateDeliveryRecord[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [activeAction, setActiveAction] = useState<null | 'pdf' | 'print'>(null);
  const [outcomes, setOutcomes] = useState<ChannelOutcome[]>([]);

  const profile = useMemo(
    () => extractCandidateRegistrationProfile(candidate, election, positions),
    [candidate, election, positions]
  );

  const fetchDeliveryHistory = useCallback(async () => {
    if (!authToken || !candidate?.id) return;
    setIsLoadingHistory(true);
    try {
      const res = await fetch(
        `/api/candidates/${encodeURIComponent(candidate.id)}/delivery-history`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.deliveries)) {
          setDeliveries(data.deliveries);
        }
      }
    } catch {
      // ignore transient network check errors
    } finally {
      setIsLoadingHistory(false);
    }
  }, [authToken, candidate?.id]);

  useEffect(() => {
    setOutcomes([]);
    setActiveView('details');
    fetchDeliveryHistory();
  }, [fetchDeliveryHistory, candidate?.id]);

  const triggerHiddenAnchorLaunch = (url: string, downloadFilename?: string) => {
    const link = document.createElement('a');
    link.href = url;
    if (downloadFilename) {
      link.download = downloadFilename;
    } else {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Download Registration PDF
  const handleDownloadPdf = async () => {
    setActiveAction('pdf');
    try {
      const generated = await generateCandidateRegistrationPdf({
        candidate,
        election,
        positions,
      });

      const blobUrl = URL.createObjectURL(generated.blob);
      triggerHiddenAnchorLaunch(blobUrl, generated.filename);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);

      if (authToken) {
        const res = await fetch(
          `/api/candidates/${encodeURIComponent(candidate.id)}/registration-pdf`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              pdfBase64: generated.pdfBase64,
              filename: generated.filename,
              action: 'download',
            }),
          }
        );
        if (res.ok) {
          await fetchDeliveryHistory();
          onAuditRefresh?.();
        }
      }

      setOutcomes([
        {
          channel: 'PDF',
          ok: true,
          tone: 'success',
          headline: 'Registration PDF downloaded',
          detail: `Saved "${generated.filename}" with verified registration details.`,
        },
      ]);
    } catch (err: any) {
      setOutcomes([
        {
          channel: 'PDF',
          ok: false,
          tone: 'error',
          headline: 'PDF generation failed',
          detail: err?.message || 'Unable to generate Candidate Registration PDF.',
        },
      ]);
    } finally {
      setActiveAction(null);
    }
  };

  // Preview / Print PDF Sheet
  const handlePrintPdf = async () => {
    setActiveAction('print');
    try {
      const generated = await generateCandidateRegistrationPdf({
        candidate,
        election,
        positions,
      });

      let previewUrl = '';
      if (authToken) {
        const res = await fetch(
          `/api/candidates/${encodeURIComponent(candidate.id)}/registration-pdf`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              pdfBase64: generated.pdfBase64,
              filename: generated.filename,
              action: 'print',
            }),
          }
        );
        if (res.ok) {
          const data = await res.json();
          previewUrl = data.tokenUrl || '';
          await fetchDeliveryHistory();
          onAuditRefresh?.();
        }
      }

      const blobUrl = previewUrl || URL.createObjectURL(generated.blob);
      triggerHiddenAnchorLaunch(blobUrl);
      if (!previewUrl) {
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
      }

      setOutcomes([
        {
          channel: 'Print',
          ok: true,
          tone: 'info',
          headline: 'Printable Registration PDF ready',
          detail: 'Opened the printable PDF sheet in a new browser tab.',
          launchUrl: blobUrl,
        },
      ]);
    } catch (err: any) {
      setOutcomes([
        {
          channel: 'Print',
          ok: false,
          tone: 'error',
          headline: 'Unable to open printable PDF',
          detail: err?.message || 'Could not render printable registration document.',
        },
      ]);
    } finally {
      setActiveAction(null);
    }
  };

  const renderDeliveryStatusBadge = (status: CandidateDeliveryRecord['status']) => {
    if (status === 'sent' || status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-[#F36B14]/15 text-[#B84905] border border-[#F36B14]/30">
          <CheckCircle2 className="w-3 h-3" />
          {status}
        </span>
      );
    }
    if (status === 'opened') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/35">
          <ExternalLink className="w-3 h-3" />
          Opened
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-[#111111]/8 text-[#111111] border border-[#111111]/25">
        <AlertCircle className="w-3 h-3 text-[#C2510A]" />
        Failed
      </span>
    );
  };

  const isBusy = activeAction !== null;

  return (
    <AdminModalFrame
      onClose={onClose}
      closeDisabled={isBusy}
      title="Candidate Registration Details"
      subtitle={`${profile.fullName} · ${profile.positionTitle}`}
      icon={<FileText className="w-5 h-5" />}
      headerTone="orange"
      defaultSize="3xl"
      bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
      footerClassName="justify-between"
      footer={
        <>
          <div className="flex items-center gap-2 text-[11px] text-[#111111]/75">
            <ShieldCheck className="w-4 h-4 text-[#F36B14] shrink-0" />
            <span>
              Official document scoped to{' '}
              <strong className="text-[#111111]">{profile.fullName}</strong>
              {profile.candidateNumberDisplay !== 'Not Assigned' && (
                <span className="font-mono text-[#C2510A]">
                  {' '}
                  (#{profile.candidateNumberDisplay})
                </span>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintPdf}
              disabled={isBusy}
              className="admin-cmd-btn admin-cmd-btn-surface text-xs"
            >
              {activeAction === 'print' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F36B14]" />
              ) : (
                <Printer className="w-3.5 h-3.5 text-[#F36B14]" />
              )}
              <span>Print Sheet</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="admin-cmd-btn admin-cmd-btn-dark text-xs"
            >
              Close
            </button>
          </div>
        </>
      }
    >
      {/* Action Command Panel */}
      <div className="bg-[#FFF1E6]/55 border border-[#F36B14]/20 rounded-2xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 bg-white p-1 rounded-xl border border-[#F36B14]/20">
            <button
              type="button"
              onClick={() => setActiveView('details')}
              className={`admin-cmd-btn !rounded-lg !px-3 !py-1.5 text-xs ${
                activeView === 'details'
                  ? 'admin-cmd-btn-primary'
                  : 'admin-cmd-btn-ghost text-[#111111]'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>View Registration Details</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveView('history');
                fetchDeliveryHistory();
              }}
              className={`admin-cmd-btn !rounded-lg !px-3 !py-1.5 text-xs ${
                activeView === 'history'
                  ? 'admin-cmd-btn-primary'
                  : 'admin-cmd-btn-ghost text-[#111111]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Document History</span>
              <span
                className={`ml-0.5 px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                  activeView === 'history'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#FFF1E6] text-[#C2510A]'
                }`}
              >
                {deliveries.length}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isBusy}
            className="admin-cmd-btn admin-cmd-btn-primary text-xs"
          >
            {activeAction === 'pdf' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Download Registration PDF</span>
          </button>
        </div>
      </div>

      {/* Feedback Outcomes */}
      {outcomes.length > 0 && (
        <div className="space-y-2">
          {outcomes.map((item, idx) => (
            <div
              key={`${item.channel}-${idx}`}
              className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                item.tone === 'success'
                  ? 'bg-[#FFF1E6]/70 border-[#F36B14]/35 text-[#111111]'
                  : item.tone === 'info'
                  ? 'bg-[#FFFBF7] border-[#F36B14]/25 text-[#111111]'
                  : 'bg-[#111111]/5 border-[#111111]/20 text-[#111111]'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {item.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-[#C2510A] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="font-extrabold text-xs text-[#111111]">
                    [{item.channel}] {item.headline}
                  </div>
                  <p className="text-[11px] text-[#111111]/80 mt-0.5 break-words">
                    {item.detail}
                  </p>
                </div>
              </div>

              {item.launchUrl && (
                <a
                  href={item.launchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="admin-cmd-btn admin-cmd-btn-surface !py-1.5 !px-3 text-[11px] shrink-0 self-start sm:self-center"
                >
                  <ExternalLink className="w-3 h-3 text-[#F36B14]" />
                  <span>Open PDF Tab</span>
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      {/* TAB 1: COMPLETE REGISTRATION DETAILS VIEW */}
      {activeView === 'details' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-start gap-4 bg-[#FFF1E6]/40 p-4 rounded-2xl border border-[#F36B14]/20">
            <img
              src={profile.photoUrl || DEFAULT_AVATAR}
              alt={profile.fullName}
              referrerPolicy="no-referrer"
              className="w-24 h-28 rounded-2xl object-cover border-2 border-white shadow-md bg-white shrink-0"
            />
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono font-extrabold text-[#111111] bg-white px-2 py-0.5 rounded-md border border-[#F36B14]/25 tabular-nums">
                  {profile.candidateNumberDisplay !== 'Not Assigned'
                    ? `Candidate #${profile.candidateNumberDisplay}`
                    : 'Candidate No: Not Assigned'}
                </span>
                <span className="text-[10px] uppercase font-bold text-[#C2510A] bg-[#F36B14]/10 border border-[#F36B14]/25 px-2 py-0.5 rounded-md">
                  {profile.positionTitle}
                </span>
                <StatusBadge
                  status={
                    profile.registrationStatusDisplay === 'DISQUALIFIED'
                      ? 'disqualified'
                      : profile.registrationStatusDisplay === 'PENDING'
                      ? 'pending'
                      : 'cleared'
                  }
                  size="xs"
                />
              </div>

              <h3 className="text-lg font-extrabold text-[#111111] leading-tight">
                {profile.fullName}
              </h3>

              <p className="text-xs font-semibold text-[#C2510A]">
                {profile.party}
              </p>

              <p className="text-[11px] text-[#111111]/75">
                Election: <strong className="text-[#111111]">{profile.electionName}</strong> ·{' '}
                {profile.organizationName}
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#F36B14]/15 rounded-2xl overflow-hidden">
            <div className="bg-[#111111] text-white px-4 py-2.5 flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider">
                Official Registration Record Fields
              </span>
              <span className="text-[10px] font-mono text-[#F87A26]">
                G-VOX VERIFIED RECORD
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:gap-px bg-[#F36B14]/15">
              <div className="bg-white p-3 space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#111111]/60 block">
                  Election Name
                </span>
                <span className="text-xs font-bold text-[#111111] block">
                  {profile.electionName}
                </span>
              </div>

              <div className="bg-white p-3 space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#111111]/60 block">
                  Organizing Body
                </span>
                <span className="text-xs font-bold text-[#111111] block">
                  {profile.organizationName}
                </span>
              </div>

              <div className="bg-white p-3 space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#111111]/60 block">
                  Candidate Full Name
                </span>
                <span className="text-xs font-bold text-[#111111] block">
                  {profile.fullName}
                </span>
              </div>

              <div className="bg-white p-3 space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#111111]/60 block">
                  Candidate Registration / Ballot Number
                </span>
                <span className="text-xs font-mono font-bold text-[#111111] tabular-nums block">
                  {profile.candidateNumberDisplay !== 'Not Assigned'
                    ? `#${profile.candidateNumberDisplay}`
                    : 'Not Assigned'}
                </span>
              </div>

              <div className="bg-white p-3 space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#111111]/60 block">
                  Position Contested
                </span>
                <span className="text-xs font-bold text-[#C2510A] block">
                  {profile.positionTitle}
                </span>
              </div>

              <div className="bg-white p-3 space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#111111]/60 block">
                  Political Party / Group
                </span>
                <span className="text-xs font-bold text-[#111111] block">
                  {profile.party}
                </span>
              </div>

              <div className="bg-white p-3 space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#111111]/60 block">
                  Email Address
                </span>
                <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-[#111111]">
                  <Mail className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                  <span className="truncate">
                    {profile.email || 'Not Provided'}
                  </span>
                </div>
              </div>

              <div className="bg-white p-3 space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#111111]/60 block">
                  Phone Number
                </span>
                <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-[#111111] tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                  <span>{profile.phone || 'Not Provided'}</span>
                </div>
              </div>

              {profile.extraFields.map((field) => (
                <div key={field.label} className="bg-white p-3 space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#111111]/60 block">
                    {field.label}
                  </span>
                  <span className="text-xs font-bold text-[#111111] block">
                    {field.value}
                  </span>
                </div>
              ))}

              <div className="bg-white p-3 space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#111111]/60 block">
                  Date of Registration
                </span>
                <span className="text-xs font-mono font-semibold text-[#111111] block">
                  {profile.registrationDateDisplay}
                </span>
              </div>

              <div className="bg-white p-3 space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#111111]/60 block">
                  Registration Status
                </span>
                <span className="text-xs font-extrabold text-[#111111] block">
                  {profile.registrationStatusDisplay}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-[#FFFBF7] p-3.5 rounded-xl border border-[#F36B14]/15 space-y-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#111111] block">
                Candidate Biography / Profile
              </span>
              <p
                className={`text-xs leading-relaxed whitespace-pre-wrap ${
                  profile.bio ? 'text-[#111111]' : 'text-[#111111]/55 italic'
                }`}
              >
                {profile.bio || 'No biography was recorded during registration.'}
              </p>
            </div>

            <div className="bg-[#FFFBF7] p-3.5 rounded-xl border border-[#F36B14]/15 space-y-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#111111] block">
                Manifesto / Statement
              </span>
              <p
                className={`text-xs leading-relaxed whitespace-pre-wrap ${
                  profile.manifesto ? 'text-[#111111] italic' : 'text-[#111111]/55 italic'
                }`}
              >
                {profile.manifesto
                  ? `"${profile.manifesto}"`
                  : 'No manifesto statement was recorded during registration.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PER-CANDIDATE DELIVERY HISTORY LOG */}
      {activeView === 'history' && (
        <div className="bg-white border border-[#F36B14]/15 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 bg-[#FFF1E6]/50 border-b border-[#F36B14]/15 flex items-center justify-between">
            <div>
              <h4 className="font-extrabold text-xs text-[#111111]">
                Registration Document History
              </h4>
              <p className="text-[11px] text-[#111111]/70">
                Audit trail of PDF downloads and printouts for{' '}
                <strong>{profile.fullName}</strong>.
              </p>
            </div>
            {isLoadingHistory && <Loader2 className="w-4 h-4 animate-spin text-[#F36B14]" />}
          </div>

          {deliveries.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Clock className="w-7 h-7 text-[#F36B14]/60 mx-auto" />
              <p className="font-bold text-xs text-[#111111]">No document actions recorded yet</p>
              <p className="text-[11px] text-[#111111]/65 max-w-md mx-auto">
                PDF downloads and printouts initiated for this candidate will appear here with
                timestamps and status.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#F36B14]/10 max-h-[360px] overflow-y-auto">
              {deliveries.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#FFF1E6]/25 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#111111] text-white">
                        {entry.channel}
                      </span>
                      <span className="text-[10px] font-mono text-[#C2510A] bg-[#FFF1E6] px-2 py-0.5 rounded border border-[#F36B14]/20">
                        {entry.deliveryMode}
                      </span>
                      {renderDeliveryStatusBadge(entry.status)}
                    </div>
                    <p className="text-xs font-semibold text-[#111111] truncate">
                      Target: <span className="font-mono">{entry.recipient}</span>
                    </p>
                    {entry.errorMessage && (
                      <p className="text-[11px] text-[#C2510A] font-medium break-words">
                        {entry.errorMessage}
                      </p>
                    )}
                  </div>

                  <div className="text-left sm:text-right shrink-0 space-y-0.5 text-[10px] text-[#111111]/70">
                    <div className="font-bold text-[#111111]">By {entry.initiatedBy}</div>
                    <div className="font-mono tabular-nums">
                      {formatWat12hDateTime(entry.timestamp, { shortMonth: true })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </AdminModalFrame>
  );
};
