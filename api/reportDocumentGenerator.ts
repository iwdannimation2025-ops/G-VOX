import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import JSZip from 'jszip';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Header,
  Footer,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  PageNumber,
} from 'docx';
import {
  CertificateTemplateConfig,
  DEFAULT_CERTIFICATE_TEMPLATES,
  ElectionAnalyticsSummary,
  SafeVoterRegisterRow,
  buildSafeCertificateFileSlug,
} from './electionAnalyticsHelper.js';
import { formatWat12hDateTime, formatWatLongDate } from './scheduleUtils.js';

export interface VoterRegisterExportConfig {
  include: boolean;
  filterScope: 'complete' | 'by_department' | 'accredited_only' | 'not_voted' | 'voted';
  filterValue?: string;
  selectedFields: string[];
  rows: SafeVoterRegisterRow[];
}

export interface ReportGenerationOptions {
  reportRecord: any;
  analytics: ElectionAnalyticsSummary;
  positionIdFilter?: string | null;
  includeAppendices?: boolean;
  voterRegister?: VoterRegisterExportConfig;
  organizationLogoUrl?: string;
  verifyBaseUrl?: string;
}

const VOTER_FIELD_LABELS: Record<string, string> = {
  voterId: 'Voter ID',
  fullName: 'Full Name',
  phone: 'Phone',
  email: 'Email',
  department: 'Department / Group',
  constituency: 'Constituency',
  pollingUnit: 'Polling Unit',
  gender: 'Gender',
  accreditationStatus: 'Accreditation',
  votingStatus: 'Voting Status',
  votedAt: 'Voted Timestamp',
};

function formatDateDisplay(raw?: string | null): string {
  if (!raw) return 'Not Specified';
  const formatted = formatWat12hDateTime(raw, { emptyLabel: 'Not Specified' });
  return formatted === 'Not Specified' ? String(raw) : formatted;
}

function formatDateShort(raw?: string | null): string {
  if (!raw) return 'Not Specified';
  const formatted = formatWatLongDate(raw);
  return formatted === 'Not set' ? String(raw) : formatted;
}

function parseDataUrlImage(rawUrl?: string): { dataUrl: string; format: 'PNG' | 'JPEG' } | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('data:image/')) return null;
  if (trimmed.startsWith('data:image/png')) return { dataUrl: trimmed, format: 'PNG' };
  if (trimmed.startsWith('data:image/jpeg') || trimmed.startsWith('data:image/jpg')) {
    return { dataUrl: trimmed, format: 'JPEG' };
  }
  return null;
}

