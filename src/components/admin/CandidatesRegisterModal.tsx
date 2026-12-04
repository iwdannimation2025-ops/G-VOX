import React, { useState, useRef } from 'react';
import { Candidate, Position, Election } from '../../types';
import {
  FileText,
  Download,
  Printer,
  ShieldCheck,
  CheckCircle2,
  Loader2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Users,
  Award,
  User,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AdminModalFrame } from './AdminModalFrame';

// Helper to prepare and normalize candidate aspirant photos for crisp jsPDF embedding
async function processCandidatePhotoForPdf(
  photoSrc?: string
): Promise<{ dataUrl: string; format: 'JPEG' | 'PNG' } | null> {
  if (!photoSrc || typeof photoSrc !== 'string' || !photoSrc.trim()) return null;

  return new Promise((resolve) => {
    const img = new Image();
    if (!photoSrc.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }

    const timer = setTimeout(() => {
      resolve(null);
    }, 3000);

    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        const targetWidth = 140;
        const targetHeight = 160;
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetWidth, targetHeight);

        // Aspect fill & center crop
        const imgRatio = img.width / img.height;
        const targetRatio = targetWidth / targetHeight;
        let sx = 0;
        let sy = 0;
        let sWidth = img.width;
        let sHeight = img.height;

        if (imgRatio > targetRatio) {
          sWidth = img.height * targetRatio;
          sx = (img.width - sWidth) / 2;
        } else {
          sHeight = img.width / targetRatio;
          sy = (img.height - sHeight) / 2;
        }

        ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, targetWidth, targetHeight);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve({ dataUrl, format: 'JPEG' });
      } catch (err) {
        if (photoSrc.startsWith('data:image/jpeg') || photoSrc.startsWith('data:image/png')) {
          resolve({
            dataUrl: photoSrc,
            format: photoSrc.startsWith('data:image/png') ? 'PNG' : 'JPEG',
          });
        } else {
          resolve(null);
        }
      }
    };

    img.onerror = () => {
      clearTimeout(timer);
      if (photoSrc.startsWith('data:image/jpeg') || photoSrc.startsWith('data:image/png')) {
        resolve({
          dataUrl: photoSrc,
          format: photoSrc.startsWith('data:image/png') ? 'PNG' : 'JPEG',
        });
      } else {
        resolve(null);
      }
    };

    img.src = photoSrc;
  });
}

// Fallback avatar drawer for PDF when candidate has no photo on file
const drawPdfCandidateFallbackAvatar = (
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  candName: string
) => {
  doc.setFillColor(255, 241, 230);
  doc.setDrawColor(243, 180, 140);
  doc.setLineWidth(0.2);
  doc.roundedRect(x, y, w, h, 0.4, 0.4, 'FD');

  doc.setFillColor(243, 107, 20);
  doc.circle(x + w / 2, y + h * 0.38, 2.8, 'F');

  doc.setFillColor(243, 107, 20);
  doc.ellipse(x + w / 2, y + h * 0.82, 4.5, 2.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5);
  doc.setTextColor(17, 17, 17);
  const initials = (candName || 'C')
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  doc.text(initials, x + w / 2, y + h * 0.62, { align: 'center' });
};

interface CandidatesRegisterModalProps {
  candidates: Candidate[];
  positions: Position[];
  election: Election;
  onClose: () => void;
}

interface PositionGroup {
  position: Position;
  candidates: Candidate[];
}

