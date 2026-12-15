import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Election, Position, Candidate, Voter, Staff, Vote, CheckoutRecord, AuditLog } from '../types';
import { formatWat12hDateTime, formatWat12hTime, formatWatShortDate } from './watTime';

export interface ElectionPdfExportData {
  election: Election;
  positions: Position[];
  candidates: Candidate[];
  voters: Voter[];
  staffList?: Staff[];
  votes: Vote[];
  checkouts: CheckoutRecord[];
  auditLogs?: AuditLog[];
  databaseTables?: Record<string, any[]>;
  includedTables?: string[];
  excludedTables?: string[];
  exportedBy: string;
}

const EXCLUDED_BACKUP_TABLES = new Set([
  'admins',
  'audit_logs',
  'registration_audit_logs',
  'sms_centre_audit_logs',
]);

const CORE_RENDERED_TABLES = new Set([
  'elections',
  'positions',
  'candidates',
  'voters',
  'votes',
  'checkouts',
  'staff',
]);

const SENSITIVE_PDF_KEYS = new Set([
  'password',
  'passwordHash',
  'pinHash',
  'codeHash',
  'accessCodeHash',
  'apiKey',
  'apiKeyEncrypted',
  'secretKey',
  'webhookSecret',
  'authToken',
]);

function formatTableLabel(tableName: string): string {
  return tableName
    .split('_')
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

function getTableCategory(tableName: string): string {
  if (['elections', 'positions', 'candidates', 'voters', 'votes', 'checkouts', 'staff'].includes(tableName)) {
    return 'Core Electoral';
  }
  if (['hero_banners', 'banner_media', 'candidate_deliveries', 'voter_photo_records'].includes(tableName)) {
    return 'Media & Assets';
  }
  if (
    [
      'registration_settings',
      'electoral_team_leads',
      'team_lead_access_codes',
      'delegate_submissions',
      'community_delegates',
      'delegate_registration_codes',
    ].includes(tableName)
  ) {
    return 'Community Delegates';
  }
  if (tableName.startsWith('sms_') || tableName === 'voter_communication_preferences') {
    return 'SMS Notification Centre';
  }
  return 'System Metadata';
}

function formatCellValue(key: string, val: any): string {
  if (val === null || val === undefined || val === '') return '-';
  if (key === 'dataBase64' || key === 'photo' || key === 'imageData' || key === 'photoUrl') {
    const s = String(val);
    if (s.length > 80 || s.startsWith('data:')) {
      return `[Media Payload • ${Math.max(1, Math.round(s.length / 1024))} KB]`;
    }
    return s;
  }
  if (typeof val === 'boolean') return val ? 'YES' : 'NO';
  if (typeof val === 'object') {
    const json = JSON.stringify(val);
    return json.length > 64 ? `${json.slice(0, 61)}...` : json;
  }
  const str = String(val);
  return str.length > 64 ? `${str.slice(0, 61)}...` : str;
}

export function generateAllElectionInfoPDF(data: ElectionPdfExportData): {
  totalSections: number;
  totalPages: number;
  includedTableCount: number;
} {
  const {
    election,
    positions,
    candidates,
    voters,
    staffList = [],
    votes,
    checkouts,
    databaseTables = {},
    includedTables,
    exportedBy,
  } = data;

  // Build sanitized included table map (strictly excluding Admin & Audit Log tables)
  const sanitizedTableMap: Record<string, any[]> = {};
  const candidateTableNames =
    includedTables && includedTables.length > 0
      ? includedTables
      : Array.from(
          new Set([
            'elections',
            'positions',
            'candidates',
            'voters',
            'votes',
            'checkouts',
            'staff',
            ...Object.keys(databaseTables),
          ])
        );

  for (const tbl of candidateTableNames) {
    if (EXCLUDED_BACKUP_TABLES.has(tbl)) continue;
    const rows = Array.isArray(databaseTables[tbl])
      ? databaseTables[tbl]
      : tbl === 'elections'
      ? election ? [election] : []
      : tbl === 'positions'
      ? positions
      : tbl === 'candidates'
      ? candidates
      : tbl === 'voters'
      ? voters
      : tbl === 'votes'
      ? votes
      : tbl === 'checkouts'
      ? checkouts
      : tbl === 'staff'
      ? staffList
      : [];
    sanitizedTableMap[tbl] = rows;
  }

  const orderedIncludedTables = Object.keys(sanitizedTableMap);
  const extraNonEmptyTables = orderedIncludedTables.filter(
    (tbl) => !CORE_RENDERED_TABLES.has(tbl) && sanitizedTableMap[tbl].length > 0
  );

  // Initialize jsPDF in A4 Portrait mode (210mm x 297mm)
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210
  const pageHeight = doc.internal.pageSize.getHeight(); // 297
  const margin = 12;
  const contentWidth = pageWidth - margin * 2; // 186mm

  const nowIso = new Date().toISOString();
  const formattedDate = formatWatShortDate(nowIso);
  const formattedTime = formatWat12hTime(nowIso);
  const generationTimestamp = `${formattedDate} • ${formattedTime} (WAT)`;

  // Helper to draw standard Header Banner on the top of each page/section
  const drawPageHeader = (sectionTitle: string, sectionNumber: number, totalSections: number) => {
    // Top banner background (#F36B14 - G-VOX Orange)
    doc.setFillColor(243, 107, 20);
    doc.rect(0, 0, pageWidth, 24, 'F');

    // Accent line (#111111 - Black)
    doc.setFillColor(17, 17, 17);
    doc.rect(0, 24, pageWidth, 1.5, 'F');

    // Organization & Election Title
    doc.setTextColor(255, 255, 255); // White
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    const orgTitle = (election.organization || 'G-VOX ELECTORAL COMMISSION').toUpperCase();
    doc.text(orgTitle, margin, 8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 241, 230); // Light Orange
    doc.text(`${(election.title || 'GENERAL ELECTION').toUpperCase()} • G-VOX OFFICIAL ELECTORAL MASTER REPORT`, margin, 13);

    // Section Badge on right of banner
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    const sectionBadge = `SECTION ${sectionNumber} OF ${totalSections}`;
    doc.text(sectionBadge, pageWidth - margin, 9, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(255, 241, 230);
    doc.text(`Generated: ${generationTimestamp}`, pageWidth - margin, 14, { align: 'right' });
    doc.text(`Exported by: ${exportedBy} (Admin & Audit Log tables excluded)`, pageWidth - margin, 19, { align: 'right' });

    // Section Title Box (#FFF1E6 background with #F36B14 border)
    doc.setFillColor(255, 241, 230);
    doc.setDrawColor(243, 107, 20);
    doc.roundedRect(margin, 28, contentWidth, 10, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(17, 17, 17); // Black
    doc.text(sectionTitle.toUpperCase(), margin + 4, 34.5);
  };

  const totalSections = 7 + extraNonEmptyTables.length;

  // =========================================================================
  // 1. SECTION 1 / PAGE 1: ELECTION CONFIGURATION & MASTER METADATA TABLE
  // =========================================================================
  drawPageHeader('Section 1: Election Master Configuration & Schedule', 1, totalSections);

  const votedVotersCount = voters.filter((v) => v && v.hasVoted).length;
  const turnoutPercent = voters.length > 0 ? ((votedVotersCount / voters.length) * 100).toFixed(1) : '0.0';

  const electionConfigRows = [
    ['Election Unique ID', election.id || 'N/A', 'Core system identifier for the active election.'],
    ['Official Election Title', (election.title || 'N/A').toUpperCase(), 'Full formal title of the electoral process.'],
    ['Official Background / Hero Image', election.heroImageUrl || election.imageUrl || '/voting_people_background.jpg', 'Transparent background image displayed on the Official Institutional Electronic Voting portal.'],
    ['Organization / Commission', (election.organization || 'N/A').toUpperCase(), 'Presiding electoral commission or institution.'],
    ['Election Description', election.description || 'Standard official electoral process.', 'Purpose and mandate of the ballot.'],
    ['Election Lifecycle Status', (election.status || 'upcoming').toUpperCase(), 'Active status governing ballot submissions.'],
    ['Polls Opening Date & Time', election.startDate ? formatWat12hDateTime(election.startDate) : 'Not Set', 'Official scheduled time for voting commencement.'],
    ['Polls Closing Date & Time', election.endDate ? formatWat12hDateTime(election.endDate) : 'Not Set', 'Official deadline for final ballot checkout.'],
    ['Registration Schedule Window', election.voterRegistrationStartDate ? `${formatWat12hDateTime(election.voterRegistrationStartDate)} to ${formatWat12hDateTime(election.voterRegistrationEndDate || election.endDate)}` : 'Configured Active', 'Schedule of voter enrollment and voting credential issuance.'],
    ['Voting Submissions Portal', election.status === 'active' ? 'ACTIVE & RECEIVING VOTES' : (election.status || 'STANDBY').toUpperCase(), 'Real-time ballot casting engine.'],
    ['One-Person-One-Vote Enforcement', election.enforceOnePersonOneVote !== false ? 'STRICTLY ENFORCED' : 'STANDARD', 'Cryptographic ballot integrity check.'],
    ['Registered Contested Positions', `${positions.length} Elective Offices`, 'Configured offices on this ballot.'],
    ['Registered Candidate Aspirants', `${candidates.length} Nominated Aspirants`, 'Total candidates participating.'],
    ['Accredited Voters Roll Size', `${voters.length} Registered Voters`, 'Total voter roll.'],
    ['Ballots Recorded / Checked Out', `${votedVotersCount} Cast Votes (${turnoutPercent}% Turnout)`, 'Live voter turnout.'],
  ];

  autoTable(doc, {
    startY: 41,
    head: [['Parameter / Field Name', 'Configured Value / System State', 'Operational Description & Governance Scope']],
    body: electionConfigRows,
    theme: 'grid',
    headStyles: {
      fillColor: [243, 107, 20],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 2.8,
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [17, 17, 17],
      lineColor: [243, 180, 140],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: 'bold', textColor: [17, 17, 17] },
      1: { cellWidth: 62, fontStyle: 'bold', textColor: [243, 107, 20] },
      2: { cellWidth: 78, textColor: [194, 81, 10] },
    },
    alternateRowStyles: {
      fillColor: [255, 241, 230],
    },
    margin: { left: margin, right: margin },
  });

  // =========================================================================
  // 2. SECTION 2 / SEPARATE PAGE: CONTESTED ELECTIVE POSITIONS TABLE
  // =========================================================================
  doc.addPage();
  drawPageHeader('Section 2: Contested Elective Offices & Hierarchy', 2, totalSections);

  const positionRows = positions.map((pos, index) => {
    const posCandidates = candidates.filter((c) => c.positionId === pos.id);
    const votesForPos = votes.filter((v) => v.positionId === pos.id).length;
    return [
      (index + 1).toString(),
      pos.id || `POS-${index + 1}`,
      pos.title,
      `#${pos.displayOrder ?? pos.order ?? index + 1}`,
      posCandidates.length.toString(),
      (pos.maxSelections || 1).toString(),
      votesForPos.toString(),
      pos.description ? pos.description.substring(0, 45) : 'General position on the ballot.',
    ];
  });

  autoTable(doc, {
    startY: 41,
    head: [['#', 'Position ID', 'Elective Office Title', 'Rank / Order', 'Aspirants', 'Max Picks', 'Votes Cast', 'Office Scope']],
    body: positionRows.length > 0 ? positionRows : [['-', '-', 'No positions configured.', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: {
      fillColor: [243, 107, 20],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 2.8,
    },
    styles: {
      fontSize: 7.8,
      cellPadding: 2.4,
      textColor: [17, 17, 17],
      lineColor: [243, 180, 140],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 26, fontStyle: 'bold', textColor: [17, 17, 17] },
      2: { cellWidth: 44, fontStyle: 'bold', textColor: [17, 17, 17] },
      3: { cellWidth: 16, halign: 'center' },
      4: { cellWidth: 16, halign: 'center', fontStyle: 'bold', textColor: [243, 107, 20] },
      5: { cellWidth: 16, halign: 'center' },
      6: { cellWidth: 18, halign: 'center', fontStyle: 'bold', textColor: [17, 17, 17] },
      7: { cellWidth: 42, textColor: [194, 81, 10] },
    },
    alternateRowStyles: {
      fillColor: [255, 241, 230],
    },
    margin: { left: margin, right: margin },
  });

  // =========================================================================
  // 3. SECTION 3 / SEPARATE PAGE: CANDIDATE ASPIRANTS REGISTER TABLE (WITH IMAGE COLUMN)
  // =========================================================================
  doc.addPage();
  drawPageHeader('Section 3: Registered Candidate Aspirants Register', 3, totalSections);

  const candidateRows = candidates.map((cand, index) => {
    const pos = positions.find((p) => p.id === cand.positionId);
    const posTitle = pos ? pos.title : cand.positionTitle || 'General';
    const totalVotesForPos = votes.filter((v) => v.positionId === cand.positionId).length;
    const voteCount = cand.votesCount ?? cand.voteCount ?? votes.filter((v) => v.candidateId === cand.id).length;
    const sharePercent = totalVotesForPos > 0 ? ((voteCount / totalVotesForPos) * 100).toFixed(1) + '%' : '0.0%';

    return [
      (index + 1).toString(),
      '', // Image cell drawn by didDrawCell
      cand.id || `CAND-${index + 1}`,
      cand.name || 'Candidate Name',
      posTitle,
      cand.candidateNumber ? `#${cand.candidateNumber}` : `Slot #${index + 1}`,
      cand.party ? cand.party : (cand.manifesto ? cand.manifesto.substring(0, 30) : '-'),
      (cand.status || 'CLEARED').toUpperCase(),
      voteCount.toString(),
      sharePercent,
    ];
  });

  autoTable(doc, {
    startY: 41,
    head: [['#', 'Image', 'Candidate ID', 'Full Name', 'Contested Position', 'Slot', 'Party / Slate / Tagline', 'Status', 'Votes', 'Share %']],
    body: candidateRows.length > 0 ? candidateRows : [['-', '-', '-', 'No candidates registered.', '-', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: {
      fillColor: [10, 25, 47],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      cellPadding: 2.5,
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [10, 25, 47],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      overflow: 'linebreak',
      valign: 'middle',
      minCellHeight: 12,
    },
    columnStyles: {
      0: { cellWidth: 7, halign: 'center' },
      1: { cellWidth: 14, halign: 'center' }, // Image column
      2: { cellWidth: 20, fontStyle: 'bold', textColor: [10, 25, 47] },
      3: { cellWidth: 34, fontStyle: 'bold', textColor: [10, 25, 47] },
      4: { cellWidth: 32, textColor: [10, 25, 47] },
      5: { cellWidth: 12, halign: 'center' },
      6: { cellWidth: 24, textColor: [71, 85, 105] },
      7: { cellWidth: 15, halign: 'center' },
      8: { cellWidth: 13, halign: 'center', fontStyle: 'bold', textColor: [255, 107, 0] },
      9: { cellWidth: 15, halign: 'center', fontStyle: 'bold', textColor: [10, 25, 47] },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 1) {
        if (candidates.length === 0) return;
        const cand = candidates[data.row.index];
        if (!cand) return;

        const cell = data.cell;
        const imgW = 9;
        const imgH = 10;
        const imgX = cell.x + (cell.width - imgW) / 2;
        const imgY = cell.y + (cell.height - imgH) / 2;

        // Draw clean fallback silhouette or initials
        doc.setFillColor(241, 245, 249);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.2);
        doc.roundedRect(imgX, imgY, imgW, imgH, 0.4, 0.4, 'FD');

        doc.setFillColor(10, 25, 47);
        doc.circle(imgX + imgW / 2, imgY + imgH * 0.38, 1.8, 'F');
        doc.ellipse(imgX + imgW / 2, imgY + imgH * 0.85, 3, 1.6, 'F');
      }
    },
    margin: { left: margin, right: margin },
  });

  // =========================================================================
  // 4. SECTION 4 / SEPARATE PAGE: REGISTERED VOTERS ROLL TABLE
  // =========================================================================
  doc.addPage();
  drawPageHeader('Section 4: Official Registered Voters Roll', 4, totalSections);

  const voterRows = voters.filter(Boolean).map((voter, index) => {
    return [
      (index + 1).toString(),
      voter.voterId || voter.id || `VTR-${index + 1}`,
      voter.name || 'Voter Name',
      voter.email || '-',
      voter.phone || '-',
      voter.department || 'General',
      voter.status === 'disabled' ? 'Disabled' : 'Accredited',
      voter.hasVoted ? 'YES (VOTED)' : 'NOT YET',
      voter.registeredByStaffName || 'Electoral Desk',
    ];
  });

  autoTable(doc, {
    startY: 41,
    head: [['#', 'Voter ID', 'Voter Full Name', 'Official Email', 'Phone Number', 'Department', 'Accreditation', 'Ballot Cast', 'Enrolled By']],
    body: voterRows.length > 0 ? voterRows : [['-', '-', 'No voters enrolled.', '-', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: {
      fillColor: [243, 107, 20],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 2.8,
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [17, 17, 17],
      lineColor: [243, 180, 140],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 24, fontStyle: 'bold', textColor: [17, 17, 17] },
      2: { cellWidth: 36, fontStyle: 'bold', textColor: [17, 17, 17] },
      3: { cellWidth: 32, textColor: [17, 17, 17] },
      4: { cellWidth: 22, textColor: [17, 17, 17] },
      5: { cellWidth: 20, textColor: [194, 81, 10] },
      6: { cellWidth: 16, halign: 'center' },
      7: { cellWidth: 14, halign: 'center', fontStyle: 'bold', textColor: [243, 107, 20] },
      8: { cellWidth: 14, textColor: [194, 81, 10] },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: margin, right: margin },
  });

  // =========================================================================
  // 5. SECTION 5 / SEPARATE PAGE: CAST BALLOTS & CHECKOUT VERIFICATION TABLE
  // =========================================================================
  doc.addPage();
  drawPageHeader('Section 5: Cast Ballots & Verification Checkout Records', 5, totalSections);

  // Group checkouts or votes
  const checkoutRows = (checkouts.length > 0 ? checkouts : votes.map((v, i) => ({
    id: v.id || `BALLOT-${i + 1}`,
    receiptId: v.receiptId || `RCP-${i + 1}`,
    voterId: v.voterId || 'Anonymous',
    voterName: 'Authenticated Voter',
    timestamp: v.timestamp || new Date().toISOString(),
    positionsCount: 1,
    status: 'confirmed' as const,
  }))).map((ck, index: number) => {
    return [
      (index + 1).toString(),
      ck.receiptId || ck.id || `CHK-${index + 1}`,
      ck.voterId || 'Enrolled Voter',
      ck.voterName || 'Authenticated Voter',
      ck.timestamp ? formatWat12hDateTime(ck.timestamp, { shortMonth: true }) : 'Recorded',
      (ck.positionsCount || 1).toString(),
      (ck.status || 'CONFIRMED').toUpperCase(),
    ];
  });

  autoTable(doc, {
    startY: 41,
    head: [['#', 'Receipt / Verification ID', 'Voter ID Ref', 'Voter Identity', 'Timestamp Cast', 'Choices', 'Status']],
    body: checkoutRows.length > 0 ? checkoutRows : [['-', '-', 'No ballot checkouts recorded yet.', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: {
      fillColor: [10, 25, 47],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 2.8,
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [10, 25, 47],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 42, fontStyle: 'bold', textColor: [17, 17, 17] },
      2: { cellWidth: 28, textColor: [194, 81, 10] },
      3: { cellWidth: 36, fontStyle: 'bold', textColor: [17, 17, 17] },
      4: { cellWidth: 40, textColor: [17, 17, 17] },
      5: { cellWidth: 16, halign: 'center' },
      6: { cellWidth: 16, halign: 'center', fontStyle: 'bold', textColor: [243, 107, 20] },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: margin, right: margin },
  });

  // =========================================================================
  // 6. SECTION 6 / SEPARATE PAGE: ELECTORAL STAFF ROSTER TABLE
  // =========================================================================
  doc.addPage();
  drawPageHeader('Section 6: Electoral Staff Accounts Roster (Staff Table)', 6, totalSections);

  const staffRowsSource = sanitizedTableMap['staff'] || staffList || [];
  const staffRows = staffRowsSource.filter(Boolean).map((st: any, index: number) => [
    (index + 1).toString(),
    st.staffId || st.id || `STF-${index + 1}`,
    st.name || 'Electoral Officer',
    st.username || '-',
    st.email || '-',
    st.phone || '-',
    st.department || 'General',
    String(st.registeredCount ?? 0),
    (st.status || 'ACTIVE').toUpperCase(),
  ]);

  autoTable(doc, {
    startY: 41,
    head: [['#', 'Staff ID', 'Officer Full Name', 'Username', 'Email', 'Phone', 'Department', 'Registered', 'Status']],
    body: staffRows.length > 0 ? staffRows : [['-', '-', 'No electoral staff accounts recorded.', '-', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: {
      fillColor: [243, 107, 20],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      cellPadding: 2.5,
    },
    styles: {
      fontSize: 7.2,
      cellPadding: 2,
      textColor: [17, 17, 17],
      lineColor: [243, 180, 140],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { cellWidth: 7, halign: 'center' },
      1: { cellWidth: 20, fontStyle: 'bold', textColor: [17, 17, 17] },
      2: { cellWidth: 32, fontStyle: 'bold', textColor: [17, 17, 17] },
      3: { cellWidth: 22, textColor: [17, 17, 17] },
      4: { cellWidth: 32, textColor: [17, 17, 17] },
      5: { cellWidth: 22, textColor: [17, 17, 17] },
      6: { cellWidth: 23, textColor: [194, 81, 10] },
      7: { cellWidth: 14, halign: 'center', fontStyle: 'bold', textColor: [243, 107, 20] },
      8: { cellWidth: 14, halign: 'center' },
    },
    alternateRowStyles: {
      fillColor: [255, 241, 230],
    },
    margin: { left: margin, right: margin },
  });

  // =========================================================================
  // 7. SECTION 7 / SEPARATE PAGE: COMPLETE DATABASE TABLES INVENTORY
  // =========================================================================
  doc.addPage();
  drawPageHeader(
    `Section 7: Complete Database Tables Inventory (${orderedIncludedTables.length} Included • Admin & Audit Excluded)`,
    7,
    totalSections
  );

  const inventoryRows = orderedIncludedTables.map((tableName, index) => {
    const rowCount = sanitizedTableMap[tableName]?.length ?? 0;
    return [
      (index + 1).toString(),
      tableName,
      formatTableLabel(tableName),
      getTableCategory(tableName),
      rowCount.toString(),
      rowCount > 0 ? 'INCLUDED (WITH RECORDS)' : 'INCLUDED (0 RECORDS)',
    ];
  });

  autoTable(doc, {
    startY: 41,
    head: [['#', 'Database Table', 'Display Name', 'Domain Category', 'Records', 'Backup Status']],
    body: inventoryRows.length > 0 ? inventoryRows : [['-', '-', 'No tables found.', '-', '0', '-']],
    theme: 'grid',
    headStyles: {
      fillColor: [10, 25, 47],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      cellPadding: 2.4,
    },
    styles: {
      fontSize: 7.2,
      cellPadding: 2,
      textColor: [17, 17, 17],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 44, fontStyle: 'bold', textColor: [17, 17, 17] },
      2: { cellWidth: 44, textColor: [17, 17, 17] },
      3: { cellWidth: 34, textColor: [194, 81, 10] },
      4: { cellWidth: 16, halign: 'center', fontStyle: 'bold', textColor: [243, 107, 20] },
      5: { cellWidth: 40, halign: 'center' },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: margin, right: margin },
  });

  // =========================================================================
  // 8+. DYNAMIC SECTIONS FOR ALL REMAINING NON-EMPTY DATABASE TABLES
  // =========================================================================
  extraNonEmptyTables.forEach((tableName, extraIdx) => {
    const sectionNum = 8 + extraIdx;
    const rows = sanitizedTableMap[tableName] || [];
    doc.addPage();
    drawPageHeader(
      `Section ${sectionNum}: ${formatTableLabel(tableName)} (${tableName} • ${rows.length} Record${rows.length === 1 ? '' : 's'})`,
      sectionNum,
      totalSections
    );

    const priorityKeys = [
      'id',
      'title',
      'name',
      'fullName',
      'status',
      'code',
      'phone',
      'email',
      'templateName',
      'campaignName',
      'provider',
      'createdAt',
      'updatedAt',
    ];
    const discoveredKeys: string[] = [];
    for (const pk of priorityKeys) {
      if (rows.some((r) => r && typeof r === 'object' && pk in r && !SENSITIVE_PDF_KEYS.has(pk))) {
        discoveredKeys.push(pk);
      }
    }
    for (const r of rows.slice(0, 15)) {
      if (!r || typeof r !== 'object') continue;
      for (const k of Object.keys(r)) {
        if (
          !SENSITIVE_PDF_KEYS.has(k) &&
          !discoveredKeys.includes(k) &&
          k !== 'dataBase64' &&
          k !== 'imageData'
        ) {
          discoveredKeys.push(k);
        }
      }
    }

    const selectedKeys = discoveredKeys.slice(0, 5);
    const headers = ['#', ...selectedKeys.map((k) => formatTableLabel(k))];
    const bodyRows = rows.map((row, rIdx) => [
      (rIdx + 1).toString(),
      ...selectedKeys.map((k) => formatCellValue(k, row?.[k])),
    ]);

    autoTable(doc, {
      startY: 41,
      head: [headers],
      body: bodyRows,
      theme: 'grid',
      headStyles: {
        fillColor: [243, 107, 20],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
        cellPadding: 2.5,
      },
      styles: {
        fontSize: 7.2,
        cellPadding: 2,
        textColor: [17, 17, 17],
        lineColor: [243, 180, 140],
        lineWidth: 0.2,
        overflow: 'linebreak',
      },
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
      },
      alternateRowStyles: {
        fillColor: [255, 241, 230],
      },
      margin: { left: margin, right: margin },
    });
  });

  // =========================================================================
  // FOOTER ON ALL PAGES: "Page X of Y" + Certified Disclaimer
  // =========================================================================
  const totalPages = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    // Bottom subtle separator line
    doc.setDrawColor(243, 180, 140);
    doc.setLineWidth(0.3);
    doc.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);

    // Footer text
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(17, 17, 17);
    doc.text(
      `G-VOX Certified Electoral Master Report • Generated: ${generationTimestamp} • Admin & Audit Log tables excluded`,
      margin,
      pageHeight - 6.5
    );

    // Page number on right
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(243, 107, 20); // G-VOX Orange
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 6.5, { align: 'right' });
  }

  // Trigger download with clean sanitized filename
  const safeOrg = (election.organization || 'Electoral_Commission').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeTitle = (election.title || 'General_Election').replace(/[^a-zA-Z0-9_-]/g, '_');
  const timestampStr = new Date().toISOString().replace(/[:.]/g, '-');
  const pdfFilename = `All_Election_Information_${safeOrg}_${safeTitle}_${timestampStr}.pdf`;

  doc.save(pdfFilename);

  return {
    totalSections,
    totalPages,
    includedTableCount: orderedIncludedTables.length,
  };
}