function hexToRgb(hex: string, fallback: [number, number, number] = [243, 107, 20]): [number, number, number] {
  const clean = String(hex || '').replace('#', '').trim();
  if (clean.length === 6 && /^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return fallback;
}

function getClassificationLabel(status?: string): string {
  const s = String(status || 'DRAFT').toUpperCase();
  if (s === 'OFFICIAL') return 'OFFICIAL';
  if (s === 'APPROVED') return 'APPROVED';
  if (s === 'AMENDED') return 'AMENDED';
  if (s === 'AWAITING_VERIFICATION') return 'AWAITING VERIFICATION';
  return 'DRAFT';
}

// ============================================================================
// 1. SERVER-SIDE OFFICIAL ELECTION REPORT PDF GENERATOR
// ============================================================================
export async function generateElectionReportPdfBuffer(opts: ReportGenerationOptions): Promise<Buffer> {
  const { reportRecord, analytics, positionIdFilter, includeAppendices = true, voterRegister, organizationLogoUrl } = opts;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentW = pageW - marginX * 2;
  const classification = getClassificationLabel(reportRecord?.status);
  const reportId = String(reportRecord?.reportReference || reportRecord?.id || 'RPT-OFFICIAL');
  const generatedAt = formatDateDisplay(reportRecord?.createdAt || new Date().toISOString());

  const targetPositions = positionIdFilter
    ? analytics.positions.filter((p) => p.positionId === positionIdFilter)
    : analytics.positions;

  const isSinglePosition = Boolean(positionIdFilter && targetPositions.length === 1);

  const addRunningHeaderFooter = (pageNum: number, totalPages: number) => {
    if (pageNum === 1) return; // Cover page has custom styling
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(17, 17, 17);
    doc.text('G-VOX ELECTRONIC VOTING SYSTEM', marginX, 10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 120, 120);
    doc.text(`${analytics.election.title.slice(0, 45)} | ${classification}`, pageW - marginX, 10, { align: 'right' });
    doc.setDrawColor(243, 107, 20);
    doc.setLineWidth(0.35);
    doc.line(marginX, 12, pageW - marginX, 12);

    doc.setDrawColor(220, 220, 220);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
    doc.setFontSize(8);
    doc.setTextColor(110, 110, 110);
    doc.text(`Report ID: ${reportId} · Ref: ${analytics.election.referenceNumber}`, marginX, pageH - 7.5);
    doc.text(`Page ${pageNum} of ${totalPages}`, pageW - marginX, pageH - 7.5, { align: 'right' });
  };

  // --- SECTION 1: OFFICIAL ELECTION COVER PAGE ---
  doc.setFillColor(17, 17, 17);
  doc.rect(0, 0, pageW, 38, 'F');
  doc.setFillColor(243, 107, 20);
  doc.rect(0, 38, pageW, 3.5, 'F');

  doc.setTextColor(243, 107, 20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('G-VOX', marginX, 17);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.text('OFFICIAL ELECTION REPORTING & VERIFICATION CENTRE', marginX + 26, 17);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(220, 220, 220);
  doc.text('Audited Institutional Electoral Documentation', marginX, 26);

  const logoImg = parseDataUrlImage(organizationLogoUrl || analytics.election.logoUrl);
  if (logoImg) {
    try {
      doc.addImage(logoImg.dataUrl, logoImg.format, pageW - marginX - 24, 7, 24, 24, undefined, 'FAST');
    } catch {
      // Ignore malformed optional image
    }
  }

  // Classification Banner
  const isOfficialLike = classification === 'OFFICIAL' || classification === 'APPROVED';
  doc.setFillColor(isOfficialLike ? 236 : 255, isOfficialLike ? 253 : 241, isOfficialLike ? 245 : 230);
  doc.setDrawColor(isOfficialLike ? 16 : 243, isOfficialLike ? 185 : 107, isOfficialLike ? 129 : 20);
  doc.roundedRect(marginX, 54, contentW, 14, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(isOfficialLike ? 6 : 194, isOfficialLike ? 95 : 81, isOfficialLike ? 70 : 10);
  doc.text(`OFFICIAL REPORT CLASSIFICATION: ${classification} (VERSION v${reportRecord?.version || 1})`, pageW / 2, 62.5, {
    align: 'center',
  });

  // Main Cover Title Block
  doc.setTextColor(17, 17, 17);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  const titleLines = doc.splitTextToSize(
    isSinglePosition
      ? `${analytics.election.title}\nPosition Report: ${targetPositions[0].positionTitle}`
      : analytics.election.title,
    contentW
  );
  doc.text(titleLines, marginX, 86);

  let coverY = 86 + titleLines.length * 9 + 6;
  doc.setFontSize(13);
  doc.setTextColor(243, 107, 20);
  doc.text(analytics.election.organization.toUpperCase(), marginX, coverY);
  coverY += 12;

  autoTable(doc, {
    startY: coverY,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 3.5, textColor: [17, 17, 17], lineColor: [230, 230, 230] },
    headStyles: { fillColor: [243, 107, 20], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 62, fillColor: [255, 248, 243] } },
    head: [['Official Cover Metadata Field', 'Authoritative System Value']],
    body: [
      ['Election Reference Number', analytics.election.referenceNumber],
      ['Organizing Institution', analytics.election.organization],
      ['Election Date Window', `${formatDateDisplay(analytics.election.startDate)} — ${formatDateDisplay(analytics.election.endDate)}`],
      ['Location / Constituency', analytics.election.locationOrConstituency],
      ['Election Status', analytics.election.status.toUpperCase()],
      ['Voting Method', analytics.election.votingMethodLabel],
      ['Report Identification Number', reportId],
      ['Report Version', `Version ${reportRecord?.version || 1}`],
      ['Report Generation Date', generatedAt],
      ['Classification', classification],
    ],
  });

  doc.setFontSize(8.5);
  doc.setTextColor(100, 100, 100);
  doc.text(
    'CONFIDENTIALITY & INTEGRITY NOTICE: Passwords, PINs, voting access codes, scratch card serials, and individual ballot choices are strictly omitted.',
    pageW / 2,
    pageH - 22,
    { align: 'center', maxWidth: contentW }
  );

  // --- SECTION 2: ELECTION INFORMATION ---
  doc.addPage();
  let y = 20;
  const sectionHeading = (num: string, title: string) => {
    if (y > pageH - 42) {
      doc.addPage();
      y = 20;
    }
    doc.setFillColor(255, 241, 230);
    doc.rect(marginX, y, contentW, 8.5, 'F');
    doc.setFillColor(243, 107, 20);
    doc.rect(marginX, y, 2.5, 8.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(17, 17, 17);
    doc.text(`${num}. ${title}`, marginX + 5.5, y + 5.8);
    y += 12;
  };

  sectionHeading('2', 'ELECTION INFORMATION');
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3, textColor: [17, 17, 17], lineColor: [230, 230, 230] },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 58, fillColor: [250, 250, 250] } },
    body: [
      ['Election Name', analytics.election.title],
      ['Description', analytics.election.description || 'Official institutional ballot conducted on G-VOX.'],
      ['Organizing Institution', analytics.election.organization],
      ['Election Category / Type', `${analytics.election.category} · ${analytics.election.electionType}`],
      ['Positions Contested', `${targetPositions.length} (${analytics.statistics.contestedPositionsCount} contested, ${analytics.statistics.unopposedPositionsCount} unopposed)`],
      ['Voting Method', analytics.election.votingMethodLabel],
      ['Open Date & Time', formatDateDisplay(analytics.election.startDate)],
      ['Close Date & Time', formatDateDisplay(analytics.election.endDate)],
      ['Total Eligible Candidates', String(analytics.statistics.approvedCandidatesCount)],
      ['Total Eligible Electorate', `${analytics.statistics.eligibleElectorateDenominator} (${analytics.statistics.denominatorDescription})`],
      ['Authorized Administrator', String(reportRecord?.generatedByName || 'Authorized Administrator')],
    ],
  });
  y = (doc as any).lastAutoTable.finalY + 10;

  // --- SECTION 3: CANDIDATE LIST (GROUPED BY POSITION) ---
  sectionHeading('3', 'CANDIDATE LIST BY POSITION');
  if (targetPositions.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 100, 100);
    doc.text('No active elective positions recorded for this election.', marginX, y);
    y += 8;
  } else {
    for (const pos of targetPositions) {
      if (y > pageH - 40) {
        doc.addPage();
        y = 20;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(194, 81, 10);
      doc.text(`Position: ${pos.positionTitle} (${pos.totalCandidates} Candidate${pos.totalCandidates === 1 ? '' : 's'})`, marginX, y);
      y += 3;

      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        theme: 'striped',
        styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [17, 17, 17] },
        headStyles: { fillColor: [17, 17, 17], textColor: [255, 255, 255], fontStyle: 'bold' },
        head: [['#', 'Candidate ID', 'Full Name', 'Party / Group / Dept', 'Clearance Status']],
        body:
          pos.candidates.length === 0
            ? [['—', '—', 'No approved candidates registered for this position', '—', 'Vacant']]
            : pos.candidates.map((c, idx) => [
                String(idx + 1),
                c.candidateNumber || c.candidateId.slice(0, 10),
                c.fullName,
                c.partyOrAffiliation,
                c.status,
              ]),
      });
      y = (doc as any).lastAutoTable.finalY + 6;
    }
  }

  // --- SECTION 4: VOTERS LIST (APPENDICES / AUTHORIZED REGISTER) ---
  if (includeAppendices && voterRegister?.include) {
    doc.addPage();
    y = 20;
    sectionHeading('4', 'AUTHORIZED VOTERS REGISTER');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(80, 80, 80);
    doc.text(
      `Filter Applied: ${voterRegister.filterScope.replace(/_/g, ' ').toUpperCase()}${voterRegister.filterValue ? ` (${voterRegister.filterValue})` : ''} · Records Exported: ${voterRegister.rows.length} · Sensitive PINs, voting access codes & ballot choices strictly excluded.`,
      marginX,
      y,
      { maxWidth: contentW }
    );
    y += 8;

    const validFields = (voterRegister.selectedFields || []).filter((f) => VOTER_FIELD_LABELS[f]);
    const fieldsToUse = validFields.length > 0 ? validFields : ['voterId', 'fullName', 'department', 'accreditationStatus', 'votingStatus'];

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2.2, textColor: [17, 17, 17] },
      headStyles: { fillColor: [243, 107, 20], textColor: [255, 255, 255], fontStyle: 'bold' },
      head: [['S/N', ...fieldsToUse.map((f) => VOTER_FIELD_LABELS[f])]],
      body:
        voterRegister.rows.length === 0
          ? [['—', ...fieldsToUse.map((_, i) => (i === 0 ? 'No matching voter records found' : '—'))]]
          : voterRegister.rows.map((r, idx) => [
              String(idx + 1),
              ...fieldsToUse.map((f) =>
                f === 'votedAt'
                  ? (r as any).votedAt
                    ? formatWat12hDateTime((r as any).votedAt, { shortMonth: true, emptyLabel: '—' })
                    : '—'
                  : String((r as any)[f] ?? '—')
              ),
            ]),
    });
    y = (doc as any).lastAutoTable.finalY + 10;
  } else {
    sectionHeading('4', 'VOTERS REGISTER SUMMARY');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(60, 60, 60);
    doc.text(
      analytics.election.isScratchCardElection
        ? `This election operates under "${analytics.election.votingMethodLabel}". Eligible participation is tracked via authorized scratch card credentials rather than a traditional voter directory (${analytics.statistics.scratchCardBreakdown.cardsApprovedActivated} activated voting cards).`
        : `Registered voter directory appendix omitted in this summary export (${analytics.statistics.totalRegisteredVoters} registered voters; ${analytics.statistics.accreditedVoters} accredited). Use "Include Voters Register Appendix" when full register documentation is required.`,
      marginX,
      y,
      { maxWidth: contentW }
    );
    y += 14;
  }

  // --- SECTION 5: ELECTION STATISTICS ---
  if (y > pageH - 90) {
    doc.addPage();
    y = 20;
  }
  sectionHeading('5', 'ELECTION STATISTICS & TURNOUT DENOMINATOR');
  const statsRows: string[][] = [
    ['Turnout Calculation Formula', analytics.statistics.turnoutFormula],
    ['Eligible Electorate Denominator', `${analytics.statistics.eligibleElectorateDenominator} — ${analytics.statistics.denominatorDescription}`],
    ['Total Successfully Recorded Ballots', String(analytics.statistics.totalRecordedBallots)],
    ['Official Voter Turnout (%)', `${analytics.statistics.turnoutPercentage.toFixed(2)}%`],
    ['Total Position Ballots Tallied', String(analytics.statistics.totalPositionVotesCast)],
  ];
  if (!analytics.election.isScratchCardElection) {
    statsRows.push(
      ['Total Registered Voters', String(analytics.statistics.totalRegisteredVoters)],
      ['Accredited / Active Voters', String(analytics.statistics.accreditedVoters)],
      ['Disabled Voters (Excluded from Eligible Roll)', String(analytics.statistics.disabledVoters)],
      ['Voters Marked Voted', String(analytics.statistics.votersWhoVoted)],
      ['Registered Voters Not Yet Voted', String(analytics.statistics.votersNotVoted)]
    );
  } else {
    const sc = analytics.statistics.scratchCardBreakdown;
    statsRows.push(
      ['Scratch Cards Generated (Total Inventory)', String(sc.cardsGenerated)],
      ['Scratch Cards Allocated to Team Leads / Batches', String(sc.cardsAllocated)],
      ['Scratch Cards Approved & Activated (Unused + Used)', String(sc.cardsApprovedActivated)],
      ['Scratch Cards Used (Ballots Cast)', String(sc.cardsUsed)],
      ['Scratch Cards Unused (Active Remaining)', String(sc.cardsUnused)],
      ['Scratch Cards Pending Approval', String(sc.cardsPendingApproval)],
      ['Scratch Cards Revoked (Invalidated)', String(sc.cardsRevoked)]
    );
  }

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: { fontSize: 8.8, cellPadding: 2.8, textColor: [17, 17, 17] },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 74, fillColor: [255, 248, 243] } },
    headStyles: { fillColor: [17, 17, 17], textColor: [255, 255, 255] },
    head: [['Statistical Metric', 'Verified Figure / Rule']],
    body: statsRows,
  });
  y = (doc as any).lastAutoTable.finalY + 10;

  // --- SECTION 6: CANDIDATE RESULTS BY POSITION ---
  doc.addPage();
  y = 20;
  sectionHeading('6', 'CANDIDATE RESULTS BY POSITION');

  for (const pos of targetPositions) {
    if (y > pageH - 55) {
      doc.addPage();
      y = 20;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(17, 17, 17);
    doc.text(`${pos.positionTitle}`, marginX, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(194, 81, 10);
    doc.text(`Total Position Votes: ${pos.totalVotesCast} · Status: ${pos.status.replace(/_/g, ' ')}`, pageW - marginX, y, {
      align: 'right',
    });
    y += 3.5;

    if (pos.isTie) {
      doc.setFillColor(254, 243, 199);
      doc.setDrawColor(217, 119, 6);
      doc.roundedRect(marginX, y, contentW, 8, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(146, 64, 14);
      doc.text(
        `TIE DETECTED: ${pos.tiedCandidateNames.join(' & ')} are tied. No winner is automatically declared without official tie-breaker resolution.`,
        marginX + 3,
        y + 5.2,
        { maxWidth: contentW - 6 }
      );
      y += 10.5;
    }

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 2.6, textColor: [17, 17, 17] },
      headStyles: { fillColor: [243, 107, 20], textColor: [255, 255, 255], fontStyle: 'bold' },
      head: [['Rank', 'Candidate Name', 'Party / Affiliation', 'Votes', '% Valid Votes', 'Outcome Status']],
      body:
        pos.candidates.length === 0
          ? [['—', 'No candidates standing for this office', '—', '0', '0.0%', 'Vacant']]
          : pos.candidates.map((c) => [
              `#${c.rank}`,
              c.fullName,
              c.partyOrAffiliation,
              String(c.votesCount),
              `${c.percentageOfValidVotes.toFixed(1)}%`,
              c.outcomeLabel,
            ]),
    });
    y = (doc as any).lastAutoTable.finalY + 8;
  }

  // --- SECTION 7: ELECTION SUMMARY ---
  if (y > pageH - 80) {
    doc.addPage();
    y = 20;
  }
  sectionHeading('7', 'EXECUTIVE ELECTION SUMMARY');
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'striped',
    styles: { fontSize: 8.8, cellPadding: 2.8, textColor: [17, 17, 17] },
    headStyles: { fillColor: [17, 17, 17], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['Position', 'Total Votes', 'Declared Outcome / Winner(s)']],
    body:
      targetPositions.length === 0
        ? [['No positions configured', '0', 'N/A']]
        : targetPositions.map((p) => [
            p.positionTitle,
            String(p.totalVotesCast),
            p.isTie
              ? `TIE: ${p.tiedCandidateNames.join(' / ')} (Pending Resolution)`
              : p.winnerCandidateName
              ? `${p.winnerCandidateName}${p.isUnopposed ? ' (Elected Unopposed)' : ''}`
              : 'No Winner Declared (0 Votes / Vacant)',
          ]),
  });
  y = (doc as any).lastAutoTable.finalY + 8;

  if (reportRecord?.notes || reportRecord?.amendmentReason) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(17, 17, 17);
    doc.text('Administrative Observations & Notes:', marginX, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.text(
      String(reportRecord?.amendmentReason ? `Amendment Note: ${reportRecord.amendmentReason}. ` : '') +
        String(reportRecord?.notes || 'All election returns computed directly from verified system tallies.'),
      marginX,
      y,
      { maxWidth: contentW }
    );
    y += 12;
  }

  // --- SECTION 8: ADMINISTRATIVE CERTIFICATION ---
  if (y > pageH - 72) {
    doc.addPage();
    y = 20;
  }
  sectionHeading('8', 'ADMINISTRATIVE CERTIFICATION');

  const isCertified = classification === 'APPROVED' || classification === 'OFFICIAL' || classification === 'AMENDED';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(17, 17, 17);
  const certDecl = isCertified
    ? `We hereby certify that the election records, participation figures, and candidate results compiled in this ${classification} document accurately reflect the verified digital ballot records of "${analytics.election.title}".`
    : `UNVERIFIED NOTICE: This document is currently classified as "${classification}". It has NOT been officially certified and must NOT be treated as final official returns until approved by an authorized Administrator.`;
  doc.text(certDecl, marginX, y, { maxWidth: contentW });
  y += 16;

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: { fontSize: 8.8, cellPadding: 4, textColor: [17, 17, 17] },
    headStyles: { fillColor: [255, 241, 230], textColor: [194, 81, 10], fontStyle: 'bold' },
    head: [['Electoral Returning Officer', 'Approving Super Administrator', 'Official Stamp / Seal']],
    body: [
      [
        `Name: ${String(reportRecord?.returningOfficerName || reportRecord?.generatedByName || '_______________________')}\nTitle: Chief Returning Officer\nSignature: ____________________\nDate: ${isCertified ? formatDateShort(reportRecord?.approvedAt || reportRecord?.updatedAt) : 'Pending'}`,
        `Name: ${String(reportRecord?.approvedByName || (isCertified ? 'Authorized Approver' : 'Pending Approval'))}\nTitle: ${String(reportRecord?.approvedByRole || 'Electoral Administrator')}\nSignature: ____________________\nVerification ID: ${reportId}`,
        `Status: ${classification}\n\n[ OFFICIAL G-VOX SEAL ]\n\nRef: ${analytics.election.referenceNumber}`,
      ],
    ],
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    addRunningHeaderFooter(p, totalPages);
  }

  return Buffer.from(doc.output('arraybuffer'));
}

