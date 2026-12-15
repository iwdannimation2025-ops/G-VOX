import React from 'react';
import {
  FileText,
  Download,
  Printer,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from 'recharts';
import { AdminModalFrame } from '../AdminModalFrame';
import { formatWat12hDateTime } from '../../../utils/watTime';

interface OfficialReportPreviewModalProps {
  report: any;
  analytics: any;
  votersPreviewRows?: any[];
  selectedVoterFields?: string[];
  includeVotersRegister?: boolean;
  onDownloadPdf: () => void;
  onDownloadDocx: () => void;
  onClose: () => void;
}

const FIELD_LABELS: Record<string, string> = {
  voterId: 'Voter ID',
  fullName: 'Full Name',
  phone: 'Phone',
  email: 'Email',
  department: 'Department',
  constituency: 'Constituency',
  pollingUnit: 'Polling Unit',
  gender: 'Gender',
  accreditationStatus: 'Accreditation',
  votingStatus: 'Voting Status',
  votedAt: 'Voted Timestamp',
};

export const OfficialReportPreviewModal: React.FC<OfficialReportPreviewModalProps> = ({
  report,
  analytics,
  votersPreviewRows = [],
  selectedVoterFields = ['voterId', 'fullName', 'department', 'accreditationStatus', 'votingStatus'],
  includeVotersRegister = false,
  onDownloadPdf,
  onDownloadDocx,
  onClose,
}) => {
  const snap = report?.analyticsSnapshot || analytics;
  if (!snap) return null;

  const statusUpper = String(report?.status || 'DRAFT').toUpperCase();
  const isCertified = statusUpper === 'APPROVED' || statusUpper === 'OFFICIAL' || statusUpper === 'AMENDED';
  const positions = Array.isArray(snap.positions) ? snap.positions : [];

  const fmtDate = (raw?: string) => {
    if (!raw) return 'Not Specified';
    const formatted = formatWat12hDateTime(raw, { shortMonth: true, emptyLabel: 'Not Specified' });
    return formatted === 'Not Specified' ? String(raw) : formatted;
  };

  return (
    <AdminModalFrame
      onClose={onClose}
      title={`Official Document Preview · ${report?.reportReference || 'Draft Report'}`}
      subtitle={`${snap.election.title} · Classification: ${statusUpper.replace(/_/g, ' ')} (v${report?.version || 1})`}
      icon={<FileText className="w-5 h-5" />}
      headerTone="orange"
      defaultSize="4xl"
      bodyClassName="p-4 sm:p-6 bg-[#F8FAFC] space-y-6 text-xs"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2.5">
          <span className="text-[11px] text-[#111111]/70 font-medium">
            PDF &amp; Word (.docx) files are generated server-side directly from audited election records.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="admin-cmd-btn admin-cmd-btn-surface text-xs"
            >
              <Printer className="w-3.5 h-3.5 text-[#F36B14]" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={onDownloadDocx}
              className="admin-cmd-btn admin-cmd-btn-surface text-xs"
            >
              <FileText className="w-3.5 h-3.5 text-[#F36B14]" />
              <span>Download Word (.docx)</span>
            </button>
            <button
              type="button"
              onClick={onDownloadPdf}
              className="admin-cmd-btn admin-cmd-btn-primary text-xs"
            >
              <Download className="w-3.5 h-3.5 text-white" />
              <span>Download Official PDF</span>
            </button>
          </div>
        </div>
      }
    >
      {/* Institutional Document Sheet */}
      <div className="bg-white border border-[#111111]/12 rounded-xl shadow-sm p-6 sm:p-10 space-y-8 max-w-4xl mx-auto">
        {/* 1. Official Cover Section */}
        <section className="border-b border-[#111111]/10 pb-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#111111] text-white p-5 rounded-xl border-b-4 border-[#F36B14]">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#F36B14]">
                G-VOX ELECTRONIC VOTING SYSTEM
              </p>
              <p className="text-sm font-bold text-white/90 mt-0.5">
                {snap.election.organization}
              </p>
            </div>
            <div className="text-right">
              <span
                className={`inline-block px-3 py-1 rounded-md text-[11px] font-black uppercase tracking-wider ${
                  isCertified
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#F36B14] text-white'
                }`}
              >
                {statusUpper.replace(/_/g, ' ')} · v{report?.version || 1}
              </span>
              <p className="text-[10px] font-mono text-white/70 mt-1">
                {report?.reportReference || 'PREVIEW'}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-black text-[#111111] tracking-tight">
              {snap.election.title}
            </h1>
            <p className="text-xs font-semibold text-[#111111]/70">
              Election Ref: <span className="font-mono text-[#111111]">{snap.election.referenceNumber}</span>
              {' · '}Constituency: <span className="text-[#111111]">{snap.election.locationOrConstituency}</span>
              {' · '}Generated: <span className="font-mono text-[#111111]">{fmtDate(report?.createdAt)}</span>
            </p>
          </div>
        </section>

        {/* 2. Election Information */}
        <section className="space-y-3">
          <h2 className="text-sm font-black uppercase tracking-wider text-[#111111] border-l-4 border-[#F36B14] pl-3">
            2. Election Information
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FFF1E6]/40 border border-[#F36B14]/15 rounded-xl p-4 text-xs">
            <div><span className="text-[#111111]/60 block">Organizing Institution</span><strong className="text-[#111111]">{snap.election.organization}</strong></div>
            <div><span className="text-[#111111]/60 block">Category &amp; Voting Method</span><strong className="text-[#111111]">{snap.election.category} · {snap.election.votingMethodLabel}</strong></div>
            <div><span className="text-[#111111]/60 block">Open Date &amp; Time</span><strong className="font-mono text-[#111111]">{fmtDate(snap.election.startDate)}</strong></div>
            <div><span className="text-[#111111]/60 block">Close Date &amp; Time</span><strong className="font-mono text-[#111111]">{fmtDate(snap.election.endDate)}</strong></div>
            <div><span className="text-[#111111]/60 block">Positions / Candidates</span><strong className="tabular-nums text-[#111111]">{snap.statistics.totalPositions} Positions · {snap.statistics.approvedCandidatesCount} Candidates</strong></div>
            <div><span className="text-[#111111]/60 block">Eligible Electorate</span><strong className="tabular-nums text-[#111111]">{snap.statistics.eligibleElectorateDenominator}</strong></div>
          </div>
        </section>

        {/* 3. Candidate List */}
        <section className="space-y-3">
          <h2 className="text-sm font-black uppercase tracking-wider text-[#111111] border-l-4 border-[#F36B14] pl-3">
            3. Candidate List by Position
          </h2>
          {positions.length === 0 ? (
            <p className="text-[#111111]/65 italic">No positions recorded for this election.</p>
          ) : (
            <div className="space-y-3">
              {positions.map((pos: any) => (
                <div key={pos.positionId} className="border border-[#111111]/10 rounded-lg overflow-hidden">
                  <div className="bg-[#111111]/[0.03] px-3 py-2 font-extrabold text-[#111111] flex items-center justify-between">
                    <span>{pos.positionTitle}</span>
                    <span className="text-[11px] font-mono text-[#C2510A] tabular-nums">{pos.totalCandidates} Candidate(s)</span>
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#111111] text-white text-[10px] uppercase">
                      <tr>
                        <th className="px-3 py-1.5">ID</th>
                        <th className="px-3 py-1.5">Full Name</th>
                        <th className="px-3 py-1.5">Party / Affiliation</th>
                        <th className="px-3 py-1.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#111111]/10">
                      {pos.candidates.map((c: any) => (
                        <tr key={c.candidateId}>
                          <td className="px-3 py-1.5 font-mono">{c.candidateNumber || c.candidateId.slice(0, 8)}</td>
                          <td className="px-3 py-1.5 font-bold">{c.fullName}</td>
                          <td className="px-3 py-1.5">{c.partyOrAffiliation}</td>
                          <td className="px-3 py-1.5">{c.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 4. Voters List Preview */}
        <section className="space-y-2">
          <h2 className="text-sm font-black uppercase tracking-wider text-[#111111] border-l-4 border-[#F36B14] pl-3">
            4. Voters Register
          </h2>
          {includeVotersRegister ? (
            <div className="border border-[#111111]/10 rounded-lg overflow-x-auto">
              <div className="bg-[#FFF1E6] px-3 py-1.5 text-[11px] font-semibold text-[#C2510A]">
                Showing {Math.min(votersPreviewRows.length, 25)} of {votersPreviewRows.length} exported voter records · All voting access codes &amp; ballot choices strictly omitted.
              </div>
              <table className="w-full text-left text-[11px]">
                <thead className="bg-[#F36B14] text-white">
                  <tr>
                    {selectedVoterFields.map((f) => (
                      <th key={f} className="px-2.5 py-1.5">{FIELD_LABELS[f] || f}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111111]/10">
                  {votersPreviewRows.slice(0, 25).map((r, i) => (
                    <tr key={r.id || i}>
                      {selectedVoterFields.map((f) => (
                        <td key={f} className="px-2.5 py-1.5">{String(r[f] ?? '—')}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[#111111]/70">
              {snap.election.isScratchCardElection
                ? `Scratch Card Mode: ${snap.statistics.scratchCardBreakdown.cardsApprovedActivated} approved/activated cards form the eligible electorate.`
                : `Voters register appendix excluded from summary preview (${snap.statistics.totalRegisteredVoters} registered voters).`}
            </p>
          )}
        </section>

        {/* 5. Election Statistics */}
        <section className="space-y-3">
          <h2 className="text-sm font-black uppercase tracking-wider text-[#111111] border-l-4 border-[#F36B14] pl-3">
            5. Election Statistics &amp; Turnout Denominator
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
            <div className="border border-[#111111]/10 rounded-lg p-3">
              <p className="text-[10px] font-bold uppercase text-[#111111]/60">Eligible Electorate</p>
              <p className="text-xl font-black text-[#111111] mt-0.5">{snap.statistics.eligibleElectorateDenominator}</p>
            </div>
            <div className="border border-[#111111]/10 rounded-lg p-3">
              <p className="text-[10px] font-bold uppercase text-[#111111]/60">Ballots Recorded</p>
              <p className="text-xl font-black text-[#F36B14] mt-0.5">{snap.statistics.totalRecordedBallots}</p>
            </div>
            <div className="border border-[#111111]/10 rounded-lg p-3">
              <p className="text-[10px] font-bold uppercase text-[#111111]/60">Official Turnout</p>
              <p className="text-xl font-black text-[#111111] mt-0.5">{Number(snap.statistics.turnoutPercentage || 0).toFixed(2)}%</p>
            </div>
            <div className="border border-[#111111]/10 rounded-lg p-3">
              <p className="text-[10px] font-bold uppercase text-[#111111]/60">Tied Positions</p>
              <p className="text-xl font-black text-[#C2510A] mt-0.5">{snap.statistics.tiedPositionsCount}</p>
            </div>
          </div>
          <p className="text-[11px] text-[#111111]/75 bg-[#111111]/[0.03] px-3 py-2 rounded-lg">
            <strong>Denominator Basis:</strong> {snap.statistics.turnoutFormula} — Using <strong>{snap.statistics.eligibleElectorateDenominator}</strong> ({snap.statistics.denominatorDescription}).
          </p>
          {snap.statistics.scratchCardBreakdown?.applicable && (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center border border-[#F36B14]/20 rounded-lg p-3 bg-[#FFF1E6]/40 tabular-nums">
              <div><span className="text-[10px] text-[#111111]/60 block">Generated</span><strong>{snap.statistics.scratchCardBreakdown.cardsGenerated}</strong></div>
              <div><span className="text-[10px] text-[#111111]/60 block">Allocated</span><strong>{snap.statistics.scratchCardBreakdown.cardsAllocated}</strong></div>
              <div><span className="text-[10px] text-[#111111]/60 block">Activated</span><strong>{snap.statistics.scratchCardBreakdown.cardsApprovedActivated}</strong></div>
              <div><span className="text-[10px] text-[#111111]/60 block">Used</span><strong className="text-[#F36B14]">{snap.statistics.scratchCardBreakdown.cardsUsed}</strong></div>
              <div><span className="text-[10px] text-[#111111]/60 block">Unused</span><strong>{snap.statistics.scratchCardBreakdown.cardsUnused}</strong></div>
              <div><span className="text-[10px] text-[#111111]/60 block">Revoked</span><strong className="text-red-700">{snap.statistics.scratchCardBreakdown.cardsRevoked}</strong></div>
            </div>
          )}
        </section>

        {/* 6. Candidate Results by Position */}
        <section className="space-y-4">
          <h2 className="text-sm font-black uppercase tracking-wider text-[#111111] border-l-4 border-[#F36B14] pl-3">
            6. Candidate Results by Position
          </h2>
          {positions.map((pos: any) => (
            <div key={pos.positionId} className="border border-[#111111]/12 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black text-[#111111]">{pos.positionTitle}</h3>
                <span className="text-[11px] font-mono font-bold text-[#C2510A] tabular-nums">
                  {pos.totalVotesCast} Total Votes · {pos.status.replace(/_/g, ' ')}
                </span>
              </div>

              {pos.isTie && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Tie Detected ({pos.tiedCandidateNames.join(' & ')}) — No automatic winner declared.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
                <div className="lg:col-span-2 overflow-x-auto">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead className="bg-[#F36B14] text-white text-[10px] uppercase">
                      <tr>
                        <th className="px-2.5 py-1.5">Rank</th>
                        <th className="px-2.5 py-1.5">Candidate</th>
                        <th className="px-2.5 py-1.5">Votes</th>
                        <th className="px-2.5 py-1.5">% Share</th>
                        <th className="px-2.5 py-1.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#111111]/10">
                      {pos.candidates.map((c: any) => (
                        <tr key={c.candidateId} className={c.isWinner ? 'bg-[#FFF1E6]/60 font-bold' : ''}>
                          <td className="px-2.5 py-1.5 font-mono">#{c.rank}</td>
                          <td className="px-2.5 py-1.5">{c.fullName}</td>
                          <td className="px-2.5 py-1.5 font-mono font-bold">{c.votesCount}</td>
                          <td className="px-2.5 py-1.5 font-mono">{Number(c.percentageOfValidVotes || 0).toFixed(1)}%</td>
                          <td className="px-2.5 py-1.5">{c.outcomeLabel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {pos.candidates.length > 0 && (
                  <div className="h-36 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={pos.candidates} margin={{ top: 5, right: 5, left: -24, bottom: 0 }}>
                        <XAxis dataKey="fullName" tick={{ fontSize: 9 }} hide />
                        <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                        <Tooltip formatter={(val: any) => [`${val} votes`, 'Votes']} />
                        <Bar dataKey="votesCount" radius={[4, 4, 0, 0]}>
                          {pos.candidates.map((c: any) => (
                            <Cell key={c.candidateId} fill={c.isWinner ? '#F36B14' : '#111111'} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
          ))}
        </section>

        {/* 7 & 8. Executive Summary & Administrative Certification */}
        <section className="border-t border-[#111111]/10 pt-5 space-y-4">
          <h2 className="text-sm font-black uppercase tracking-wider text-[#111111] border-l-4 border-[#F36B14] pl-3">
            7 &amp; 8. Executive Summary &amp; Administrative Certification
          </h2>
          <div
            className={`p-4 rounded-xl border flex items-start gap-3 ${
              isCertified
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            {isCertified ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <p className="font-extrabold">
                Certification Status: {statusUpper.replace(/_/g, ' ')}
              </p>
              <p className="leading-relaxed">
                {isCertified
                  ? `Approved by ${report?.approvedByName || 'Authorized Administrator'} on ${fmtDate(report?.approvedAt || report?.updatedAt)}. Verification ID: ${report?.reportReference}.`
                  : 'This document is unverified and awaits formal administrative approval before official issuance.'}
              </p>
            </div>
          </div>
        </section>
      </div>
    </AdminModalFrame>
  );
};
