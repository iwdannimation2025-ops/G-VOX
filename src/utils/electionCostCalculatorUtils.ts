import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export type ServiceChargeMethod = 'fixed' | 'percentage' | 'combined';
export type PercentageCalculationBasis = 'total_sms_expense' | 'core_sms_expense' | 'custom_base';
export type ContractPricingMode = 'estimate' | 'agreed';

export interface ElectionCostInputs {
  // A. Election Information
  organizationName: string;
  electionTitle: string;
  electionType: string;
  customElectionType: string;
  estimatedVoters: string;
  electionDate: string;
  numberOfTeamLeads: string;

  // B. SMS Cost Configuration
  smsProviderName: string;
  costPerSmsPage: string;
  allowFractionalPages: boolean;
  smsPerVoter: string;
  smsPerTeamLead: string;
  extraSmsAllowancePages: string;
  emergencySmsBudget: string;

  // C. G-VOX Service Charge
  serviceChargeMethod: ServiceChargeMethod;
  fixedServiceCharge: string;
  percentageServiceCharge: string;
  percentageBasis: PercentageCalculationBasis;
  customPercentageBase: string;
}

export interface ElectionCostBreakdown {
  estimatedVoters: number;
  numberOfTeamLeads: number;
  costPerSmsPage: number;
  smsPerVoter: number;
  smsPerTeamLead: number;
  extraSmsAllowancePages: number;
  emergencySmsBudget: number;

  totalVoterSmsPages: number;
  voterSmsCost: number;
  totalTeamLeadSmsPages: number;
  teamLeadSmsCost: number;
  plannedCoreSmsPages: number;
  plannedCoreSmsCost: number;

  extraSmsCost: number;
  totalContingencyProvision: number;

  totalBillableSmsPages: number;
  totalSmsExpense: number;

  serviceChargeMethod: ServiceChargeMethod;
  fixedServiceChargeAmount: number;
  percentageRate: number;
  percentageBasis: PercentageCalculationBasis;
  percentageBaseAmount: number;
  percentageServiceChargeAmount: number;
  totalServiceCharge: number;

  finalElectionRunningCost: number;
}

export interface QuotationDocumentConfig {
  referenceNumber: string;
  quotationDate: string;
  validityPeriod: string;
  paymentTerms: string;
  preparedBy: string;
  clientRepresentative: string;
  notes: string;
}

export interface ContractClause {
  id: string;
  number: number;
  title: string;
  body: string;
}

export interface ContractDocumentConfig {
  agreementReference: string;
  agreementDate: string;
  pricingMode: ContractPricingMode;
  gvoxLegalEntity: string;
  gvoxAddress: string;
  clientAddress: string;
  clientSignatoryName: string;
  clientSignatoryTitle: string;
  gvoxSignatoryName: string;
  gvoxSignatoryTitle: string;
  paymentTermsSummary: string;
  clauses: ContractClause[];
}

export const DEFAULT_ELECTION_TYPES = [
  'Association / Professional Body Election',
  'Community / Town Union Election',
  'Institutional / Student Union Election',
  'Corporate / Cooperative AGM Election',
  'Political Party Primary / Congress',
  'Religious / Faith Organization Election',
  'Custom / Other',
] as const;

export const DEFAULT_SMS_PROVIDERS = [
  'SMSLive247',
  'Termii',
  'BulkSMS Nigeria',
  'Africa’s Talking',
  'Custom SMS Provider',
] as const;

export const CONTINGENCY_QUOTATION_NOTE =
  'The additional SMS contingency allowance represents a financial provision for unforeseen communication requirements and may be adjusted based on actual usage.';

export function createInitialCostInputs(): ElectionCostInputs {
  return {
    organizationName: '',
    electionTitle: '',
    electionType: DEFAULT_ELECTION_TYPES[0],
    customElectionType: '',
    estimatedVoters: '',
    electionDate: '',
    numberOfTeamLeads: '',

    smsProviderName: 'SMSLive247',
    costPerSmsPage: '',
    allowFractionalPages: false,
    smsPerVoter: '',
    smsPerTeamLead: '',
    extraSmsAllowancePages: '',
    emergencySmsBudget: '',

    serviceChargeMethod: 'fixed',
    fixedServiceCharge: '',
    percentageServiceCharge: '',
    percentageBasis: 'total_sms_expense',
    customPercentageBase: '',
  };
}

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundPages(value: number, allowFractional: boolean): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (!allowFractional) return Math.floor(value);
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function parseNonNegativeNumber(raw: string, allowDecimal = true): number {
  const cleaned = String(raw ?? '').replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return allowDecimal ? parsed : Math.floor(parsed);
}

/**
 * Sanitizes controlled numeric text input so negative signs, scientific notation,
 * or invalid characters are never accepted.
 */
export function sanitizeNumericInput(
  raw: string,
  options: { allowDecimal: boolean; maxDecimals?: number }
): string {
  const { allowDecimal, maxDecimals = 2 } = options;
  if (!raw) return '';
  let filtered = raw.replace(allowDecimal ? /[^0-9.]/g : /[^0-9]/g, '');
  if (allowDecimal) {
    const firstDot = filtered.indexOf('.');
    if (firstDot !== -1) {
      const head = filtered.slice(0, firstDot + 1);
      const tail = filtered
        .slice(firstDot + 1)
        .replace(/\./g, '')
        .slice(0, maxDecimals);
      filtered = `${head}${tail}`;
    }
  }
  // Normalize leading zeroes unless followed by decimal point
  if (filtered.length > 1 && filtered.startsWith('0') && !filtered.startsWith('0.')) {
    filtered = filtered.replace(/^0+/, '') || '0';
  }
  return filtered;
}