// ============================================================================
// 2. SERVER-SIDE EDITABLE MICROSOFT WORD (.DOCX) GENERATOR
// ============================================================================
function makeCell(text: string, opts: { bold?: boolean; fill?: string; color?: string; widthPct?: number } = {}): TableCell {
  return new TableCell({
    width: opts.widthPct ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
    shading: opts.fill ? { type: ShadingType.SOLID, color: opts.fill } : undefined,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [
      new Paragraph({
        children: [
          new TextRun({
            text: text || '—',
            bold: Boolean(opts.bold),
            color: opts.color || '111111',
            size: 19,
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });
}

function makeDocxTable(headers: string[], rows: string[][], headerFill = 'F36B14'): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
      left: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
      right: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
    },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((h) => makeCell(h, { bold: true, fill: headerFill, color: 'FFFFFF' })),
      }),
      ...rows.map((r, rIdx) =>
        new TableRow({
          children: r.map((cell) =>
            makeCell(cell, { fill: rIdx % 2 === 1 ? 'FFF8F3' : 'FFFFFF', color: '111111' })
          ),
        })
      ),
    ],
  });
}

export async function generateElectionReportDocxBuffer(opts: ReportGenerationOptions): Promise<Buffer> {
  const { reportRecord, analytics, positionIdFilter, includeAppendices = true, voterRegister } = opts;
  const classification = getClassificationLabel(reportRecord?.status);
  const reportId = String(reportRecord?.reportReference || reportRecord?.id || 'RPT-OFFICIAL');
  const generatedAt = formatDateDisplay(reportRecord?.createdAt || new Date().toISOString());
  const targetPositions = positionIdFilter
    ? analytics.positions.filter((p) => p.positionId === positionIdFilter)
    : analytics.positions;

  const isCertified = classification === 'APPROVED' || classification === 'OFFICIAL' || classification === 'AMENDED';

  const sectionHeading = (title: string) =>
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 260, after: 120 },
      border: { bottom: { color: 'F36B14', space: 4, style: BorderStyle.SINGLE, size: 8 } },
      children: [new TextRun({ text: title, bold: true, color: '111111', size: 26, font: 'Calibri' })],
    });

  const children: any[] = [
    // Section 1: Cover Page
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 240, after: 80 },
      children: [new TextRun({ text: 'G-VOX ELECTRONIC VOTING PLATFORM', bold: true, color: 'F36B14', size: 32, font: 'Calibri' })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [new TextRun({ text: `OFFICIAL ELECTION REPORT · ${classification} (Version ${reportRecord?.version || 1})`, bold: true, color: 'C2510A', size: 22, font: 'Calibri' })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [new TextRun({ text: analytics.election.title, bold: true, color: '111111', size: 36, font: 'Calibri' })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 280 },
      children: [new TextRun({ text: analytics.election.organization, bold: true, color: '4B5563', size: 24, font: 'Calibri' })],
    }),
    makeDocxTable(
      ['Official Cover Field', 'Value'],
      [
        ['Election Reference Number', analytics.election.referenceNumber],
        ['Election Date Window', `${formatDateDisplay(analytics.election.startDate)} — ${formatDateDisplay(analytics.election.endDate)}`],
        ['Constituency / Location', analytics.election.locationOrConstituency],
        ['Election Status', analytics.election.status.toUpperCase()],
        ['Voting Method', analytics.election.votingMethodLabel],
        ['Report Identification Number', reportId],
        ['Report Generation Date', generatedAt],
        ['Official Classification', classification],
      ]
    ),
    new Paragraph({ children: [new PageBreak()] }),

    // Section 2: Election Information
    sectionHeading('2. Election Information'),
    makeDocxTable(
      ['Parameter', 'Electoral Record'],
      [
        ['Election Name', analytics.election.title],
        ['Description', analytics.election.description || 'Official G-VOX Election'],
        ['Organizing Institution', analytics.election.organization],
        ['Election Category', `${analytics.election.category} (${analytics.election.electionType})`],
        ['Positions Contested', String(targetPositions.length)],
        ['Open & Close Schedule', `${formatDateDisplay(analytics.election.startDate)} to ${formatDateDisplay(analytics.election.endDate)}`],
        ['Total Candidates', String(analytics.statistics.approvedCandidatesCount)],
        ['Eligible Electorate', `${analytics.statistics.eligibleElectorateDenominator} — ${analytics.statistics.denominatorDescription}`],
        ['Authorized Administrator', String(reportRecord?.generatedByName || 'Authorized Administrator')],
      ],
      '111111'
    ),

    // Section 3: Candidate List
    sectionHeading('3. Candidate List by Position'),
  ];

  for (const pos of targetPositions) {
    children.push(
      new Paragraph({
        spacing: { before: 140, after: 60 },
        children: [new TextRun({ text: `${pos.positionTitle} (${pos.totalCandidates} Candidates)`, bold: true, color: 'C2510A', size: 22, font: 'Calibri' })],
      }),
      makeDocxTable(
        ['#', 'Candidate ID', 'Full Name', 'Party / Group / Dept', 'Status'],
        pos.candidates.length === 0
          ? [['—', '—', 'No candidates registered', '—', 'Vacant']]
          : pos.candidates.map((c, i) => [String(i + 1), c.candidateNumber || c.candidateId, c.fullName, c.partyOrAffiliation, c.status]),
        '111111'
      )
    );
  }

  // Section 4: Voters List (if included)
  sectionHeading('4. Voters Register');
  if (includeAppendices && voterRegister?.include) {
    const validFields = (voterRegister.selectedFields || []).filter((f) => VOTER_FIELD_LABELS[f]);
    const fieldsToUse = validFields.length > 0 ? validFields : ['voterId', 'fullName', 'department', 'accreditationStatus', 'votingStatus'];
    children.push(
      new Paragraph({
        spacing: { after: 100 },
        children: [
          new TextRun({
            text: `Filter: ${voterRegister.filterScope.replace(/_/g, ' ').toUpperCase()} · Total Records: ${voterRegister.rows.length}. Sensitive PINs, voting access codes, scratch card codes, and ballot selections are strictly excluded.`,
            italics: true,
            size: 19,
            color: '4B5563',
          }),
        ],
      }),
      makeDocxTable(
        ['S/N', ...fieldsToUse.map((f) => VOTER_FIELD_LABELS[f])],
        voterRegister.rows.length === 0
          ? [['—', ...fieldsToUse.map((_, i) => (i === 0 ? 'No matching voters' : '—'))]]
          : voterRegister.rows.map((r, i) => [
              String(i + 1),
              ...fieldsToUse.map((f) =>
                f === 'votedAt'
                  ? (r as any).votedAt
                    ? formatWat12hDateTime((r as any).votedAt, { shortMonth: true, emptyLabel: '—' })
                    : '—'
                  : String((r as any)[f] ?? '—')
              ),
            ])
      )
    );
  } else {
    children.push(
      new Paragraph({
        spacing: { after: 100 },
        children: [
          new TextRun({
            text: analytics.election.isScratchCardElection
              ? `Scratch card voting election: ${analytics.statistics.scratchCardBreakdown.cardsApprovedActivated} activated scratch cards represent the eligible electorate.`
              : `Voters list appendix not included (${analytics.statistics.totalRegisteredVoters} registered voters on file).`,
            size: 20,
          }),
        ],
      })
    );
  }

  // Section 5: Election Statistics
  sectionHeading('5. Election Statistics & Turnout Denominator');
  const statsRows: string[][] = [
    ['Turnout Formula', analytics.statistics.turnoutFormula],
    ['Eligible Electorate Denominator', `${analytics.statistics.eligibleElectorateDenominator} (${analytics.statistics.denominatorDescription})`],
    ['Total Successfully Recorded Ballots', String(analytics.statistics.totalRecordedBallots)],
    ['Official Turnout Percentage', `${analytics.statistics.turnoutPercentage.toFixed(2)}%`],
    ['Total Valid Position Votes Cast', String(analytics.statistics.totalPositionVotesCast)],
  ];
  if (analytics.election.isScratchCardElection) {
    const sc = analytics.statistics.scratchCardBreakdown;
    statsRows.push(
      ['Scratch Cards Generated', String(sc.cardsGenerated)],
      ['Scratch Cards Allocated', String(sc.cardsAllocated)],
      ['Scratch Cards Approved / Activated', String(sc.cardsApprovedActivated)],
      ['Scratch Cards Used', String(sc.cardsUsed)],
      ['Scratch Cards Unused', String(sc.cardsUnused)],
      ['Scratch Cards Revoked', String(sc.cardsRevoked)]
    );
  } else {
    statsRows.push(
      ['Registered Voters', String(analytics.statistics.totalRegisteredVoters)],
      ['Accredited Voters', String(analytics.statistics.accreditedVoters)],
      ['Voters Who Voted', String(analytics.statistics.votersWhoVoted)],
      ['Voters Not Voted', String(analytics.statistics.votersNotVoted)]
    );
  }
  children.push(makeDocxTable(['Metric', 'Value'], statsRows, '111111'));

  // Section 6: Candidate Results by Position
  sectionHeading('6. Candidate Results by Position');
  for (const pos of targetPositions) {
    children.push(
      new Paragraph({
        spacing: { before: 140, after: 60 },
        children: [
          new TextRun({
            text: `${pos.positionTitle} — Total Votes: ${pos.totalVotesCast}${pos.isTie ? ' [TIE DETECTED]' : ''}`,
            bold: true,
            color: '111111',
            size: 22,
          }),
        ],
      }),
      makeDocxTable(
        ['Rank', 'Candidate Name', 'Party / Group', 'Votes', '% Valid Votes', 'Status'],
        pos.candidates.length === 0
          ? [['—', 'No candidates', '—', '0', '0.0%', 'Vacant']]
          : pos.candidates.map((c) => [
              `#${c.rank}`,
              c.fullName,
              c.partyOrAffiliation,
              String(c.votesCount),
              `${c.percentageOfValidVotes.toFixed(1)}%`,
              c.outcomeLabel,
            ])
      )
    );
  }

  // Section 7: Election Summary
  sectionHeading('7. Election Summary');
  children.push(
    makeDocxTable(
      ['Position', 'Total Votes', 'Outcome / Official Return'],
      targetPositions.map((p) => [
        p.positionTitle,
        String(p.totalVotesCast),
        p.isTie
          ? `TIE: ${p.tiedCandidateNames.join(' / ')} (No automatic winner)`
          : p.winnerCandidateName
          ? `${p.winnerCandidateName}${p.isUnopposed ? ' (Unopposed)' : ''}`
          : 'No Winner Declared',
      ]),
      '111111'
    )
  );

  // Section 8: Administrative Certification
  sectionHeading('8. Administrative Certification');
  children.push(
    new Paragraph({
      spacing: { after: 140 },
      children: [
        new TextRun({
          text: isCertified
            ? `This ${classification} report is certified accurate against verified ballot records for "${analytics.election.title}".`
            : `UNVERIFIED NOTICE: Status is ${classification}. This report has not yet been officially certified.`,
          bold: !isCertified,
          size: 20,
        }),
      ],
    }),
    makeDocxTable(
      ['Election Officer', 'Approving Administrator', 'Certification Seal & Verification'],
      [
        [
          `${String(reportRecord?.returningOfficerName || reportRecord?.generatedByName || 'Chief Returning Officer')}\nSignature: __________________`,
          `${String(reportRecord?.approvedByName || (isCertified ? 'Authorized Admin' : 'Pending Approval'))}\nSignature: __________________`,
          `Classification: ${classification}\nReport ID: ${reportId}\nDate: ${isCertified ? formatDateShort(reportRecord?.approvedAt || reportRecord?.updatedAt) : 'Pending'}`,
        ],
      ],
      'F36B14'
    )
  );

  const wordDoc = new Document({
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `G-VOX Official Report · ${analytics.election.title} · ${classification}`,
                    size: 16,
                    color: '6B7280',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: `Report ID: ${reportId} · Page `, size: 16, color: '6B7280' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '6B7280' }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(wordDoc));
}

