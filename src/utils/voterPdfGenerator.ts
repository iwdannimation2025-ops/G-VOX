import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas-pro';
import QRCode from 'qrcode';
import { Voter } from '../types';
import { formatNigerianPhone } from './phoneUtils';

export interface GeneratePdfOptions {
  voter: Voter;
  plainPin: string;
  electionTitle?: string;
  organization?: string;
  sourceElementId?: string;
}

const waitForElementImages = async (container: HTMLElement): Promise<void> => {
  const images = Array.from(container.querySelectorAll('img'));
  await Promise.all(
    images.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        setTimeout(done, 4000);
      });
    })
  );
};

/**
 * Generates an A4 portrait PDF directly from the live previewed Voter Card element
 * so the downloaded PDF matches the on-screen preview 1:1. Falls back to a mirrored
 * programmatic slip layout if no live DOM node is mounted.
 */
export async function generateVoterPdfDocument(options: GeneratePdfOptions): Promise<jsPDF> {
  const { voter, plainPin, electionTitle, organization, sourceElementId } = options;

  // Create A4 portrait document (210mm x 297mm)
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = 210;
  const pageHeight = 297;

  // Primary path: exact 1:1 capture of the previewed Voter Card DOM element
  const sourceEl = sourceElementId ? document.getElementById(sourceElementId) : null;
  if (sourceEl) {
    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
      await waitForElementImages(sourceEl);

      const sourceRect = sourceEl.getBoundingClientRect();
      const canvas = await html2canvas(sourceEl, {
        scale: 3,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        logging: false,
        imageTimeout: 10000,
        onclone: (clonedDoc) => {
          const clonedEl = clonedDoc.getElementById(sourceElementId);
          if (clonedEl) {
            clonedEl.style.boxShadow = 'none';
            clonedEl.style.margin = '0';
            clonedEl.style.transform = 'none';
          }
        },
      });

      const maxWidthMm = pageWidth - 28; // 182mm max printable width
      const maxHeightMm = pageHeight - 32; // 265mm max printable height
      const preferredWidthMm = Math.max(135, Math.min(maxWidthMm, sourceRect.width * 0.29));
      const scaleFactor = Math.min(preferredWidthMm / canvas.width, maxHeightMm / canvas.height);

      const renderWidthMm = canvas.width * scaleFactor;
      const renderHeightMm = canvas.height * scaleFactor;
      const x = (pageWidth - renderWidthMm) / 2;
      const y = Math.max(16, (pageHeight - renderHeightMm) / 2);

      const imgData = canvas.toDataURL('image/png');
      doc.addImage(imgData, 'PNG', x, y, renderWidthMm, renderHeightMm, undefined, 'FAST');
      return doc;
    } catch (captureErr) {
      console.warn('Exact Voter Card capture fallback triggered:', captureErr);
    }
  }

  // Fallback path (when called without a mounted preview card): mirrors PinSlipCard layout
  const cardMarginX = 18;
  const cardWidth = pageWidth - cardMarginX * 2; // 174mm
  const cardTop = 24;
  const cardHeight = 224;
  const pad = 8;

  // Outer card frame
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(243, 195, 160);
  doc.setLineWidth(0.5);
  doc.roundedRect(cardMarginX, cardTop, cardWidth, cardHeight, 4, 4, 'FD');

  // Top Header Row
  const headerY = cardTop + pad;
  doc.setFillColor(243, 107, 20);
  doc.roundedRect(cardMarginX + pad, headerY, 12, 12, 2.5, 2.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('GV', cardMarginX + pad + 6, headerY + 7.8, { align: 'center' });

  const titleX = cardMarginX + pad + 16;
  doc.setTextColor(17, 17, 17);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('OFFICIAL VOTER ACCREDITATION SLIP', titleX, headerY + 4);

  doc.setTextColor(194, 81, 10);
  doc.setFontSize(8);
  doc.text((electionTitle || 'G-VOX Application').toUpperCase(), titleX, headerY + 8.2);

  doc.setTextColor(90, 90, 90);
  doc.setFont('courier', 'bold');
  doc.setFontSize(6.5);
  doc.text(
    `${(organization || 'G-VOX Electoral Commission').toUpperCase()} · EVERY VOICE. ONE FUTURE.`,
    titleX,
    headerY + 11.8
  );

  // Camera Verified badge + date on top right
  const badgeW = 30;
  const badgeX = cardMarginX + cardWidth - pad - badgeW;
  doc.setFillColor(255, 241, 230);
  doc.setDrawColor(243, 180, 140);
  doc.setLineWidth(0.3);
  doc.roundedRect(badgeX, headerY, badgeW, 5.5, 1.5, 1.5, 'FD');
  doc.setTextColor(194, 81, 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.text('CAMERA VERIFIED', badgeX + badgeW / 2, headerY + 3.8, { align: 'center' });

  const regDate = voter?.registeredAt
    ? new Date(voter.registeredAt).toLocaleDateString()
    : new Date().toLocaleDateString();
  doc.setTextColor(90, 90, 90);
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.5);
  doc.text(regDate, cardMarginX + cardWidth - pad, headerY + 10.5, { align: 'right' });

  // Divider under header
  const headerBottomY = headerY + 16;
  doc.setDrawColor(243, 200, 170);
  doc.setLineWidth(0.35);
  doc.line(cardMarginX + pad, headerBottomY, cardMarginX + cardWidth - pad, headerBottomY);

  // Voter Photo & Details Panel (#FFF1E6 tinted box)
  const panelY = headerBottomY + 6;
  const panelW = cardWidth - pad * 2;
  const panelH = 68;
  doc.setFillColor(255, 247, 240);
  doc.setDrawColor(243, 195, 160);
  doc.setLineWidth(0.35);
  doc.roundedRect(cardMarginX + pad, panelY, panelW, panelH, 3, 3, 'FD');

  const photoX = cardMarginX + pad + 5;
  const photoY = panelY + 8;
  const photoW = 34;
  const photoH = 44;

  doc.setFillColor(17, 17, 17);
  doc.setDrawColor(243, 140, 80);
  doc.setLineWidth(0.6);
  doc.roundedRect(photoX, photoY, photoW, photoH, 2.5, 2.5, 'FD');

  const photoBase64 = voter?.passportPhoto || voter?.photo;
  if (photoBase64 && photoBase64.startsWith('data:image')) {
    try {
      let format = 'JPEG';
      if (photoBase64.includes('image/png')) format = 'PNG';
      else if (photoBase64.includes('image/webp')) format = 'WEBP';
      doc.addImage(photoBase64, format, photoX + 0.6, photoY + 0.6, photoW - 1.2, photoH - 6.2, undefined, 'FAST');
    } catch {
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.text('NO PHOTO', photoX + photoW / 2, photoY + photoH / 2 - 2, { align: 'center' });
    }
  } else {
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.text('NO PHOTO', photoX + photoW / 2, photoY + photoH / 2 - 2, { align: 'center' });
  }

  // Official Photo Ribbon
  doc.setFillColor(243, 107, 20);
  doc.rect(photoX, photoY + photoH - 5.5, photoW, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.text('OFFICIAL PHOTO', photoX + photoW / 2, photoY + photoH - 1.8, { align: 'center' });

  // 2-column Details Grid (matching PinSlipCard 6 fields)
  const gridX = photoX + photoW + 7;
  const colW = (panelW - (photoW + 17)) / 2;

  const drawGridField = (col: 0 | 1, row: 0 | 1 | 2, label: string, value: string, accent = false, mono = false) => {
    const fx = gridX + col * colW;
    const fy = panelY + 9 + row * 19;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(105, 105, 105);
    doc.text(label.toUpperCase(), fx, fy);

    doc.setFont(mono ? 'courier' : 'helvetica', accent ? 'bold' : 'bold');
    doc.setFontSize(accent ? 9.5 : 8.5);
    doc.setTextColor(accent ? 194 : 17, accent ? 81 : 17, accent ? 10 : 17);
    const wrapped = doc.splitTextToSize(value || 'N/A', colW - 3);
    doc.text(wrapped.slice(0, 2), fx, fy + 4.8);
  };

  drawGridField(0, 0, 'Voter Full Name', voter?.name || voter?.fullName || 'Authorized Voter');
  drawGridField(1, 0, 'Department / Polling Unit', voter?.department || 'General Electoral Roll');
  drawGridField(0, 1, 'Official Voter ID', voter?.voterId || 'N/A', true, true);
  drawGridField(1, 1, 'Registered Phone', voter?.phone || voter?.phoneNumber || 'N/A', false, true);
  drawGridField(0, 2, 'Email Address', voter?.email || 'N/A');
  drawGridField(1, 2, 'Issuing Officer', voter?.registeredByStaffName || 'Electoral Accreditation Staff');

  // Prominent 6-Digit PIN Box (#FFF1E6)
  const pinBoxY = panelY + panelH + 7;
  const pinBoxH = 38;
  doc.setFillColor(255, 241, 230);
  doc.setDrawColor(243, 180, 140);
  doc.setLineWidth(0.5);
  doc.roundedRect(cardMarginX + pad, pinBoxY, panelW, pinBoxH, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(194, 81, 10);
  doc.text('CONFIDENTIAL VOTING PIN', pageWidth / 2, pinBoxY + 8, { align: 'center' });

  const effectivePin = plainPin || voter?.pin || '------';
  doc.setFont('courier', 'bold');
  doc.setFontSize(26);
  doc.setTextColor(243, 107, 20);
  doc.text(effectivePin.split('').join('  '), pageWidth / 2, pinBoxY + 22, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(65, 65, 65);
  doc.text(
    'Keep this 6-digit PIN secret. It is required to authenticate your secret ballot.',
    pageWidth / 2,
    pinBoxY + 31.5,
    { align: 'center' }
  );

  // QR Code + 4-step Instructions Row
  const qrRowY = pinBoxY + pinBoxH + 8;
  const qrSize = 24;
  const qrX = cardMarginX + pad;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(243, 195, 160);
  doc.setLineWidth(0.4);
  doc.roundedRect(qrX, qrRowY, qrSize, qrSize, 2.5, 2.5, 'FD');

  try {
    const portalVerifyUrl = `${window.location.origin}/?voterId=${encodeURIComponent(voter?.voterId || '')}`;
    const qrDataUrl = await QRCode.toDataURL(portalVerifyUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#F36B14', light: '#FFFFFF' },
    });
    doc.addImage(qrDataUrl, 'PNG', qrX + 1.5, qrRowY + 1.5, qrSize - 3, qrSize - 3);
  } catch {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(243, 107, 20);
    doc.text('QR', qrX + qrSize / 2, qrRowY + qrSize / 2 + 2, { align: 'center' });
  }

  const instrX = qrX + qrSize + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(17, 17, 17);
  doc.text('Ballot Voting Instructions:', instrX, qrRowY + 4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(55, 55, 55);
  const steps = [
    '1. Open G-VOX Portal on kiosk or personal device.',
    `2. Enter your Voter ID (${voter?.voterId || ''}) and confidential PIN.`,
    '3. Verify your passport photograph on screen indicating you are voting.',
    '4. Select your preferred candidates and cast ballot securely.',
  ];
  let sy = qrRowY + 9.5;
  steps.forEach((step) => {
    doc.text(step, instrX, sy);
    sy += 4.8;
  });

  // Security Serial Footer
  const footerLineY = cardTop + cardHeight - 13;
  doc.setDrawColor(243, 200, 170);
  doc.setLineWidth(0.35);
  doc.line(cardMarginX + pad, footerLineY, cardMarginX + cardWidth - pad, footerLineY);

  const serialPrefix = (voter?.pinHash || '').substring(0, 18);
  doc.setFont('courier', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(95, 95, 95);
  doc.text(
    `SECURITY SERIAL: ${serialPrefix}... • G-VOX ONE PERSON, ONE VOTE`,
    pageWidth / 2,
    footerLineY + 6,
    { align: 'center' }
  );

  return doc;
}

/**
 * Downloads the Voter Accreditation PDF Document directly to the user's filesystem.
 */
export async function downloadVoterPdf(options: GeneratePdfOptions): Promise<void> {
  const doc = await generateVoterPdfDocument(options);
  const cleanId = (options.voter.voterId || 'VTR').replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanName = (options.voter.fullName || options.voter.name || 'Voter').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `VOTER_ACCREDITATION_${cleanId}_${cleanName}.pdf`;
  doc.save(filename);
}

/**
 * Generates the PDF document, triggers local download, uploads to server cache for a live link,
 * and opens WhatsApp to the voter's registered contact number with the attached PDF document link and credentials.
 */
export async function sendVoterPdfViaWhatsApp(options: GeneratePdfOptions): Promise<void> {
  const { voter, plainPin, electionTitle, organization } = options;

  // 1. Generate PDF document and blob
  const doc = await generateVoterPdfDocument(options);
  const pdfBlob = doc.output('blob');
  const cleanId = (voter.voterId || 'VTR').replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanName = (voter.fullName || voter.name || 'Voter').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `VOTER_ACCREDITATION_${cleanId}_${cleanName}.pdf`;

  // 2. Download the official PDF file directly to the device
  try {
    doc.save(filename);
  } catch (saveErr) {
    console.warn('Direct PDF save notice:', saveErr);
  }

  // 3. Upload to server PDF cache for a direct document URL
  const voterKey = voter.id || voter.voterId || cleanId;
  const onlinePdfUrl = `${window.location.origin}/api/voters/${encodeURIComponent(voterKey)}/pdf`;
  try {
    const pdfBase64 = doc.output('datauristring');
    await fetch(`/api/voters/${encodeURIComponent(voterKey)}/pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pdfBase64, filename }),
    });
  } catch (uploadErr) {
    console.warn('Could not cache PDF on server, using direct URL fallback:', uploadErr);
  }

  // 4. Format the voter's registered contact number into standard WhatsApp international format
  const rawPhone = voter.phoneNumber || voter.phone || '';
  let cleanPhone = '';
  if (rawPhone) {
    const nigerianFormatted = formatNigerianPhone(rawPhone);
    if (nigerianFormatted && nigerianFormatted.startsWith('+')) {
      cleanPhone = nigerianFormatted.substring(1).replace(/\D/g, '');
    } else {
      cleanPhone = rawPhone.replace(/\D/g, '');
    }
  }

  const effectivePin = plainPin || voter.pin || '------';
  const portalUrl = window.location.origin;

  // 5. If Web Share API supports file attachments (Mobile Android/iOS/Safari/Chrome), offer direct file share
  const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
    try {
      await navigator.share({
        files: [pdfFile],
        title: `Official Voter Accreditation - ${voter.fullName || voter.name || 'Voter'}`,
        text: `G-VOX APPLICATION - OFFICIAL VOTER ACCREDITATION\nVoter ID: ${voter.voterId}\nConfidential PIN: ${effectivePin}\nPortal: ${portalUrl}\nDocument: ${filename}`,
      });
      return;
    } catch (shareErr: any) {
      if (shareErr.name !== 'AbortError') {
        console.log('Native share notice, falling back to direct WhatsApp link:', shareErr);
      }
    }
  }

  // 6. Direct WhatsApp message dispatched to registered contact number with attached PDF link
  const message = [
    `*G-VOX APPLICATION*`,
    `*${(organization || 'G-VOX APPLICATION').toUpperCase()}*`,
    `*OFFICIAL VOTER ACCREDITATION SLIP*`,
    ``,
    `Hello *${voter.fullName || voter.name || 'Voter'}*,`,
    ``,
    `Your official voter accreditation PDF document with your registered passport photograph and secure credentials has been certified.`,
    ``,
    `📄 *ATTACHED OFFICIAL PDF DOCUMENT:*`,
    `${onlinePdfUrl}`,
    ``,
    `📋 *Official Voter ID:* ${voter.voterId || 'N/A'}`,
    `🔑 *Confidential Voting PIN:* ${effectivePin}`,
    `🏛️ *Polling Unit / Dept:* ${voter.department || 'General Electoral Roll'}`,
    `🗳️ *Election:* ${electionTitle || 'General Election'}`,
    ``,
    `🌐 *G-VOX Portal:*`,
    `${portalUrl}`,
    ``,
    `⚠️ *Important Instructions:*`,
    `1. Click the official document link above to view your accredited PDF slip with your live passport photo.`,
    `2. The slip has also been downloaded directly to your device as *${filename}*.`,
    `3. Keep your 6-digit PIN confidential. Your passport photograph will appear on your ballot upon login to confirm your identity.`,
  ].join('\n');

  const waUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;

  window.open(waUrl, '_blank');
}

/**
 * Uses Web Share API if supported to share the actual PDF file directly,
 * otherwise downloads the PDF and opens WhatsApp.
 */
export async function shareOrSendVoterPdf(options: GeneratePdfOptions): Promise<void> {
  await sendVoterPdfViaWhatsApp(options);
}
