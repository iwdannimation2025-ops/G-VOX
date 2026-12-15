import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import html2canvas from 'html2canvas-pro';
import { Award, Download, Printer, ShieldCheck } from 'lucide-react';
import { formatWatLongDate } from '../../../utils/watTime';

export interface PreviewTemplateConfig {
  id: string;
  styleKey:
    | 'gvox_signature'
    | 'premium_corporate'
    | 'classic_institutional'
    | 'royal_achievement'
    | 'modern_professional';
  name: string;
  accentColor: string;
  secondaryColor: string;
  orientation: 'landscape' | 'portrait';
  headingParticipation: string;
  headingWinner: string;
  subheadingText: string;
  bodyTextParticipation: string;
  bodyTextWinner: string;
  footerNote: string;
  signatory1Name: string;
  signatory1Title: string;
  signatory2Name: string;
  signatory2Title: string;
  organizationLogoUrl: string;
  signature1Url: string;
  signature2Url: string;
  officialSealUrl: string;
  showVoteTotalsOnWinner: boolean;
  showCandidatePhotoOnWinner: boolean;
}

export interface PreviewCertificateData {
  certificateId: string;
  category: 'PARTICIPATION' | 'WINNER';
  recipientName: string;
  organization: string;
  electionTitle: string;
  electionDate?: string;
  issueDate?: string;
  positionTitle?: string | null;
  candidatePhotoUrl?: string;
  votesCount?: number;
  votePercentage?: number;
  description?: string;
  orientation?: 'landscape' | 'portrait';
  verificationStatus?: 'VALID' | 'REVOKED';
  signatory1Name?: string;
  signatory1Title?: string;
  signatory2Name?: string;
  signatory2Title?: string;
  organizationLogoUrl?: string;
  signature1Url?: string;
  signature2Url?: string;
  officialSealUrl?: string;
  qrVerificationUrl?: string;
}

interface CertificateTemplatePreviewProps {
  certificate: PreviewCertificateData;
  template: PreviewTemplateConfig;
  showExportActions?: boolean;
  onDownloadServerPdf?: () => void;
}

