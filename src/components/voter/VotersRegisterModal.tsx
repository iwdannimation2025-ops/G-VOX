import React, { useState, useRef, useEffect } from 'react';
import { Voter, Election } from '../../types';
import {
  FileText,
  Download,
  Printer,
  X,
  ShieldCheck,
  CheckCircle2,
  Loader2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Building,
  Phone,
  User,
  Hash,
  Search,
  LayoutGrid,
  FileSpreadsheet,
  Check,
  MessageSquare,
  Sparkles,
  Smartphone,
  Eye,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PinSlipCard } from '../staff/PinSlipCard';
import { AdminModalFrame } from '../admin/AdminModalFrame';

// Helper to prepare and normalize voter photos for crisp jsPDF embedding
async function processVoterPhotoForPdf(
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
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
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

// Fallback avatar drawer for PDF when voter has no portrait on file
const drawPdfFallbackAvatar = (
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  voterName: string
) => {
  doc.setFillColor(255, 241, 230); // #FFF1E6
  doc.setDrawColor(243, 107, 20);  // #F36B14
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 0.6, 0.6, 'FD');

  doc.setFillColor(243, 107, 20); // #F36B14
  doc.circle(x + w / 2, y + 5.2, 2.6, 'F');
  doc.roundedRect(x + 2.5, y + 8.8, w - 5, 4.2, 1.2, 1.2, 'F');

  const initials = (voterName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'VT';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5);
  doc.setTextColor(255, 255, 255);
  doc.text(initials, x + w / 2, y + 5.9, { align: 'center' });

  doc.setFontSize(4);
  doc.setTextColor(17, 17, 17);
  doc.text('NO PHOTO', x + w / 2, y + h - 1.2, { align: 'center' });
};

interface VotersRegisterModalProps {
  voters: Voter[];
  election: Election;
  onClose: () => void;
}