// ============================================================================
// 3. SERVER-SIDE CERTIFICATE PDF & BULK PDF / ZIP GENERATORS
// ============================================================================
async function renderCertificateIntoDoc(
  doc: jsPDF,
  cert: any,
  template: CertificateTemplateConfig,
  verifyBaseUrl: string
) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const isLandscape = pageW > pageH;
  const accentRgb = hexToRgb(template.accentColor, [243, 107, 20]);
  const darkRgb = hexToRgb(template.secondaryColor, [17, 17, 17]);
  const isRoyal = template.styleKey === 'royal_achievement';
  const isClassic = template.styleKey === 'classic_institutional';
  const isModern = template.styleKey === 'modern_professional';
  const isWinner = String(cert.category).toUpperCase() === 'WINNER';

  // Background tint
  if (isRoyal || isClassic) {
    doc.setFillColor(255, 252, 245);
    doc.rect(0, 0, pageW, pageH, 'F');
  } else {
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageW, pageH, 'F');
  }

  // Modern architectural sidebar strip OR Institutional framing border
  if (isModern) {
    doc.setFillColor(...darkRgb);
    doc.rect(0, 0, isLandscape ? 22 : 14, pageH, 'F');
    doc.setFillColor(...accentRgb);
    doc.rect(isLandscape ? 22 : 14, 0, 2.5, pageH, 'F');
  }

  // Outer & Inner Borders
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(isClassic ? 1.4 : 1.0);
  doc.rect(8, 8, pageW - 16, pageH - 16);
  doc.setDrawColor(...darkRgb);
  doc.setLineWidth(0.35);
  doc.rect(11, 11, pageW - 22, pageH - 22);

  // Corner accents for G-VOX Signature / Royal
  if (!isModern) {
    doc.setFillColor(...accentRgb);
    doc.triangle(8, 8, 22, 8, 8, 22, 'F');
    doc.triangle(pageW - 8, 8, pageW - 22, 8, pageW - 8, 22, 'F');
    doc.triangle(8, pageH - 8, 22, pageH - 8, 8, pageH - 22, 'F');
    doc.triangle(pageW - 8, pageH - 8, pageW - 22, pageH - 8, pageW - 8, pageH - 22, 'F');
  }

  const centerX = isModern ? (isLandscape ? pageW / 2 + 8 : pageW / 2 + 4) : pageW / 2;

  // Header Brand & Organization Logo
  let topY = 23;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...accentRgb);
  doc.text('G-VOX ELECTORAL AUTHORITY', centerX, topY, { align: 'center' });

  const orgImg = parseDataUrlImage(cert.organizationLogoUrl || template.organizationLogoUrl);
  if (orgImg) {
    try {
      doc.addImage(orgImg.dataUrl, orgImg.format, isModern ? 29 : 17, 15, 18, 18, undefined, 'FAST');
    } catch {
      // ignore invalid data uri
    }
  }

  topY += 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...darkRgb);
  doc.text(String(cert.organization || 'G-VOX Electoral Commission').toUpperCase(), centerX, topY, {
    align: 'center',
  });

  // Main Certificate Heading
  topY += 14;
  doc.setFont(isClassic || isRoyal ? 'times' : 'helvetica', 'bold');
  doc.setFontSize(isLandscape ? 25 : 21);
  doc.setTextColor(...darkRgb);
  const heading = isWinner
    ? template.headingWinner || 'CERTIFICATE OF ELECTION VICTORY'
    : template.headingParticipation || 'CERTIFICATE OF PARTICIPATION';
  doc.text(heading, centerX, topY, { align: 'center' });

  topY += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...accentRgb);
  doc.text(String(template.subheadingText || 'Official Verifiable Credential').toUpperCase(), centerX, topY, {
    align: 'center',
  });

  // Divider Rule
  topY += 5;
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.7);
  doc.line(centerX - 42, topY, centerX + 42, topY);

  topY += 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(80, 80, 80);
  doc.text(isWinner ? 'THIS CERTIFICATE IS OFFICIALLY AWARDED TO' : 'THIS IS TO CERTIFY THAT', centerX, topY, {
    align: 'center',
  });

  // Candidate Photo on Winner Certificate if enabled & valid
  let recipientBlockY = topY + 11;
  const winnerPhoto = isWinner && template.showCandidatePhotoOnWinner ? parseDataUrlImage(cert.candidatePhotoUrl) : null;
  if (winnerPhoto) {
    try {
      doc.addImage(winnerPhoto.dataUrl, winnerPhoto.format, pageW - 44, topY + 2, 24, 28, undefined, 'FAST');
      doc.setDrawColor(...accentRgb);
      doc.setLineWidth(0.5);
      doc.rect(pageW - 44, topY + 2, 24, 28);
    } catch {
      // ignore invalid photo
    }
  }

  // Recipient Name
  doc.setFont(isClassic || isRoyal ? 'times' : 'helvetica', 'bold');
  doc.setFontSize(isLandscape ? 24 : 20);
  doc.setTextColor(...darkRgb);
  doc.text(String(cert.recipientName || 'Recipient'), centerX, recipientBlockY, { align: 'center' });

  recipientBlockY += 3;
  doc.setDrawColor(210, 210, 210);
  doc.setLineWidth(0.3);
  doc.line(centerX - 58, recipientBlockY, centerX + 58, recipientBlockY);

  recipientBlockY += 9;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(55, 55, 55);
  const bodyCopy = isWinner
    ? String(cert.description || template.bodyTextWinner)
    : String(cert.description || template.bodyTextParticipation);
  const maxBodyW = isLandscape ? 190 : 145;
  const bodyLines = doc.splitTextToSize(bodyCopy, maxBodyW);
  doc.text(bodyLines, centerX, recipientBlockY, { align: 'center' });
  recipientBlockY += bodyLines.length * 5.2 + 5;

  // Position Won / Election Name Highlight Box
  doc.setFillColor(255, 241, 230);
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.4);
  const boxW = isLandscape ? 168 : 140;
  const boxH = isWinner ? 20 : 14;
  doc.roundedRect(centerX - boxW / 2, recipientBlockY, boxW, boxH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...darkRgb);
  if (isWinner) {
    doc.text(`OFFICE ELECTED: ${String(cert.positionTitle || 'Elective Position').toUpperCase()}`, centerX, recipientBlockY + 7.2, {
      align: 'center',
    });
    doc.setFontSize(9.5);
    doc.setTextColor(194, 81, 10);
    const voteSuffix =
      template.showVoteTotalsOnWinner && typeof cert.votesCount === 'number'
        ? ` · ${cert.votesCount} Valid Votes (${Number(cert.votePercentage || 0).toFixed(1)}%)`
        : '';
    doc.text(`${String(cert.electionTitle || '')}${voteSuffix}`, centerX, recipientBlockY + 14.2, {
      align: 'center',
    });
  } else {
    doc.text(String(cert.electionTitle || 'Official Election'), centerX, recipientBlockY + 8.8, {
      align: 'center',
    });
  }

  // Bottom Row: Signatory 1, Seal / QR Code, Signatory 2
  const bottomY = pageH - 42;
  const leftSigX = isModern ? 56 : 44;
  const rightSigX = pageW - 44;

  // Signatures images if available
  const sig1Img = parseDataUrlImage(cert.signature1Url || template.signature1Url);
  if (sig1Img) {
    try {
      doc.addImage(sig1Img.dataUrl, sig1Img.format, leftSigX - 16, bottomY - 12, 32, 11, undefined, 'FAST');
    } catch {}
  }
  const sig2Img = parseDataUrlImage(cert.signature2Url || template.signature2Url);
  if (sig2Img) {
    try {
      doc.addImage(sig2Img.dataUrl, sig2Img.format, rightSigX - 16, bottomY - 12, 32, 11, undefined, 'FAST');
    } catch {}
  }

  doc.setDrawColor(...darkRgb);
  doc.setLineWidth(0.35);
  doc.line(leftSigX - 24, bottomY, leftSigX + 24, bottomY);
  doc.line(rightSigX - 24, bottomY, rightSigX + 24, bottomY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...darkRgb);
  doc.text(String(cert.signatory1Name || template.signatory1Name || 'Chief Returning Officer'), leftSigX, bottomY + 4.5, {
    align: 'center',
  });
  doc.text(String(cert.signatory2Name || template.signatory2Name || 'Electoral Administrator'), rightSigX, bottomY + 4.5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 100, 100);
  doc.text(String(cert.signatory1Title || template.signatory1Title || 'Returning Officer'), leftSigX, bottomY + 8.5, {
    align: 'center',
  });
  doc.text(String(cert.signatory2Title || template.signatory2Title || 'Approving Official'), rightSigX, bottomY + 8.5, {
    align: 'center',
  });

  // Official Seal or Vector Emblem + QR Code in center bottom
  const sealImg = parseDataUrlImage(cert.officialSealUrl || template.officialSealUrl);
  if (sealImg) {
    try {
      doc.addImage(sealImg.dataUrl, sealImg.format, centerX - 28, bottomY - 11, 20, 20, undefined, 'FAST');
    } catch {}
  } else {
    doc.setDrawColor(...accentRgb);
    doc.setLineWidth(0.6);
    doc.circle(centerX - 18, bottomY - 1, 8.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...accentRgb);
    doc.text('G-VOX', centerX - 18, bottomY - 2, { align: 'center' });
    doc.text('VERIFIED', centerX - 18, bottomY + 1.5, { align: 'center' });
  }

  // Scannable QR Code pointing to public verification route
  const verifyUrl = `${verifyBaseUrl.replace(/\/+$/, '')}/?verify-cert=${encodeURIComponent(String(cert.certificateId))}`;
  try {
    const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
      width: 140,
      margin: 1,
      color: { dark: '#111111', light: '#FFFFFF' },
    });
    doc.addImage(qrDataUrl, 'PNG', centerX + 4, bottomY - 12, 21, 21, undefined, 'FAST');
  } catch {
    // Fallback text if QR generation failed
  }

  // Revocation watermark if revoked
  if (String(cert.verificationStatus).toUpperCase() === 'REVOKED') {
    doc.setTextColor(220, 38, 38);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(34);
    doc.text('REVOKED', centerX, pageH / 2, { align: 'center', angle: 25 });
  }

  // Metadata Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(95, 95, 95);
  doc.text(
    `Certificate ID: ${cert.certificateId}  ·  Issued: ${formatDateShort(cert.issueDate)}  ·  Election Date: ${formatDateShort(cert.electionDate)}  ·  Status: ${cert.verificationStatus || 'VALID'}`,
    centerX,
    pageH - 14.5,
    { align: 'center' }
  );
}