export const CertificateTemplatePreview: React.FC<CertificateTemplatePreviewProps> = ({
  certificate,
  template,
  showExportActions = false,
  onDownloadServerPdf,
}) => {
  const certRef = useRef<HTMLDivElement>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [downloadingPng, setDownloadingPng] = useState(false);

  const isWinner = certificate.category === 'WINNER';
  const orientation = certificate.orientation || template.orientation || 'landscape';
  const isLandscape = orientation === 'landscape';
  const isRevoked = certificate.verificationStatus === 'REVOKED';

  const styleKey = template.styleKey || 'gvox_signature';
  const accent = template.accentColor || '#F36B14';
  const secondary = template.secondaryColor || '#111111';

  const verifyUrl =
    certificate.qrVerificationUrl ||
    `${typeof window !== 'undefined' ? window.location.origin : 'https://gvox.org'}/?verify-cert=${encodeURIComponent(
      certificate.certificateId
    )}`;

  useEffect(() => {
    QRCode.toDataURL(verifyUrl, {
      width: 140,
      margin: 1,
      color: { dark: '#111111', light: '#FFFFFF' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [verifyUrl]);

  const handleDownloadPng = async () => {
    if (!certRef.current) return;
    setDownloadingPng(true);
    try {
      const canvas = await html2canvas(certRef.current, {
        scale: 2.5,
        useCORS: true,
        backgroundColor: '#FFFFFF',
      });
      const link = document.createElement('a');
      const safeName = certificate.recipientName
        .trim()
        .replace(/[^a-zA-Z0-9\s_-]/g, '')
        .replace(/\s+/g, '_');
      link.download = `GVOX_${isWinner ? 'Winner' : 'Participation'}_Certificate_${safeName || 'Recipient'}.png`;
      link.href = canvas.toDataURL('image/png', 1.0);
      link.click();
    } finally {
      setDownloadingPng(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const formatDate = (raw?: string) => {
    const iso = raw || new Date().toISOString();
    const formatted = formatWatLongDate(iso);
    return formatted === 'Not configured' ? String(raw || '') : formatted;
  };

  const orgLogo = certificate.organizationLogoUrl || template.organizationLogoUrl;
  const sig1Url = certificate.signature1Url || template.signature1Url;
  const sig2Url = certificate.signature2Url || template.signature2Url;
  const sealUrl = certificate.officialSealUrl || template.officialSealUrl;

  const sig1Name = certificate.signatory1Name || template.signatory1Name || 'Chief Returning Officer';
  const sig1Title = certificate.signatory1Title || template.signatory1Title || 'Returning Officer';
  const sig2Name = certificate.signatory2Name || template.signatory2Name || 'Electoral Administrator';
  const sig2Title = certificate.signatory2Title || template.signatory2Title || 'Approving Official';

  const bgSurface =
    styleKey === 'royal_achievement' || styleKey === 'classic_institutional'
      ? 'bg-[#FFFCF5]'
      : 'bg-white';

  const headingFontClass =
    styleKey === 'classic_institutional' || styleKey === 'royal_achievement'
      ? 'font-serif'
      : 'font-sans';

  return (
    <div className="space-y-3">
      {showExportActions && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {onDownloadServerPdf && (
            <button
              type="button"
              onClick={onDownloadServerPdf}
              className="admin-cmd-btn admin-cmd-btn-primary text-xs"
            >
              <Download className="w-3.5 h-3.5 text-white" />
              <span>Download Official PDF</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={downloadingPng}
            className="admin-cmd-btn admin-cmd-btn-surface text-xs"
          >
            <Download className="w-3.5 h-3.5 text-[#F36B14]" />
            <span>{downloadingPng ? 'Rendering PNG...' : 'Download High-Res PNG'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="admin-cmd-btn admin-cmd-btn-surface text-xs"
          >
            <Printer className="w-3.5 h-3.5 text-[#F36B14]" />
            <span>Print Certificate</span>
          </button>
        </div>
      )}

      <div className="w-full overflow-x-auto pb-1">
        <div
          ref={certRef}
          className={`relative mx-auto ${bgSurface} text-[#111111] shadow-md overflow-hidden select-none border ${
            isLandscape ? 'w-full max-w-[880px] aspect-[297/210]' : 'w-full max-w-[560px] aspect-[210/297]'
          }`}
          style={{ borderColor: accent }}
        >
          {/* Modern Architectural Left Rail */}
          {styleKey === 'modern_professional' && (
            <>
              <div
                className={`absolute inset-y-0 left-0 ${isLandscape ? 'w-7' : 'w-5'}`}
                style={{ backgroundColor: secondary }}
              />
              <div
                className={`absolute inset-y-0 ${isLandscape ? 'left-7' : 'left-5'} w-1.5`}
                style={{ backgroundColor: accent }}
              />
            </>
          )}

          {/* Institutional Double Frame */}
          <div
            className="absolute inset-3 border-2 pointer-events-none"
            style={{ borderColor: accent }}
          />
          <div
            className="absolute inset-4.5 border pointer-events-none"
            style={{ borderColor: secondary, opacity: 0.5 }}
          />

          {/* Corner geometric triangles for Signature / Royal / Corporate */}
          {styleKey !== 'modern_professional' && (
            <>
              <div
                className="absolute top-3 left-3 w-7 h-7 pointer-events-none"
                style={{
                  background: `linear-gradient(135deg, ${accent} 50%, transparent 50%)`,
                }}
              />
              <div
                className="absolute top-3 right-3 w-7 h-7 pointer-events-none"
                style={{
                  background: `linear-gradient(225deg, ${accent} 50%, transparent 50%)`,
                }}
              />
              <div
                className="absolute bottom-3 left-3 w-7 h-7 pointer-events-none"
                style={{
                  background: `linear-gradient(45deg, ${accent} 50%, transparent 50%)`,
                }}
              />
              <div
                className="absolute bottom-3 right-3 w-7 h-7 pointer-events-none"
                style={{
                  background: `linear-gradient(315deg, ${accent} 50%, transparent 50%)`,
                }}
              />
            </>
          )}

          {/* Revoked Watermark Overlay */}
          {isRevoked && (
            <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
              <div className="-rotate-12 border-4 border-red-600/75 px-8 py-2 text-3xl sm:text-5xl font-black tracking-[0.25em] text-red-600/75 bg-white/80">
                REVOKED
              </div>
            </div>
          )}

          {/* Main Certificate Content Canvas */}
          <div
            className={`relative z-10 h-full flex flex-col justify-between px-8 sm:px-12 py-7 sm:py-9 ${
              styleKey === 'modern_professional' ? 'pl-12 sm:pl-16' : ''
            }`}
          >
            {/* Header Row: Brand & Org Logo */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                {orgLogo ? (
                  <img
                    src={orgLogo}
                    alt="Organization Logo"
                    className="w-11 h-11 object-contain shrink-0"
                  />
                ) : (
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-black text-sm shrink-0"
                    style={{ backgroundColor: accent }}
                  >
                    GV
                  </div>
                )}
                <div className="min-w-0 text-left">
                  <p
                    className="text-[10px] font-extrabold uppercase tracking-[0.18em] truncate"
                    style={{ color: accent }}
                  >
                    G-VOX ELECTORAL SYSTEM
                  </p>
                  <p className="text-xs font-extrabold text-[#111111] truncate uppercase">
                    {certificate.organization || 'G-VOX Electoral Authority'}
                  </p>
                </div>
              </div>

              {isWinner && template.showCandidatePhotoOnWinner && certificate.candidatePhotoUrl ? (
                <div
                  className="w-16 h-20 rounded-lg overflow-hidden border-2 shrink-0 bg-white"
                  style={{ borderColor: accent }}
                >
                  <img
                    src={certificate.candidatePhotoUrl}
                    alt={certificate.recipientName}
                    className="w-full h-full object-cover object-top"
                  />
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold text-[#111111]/70">
                  <Award className="w-4 h-4 shrink-0" style={{ color: accent }} />
                  <span>{isWinner ? 'VICTORY RETURN' : 'PARTICIPATION'}</span>
                </div>
              )}
            </div>

            {/* Centerpiece Typography */}
            <div className="text-center space-y-2.5 my-auto px-2">
              <p
                className="text-[10px] font-extrabold uppercase tracking-[0.22em]"
                style={{ color: accent }}
              >
                {template.subheadingText || 'Official Verifiable Credential'}
              </p>

              <h2
                className={`${headingFontClass} font-black tracking-tight text-[#111111] leading-tight ${
                  isLandscape ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
                }`}
              >
                {isWinner
                  ? template.headingWinner || 'CERTIFICATE OF ELECTION VICTORY'
                  : template.headingParticipation || 'CERTIFICATE OF PARTICIPATION'}
              </h2>

              <div className="w-24 h-0.5 mx-auto" style={{ backgroundColor: accent }} />

              <p className="text-[11px] font-semibold uppercase tracking-widest text-[#111111]/60 pt-1">
                {isWinner ? 'Officially Awarded To' : 'This Certifies That'}
              </p>

              <p
                className={`${headingFontClass} font-black text-[#111111] leading-tight px-4 pb-1 border-b border-[#111111]/20 inline-block max-w-full truncate ${
                  isLandscape ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
                }`}
              >
                {certificate.recipientName}
              </p>

              <p className="text-[11px] sm:text-xs text-[#111111]/80 max-w-xl mx-auto leading-relaxed">
                {certificate.description ||
                  (isWinner ? template.bodyTextWinner : template.bodyTextParticipation)}
              </p>

              {/* Election / Position Highlight */}
              <div
                className="mx-auto max-w-lg rounded-lg px-4 py-2 border"
                style={{
                  backgroundColor: '#FFF1E6',
                  borderColor: accent,
                }}
              >
                {isWinner && certificate.positionTitle ? (
                  <>
                    <p className="text-xs sm:text-sm font-black text-[#111111] uppercase tracking-wide">
                      Elected: {certificate.positionTitle}
                    </p>
                    <p className="text-[11px] font-bold text-[#C2510A]">
                      {certificate.electionTitle}
                      {template.showVoteTotalsOnWinner && typeof certificate.votesCount === 'number'
                        ? ` · ${certificate.votesCount} Votes (${Number(certificate.votePercentage || 0).toFixed(1)}%)`
                        : ''}
                    </p>
                  </>
                ) : (
                  <p className="text-xs sm:text-sm font-extrabold text-[#111111]">
                    {certificate.electionTitle}
                  </p>
                )}
              </div>
            </div>

            {/* Bottom Footer: Signatories, Official Seal, Scannable QR & Cert Metadata */}
            <div className="space-y-2.5 pt-2">
              <div className="grid grid-cols-3 items-end gap-3">
                {/* Signatory 1 */}
                <div className="text-center">
                  <div className="h-9 flex items-end justify-center mb-1">
                    {sig1Url ? (
                      <img src={sig1Url} alt={sig1Name} className="max-h-9 max-w-[110px] object-contain" />
                    ) : (
                      <span className="font-serif italic text-xs text-[#111111]/45">Authorized Signature</span>
                    )}
                  </div>
                  <div className="border-t border-[#111111]/60 pt-1">
                    <p className="text-[10px] font-extrabold text-[#111111] truncate">{sig1Name}</p>
                    <p className="text-[9px] text-[#111111]/65 truncate">{sig1Title}</p>
                  </div>
                </div>

                {/* Seal & QR Verification */}
                <div className="flex items-center justify-center gap-2.5">
                  {sealUrl ? (
                    <img src={sealUrl} alt="Official Seal" className="w-12 h-12 object-contain shrink-0" />
                  ) : (
                    <div
                      className="w-11 h-11 rounded-full border-2 flex flex-col items-center justify-center text-[7px] font-black leading-tight shrink-0"
                      style={{ borderColor: accent, color: accent }}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>SEAL</span>
                    </div>
                  )}
                  {qrDataUrl && (
                    <img
                      src={qrDataUrl}
                      alt={`Verify ${certificate.certificateId}`}
                      className="w-12 h-12 border border-[#111111]/15 bg-white p-0.5 shrink-0"
                    />
                  )}
                </div>

                {/* Signatory 2 */}
                <div className="text-center">
                  <div className="h-9 flex items-end justify-center mb-1">
                    {sig2Url ? (
                      <img src={sig2Url} alt={sig2Name} className="max-h-9 max-w-[110px] object-contain" />
                    ) : (
                      <span className="font-serif italic text-xs text-[#111111]/45">Authorized Signature</span>
                    )}
                  </div>
                  <div className="border-t border-[#111111]/60 pt-1">
                    <p className="text-[10px] font-extrabold text-[#111111] truncate">{sig2Name}</p>
                    <p className="text-[9px] text-[#111111]/65 truncate">{sig2Title}</p>
                  </div>
                </div>
              </div>

              <div className="border-t border-[#111111]/10 pt-1.5 flex flex-wrap items-center justify-between gap-2 text-[9px] font-mono text-[#111111]/70 tabular-nums">
                <span>ID: {certificate.certificateId}</span>
                <span>Issued: {formatDate(certificate.issueDate)}</span>
                <span>Election: {formatDate(certificate.electionDate)}</span>
                <span className={isRevoked ? 'text-red-700 font-bold' : 'text-emerald-700 font-bold'}>
                  {isRevoked ? 'REVOKED' : 'VERIFIED VALID'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