export const CandidatesRegisterModal: React.FC<CandidatesRegisterModalProps> = ({
  candidates,
  positions,
  election,
  onClose,
}) => {
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const printContainerRef = useRef<HTMLDivElement>(null);

  // Group candidates by position, sorting candidates alphabetically (A-Z) by Full Name
  const positionGroups: PositionGroup[] = positions.map((pos) => {
    const posCandidates = candidates
      .filter((c) => {
        if (!c) return false;
        const cPosId = String(c.positionId || c.position_id || '').trim();
        const posId = String(pos.id || '').trim();
        if (cPosId && posId && cPosId === posId) return true;

        const cPosTitle = String(c.positionTitle || c.position || '').trim().toLowerCase();
        const posTitle = String(pos.title || '').trim().toLowerCase();
        return cPosTitle && posTitle && cPosTitle === posTitle;
      })
      .filter((c) => {
        if (c.deleted === true || c.disqualified === true) return false;
        const status = String(c.status || '').toUpperCase();
        return status !== 'DISABLED' && status !== 'SUSPENDED' && status !== 'DELETED';
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    return {
      position: pos,
      candidates: posCandidates,
    };
  });

  const totalNominatedAspirants = positionGroups.reduce(
    (acc, g) => acc + g.candidates.length,
    0
  );

  const generationDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  // High-Resolution A4 Portrait Multi-Page PDF Generation Engine
  // Each position is rendered on its own separate page(s)
  const handleDownloadPDF = async () => {
    try {
      setIsGeneratingPDF(true);

      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
      const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
      const margin = 10; // 10mm

      const orgName = (election.organization || 'ELECTORAL COMMISSION').toUpperCase();
      const electionTitle = (election.title || 'GENERAL ELECTION').toUpperCase();

      // Pre-process and cache candidate photos for fast, crisp PDF rendering
      const photoMap = new Map<string, { dataUrl: string; format: 'JPEG' | 'PNG' }>();
      await Promise.all(
        candidates.map(async (cand) => {
          const rawPhoto = cand.photoUrl || (cand as any).photo || (cand as any).passportPhoto;
          if (rawPhoto) {
            const processed = await processCandidatePhotoForPdf(rawPhoto);
            if (processed) {
              photoMap.set(cand.id, processed);
              photoMap.set(`${(cand.name || '').trim().toLowerCase()}-${cand.positionId}`, processed);
            }
          }
        })
      );

      let isFirstPage = true;

      for (let groupIdx = 0; groupIdx < positionGroups.length; groupIdx++) {
        const group = positionGroups[groupIdx];
        const posTitle = (group.position.title || 'ELECTIVE OFFICE').toUpperCase();

        if (!isFirstPage) {
          doc.addPage('a4', 'portrait');
        }
        isFirstPage = false;

        // Prepare table data with: S/N, IMAGE (drawn by didDrawCell), Full Name, Position
        const tableData =
          group.candidates.length > 0
            ? group.candidates.map((cand, idx) => [
                (idx + 1).toString(),
                '', // Image cell rendered in didDrawCell
                (cand.name || '').trim().toUpperCase(),
                posTitle,
              ])
            : [['—', '', 'No candidates registered for this position', posTitle]];

        const posStartPage = doc.getNumberOfPages();

        autoTable(doc, {
          head: [['S/N', 'IMAGE', 'FULL NAME', 'POSITION']],
          body: tableData,
          startY: 46,
          margin: { top: 44, bottom: 24, left: margin, right: margin },
          theme: 'striped',
          styles: {
            font: 'helvetica',
            fontSize: 9,
            cellPadding: { top: 2.5, right: 3, bottom: 2.5, left: 3 },
            overflow: 'linebreak',
            lineColor: [243, 180, 140],
            lineWidth: 0.2,
            valign: 'middle',
            minCellHeight: 19,
          },
          headStyles: {
            fillColor: [243, 107, 20], // G-VOX Orange
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 9,
            halign: 'left',
            minCellHeight: 9,
          },
          columnStyles: {
            0: { cellWidth: 14, halign: 'center', fontStyle: 'bold', textColor: [17, 17, 17] },
            1: { cellWidth: 22, halign: 'center' },
            2: { cellWidth: 84, halign: 'left', fontStyle: 'bold', textColor: [17, 17, 17] },
            3: { cellWidth: 70, halign: 'left', fontStyle: 'bold', textColor: [194, 81, 10] },
          },
          alternateRowStyles: {
            fillColor: [255, 241, 230],
          },
          didDrawCell: (data) => {
            if (data.section === 'body' && data.column.index === 1) {
              if (group.candidates.length === 0) return;
              const cand = group.candidates[data.row.index];
              if (!cand) return;

              const cell = data.cell;
              const photoW = 14;
              const photoH = 16;
              const photoX = cell.x + (cell.width - photoW) / 2;
              const photoY = cell.y + (cell.height - photoH) / 2;

              const photoObj =
                photoMap.get(cand.id) ||
                photoMap.get(`${(cand.name || '').trim().toLowerCase()}-${cand.positionId}`);

              if (photoObj) {
                try {
                  doc.setFillColor(255, 255, 255);
                  doc.setDrawColor(243, 107, 20);
                  doc.setLineWidth(0.3);
                  doc.roundedRect(photoX - 0.3, photoY - 0.3, photoW + 0.6, photoH + 0.6, 0.4, 0.4, 'FD');

                  doc.addImage(
                    photoObj.dataUrl,
                    photoObj.format,
                    photoX,
                    photoY,
                    photoW,
                    photoH,
                    undefined,
                    'FAST'
                  );
                } catch (err) {
                  console.warn('Failed to embed candidate photo in autoTable cell:', err);
                  drawPdfCandidateFallbackAvatar(doc, photoX, photoY, photoW, photoH, cand.name);
                }
              } else {
                drawPdfCandidateFallbackAvatar(doc, photoX, photoY, photoW, photoH, cand.name);
              }
            }
          },
          didDrawPage: (data) => {
            const currentPage = data.pageNumber;

            // Top Header Bar
            doc.setFillColor(243, 107, 20);
            doc.rect(0, 0, pageWidth, 4, 'F');

            // Top Header Branding
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(13);
            doc.setTextColor(17, 17, 17);
            doc.text(orgName, margin, 12);

            doc.setFontSize(10);
            doc.setTextColor(17, 17, 17);
            doc.text('OFFICIAL REGISTER OF REGISTERED CANDIDATE ASPIRANTS', margin, 17.5);

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.setTextColor(80, 80, 80);
            doc.text(`Election: ${electionTitle}  |  Arranged Alphabetically per Elective Office`, margin, 22.5);

            // Right Header Stats
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.5);
            doc.setTextColor(194, 81, 10);
            doc.text(`Office ${groupIdx + 1} of ${positionGroups.length}`, pageWidth - margin, 12, {
              align: 'right',
            });

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.5);
            doc.setTextColor(80, 80, 80);
            doc.text(`Certified Date: ${generationDate}`, pageWidth - margin, 17.5, {
              align: 'right',
            });

            // Divider Line
            doc.setDrawColor(243, 107, 20);
            doc.setLineWidth(0.6);
            doc.line(margin, 25, pageWidth - margin, 25);

            // Distinct Office Banner
            doc.setFillColor(255, 241, 230);
            doc.setDrawColor(243, 107, 20);
            doc.setLineWidth(0.3);
            doc.roundedRect(margin, 27.5, pageWidth - margin * 2, 14, 1, 1, 'FD');

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.5);
            doc.setTextColor(194, 81, 10);
            doc.text('ELECTIVE CONTEST POSITION / OFFICE', margin + 3.5, 32);

            doc.setFontSize(11);
            doc.setTextColor(17, 17, 17);
            doc.text(posTitle, margin + 3.5, 38);

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.5);
            doc.setTextColor(17, 17, 17);
            doc.text(
              `${group.candidates.length} Registered Aspirant(s)`,
              pageWidth - margin - 4,
              35,
              { align: 'right' }
            );

            // Bottom Footer
            doc.setDrawColor(243, 180, 140);
            doc.setLineWidth(0.2);
            doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7);
            doc.setTextColor(80, 80, 80);
            doc.text(
              `G-VOX Official Register of Candidate Aspirants  |  Office: ${posTitle}`,
              margin,
              pageHeight - 7
            );
            doc.text(
              `Page ${currentPage}`,
              pageWidth - margin,
              pageHeight - 7,
              { align: 'right' }
            );
          },
        });

        // Certification & Attestation Signatures block on the last page of this position
        const finalY = (doc as any).lastAutoTable.finalY + 8;
        const availableHeight = pageHeight - finalY - 14;

        if (availableHeight < 36) {
          doc.addPage('a4', 'portrait');
          const newY = 30;

          doc.setFillColor(255, 241, 230);
          doc.setDrawColor(243, 107, 20);
          doc.setLineWidth(0.4);
          doc.roundedRect(margin, newY, pageWidth - margin * 2, 34, 1.5, 1.5, 'FD');

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(17, 17, 17);
          doc.text('ELECTORAL NOMINATION ATTESTATION & RETURN SEAL', margin + 4, newY + 6);

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);
          doc.setTextColor(60, 60, 60);
          doc.text(
            `I hereby certify that the above ${group.candidates.length} candidate aspirant(s) have met all statutory requirements,`,
            margin + 4,
            newY + 11.5
          );
          doc.text(
            `been formally nominated, and cleared to contest for the office of ${posTitle} in the ${electionTitle}.`,
            margin + 4,
            newY + 16
          );

          // Signatory lines
          doc.setDrawColor(243, 107, 20);
          doc.line(margin + 6, newY + 28, margin + 55, newY + 28);
          doc.line(pageWidth - margin - 55, newY + 28, pageWidth - margin - 6, newY + 28);

          doc.setFontSize(6.5);
          doc.setTextColor(17, 17, 17);
          doc.text('ELECTORAL CHAIRMAN', margin + 6, newY + 31.5);
          doc.text('ELECTORAL SECRETARY', pageWidth - margin - 6, newY + 31.5, { align: 'right' });
        } else {
          doc.setFillColor(255, 241, 230);
          doc.setDrawColor(243, 107, 20);
          doc.setLineWidth(0.4);
          doc.roundedRect(margin, finalY, pageWidth - margin * 2, 32, 1.5, 1.5, 'FD');

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(17, 17, 17);
          doc.text('ELECTORAL NOMINATION ATTESTATION & RETURN SEAL', margin + 4, finalY + 6);

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);
          doc.setTextColor(60, 60, 60);
          doc.text(
            `I hereby certify that the above ${group.candidates.length} candidate aspirant(s) have met all statutory requirements,`,
            margin + 4,
            finalY + 11.5
          );
          doc.text(
            `been formally nominated, and cleared to contest for the office of ${posTitle} in the ${electionTitle}.`,
            margin + 4,
            finalY + 15.5
          );

          // Signatory lines
          doc.setDrawColor(243, 107, 20);
          doc.line(margin + 6, finalY + 26, margin + 55, finalY + 26);
          doc.line(pageWidth - margin - 55, finalY + 26, pageWidth - margin - 6, finalY + 26);

          doc.setFontSize(6.5);
          doc.setTextColor(17, 17, 17);
          doc.text('ELECTORAL CHAIRMAN', margin + 6, finalY + 29.5);
          doc.text('ELECTORAL SECRETARY', pageWidth - margin - 6, finalY + 29.5, { align: 'right' });
        }
      }

      // Final total pages numbering pass
      const totalPages = doc.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(80, 80, 80);
        doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 7, {
          align: 'right',
        });
      }

      const safeOrgName = (election.organization || 'Election').replace(/[^a-zA-Z0-9_-]/g, '_');
      doc.save(`Candidate_Aspirants_Register_${safeOrgName}.pdf`);
      setIsGeneratingPDF(false);
    } catch (error) {
      console.error('Failed to generate candidate register PDF:', error);
      setIsGeneratingPDF(false);
      window.print();
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <AdminModalFrame
      onClose={onClose}
      title="Official Register of Candidate Aspirants"
      subtitle={`${totalNominatedAspirants} Aspirants · ${positionGroups.length} Elective Offices · A4 Portrait Layout`}
      icon={<Users className="w-5 h-5" />}
      headerTone="porcelain"
      defaultSize="full"
      printHiddenChrome
      bodyClassName="p-4 sm:p-8 bg-[#FFF1E6]/40 flex flex-col items-center gap-8 print:p-0 print:bg-white"
      headerActions={
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Zoom controls (hidden on small screens) */}
          <div className="hidden lg:flex items-center bg-[#FFF1E6]/75 rounded-xl px-1.5 py-1 text-xs text-[#111111] border border-[#F36B14]/25 gap-1">
            <button
              type="button"
              onClick={() => setZoomLevel((prev) => Math.max(60, prev - 10))}
              className="admin-cmd-btn admin-cmd-btn-icon !min-w-[28px] !min-h-[28px] p-1 text-[#111111]"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 font-mono font-bold text-[11px] tabular-nums">{zoomLevel}%</span>
            <button
              type="button"
              onClick={() => setZoomLevel((prev) => Math.min(140, prev + 10))}
              className="admin-cmd-btn admin-cmd-btn-icon !min-w-[28px] !min-h-[28px] p-1 text-[#111111]"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomLevel(100)}
              className="admin-cmd-btn admin-cmd-btn-icon !min-w-[28px] !min-h-[28px] p-1 text-[#F36B14]"
              title="Reset Zoom"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Print Button */}
          <button
            type="button"
            onClick={handlePrint}
            className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold gap-1.5"
            title="Print Candidate Aspirants Register"
          >
            <Printer className="w-4 h-4 text-[#F36B14] shrink-0" />
            <span className="hidden sm:inline">Print</span>
          </button>

          {/* Download PDF Button */}
          <button
            type="button"
            onClick={handleDownloadPDF}
            disabled={isGeneratingPDF}
            className="admin-cmd-btn admin-cmd-btn-primary px-3 sm:px-4 py-2 text-xs font-extrabold gap-1.5"
            title="Download High-Resolution A4 Multi-Page Candidate Aspirants PDF with Image Column"
          >
            {isGeneratingPDF ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white shrink-0" />
                <span className="hidden sm:inline">Generating PDF...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 text-white shrink-0" />
                <span className="hidden sm:inline">Download Aspirants PDF</span>
                <span className="sm:hidden">PDF</span>
              </>
            )}
          </button>
        </div>
      }
    >
      <div
        ref={printContainerRef}
        style={{ transform: `scale(${zoomLevel / 100})`, transformOrigin: 'top center' }}
        className="transition-transform duration-200 flex flex-col items-center gap-8 w-full max-w-[210mm]"
      >
          {positionGroups.map((group, groupIdx) => {
            const posTitle = (group.position.title || 'ELECTIVE OFFICE').toUpperCase();

            return (
              <div
                key={group.position.id || groupIdx}
                className="bg-white text-[#111111] w-full min-h-[297mm] shadow-xl rounded-sm p-8 sm:p-12 flex flex-col justify-between relative border border-[#F36B14]/20"
                style={{
                  boxSizing: 'border-box',
                  pageBreakAfter: 'always',
                }}
              >
                {/* Top Header Line */}
                <div className="absolute top-0 left-0 right-0 h-2 bg-[#F36B14]" />

                {/* Header Section */}
                <div>
                  <div className="flex items-start justify-between border-b-2 border-[#F36B14] pb-4 mb-4">
                    <div>
                      <div className="flex items-center gap-2 text-[#C2510A] font-black text-xs tracking-wider uppercase">
                        <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
                        <span>{election.organization || 'ELECTORAL COMMISSION'}</span>
                      </div>
                      <h2 className="text-xl sm:text-2xl font-black text-[#111111] tracking-tight mt-0.5">
                        REGISTER OF CANDIDATE ASPIRANTS
                      </h2>
                      <p className="text-xs text-[#111111]/75 font-medium mt-0.5">
                        Election: <span className="font-bold text-[#111111]">{election.title}</span> • Separate Position Register
                      </p>
                    </div>

                    <div className="text-right">
                      <div className="inline-block bg-[#FFF1E6]/70 border border-[#F36B14]/25 px-3 py-1 rounded-lg">
                        <span className="text-[10px] uppercase font-black text-[#C2510A] tracking-wider block">
                          Elective Office
                        </span>
                        <span className="text-base font-black text-[#111111] tabular-nums">
                          {groupIdx + 1} of {positionGroups.length}
                        </span>
                      </div>
                      <p className="text-[10px] text-[#111111]/70 font-bold mt-1 tabular-nums">
                        Date: {generationDate}
                      </p>
                    </div>
                  </div>

                  {/* Distinct Position Banner */}
                  <div className="bg-[#FFF1E6]/60 border border-[#F36B14]/25 rounded-xl px-4 py-3 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Award className="w-5 h-5 text-[#F36B14] shrink-0" />
                      <div>
                        <span className="text-[10px] font-black text-[#C2510A] uppercase tracking-widest block">
                          Contested Elective Office
                        </span>
                        <h3 className="text-base sm:text-lg font-black text-[#111111] tracking-tight">
                          {posTitle}
                        </h3>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-bold text-[#111111]">
                      <span className="bg-white border border-[#F36B14]/25 px-2.5 py-1 rounded-lg text-[#111111] font-black tabular-nums">
                        {group.candidates.length} Registered Aspirants
                      </span>
                      <span className="text-[11px] text-[#C2510A] font-bold">
                        (Alphabetical A–Z)
                      </span>
                    </div>
                  </div>

                  {/* Tabulated Aspirants Table */}
                  <div className="overflow-x-auto border border-[#F36B14]/20 rounded-xl">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-[#F36B14] text-white font-black text-[11px] uppercase tracking-wider">
                          <th className="py-2.5 px-3 text-center w-14 border-r border-white/20 text-white">S/N</th>
                          <th className="py-2.5 px-3 text-center w-20 border-r border-white/20 text-white">Image</th>
                          <th className="py-2.5 px-4 border-r border-white/20 text-white">Full Name</th>
                          <th className="py-2.5 px-4 text-white">Position</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F36B14]/15">
                        {group.candidates.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-6 px-4 text-center text-[#111111]/70 font-medium italic">
                              No candidate aspirants registered for this elective office.
                            </td>
                          </tr>
                        ) : (
                          group.candidates.map((cand, idx) => {
                            const isEven = idx % 2 === 1;
                            const photoSrc = cand.photoUrl || (cand as any).photo || (cand as any).passportPhoto;

                            return (
                              <tr
                                key={cand.id || idx}
                                className={`transition ${
                                  isEven ? 'bg-[#FFF1E6]/40' : 'bg-white'
                                } hover:bg-[#FFF1E6]/70`}
                              >
                                <td className="py-2.5 px-3 text-center font-mono font-bold text-[#111111] border-r border-[#F36B14]/15 tabular-nums">
                                  {idx + 1}
                                </td>
                                <td className="py-2 px-2 text-center border-r border-[#F36B14]/15">
                                  <div className="w-10 h-12 mx-auto rounded-lg overflow-hidden border border-[#F36B14]/20 bg-[#FFF1E6]/50 flex items-center justify-center shadow-xs">
                                    {photoSrc ? (
                                      <img
                                        src={photoSrc}
                                        alt={cand.name}
                                        className="w-full h-full object-cover"
                                        referrerPolicy="no-referrer"
                                      />
                                    ) : (
                                      <div className="flex flex-col items-center justify-center text-[#111111]/60">
                                        <User className="w-3.5 h-3.5 text-[#F36B14]" />
                                        <span className="text-[6.5px] font-bold text-[#111111]/70 leading-none mt-0.5">NO PHOTO</span>
                                      </div>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 font-bold text-[#111111] border-r border-[#F36B14]/15 uppercase text-sm">
                                  {cand.name}
                                </td>
                                <td className="py-2.5 px-4 font-black text-[#C2510A] uppercase">
                                  {posTitle}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Certification Block on Each Position Page */}
                <div className="mt-6 pt-4 border-t-2 border-[#F36B14]">
                  <div className="bg-[#FFF1E6]/50 border border-[#F36B14]/20 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[#111111]">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-[#C2510A] font-black text-xs uppercase tracking-wide">
                        <CheckCircle2 className="w-4 h-4 text-[#F36B14]" />
                        <span>Electoral Nomination Attestation & Seal</span>
                      </div>
                      <p className="text-[11px] text-[#111111]/80 max-w-xl">
                        I hereby certify that the above <strong className="text-[#111111] tabular-nums">{group.candidates.length}</strong> candidate aspirant(s) have been verified, duly nominated, and cleared to contest for the office of <strong className="text-[#111111]">{posTitle}</strong> in the <strong className="text-[#111111]">{election.title}</strong>.
                      </p>
                    </div>
                    <div className="flex flex-col items-center justify-center border-t sm:border-t-0 sm:border-l border-[#F36B14]/20 sm:pl-6 pt-2 sm:pt-0 shrink-0 text-center">
                      <div className="w-32 border-b border-[#F36B14] mb-1" />
                      <span className="text-[10px] font-bold text-[#111111] uppercase">
                        Electoral Chairman / Secretary
                      </span>
                      <span className="text-[9px] text-[#111111]/70 font-mono font-bold tabular-nums">{generationDate}</span>
                    </div>
                  </div>
                </div>

                {/* Footer on Each Page */}
                <div className="border-t border-[#F36B14]/20 pt-3 mt-6 flex items-center justify-between text-[10px] text-[#111111]/70 font-bold">
                  <span>G-VOX CONFIDENTIAL ELECTORAL DOCUMENT • OFFICIAL CANDIDATE ASPIRANTS REGISTER</span>
                  <span className="font-bold text-[#111111] tabular-nums">
                    Position {groupIdx + 1} of {positionGroups.length} • {posTitle}
                  </span>
                </div>
              </div>
            );
          })}
      </div>
    </AdminModalFrame>
  );
};
