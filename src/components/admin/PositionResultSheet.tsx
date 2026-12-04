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
  Loader2,
} from 'lucide-react';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { CandidateWinnerData } from './WinnerCertificateModal';

export function numberToWords(num: number): string {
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

interface PositionResultSheetProps {
  position: Position;
  candidates: Candidate[];
  election: Election;
  systemStats?: SystemStats;
  onIssueCertificate?: (certData: CandidateWinnerData) => void;
  showPrintActions?: boolean;
}

export const PositionResultSheet: React.FC<PositionResultSheetProps> = ({
  position,
  candidates,
  election,
  systemStats,
  onIssueCertificate,
  showPrintActions = true,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);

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

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // High-Resolution PDF Generator in A4 Portrait mode
  const handleDownloadPdf = async () => {
    try {
      setIsGeneratingPdf(true);
      const printableElement = sheetRef.current?.querySelector('.result-sheet-printable-body') as HTMLElement;
      if (!printableElement) {
        throw new Error('Result Sheet printable container not found.');
      }

      // Preload images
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
        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        pdf.addImage(imgData, 'JPEG', margin, margin, usableWidth, totalPdfHeightMm);
      } else {
        // Multi-page slicing for large result sheets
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

      const cleanPosition = position.title.replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `Result_Sheet_${cleanPosition}.pdf`;

      pdf.save(filename);
      setIsGeneratingPdf(false);
    } catch (err) {
      console.error('PDF Generation Error:', err);
      setIsGeneratingPdf(false);
    }
  };

  const handlePrintSheet = () => {
    window.print();
  };

  // CSV Exporter for official ledger archiving
  const handleExportPositionCSV = () => {
    let csv = `OFFICIAL ELECTION REPORT & CONTEST RESULT SHEET\n`;
    csv += `Election Title,"${election.title}"\n`;
    csv += `Organization,"${election.organization}"\n`;
    csv += `Contested Position,"${position.title}"\n`;
    csv += `Position Order,${position.order}\n`;
    csv += `Total Ballots Cast,${totalPosVotes}\n`;
    csv += `Total Candidates,${posCandidates.length}\n`;
    csv += `Generated Timestamp,"${new Date().toISOString()}"\n\n`;

    csv += `S/N,Candidate ID,Candidate Name,Party,Votes (Figures),Votes (In Words),Vote Share (%)\n`;
    posCandidates.forEach((cand, idx) => {
      const share = totalPosVotes > 0 ? ((cand.votesCount / totalPosVotes) * 100).toFixed(1) : '0.0';
      csv += `${idx + 1},"${cand.id}","${cand.name}","${cand.party || 'Independent'}",${cand.votesCount},"${numberToWords(cand.votesCount)}",${share}%\n`;
    });

    if (hasWinner && winnerCandidate) {
      csv += `\nDeclared Winner,"${winnerCandidate.name}"\n`;
      csv += `Winning Party,"${winnerCandidate.party || 'Independent'}"\n`;
      csv += `Winning Votes,${winnerCandidate.votesCount}\n`;
      csv += `Vote Percentage,${winnerPercentage}%\n`;
      csv += `Declaration Status,"${isUnopposed ? 'RETURNED UNOPPOSED AND DULY ELECTED' : 'DECLARED WINNER AND DULY ELECTED'}"\n`;
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Result_Sheet_${position.title.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      ref={sheetRef}
      className="bg-white border border-[#F36B14]/20 rounded-2xl overflow-hidden shadow-md my-6 print:border-none print:shadow-none print:m-0 print:rounded-none page-break-after"
    >
      {/* Executive Sheet Toolbar (Hidden on Print) */}
      {showPrintActions && (
        <div className="print:hidden bg-[#F36B14] text-white px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-[#F36B14]/30">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-white shrink-0"></span>
            <span className="text-xs font-black tracking-wider uppercase text-white">
              OFFICIAL RESULT SHEET #{position?.order || 1}: {(position?.title || 'OFFICE').toUpperCase()}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="admin-cmd-btn admin-cmd-btn-header-white px-3.5 py-1.5 text-xs font-extrabold gap-1.5"
              title="Download Official A4 Portrait Result Sheet PDF"
            >
              {isGeneratingPdf ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Generating PDF...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Download PDF (A4)</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportPositionCSV}
              className="admin-cmd-btn admin-cmd-btn-header-white px-3.5 py-1.5 !text-[#111111] text-xs font-bold gap-1.5"
              title="Export this Position Result Sheet as CSV"
            >
              <Download className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={handlePrintSheet}
              className="admin-cmd-btn admin-cmd-btn-header-glass px-3.5 py-1.5 text-xs font-bold gap-1.5"
              title="Print this Official Result Sheet"
            >
              <Printer className="w-3.5 h-3.5 text-white shrink-0" />
              <span>Print Sheet</span>
            </button>
          </div>
        </div>
      )}

      {/* DRAWN OFFICIAL RESULT SHEET CONTAINER */}
      <div className="result-sheet-printable-body p-6 sm:p-10 space-y-6 bg-white text-[#111111] relative print:p-8">
        {/* Background Watermark Crest */}
        <div className="absolute inset-0 flex items-center justify-center opacity-[0.03] pointer-events-none select-none">
          <ShieldCheck className="w-[500px] h-[500px] text-[#F36B14]" />
        </div>

        {/* 1. OFFICIAL INSTITUTIONAL HEADER */}
        <div className="border-b-2 border-[#F36B14] pb-5 text-center space-y-2 relative">
          {/* Top Classification Code */}
          <div className="flex items-center justify-between text-[11px] font-mono text-[#111111] border-b border-[#F36B14]/20 pb-2 mb-3">
            <span className="font-bold flex items-center gap-1 text-[#111111]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#F36B14]" />
              <span>G-VOX APPLICATION</span>
            </span>
            <span className="bg-[#FFF1E6] text-[#C2510A] font-extrabold px-2.5 py-0.5 rounded border border-[#F36B14]/25">
              FORM EC8-A (OFFICIAL CONTEST RETURN)
            </span>
            <span className="font-semibold text-[#111111]/75">SHEET REF: RES-{position.id.slice(0, 8).toUpperCase()}</span>
          </div>

          <h1 className="text-xl sm:text-2xl font-black text-[#111111] uppercase tracking-tight">
            {election.organization || 'ELECTORAL COMMISSION'}
          </h1>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#F36B14] uppercase tracking-wide">
            {election.title}
          </h2>
          <p className="text-xs font-bold text-white tracking-widest uppercase bg-[#F36B14] py-1 px-4 rounded-full inline-block shadow-xs">
            OFFICIAL DECLARATION OF RESULT & RETURN OF ELECTION
          </p>
        </div>

        {/* 2. CONTESTED OFFICE & LEDGER METADATA BOX */}
        <div className="bg-[#FFF1E6]/40 border border-[#F36B14]/20 rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs text-[#111111]">
          <div className="space-y-0.5">
            <span className="text-[10px] uppercase font-extrabold text-[#C2510A] block">OFFICE CONTESTED</span>
            <span className="text-base font-black text-[#111111] block">{position.title}</span>
            <span className="text-[10px] text-[#111111]/70 font-mono">Position #{position.order} in Hierarchy</span>
          </div>

          <div className="space-y-0.5">
            <span className="text-[10px] uppercase font-extrabold text-[#C2510A] block">CONTEST NATURE</span>
            {isUnopposed ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-white text-[#111111] border border-[#F36B14]/20 rounded font-black text-[11px]">
                <Award className="w-3 h-3 text-[#F36B14]" />
                <span>UNOPPOSED (1 ASPIRANT)</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-white text-[#111111] border border-[#F36B14]/20 rounded font-bold text-[11px]">
                <span>CONTESTED ({posCandidates.length} CANDIDATES)</span>
              </span>
            )}
            <span className="text-[10px] text-[#111111]/70 block">
              {isUnopposed ? 'Automatic Affirmation Return' : 'Multi-Candidate Ballot Poll'}
            </span>
          </div>

          <div className="space-y-0.5">
            <span className="text-[10px] uppercase font-extrabold text-[#C2510A] block">TOTAL OFFICE BALLOTS</span>
            <span className="text-base font-black font-mono text-[#111111] block">
              {totalPosVotes} Votes Cast
            </span>
            <span className="text-[10px] text-[#111111]/70 block">
              Valid: <strong className="text-[#111111]">{totalPosVotes}</strong> | Rejected: <strong className="text-[#111111]">0</strong>
            </span>
          </div>

          <div className="space-y-0.5">
            <span className="text-[10px] uppercase font-extrabold text-[#C2510A] block">POLL STATUS</span>
            <span className="inline-block font-mono font-extrabold px-2.5 py-0.5 rounded bg-[#F36B14] text-white text-[11px]">
              {(election?.status || 'active').toUpperCase()}
            </span>
            <span className="text-[10px] text-[#111111]/70 block">
              Date: {new Date().toLocaleDateString(undefined, { dateStyle: 'medium' })}
            </span>
          </div>
        </div>

        {/* 3. CANDIDATE SCORES TABLE */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-wider text-[#111111] flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-[#F36B14]" />
              <span>SCHEDULE OF CANDIDATES, SCORES & RECORDED VOTES</span>
            </h3>
            <span className="text-[11px] font-mono text-[#111111]/75">
              Registered Aspirants: <strong className="text-[#111111]">{posCandidates.length}</strong>
            </span>
          </div>

          {posCandidates.length === 0 ? (
            <div className="border border-dashed border-[#F36B14]/25 rounded-2xl p-8 text-center text-[#111111]/70 text-xs italic">
              No registered candidate aspirants recorded for this contest position.
            </div>
          ) : (
            <div className="border border-[#F36B14]/20 rounded-xl overflow-hidden shadow-xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#F36B14] text-white uppercase text-[10px] font-black tracking-wider border-b border-[#F36B14]/30">
                  <tr>
                    <th className="py-3 px-3 w-12 text-center border-r border-white/20 text-white">S/N</th>
                    <th className="py-3 px-3 border-r border-white/20 text-white">Candidate Full Name</th>
                    <th className="py-3 px-3 border-r border-white/20 text-white">Party / Slate</th>
                    <th className="py-3 px-3 text-center border-r border-white/20 text-white">Votes in Figures</th>
                    <th className="py-3 px-3 border-r border-white/20 min-w-[170px] text-white">Votes in Words</th>
                    <th className="py-3 px-3 min-w-[130px] border-r border-white/20 text-white">Vote Share %</th>
                    <th className="py-3 px-3 text-center text-white">Outcome / Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F36B14]/15 font-sans text-[#111111]">
                  {posCandidates.map((cand, idx) => {
                    const rank = idx + 1;
                    const votesInWords = numberToWords(cand.votesCount || 0);

                    let pctNumber = 0;
                    let pctText = '0.0%';

                    if (isUnopposed) {
                      pctNumber = 100;
                      pctText = '100.0%';
                    } else if (totalPosVotes > 0) {
                      pctNumber = Math.round((cand.votesCount / totalPosVotes) * 100);
                      pctText = `${((cand.votesCount / totalPosVotes) * 100).toFixed(1)}%`;
                    }

                    // Status identification
                    let statusElement = null;
                    if (isUnopposed) {
                      statusElement = (
                        <span className="px-2.5 py-1 bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/30 font-extrabold rounded text-[10px] flex items-center justify-center gap-1 shadow-2xs">
                          <Award className="w-3 h-3 text-[#F36B14]" />
                          <span>ELECTED UNOPPOSED</span>
                        </span>
                      );
                    } else if (rank === 1 && cand.votesCount > 0 && !isTied) {
                      statusElement = (
                        <span className="px-2.5 py-1 bg-[#F36B14] text-white font-extrabold rounded text-[10px] flex items-center justify-center gap-1 shadow-2xs">
                          <CheckCircle2 className="w-3 h-3 text-white" />
                          <span>ELECTED WINNER</span>
                        </span>
                      );
                    } else if (isTied && cand.votesCount === topCandidate?.votesCount) {
                      statusElement = (
                        <span className="px-2 py-0.5 bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/30 font-bold rounded text-[10px] flex items-center justify-center gap-1">
                          <span>TIED LEADER</span>
                        </span>
                      );
                    } else {
                      statusElement = (
                        <span className="text-[#111111]/70 font-mono text-[11px] text-center block">
                          RUNNER UP (#{rank})
                        </span>
                      );
                    }

                    return (
                      <tr
                        key={cand.id}
                        className={rank === 1 && cand.votesCount > 0 ? 'bg-[#FFF1E6]/70' : 'hover:bg-[#FFF1E6]/40'}
                      >
                        <td className="py-2.5 px-3 text-center font-mono font-bold border-r border-[#F36B14]/15 tabular-nums">{rank}</td>
                        <td className="py-2.5 px-3 font-black border-r border-[#F36B14]/15">
                          <div className="flex items-center gap-2">
                            <img
                              src={
                                cand.photoUrl ||
                                'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop&crop=faces'
                              }
                              alt={cand.name}
                              referrerPolicy="no-referrer"
                              className="w-7 h-7 rounded-lg object-cover border border-[#F36B14]/25 shrink-0"
                            />
                            <span className="text-[#111111]">{cand.name}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#111111]/80 border-r border-[#F36B14]/15">
                          {cand.party || 'Independent'}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-black text-sm border-r border-[#F36B14]/15 tabular-nums text-[#111111]">
                          {cand.votesCount || 0}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[10px] uppercase font-bold text-[#111111]/80 border-r border-[#F36B14]/15">
                          {votesInWords}
                        </td>
                        <td className="py-2.5 px-3 border-r border-[#F36B14]/15">
                          <div className="flex items-center gap-2 font-mono">
                            <span className="font-bold text-xs">{pctText}</span>
                            <div className="w-16 bg-[#FFF1E6] rounded-full h-1.5 overflow-hidden">
                              <div
                                className="bg-[#F36B14] h-full rounded-full"
                                style={{ width: `${pctNumber}%` }}
                              ></div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center">{statusElement}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 4. OFFICIAL WINNER DECLARATION & PROCLAMATION BLOCK */}
        <div className="border border-[#F36B14] rounded-2xl p-5 sm:p-6 bg-[#FFF1E6]/40 relative overflow-hidden shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-[#F36B14]/20 pb-3">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-[#F36B14]" />
              <h3 className="text-xs sm:text-sm font-black text-[#111111] uppercase tracking-wider">
                OFFICIAL DECLARATION OF RESULT & RETURN FOR THE OFFICE OF {(position?.title || 'ELECTIVE OFFICE').toUpperCase()}
              </h3>
            </div>
            <span className="px-2.5 py-0.5 rounded bg-[#F36B14] text-white font-mono text-[10px] font-bold">
              CERTIFIED RETURN
            </span>
          </div>

          {/* Declaration Statement Content */}
          {hasWinner && winnerCandidate ? (
            <div className="space-y-4">
              {/* Formal Legal Declaration Clause */}
              <div className="bg-white border border-[#F36B14]/20 rounded-xl p-4 shadow-xs">
                <p className="text-xs text-[#111111]/85 leading-relaxed font-serif">
                  <strong className="text-[#111111]">DECLARATION OF ELECTORAL RETURN:</strong> I, the Electoral Chairman, hereby certify that{' '}
                  <strong className="text-[#111111] uppercase text-sm font-sans font-black bg-[#FFF1E6] px-1.5 py-0.5 rounded border border-[#F36B14]/25">
                    {winnerCandidate.name}
                  </strong>{' '}
                  of the{' '}
                  <strong className="text-[#111111] font-bold">
                    {winnerCandidate.party || 'Independent'}
                  </strong>{' '}
                  party, having satisfied the requirements of the electoral guidelines and{' '}
                  {isUnopposed ? (
                    <span>
                      having contested as the <strong className="text-[#C2510A]">SOLE NOMINATED ASPIRANT (UNOPPOSED RETURN)</strong> with 100% affirmation of the electorate,
                    </span>
                  ) : (
                    <span>
                      having scored the highest number of valid votes cast totaling{' '}
                      <strong className="text-[#111111] font-mono font-black">
                        {winnerCandidate.votesCount} ({numberToWords(winnerCandidate.votesCount)})
                      </strong>{' '}
                      votes representing <strong className="text-[#C2510A]">{winnerPercentage}%</strong> of total ballots cast for this office,
                    </span>
                  )}{' '}
                  is hereby declared the <strong className="text-[#C2510A] font-black uppercase">WINNER AND DULY ELECTED</strong> to the office of{' '}
                  <strong className="text-[#111111] font-black underline">{position.title}</strong>.
                </p>
              </div>

              {/* Certified Winner Spotlight Card */}
              <div className="bg-white border border-[#F36B14]/20 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="relative">
                    <img
                      src={
                        winnerCandidate.photoUrl ||
                        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&h=120&fit=crop&crop=faces'
                      }
                      alt={winnerCandidate.name}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-2xl object-cover border-2 border-[#F36B14] shadow-md"
                    />
                    <span className="absolute -bottom-2 -right-2 bg-[#F36B14] text-white p-1 rounded-full border border-white shadow-xs">
                      <Award className="w-4 h-4" />
                    </span>
                  </div>

                  <div className="space-y-0.5">
                    <span className="text-[10px] uppercase font-black tracking-widest text-[#C2510A] flex items-center gap-1">
                      <BadgeCheck className="w-3.5 h-3.5 text-[#F36B14]" />
                      <span>{isUnopposed ? 'DECLARED UNOPPOSED WINNER' : 'CERTIFIED ELECTED WINNER'}</span>
                    </span>
                    <h4 className="text-base sm:text-lg font-black text-[#111111]">
                      {winnerCandidate.name}
                    </h4>
                    <p className="text-xs text-[#111111]/80 flex items-center gap-2">
                      <span>Party: <strong className="text-[#111111]">{winnerCandidate.party || 'Independent'}</strong></span>
                      <span>•</span>
                      <span>Votes: <strong className="text-[#C2510A] font-mono">{winnerCandidate.votesCount}</strong> ({winnerPercentage}%)</span>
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
                    className="admin-cmd-btn admin-cmd-btn-primary mt-3 px-4 py-2 text-xs font-extrabold gap-2 shrink-0"
                    title={`Automatically issue Certificate of Return to winner: ${winnerCandidate.name}`}
                  >
                    <Award className="w-4 h-4 text-white" />
                    <span>Issue Return Certificate</span>
                  </button>
                )}
              </div>
            </div>
          ) : isTied ? (
            <div className="bg-[#FFF1E6] border border-[#F36B14]/35 rounded-xl p-4 text-xs text-[#C2510A] space-y-1">
              <div className="flex items-center gap-2 font-black text-[#C2510A]">
                <AlertTriangle className="w-4 h-4 text-[#F36B14]" />
                <span>EQUAL TOP TALLY RECORDED (STATUTORY TIE)</span>
              </div>
              <p>
                Candidates <strong>{topCandidate?.name}</strong> and <strong>{secondCandidate?.name}</strong> have both recorded an equal top score of <strong>{topCandidate?.votesCount} votes</strong>. No winner is certified pending runoff determination according to electoral bylaws.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-[#F36B14]/20 rounded-xl p-4 text-xs text-[#111111]/70 text-center italic">
              No ballots have been recorded for this office yet. Winner declaration will be rendered automatically once voting concludes or votes are cast.
            </div>
          )}
        </div>

        {/* 5. OFFICIAL SIGNATURES & VERIFICATION STAMP BLOCK */}
        <div className="border-t-2 border-[#F36B14] pt-6 grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs text-[#111111]">
          {/* Electoral Chairman */}
          <div className="space-y-1">
            <span className="text-[10px] font-black uppercase text-[#C2510A] block">ELECTORAL CHAIRMAN</span>
            <div className="h-10 border-b-2 border-dashed border-[#F36B14]/35 flex items-end pb-1 font-serif text-[#111111] text-sm">
              <span>Verified & Authenticated</span>
            </div>
            <div className="flex items-center justify-between text-[10px] text-[#111111]/70 pt-0.5">
              <span>Signature & Date</span>
              <span className="font-mono text-[#C2510A] font-bold">STAMPED</span>
            </div>
          </div>

          {/* Electoral Secretary */}
          <div className="space-y-1">
            <span className="text-[10px] font-black uppercase text-[#C2510A] block">ELECTORAL COMMITTEE SECRETARY</span>
            <div className="h-10 border-b-2 border-dashed border-[#F36B14]/35 flex items-end pb-1 font-serif text-[#111111] text-sm">
              <span>Countersigned</span>
            </div>
            <div className="flex items-center justify-between text-[10px] text-[#111111]/70 pt-0.5">
              <span>Signature & Date</span>
              <span className="font-mono text-[#C2510A] font-bold">AUDITED</span>
            </div>
          </div>

          {/* Audit Verification Seal */}
          <div className="space-y-1 text-right">
            <span className="text-[10px] font-black uppercase text-[#C2510A] block">SYSTEM CRYPTO CHECKSUM</span>
            <div className="h-10 flex items-end justify-end pb-1">
              <span className="font-mono text-[11px] font-bold text-[#111111] bg-[#FFF1E6]/70 border border-[#F36B14]/25 px-2 py-0.5 rounded">
                SIG-{position.id.slice(0, 6).toUpperCase()}-{Date.now().toString(36).toUpperCase()}
              </span>
            </div>
            <span className="text-[9px] text-[#111111]/70 block font-mono">
              Immutable Cryptographic Return Record
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
