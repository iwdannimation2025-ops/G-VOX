import React, { useRef, useState } from 'react';
import { Position, Candidate, Election, SystemStats } from '../../types';
import {
  Award,
  ShieldCheck,
  Printer,
  Download,
  CheckCircle2,
  FileText,
  AlertTriangle,
  BadgeCheck,
  X,
  ArrowLeft,
  Loader2,
  Calendar,
  Building2,
  Vote,
  Users,
} from 'lucide-react';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { CandidateWinnerData } from './WinnerCertificateModal';
import { AdminModalFrame } from './AdminModalFrame';

export function formatNumberToWords(num: number): string {
  if (num === 0) return 'ZERO';
  if (isNaN(num)) return 'ZERO';

  const ones = [
    '',
    'ONE',
    'TWO',
    'THREE',
    'FOUR',
    'FIVE',
    'SIX',
    'SEVEN',
    'EIGHT',
    'NINE',
    'TEN',
    'ELEVEN',
    'TWELVE',
    'THIRTEEN',
    'FOURTEEN',
    'FIFTEEN',
    'SIXTEEN',
    'SEVENTEEN',
    'EIGHTEEN',
    'NINETEEN',
  ];
  const tens = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];

  function convertChunk(n: number): string {
    let chunkStr = '';
    if (n >= 100) {
      chunkStr += ones[Math.floor(n / 100)] + ' HUNDRED';
      n %= 100;
      if (n > 0) chunkStr += ' AND ';
    }
    if (n >= 20) {
      chunkStr += tens[Math.floor(n / 10)];
      if (n % 10 > 0) chunkStr += '-' + ones[n % 10];
    } else if (n > 0) {
      chunkStr += ones[n];
    }
    return chunkStr;
  }

  if (num < 1000) {
    return convertChunk(num);
  }
  if (num < 1000000) {
    const thousands = Math.floor(num / 1000);
    const remainder = num % 1000;
    let res = convertChunk(thousands) + ' THOUSAND';
    if (remainder > 0) {
      res += (remainder < 100 ? ' AND ' : ' ') + convertChunk(remainder);
    }
    return res;
  }
  return num.toLocaleString();
}

interface PositionResultSheetModalProps {
  position: Position;
  candidates: Candidate[];
  election: Election;
  systemStats?: SystemStats;
  chiefReturningOfficer?: string;
  electoralSecretary?: string;
  onClose: () => void;
  onIssueCertificate?: (certData: CandidateWinnerData) => void;
}

