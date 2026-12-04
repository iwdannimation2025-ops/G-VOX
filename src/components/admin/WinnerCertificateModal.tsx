import React, { useState, useEffect } from 'react';
import { Award, Printer, X, Download, ShieldCheck, CheckCircle2, Loader2, AlertCircle, ArrowLeft, QrCode } from 'lucide-react';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import QRCodeLib from 'qrcode';
import { AdminModalFrame } from './AdminModalFrame';

export interface CandidateWinnerData {
  candidateId?: string;
  candidateName: string;
  studentName?: string;
  className?: string;
  class?: string;
  term?: string;
  session?: string;
  candidateParty?: string;
  department?: string;
  candidatePhoto?: string;
  positionTitle?: string;
  votesCount?: number;
  totalPositionVotes?: number;
  votePercentage?: number;
  electionTitle?: string;
  organization?: string;
  electionDate?: string;
  email?: string;
  phone?: string;
  candidateNumber?: string | number;
  isUnopposed?: boolean;
}

interface WinnerCertificateModalProps {
  winner: CandidateWinnerData | null;
  chiefReturningOfficer?: string;
  onClose: () => void;
}

export const WinnerCertificateModal: React.FC<WinnerCertificateModalProps> = ({
  winner,
  chiefReturningOfficer = 'Dr. Arthur Pendelton',
  onClose,
}) => {
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfSuccessMessage, setPdfSuccessMessage] = useState<string | null>(null);
  const [pdfErrorMessage, setPdfErrorMessage] = useState<string | null>(null);

  // Dynamic Signatory (replaces Dr. Arthur Pendelton with Field C input)
  const [officerName, setOfficerName] = useState(chiefReturningOfficer.trim() || 'Dr. Arthur Pendelton');

  React.useEffect(() => {
    if (chiefReturningOfficer) {
      setOfficerName(chiefReturningOfficer.trim() || 'Dr. Arthur Pendelton');
    }
  }, [chiefReturningOfficer]);

  const certificateId = React.useMemo(() => {
    return `CERT-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
  }, []);

  const issueDate = React.useMemo(() => {
    return new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }, []);

  const [certQrCodeUrl, setCertQrCodeUrl] = useState<string>('');

  useEffect(() => {
    if (winner) {
      const payload = JSON.stringify({
        certId: certificateId,
        winner: winner.candidateName || winner.studentName,
        office: winner.positionTitle,
        election: winner.electionTitle,
        organization: winner.organization,
        votes: winner.votesCount,
        percentage: `${winner.votePercentage || 0}%`,
        issuedDate: issueDate,
        verified: true,
      });
      QRCodeLib.toDataURL(payload, {
        width: 140,
        margin: 1,
        color: {
          dark: '#F36B14',
          light: '#FFFFFF',
        },
      })
        .then((url) => setCertQrCodeUrl(url))
        .catch(() => {});
    }
  }, [winner, certificateId, issueDate]);

  /**
   * Generates sanitized candidate name filename:
   * e.g. "Candidate_Name.pdf"
   */
  const getCandidateFilename = (data: CandidateWinnerData): string => {
    const rawName = data.candidateName || data.studentName || 'Candidate';
    const cleanName = rawName.trim().replace(/[^a-zA-Z0-9_\-\s]/g, '').replace(/\s+/g, '_').replace(/_+/g, '_');
    return `${cleanName || 'Candidate'}.pdf`;
  };

  const handlePrint = () => {
    if (!winner || !winner.candidateName) {
      setPdfErrorMessage('Cannot print: Certificate report data is empty or missing.');
      return;
    }
    const originalTitle = document.title;
    const filename = getCandidateFilename(winner).replace(/\.pdf$/i, '');
    document.title = filename;
    window.print();
    setTimeout(() => {
      document.title = originalTitle;
    }, 1000);
  };

  /**
   * Core PDF generator using html2canvas + jsPDF
   * Captures the certificate report sheet on screen and downloads it as CandidateName.pdf
   */
  const handleDownloadPdf = async () => {
    if (!winner || !winner.candidateName || winner.candidateName.trim() === '') {
      setPdfErrorMessage('Cannot generate PDF: Certificate report data is empty or not loaded.');
      return;
    }

    setIsGeneratingPdf(true);
    setPdfErrorMessage(null);
    setPdfSuccessMessage(null);

    try {
      const element = document.getElementById('printable-certificate');
      if (!element) {
        throw new Error('Certificate sheet element not found in DOM.');
      }

      // Preload images
      const images = Array.from(element.querySelectorAll('img'));
      await Promise.all(
        images.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise((res) => {
            img.onload = res;
            img.onerror = res;
          });
        })
      );

      // Render high-res canvas (scale: 2 for crisp vector typography)
      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        logging: false,
        imageTimeout: 10000,
        windowWidth: 800,
        ignoreElements: (el) => {
          return el.classList.contains('no-pdf-export');
        },
      });

      // A4 portrait standard dimensions: 210mm x 297mm
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pdfWidth = 210;
      const pdfHeight = 297;
      const margin = 12; // 12mm margins
      const printWidth = pdfWidth - margin * 2; // 186mm

      const imgWidthPx = canvas.width;
      const imgHeightPx = canvas.height;
      const printHeight = (imgHeightPx * printWidth) / imgWidthPx;

      const imgData = canvas.toDataURL('image/jpeg', 0.98);

      // Center vertically on page if it fits
      let yOffset = margin;
      if (printHeight < pdfHeight - margin * 2) {
        yOffset = (pdfHeight - printHeight) / 2;
      }

      pdf.addImage(imgData, 'JPEG', margin, yOffset, printWidth, printHeight);

      const downloadFilename = getCandidateFilename(winner);
      pdf.save(downloadFilename);

      setPdfSuccessMessage(`Successfully downloaded ${downloadFilename}`);
      setTimeout(() => {
        setPdfSuccessMessage(null);
      }, 5000);
    } catch (err: any) {
      console.error('Certificate PDF generation error:', err);
      setPdfErrorMessage(err?.message || 'Failed to generate PDF. Please use the Print button as an alternative.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  if (!winner) {
    return null;
  }

  const displayCandidateName = winner.candidateName || winner.studentName || 'Elected Candidate';

  return (
    <AdminModalFrame
      onClose={onClose}
      zIndexClass="z-[60]"
      title="Official Certificate of Return"
      subtitle={`${displayCandidateName} · ${winner.positionTitle || 'Elective Office'}`}
      icon={<Award className="w-5 h-5" />}
      headerTone="porcelain"
      defaultSize="4xl"
      printHiddenChrome
      customBodyLayout
      headerActions={
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isGeneratingPdf}
            className="admin-cmd-btn admin-cmd-btn-primary px-3 sm:px-4 py-2 text-xs font-extrabold gap-1.5"
            title={`Download PDF as ${getCandidateFilename(winner)}`}
          >
            {isGeneratingPdf ? (
              <>
                <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin text-white shrink-0" />
                <span className="hidden sm:inline">Generating PDF...</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white shrink-0" />
                <span className="hidden sm:inline">Download PDF</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handlePrint}
            disabled={isGeneratingPdf}
            className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold gap-1.5"
            title="Print Certificate"
          >
            <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#F36B14] shrink-0" />
            <span className="hidden md:inline">Print</span>
          </button>
        </div>
      }
      footerClassName="justify-between"
      footer={
        <>
          <span className="font-mono text-[10px] sm:text-[11px] text-[#111111]/75">
            Saved file name: <strong className="text-[#111111]">{getCandidateFilename(winner)}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              <span>Back to Dashboard</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-bold gap-1.5"
            >
              {isGeneratingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Download className="w-3.5 h-3.5 shrink-0" />}
              <span>Download PDF</span>
            </button>
          </div>
        </>
      }
    >
      {/* Success / Error Notification Toasts */}
      {pdfSuccessMessage && (
        <div className="print:hidden bg-[#FFF1E6] border-b border-[#F36B14]/25 text-[#111111] px-4 py-2.5 text-xs font-bold flex items-center justify-between z-30 shrink-0">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#F36B14]" />
            <span>{pdfSuccessMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setPdfSuccessMessage(null)}
            className="admin-cmd-btn admin-cmd-btn-icon !min-w-[28px] !min-h-[28px] p-1 text-[#C2510A]"
            title="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {pdfErrorMessage && (
        <div className="print:hidden bg-[#FFF1E6] border-b border-[#F36B14]/30 text-[#C2510A] px-4 py-2.5 text-xs font-bold flex items-center justify-between z-30 shrink-0">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#F36B14]" />
            <span>{pdfErrorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setPdfErrorMessage(null)}
            className="admin-cmd-btn admin-cmd-btn-icon !min-w-[28px] !min-h-[28px] p-1 text-[#C2510A]"
            title="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Certificate Display Area (Responsive Scrollable Container) */}
      <div className="p-2 sm:p-4 md:p-6 bg-[#FFF1E6]/40 flex-1 min-h-0 overflow-y-auto overflow-x-auto overscroll-contain flex justify-center items-start print:p-0 print:bg-white print:overflow-visible">
        {/* Printable A4 Portrait Certificate Document Sheet */}
          <div
            id="printable-certificate"
            className="w-full max-w-2xl bg-white text-[#111111] rounded-2xl p-3 sm:p-6 md:p-8 shadow-xl relative border border-[#F36B14]/20 my-auto"
          >
            {/* Ornamental Dual Border Frame (Portrait Proportion) */}
            <div className="bg-white border-[4px] sm:border-[8px] md:border-[10px] border-double border-[#F36B14] p-4 sm:p-7 md:p-9 rounded-xl relative overflow-hidden text-center space-y-4 sm:space-y-6">
              
              {/* Background Watermark Seal */}
              <div className="absolute inset-0 flex items-center justify-center opacity-[0.04] pointer-events-none">
                <ShieldCheck className="w-56 sm:w-80 md:w-[420px] h-56 sm:h-80 md:h-[420px] text-[#F36B14]" />
              </div>

              {/* Institution / Electoral Header */}
              <div className="space-y-1 sm:space-y-2 border-b-2 border-[#F36B14] pb-3 sm:pb-4 relative z-10">
                <div className="flex items-center justify-center gap-1.5 text-[#C2510A] font-serif font-black tracking-wider sm:tracking-widest text-[8px] sm:text-[10px] md:text-xs uppercase">
                  <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-5 md:h-5 text-[#F36B14] shrink-0" />
                  <span>G-VOX APPLICATION & GOVERNANCE BOARD</span>
                </div>
                <h1 className="text-lg sm:text-2xl md:text-3xl font-serif font-black text-[#111111] uppercase tracking-wide sm:tracking-wider leading-tight">
                  {winner.organization || 'Electoral Commission'}
                </h1>
                <p className="text-[9px] sm:text-[11px] md:text-xs font-serif italic text-[#C2510A]">
                  Official Declaration of Election Outcome & Certificate of Return
                </p>
              </div>

              {/* Certificate Title & Serial */}
              <div className="py-0.5 space-y-1 relative z-10">
                <h2 className="text-base sm:text-xl md:text-2xl lg:text-3xl font-serif font-black text-[#C2510A] uppercase tracking-wide sm:tracking-widest underline decoration-[#F36B14]/60 decoration-2 underline-offset-4 sm:underline-offset-8">
                  Certificate of Return
                </h2>
                <p className="text-[8px] sm:text-[10px] font-mono font-bold text-[#111111]/70 pt-0.5 tabular-nums">
                  Serial No: {certificateId}
                </p>
              </div>

              {/* Candidate Photo & Winner Details */}
              <div className="max-w-xl mx-auto space-y-4 sm:space-y-5 relative z-10">
                {/* Photo with Seal Badge */}
                <div className="flex justify-center">
                  <div className="relative">
                    <img
                      src={winner.candidatePhoto || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&h=200&fit=crop&crop=faces'}
                      alt={displayCandidateName}
                      crossOrigin="anonymous"
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 sm:w-28 sm:h-28 md:w-32 md:h-32 rounded-2xl object-cover border-3 sm:border-4 border-[#F36B14] shadow-lg bg-white"
                    />
                    <div className="absolute -bottom-1.5 -right-1.5 sm:-bottom-2 sm:-right-2 bg-[#F36B14] text-white p-1.5 sm:p-2 rounded-full shadow-md border-2 border-white">
                      <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 sm:space-y-3.5 text-[#111111] font-serif leading-relaxed">
                  <p className="text-[11px] sm:text-xs md:text-sm text-[#111111]/80">
                    This is to solemnly certify that
                  </p>

                  <h3 className="text-lg sm:text-2xl md:text-3xl font-black text-[#111111] border-b-2 border-dashed border-[#F36B14]/40 pb-1 inline-block px-3 sm:px-8">
                    {displayCandidateName}
                  </h3>

                  <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                    <span className="text-[9px] sm:text-[11px] font-sans font-bold text-[#111111] uppercase bg-[#FFF1E6]/70 border border-[#F36B14]/25 px-2.5 sm:px-3.5 py-0.5 rounded-lg">
                      Affiliation / Slate: <strong className="underline">{winner.candidateParty || winner.className || 'Independent'}</strong>
                    </span>
                    {winner.candidateNumber && (
                      <span className="text-[9px] sm:text-[11px] font-mono font-bold text-[#111111] bg-[#FFF1E6]/70 border border-[#F36B14]/25 px-2.5 py-0.5 rounded-lg tabular-nums">
                        Ballot #{winner.candidateNumber}
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] sm:text-xs md:text-sm text-[#111111]/80 px-1 sm:px-3 leading-normal">
                    having satisfied all statutory requirements of the electoral law and scored the lawful majority votes (
                    <strong className="text-[#111111] font-bold tabular-nums">{winner.votesCount || 0} votes</strong>, comprising{' '}
                    <strong className="text-[#C2510A] font-bold tabular-nums">{winner.votePercentage || 0}%</strong> of ballots cast in this contest) is hereby officially proclaimed the
                  </p>

                  {/* Proclaimed Office Badge */}
                  <div className="bg-[#FFF1E6]/60 border-2 border-[#F36B14] py-2 sm:py-3 px-4 sm:px-8 rounded-xl inline-block shadow-xs">
                    <span className="text-[8px] sm:text-[9px] md:text-[10px] uppercase tracking-wider sm:tracking-widest font-sans font-extrabold text-[#C2510A] block">
                      DULY ELECTED OFFICER TO THE POSITION OF
                    </span>
                    <span className="text-base sm:text-xl md:text-2xl font-black font-serif text-[#111111] uppercase">
                      {winner.positionTitle || 'Executive Position'}
                    </span>
                  </div>

                  <p className="text-[10px] sm:text-[11px] md:text-xs text-[#111111]/80 font-serif pt-1">
                    In the <strong className="text-[#111111]">{winner.electionTitle || 'General Election'}</strong> concluded on{' '}
                    <strong className="text-[#111111] tabular-nums">{winner.electionDate ? new Date(winner.electionDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : issueDate}</strong>.
                  </p>
                </div>
              </div>

              {/* Signatures, Verification QR Code & Official Seal */}
              <div className="pt-4 sm:pt-6 border-t-2 border-[#F36B14]/30 grid grid-cols-3 gap-2 sm:gap-4 items-end text-left font-serif text-[9px] sm:text-xs relative z-10">
                {/* Left: Signatory */}
                <div className="space-y-1.5 sm:space-y-3">
                  <div className="h-7 sm:h-9 border-b border-[#F36B14] w-28 sm:w-40 flex items-end pb-0.5">
                    <span className="text-[#111111] font-serif text-xs sm:text-sm italic font-bold">
                      {officerName || 'Dr. Arthur Pendelton'}
                    </span>
                  </div>
                  <div>
                    <p className="font-bold text-[#111111] text-[9px] sm:text-xs">Electoral Chairman</p>
                    <p className="text-[7px] sm:text-[9px] text-[#111111]/70">Governance Board</p>
                  </div>
                </div>

                {/* Center: Cryptographic QR Code Verification */}
                <div className="flex flex-col items-center justify-center text-center space-y-1">
                  <div className="p-1 bg-white border border-[#F36B14]/30 rounded-lg shadow-2xs">
                    {certQrCodeUrl ? (
                      <img
                        src={certQrCodeUrl}
                        alt="Verification QR Code"
                        className="w-12 h-12 sm:w-16 sm:h-16 object-contain"
                      />
                    ) : (
                      <div className="w-12 h-12 sm:w-16 sm:h-16 flex items-center justify-center">
                        <QrCode className="w-8 h-8 text-[#F36B14]/50" />
                      </div>
                    )}
                  </div>
                  <span className="text-[7px] sm:text-[8px] font-sans font-bold text-[#C2510A] uppercase tracking-tight">
                    Scan to Verify
                  </span>
                </div>

                {/* Right: Official Electoral Seal */}
                <div className="space-y-1.5 sm:space-y-3 text-right flex flex-col items-end">
                  <div className="w-12 h-12 sm:w-16 sm:h-16 border-2 border-[#F36B14] rounded-full flex items-center justify-center p-1 text-[7px] sm:text-[8px] font-extrabold text-[#111111] uppercase text-center leading-tight shadow-xs bg-[#FFF1E6]/40">
                    Official Electoral Seal
                  </div>
                  <div>
                    <p className="font-bold text-[#111111] text-[9px] sm:text-xs">Date of Issuance</p>
                    <p className="text-[7px] sm:text-[9px] font-mono text-[#C2510A] font-bold tabular-nums">{issueDate}</p>
                  </div>
                </div>
              </div>

            </div>

          </div>
        </div>
    </AdminModalFrame>
  );
};