export function formatNaira(amount: number): string {
  const safe = roundCurrency(amount);
  return `₦${safe.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * jsPDF built-in Helvetica uses WinAnsi encoding which cannot render the Unicode
 * Naira glyph (₦). Use standard ISO code NGN in PDF vector text for guaranteed legibility.
 */
export function formatNairaPdf(amount: number): string {
  const safe = roundCurrency(amount);
  return `NGN ${safe.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCount(value: number, allowDecimals = false): string {
  if (!Number.isFinite(value)) return '0';
  const isWhole = Math.abs(value - Math.round(value)) < 0.0001;
  if (!allowDecimals || isWhole) {
    return Math.round(value).toLocaleString('en-NG');
  }
  return value.toLocaleString('en-NG', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export function resolveElectionType(inputs: ElectionCostInputs): string {
  if (inputs.electionType === 'Custom / Other') {
    return inputs.customElectionType.trim() || 'Custom Election';
  }
  return inputs.electionType || 'General Election';
}

export function calculateElectionCost(inputs: ElectionCostInputs): ElectionCostBreakdown {
  const estimatedVoters = parseNonNegativeNumber(inputs.estimatedVoters, false);
  const numberOfTeamLeads = parseNonNegativeNumber(inputs.numberOfTeamLeads, false);
  const costPerSmsPage = roundCurrency(parseNonNegativeNumber(inputs.costPerSmsPage, true));

  const smsPerVoter = roundPages(
    parseNonNegativeNumber(inputs.smsPerVoter, inputs.allowFractionalPages),
    inputs.allowFractionalPages
  );
  const smsPerTeamLead = roundPages(
    parseNonNegativeNumber(inputs.smsPerTeamLead, inputs.allowFractionalPages),
    inputs.allowFractionalPages
  );
  const extraSmsAllowancePages = roundPages(
    parseNonNegativeNumber(inputs.extraSmsAllowancePages, inputs.allowFractionalPages),
    inputs.allowFractionalPages
  );
  const emergencySmsBudget = roundCurrency(
    parseNonNegativeNumber(inputs.emergencySmsBudget, true)
  );

  // A. Voter SMS Cost
  const totalVoterSmsPages = roundPages(
    estimatedVoters * smsPerVoter,
    inputs.allowFractionalPages
  );
  const voterSmsCost = roundCurrency(totalVoterSmsPages * costPerSmsPage);

  // B. Team Lead SMS Cost
  const totalTeamLeadSmsPages = roundPages(
    numberOfTeamLeads * smsPerTeamLead,
    inputs.allowFractionalPages
  );
  const teamLeadSmsCost = roundCurrency(totalTeamLeadSmsPages * costPerSmsPage);

  const plannedCoreSmsPages = roundPages(
    totalVoterSmsPages + totalTeamLeadSmsPages,
    inputs.allowFractionalPages
  );
  const plannedCoreSmsCost = roundCurrency(voterSmsCost + teamLeadSmsCost);

  // C. Extra SMS Cost
  const extraSmsCost = roundCurrency(extraSmsAllowancePages * costPerSmsPage);

  // D. Emergency SMS Cost + Contingency summary (counted once only)
  const totalContingencyProvision = roundCurrency(extraSmsCost + emergencySmsBudget);

  // E. Total SMS Expense
  const totalBillableSmsPages = roundPages(
    totalVoterSmsPages + totalTeamLeadSmsPages + extraSmsAllowancePages,
    inputs.allowFractionalPages
  );
  const totalSmsExpense = roundCurrency(
    voterSmsCost + teamLeadSmsCost + extraSmsCost + emergencySmsBudget
  );

  // F. G-VOX Service Charge
  const fixedRaw = roundCurrency(parseNonNegativeNumber(inputs.fixedServiceCharge, true));
  const pctRaw = roundCurrency(parseNonNegativeNumber(inputs.percentageServiceCharge, true));
  const customBaseRaw = roundCurrency(
    parseNonNegativeNumber(inputs.customPercentageBase, true)
  );

  const fixedServiceChargeAmount =
    inputs.serviceChargeMethod === 'fixed' || inputs.serviceChargeMethod === 'combined'
      ? fixedRaw
      : 0;

  const percentageRate =
    inputs.serviceChargeMethod === 'percentage' || inputs.serviceChargeMethod === 'combined'
      ? pctRaw
      : 0;

  let percentageBaseAmount = totalSmsExpense;
  if (inputs.percentageBasis === 'core_sms_expense') {
    percentageBaseAmount = plannedCoreSmsCost;
  } else if (inputs.percentageBasis === 'custom_base') {
    percentageBaseAmount = customBaseRaw;
  }

  const percentageServiceChargeAmount =
    inputs.serviceChargeMethod === 'percentage' || inputs.serviceChargeMethod === 'combined'
      ? roundCurrency((percentageBaseAmount * percentageRate) / 100)
      : 0;

  const totalServiceCharge = roundCurrency(
    fixedServiceChargeAmount + percentageServiceChargeAmount
  );

  // G. Final Election Running Cost
  const finalElectionRunningCost = roundCurrency(totalSmsExpense + totalServiceCharge);

  return {
    estimatedVoters,
    numberOfTeamLeads,
    costPerSmsPage,
    smsPerVoter,
    smsPerTeamLead,
    extraSmsAllowancePages,
    emergencySmsBudget,
    totalVoterSmsPages,
    voterSmsCost,
    totalTeamLeadSmsPages,
    teamLeadSmsCost,
    plannedCoreSmsPages,
    plannedCoreSmsCost,
    extraSmsCost,
    totalContingencyProvision,
    totalBillableSmsPages,
    totalSmsExpense,
    serviceChargeMethod: inputs.serviceChargeMethod,
    fixedServiceChargeAmount,
    percentageRate,
    percentageBasis: inputs.percentageBasis,
    percentageBaseAmount,
    percentageServiceChargeAmount,
    totalServiceCharge,
    finalElectionRunningCost,
  };
}

export function generateLocalReferenceNumber(prefix: 'GVX-QT' | 'GVX-SA'): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `${prefix}-${y}${m}${d}-${rand}`;
}

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function formatDisplayDate(dateStr?: string): string {
  if (!dateStr) return 'To Be Confirmed';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-NG', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function describeServiceChargeMethod(breakdown: ElectionCostBreakdown): string {
  if (breakdown.serviceChargeMethod === 'fixed') {
    return `Fixed G-VOX Service Fee (${formatNaira(breakdown.fixedServiceChargeAmount)})`;
  }
  const basisLabel =
    breakdown.percentageBasis === 'total_sms_expense'
      ? 'Total SMS Expense'
      : breakdown.percentageBasis === 'core_sms_expense'
      ? 'Planned Core SMS Expense'
      : 'Custom Calculation Base';

  if (breakdown.serviceChargeMethod === 'percentage') {
    return `${breakdown.percentageRate}% of ${basisLabel} (${formatNaira(breakdown.percentageBaseAmount)})`;
  }
  return `Fixed (${formatNaira(breakdown.fixedServiceChargeAmount)}) + ${breakdown.percentageRate}% of ${basisLabel}`;
}

export function buildDefaultContractConfig(
  inputs: ElectionCostInputs,
  breakdown: ElectionCostBreakdown,
  adminName: string
): ContractDocumentConfig {
  const clientName = inputs.organizationName.trim() || '[Client Organization Name]';
  const electionTitle = inputs.electionTitle.trim() || '[Election Title]';
  const electionType = resolveElectionType(inputs);
  const electionDateLabel = formatDisplayDate(inputs.electionDate);
  const providerName = inputs.smsProviderName.trim() || 'SMSLive247';
  const todayIso = getTodayIsoDate();
  const agreementRef = generateLocalReferenceNumber('GVX-SA');

  const paymentTermsSummary =
    '100% of estimated SMS communication funds and 70% of G-VOX service charges payable prior to voter onboarding; remaining 30% service balance payable prior to election commencement, with post-election reconciliation of any unused contingency funds.';

  const clauses: ContractClause[] = [
    {
      id: 'clause-1',
      number: 1,
      title: 'Parties to the Agreement',
      body: `This Election Service Agreement ("Agreement") is entered into on ${formatDisplayDate(todayIso)} between G-VOX Digital Voting Platform ("G-VOX", the Service Provider) and ${clientName} ("the Client Organization"), collectively referred to as "the Parties".`,
    },
    {
      id: 'clause-2',
      number: 2,
      title: 'Description of the Election Services',
      body: `G-VOX shall deploy, configure, and administer electronic voting infrastructure and automated voter communication workflows for the ${electionTitle} (${electionType}), tentatively scheduled for ${electionDateLabel}.`,
    },
    {
      id: 'clause-3',
      number: 3,
      title: 'Scope of G-VOX Services',
      body: `The scope of G-VOX services encompasses electoral portal provisioning, voter roll accreditation and credential issuance, encrypted ballot submission and tallying, real-time administrative monitoring, team lead coordination tools, and SMS communication dispatch integration.`,
    },
    {
      id: 'clause-4',
      number: 4,
      title: 'Estimated Number of Voters',
      body: `The financial projections under this Agreement are prepared on the basis of an estimated ${formatCount(breakdown.estimatedVoters)} registered voters and ${formatCount(breakdown.numberOfTeamLeads)} designated Electoral Team Leads. Final SMS consumption remains proportional to the verified voter register.`,
    },
    {
      id: 'clause-5',
      number: 5,
      title: 'SMS Communication Arrangements',
      body: `Electoral SMS notifications (registration confirmations, login credentials/PINs, commencement notices, voting reminders, and official broadcasts) shall be routed via ${providerName} at a projected rate of ${formatNaira(breakdown.costPerSmsPage)} per billable SMS page (160 GSM-7 characters per standard page / 1 SMS credit). Provisioned quantities are ${formatCount(breakdown.smsPerVoter, true)} SMS page(s) per voter (${formatCount(breakdown.totalVoterSmsPages, true)} total voter pages) and ${formatCount(breakdown.smsPerTeamLead, true)} SMS page(s) per Team Lead (${formatCount(breakdown.totalTeamLeadSmsPages, true)} total Team Lead pages).`,
    },
    {
      id: 'clause-6',
      number: 6,
      title: 'Financial Breakdown',
      body: `Estimated Voter SMS Expense: ${formatNaira(breakdown.voterSmsCost)} | Estimated Team Lead SMS Expense: ${formatNaira(breakdown.teamLeadSmsCost)} | Extra SMS Contingency Pages (${formatCount(breakdown.extraSmsAllowancePages, true)} pages): ${formatNaira(breakdown.extraSmsCost)} | Additional Emergency SMS Budget: ${formatNaira(breakdown.emergencySmsBudget)} | Total Estimated SMS Expense: ${formatNaira(breakdown.totalSmsExpense)} | G-VOX Service Charges (${describeServiceChargeMethod(breakdown)}): ${formatNaira(breakdown.totalServiceCharge)}.`,
    },
    {
      id: 'clause-7',
      number: 7,
      title: 'Estimated Election Running Cost Schedule',
      body: `Based on current projections, the Total Estimated Election Running Cost is ${formatNaira(breakdown.finalElectionRunningCost)}. IMPORTANT NOTICE: Figures stated herein constitute a financial estimate generated from current voter and SMS parameters and do not constitute a fixed, binding contractual price unless expressly confirmed as a Fixed Agreed Price in writing by both Parties.`,
    },
    {
      id: 'clause-8',
      number: 8,
      title: 'Additional SMS Contingency Provisions',
      body: `An Additional SMS Contingency Allowance totaling ${formatNaira(breakdown.totalContingencyProvision)} (${formatNaira(breakdown.extraSmsCost)} for ${formatCount(breakdown.extraSmsAllowancePages, true)} reserve SMS pages plus ${formatNaira(breakdown.emergencySmsBudget)} emergency SMS budget) is provisioned strictly for unforeseen electoral communications. ${CONTINGENCY_QUOTATION_NOTE}`,
    },
    {
      id: 'clause-9',
      number: 9,
      title: 'Payment Terms',
      body: paymentTermsSummary,
    },
    {
      id: 'clause-10',
      number: 10,
      title: 'Responsibilities of G-VOX',
      body: `G-VOX shall maintain secure platform uptime during the agreed voting window, safeguard voter authentication and cryptographic ballot integrity, execute scheduled SMS dispatches through the configured gateway, and deliver certified electronic election result sheets and audit summaries upon conclusion of polls.`,
    },
    {
      id: 'clause-11',
      number: 11,
      title: 'Responsibilities of the Client Organization',
      body: `The Client Organization shall supply accurate and lawfully verified voter records, valid mobile phone numbers, official candidate profiles and position rules, timely electoral calendar confirmations, and timely settlement of approved SMS funding and G-VOX service charges.`,
    },
    {
      id: 'clause-12',
      number: 12,
      title: 'Election Confidentiality and Data Protection',
      body: `Both Parties shall uphold strict confidentiality over voter registers, personal contact details, PIN/authentication secrets, and ballot secrecy. G-VOX shall enforce one-person-one-vote cryptographic isolation so that individual ballot selections remain confidential and are never transmitted via SMS or disclosed in ordinary logs.`,
    },
    {
      id: 'clause-13',
      number: 13,
      title: 'Conditions for Additional Charges',
      body: `Material increases in verified voter counts beyond ${formatCount(breakdown.estimatedVoters)}, supplementary bulk SMS campaigns exceeding provisioned SMS pages, multi-page message expansion beyond 160 characters per message, third-party telecom tariff adjustments, or Client-requested schedule extensions shall be billed transparently at actual provider rates plus applicable agreed service terms.`,
    },
    {
      id: 'clause-14',
      number: 14,
      title: 'Agreement Acceptance and Signatures',
      body: `By signing below, the duly authorized representatives of the Client Organization and G-VOX acknowledge that they have reviewed the scope, pricing schedule, contingency provisions, and operational responsibilities set forth in this Agreement.`,
    },
  ];

  return {
    agreementReference: agreementRef,
    agreementDate: todayIso,
    pricingMode: 'estimate',
    gvoxLegalEntity: 'G-VOX Digital Voting Platform',
    gvoxAddress: 'Electoral Technology & Systems Operations Office, Nigeria',
    clientAddress: 'Client Headquarters / Administrative Secretariat',
    clientSignatoryName: '',
    clientSignatoryTitle: 'Authorized Client Representative',
    gvoxSignatoryName: adminName || 'Super Administrator',
    gvoxSignatoryTitle: 'Authorized G-VOX Representative',
    paymentTermsSummary,
    clauses,
  };
}

export function escapeHtml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Prints an already-rendered DOM document element via the isolated #gvox-print-portal-root
 * without invoking window.open or printing dashboard navigation chrome.
 */
export async function printGvoxDocumentElement(elementId: string): Promise<void> {
  if (typeof window === 'undefined' || typeof window.print !== 'function') {
    throw new Error('Printing is not supported in this browser environment.');
  }
  const sourceEl = document.getElementById(elementId);
  if (!sourceEl || !sourceEl.textContent?.trim()) {
    throw new Error('Document preview is not ready for printing yet.');
  }

  const staleRoot = document.getElementById('gvox-print-portal-root');
  if (staleRoot) staleRoot.remove();

  const portalRoot = document.createElement('div');
  portalRoot.id = 'gvox-print-portal-root';
  portalRoot.setAttribute('aria-hidden', 'true');

  const clone = sourceEl.cloneNode(true) as HTMLElement;
  clone.removeAttribute('id');
  clone.classList.add('gvox-print-document');
  clone.style.boxShadow = 'none';
  clone.style.margin = '0 auto';
  clone.style.border = 'none';

  portalRoot.appendChild(clone);
  document.body.appendChild(portalRoot);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.removeEventListener('afterprint', cleanup);
    document.body.classList.remove('gvox-printing-document');
    if (portalRoot.parentNode) {
      portalRoot.parentNode.removeChild(portalRoot);
    }
  };

  if (document.fonts && document.fonts.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => setTimeout(resolve, 1200)),
    ]);
  }

  document.body.classList.add('gvox-printing-document');
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

  window.addEventListener('afterprint', cleanup, { once: true });
  setTimeout(cleanup, 30000);

  window.print();
}