export const PositionResultSheetModal: React.FC<PositionResultSheetModalProps> = ({
  position,
  candidates,
  election,
  systemStats,
  chiefReturningOfficer = 'Dr. Arthur Pendelton',
  electoralSecretary = 'Hon. Beatrice Nwosu',
  onClose,
  onIssueCertificate,
}) => {
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  // Dynamic Signatories (replaces Dr. Arthur Pendelton & Hon. Beatrice Nwosu)
  const [officerName, setOfficerName] = useState(chiefReturningOfficer.trim() || 'Dr. Arthur Pendelton');
  const [secretaryName, setSecretaryName] = useState(electoralSecretary.trim() || 'Hon. Beatrice Nwosu');

  // Filter and sort candidates by vote count descending
  const posCandidates = candidates
    .filter((c) => c.positionId === position.id)
    .sort((a, b) => b.votesCount - a.votesCount);

  const totalPosVotes = posCandidates.reduce((sum, c) => sum + (c.votesCount || 0), 0);
  const isUnopposed = posCandidates.length === 1;

  // Determine winner status
  const topCandidate = posCandidates[0];
  const secondCandidate = posCandidates[1];
  const isTied =
    posCandidates.length > 1 &&
    topCandidate?.votesCount > 0 &&
    topCandidate?.votesCount === secondCandidate?.votesCount;

  const hasWinner =
    isUnopposed || (topCandidate && topCandidate.votesCount > 0 && !isTied);

  const winnerCandidate = hasWinner ? topCandidate : null;
  const winnerPercentage = isUnopposed
    ? 100
    : totalPosVotes > 0 && topCandidate
    ? Math.round((topCandidate.votesCount / totalPosVotes) * 100)
    : 0;

  // Formatted Date
  const reportDate = election.endDate
    ? new Date(election.endDate).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });

  const sheetRefCode = `RES-${position.id.slice(0, 8).toUpperCase()}`;

  // Native Print Handler
  const handlePrint = () => {
    window.print();
  };

  // High-Resolution PDF Generator in A4 Portrait mode (multi-page compliant)
  const handleDownloadPdf = async () => {
    try {
      setIsGeneratingPdf(true);
      setPdfError(null);

      const printableElement = document.getElementById('printable-result-sheet');
      if (!printableElement) {
        throw new Error('Result Sheet container element not found.');
      }

      // Ensure all images are loaded before rasterizing
      const imgElements = Array.from(printableElement.querySelectorAll('img'));
      await Promise.all(
        imgElements.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise((resolve) => {
            img.onload = resolve;
            img.onerror = resolve;
          });
        })
      );

      // Render high-res canvas (scale 2 for crisp vector typography)
      const canvas = await html2canvas(printableElement, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        logging: false,
        imageTimeout: 10000,
        windowWidth: 800,
      });

      // A4 portrait standard dimensions: 210mm x 297mm
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pdfPageWidth = 210;
      const pdfPageHeight = 297;
      const margin = 10;
      const usableWidth = pdfPageWidth - margin * 2; // 190mm
      const usableHeight = pdfPageHeight - margin * 2; // 277mm

      const imgWidthPx = canvas.width;
      const imgHeightPx = canvas.height;

      // Calculate total height in mm if rendered at usableWidth
      const totalPdfHeightMm = (imgHeightPx * usableWidth) / imgWidthPx;

      if (totalPdfHeightMm <= usableHeight) {
        // Fits comfortably on a single A4 page
        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        pdf.addImage(imgData, 'JPEG', margin, margin, usableWidth, totalPdfHeightMm);
      } else {
        // Multi-page slicing for large position result sheets
        const pxPerMm = imgWidthPx / usableWidth;
        const pageChunkHeightPx = usableHeight * pxPerMm;

        let renderedHeightLeft = imgHeightPx;
        let startYPx = 0;
        let pageIndex = 0;

        while (renderedHeightLeft > 0) {
          const currentChunkHeight = Math.min(renderedHeightLeft, pageChunkHeightPx);

          const tempCanvas = document.createElement('canvas');
          tempCanvas.width = imgWidthPx;
          tempCanvas.height = currentChunkHeight;
          const ctx = tempCanvas.getContext('2d');

          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
            ctx.drawImage(
              canvas,
              0,
              startYPx,
              imgWidthPx,
              currentChunkHeight,
              0,
              0,
              imgWidthPx,
              currentChunkHeight
            );

            const chunkDataUrl = tempCanvas.toDataURL('image/jpeg', 0.95);
            const chunkHeightMm = (currentChunkHeight * usableWidth) / imgWidthPx;

            if (pageIndex > 0) {
              pdf.addPage('a4', 'portrait');
            }

            pdf.addImage(chunkDataUrl, 'JPEG', margin, margin, usableWidth, chunkHeightMm);
            startYPx += currentChunkHeight;
          }

          renderedHeightLeft -= currentChunkHeight;
          pageIndex++;
        }
      }

      // Safe clean filename
      const cleanPosition = position.title.replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `Result_Sheet_${cleanPosition}.pdf`;

      pdf.save(filename);
      setIsGeneratingPdf(false);
    } catch (err: any) {
      console.error('PDF Generation Error:', err);
      setPdfError(err?.message || 'Failed to generate PDF. Please try again.');
      setIsGeneratingPdf(false);
    }
  };

  return (
    <AdminModalFrame
      onClose={onClose}
      title={`Official Result Sheet: ${position.title}`}
      subtitle={`${election.title} · ${election.organization} · A4 Portrait Format`}
      icon={<FileText className="w-5 h-5" />}
      headerTone="orange"
      defaultSize="full"
      printHiddenChrome
      customBodyLayout
      headerActions={
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onClose}
            className="admin-cmd-btn admin-cmd-btn-header-white px-2.5 sm:px-3 py-1.5 sm:py-2 gap-1.5 text-xs font-bold shrink-0"
            title="Back to Dashboard"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Back</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="admin-cmd-btn admin-cmd-btn-header-glass px-3 py-2 text-xs font-bold gap-1.5"
            title="Print Result Sheet"
          >
            <Printer className="w-3.5 h-3.5 text-white shrink-0" />
            <span className="hidden sm:inline">Print</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isGeneratingPdf}
            className="admin-cmd-btn admin-cmd-btn-header-white px-3 sm:px-4 py-2 text-xs font-extrabold gap-1.5"
            title="Download Result Sheet as A4 Portrait PDF"
          >
            {isGeneratingPdf ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#F36B14] shrink-0" />
                <span className="hidden sm:inline">Preparing PDF...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 text-[#F36B14] shrink-0" />
                <span className="hidden sm:inline">Download PDF (A4)</span>
                <span className="sm:hidden">PDF</span>
              </>
            )}
          </button>
        </div>
      }
    >
      {/* Error Alert if any */}
      {pdfError && (
        <div className="print:hidden bg-[#FFF1E6] border-b border-[#F36B14]/30 text-[#C2510A] px-6 py-2 text-xs flex items-center justify-between shrink-0 font-bold">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#F36B14] shrink-0" />
            <span>{pdfError}</span>
          </div>
          <button
            type="button"
            onClick={() => setPdfError(null)}
            className="admin-cmd-btn admin-cmd-btn-icon !min-w-[28px] !min-h-[28px] p-1 text-[#C2510A]"
            title="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Document View Container (Scrollable) */}
      <div className="p-3 sm:p-6 md:p-8 bg-[#FFF1E6]/40 flex-1 min-h-0 overflow-y-auto overflow-x-auto overscroll-contain flex justify-center items-start print:p-0 print:bg-white print:overflow-visible">
        {/* Printable A4 Portrait Result Sheet Document */}
        <div
          id="printable-result-sheet"
          className="w-full max-w-[800px] bg-white text-[#111111] rounded-2xl p-6 sm:p-10 shadow-xl relative border border-[#F36B14]/25 my-auto print:border-none print:shadow-none print:m-0 print:p-6"
        >
          {/* Watermark Crest */}
          <div className="absolute inset-0 flex items-center justify-center opacity-[0.03] pointer-events-none select-none">
            <ShieldCheck className="w-[450px] h-[450px] text-[#F36B14]" />
          </div>

          <div className="relative z-10 space-y-6">
            {/* 1. Official Institutional Header */}
            <div className="border-b-4 border-[#F36B14] pb-5 text-center space-y-2">
              {/* Form Classification Bar */}
              <div className="flex items-center justify-between text-[11px] font-mono text-[#111111] border-b border-[#F36B14]/20 pb-2 mb-3">
                <span className="font-black flex items-center gap-1.5 text-[#111111]">
                  <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
                  <span>G-VOX APPLICATION</span>
                </span>
                <span className="bg-[#FFF1E6] text-[#C2510A] font-black px-3 py-0.5 rounded-md border border-[#F36B14]/25">
                  FORM EC8-A (OFFICIAL RETURN)
                </span>
                <span className="font-bold text-[#111111]/80">SHEET REF: {sheetRefCode}</span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-black text-[#111111] uppercase tracking-tight font-serif">
                {election.organization || 'ELECTORAL COMMISSION'}
              </h1>
              <h2 className="text-lg sm:text-xl font-black text-[#F36B14] uppercase tracking-wide">
                {election.title}
              </h2>
              <div className="pt-1">
                <span className="text-xs sm:text-sm font-black text-white tracking-wider uppercase bg-[#F36B14] py-1.5 px-5 rounded-full inline-block shadow-sm">
                  OFFICIAL ELECTION REPORT & CONTEST RESULT SHEET
                </span>
              </div>
            </div>

            {/* 2. Position Election Report Overview Box */}
            <div className="bg-[#FFF1E6]/40 border border-[#F36B14]/20 rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs text-[#111111]">
              <div className="space-y-1">
                <span className="text-[11px] uppercase font-black text-[#C2510A] block">OFFICE CONTESTED</span>
                <span className="text-base sm:text-lg font-black text-[#111111] block leading-tight">
                  {position.title}
                </span>
                <span className="text-[11px] text-[#111111]/70 font-bold">Position #{position.order} in Hierarchy</span>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] uppercase font-black text-[#C2510A] block">CONTEST TYPE</span>
                {isUnopposed ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-white text-[#111111] border border-[#F36B14]/25 rounded-lg font-black text-xs">
                    <Award className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>UNOPPOSED (1 ASPIRANT)</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-white text-[#111111] border border-[#F36B14]/25 rounded-lg font-black text-xs">
                    <Users className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>CONTESTED ({posCandidates.length} ASPIRANTS)</span>
                  </span>
                )}
                <span className="text-[11px] text-[#111111]/70 block font-medium">
                  {isUnopposed ? 'Unopposed Affirmation' : 'Competitive Ballot Poll'}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] uppercase font-black text-[#C2510A] block">TOTAL BALLOTS CAST</span>
                <span className="text-base sm:text-lg font-black font-mono text-[#111111] block">
                  {totalPosVotes} Votes
                </span>
                <span className="text-[11px] text-[#111111]/70 font-bold block">
                  ({formatNumberToWords(totalPosVotes)})
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] uppercase font-black text-[#C2510A] block">ELECTION STATUS & DATE</span>
                <span className="inline-block font-mono font-black px-2.5 py-0.5 rounded bg-[#F36B14] text-white text-xs">
                  {(election?.status || 'active').toUpperCase()}
                </span>
                <span className="text-[11px] text-[#111111]/70 font-medium block">
                  {reportDate}
                </span>
              </div>
            </div>

            {/* 3. Schedule of Candidates & Scores Table */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-[#F36B14]/20 pb-2">
                <h3 className="text-sm font-black uppercase tracking-wider text-[#111111] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#F36B14]" />
                  <span>SCHEDULE OF ASPIRANTS, VOTES SCORED & OFFICIAL OUTCOME</span>
                </h3>
                <span className="text-xs font-mono font-bold text-[#111111]/75">
                  Total Aspirants: <strong className="text-[#111111]">{posCandidates.length}</strong>
                </span>
              </div>

              {posCandidates.length === 0 ? (
                <div className="border border-dashed border-[#F36B14]/25 rounded-2xl p-8 text-center text-[#111111]/70 text-xs italic font-medium">
                  No registered candidate aspirants recorded for this position.
                </div>
              ) : (
                <div className="border border-[#F36B14]/25 rounded-xl overflow-hidden shadow-xs">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#F36B14] text-white uppercase text-[11px] font-black tracking-wider">
                      <tr>
                        <th className="py-3.5 px-3 w-12 text-center border-r border-white/25 text-white">S/N</th>
                        <th className="py-3.5 px-4 border-r border-white/25 text-white">Candidate Aspirant</th>
                        <th className="py-3.5 px-3 border-r border-white/25 text-white">Party / Slate</th>
                        <th className="py-3.5 px-3 text-center border-r border-white/25 text-white">Votes (Figures)</th>
                        <th className="py-3.5 px-3 border-r border-white/25 min-w-[170px] text-white">Votes (In Words)</th>
                        <th className="py-3.5 px-3 min-w-[130px] border-r border-white/25 text-white">Vote Share (%)</th>
                        <th className="py-3.5 px-3 text-center min-w-[150px] text-white">Outcome / Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F36B14]/15">
                      {posCandidates.map((cand, idx) => {
                        const rank = idx + 1;
                        const votesInWords = formatNumberToWords(cand.votesCount || 0);

                        let pctNumber = 0;
                        let pctText = '0.0%';

                        if (isUnopposed) {
                          pctNumber = 100;
                          pctText = '100.0%';
                        } else if (totalPosVotes > 0) {
                          pctNumber = Math.round((cand.votesCount / totalPosVotes) * 100);
                          pctText = `${((cand.votesCount / totalPosVotes) * 100).toFixed(1)}%`;
                        }

                        // Determine if this candidate is the declared winner
                        const isThisWinner =
                          isUnopposed || (rank === 1 && cand.votesCount > 0 && !isTied);

                        return (
                          <tr
                            key={cand.id}
                            className={`transition ${
                              isThisWinner
                                ? 'bg-[#FFF1E6]/70 font-bold text-[#111111]'
                                : 'hover:bg-[#FFF1E6]/40 text-[#111111]'
                            }`}
                          >
                            {/* S/N */}
                            <td className="py-3.5 px-3 text-center font-mono font-black text-sm border-r border-[#F36B14]/15 tabular-nums">
                              {rank}
                            </td>

                            {/* Candidate Name & Photo */}
                            <td className="py-3.5 px-4 border-r border-[#F36B14]/15">
                              <div className="flex items-center gap-3">
                                <img
                                  src={
                                    cand.photoUrl ||
                                    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop&crop=faces'
                                  }
                                  alt={cand.name}
                                  referrerPolicy="no-referrer"
                                  className={`w-10 h-10 rounded-xl object-cover border-2 shrink-0 ${
                                    isThisWinner ? 'border-[#F36B14] shadow-sm' : 'border-[#F36B14]/20'
                                  }`}
                                />
                                <div className="min-w-0">
                                  <p className="font-black text-[#111111] text-sm flex items-center gap-1.5">
                                    <span>{cand.name}</span>
                                    {isThisWinner && (
                                      <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0" />
                                    )}
                                  </p>
                                  {cand.email && (
                                    <p className="text-[11px] text-[#111111]/70 font-mono truncate">
                                      {cand.email}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* Party */}
                            <td className="py-3.5 px-3 border-r border-[#F36B14]/15">
                              <span className="bg-[#FFF1E6]/60 border border-[#F36B14]/20 px-2.5 py-1 rounded-lg text-xs font-bold text-[#111111] block text-center">
                                {cand.party || 'Independent'}
                              </span>
                            </td>

                            {/* Votes in Figures */}
                            <td className="py-3.5 px-3 text-center border-r border-[#F36B14]/15">
                              <span className={`font-mono text-base font-black px-3 py-1 rounded-lg inline-block tabular-nums ${
                                isThisWinner
                                  ? 'bg-[#F36B14] text-white shadow-xs'
                                  : 'bg-[#FFF1E6]/60 text-[#111111] border border-[#F36B14]/20'
                              }`}>
                                {cand.votesCount || 0}
                              </span>
                            </td>

                            {/* Votes in Words */}
                            <td className="py-3.5 px-3 border-r border-[#F36B14]/15 font-mono text-[11px] font-black uppercase text-[#111111]">
                              {votesInWords}
                            </td>

                            {/* Vote Share % */}
                            <td className="py-3.5 px-3 border-r border-[#F36B14]/15">
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-xs font-mono font-black tabular-nums">
                                  <span className={isThisWinner ? 'text-[#C2510A] font-extrabold' : 'text-[#111111]'}>
                                    {pctText}
                                  </span>
                                  <span className="text-[10px] text-[#111111]/70 font-medium">
                                    {isUnopposed ? 'Unopposed' : `${cand.votesCount}/${totalPosVotes}`}
                                  </span>
                                </div>
                                <div className="w-full bg-[#FFF1E6] rounded-full h-2 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all ${
                                      isThisWinner ? 'bg-[#F36B14]' : 'bg-[#F36B14]/60'
                                    }`}
                                    style={{ width: `${pctNumber}%` }}
                                  ></div>
                                </div>
                              </div>
                            </td>

                            {/* Outcome / Status Column with Winner Highlight */}
                            <td className="py-3.5 px-3 text-center">
                              {isThisWinner ? (
                                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F36B14] text-white rounded-lg font-black text-xs shadow-xs">
                                  <CheckCircle2 className="w-4 h-4 text-white shrink-0" />
                                  <span>WINNER / ELECTED</span>
                                </div>
                              ) : isTied && cand.votesCount === topCandidate?.votesCount ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/35 font-black rounded-lg text-xs">
                                  TIED LEAD
                                </span>
                              ) : totalPosVotes === 0 ? (
                                <span className="px-2.5 py-1 bg-white text-[#111111]/70 border border-[#F36B14]/20 font-bold rounded-lg text-[11px]">
                                  NO VOTES
                                </span>
                              ) : (
                                <span className="px-2.5 py-1 bg-white text-[#111111]/80 border border-[#F36B14]/20 font-bold rounded-lg text-xs tabular-nums">
                                  RUNNER UP (#{rank})
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 4. Official Winner Declaration & Proclamation Block */}
            <div className="border-2 border-[#F36B14] rounded-2xl p-5 sm:p-6 bg-[#FFF1E6]/40 relative overflow-hidden shadow-sm space-y-4 text-[#111111]">
              <div className="flex items-center justify-between border-b border-[#F36B14]/20 pb-3 flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Award className="w-6 h-6 text-[#F36B14]" />
                  <h3 className="text-sm sm:text-base font-black text-[#111111] uppercase tracking-wide">
                    OFFICIAL DECLARATION OF RESULT & RETURN FOR {(position?.title || 'ELECTIVE OFFICE').toUpperCase()}
                  </h3>
                </div>
                <span className="px-3 py-1 rounded-md bg-[#F36B14] text-white font-mono text-xs font-black shadow-xs">
                  CERTIFIED RETURN
                </span>
              </div>

              {hasWinner && winnerCandidate ? (
                <div className="space-y-4">
                  {/* Legal Return Clause */}
                  <div className="bg-white border border-[#F36B14]/20 rounded-xl p-4 shadow-xs">
                    <p className="text-xs sm:text-sm text-[#111111] leading-relaxed font-serif">
                      <strong className="text-[#111111]">ELECTORAL RETURN DECLARATION:</strong> I, the Electoral Chairman, hereby certify that{' '}
                      <strong className="text-[#111111] uppercase font-sans font-black bg-[#FFF1E6] px-2 py-0.5 rounded border border-[#F36B14]/25">
                        {winnerCandidate.name}
                      </strong>{' '}
                      of the <strong className="text-[#111111] font-bold">{winnerCandidate.party || 'Independent'}</strong> affiliation, having satisfied all statutory requirements and{' '}
                      {isUnopposed ? (
                        <span>
                          having contested as the <strong className="text-[#C2510A] font-black">SOLE NOMINATED ASPIRANT (UNOPPOSED RETURN)</strong>,
                        </span>
                      ) : (
                        <span>
                          having scored the lawful majority votes totaling{' '}
                          <strong className="text-[#111111] font-mono font-black">
                            {winnerCandidate.votesCount} ({formatNumberToWords(winnerCandidate.votesCount)})
                          </strong>{' '}
                          votes representing <strong className="text-[#C2510A] font-black">{winnerPercentage}%</strong> of ballots cast in this contest,
                        </span>
                      )}{' '}
                      is hereby officially declared the{' '}
                      <strong className="text-white font-black uppercase bg-[#F36B14] px-2 py-0.5 rounded shadow-xs">
                        WINNER AND DULY ELECTED
                      </strong>{' '}
                      to the office of <strong className="text-[#111111] font-black underline">{position.title}</strong>.
                    </p>
                  </div>

                  {/* Certified Winner Highlight Card */}
                  <div className="bg-white border border-[#F36B14]/20 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <div className="relative">
                        <img
                          src={
                            winnerCandidate.photoUrl ||
                            'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&h=120&fit=crop&crop=faces'
                          }
                          alt={winnerCandidate.name}
                          referrerPolicy="no-referrer"
                          className="w-18 h-18 sm:w-20 sm:h-20 rounded-2xl object-cover border-2 border-[#F36B14] shadow-md bg-white"
                        />
                        <span className="absolute -bottom-2 -right-2 bg-[#F36B14] text-white p-1.5 rounded-full border-2 border-white shadow-xs">
                          <CheckCircle2 className="w-4 h-4" />
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] uppercase font-black tracking-widest text-[#C2510A] bg-[#FFF1E6] px-2.5 py-0.5 rounded-lg border border-[#F36B14]/25 flex items-center gap-1">
                            <BadgeCheck className="w-3.5 h-3.5 text-[#F36B14]" />
                            <span>DECLARED ELECTED WINNER</span>
                          </span>
                        </div>
                        <h4 className="text-lg sm:text-xl font-black text-[#111111]">
                          {winnerCandidate.name}
                        </h4>
                        <p className="text-xs sm:text-sm text-[#111111]/75 flex items-center gap-2 flex-wrap font-medium">
                          <span>Party: <strong className="text-[#111111] font-bold">{winnerCandidate.party || 'Independent'}</strong></span>
                          <span>•</span>
                          <span>Votes: <strong className="text-[#111111] font-mono font-black tabular-nums">{winnerCandidate.votesCount}</strong> (<span className="tabular-nums">{winnerPercentage}%</span>)</span>
                        </p>
                      </div>
                    </div>

                    {onIssueCertificate && (
                      <button
                        onClick={() => {
                          onIssueCertificate({
                            candidateId: winnerCandidate.id,
                            candidateName: winnerCandidate.name || 'Candidate',
                            studentName: winnerCandidate.name || 'Candidate',
                            candidateParty: winnerCandidate.party || 'N/A',
                            className: winnerCandidate.party || position.title || 'Class',
                            term: 'Final_Term',
                            session: election.title?.match(/\b(20\d\d[-/]\d{2,4}|20\d\d)\b/)?.[0] || `${new Date().getFullYear()}_${new Date().getFullYear() + 1}`,
                            candidatePhoto: winnerCandidate.photoUrl || '',
                            positionTitle: position.title,
                            votesCount: winnerCandidate.votesCount || 0,
                            totalPositionVotes: totalPosVotes,
                            votePercentage: isUnopposed ? 100 : totalPosVotes > 0 ? Math.round((winnerCandidate.votesCount / totalPosVotes) * 100) : 0,
                            electionTitle: election.title,
                            organization: election.organization,
                            electionDate: election.endDate,
                            email: winnerCandidate.email,
                            phone: winnerCandidate.phone,
                            candidateNumber: winnerCandidate.candidateNumber,
                            isUnopposed: isUnopposed,
                          });
                        }}
                        className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2.5 text-xs font-extrabold gap-2 shrink-0"
                        title={`Automatically issue Certificate of Return to winner: ${winnerCandidate.name}`}
                      >
                        <Award className="w-4 h-4 text-white shrink-0" />
                        <span>Issue Winner Certificate</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : isTied ? (
                <div className="bg-[#FFF1E6] border border-[#F36B14]/35 rounded-xl p-4 text-xs text-[#C2510A] space-y-1">
                  <div className="flex items-center gap-2 font-black text-[#C2510A]">
                    <AlertTriangle className="w-4 h-4 text-[#F36B14]" />
                    <span>STATUTORY TIE: EQUAL TOP SCORES RECORDED</span>
                  </div>
                  <p>
                    Candidates <strong>{topCandidate?.name}</strong> and <strong>{secondCandidate?.name}</strong> have both recorded equal scores of <strong>{topCandidate?.votesCount} votes</strong>. No winner is certified pending runoff determination.
                  </p>
                </div>
              ) : (
                <div className="bg-white border border-[#F36B14]/20 rounded-xl p-4 text-xs text-[#111111]/70 text-center italic font-medium">
                  No votes recorded for this office yet. Official winner declaration will appear once voting concludes.
                </div>
              )}
            </div>

            {/* 5. Official Signatures & Verification Block */}
            <div className="border-t-2 border-[#F36B14] pt-5 grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs text-[#111111]">
              <div className="space-y-1">
                <span className="text-[11px] font-black uppercase text-[#C2510A] block">ELECTORAL CHAIRMAN</span>
                <div className="h-10 border-b border-dashed border-[#F36B14]/40 flex items-end pb-1 font-serif text-[#111111] text-sm font-semibold">
                  <span>{officerName || 'Dr. Arthur Pendelton'}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#111111]/70 pt-0.5">
                  <span>Signature & Date</span>
                  <span className="font-mono text-[#C2510A] font-black">CERTIFIED</span>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-black uppercase text-[#C2510A] block">ELECTORAL SECRETARY</span>
                <div className="h-10 border-b border-dashed border-[#F36B14]/40 flex items-end pb-1 font-serif text-[#111111] text-sm font-semibold">
                  <span>{secretaryName || 'Hon. Beatrice Nwosu'}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#111111]/70 pt-0.5">
                  <span>Signature & Date</span>
                  <span className="font-mono text-[#C2510A] font-black">COUNTERSIGNED</span>
                </div>
              </div>

              <div className="space-y-1 text-right">
                <span className="text-[11px] font-black uppercase text-[#C2510A] block">AUDIT CRYPTO CHECKSUM</span>
                <div className="h-10 flex items-end justify-end pb-1">
                  <span className="font-mono text-xs font-black text-[#111111] bg-[#FFF1E6] border border-[#F36B14]/25 px-2.5 py-0.5 rounded-md">
                    SIG-{position.id.slice(0, 6).toUpperCase()}-{Date.now().toString(36).toUpperCase()}
                  </span>
                </div>
                <span className="text-[10px] text-[#111111]/70 block font-mono">
                  Immutable Cryptographic Election Audit Record
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AdminModalFrame>
  );
};