export async function generateCertificatePdfBuffer(
  cert: any,
  template?: CertificateTemplateConfig,
  verifyBaseUrl = 'https://gvox.org'
): Promise<Buffer> {
  const tpl = template || DEFAULT_CERTIFICATE_TEMPLATES[0];
  const orientation = (cert.orientation || tpl.orientation || 'landscape') === 'portrait' ? 'portrait' : 'landscape';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  await renderCertificateIntoDoc(doc, cert, tpl, verifyBaseUrl);
  return Buffer.from(doc.output('arraybuffer'));
}

export async function generateBulkCertificatesPdfBuffer(
  certs: any[],
  templatesMap: Map<string, CertificateTemplateConfig>,
  verifyBaseUrl = 'https://gvox.org'
): Promise<Buffer> {
  const first = certs[0];
  const firstTpl = (first && templatesMap.get(first.templateId)) || DEFAULT_CERTIFICATE_TEMPLATES[0];
  const firstOrient = (first?.orientation || firstTpl.orientation || 'landscape') === 'portrait' ? 'portrait' : 'landscape';
  const doc = new jsPDF({ orientation: firstOrient, unit: 'mm', format: 'a4' });

  for (let i = 0; i < certs.length; i++) {
    const cert = certs[i];
    const tpl = templatesMap.get(cert.templateId) || DEFAULT_CERTIFICATE_TEMPLATES[0];
    const orient = (cert.orientation || tpl.orientation || 'landscape') === 'portrait' ? 'portrait' : 'landscape';
    if (i > 0) {
      doc.addPage('a4', orient);
    }
    await renderCertificateIntoDoc(doc, cert, tpl, verifyBaseUrl);
  }

  return Buffer.from(doc.output('arraybuffer'));
}