export function exportQuotationPdf(
  inputs: ElectionCostInputs,
  breakdown: ElectionCostBreakdown,
  quote: QuotationDocumentConfig
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const clientName = inputs.organizationName.trim() || 'Client Organization';
  const electionTitle = inputs.electionTitle.trim() || 'Electronic Election';
  const electionType = resolveElectionType(inputs);
  const providerName = inputs.smsProviderName.trim() || 'SMSLive247';

  // Orange top brand header banner
  doc.setFillColor(243, 107, 20);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setFillColor(217, 90, 11);
  doc.rect(0, 28, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('G-VOX', margin, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('G-VOX DIGITAL VOTING PLATFORM  |  ELECTION COST QUOTATION', margin, 19);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`REF: ${quote.referenceNumber}`, pageWidth - margin, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Issue Date: ${formatDisplayDate(quote.quotationDate)}`, pageWidth - margin, 19, {
    align: 'right',
  });

  // Client & Election Metadata Box
  let y = 37;
  doc.setFillColor(255, 241, 230);
  doc.setDrawColor(243, 107, 20);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, y, contentWidth, 34, 2, 2, 'FD');

  doc.setTextColor(194, 81, 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('PREPARED FOR (CLIENT ORGANIZATION)', margin + 4, y + 6);
  doc.text('ELECTION PROFILE & SCALE', margin + contentWidth / 2 + 4, y + 6);

  doc.setTextColor(17, 17, 17);
  doc.setFontSize(10);
  doc.text(clientName, margin + 4, y + 12.5, { maxWidth: contentWidth / 2 - 8 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Election Title: ${electionTitle}`, margin + 4, y + 19, {
    maxWidth: contentWidth / 2 - 8,
  });
  doc.text(`Election Type: ${electionType}`, margin + 4, y + 25, {
    maxWidth: contentWidth / 2 - 8,
  });
  doc.text(`Election Date: ${formatDisplayDate(inputs.electionDate)}`, margin + 4, y + 30.5);

  doc.setFont('helvetica', 'normal');
  doc.text(`Estimated Voters: ${formatCount(breakdown.estimatedVoters)}`, margin + contentWidth / 2 + 4, y + 12.5);
  doc.text(`Team Leads: ${formatCount(breakdown.numberOfTeamLeads)}`, margin + contentWidth / 2 + 4, y + 18.5);
  doc.text(`SMS Provider: ${providerName}`, margin + contentWidth / 2 + 4, y + 24.5);
  doc.text(`Rate / SMS Page: ${formatNairaPdf(breakdown.costPerSmsPage)}`, margin + contentWidth / 2 + 4, y + 30.5);

  y += 40;

  // Section 1: Estimated SMS Consumption & Contingency Breakdown
  doc.setTextColor(17, 17, 17);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('1. Estimated SMS Communication & Contingency Breakdown (Currency: Nigerian Naira / NGN)', margin, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: {
      fillColor: [243, 107, 20],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    bodyStyles: {
      textColor: [17, 17, 17],
      fontSize: 8.5,
    },
    columnStyles: {
      0: { cellWidth: 68 },
      1: { cellWidth: 46 },
      2: { cellWidth: 32, halign: 'right' },
      3: { cellWidth: 36, halign: 'right', fontStyle: 'bold' },
    },
    head: [['Cost Component', 'Calculation Basis', 'Pages / Qty', 'Estimated Amount']],
    body: [
      [
        'Voter SMS Communication',
        `${formatCount(breakdown.estimatedVoters)} voters x ${formatCount(breakdown.smsPerVoter, true)} SMS page(s)`,
        `${formatCount(breakdown.totalVoterSmsPages, true)} pages`,
        formatNairaPdf(breakdown.voterSmsCost),
      ],
      [
        'Team Lead Communication Expenses',
        `${formatCount(breakdown.numberOfTeamLeads)} leads x ${formatCount(breakdown.smsPerTeamLead, true)} SMS page(s)`,
        `${formatCount(breakdown.totalTeamLeadSmsPages, true)} pages`,
        formatNairaPdf(breakdown.teamLeadSmsCost),
      ],
      [
        'Additional SMS Contingency Allowance (Reserve Pages)',
        `Provision @ ${formatNairaPdf(breakdown.costPerSmsPage)} / page`,
        `${formatCount(breakdown.extraSmsAllowancePages, true)} pages`,
        formatNairaPdf(breakdown.extraSmsCost),
      ],
      [
        'Emergency SMS Budget Provision',
        'Manual unforeseen SMS reserve allocation',
        'Lump Provision',
        formatNairaPdf(breakdown.emergencySmsBudget),
      ],
      [
        { content: 'TOTAL ESTIMATED SMS EXPENSE (Consumption + Provisions)', colSpan: 2, styles: { fontStyle: 'bold', fillColor: [255, 241, 230] } },
        { content: `${formatCount(breakdown.totalBillableSmsPages, true)} pages`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [255, 241, 230] } },
        { content: formatNairaPdf(breakdown.totalSmsExpense), styles: { fontStyle: 'bold', halign: 'right', fillColor: [255, 241, 230], textColor: [194, 81, 10] } },
      ],
    ],
  });

  y = (doc as any).lastAutoTable.finalY + 7;

  // Section 2: G-VOX Service Charges & Grand Total
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(17, 17, 17);
  doc.text('2. G-VOX Platform & Service Charges vs. Total Election Running Cost', margin, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: {
      fillColor: [17, 17, 17],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    bodyStyles: {
      textColor: [17, 17, 17],
      fontSize: 8.5,
    },
    columnStyles: {
      0: { cellWidth: 72 },
      1: { cellWidth: 74 },
      2: { cellWidth: 36, halign: 'right', fontStyle: 'bold' },
    },
    head: [['Summary Line', 'Method / Distinction', 'Amount']],
    body: [
      [
        'A. Estimated SMS Consumption & Contingency Provisions',
        'Gateway SMS pages + contingency allocation (pass-through)',
        formatNairaPdf(breakdown.totalSmsExpense),
      ],
      [
        'B. G-VOX Service Charges',
        describeServiceChargeMethod(breakdown).replace(/₦/g, 'NGN '),
        formatNairaPdf(breakdown.totalServiceCharge),
      ],
      [
        {
          content: 'FINAL ESTIMATED ELECTION RUNNING COST (A + B)',
          colSpan: 2,
          styles: { fontStyle: 'bold', fillColor: [243, 107, 20], textColor: [255, 255, 255], fontSize: 9.5 },
        },
        {
          content: formatNairaPdf(breakdown.finalElectionRunningCost),
          styles: { fontStyle: 'bold', halign: 'right', fillColor: [243, 107, 20], textColor: [255, 255, 255], fontSize: 9.5 },
        },
      ],
    ],
  });

  y = (doc as any).lastAutoTable.finalY + 6;

  // Contingency Note Callout
  doc.setFillColor(255, 241, 230);
  doc.setDrawColor(243, 107, 20);
  doc.roundedRect(margin, y, contentWidth, 16, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(194, 81, 10);
  doc.text('ADDITIONAL SMS CONTINGENCY ALLOWANCE NOTE:', margin + 3.5, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(17, 17, 17);
  doc.text(CONTINGENCY_QUOTATION_NOTE, margin + 3.5, y + 10.5, { maxWidth: contentWidth - 7 });

  y += 22;

  // Validity & Payment Terms
  if (y + 52 > pageHeight - 16) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(17, 17, 17);
  doc.text(`Quotation Validity Period: ${quote.validityPeriod}`, margin, y);
  y += 5.5;
  doc.text('Payment Terms:', margin, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const termsLines = doc.splitTextToSize(quote.paymentTerms, contentWidth);
  doc.text(termsLines, margin, y);
  y += termsLines.length * 4.2 + 4;

  if (quote.notes.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.text('Additional Notes:', margin, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    const noteLines = doc.splitTextToSize(quote.notes.trim(), contentWidth);
    doc.text(noteLines, margin, y);
    y += noteLines.length * 4.2 + 4;
  }

  // Signature Section
  if (y + 30 > pageHeight - 14) {
    doc.addPage();
    y = 20;
  }
  y = Math.max(y + 4, pageHeight - 48);
  doc.setDrawColor(243, 107, 20);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  const colW = (contentWidth - 12) / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('AUTHORIZED CLIENT ACCEPTANCE', margin, y);
  doc.text('FOR: G-VOX DIGITAL VOTING PLATFORM', margin + colW + 12, y);

  y += 14;
  doc.setDrawColor(120, 120, 120);
  doc.line(margin, y, margin + colW, y);
  doc.line(margin + colW + 12, y, pageWidth - margin, y);

  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    `Name / Title: ${quote.clientRepresentative.trim() || '__________________________'}    Date: __________`,
    margin,
    y
  );
  doc.text(
    `Prepared By: ${quote.preparedBy.trim() || 'Super Administrator'}    Date: ${formatDisplayDate(quote.quotationDate)}`,
    margin + colW + 12,
    y
  );

  // Page footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 110);
    doc.text(
      `G-VOX Election Cost Quotation · ${quote.referenceNumber} · Page ${p} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 7,
      { align: 'center' }
    );
  }

  doc.save(`G-VOX_Quotation_${quote.referenceNumber}.pdf`);
}

export function exportContractPdf(
  inputs: ElectionCostInputs,
  breakdown: ElectionCostBreakdown,
  contract: ContractDocumentConfig
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;

  const clientName = inputs.organizationName.trim() || '[Client Organization]';
  const electionTitle = inputs.electionTitle.trim() || '[Election Title]';
  const pricingBannerLabel =
    contract.pricingMode === 'agreed'
      ? 'TOTAL AGREED ELECTION RUNNING COST'
      : 'TOTAL ESTIMATED ELECTION RUNNING COST (NON-BINDING ESTIMATE)';

  // Top Orange Banner
  doc.setFillColor(243, 107, 20);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(217, 90, 11);
  doc.rect(0, 26, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('G-VOX ELECTION SERVICE AGREEMENT', margin, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`${contract.gvoxLegalEntity}  ·  ${electionTitle}`, margin, 19);
  doc.setFont('helvetica', 'bold');
  doc.text(`REF: ${contract.agreementReference}`, pageWidth - margin, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${formatDisplayDate(contract.agreementDate)}`, pageWidth - margin, 19, {
    align: 'right',
  });

  let y = 35;
  doc.setFillColor(255, 241, 230);
  doc.setDrawColor(243, 107, 20);
  doc.roundedRect(margin, y, contentWidth, 20, 1.5, 1.5, 'FD');
  doc.setTextColor(194, 81, 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(pricingBannerLabel, margin + 4, y + 6);
  doc.setTextColor(17, 17, 17);
  doc.setFontSize(12);
  doc.text(formatNairaPdf(breakdown.finalElectionRunningCost), margin + 4, y + 13.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    `Client: ${clientName}  |  Estimated Voters: ${formatCount(breakdown.estimatedVoters)}  |  SMS Expense: ${formatNairaPdf(breakdown.totalSmsExpense)}  |  Service Charge: ${formatNairaPdf(breakdown.totalServiceCharge)}`,
    margin + 48,
    y + 13.5,
    { maxWidth: contentWidth - 52 }
  );

  y += 27;

  for (const clause of contract.clauses) {
    const headingText = `${clause.number}. ${clause.title.toUpperCase()}`;
    const bodyLines = doc.splitTextToSize(clause.body.replace(/₦/g, 'NGN '), contentWidth);
    const neededHeight = 6 + bodyLines.length * 4.3 + 4;

    if (y + neededHeight > pageHeight - 18) {
      doc.addPage();
      y = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(217, 90, 11);
    doc.text(headingText, margin, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(17, 17, 17);
    doc.text(bodyLines, margin, y);
    y += bodyLines.length * 4.3 + 4;
  }

  // Schedule Summary Table
  if (y + 44 > pageHeight - 18) {
    doc.addPage();
    y = 18;
  }
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: [243, 107, 20], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [17, 17, 17] },
    columnStyles: { 0: { cellWidth: 96 }, 1: { cellWidth: 40, halign: 'right' }, 2: { cellWidth: 44, halign: 'right', fontStyle: 'bold' } },
    head: [['Schedule Item', 'Quantity / Basis', 'Amount (NGN)']],
    body: [
      ['Voter SMS Communication', `${formatCount(breakdown.totalVoterSmsPages, true)} pages`, formatNairaPdf(breakdown.voterSmsCost)],
      ['Team Lead SMS Communication', `${formatCount(breakdown.totalTeamLeadSmsPages, true)} pages`, formatNairaPdf(breakdown.teamLeadSmsCost)],
      ['Additional SMS Contingency Pages', `${formatCount(breakdown.extraSmsAllowancePages, true)} pages`, formatNairaPdf(breakdown.extraSmsCost)],
      ['Emergency SMS Reserve Budget', 'Unforeseen provision', formatNairaPdf(breakdown.emergencySmsBudget)],
      ['G-VOX Service Charges', describeServiceChargeMethod(breakdown).replace(/₦/g, 'NGN '), formatNairaPdf(breakdown.totalServiceCharge)],
      [
        { content: pricingBannerLabel, colSpan: 2, styles: { fontStyle: 'bold', fillColor: [255, 241, 230], textColor: [194, 81, 10] } },
        { content: formatNairaPdf(breakdown.finalElectionRunningCost), styles: { fontStyle: 'bold', halign: 'right', fillColor: [255, 241, 230], textColor: [194, 81, 10] } },
      ],
    ],
  });

  y = (doc as any).lastAutoTable.finalY + 10;

  if (y + 42 > pageHeight - 14) {
    doc.addPage();
    y = 22;
  }

  const colW = (contentWidth - 14) / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(17, 17, 17);
  doc.text(`FOR: ${clientName.toUpperCase()}`, margin, y, { maxWidth: colW });
  doc.text(`FOR: ${contract.gvoxLegalEntity.toUpperCase()}`, margin + colW + 14, y, { maxWidth: colW });

  y += 16;
  doc.setDrawColor(120, 120, 120);
  doc.line(margin, y, margin + colW, y);
  doc.line(margin + colW + 14, y, pageWidth - margin, y);

  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Name: ${contract.clientSignatoryName.trim() || '________________________'}`, margin, y);
  doc.text(`Name: ${contract.gvoxSignatoryName.trim() || '________________________'}`, margin + colW + 14, y);
  y += 4.5;
  doc.text(`Title: ${contract.clientSignatoryTitle}`, margin, y);
  doc.text(`Title: ${contract.gvoxSignatoryTitle}`, margin + colW + 14, y);
  y += 4.5;
  doc.text('Date / Official Stamp: ___________________', margin, y);
  doc.text(`Date: ${formatDisplayDate(contract.agreementDate)}`, margin + colW + 14, y);

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 110);
    doc.text(
      `G-VOX Election Service Agreement · ${contract.agreementReference} · Page ${p} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 7,
      { align: 'center' }
    );
  }

  doc.save(`G-VOX_Service_Agreement_${contract.agreementReference}.pdf`);
}

export function exportQuotationWord(
  inputs: ElectionCostInputs,
  breakdown: ElectionCostBreakdown,
  quote: QuotationDocumentConfig
): void {
  const clientName = escapeHtml(inputs.organizationName.trim() || 'Client Organization');
  const electionTitle = escapeHtml(inputs.electionTitle.trim() || 'Electronic Election');
  const electionType = escapeHtml(resolveElectionType(inputs));
  const providerName = escapeHtml(inputs.smsProviderName.trim() || 'SMSLive247');
  const electionDate = escapeHtml(formatDisplayDate(inputs.electionDate));
  const quoteDate = escapeHtml(formatDisplayDate(quote.quotationDate));
  const ref = escapeHtml(quote.referenceNumber);

  const html = `
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>G-VOX Election Cost Quotation - ${ref}</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font-family: Calibri, Arial, sans-serif; color: #111111; font-size: 10.5pt; line-height: 1.45; }
  .banner { background-color: #F36B14; color: #FFFFFF; padding: 16px 20px; border-bottom: 4px solid #D95A0B; }
  .banner h1 { margin: 0; font-size: 18pt; letter-spacing: 0.5px; }
  .banner p { margin: 4px 0 0 0; font-size: 9.5pt; }
  .meta-table { width: 100%; border-collapse: collapse; margin-top: 14px; background-color: #FFF1E6; border: 1px solid #F36B14; }
  .meta-table td { padding: 8px 12px; vertical-align: top; border: 1px solid #FFC89E; font-size: 9.5pt; }
  h2 { color: #C2510A; font-size: 11.5pt; margin: 16px 0 6px 0; border-bottom: 1px solid #FFC89E; padding-bottom: 3px; }
  .data-table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  .data-table th { background-color: #F36B14; color: #FFFFFF; text-align: left; padding: 7px 9px; font-size: 9.5pt; border: 1px solid #D95A0B; }
  .data-table td { padding: 7px 9px; border: 1px solid #E5E7EB; font-size: 9.5pt; }
  .num { text-align: right; font-weight: bold; }
  .subtotal { background-color: #FFF1E6; font-weight: bold; }
  .grandtotal { background-color: #F36B14; color: #FFFFFF; font-weight: bold; font-size: 10.5pt; }
  .note-box { background-color: #FFF1E6; border: 1px solid #F36B14; padding: 10px 12px; margin-top: 12px; font-size: 9.5pt; }
  .sig-table { width: 100%; border-collapse: collapse; margin-top: 26px; }
  .sig-table td { width: 50%; padding: 8px 12px 4px 0; vertical-align: top; font-size: 9.5pt; }
  .sig-line { border-top: 1px solid #444444; margin-top: 32px; padding-top: 4px; }
</style>
</head>
<body>
  <div class="banner">
    <h1>G-VOX</h1>
    <p>G-VOX DIGITAL VOTING PLATFORM &mdash; OFFICIAL ELECTION COST QUOTATION</p>
    <p><strong>Quotation Reference:</strong> ${ref} &nbsp;|&nbsp; <strong>Date of Issue:</strong> ${quoteDate}</p>
  </div>

  <table class="meta-table">
    <tr>
      <td width="52%">
        <strong style="color:#C2510A;">CLIENT ORGANIZATION</strong><br />
        <strong>${clientName}</strong><br />
        Election Title: ${electionTitle}<br />
        Election Type: ${electionType}<br />
        Election Date: ${electionDate}
      </td>
      <td width="48%">
        <strong style="color:#C2510A;">ELECTORAL &amp; SMS PARAMETERS</strong><br />
        Estimated Voters: <strong>${escapeHtml(formatCount(breakdown.estimatedVoters))}</strong><br />
        Number of Team Leads: <strong>${escapeHtml(formatCount(breakdown.numberOfTeamLeads))}</strong><br />
        SMS Provider: <strong>${providerName}</strong><br />
        Rate Per SMS Page: <strong>${escapeHtml(formatNaira(breakdown.costPerSmsPage))}</strong>
      </td>
    </tr>
  </table>

  <h2>1. Estimated SMS Communication &amp; Contingency Breakdown</h2>
  <table class="data-table">
    <thead>
      <tr>
        <th>Cost Component</th>
        <th>Calculation Basis</th>
        <th style="text-align:right;">Pages / Qty</th>
        <th style="text-align:right;">Estimated Cost</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Voter SMS Communication</td>
        <td>${escapeHtml(formatCount(breakdown.estimatedVoters))} voters &times; ${escapeHtml(formatCount(breakdown.smsPerVoter, true))} SMS page(s)</td>
        <td class="num">${escapeHtml(formatCount(breakdown.totalVoterSmsPages, true))} pages</td>
        <td class="num">${escapeHtml(formatNaira(breakdown.voterSmsCost))}</td>
      </tr>
      <tr>
        <td>Team Lead Communication Expenses</td>
        <td>${escapeHtml(formatCount(breakdown.numberOfTeamLeads))} team leads &times; ${escapeHtml(formatCount(breakdown.smsPerTeamLead, true))} SMS page(s)</td>
        <td class="num">${escapeHtml(formatCount(breakdown.totalTeamLeadSmsPages, true))} pages</td>
        <td class="num">${escapeHtml(formatNaira(breakdown.teamLeadSmsCost))}</td>
      </tr>
      <tr>
        <td>Additional SMS Contingency Allowance (Reserve Pages)</td>
        <td>Contingency reserve @ ${escapeHtml(formatNaira(breakdown.costPerSmsPage))} / page</td>
        <td class="num">${escapeHtml(formatCount(breakdown.extraSmsAllowancePages, true))} pages</td>
        <td class="num">${escapeHtml(formatNaira(breakdown.extraSmsCost))}</td>
      </tr>
      <tr>
        <td>Emergency SMS Budget Provision</td>
        <td>Manual unforeseen SMS reserve allocation</td>
        <td class="num">Provision</td>
        <td class="num">${escapeHtml(formatNaira(breakdown.emergencySmsBudget))}</td>
      </tr>
      <tr class="subtotal">
        <td colspan="2">Total Estimated SMS Expense (Consumption + Contingency Provisions)</td>
        <td class="num">${escapeHtml(formatCount(breakdown.totalBillableSmsPages, true))} pages</td>
        <td class="num" style="color:#C2510A;">${escapeHtml(formatNaira(breakdown.totalSmsExpense))}</td>
      </tr>
    </tbody>
  </table>

  <h2>2. G-VOX Service Charges &amp; Total Estimated Election Running Cost</h2>
  <table class="data-table">
    <thead>
      <tr>
        <th>Financial Summary Line</th>
        <th>Charge Basis</th>
        <th style="text-align:right;">Amount (₦)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>A. Estimated SMS Consumption &amp; Contingency Allowance</td>
        <td>Gateway SMS traffic &amp; contingency provision</td>
        <td class="num">${escapeHtml(formatNaira(breakdown.totalSmsExpense))}</td>
      </tr>
      <tr>
        <td>B. G-VOX Service Charges</td>
        <td>${escapeHtml(describeServiceChargeMethod(breakdown))}</td>
        <td class="num">${escapeHtml(formatNaira(breakdown.totalServiceCharge))}</td>
      </tr>
      <tr class="grandtotal">
        <td colspan="2">TOTAL ESTIMATED ELECTION RUNNING COST (A + B)</td>
        <td class="num">${escapeHtml(formatNaira(breakdown.finalElectionRunningCost))}</td>
      </tr>
    </tbody>
  </table>

  <div class="note-box">
    <strong style="color:#C2510A;">ADDITIONAL SMS CONTINGENCY ALLOWANCE NOTICE:</strong><br />
    ${escapeHtml(CONTINGENCY_QUOTATION_NOTE)}
  </div>

  <h2>3. Validity &amp; Payment Terms</h2>
  <p><strong>Quotation Validity Period:</strong> ${escapeHtml(quote.validityPeriod)}</p>
  <p><strong>Payment Terms:</strong> ${escapeHtml(quote.paymentTerms)}</p>
  ${quote.notes.trim() ? `<p><strong>Additional Notes:</strong> ${escapeHtml(quote.notes.trim())}</p>` : ''}

  <table class="sig-table">
    <tr>
      <td>
        <strong>AUTHORIZED ACCEPTANCE (CLIENT)</strong>
        <div class="sig-line">
          Name / Title: ${escapeHtml(quote.clientRepresentative.trim() || '___________________________')}<br />
          Signature &amp; Date: ___________________________
        </div>
      </td>
      <td>
        <strong>ISSUED BY G-VOX DIGITAL VOTING PLATFORM</strong>
        <div class="sig-line">
          Prepared By: ${escapeHtml(quote.preparedBy.trim() || 'Super Administrator')}<br />
          Signature &amp; Date: ${quoteDate}
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  triggerBlobDownload(blob, `G-VOX_Quotation_${quote.referenceNumber}.doc`);
}

export function exportContractWord(
  inputs: ElectionCostInputs,
  breakdown: ElectionCostBreakdown,
  contract: ContractDocumentConfig
): void {
  const clientName = escapeHtml(inputs.organizationName.trim() || '[Client Organization]');
  const electionTitle = escapeHtml(inputs.electionTitle.trim() || '[Election Title]');
  const ref = escapeHtml(contract.agreementReference);
  const pricingTitle =
    contract.pricingMode === 'agreed'
      ? 'TOTAL AGREED ELECTION RUNNING COST'
      : 'TOTAL ESTIMATED ELECTION RUNNING COST (SUBJECT TO FINAL RECONCILIATION)';

  const clausesHtml = contract.clauses
    .map(
      (c) => `
      <h3>${c.number}. ${escapeHtml(c.title)}</h3>
      <p>${escapeHtml(c.body)}</p>`
    )
    .join('\n');

  const html = `
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>G-VOX Election Service Agreement - ${ref}</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font-family: Calibri, Arial, sans-serif; color: #111111; font-size: 10.5pt; line-height: 1.48; }
  .banner { background-color: #F36B14; color: #FFFFFF; padding: 16px 20px; border-bottom: 4px solid #D95A0B; }
  .banner h1 { margin: 0; font-size: 17pt; }
  .banner p { margin: 4px 0 0 0; font-size: 9.5pt; }
  .summary-box { background-color: #FFF1E6; border: 1px solid #F36B14; padding: 10px 14px; margin-top: 14px; }
  h3 { color: #C2510A; font-size: 11pt; margin: 14px 0 4px 0; border-bottom: 1px solid #FFE4CE; padding-bottom: 2px; }
  p { margin: 0 0 6px 0; }
  .data-table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  .data-table th { background-color: #F36B14; color: #FFFFFF; text-align: left; padding: 7px 9px; font-size: 9.5pt; border: 1px solid #D95A0B; }
  .data-table td { padding: 7px 9px; border: 1px solid #E5E7EB; font-size: 9.5pt; }
  .num { text-align: right; font-weight: bold; }
  .grandtotal { background-color: #FFF1E6; color: #C2510A; font-weight: bold; }
  .sig-table { width: 100%; border-collapse: collapse; margin-top: 28px; }
  .sig-table td { width: 50%; padding: 8px 14px 4px 0; vertical-align: top; font-size: 9.5pt; }
  .sig-line { border-top: 1px solid #444444; margin-top: 34px; padding-top: 4px; }
</style>
</head>
<body>
  <div class="banner">
    <h1>G-VOX ELECTION SERVICE AGREEMENT</h1>
    <p>${escapeHtml(contract.gvoxLegalEntity)} &amp; ${clientName} &mdash; ${electionTitle}</p>
    <p><strong>Agreement Reference:</strong> ${ref} &nbsp;|&nbsp; <strong>Agreement Date:</strong> ${escapeHtml(formatDisplayDate(contract.agreementDate))}</p>
  </div>

  <div class="summary-box">
    <strong style="color:#C2510A;">${pricingTitle}: ${escapeHtml(formatNaira(breakdown.finalElectionRunningCost))}</strong><br />
    <span>Estimated Voters: ${escapeHtml(formatCount(breakdown.estimatedVoters))} &bull; Team Leads: ${escapeHtml(formatCount(breakdown.numberOfTeamLeads))} &bull; Total SMS Expense: ${escapeHtml(formatNaira(breakdown.totalSmsExpense))} &bull; G-VOX Service Charges: ${escapeHtml(formatNaira(breakdown.totalServiceCharge))}</span>
  </div>

  ${clausesHtml}

  <h3>Financial Schedule Summary</h3>
  <table class="data-table">
    <thead>
      <tr>
        <th>Schedule Item</th>
        <th style="text-align:right;">Provisioned Basis</th>
        <th style="text-align:right;">Amount (₦)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Voter SMS Communication</td>
        <td class="num">${escapeHtml(formatCount(breakdown.totalVoterSmsPages, true))} pages</td>
        <td class="num">${escapeHtml(formatNaira(breakdown.voterSmsCost))}</td>
      </tr>
      <tr>
        <td>Team Lead SMS Communication</td>
        <td class="num">${escapeHtml(formatCount(breakdown.totalTeamLeadSmsPages, true))} pages</td>
        <td class="num">${escapeHtml(formatNaira(breakdown.teamLeadSmsCost))}</td>
      </tr>
      <tr>
        <td>Additional SMS Contingency Pages</td>
        <td class="num">${escapeHtml(formatCount(breakdown.extraSmsAllowancePages, true))} pages</td>
        <td class="num">${escapeHtml(formatNaira(breakdown.extraSmsCost))}</td>
      </tr>
      <tr>
        <td>Emergency SMS Budget Provision</td>
        <td class="num">Reserve Allocation</td>
        <td class="num">${escapeHtml(formatNaira(breakdown.emergencySmsBudget))}</td>
      </tr>
      <tr>
        <td>G-VOX Service Charges</td>
        <td class="num">${escapeHtml(describeServiceChargeMethod(breakdown))}</td>
        <td class="num">${escapeHtml(formatNaira(breakdown.totalServiceCharge))}</td>
      </tr>
      <tr class="grandtotal">
        <td colspan="2">${pricingTitle}</td>
        <td class="num">${escapeHtml(formatNaira(breakdown.finalElectionRunningCost))}</td>
      </tr>
    </tbody>
  </table>

  <table class="sig-table">
    <tr>
      <td>
        <strong>FOR: ${clientName}</strong><br />
        <span>${escapeHtml(contract.clientAddress)}</span>
        <div class="sig-line">
          Name: ${escapeHtml(contract.clientSignatoryName.trim() || '_________________________')}<br />
          Title: ${escapeHtml(contract.clientSignatoryTitle)}<br />
          Signature &amp; Stamp: _________________________
        </div>
      </td>
      <td>
        <strong>FOR: ${escapeHtml(contract.gvoxLegalEntity)}</strong><br />
        <span>${escapeHtml(contract.gvoxAddress)}</span>
        <div class="sig-line">
          Name: ${escapeHtml(contract.gvoxSignatoryName.trim() || '_________________________')}<br />
          Title: ${escapeHtml(contract.gvoxSignatoryTitle)}<br />
          Date: ${escapeHtml(formatDisplayDate(contract.agreementDate))}
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  triggerBlobDownload(blob, `G-VOX_Service_Agreement_${contract.agreementReference}.doc`);
}
