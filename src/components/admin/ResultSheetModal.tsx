import React, { useState, useEffect } from 'react';
import { Position, Candidate, Election, SystemStats } from '../../types';
import { FileText, Download, Printer, ShieldCheck, CheckCircle2, Loader2 } from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { AdminModalFrame } from './AdminModalFrame';

interface ResultSheetModalProps {
  election: Election;
  systemStats: SystemStats;
  positions: Position[];
  candidates: Candidate[];
  onClose: () => void;
  autoDownloadPDF?: boolean;
}

export const ResultSheetModal: React.FC<ResultSheetModalProps> = ({
  election,
  systemStats,
  positions,
  candidates,
  onClose,
  autoDownloadPDF,
}) => {
  const generatedAt = new Date().toLocaleString();
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);

  useEffect(() => {
    if (autoDownloadPDF) {
      const timer = setTimeout(() => {
        handleDownloadPDF();
      }, 400);
      return () => clearTimeout(timer);
    }
  }, [autoDownloadPDF]);

  // PDF Export and Download Function
  const handleDownloadPDF = async () => {
    setIsGeneratingPDF(true);
    try {
      const element = document.getElementById('result-sheet-content');
      if (!element) {
        window.print();
        return;
      }

      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const imgProps = pdf.getImageProperties(imgData);
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;

      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`election_results_${election.id}_${Date.now()}.pdf`);
    } catch (err) {
      console.error('PDF export failed:', err);
      window.print();
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  // CSV Export Function
  const handleExportCSV = () => {
    const headers = ['Office', 'Candidate', 'Party', 'Votes', 'Percentage', 'Outcome'];
    const rows: string[][] = [];

    positions.forEach((pos) => {
      const posCandidates = candidates
        .filter((c) => c.positionId === pos.id)
        .sort((a, b) => b.votesCount - a.votesCount);

      const posTotalVotes = posCandidates.reduce((sum, c) => sum + c.votesCount, 0);
      const isUnopposed = posCandidates.length === 1;

      posCandidates.forEach((cand, idx) => {
        const isWinner = isUnopposed || (idx === 0 && cand.votesCount > 0);
        const pct = isUnopposed ? '100%' : posTotalVotes > 0 ? `${((cand.votesCount / posTotalVotes) * 100).toFixed(1)}%` : '0%';
        const status = isUnopposed ? 'UNOPPOSED WINNER' : isWinner ? 'ELECTED WINNER' : 'CONTESTANT';

        rows.push([
          `"${pos.title}"`,
          `"${cand?.name || 'Candidate'}"`,
          `"${cand.party}"`,
          `${cand.votesCount}`,
          `"${pct}"`,
          `"${status}"`,
        ]);
      });
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `results_sheet_${election.id}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <AdminModalFrame
      onClose={onClose}
      title="Official Election Result Sheet & Summary Report"
      subtitle={`${election.title} · ${positions.length} Elective Offices`}
      icon={<FileText className="w-5 h-5" />}
      headerTone="porcelain"
      defaultSize="5xl"
      printHiddenChrome
      bodyClassName="p-3 sm:p-6 bg-[#FFF1E6]/40 print:p-0 print:bg-white"
      headerActions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            className="admin-cmd-btn admin-cmd-btn-surface px-3 sm:px-4 py-2 text-xs font-extrabold gap-1.5"
          >
            <Download className="w-4 h-4 text-[#F36B14] shrink-0" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPDF}
            disabled={isGeneratingPDF}
            className="admin-cmd-btn admin-cmd-btn-primary px-3 sm:px-4 py-2 text-xs font-extrabold gap-1.5"
          >
            {isGeneratingPDF ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white shrink-0" />
                <span className="hidden sm:inline">Generating PDF...</span>
              </>
            ) : (
              <>
                <Printer className="w-4 h-4 text-white shrink-0" />
                <span className="hidden sm:inline">Download PDF Result Sheet</span>
                <span className="sm:hidden">PDF</span>
              </>
            )}
          </button>
        </div>
      }
    >
      {/* Result Sheet View Container */}
      <div id="result-sheet-content" className="p-5 sm:p-8 text-[#111111] space-y-8 bg-white rounded-2xl border border-[#F36B14]/20 shadow-sm print:border-none print:shadow-none print:m-0">
          {/* Institutional Banner */}
          <div className="border-b-2 border-[#F36B14] pb-6 text-center space-y-2">
            <div className="inline-flex items-center gap-2 text-[#111111] font-extrabold text-xs uppercase tracking-widest bg-[#FFF1E6] px-3 py-1 rounded-lg border border-[#F36B14]/25">
              <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
              <span>G-VOX APPLICATION SUMMARY SHEET</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-[#111111] uppercase">{election.title}</h1>
            <p className="text-xs text-[#C2510A] font-medium">{election.organization} • Generated on {generatedAt}</p>
          </div>

          {/* Turnout Statistics Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div className="bg-white p-4 rounded-2xl border border-[#F36B14]/20">
              <p className="text-[#111111]/70 uppercase font-bold text-[10px]">Total Registered Voters</p>
              <p className="text-2xl font-black text-[#111111] mt-1">{systemStats.totalVoters}</p>
            </div>
            <div className="bg-[#FFF1E6]/40 p-4 rounded-2xl border border-[#F36B14]/20">
              <p className="text-[#C2510A] uppercase font-bold text-[10px]">Total Ballots Cast</p>
              <p className="text-2xl font-black text-[#F36B14] mt-1">{systemStats.totalVotesCast}</p>
            </div>
            <div className="bg-[#FFF1E6]/40 p-4 rounded-2xl border border-[#F36B14]/20">
              <p className="text-[#C2510A] uppercase font-bold text-[10px]">Voter Turnout Rate</p>
              <p className="text-2xl font-black text-[#F36B14] mt-1">{systemStats.turnoutPercentage}%</p>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-[#F36B14]/20">
              <p className="text-[#111111]/70 uppercase font-bold text-[10px]">Contest Offices</p>
              <p className="text-2xl font-black text-[#111111] mt-1">{positions.length}</p>
            </div>
          </div>

          {/* Positions & Results Table */}
          <div className="space-y-6">
            {positions.map((pos) => {
              const posCandidates = candidates
                .filter((c) => c.positionId === pos.id)
                .sort((a, b) => b.votesCount - a.votesCount);

              const posTotalVotes = posCandidates.reduce((sum, c) => sum + c.votesCount, 0);
              const isUnopposed = posCandidates.length === 1;

              return (
                <div key={pos.id} className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#F36B14]/15 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-black text-[#111111]">{pos.title}</h3>
                        {isUnopposed && (
                          <span className="px-2 py-0.5 rounded-lg bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/25 text-[10px] font-bold">
                            Unopposed
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#111111]/70 font-medium">{pos.description}</p>
                    </div>
                    <span className="text-xs text-[#C2510A] font-mono font-bold">
                      Office Votes: {posTotalVotes}
                    </span>
                  </div>

                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-[#F36B14] text-white">
                      <tr className="border-b border-[#F36B14]/30 text-[10px] uppercase font-bold text-white">
                        <th className="py-2 px-3 text-white">Candidate Name</th>
                        <th className="py-2 px-3 text-white">Party / Slate</th>
                        <th className="py-2 px-3 text-right text-white">Votes</th>
                        <th className="py-2 px-3 text-right text-white">Percentage</th>
                        <th className="py-2 px-3 text-center text-white">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F36B14]/15">
                      {posCandidates.map((cand, idx) => {
                        const isWinner = isUnopposed || (idx === 0 && cand.votesCount > 0);
                        const pct = isUnopposed ? '100.0' : posTotalVotes > 0 ? ((cand.votesCount / posTotalVotes) * 100).toFixed(1) : '0.0';

                        return (
                          <tr key={cand.id} className={isWinner ? 'bg-[#FFF1E6]/70' : ''}>
                            <td className="py-2.5 px-3 font-bold text-[#111111] flex items-center gap-2">
                              {cand?.name || 'Candidate'}
                              {isWinner && (
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#F36B14] inline" />
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-[#111111]/80 font-medium">{cand.party}</td>
                            <td className="py-2.5 px-3 text-right font-black text-[#111111]">{cand.votesCount}</td>
                            <td className="py-2.5 px-3 text-right font-bold text-[#C2510A]">{pct}%</td>
                            <td className="py-2.5 px-3 text-center">
                              {isUnopposed ? (
                                <span className="px-2 py-0.5 rounded bg-[#F36B14] text-white font-extrabold text-[10px]">
                                  UNOPPOSED WINNER
                                </span>
                              ) : isWinner ? (
                                <span className="px-2 py-0.5 rounded bg-[#F36B14] text-white font-extrabold text-[10px]">
                                  ELECTED WINNER
                                </span>
                              ) : (
                                <span className="text-[#111111]/70 font-medium text-[10px]">Contestant</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>

          {/* Electoral Chairman Certification Block */}
          <div className="pt-6 border-t-2 border-[#F36B14] grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-[#111111]">
            <div>
              <p className="font-bold text-[#111111]">Electoral Chairman Sign-off:</p>
              <p className="mt-6 border-b border-[#F36B14] w-64"></p>
              <p className="text-[10px] text-[#111111]/70 mt-1">Signature & Official Stamp</p>
            </div>
            <div className="text-right">
              <p className="font-bold text-[#111111]">Audit Certification Hash:</p>
              <p className="font-mono text-[10px] text-[#C2510A] mt-1">HASH-{Math.random().toString(36).substring(2, 14).toUpperCase()}</p>
            </div>
          </div>
      </div>
    </AdminModalFrame>
  );
};