export async function generateBulkCertificatesZipBuffer(
  certs: any[],
  templatesMap: Map<string, CertificateTemplateConfig>,
  verifyBaseUrl = 'https://gvox.org'
): Promise<Buffer> {
  const zip = new JSZip();
  const usedNames = new Map<string, number>();

  for (const cert of certs) {
    const tpl = templatesMap.get(cert.templateId) || DEFAULT_CERTIFICATE_TEMPLATES[0];
    const pdfBuf = await generateCertificatePdfBuffer(cert, tpl, verifyBaseUrl);
    const baseSlug = buildSafeCertificateFileSlug(cert.category, cert.recipientName);
    const count = (usedNames.get(baseSlug) || 0) + 1;
    usedNames.set(baseSlug, count);
    const filename = count > 1 ? `${baseSlug}_${cert.certificateId}.pdf` : `${baseSlug}.pdf`;
    zip.file(filename, pdfBuf);
  }

  const manifest = certs.map((c) => ({
    certificateId: c.certificateId,
    category: c.category,
    recipientName: c.recipientName,
    positionTitle: c.positionTitle || null,
    electionTitle: c.electionTitle,
    issueDate: c.issueDate,
    verificationStatus: c.verificationStatus,
  }));
  zip.file('certificates_manifest.json', JSON.stringify(manifest, null, 2));

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
