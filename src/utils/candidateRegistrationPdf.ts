import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Candidate, Election, Position } from '../types';

export interface CandidateDeliveryRecord {
  id: string;
  candidateId: string;
  candidateName: string;
  candidateNumber?: string | number;
  channel: 'pdf' | 'print';
  deliveryMode: string;
  recipient: string;
  status: 'completed' | 'sent' | 'opened' | 'failed';
  errorMessage?: string;
  providerMessageId?: string;
  initiatedBy: string;
  initiatedByRole?: string;
  timestamp: string;
}

export interface CandidateProfileExtraField {
  label: string;
  value: string;
}

export interface NormalizedCandidateRegistrationProfile {
  electionName: string;
  organizationName: string;
  electionStatus: string;
  fullName: string;
  candidateNumberDisplay: string;
  positionTitle: string;
  party: string;
  email: string;
  phone: string;
  registrationDateDisplay: string;
  registrationStatusDisplay: string;
  bio: string;
  manifesto: string;
  photoUrl: string;
  extraFields: CandidateProfileExtraField[];
  suggestedFilename: string;
}

export function isValidCandidateEmail(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function extractCandidateRegistrationProfile(
  candidate: Candidate,
  election: Election,
  positions: Position[]
): NormalizedCandidateRegistrationProfile {
  const fullName = String(candidate.name || candidate.full_name || 'Candidate Aspirant').trim();
  const rawCandNumber = candidate.candidateNumber ?? candidate.candidate_number;
  const candidateNumberDisplay =
    rawCandNumber !== undefined && rawCandNumber !== null && String(rawCandNumber).trim() !== ''
      ? String(rawCandNumber).trim()
      : 'Not Assigned';

  const matchedPosition = positions.find(
    (p) => String(p.id) === String(candidate.positionId || candidate.position_id || '')
  );
  const positionTitle = String(
    candidate.positionTitle ||
      (candidate as any).position_title ||
      matchedPosition?.title ||
      matchedPosition?.position_name ||
      'Elective Position'
  ).trim();

  const party = String(candidate.party || 'Independent').trim();
  const email = String(candidate.email || '').trim();
  const phone = String(candidate.phone || '').trim();

  const rawDate =
    candidate.registrationDate ||
    candidate.createdAt ||
    (candidate as any).created_at ||
    (candidate as any).registeredAt;
  let registrationDateDisplay = 'Not Recorded';
  if (rawDate) {
    const parsed = new Date(rawDate);
    if (!Number.isNaN(parsed.getTime())) {
      registrationDateDisplay = parsed.toLocaleString('en-US', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
  }

  const rawStatus = String(
    candidate.status || candidate.approvalStatus || candidate.approval_status || 'cleared'
  ).trim();
  const registrationStatusDisplay = rawStatus.toUpperCase();

  const bio = String(candidate.bio || '').trim();
  const manifesto = String(candidate.manifesto || '').trim();
  const photoUrl = String(candidate.photoUrl || candidate.photo_url || '').trim();

  // Include optional existing institutional/constituency/voter-linkage fields strictly when already stored on record
  const candidateAny = candidate as unknown as Record<string, unknown>;
  const optionalKnownKeys: Array<{ keys: string[]; label: string; isDate?: boolean }> = [
    { keys: ['institution', 'school', 'organization'], label: 'Institution' },
    { keys: ['department', 'dept', 'faculty'], label: 'Department / Faculty' },
    { keys: ['constituency', 'ward', 'district', 'zone'], label: 'Constituency / Voting Area' },
    { keys: ['level', 'grade', 'category'], label: 'Category / Level' },
    { keys: ['gender'], label: 'Gender' },
    { keys: ['dateOfBirth'], label: 'Date of Birth', isDate: true },
    { keys: ['linkedVoterId'], label: 'Linked Official Voter ID' },
  ];

  const extraFields: CandidateProfileExtraField[] = [];
  for (const spec of optionalKnownKeys) {
    for (const k of spec.keys) {
      const val = candidateAny[k];
      if (typeof val === 'string' && val.trim()) {
        let displayVal = val.trim();
        if (spec.isDate) {
          const parsedDob = new Date(displayVal);
          if (!Number.isNaN(parsedDob.getTime())) {
            displayVal = parsedDob.toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'short',
              day: '2-digit',
            });
          }
        }
        extraFields.push({ label: spec.label, value: displayVal });
        break;
      }
    }
  }

  const safeName =
    fullName
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'Candidate';
  const safeNum =
    candidateNumberDisplay !== 'Not Assigned'
      ? `_${candidateNumberDisplay.replace(/[^a-zA-Z0-9_-]/g, '')}`
      : '';
  const suggestedFilename = `Candidate_Registration_${safeName}${safeNum}.pdf`;

  return {
    electionName: String(election?.title || 'Official Election').trim(),
    organizationName: String(election?.organization || 'G-VOX Digital Voting Platform').trim(),
    electionStatus: String(election?.status || 'active').toUpperCase(),
    fullName,
    candidateNumberDisplay,
    positionTitle,
    party,
    email,
    phone,
    registrationDateDisplay,
    registrationStatusDisplay,
    bio,
    manifesto,
    photoUrl,
    extraFields,
    suggestedFilename,
  };
}

async function normalizePhotoForPdf(
  photoSrc?: string,
  targetW: number = 220,
  targetH: number = 250
): Promise<{ dataUrl: string; format: 'JPEG' | 'PNG' } | null> {
  if (!photoSrc || typeof photoSrc !== 'string' || !photoSrc.trim()) return null;

  return new Promise((resolve) => {
    const img = new Image();
    if (!photoSrc.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }

    const timer = setTimeout(() => resolve(null), 3500);

    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);

        const imgRatio = img.width / img.height;
        const targetRatio = targetW / targetH;
        let sx = 0;
        let sy = 0;
        let sW = img.width;
        let sH = img.height;

        if (imgRatio > targetRatio) {
          sW = img.height * targetRatio;
          sx = (img.width - sW) / 2;
        } else {
          sH = img.width / targetRatio;
          sy = (img.height - sH) / 2;
        }

        ctx.drawImage(img, sx, sy, sW, sH, 0, 0, targetW, targetH);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.9), format: 'JPEG' });
      } catch {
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

function drawFallbackAvatar(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  fullName: string
) {
  doc.setFillColor(255, 241, 230);
  doc.setDrawColor(243, 180, 140);
  doc.setLineWidth(0.4);
  doc.roundedRect(x, y, w, h, 2.5, 2.5, 'FD');

  doc.setFillColor(243, 107, 20);
  doc.circle(x + w / 2, y + h * 0.36, 6.2, 'F');
  doc.ellipse(x + w / 2, y + h * 0.72, 10.5, 6.2, 'F');

  const initials = fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(184, 73, 5);
  doc.text(initials || 'CANDIDATE', x + w / 2, y + h - 3.5, { align: 'center' });
}

export interface GeneratedCandidatePdfResult {
  doc: jsPDF;
  filename: string;
  pdfBase64: string;
  dataUri: string;
  blob: Blob;
  profile: NormalizedCandidateRegistrationProfile;
}

export async function generateCandidateRegistrationPdf(params: {
  candidate: Candidate;
  election: Election;
  positions: Position[];
}): Promise<GeneratedCandidatePdfResult> {
  const { candidate, election, positions } = params;
  const profile = extractCandidateRegistrationProfile(candidate, election, positions);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const orangeBrand: [number, number, number] = [243, 107, 20];
  const deepOrange: [number, number, number] = [194, 81, 10];
  const softPeach: [number, number, number] = [255, 241, 230];
  const inkBlack: [number, number, number] = [17, 17, 17];

  // Normalize candidate photo + optional election logo in parallel
  const [candPhoto, electionLogo] = await Promise.all([
    normalizePhotoForPdf(profile.photoUrl, 240, 280),
    election.logoUrl ? normalizePhotoForPdf(election.logoUrl, 120, 120) : Promise.resolve(null),
  ]);

  // --------------------------------------------------------------------------
  // 1. OFFICIAL BRAND HEADER BANNER
  // --------------------------------------------------------------------------
  doc.setFillColor(...inkBlack);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setFillColor(...orangeBrand);
  doc.rect(0, 34, pageWidth, 2.2, 'F');

  let titleStartX = marginX;
  if (electionLogo) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(marginX, 6, 20, 20, 2, 2, 'F');
      doc.addImage(electionLogo.dataUrl, electionLogo.format, marginX + 1.2, 7.2, 17.6, 17.6);
      titleStartX = marginX + 24;
    } catch {
      // ignore invalid logo embed
    }
  } else {
    // Crisp G-VOX Brand Badge
    doc.setFillColor(...orangeBrand);
    doc.roundedRect(marginX, 6.5, 20, 20, 2.5, 2.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(255, 255, 255);
    doc.text('G-VOX', marginX + 10, 17.8, { align: 'center' });
    titleStartX = marginX + 24;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(248, 122, 38);
  doc.text('G-VOX DIGITAL VOTING PLATFORM · OFFICIAL RECORD', titleStartX, 11.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.5);
  doc.setTextColor(255, 255, 255);
  doc.text('CANDIDATE REGISTRATION DETAILS', titleStartX, 19.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(228, 228, 231);
  doc.text(
    `${profile.electionName} — ${profile.organizationName}`.slice(0, 82),
    titleStartX,
    25.8
  );

  // Right-aligned Status Pill inside Header
  const statusText = profile.registrationStatusDisplay || 'CLEARED';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  const pillW = Math.max(28, doc.getTextWidth(statusText) + 10);
  const pillX = pageWidth - marginX - pillW;
  doc.setFillColor(
    statusText === 'DISQUALIFIED' ? 185 : statusText === 'PENDING' ? 217 : 243,
    statusText === 'DISQUALIFIED' ? 28 : statusText === 'PENDING' ? 90 : 107,
    statusText === 'DISQUALIFIED' ? 28 : statusText === 'PENDING' ? 11 : 20
  );
  doc.roundedRect(pillX, 11, pillW, 7.5, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.text(statusText, pillX + pillW / 2, 16, { align: 'center' });

  // --------------------------------------------------------------------------
  // 2. CANDIDATE IDENTITY HERO BLOCK + PASSPORT PHOTO
  // --------------------------------------------------------------------------
  let cursorY = 43;
  const heroBoxHeight = 46;

  doc.setFillColor(...softPeach);
  doc.setDrawColor(243, 180, 140);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, cursorY, contentWidth, heroBoxHeight, 2.5, 2.5, 'FD');

  const photoX = marginX + 4.5;
  const photoY = cursorY + 4;
  const photoW = 32;
  const photoH = 38;

  if (candPhoto) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(photoX - 0.6, photoY - 0.6, photoW + 1.2, photoH + 1.2, 2, 2, 'F');
      doc.addImage(candPhoto.dataUrl, candPhoto.format, photoX, photoY, photoW, photoH);
      doc.setDrawColor(...orangeBrand);
      doc.setLineWidth(0.4);
      doc.roundedRect(photoX, photoY, photoW, photoH, 1.5, 1.5, 'S');
    } catch {
      drawFallbackAvatar(doc, photoX, photoY, photoW, photoH, profile.fullName);
    }
  } else {
    drawFallbackAvatar(doc, photoX, photoY, photoW, photoH, profile.fullName);
  }

  const infoX = photoX + photoW + 7;
  const infoMaxW = marginX + contentWidth - infoX - 5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...deepOrange);
  doc.text('REGISTERED CANDIDATE ASPIRANT', infoX, cursorY + 8.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...inkBlack);
  const nameLines = doc.splitTextToSize(profile.fullName, infoMaxW);
  doc.text(nameLines.slice(0, 2), infoX, cursorY + 15.5);

  const afterNameY = cursorY + 15.5 + (Math.min(nameLines.length, 2) - 1) * 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...deepOrange);
  doc.text(`Position Contested: ${profile.positionTitle}`.slice(0, 68), infoX, afterNameY + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(55, 55, 60);
  doc.text(`Political Party / Affiliation: ${profile.party}`.slice(0, 68), infoX, afterNameY + 12.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...inkBlack);
  doc.text(
    `Candidate / Ballot ID: ${profile.candidateNumberDisplay !== 'Not Assigned' ? `#${profile.candidateNumberDisplay}` : 'Not Assigned'}`,
    infoX,
    afterNameY + 18.5
  );

  cursorY += heroBoxHeight + 7;

  // --------------------------------------------------------------------------
  // 3. STRUCTURED REGISTRATION DETAILS TABLE (NO INVENTED OR INTERNAL FIELDS)
  // --------------------------------------------------------------------------
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...inkBlack);
  doc.text('OFFICIAL REGISTRATION INFORMATION', marginX, cursorY);

  doc.setDrawColor(...orangeBrand);
  doc.setLineWidth(0.5);
  doc.line(marginX, cursorY + 1.8, marginX + 68, cursorY + 1.8);

  const tableRows: Array<[string, string]> = [
    ['Election Name', profile.electionName],
    ['Organizing Body', profile.organizationName],
    ['Candidate Full Name', profile.fullName],
    [
      'Candidate Registration / Ballot No.',
      profile.candidateNumberDisplay !== 'Not Assigned'
        ? `#${profile.candidateNumberDisplay}`
        : 'Not Assigned',
    ],
    ['Position Contested', profile.positionTitle],
    ['Political Party / Group', profile.party],
    ['Email Address', profile.email || 'Not Provided'],
    ['WhatsApp / Phone Number', profile.phone || 'Not Provided'],
    ...profile.extraFields.map((f): [string, string] => [f.label, f.value]),
    ['Date of Registration', profile.registrationDateDisplay],
    ['Registration Status', profile.registrationStatusDisplay],
  ];

  autoTable(doc, {
    startY: cursorY + 4,
    margin: { left: marginX, right: marginX },
    head: [['Registration Field', 'Recorded Candidate Information']],
    body: tableRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: { top: 3, right: 4, bottom: 3, left: 4 },
      textColor: [25, 25, 28],
      lineColor: [242, 214, 194],
      lineWidth: 0.25,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: orangeBrand,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
    },
    columnStyles: {
      0: {
        cellWidth: 62,
        fontStyle: 'bold',
        fillColor: [255, 249, 244],
        textColor: [60, 45, 35],
      },
      1: {
        cellWidth: contentWidth - 62,
      },
    },
    alternateRowStyles: {
      fillColor: [255, 255, 255],
    },
  });

  cursorY = ((doc as any).lastAutoTable?.finalY || cursorY + 80) + 8;

  // Helper to write multi-line narrative sections cleanly with auto page breaks
  const renderNarrativeBlock = (heading: string, contentText: string, emptyFallback: string) => {
    const bodyText = contentText || emptyFallback;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    const wrapped = doc.splitTextToSize(bodyText, contentWidth - 8);
    const lineHeight = 4.6;
    const neededHeight = 14 + wrapped.length * lineHeight;

    if (cursorY + Math.min(neededHeight, 36) > pageHeight - 24) {
      doc.addPage();
      cursorY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...inkBlack);
    doc.text(heading, marginX, cursorY);

    doc.setDrawColor(...orangeBrand);
    doc.setLineWidth(0.45);
    doc.line(marginX, cursorY + 1.6, marginX + 54, cursorY + 1.6);
    cursorY += 4.5;

    const boxHeight = Math.max(14, wrapped.length * lineHeight + 6);
    if (cursorY + boxHeight <= pageHeight - 22) {
      doc.setFillColor(255, 251, 247);
      doc.setDrawColor(242, 214, 194);
      doc.setLineWidth(0.25);
      doc.roundedRect(marginX, cursorY, contentWidth, boxHeight, 2, 2, 'FD');

      doc.setFont('helvetica', contentText ? 'normal' : 'italic');
      doc.setFontSize(9.2);
      doc.setTextColor(contentText ? 30 : 120, contentText ? 30 : 120, contentText ? 34 : 125);
      doc.text(wrapped, marginX + 4, cursorY + 5.5);
      cursorY += boxHeight + 7;
    } else {
      // Paginated line-by-line rendering for extra-long bios or manifestos
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      doc.setTextColor(30, 30, 34);
      for (const line of wrapped) {
        if (cursorY > pageHeight - 22) {
          doc.addPage();
          cursorY = 18;
        }
        doc.text(line, marginX + 2, cursorY + 2);
        cursorY += lineHeight;
      }
      cursorY += 6;
    }
  };

  // --------------------------------------------------------------------------
  // 4. CANDIDATE BIOGRAPHY & MANIFESTO SECTIONS
  // --------------------------------------------------------------------------
  renderNarrativeBlock(
    'CANDIDATE BIOGRAPHY & PROFILE INFORMATION',
    profile.bio,
    'No biography was provided on the candidate registration form.'
  );

  renderNarrativeBlock(
    'OFFICIAL MANIFESTO / CAMPAIGN STATEMENT',
    profile.manifesto,
    'No manifesto statement was recorded at registration.'
  );

  // --------------------------------------------------------------------------
  // 5. OFFICIAL DOCUMENT VERIFICATION FOOTER ON ALL PAGES
  // --------------------------------------------------------------------------
  const totalPages = doc.getNumberOfPages();
  const generatedTimestamp = new Date().toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(235, 215, 200);
    doc.setLineWidth(0.3);
    doc.line(marginX, pageHeight - 16, pageWidth - marginX, pageHeight - 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...deepOrange);
    doc.text(
      `G-VOX Digital Voting Platform · Official Candidate Registration Record (${profile.organizationName})`,
      marginX,
      pageHeight - 11
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(105, 105, 112);
    doc.text(
      `Generated: ${generatedTimestamp} · Page ${p} of ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 11,
      { align: 'right' }
    );
  }

  const dataUri = doc.output('datauristring');
  const pdfBase64 = dataUri.includes(',') ? dataUri.split(',')[1] : '';
  const blob = doc.output('blob');

  return {
    doc,
    filename: profile.suggestedFilename,
    pdfBase64,
    dataUri,
    blob,
    profile,
  };
}
