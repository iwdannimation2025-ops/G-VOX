import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { GVoxLogo } from '../common/GVoxLogo';
import { formatWatLongDate } from '../../utils/watTime';

interface PublicCertificateVerificationPageProps {
  initialCertId?: string;
  onNavigateHome: () => void;
}

export const PublicCertificateVerificationPage: React.FC<
  PublicCertificateVerificationPageProps
> = ({ initialCertId = '', onNavigateHome }) => {
  const [certIdInput, setCertIdInput] = useState(initialCertId);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any | null>(null);

  const verifyId = async (rawId: string) => {
    const clean = rawId.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/public/verify-certificate/${encodeURIComponent(clean)}`
      );
      const data = await res.json();
      setResult(data);
    } catch {
      setResult({
        success: false,
        valid: false,
        verificationStatus: 'ERROR',
        message: 'Unable to reach verification server. Please try again.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCertId) {
      void verifyId(initialCertId);
    }
  }, [initialCertId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void verifyId(certIdInput);
  };

  const formatDate = (raw?: string) => {
    if (!raw) return 'Not Specified';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw);
    return formatWatLongDate(raw);
  };

  return (
    <div className="max-w-3xl mx-auto py-8 px-4 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onNavigateHome}
          className="admin-cmd-btn admin-cmd-btn-surface text-xs"
        >
          <ArrowLeft className="w-4 h-4 text-[#F36B14]" />
          <span>Return to Election Portal</span>
        </button>
        <GVoxLogo size="sm" />
      </div>

      <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="space-y-1.5 border-b border-[#111111]/10 pb-4">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#F36B14] flex items-center gap-1.5">
            <QrCode className="w-4 h-4" />
            <span>Official G-VOX Certificate Verification Portal</span>
          </p>
          <h1 className="text-2xl font-black text-[#111111] tracking-tight">
            Verify Electoral Certificate Authenticity
          </h1>
          <p className="text-xs text-[#111111]/70 leading-relaxed">
            Scan a certificate QR code or enter its unique Certificate ID below to verify issuance validity, holder name, election title, and revocation status. No private voter information or ballot data is ever exposed.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#111111]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={certIdInput}
              onChange={(e) => setCertIdInput(e.target.value.toUpperCase())}
              placeholder="Enter Certificate ID (e.g., GVOX-WIN-2026-...)"
              className="w-full bg-[#FFF1E6]/40 border border-[#F36B14]/25 rounded-xl pl-10 pr-4 py-2.5 text-sm font-mono font-bold text-[#111111] focus:outline-none focus:border-[#F36B14] focus:bg-white"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !certIdInput.trim()}
            className="admin-cmd-btn admin-cmd-btn-primary text-xs px-5 py-2.5 shrink-0"
          >
            <ShieldCheck className="w-4 h-4 text-white" />
            <span>{loading ? 'Checking Registry...' : 'Verify Certificate'}</span>
          </button>
        </form>

        {result && (
          <div className="pt-2">
            {result.verificationStatus === 'VALID' && result.certificate ? (
              <div className="border-2 border-emerald-500/40 bg-emerald-50/70 rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                      Authentic &amp; Valid Credential
                    </p>
                    <h2 className="text-lg font-black text-[#111111]">
                      {result.certificate.recipientName}
                    </h2>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white border border-emerald-200 rounded-xl p-4 text-xs">
                  <div>
                    <span className="text-[#111111]/60 block">Certificate ID</span>
                    <strong className="font-mono text-[#111111]">{result.certificate.certificateId}</strong>
                  </div>
                  <div>
                    <span className="text-[#111111]/60 block">Category</span>
                    <strong className="text-[#111111]">
                      {result.certificate.category === 'WINNER'
                        ? 'Certificate of Election Victory'
                        : 'Certificate of Participation'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#111111]/60 block">Election Title</span>
                    <strong className="text-[#111111]">{result.certificate.electionTitle}</strong>
                  </div>
                  <div>
                    <span className="text-[#111111]/60 block">Organization</span>
                    <strong className="text-[#111111]">{result.certificate.organization}</strong>
                  </div>
                  {result.certificate.positionTitle && (
                    <div>
                      <span className="text-[#111111]/60 block">Position Elected</span>
                      <strong className="text-[#C2510A] flex items-center gap-1">
                        <Award className="w-3.5 h-3.5 text-[#F36B14]" />
                        {result.certificate.positionTitle}
                      </strong>
                    </div>
                  )}
                  <div>
                    <span className="text-[#111111]/60 block">Official Issue Date</span>
                    <strong className="font-mono text-[#111111]">{formatDate(result.certificate.issueDate)}</strong>
                  </div>
                </div>
              </div>
            ) : result.verificationStatus === 'REVOKED' && result.certificate ? (
              <div className="border-2 border-red-500/40 bg-red-50/70 rounded-2xl p-6 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-red-800">
                      Certificate Revoked
                    </p>
                    <h2 className="text-lg font-black text-[#111111]">
                      {result.certificate.recipientName} ({result.certificate.certificateId})
                    </h2>
                  </div>
                </div>
                <p className="text-xs font-bold text-red-900 bg-white border border-red-200 rounded-xl p-3">
                  Revocation Reason: {result.certificate.revocationReason || 'Revoked by Electoral Authority'}
                </p>
              </div>
            ) : (
              <div className="border border-[#111111]/15 bg-[#FFF1E6]/40 rounded-2xl p-5 flex items-center gap-3 text-xs">
                <XCircle className="w-6 h-6 text-[#C2510A] shrink-0" />
                <div>
                  <p className="font-black text-[#111111]">Certificate Record Not Found</p>
                  <p className="text-[#111111]/75 mt-0.5">
                    {result.message || 'Check the Certificate ID and ensure there are no typos.'}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