export const VotersRegisterModal: React.FC<VotersRegisterModalProps> = ({
  voters,
  election,
  onClose,
}) => {
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [autoFit, setAutoFit] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<'a4' | 'responsive'>('responsive');
  const [searchTerm, setSearchTerm] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [selectedVoterForPin, setSelectedVoterForPin] = useState<{ voter: Voter; plainPin: string } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const printContainerRef = useRef<HTMLDivElement>(null);

  // Alphabetical sort by full name
  const sortedVoters = [...voters]
    .filter((v) => v && v.name && v.name.trim().length > 0)
    .sort((a, b) =>
      (a.name || '').trim().localeCompare((b.name || '').trim(), undefined, {
        sensitivity: 'base',
      })
    );

  // Filtered list for interactive search
  const filteredVoters = sortedVoters.filter((v) => {
    const term = searchTerm.toLowerCase().trim();
    const matchesTerm =
      !term ||
      v.name.toLowerCase().includes(term) ||
      (v.voterId || '').toLowerCase().includes(term) ||
      (v.phone || '').toLowerCase().includes(term) ||
      (v.department || '').toLowerCase().includes(term) ||
      (v.email || '').toLowerCase().includes(term);

    const matchesDept = deptFilter === 'all' || v.department === deptFilter;
    return matchesTerm && matchesDept;
  });

  // Extract unique departments
  const departments = Array.from(
    new Set(sortedVoters.map((v) => v.department).filter(Boolean))
  ).sort();

  const generationDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const generationTime = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  // Auto-fit calculation based on viewport/container width
  useEffect(() => {
    const updateAutoFitZoom = () => {
      if (!containerRef.current) return;
      const containerWidth = containerRef.current.clientWidth - (window.innerWidth < 640 ? 24 : 64);
      // Standard A4 width at 96 DPI is approx 794px (210mm)
      const a4WidthPx = 794;
      if (containerWidth > 0 && containerWidth < a4WidthPx) {
        const calculatedZoom = Math.max(35, Math.min(100, Math.floor((containerWidth / a4WidthPx) * 100)));
        if (autoFit) {
          setZoomLevel(calculatedZoom);
        }
      } else if (autoFit && containerWidth >= a4WidthPx) {
        setZoomLevel(100);
      }
    };

    updateAutoFitZoom();
    window.addEventListener('resize', updateAutoFitZoom);
    return () => window.removeEventListener('resize', updateAutoFitZoom);
  }, [autoFit, viewMode]);

  // Set default view mode based on screen width on initial load
  useEffect(() => {
    if (window.innerWidth < 768) {
      setViewMode('responsive');
    } else {
      setViewMode('a4');
    }
  }, []);

  // Items per page in on-screen A4 preview (optimized for photo row height)
  const ITEMS_PER_PAGE = 12;
  const totalPages = Math.max(1, Math.ceil(sortedVoters.length / ITEMS_PER_PAGE));

  // Chunk voters for on-screen multi-page A4 preview
  const paginatedVoters = Array.from({ length: totalPages }, (_, pageIndex) => {
    const start = pageIndex * ITEMS_PER_PAGE;
    return sortedVoters.slice(start, start + ITEMS_PER_PAGE);
  });

  // Vector-sharp Multi-Page A4 PDF Generation Engine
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

      // Pre-process all voter photos asynchronously so they can be drawn into PDF table cells
      const photoMap = new Map<string, { dataUrl: string; format: 'JPEG' | 'PNG' } | null>();
      await Promise.all(
        sortedVoters.map(async (voter) => {
          const rawPhoto = voter.passportPhoto || voter.photo;
          if (rawPhoto) {
            const processed = await processVoterPhotoForPdf(rawPhoto);
            if (processed) {
              photoMap.set(voter.id, processed);
            }
          }
        })
      );

      // Prepare table data: S/N, IMAGE (drawn by didDrawCell), Full Name (voter ID hidden), Contact Number, Department
      const tableData = sortedVoters.map((voter, index) => [
        (index + 1).toString(),
        '', // Image cell rendered in didDrawCell
        (voter.name || '').trim().toUpperCase(),
        (voter.phone || 'N/A').trim(),
        (voter.department || 'General').trim(),
      ]);

      const orgName = (election.organization || 'G-VOX APPLICATION').toUpperCase();
      const electionTitle = (election.title || 'GENERAL ELECTION').toUpperCase();

      autoTable(doc, {
        head: [['S/N', 'IMAGE', 'FULL NAME', 'CONTACT NUMBER', 'DEPARTMENT / FACULTY / WARD / UNIT']],
        body: tableData,
        startY: 42,
        margin: { top: 40, bottom: 22, left: margin, right: margin },
        theme: 'striped',
        styles: {
          font: 'helvetica',
          fontSize: 8,
          cellPadding: { top: 2, right: 2.5, bottom: 2, left: 2.5 },
          overflow: 'linebreak',
          lineColor: [243, 180, 140],
          lineWidth: 0.2,
          valign: 'middle',
          minCellHeight: 18,
          textColor: [17, 17, 17],
        },
        headStyles: {
          fillColor: [243, 107, 20], // #F36B14
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8.5,
          halign: 'left',
          minCellHeight: 8,
        },
        columnStyles: {
          0: { cellWidth: 12, halign: 'center', fontStyle: 'bold', textColor: [17, 17, 17] },
          1: { cellWidth: 22, halign: 'center' },
          2: { cellWidth: 62, halign: 'left', fontStyle: 'bold', textColor: [17, 17, 17] },
          3: { cellWidth: 40, halign: 'left', textColor: [17, 17, 17] },
          4: { cellWidth: 54, halign: 'left', textColor: [17, 17, 17] },
        },
        alternateRowStyles: {
          fillColor: [255, 241, 230], // #FFF1E6
        },
        didDrawCell: (data) => {
          if (data.section === 'body' && data.column.index === 1) {
            const voter = sortedVoters[data.row.index];
            if (!voter) return;

            const cell = data.cell;
            const photoW = 14;
            const photoH = 16;
            const photoX = cell.x + (cell.width - photoW) / 2;
            const photoY = cell.y + (cell.height - photoH) / 2;

            const photoObj = photoMap.get(voter.id);
            if (photoObj) {
              try {
                // Card border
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
                console.warn('Failed to embed voter photo in autoTable cell:', err);
                drawPdfFallbackAvatar(doc, photoX, photoY, photoW, photoH, voter.name);
              }
            } else {
              drawPdfFallbackAvatar(doc, photoX, photoY, photoW, photoH, voter.name);
            }
          }
        },
        didDrawPage: (data) => {
          const currentPage = data.pageNumber;
          const pageCount = doc.getNumberOfPages();

          // Header Bar
          doc.setFillColor(243, 107, 20); // #F36B14
          doc.rect(0, 0, pageWidth, 4, 'F');

          // Top Header Branding
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(13);
          doc.setTextColor(243, 107, 20);
          doc.text(orgName, margin, 12);

          doc.setFontSize(10);
          doc.setTextColor(17, 17, 17);
          doc.text('OFFICIAL VOTERS REGISTER', margin, 17.5);

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(50, 50, 50);
          doc.text(
            `Election: ${electionTitle}  |  Arranged in Alphabetical Order`,
            margin,
            22.5
          );

          // Right Header Stats
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(17, 17, 17);
          doc.text(
            `Total Registry: ${sortedVoters.length} Voters`,
            pageWidth - margin,
            12,
            { align: 'right' }
          );

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);
          doc.setTextColor(60, 60, 60);
          doc.text(
            `Certified as at: ${generationDate} ${generationTime}`,
            pageWidth - margin,
            17.5,
            { align: 'right' }
          );
          doc.text(
            `Page ${currentPage} of ${pageCount}`,
            pageWidth - margin,
            22.5,
            { align: 'right' }
          );

          // Divider Line
          doc.setDrawColor(243, 107, 20);
          doc.setLineWidth(0.4);
          doc.line(margin, 26, pageWidth - margin, 26);

          // Subheader Info
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(7.5);
          doc.setTextColor(60, 60, 60);
          doc.text(
            'Official gazetted roster of accredited and registered voters entitled to vote in this election.',
            margin,
            31
          );

          // Footer
          doc.setDrawColor(243, 107, 20);
          doc.setLineWidth(0.3);
          doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7);
          doc.setTextColor(60, 60, 60);
          doc.text(
            'G-VOX CONFIDENTIAL ELECTORAL DOCUMENT • FOR AUTHORIZED ELECTION USE ONLY',
            margin,
            pageHeight - 7
          );
          doc.text(
            `Page ${currentPage} of ${pageCount}`,
            pageWidth - margin,
            pageHeight - 7,
            { align: 'right' }
          );
        },
      });

      // Add Certification Footer Block on Final Page
      const lastPageNum = doc.getNumberOfPages();
      doc.setPage(lastPageNum);
      const finalY = (doc as any).lastAutoTable?.finalY || 200;

      // If space remaining on final page is small (< 35mm), add a new page for signature block
      if (finalY + 35 > pageHeight - 20) {
        doc.addPage();
        const newPageNum = doc.getNumberOfPages();
        doc.setPage(newPageNum);

        // Header on certification page
        doc.setFillColor(243, 107, 20);
        doc.rect(0, 0, pageWidth, 4, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(17, 17, 17);
        doc.text(`${orgName} — OFFICIAL CERTIFICATION`, margin, 15);
      }

      const sigY = (finalY + 35 > pageHeight - 20) ? 28 : finalY + 10;

      doc.setDrawColor(243, 107, 20);
      doc.setLineWidth(0.4);
      doc.setFillColor(255, 241, 230); // #FFF1E6
      doc.roundedRect(margin, sigY, pageWidth - margin * 2, 26, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(194, 81, 10);
      doc.text('CERTIFICATE OF VOTER ROLL AUTHENTICITY', margin + 4, sigY + 6);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(17, 17, 17);
      doc.text(
        `I hereby certify that this register contains the verified and authentic list of ${sortedVoters.length} eligible voters accredited for ${electionTitle}.`,
        margin + 4,
        sigY + 11
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(17, 17, 17);
      doc.text('Electoral Chairman / Secretary', margin + 4, sigY + 21);
      doc.text(`Date: ${generationDate}`, pageWidth - margin - 40, sigY + 21);

      const safeOrgName = (election.organization || 'Election')
        .replace(/[^a-zA-Z0-9_-]/g, '_');
      doc.save(`Voters_Register_${safeOrgName}.pdf`);
      setIsGeneratingPDF(false);
    } catch (error) {
      console.error('Failed to generate voters register PDF:', error);
      setIsGeneratingPDF(false);
      window.print();
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleWhatsAppSingle = (voter: Voter) => {
    const cleanPhone = (voter.phone || '').replace(/[^0-9]/g, '');
    const message = `Hello ${voter.name},\n\nYour official voter registration details for ${election.title} (${election.organization}):\n\nFull Name: ${voter.name}\nOfficial Voter ID: ${voter.voterId}\nCONFIDENTIAL VOTING PIN: ${voter.pin}\n\nKeep this 6-digit PIN secret. It is required to authenticate your secret ballot.\n\nCast your vote online at:\n${window.location.origin}`;
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  return (
    <>
      <AdminModalFrame
        onClose={onClose}
        title="Official Voters Register"
        subtitle={`Sorted Alphabetically (A–Z) · ${sortedVoters.length} Voters · Screen-Responsive & A4 Document`}
        icon={<FileText className="w-5 h-5" />}
        headerTone="porcelain"
        defaultSize="5xl"
        printHiddenChrome
        customBodyLayout
        headerActions={
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* View Mode Toggle */}
            <div className="inline-flex items-center gap-1 bg-[#FFF1E6]/70 border border-[#F36B14]/25 rounded-xl p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => setViewMode('responsive')}
                className={`admin-cmd-btn !rounded-lg px-2.5 py-1 text-[11px] gap-1 ${
                  viewMode === 'responsive'
                    ? 'admin-cmd-btn-primary'
                    : 'admin-cmd-btn-ghost text-[#111111]'
                }`}
                title="Responsive Screen View"
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xl:inline">Screen View</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('a4')}
                className={`admin-cmd-btn !rounded-lg px-2.5 py-1 text-[11px] gap-1 ${
                  viewMode === 'a4'
                    ? 'admin-cmd-btn-primary'
                    : 'admin-cmd-btn-ghost text-[#111111]'
                }`}
                title="A4 Print Sheet View"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xl:inline">A4 Document</span>
              </button>
            </div>

            {/* A4 Zoom Controls */}
            {viewMode === 'a4' && (
              <div className="hidden lg:flex items-center gap-1 bg-[#FFF1E6]/65 border border-[#F36B14]/25 rounded-xl p-1 text-[#111111] shadow-2xs">
                <button
                  type="button"
                  onClick={() => {
                    setAutoFit(false);
                    setZoomLevel((prev) => Math.max(30, prev - 15));
                  }}
                  className="admin-cmd-btn admin-cmd-btn-icon !min-w-[1.75rem] !min-h-[1.75rem] !p-1 text-[#F36B14]"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono font-bold px-1 text-[#111111] min-w-[38px] text-center tabular-nums">
                  {zoomLevel}%
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAutoFit(false);
                    setZoomLevel((prev) => Math.min(130, prev + 15));
                  }}
                  className="admin-cmd-btn admin-cmd-btn-icon !min-w-[1.75rem] !min-h-[1.75rem] !p-1 text-[#F36B14]"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAutoFit(true);
                    if (containerRef.current) {
                      const containerWidth = containerRef.current.clientWidth - 48;
                      const calculatedZoom = Math.max(35, Math.min(100, Math.floor((containerWidth / 794) * 100)));
                      setZoomLevel(calculatedZoom);
                    }
                  }}
                  className={`admin-cmd-btn !rounded-lg ml-0.5 text-[10px] py-1 px-2 gap-1 ${
                    autoFit ? 'admin-cmd-btn-soft' : 'admin-cmd-btn-surface'
                  }`}
                  title="Auto-Fit to current screen size"
                >
                  <Maximize2 className="w-3 h-3 shrink-0" />
                  <span>Fit</span>
                </button>
              </div>
            )}

            {/* Print Button */}
            <button
              type="button"
              onClick={handlePrint}
              className="admin-cmd-btn admin-cmd-btn-surface px-2.5 sm:px-3 py-1.5 text-xs gap-1.5"
              title="Print Register"
            >
              <Printer className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              <span className="hidden sm:inline">Print</span>
            </button>

            {/* Download PDF Button */}
            <button
              type="button"
              onClick={handleDownloadPDF}
              disabled={isGeneratingPDF}
              className="admin-cmd-btn admin-cmd-btn-primary px-3 sm:px-3.5 py-1.5 text-xs gap-1.5 shrink-0"
              title="Download High-Resolution A4 Multi-Page PDF"
            >
              {isGeneratingPDF ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-white shrink-0" />
                  <span className="hidden sm:inline">Generating...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5 text-white shrink-0" />
                  <span className="hidden sm:inline">Download PDF</span>
                  <span className="sm:hidden">PDF</span>
                </>
              )}
            </button>
          </div>
        }
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#111111]/75 font-medium">
              <span className="inline-block w-2 h-2 rounded-full bg-[#F36B14]" />
              <span className="text-[11px] tabular-nums">
                {viewMode === 'responsive'
                  ? 'Showing screen-adaptive voter roster with instant search'
                  : `A4 Gazetted Sheet (${totalPages} ${totalPages === 1 ? 'page' : 'pages'}) • Scaled at ${zoomLevel}%`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPDF}
                disabled={isGeneratingPDF}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs gap-1.5"
              >
                {isGeneratingPDF ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F36B14] shrink-0" />
                    <span>Generating PDF...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                    <span>Export PDF Register</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                className="admin-cmd-btn admin-cmd-btn-primary px-5 py-2 text-xs"
              >
                Done
              </button>
            </div>
          </div>
        }
      >
        {/* Search & Filter Sub-Bar */}
        <div className="bg-white px-3.5 sm:px-6 py-2.5 border-b border-[#F36B14]/15 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs shrink-0 print:hidden">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#F36B14]" />
            <input
              type="text"
              placeholder="Search registered voter, name, phone, dept..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-white border border-[#F36B14]/25 rounded-xl pl-8 pr-8 py-1.5 text-xs text-[#111111] placeholder-[#111111]/40 focus:outline-none focus:border-[#F36B14]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="btn-input-icon absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#111111]/60 hover:text-[#F36B14] rounded-md transition cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
            <div className="flex items-center gap-1.5">
              <span className="text-[#111111] font-bold text-[11px]">Department:</span>
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="bg-white border border-[#F36B14]/25 rounded-xl px-2.5 py-1 text-xs text-[#111111] font-semibold focus:outline-none focus:border-[#F36B14] cursor-pointer max-w-[160px] sm:max-w-[200px]"
              >
                <option value="all">All Departments ({sortedVoters.length})</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <span className="text-[11px] font-mono font-bold text-[#C2510A] bg-[#FFF1E6] px-2.5 py-1 rounded-lg border border-[#F36B14]/25 shrink-0">
              {filteredVoters.length} {filteredVoters.length === 1 ? 'record' : 'records'}
            </span>
          </div>
        </div>

        {/* Document / Roster Display Area */}
        <div
          ref={containerRef}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-2.5 sm:p-5 md:p-6 bg-[#FFF1E6]/40 print:overflow-visible print:p-0 print:bg-white"
        >
          {/* VIEW MODE 1: RESPONSIVE SCREEN VIEW (Fluid Mobile & Tablet Grid/Card list) */}
          {viewMode === 'responsive' && (
            <div className="space-y-4 max-w-4xl mx-auto">
              {/* Header card info */}
              <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-[#C2510A] font-bold text-xs uppercase tracking-wider">
                    <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
                    <span>{election.organization || 'G-VOX Electoral Commission'}</span>
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold text-[#111111] mt-0.5 tracking-tight">
                    {election.title || 'Official General Election'} — Accredited Voters Roster
                  </h3>
                  <p className="text-xs text-[#111111]/70 font-medium mt-0.5">
                    Alphabetically arranged roster responding fluidly to your current screen size.
                  </p>
                </div>

                <div className="text-left sm:text-right bg-[#FFF1E6] border border-[#F36B14]/25 px-3 py-2 rounded-xl shrink-0 w-full sm:w-auto flex sm:flex-col justify-between items-center sm:items-end">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-[#C2510A]">
                    Certified Status
                  </span>
                  <span className="text-xs font-bold text-[#111111] font-mono tabular-nums">
                    {generationDate}
                  </span>
                </div>
              </div>

              {/* Roster Cards / Table Responsive Component */}
              {filteredVoters.length === 0 ? (
                <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-8 text-center text-[#111111]/70 space-y-3">
                  <p className="text-sm font-medium">No registered voters matching "{searchTerm}" in selected department.</p>
                  <button
                    onClick={() => {
                      setSearchTerm('');
                      setDeptFilter('all');
                    }}
                    className="admin-cmd-btn admin-cmd-btn-soft px-4 py-2 text-xs"
                  >
                    Clear Filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredVoters.map((voter, index) => {
                    const originalIndex = sortedVoters.findIndex((v) => v.id === voter.id) + 1;
                    return (
                      <div
                        key={voter.id || index}
                        className="bg-white border border-[#F36B14]/20 hover:border-[#F36B14]/50 rounded-2xl p-3.5 shadow-xs transition hover:shadow-md flex flex-col justify-between gap-3 text-[#111111] group"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-7 h-7 rounded-lg bg-[#FFF1E6] border border-[#F36B14]/25 text-[#111111] font-mono tabular-nums font-extrabold text-xs flex items-center justify-center shrink-0">
                              {originalIndex}
                            </span>
                            <div className="w-10 h-12 rounded-lg overflow-hidden border border-[#F36B14]/20 bg-[#FFF1E6] flex items-center justify-center shrink-0">
                              {voter.passportPhoto || voter.photo ? (
                                <img
                                  src={voter.passportPhoto || voter.photo}
                                  alt={voter.name}
                                  className="w-full h-full object-cover"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <div className="flex flex-col items-center justify-center text-[#F36B14]">
                                  <User className="w-4 h-4 text-[#F36B14]" />
                                  <span className="text-[6.5px] font-bold text-[#111111]/70 leading-none mt-0.5">NO PHOTO</span>
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-extrabold text-sm text-[#111111] uppercase truncate group-hover:text-[#F36B14] transition">
                                {voter.name}
                              </h4>
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 inline-flex items-center gap-1 ${
                              voter.hasVoted
                                ? 'bg-[#F36B14] text-white'
                                : 'bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/25'
                            }`}
                          >
                            {voter.hasVoted ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>Voted</span>
                              </>
                            ) : (
                              'Pending'
                            )}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 bg-[#FFF1E6]/50 p-2.5 rounded-xl border border-[#F36B14]/15 text-[11px]">
                          <div className="min-w-0">
                            <span className="text-[9px] text-[#111111]/70 uppercase font-bold block tracking-wider">
                              Department / Unit
                            </span>
                            <span className="font-semibold text-[#111111] truncate block">
                              {voter.department || 'General'}
                            </span>
                          </div>

                          <div className="min-w-0">
                            <span className="text-[9px] text-[#111111]/70 uppercase font-bold block tracking-wider">
                              Contact Number
                            </span>
                            <span className="font-mono tabular-nums text-[#111111] truncate block">
                              {voter.phone || 'N/A'}
                            </span>
                          </div>
                        </div>

                        {/* Quick Actions Row for Voter Slip */}
                        <div className="flex items-center justify-between pt-2 border-t border-[#F36B14]/15 text-xs">
                          <span className="font-mono tabular-nums text-[10px] text-[#111111]/75">
                            PIN: <strong className="text-[#C2510A] font-bold">{voter.pin || '••••••'}</strong>
                          </span>

                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => handleWhatsAppSingle(voter)}
                              className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg px-2.5 py-1 text-[11px] gap-1"
                              title="Send WhatsApp PIN slip"
                            >
                              <MessageSquare className="w-3 h-3 fill-current shrink-0" />
                              <span className="hidden sm:inline">WhatsApp</span>
                            </button>

                            <button
                              onClick={() =>
                                setSelectedVoterForPin({
                                  voter,
                                  plainPin: voter.pin,
                                })
                              }
                              className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg px-2.5 py-1 text-[11px] gap-1"
                              title="View and print official secured PIN slip"
                            >
                              <Printer className="w-3 h-3 text-white shrink-0" />
                              <span>PIN Slip</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* VIEW MODE 2: A4 OFFICIAL DOCUMENT VIEW (Auto-Scaling Multi-Page Sheet) */}
          {viewMode === 'a4' && (
            <div className="flex flex-col items-center gap-6 sm:gap-8 w-full">
              <div
                ref={printContainerRef}
                style={{
                  transform: `scale(${zoomLevel / 100})`,
                  transformOrigin: 'top center',
                }}
                className="transition-transform duration-200 flex flex-col items-center gap-8 w-full max-w-[210mm]"
              >
                {paginatedVoters.map((pageVoters, pageIdx) => {
                  const startSerial = pageIdx * ITEMS_PER_PAGE + 1;
                  const isLastPage = pageIdx === totalPages - 1;

                  return (
                    <div
                      key={pageIdx}
                      className="bg-white text-[#111111] w-full min-h-[297mm] shadow-2xl rounded-sm p-6 sm:p-10 md:p-12 flex flex-col justify-between relative border border-[#F36B14]/25"
                      style={{
                        boxSizing: 'border-box',
                        pageBreakAfter: 'always',
                      }}
                    >
                      {/* Top Header Line */}
                      <div className="absolute top-0 left-0 right-0 h-2 bg-[#F36B14]" />

                      {/* Header Section */}
                      <div>
                        <div className="flex items-start justify-between border-b border-[#F36B14]/20 pb-4 mb-4">
                          <div>
                            <div className="flex items-center gap-2 text-[#C2510A] font-bold text-xs tracking-wider uppercase">
                              <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
                              <span>{election.organization || 'G-VOX ELECTORAL COMMISSION'}</span>
                            </div>
                            <h2 className="text-xl sm:text-2xl font-black text-[#111111] tracking-tight mt-0.5">
                              OFFICIAL VOTERS REGISTER
                            </h2>
                            <p className="text-xs text-[#111111]/75 font-medium mt-0.5">
                              Election: <span className="font-bold text-[#111111]">{election.title}</span> • Arranged in Alphabetical Order
                            </p>
                          </div>

                          <div className="text-right">
                            <div className="inline-block bg-[#FFF1E6] border border-[#F36B14]/30 px-3 py-1 rounded-lg">
                              <span className="text-[10px] uppercase font-bold text-[#C2510A] tracking-wider block">
                                Total Registry
                              </span>
                              <span className="text-base font-black text-[#111111] tabular-nums">
                                {sortedVoters.length} Voters
                              </span>
                            </div>
                            <p className="text-[10px] text-[#111111]/70 font-bold mt-1 tabular-nums">
                              Page {pageIdx + 1} of {totalPages}
                            </p>
                          </div>
                        </div>

                        {/* Notice bar */}
                        <div className="bg-[#FFF1E6]/70 border border-[#F36B14]/20 rounded-lg px-3 py-1.5 mb-4 text-[11px] text-[#111111] font-medium flex items-center justify-between">
                          <span>Certified Electoral Roll — Eligible Voters for General Voting</span>
                          <span className="font-mono tabular-nums text-[10px] text-[#111111] font-bold">
                            Date: {generationDate} {generationTime}
                          </span>
                        </div>

                        {/* Tabulated Voters Table */}
                        <div className="overflow-x-auto border border-[#F36B14]/20 rounded-lg">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="bg-[#F36B14] text-white font-bold text-[11px] uppercase tracking-wider">
                                <th className="py-2.5 px-3 text-center w-12 border-r border-white/25 text-white">S/N</th>
                                <th className="py-2.5 px-3 text-center w-20 border-r border-white/25 text-white">Image</th>
                                <th className="py-2.5 px-4 border-r border-white/25 text-white">Full Name</th>
                                <th className="py-2.5 px-4 border-r border-white/25 text-white">Contact Number</th>
                                <th className="py-2.5 px-4 text-white">Department / Faculty / Ward / Unit</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F36B14]/15">
                              {pageVoters.map((voter, idx) => {
                                const serialNumber = startSerial + idx;
                                const isEven = idx % 2 === 1;

                                return (
                                  <tr
                                    key={voter.id || idx}
                                    className={`transition ${
                                      isEven ? 'bg-[#FFF1E6]/50' : 'bg-white'
                                    } hover:bg-[#FFF1E6]`}
                                  >
                                    <td className="py-2 px-3 text-center font-mono tabular-nums font-bold text-[#111111] border-r border-[#F36B14]/15">
                                      {serialNumber}
                                    </td>
                                    <td className="py-1.5 px-2 text-center border-r border-[#F36B14]/15">
                                      <div className="w-10 h-12 mx-auto rounded overflow-hidden border border-[#F36B14]/20 bg-[#FFF1E6] flex items-center justify-center">
                                        {voter.passportPhoto || voter.photo ? (
                                          <img
                                            src={voter.passportPhoto || voter.photo}
                                            alt={voter.name}
                                            className="w-full h-full object-cover"
                                            referrerPolicy="no-referrer"
                                          />
                                        ) : (
                                          <div className="flex flex-col items-center justify-center text-[#F36B14]">
                                            <User className="w-3.5 h-3.5 text-[#F36B14]" />
                                            <span className="text-[6.5px] font-bold text-[#111111]/70 leading-none mt-0.5">NO PHOTO</span>
                                          </div>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-2 px-4 font-bold text-[#111111] border-r border-[#F36B14]/15 uppercase">
                                      {voter.name}
                                    </td>
                                    <td className="py-2 px-4 text-[#111111] font-mono tabular-nums text-[11px] border-r border-[#F36B14]/15">
                                      {voter.phone || 'N/A'}
                                    </td>
                                    <td className="py-2 px-4 text-[#111111] font-medium">
                                      {voter.department || 'General'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Certification Block on Last Page */}
                      {isLastPage && (
                        <div className="mt-6 pt-4 border-t border-[#F36B14]/20">
                          <div className="bg-[#FFF1E6]/70 border border-[#F36B14]/25 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[#111111]">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 text-[#C2510A] font-bold text-xs uppercase tracking-wide">
                                <CheckCircle2 className="w-4 h-4 text-[#F36B14]" />
                                <span>G-VOX Electoral Commission Certificate of Authenticity</span>
                              </div>
                              <p className="text-[11px] text-[#111111]/80 max-w-xl">
                                I hereby confirm and certify that this register contains the complete and authentic roster of{' '}
                                <strong className="text-[#111111] tabular-nums">{sortedVoters.length}</strong> accredited voters eligible to participate in the{' '}
                                <strong className="text-[#111111]">{election.title}</strong>.
                              </p>
                            </div>
                            <div className="flex flex-col items-center justify-center border-t sm:border-t-0 sm:border-l border-[#F36B14]/25 sm:pl-6 pt-2 sm:pt-0 shrink-0 text-center">
                              <div className="w-32 border-b border-[#111111]/50 mb-1" />
                              <span className="text-[10px] font-bold text-[#111111] uppercase">
                                Electoral Chairman / Secretary
                              </span>
                              <span className="text-[9px] text-[#111111]/70 font-mono tabular-nums font-bold">{generationDate}</span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Footer on Each Page */}
                      <div className="border-t border-[#F36B14]/25 pt-3 mt-6 flex items-center justify-between text-[10px] text-[#111111]/75 font-bold">
                        <span>G-VOX CONFIDENTIAL ELECTORAL DOCUMENT • FOR AUTHORIZED ELECTION USE ONLY</span>
                        <span className="font-bold text-[#111111] tabular-nums">
                          Page {pageIdx + 1} of {totalPages}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </AdminModalFrame>

      {/* Active PIN Slip Modal inside Register */}
      {selectedVoterForPin && (
        <PinSlipCard
          voter={selectedVoterForPin.voter}
          plainPin={selectedVoterForPin.plainPin}
          onClose={() => setSelectedVoterForPin(null)}
        />
      )}
    </>
  );
};
