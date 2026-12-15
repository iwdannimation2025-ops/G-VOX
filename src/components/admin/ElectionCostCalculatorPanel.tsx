import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Info,
  Lock,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { Admin } from '../../types';
import { AdminModalFrame } from './AdminModalFrame';
import {
  CONTINGENCY_QUOTATION_NOTE,
  ContractDocumentConfig,
  ContractPricingMode,
  DEFAULT_ELECTION_TYPES,
  DEFAULT_SMS_PROVIDERS,
  ElectionCostInputs,
  PercentageCalculationBasis,
  QuotationDocumentConfig,
  ServiceChargeMethod,
  buildDefaultContractConfig,
  calculateElectionCost,
  createInitialCostInputs,
  describeServiceChargeMethod,
  exportContractPdf,
  exportContractWord,
  exportQuotationPdf,
  exportQuotationWord,
  formatCount,
  formatDisplayDate,
  formatNaira,
  generateLocalReferenceNumber,
  getTodayIsoDate,
  printGvoxDocumentElement,
  resolveElectionType,
  sanitizeNumericInput,
} from '../../utils/electionCostCalculatorUtils';

export const ElectionCostCalculatorPanel: React.FC = () => {
  const { authSession } = useVoting();
  const currentAdmin = authSession?.user as Admin | undefined;
  const isSuperAdmin = String(currentAdmin?.role || '').toLowerCase() === 'super_admin';
  const adminDisplayName = currentAdmin?.name || 'Super Administrator';

  // Strictly temporary frontend-only state — never persisted to DB or storage
  const [inputs, setInputs] = useState<ElectionCostInputs>(() => createInitialCostInputs());
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Quotation Modal State (temporary)
  const [quotationConfig, setQuotationConfig] = useState<QuotationDocumentConfig | null>(null);
  const [quotationTab, setQuotationTab] = useState<'preview' | 'details'>('preview');

  // Contract Modal State (temporary)
  const [contractConfig, setContractConfig] = useState<ContractDocumentConfig | null>(null);
  const [contractTab, setContractTab] = useState<'edit' | 'preview'>('edit');

  const [isPrinting, setIsPrinting] = useState(false);

  const breakdown = useMemo(() => calculateElectionCost(inputs), [inputs]);

  // Validation warnings (non-blocking, instant feedback)
  const validationWarnings = useMemo(() => {
    const warnings: string[] = [];
    if (breakdown.estimatedVoters > 0 && breakdown.smsPerVoter === 0) {
      warnings.push(
        'Voter SMS quantity is 0 or missing. Voter registration confirmations, login IDs and Voting Access Codes, and reminders are not budgeted.'
      );
    }
    if (breakdown.numberOfTeamLeads > 0 && breakdown.smsPerTeamLead === 0) {
      warnings.push(
        'Team Lead SMS quantity is 0 or missing. Team Lead coordination and access-code notifications are not budgeted.'
      );
    }
    if (
      (breakdown.totalVoterSmsPages > 0 ||
        breakdown.totalTeamLeadSmsPages > 0 ||
        breakdown.extraSmsAllowancePages > 0) &&
      breakdown.costPerSmsPage === 0
    ) {
      warnings.push(
        'Cost Per SMS Page is ₦0.00. Enter your SMS provider tariff per SMS page to compute accurate SMS costs.'
      );
    }
    return warnings;
  }, [breakdown]);

  const showTempNotice = (msg: string) => {
    setActionNotice(msg);
    setTimeout(() => {
      setActionNotice((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  const updateTextField = <K extends keyof ElectionCostInputs>(
    field: K,
    value: ElectionCostInputs[K]
  ) => {
    setInputs((prev) => ({ ...prev, [field]: value }));
  };

  const updateNumericField = (
    field: keyof ElectionCostInputs,
    rawValue: string,
    allowDecimal: boolean
  ) => {
    const clean = sanitizeNumericInput(rawValue, { allowDecimal, maxDecimals: 2 });
    setInputs((prev) => ({ ...prev, [field]: clean }));
  };

  const handleToggleFractionalPages = (enabled: boolean) => {
    setInputs((prev) => {
      if (enabled) {
        return { ...prev, allowFractionalPages: true };
      }
      // Enforce whole SMS pages when fractional billing is turned off
      const floorStr = (val: string) => {
        if (!val) return '';
        const n = Math.floor(Number(val) || 0);
        return n > 0 ? String(n) : val === '0' ? '0' : '';
      };
      return {
        ...prev,
        allowFractionalPages: false,
        smsPerVoter: floorStr(prev.smsPerVoter),
        smsPerTeamLead: floorStr(prev.smsPerTeamLead),
        extraSmsAllowancePages: floorStr(prev.extraSmsAllowancePages),
      };
    });
  };

  const adjustExtraSmsPages = (delta: number) => {
    const next = Math.max(0, breakdown.extraSmsAllowancePages + delta);
    const rounded = inputs.allowFractionalPages
      ? Math.round(next * 100) / 100
      : Math.floor(next);
    setInputs((prev) => ({
      ...prev,
      extraSmsAllowancePages: rounded === 0 ? '0' : String(rounded),
    }));
  };

  const handleResetCalculator = () => {
    setInputs(createInitialCostInputs());
    setQuotationConfig(null);
    setContractConfig(null);
    showTempNotice('Calculator inputs and temporary estimates have been cleared.');
  };

  const handleOpenQuotation = () => {
    setQuotationConfig({
      referenceNumber: generateLocalReferenceNumber('GVX-QT'),
      quotationDate: getTodayIsoDate(),
      validityPeriod: '14 Calendar Days from Date of Issue',
      paymentTerms:
        '100% of estimated SMS communication funds and 70% G-VOX service mobilization prior to voter onboarding; remaining 30% service balance prior to election commencement. Unused contingency allowances remain subject to actual usage reconciliation.',
      preparedBy: adminDisplayName,
      clientRepresentative: '',
      notes: '',
    });
    setQuotationTab('preview');
  };

  const handleOpenContract = () => {
    setContractConfig(buildDefaultContractConfig(inputs, breakdown, adminDisplayName));
    setContractTab('edit');
  };

  const handleContractPricingModeChange = (mode: ContractPricingMode) => {
    setContractConfig((prev) => {
      if (!prev) return prev;
      const updatedClauses = prev.clauses.map((clause) => {
        if (clause.number !== 7) return clause;
        if (mode === 'agreed') {
          return {
            ...clause,
            title: 'Total Agreed Election Running Cost',
            body: `Subject to the verified scope of ${formatCount(breakdown.estimatedVoters)} voters and the financial schedule above, the Total Agreed Election Running Cost is ${formatNaira(breakdown.finalElectionRunningCost)}, expressly confirmed as the agreed commercial sum between the Parties (excluding third-party scope expansions under Clause 13).`,
          };
        }
        return {
          ...clause,
          title: 'Estimated Election Running Cost Schedule',
          body: `Based on current projections, the Total Estimated Election Running Cost is ${formatNaira(breakdown.finalElectionRunningCost)}. IMPORTANT NOTICE: Figures stated herein constitute a financial estimate generated from current voter and SMS parameters and do not constitute a fixed, binding contractual price unless expressly confirmed as a Fixed Agreed Price in writing by both Parties.`,
        };
      });
      return { ...prev, pricingMode: mode, clauses: updatedClauses };
    });
  };

  const handlePrintPreview = async (elementId: string) => {
    setIsPrinting(true);
    try {
      await printGvoxDocumentElement(elementId);
    } catch (err: any) {
      showTempNotice(err?.message || 'Unable to open browser print dialog.');
    } finally {
      setIsPrinting(false);
    }
  };

  if (!isSuperAdmin) {
    return (
      <div className="bg-white border border-[#F36B14]/25 rounded-2xl p-8 text-center space-y-3">
        <div className="w-12 h-12 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/25 flex items-center justify-center mx-auto text-[#F36B14]">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-extrabold text-[#111111]">Super Admin Access Required</h3>
        <p className="text-sm text-[#111111]/75 max-w-md mx-auto">
          The G-VOX Election Cost Calculator is restricted to Super Administrators for preparing
          client financial estimates, quotations, and election service agreements.
        </p>
      </div>
    );
  }

  const clientDisplayName = inputs.organizationName.trim() || 'Client Organization';
  const electionDisplayTitle = inputs.electionTitle.trim() || 'Electronic Election';
  const resolvedType = resolveElectionType(inputs);

  return (
    <div className="space-y-6">
      {/* Top Toolbar: Standalone Ephemeral Mode Notice + Reset */}
      <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2.5">
            <Calculator className="w-5 h-5 text-[#F36B14] shrink-0" />
            <h2 className="text-base sm:text-lg font-extrabold text-[#111111] tracking-tight">
              G-VOX Election Cost Calculator
            </h2>
          </div>
          <p className="text-xs text-[#111111]/75">
            Temporary in-session financial estimator · Not saved to database · Clears on refresh or reset
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleResetCalculator}
            className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-2 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
            <span>Reset Calculator</span>
          </button>
        </div>
      </div>

      {actionNotice && (
        <div
          role="status"
          className="bg-[#FFF1E6] border border-[#F36B14]/35 rounded-xl px-4 py-3 text-xs font-semibold text-[#111111] flex items-center gap-2.5"
        >
          <ShieldCheck className="w-4 h-4 text-[#F36B14] shrink-0" />
          <span>{actionNotice}</span>
        </div>
      )}

      {validationWarnings.length > 0 && (
        <div
          role="alert"
          className="bg-[#FFF1E6] border border-[#F36B14]/45 rounded-xl px-4 py-3.5 space-y-1.5"
        >
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#C2510A]">
            <AlertTriangle className="w-4 h-4 text-[#F36B14] shrink-0" />
            <span>Calculation Readiness Notice</span>
          </div>
          <ul className="text-xs text-[#111111]/85 space-y-1 pl-6 list-disc">
            {validationWarnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Main 2-Column Responsive Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (7 cols): Inputs, Contingency Allowance, Service Charge */}
        <div className="lg:col-span-7 space-y-6">
          {/* A. Election Information */}
          <section className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="border-b border-[#F36B14]/15 pb-3">
              <h3 className="text-sm sm:text-base font-extrabold text-[#111111]">
                A. Election Information
              </h3>
              <p className="text-xs text-[#111111]/70 mt-0.5">
                Client profile, voter volume, and electoral coordination scale
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="calc-org-name"
                  className="block text-xs font-bold text-[#111111] mb-1.5"
                >
                  Organization / Election Client Name
                </label>
                <input
                  id="calc-org-name"
                  type="text"
                  value={inputs.organizationName}
                  onChange={(e) => updateTextField('organizationName', e.target.value)}
                  placeholder="e.g. Nigerian Association of Engineering Professionals"
                  className="w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="calc-election-title"
                  className="block text-xs font-bold text-[#111111] mb-1.5"
                >
                  Election Title
                </label>
                <input
                  id="calc-election-title"
                  type="text"
                  value={inputs.electionTitle}
                  onChange={(e) => updateTextField('electionTitle', e.target.value)}
                  placeholder="e.g. 2026 National Executive Council General Election"
                  className="w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="calc-election-type"
                  className="block text-xs font-bold text-[#111111] mb-1.5"
                >
                  Election Type
                </label>
                <select
                  id="calc-election-type"
                  value={inputs.electionType}
                  onChange={(e) => updateTextField('electionType', e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm"
                >
                  {DEFAULT_ELECTION_TYPES.map((typeOption) => (
                    <option key={typeOption} value={typeOption}>
                      {typeOption}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="calc-election-date"
                  className="block text-xs font-bold text-[#111111] mb-1.5"
                >
                  Election Date
                </label>
                <input
                  id="calc-election-date"
                  type="date"
                  value={inputs.electionDate}
                  onChange={(e) => updateTextField('electionDate', e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm tabular-nums"
                />
              </div>

              {inputs.electionType === 'Custom / Other' && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="calc-custom-election-type"
                    className="block text-xs font-bold text-[#111111] mb-1.5"
                  >
                    Specify Custom Election Type
                  </label>
                  <input
                    id="calc-custom-election-type"
                    type="text"
                    value={inputs.customElectionType}
                    onChange={(e) => updateTextField('customElectionType', e.target.value)}
                    placeholder="Enter election category"
                    className="w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="calc-voters-count"
                  className="block text-xs font-bold text-[#111111] mb-1.5"
                >
                  Estimated Number of Voters
                </label>
                <input
                  id="calc-voters-count"
                  type="text"
                  inputMode="numeric"
                  value={inputs.estimatedVoters}
                  onChange={(e) => updateNumericField('estimatedVoters', e.target.value, false)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums"
                />
                <p className="text-[11px] text-[#111111]/65 mt-1 tabular-nums">
                  Formatted: {formatCount(breakdown.estimatedVoters)} registered voters
                </p>
              </div>

              <div>
                <label
                  htmlFor="calc-team-leads-count"
                  className="block text-xs font-bold text-[#111111] mb-1.5"
                >
                  Number of Team Leads
                </label>
                <input
                  id="calc-team-leads-count"
                  type="text"
                  inputMode="numeric"
                  value={inputs.numberOfTeamLeads}
                  onChange={(e) => updateNumericField('numberOfTeamLeads', e.target.value, false)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums"
                />
                <p className="text-[11px] text-[#111111]/65 mt-1 tabular-nums">
                  Formatted: {formatCount(breakdown.numberOfTeamLeads)} team leads
                </p>
              </div>
            </div>
          </section>

          {/* B. SMS Cost Configuration */}
          <section className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="border-b border-[#F36B14]/15 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#111111]">
                  B. SMS Cost Configuration
                </h3>
                <p className="text-xs text-[#111111]/70 mt-0.5">
                  Provider tariff per SMS page and planned per-recipient SMS quantities
                </p>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#111111] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={inputs.allowFractionalPages}
                  onChange={(e) => handleToggleFractionalPages(e.target.checked)}
                  className="w-4 h-4 rounded"
                />
                <span>Provider supports fractional SMS pages</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="calc-sms-provider"
                  className="block text-xs font-bold text-[#111111] mb-1.5"
                >
                  SMS Provider Name
                </label>
                <input
                  id="calc-sms-provider"
                  type="text"
                  list="gvox-sms-providers-list"
                  value={inputs.smsProviderName}
                  onChange={(e) => updateTextField('smsProviderName', e.target.value)}
                  placeholder="e.g. SMSLive247"
                  className="w-full px-3.5 py-2.5 text-sm"
                />
                <datalist id="gvox-sms-providers-list">
                  {DEFAULT_SMS_PROVIDERS.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="calc-cost-per-page"
                  className="block text-xs font-bold text-[#111111] mb-1.5"
                >
                  Cost Per SMS Page (₦)
                </label>
                <input
                  id="calc-cost-per-page"
                  type="text"
                  inputMode="decimal"
                  value={inputs.costPerSmsPage}
                  onChange={(e) => updateNumericField('costPerSmsPage', e.target.value, true)}
                  placeholder="0.00"
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums"
                />
                <p className="text-[11px] text-[#111111]/65 mt-1 tabular-nums">
                  Unit tariff: {formatNaira(breakdown.costPerSmsPage)} per SMS page
                </p>
              </div>

              <div>
                <label
                  htmlFor="calc-sms-per-voter"
                  className="block text-xs font-bold text-[#111111] mb-1.5"
                >
                  Number of SMS Messages Per Voter
                </label>
                <input
                  id="calc-sms-per-voter"
                  type="text"
                  inputMode={inputs.allowFractionalPages ? 'decimal' : 'numeric'}
                  value={inputs.smsPerVoter}
                  onChange={(e) =>
                    updateNumericField('smsPerVoter', e.target.value, inputs.allowFractionalPages)
                  }
                  placeholder={inputs.allowFractionalPages ? 'e.g. 3.5' : 'e.g. 4'}
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums"
                />
                <p className="text-[11px] text-[#111111]/70 mt-1 tabular-nums">
                  {formatCount(breakdown.totalVoterSmsPages, inputs.allowFractionalPages)} Voter SMS
                  pages ({formatNaira(breakdown.voterSmsCost)})
                </p>
              </div>

              <div>
                <label
                  htmlFor="calc-sms-per-lead"
                  className="block text-xs font-bold text-[#111111] mb-1.5"
                >
                  Number of SMS Messages Per Team Lead
                </label>
                <input
                  id="calc-sms-per-lead"
                  type="text"
                  inputMode={inputs.allowFractionalPages ? 'decimal' : 'numeric'}
                  value={inputs.smsPerTeamLead}
                  onChange={(e) =>
                    updateNumericField(
                      'smsPerTeamLead',
                      e.target.value,
                      inputs.allowFractionalPages
                    )
                  }
                  placeholder={inputs.allowFractionalPages ? 'e.g. 5.5' : 'e.g. 6'}
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums"
                />
                <p className="text-[11px] text-[#111111]/70 mt-1 tabular-nums">
                  {formatCount(breakdown.totalTeamLeadSmsPages, inputs.allowFractionalPages)} Team
                  Lead SMS pages ({formatNaira(breakdown.teamLeadSmsCost)})
                </p>
              </div>
            </div>

            {/* Clear distinction between SMS messages, pages, and credits */}
            <div className="bg-[#FFF1E6]/75 border border-[#F36B14]/25 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-[#111111]/85 leading-relaxed">
              <Info className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-[#111111]">
                  SMS Messages vs. SMS Pages vs. SMS Credits:
                </span>{' '}
                One standard GSM-7 message (up to 160 characters) equals 1 billable SMS page and
                consumes 1 SMS credit. Long notifications (&gt;160 characters) split into multiple
                153-character SMS pages;{' '}
                {inputs.allowFractionalPages
                  ? 'fractional SMS page billing is enabled.'
                  : 'whole SMS pages are enforced by default.'}
              </div>
            </div>
          </section>

          {/* C. ADDITIONAL SMS CONTINGENCY ALLOWANCE */}
          <section className="bg-white border border-[#F36B14]/30 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="border-b border-[#F36B14]/15 pb-3">
              <h3 className="text-sm sm:text-base font-extrabold text-[#C2510A] tracking-tight">
                ADDITIONAL SMS CONTINGENCY ALLOWANCE
              </h3>
              <p className="text-xs text-[#111111]/75 mt-1 leading-relaxed">
                Estimated financial provision for additional SMS that may become necessary during
                the election (retried deliveries, emergency polls notices, or voter support). This
                allowance is included once in the quotation as a provision and is not assumed
                automatically spent.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="calc-extra-sms-pages"
                  className="block text-xs font-bold text-[#111111] mb-1.5"
                >
                  Extra SMS Allowance (Number of SMS Pages)
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => adjustExtraSmsPages(-100)}
                    aria-label="Decrease extra SMS allowance by 100 pages"
                    className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-2 text-xs font-bold shrink-0"
                    title="Decrease by 100 pages"
                  >
                    <Minus className="w-3.5 h-3.5 text-[#F36B14]" />
                  </button>
                  <input
                    id="calc-extra-sms-pages"
                    type="text"
                    inputMode={inputs.allowFractionalPages ? 'decimal' : 'numeric'}
                    value={inputs.extraSmsAllowancePages}
                    onChange={(e) =>
                      updateNumericField(
                        'extraSmsAllowancePages',
                        e.target.value,
                        inputs.allowFractionalPages
                      )
                    }
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => adjustExtraSmsPages(100)}
                    aria-label="Increase extra SMS allowance by 100 pages"
                    className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-2 text-xs font-bold shrink-0"
                    title="Increase by 100 pages"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#F36B14]" />
                  </button>
                </div>
                <p className="text-[11px] text-[#111111]/70 mt-1 tabular-nums">
                  Extra SMS Cost: {formatNaira(breakdown.extraSmsCost)} (
                  {formatCount(breakdown.extraSmsAllowancePages, inputs.allowFractionalPages)} pages
                  × {formatNaira(breakdown.costPerSmsPage)})
                </p>
              </div>

              <div>
                <label
                  htmlFor="calc-emergency-budget"
                  className="block text-xs font-bold text-[#111111] mb-1.5"
                >
                  Additional Emergency SMS Budget (₦)
                </label>
                <input
                  id="calc-emergency-budget"
                  type="text"
                  inputMode="decimal"
                  value={inputs.emergencySmsBudget}
                  onChange={(e) => updateNumericField('emergencySmsBudget', e.target.value, true)}
                  placeholder="0.00"
                  className="w-full px-3.5 py-2 text-sm font-mono tabular-nums"
                />
                <p className="text-[11px] text-[#111111]/70 mt-1 tabular-nums">
                  Combined Contingency Provision: {formatNaira(breakdown.totalContingencyProvision)}
                </p>
              </div>
            </div>
          </section>

          {/* D. G-VOX Service Charge Configuration */}
          <section className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="border-b border-[#F36B14]/15 pb-3">
              <h3 className="text-sm sm:text-base font-extrabold text-[#111111]">
                D. G-VOX Service Charge
              </h3>
              <p className="text-xs text-[#111111]/70 mt-0.5">
                Configure fixed platform fee, percentage charge, or a combination of both
              </p>
            </div>

            {/* Interactive Segmented Control */}
            <div
              role="group"
              aria-label="G-VOX service charge method"
              className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 bg-[#FFF1E6] border border-[#F36B14]/20 rounded-xl"
            >
              {(
                [
                  { id: 'fixed', label: 'Fixed Charge (₦)' },
                  { id: 'percentage', label: 'Percentage (%)' },
                  { id: 'combined', label: 'Combined (₦ + %)' },
                ] as { id: ServiceChargeMethod; label: string }[]
              ).map((tab) => {
                const active = inputs.serviceChargeMethod === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => updateTextField('serviceChargeMethod', tab.id)}
                    className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#F36B14] text-white shadow-xs'
                        : 'text-[#111111] hover:bg-white/80'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(inputs.serviceChargeMethod === 'fixed' ||
                inputs.serviceChargeMethod === 'combined') && (
                <div>
                  <label
                    htmlFor="calc-fixed-charge"
                    className="block text-xs font-bold text-[#111111] mb-1.5"
                  >
                    Fixed Service Charge (₦)
                  </label>
                  <input
                    id="calc-fixed-charge"
                    type="text"
                    inputMode="decimal"
                    value={inputs.fixedServiceCharge}
                    onChange={(e) => updateNumericField('fixedServiceCharge', e.target.value, true)}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums"
                  />
                </div>
              )}

              {(inputs.serviceChargeMethod === 'percentage' ||
                inputs.serviceChargeMethod === 'combined') && (
                <>
                  <div>
                    <label
                      htmlFor="calc-pct-charge"
                      className="block text-xs font-bold text-[#111111] mb-1.5"
                    >
                      Percentage Service Charge (%)
                    </label>
                    <input
                      id="calc-pct-charge"
                      type="text"
                      inputMode="decimal"
                      value={inputs.percentageServiceCharge}
                      onChange={(e) =>
                        updateNumericField('percentageServiceCharge', e.target.value, true)
                      }
                      placeholder="0.00"
                      className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="calc-pct-basis"
                      className="block text-xs font-bold text-[#111111] mb-1.5"
                    >
                      Percentage Calculation Basis
                    </label>
                    <select
                      id="calc-pct-basis"
                      value={inputs.percentageBasis}
                      onChange={(e) =>
                        updateTextField(
                          'percentageBasis',
                          e.target.value as PercentageCalculationBasis
                        )
                      }
                      className="w-full px-3.5 py-2.5 text-sm"
                    >
                      <option value="total_sms_expense">Total SMS Expense (Default)</option>
                      <option value="core_sms_expense">
                        Planned Core SMS Expense (Excl. Contingency)
                      </option>
                      <option value="custom_base">Custom Calculation Base (₦)</option>
                    </select>
                  </div>

                  {inputs.percentageBasis === 'custom_base' && (
                    <div>
                      <label
                        htmlFor="calc-custom-pct-base"
                        className="block text-xs font-bold text-[#111111] mb-1.5"
                      >
                        Custom Calculation Base Amount (₦)
                      </label>
                      <input
                        id="calc-custom-pct-base"
                        type="text"
                        inputMode="decimal"
                        value={inputs.customPercentageBase}
                        onChange={(e) =>
                          updateNumericField('customPercentageBase', e.target.value, true)
                        }
                        placeholder="0.00"
                        className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums"
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN (5 cols): Sticky Financial Summary & Document Generation Controls */}
        <aside className="lg:col-span-5 lg:sticky lg:top-6 space-y-5">
          <div className="bg-white border border-[#F36B14]/30 border-t-2 border-t-[#F36B14] rounded-2xl overflow-hidden shadow-[0_12px_32px_-16px_rgba(243,107,20,0.2)]">
            <div className="px-5 py-4 bg-[#FFF1E6] border-b border-[#F36B14]/20">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-extrabold text-[#111111]">
                  Financial Summary
                </h3>
                <span className="text-xs font-bold text-[#C2510A] tabular-nums">
                  NGN (₦)
                </span>
              </div>
              <p className="text-xs text-[#111111]/75 mt-1 truncate">
                {clientDisplayName} · {electionDisplayTitle}
              </p>
            </div>

            <div className="p-5 space-y-3 text-sm">
              {/* Scale Metrics */}
              <div className="space-y-2 pb-3 border-b border-[#F36B14]/15">
                <SummaryRow
                  label="Total Voters"
                  value={formatCount(breakdown.estimatedVoters)}
                />
                <SummaryRow
                  label="Number of Team Leads"
                  value={formatCount(breakdown.numberOfTeamLeads)}
                />
              </div>

              {/* SMS Consumption & Contingency */}
              <div className="space-y-2 pb-3 border-b border-[#F36B14]/15">
                <SummaryRow
                  label="Total Voter SMS Pages"
                  value={`${formatCount(breakdown.totalVoterSmsPages, inputs.allowFractionalPages)} pages`}
                />
                <SummaryRow
                  label="Total Voter SMS Cost"
                  value={formatNaira(breakdown.voterSmsCost)}
                  strong
                />
                <SummaryRow
                  label="Total Team Lead SMS Pages"
                  value={`${formatCount(breakdown.totalTeamLeadSmsPages, inputs.allowFractionalPages)} pages`}
                />
                <SummaryRow
                  label="Total Team Lead SMS Cost"
                  value={formatNaira(breakdown.teamLeadSmsCost)}
                  strong
                />
                <SummaryRow
                  label="Extra SMS Allowance"
                  value={`${formatCount(breakdown.extraSmsAllowancePages, inputs.allowFractionalPages)} pages`}
                />
                <SummaryRow
                  label="Extra SMS Cost (Provision)"
                  value={formatNaira(breakdown.extraSmsCost)}
                />
                <SummaryRow
                  label="Emergency SMS Budget"
                  value={formatNaira(breakdown.emergencySmsBudget)}
                />
              </div>

              {/* Totals & Service Charge */}
              <div className="space-y-2 pb-3 border-b border-[#F36B14]/15">
                <SummaryRow
                  label="Total SMS Expense"
                  value={formatNaira(breakdown.totalSmsExpense)}
                  highlight
                />
                <SummaryRow
                  label="G-VOX Service Charges"
                  value={formatNaira(breakdown.totalServiceCharge)}
                  strong
                />
                <p className="text-[11px] text-[#111111]/65 text-right tabular-nums">
                  {describeServiceChargeMethod(breakdown)}
                </p>
              </div>

              {/* Grand Total */}
              <div className="bg-[#FFF1E6] border border-[#F36B14]/35 rounded-xl px-4 py-3.5 flex items-center justify-between gap-3">
                <span className="text-xs font-extrabold uppercase tracking-wide text-[#C2510A]">
                  FINAL ELECTION RUNNING COST
                </span>
                <span className="text-lg sm:text-xl font-extrabold font-mono text-[#111111] tabular-nums">
                  {formatNaira(breakdown.finalElectionRunningCost)}
                </span>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 space-y-2.5">
                <button
                  type="button"
                  onClick={handleOpenQuotation}
                  className="admin-cmd-btn admin-cmd-btn-orange w-full py-3 px-4 text-xs font-extrabold gap-2 whitespace-nowrap shrink-0"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>GENERATE ELECTION COST QUOTATION</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenContract}
                  className="admin-cmd-btn admin-cmd-btn-dark w-full py-3 px-4 text-xs font-extrabold gap-2 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>GENERATE ELECTION SERVICE AGREEMENT</span>
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* QUOTATION PREVIEW & EXPORT MODAL */}
      {quotationConfig && (
        <AdminModalFrame
          onClose={() => setQuotationConfig(null)}
          title="G-VOX Election Cost Quotation"
          subtitle={`Ref: ${quotationConfig.referenceNumber} · Client-side temporary document`}
          icon={<FileText className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="4xl"
          printHiddenChrome
          footer={
            <div className="w-full flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportQuotationPdf(inputs, breakdown, quotationConfig)}
                  className="admin-cmd-btn admin-cmd-btn-orange px-3.5 py-2 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportQuotationWord(inputs, breakdown, quotationConfig)}
                  className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-2 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Download Word (.doc)</span>
                </button>
                <button
                  type="button"
                  disabled={isPrinting}
                  onClick={() => handlePrintPreview('gvox-quotation-preview-sheet')}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>{isPrinting ? 'Preparing...' : 'Print Quotation'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setQuotationConfig(null)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0"
              >
                Close
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            {/* Switch between Edit Quotation Terms and Live Preview */}
            <div className="inline-flex items-center gap-1 p-1 bg-[#FFF1E6] border border-[#F36B14]/20 rounded-xl print:hidden">
              <button
                type="button"
                onClick={() => setQuotationTab('preview')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  quotationTab === 'preview'
                    ? 'bg-[#F36B14] text-white'
                    : 'text-[#111111] hover:bg-white/75'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Document Preview</span>
              </button>
              <button
                type="button"
                onClick={() => setQuotationTab('details')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  quotationTab === 'details'
                    ? 'bg-[#F36B14] text-white'
                    : 'text-[#111111] hover:bg-white/75'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Validity &amp; Terms</span>
              </button>
            </div>

            {quotationTab === 'details' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#FFFBF7] border border-[#F36B14]/20 rounded-xl p-4 sm:p-5">
                <div>
                  <label className="block text-xs font-bold text-[#111111] mb-1">
                    Quotation Reference Number
                  </label>
                  <input
                    type="text"
                    value={quotationConfig.referenceNumber}
                    onChange={(e) =>
                      setQuotationConfig({ ...quotationConfig, referenceNumber: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#111111] mb-1">
                    Quotation Date
                  </label>
                  <input
                    type="date"
                    value={quotationConfig.quotationDate}
                    onChange={(e) =>
                      setQuotationConfig({ ...quotationConfig, quotationDate: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#111111] mb-1">
                    Quotation Validity Period
                  </label>
                  <input
                    type="text"
                    value={quotationConfig.validityPeriod}
                    onChange={(e) =>
                      setQuotationConfig({ ...quotationConfig, validityPeriod: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#111111] mb-1">
                    Prepared By (G-VOX Officer)
                  </label>
                  <input
                    type="text"
                    value={quotationConfig.preparedBy}
                    onChange={(e) =>
                      setQuotationConfig({ ...quotationConfig, preparedBy: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#111111] mb-1">
                    Client Signatory / Representative Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={quotationConfig.clientRepresentative}
                    onChange={(e) =>
                      setQuotationConfig({
                        ...quotationConfig,
                        clientRepresentative: e.target.value,
                      })
                    }
                    placeholder="Leave blank for manual signature line"
                    className="w-full px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#111111] mb-1">
                    Payment Terms
                  </label>
                  <textarea
                    rows={3}
                    value={quotationConfig.paymentTerms}
                    onChange={(e) =>
                      setQuotationConfig({ ...quotationConfig, paymentTerms: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#111111] mb-1">
                    Additional Remarks (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={quotationConfig.notes}
                    onChange={(e) =>
                      setQuotationConfig({ ...quotationConfig, notes: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>
            ) : (
              /* A4-Proportioned G-VOX Quotation Preview */
              <div
                id="gvox-quotation-preview-sheet"
                className="bg-white border border-[#F36B14]/30 rounded-xl overflow-hidden text-[#111111] max-w-[820px] mx-auto shadow-sm"
              >
                {/* Brand Banner */}
                <div className="bg-[#F36B14] text-white px-6 py-5 border-b-4 border-[#D95A0B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-2xl font-extrabold tracking-tight">G-VOX</div>
                    <div className="text-xs font-semibold text-white/95">
                      G-VOX Digital Voting Platform · Election Cost Quotation
                    </div>
                  </div>
                  <div className="sm:text-right text-xs space-y-0.5 tabular-nums">
                    <div className="font-extrabold font-mono">
                      REF: {quotationConfig.referenceNumber}
                    </div>
                    <div>Issue Date: {formatDisplayDate(quotationConfig.quotationDate)}</div>
                  </div>
                </div>

                <div className="p-6 space-y-5 text-xs sm:text-[13px]">
                  {/* Client & Scale Metadata */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#FFF1E6] border border-[#F36B14]/30 rounded-xl p-4">
                    <div className="space-y-1">
                      <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#C2510A]">
                        Prepared For
                      </div>
                      <div className="text-sm font-extrabold text-[#111111]">
                        {clientDisplayName}
                      </div>
                      <div>Election Title: {electionDisplayTitle}</div>
                      <div>Election Type: {resolvedType}</div>
                      <div>Election Date: {formatDisplayDate(inputs.electionDate)}</div>
                    </div>
                    <div className="space-y-1 tabular-nums">
                      <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#C2510A]">
                        Electoral &amp; SMS Scope
                      </div>
                      <div>
                        Estimated Voters:{' '}
                        <span className="font-bold">
                          {formatCount(breakdown.estimatedVoters)}
                        </span>
                      </div>
                      <div>
                        Team Leads:{' '}
                        <span className="font-bold">
                          {formatCount(breakdown.numberOfTeamLeads)}
                        </span>
                      </div>
                      <div>
                        SMS Provider:{' '}
                        <span className="font-bold">
                          {inputs.smsProviderName.trim() || 'SMSLive247'}
                        </span>
                      </div>
                      <div>
                        Unit Rate / SMS Page:{' '}
                        <span className="font-bold font-mono">
                          {formatNaira(breakdown.costPerSmsPage)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Table 1: SMS Consumption & Contingency */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wide text-[#C2510A]">
                      1. Estimated SMS Consumption &amp; Contingency Allowance
                    </h4>
                    <div className="overflow-x-auto border border-[#F36B14]/25 rounded-lg">
                      <table className="w-full text-xs">
                        <thead className="bg-[#F36B14] text-white">
                          <tr>
                            <th className="px-3 py-2 text-left">Line Item</th>
                            <th className="px-3 py-2 text-left">Basis</th>
                            <th className="px-3 py-2 text-right">Volume</th>
                            <th className="px-3 py-2 text-right">Amount (₦)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F36B14]/15">
                          <tr>
                            <td className="px-3 py-2 font-semibold">Voter SMS Communication</td>
                            <td className="px-3 py-2">
                              {formatCount(breakdown.estimatedVoters)} voters ×{' '}
                              {formatCount(breakdown.smsPerVoter, true)} SMS page(s)
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {formatCount(breakdown.totalVoterSmsPages, true)} pages
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                              {formatNaira(breakdown.voterSmsCost)}
                            </td>
                          </tr>
                          <tr>
                            <td className="px-3 py-2 font-semibold">
                              Team Lead Communication Expenses
                            </td>
                            <td className="px-3 py-2">
                              {formatCount(breakdown.numberOfTeamLeads)} leads ×{' '}
                              {formatCount(breakdown.smsPerTeamLead, true)} SMS page(s)
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {formatCount(breakdown.totalTeamLeadSmsPages, true)} pages
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                              {formatNaira(breakdown.teamLeadSmsCost)}
                            </td>
                          </tr>
                          <tr>
                            <td className="px-3 py-2 font-semibold">
                              Additional SMS Contingency Allowance (Reserve Pages)
                            </td>
                            <td className="px-3 py-2">
                              Reserve @ {formatNaira(breakdown.costPerSmsPage)} / page
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {formatCount(breakdown.extraSmsAllowancePages, true)} pages
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                              {formatNaira(breakdown.extraSmsCost)}
                            </td>
                          </tr>
                          <tr>
                            <td className="px-3 py-2 font-semibold">
                              Emergency SMS Budget Provision
                            </td>
                            <td className="px-3 py-2">Manual unforeseen SMS provision</td>
                            <td className="px-3 py-2 text-right font-mono">Provision</td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                              {formatNaira(breakdown.emergencySmsBudget)}
                            </td>
                          </tr>
                          <tr className="bg-[#FFF1E6] font-extrabold">
                            <td colSpan={2} className="px-3 py-2.5 text-[#111111]">
                              Total Estimated SMS Expense (Consumption + Contingency)
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                              {formatCount(breakdown.totalBillableSmsPages, true)} pages
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-[#C2510A] tabular-nums">
                              {formatNaira(breakdown.totalSmsExpense)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Table 2: Distinction SMS vs G-VOX Service Charges */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wide text-[#C2510A]">
                      2. G-VOX Service Charges vs. Total Election Running Cost
                    </h4>
                    <div className="overflow-x-auto border border-[#F36B14]/25 rounded-lg">
                      <table className="w-full text-xs">
                        <thead className="bg-[#111111] text-white">
                          <tr>
                            <th className="px-3 py-2 text-left">Summary Component</th>
                            <th className="px-3 py-2 text-left">Classification / Basis</th>
                            <th className="px-3 py-2 text-right">Amount (₦)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F36B14]/15">
                          <tr>
                            <td className="px-3 py-2 font-semibold">
                              A. Estimated SMS Consumption &amp; Contingency Allowance
                            </td>
                            <td className="px-3 py-2">
                              Pass-through SMS provider traffic &amp; contingency reserve
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                              {formatNaira(breakdown.totalSmsExpense)}
                            </td>
                          </tr>
                          <tr>
                            <td className="px-3 py-2 font-semibold">B. G-VOX Service Charges</td>
                            <td className="px-3 py-2">
                              {describeServiceChargeMethod(breakdown)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                              {formatNaira(breakdown.totalServiceCharge)}
                            </td>
                          </tr>
                          <tr className="bg-[#F36B14] text-white font-extrabold text-sm">
                            <td colSpan={2} className="px-3 py-3 text-white">
                              TOTAL ESTIMATED ELECTION RUNNING COST (A + B)
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-white tabular-nums">
                              {formatNaira(breakdown.finalElectionRunningCost)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Required Contingency Note */}
                  <div className="bg-[#FFF1E6] border border-[#F36B14]/35 rounded-lg p-3.5 text-xs leading-relaxed">
                    <span className="font-extrabold text-[#C2510A]">
                      Contingency Provision Note:{' '}
                    </span>
                    <span>{CONTINGENCY_QUOTATION_NOTE}</span>
                  </div>

                  {/* Validity & Payment Terms */}
                  <div className="space-y-1.5 text-xs">
                    <div>
                      <span className="font-extrabold">Quotation Validity Period:</span>{' '}
                      {quotationConfig.validityPeriod}
                    </div>
                    <div>
                      <span className="font-extrabold">Payment Terms:</span>{' '}
                      {quotationConfig.paymentTerms}
                    </div>
                    {quotationConfig.notes.trim() && (
                      <div>
                        <span className="font-extrabold">Notes:</span> {quotationConfig.notes}
                      </div>
                    )}
                  </div>

                  {/* Signatures */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-6 border-t border-[#F36B14]/25 text-xs">
                    <div className="space-y-8">
                      <div className="font-extrabold uppercase tracking-wide text-[#C2510A]">
                        Authorized Client Acceptance
                      </div>
                      <div className="border-t border-[#111111]/40 pt-2 space-y-0.5">
                        <div>
                          Name / Title:{' '}
                          {quotationConfig.clientRepresentative.trim() ||
                            '___________________________'}
                        </div>
                        <div>Signature &amp; Date: ___________________________</div>
                      </div>
                    </div>
                    <div className="space-y-8">
                      <div className="font-extrabold uppercase tracking-wide text-[#C2510A]">
                        For: G-VOX Digital Voting Platform
                      </div>
                      <div className="border-t border-[#111111]/40 pt-2 space-y-0.5">
                        <div>
                          Prepared By: {quotationConfig.preparedBy.trim() || adminDisplayName}
                        </div>
                        <div>Issue Date: {formatDisplayDate(quotationConfig.quotationDate)}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </AdminModalFrame>
      )}

      {/* CONTRACT AGREEMENT EDITOR, PREVIEW & EXPORT MODAL */}
      {contractConfig && (
        <AdminModalFrame
          onClose={() => setContractConfig(null)}
          title="G-VOX Election Service Agreement"
          subtitle={`Ref: ${contractConfig.agreementReference} · Editable before export`}
          icon={<FileSpreadsheet className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="5xl"
          printHiddenChrome
          footer={
            <div className="w-full flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportContractPdf(inputs, breakdown, contractConfig)}
                  className="admin-cmd-btn admin-cmd-btn-orange px-3.5 py-2 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportContractWord(inputs, breakdown, contractConfig)}
                  className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-2 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Download Word (.doc)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (contractTab !== 'preview') {
                      setContractTab('preview');
                      setTimeout(() => handlePrintPreview('gvox-contract-preview-sheet'), 80);
                    } else {
                      handlePrintPreview('gvox-contract-preview-sheet');
                    }
                  }}
                  disabled={isPrinting}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>{isPrinting ? 'Preparing...' : 'Print Agreement'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setContractConfig(null)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0"
              >
                Close
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            {/* Editor / Preview Switcher + Pricing Mode Guard */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
              <div className="inline-flex items-center gap-1 p-1 bg-[#FFF1E6] border border-[#F36B14]/20 rounded-xl self-start">
                <button
                  type="button"
                  onClick={() => setContractTab('edit')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    contractTab === 'edit'
                      ? 'bg-[#F36B14] text-white'
                      : 'text-[#111111] hover:bg-white/75'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Contract Terms (14 Clauses)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setContractTab('preview')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    contractTab === 'preview'
                      ? 'bg-[#F36B14] text-white'
                      : 'text-[#111111] hover:bg-white/75'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview Final Document</span>
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-[#111111]">Pricing Representation:</span>
                <select
                  value={contractConfig.pricingMode}
                  onChange={(e) =>
                    handleContractPricingModeChange(e.target.value as ContractPricingMode)
                  }
                  className="px-3 py-1.5 text-xs font-semibold"
                >
                  <option value="estimate">Estimated Budget Schedule (Default)</option>
                  <option value="agreed">Fixed Agreed Contractual Price</option>
                </select>
              </div>
            </div>

            {contractConfig.pricingMode === 'estimate' && (
              <div className="bg-[#FFF1E6] border border-[#F36B14]/30 rounded-xl px-4 py-2.5 text-xs text-[#111111] flex items-center gap-2 print:hidden">
                <Info className="w-4 h-4 text-[#F36B14] shrink-0" />
                <span>
                  This agreement defaults to an <strong>Estimated Budget Schedule</strong> so an
                  estimate is never represented as a binding agreed contractual price unless you
                  explicitly select Fixed Agreed Contractual Price after client negotiation.
                </span>
              </div>
            )}

            {contractTab === 'edit' ? (
              <div className="space-y-5">
                {/* Parties & Signatory Metadata */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 bg-[#FFFBF7] border border-[#F36B14]/20 rounded-xl p-4">
                  <div>
                    <label className="block text-xs font-bold mb-1">Agreement Reference</label>
                    <input
                      type="text"
                      value={contractConfig.agreementReference}
                      onChange={(e) =>
                        setContractConfig({ ...contractConfig, agreementReference: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Agreement Date</label>
                    <input
                      type="date"
                      value={contractConfig.agreementDate}
                      onChange={(e) =>
                        setContractConfig({ ...contractConfig, agreementDate: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Provider Legal Name</label>
                    <input
                      type="text"
                      value={contractConfig.gvoxLegalEntity}
                      onChange={(e) =>
                        setContractConfig({ ...contractConfig, gvoxLegalEntity: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Client Signatory Name</label>
                    <input
                      type="text"
                      value={contractConfig.clientSignatoryName}
                      onChange={(e) =>
                        setContractConfig({
                          ...contractConfig,
                          clientSignatoryName: e.target.value,
                        })
                      }
                      placeholder="Optional — leave blank for signing line"
                      className="w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Client Signatory Title</label>
                    <input
                      type="text"
                      value={contractConfig.clientSignatoryTitle}
                      onChange={(e) =>
                        setContractConfig({
                          ...contractConfig,
                          clientSignatoryTitle: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">G-VOX Signatory Name</label>
                    <input
                      type="text"
                      value={contractConfig.gvoxSignatoryName}
                      onChange={(e) =>
                        setContractConfig({ ...contractConfig, gvoxSignatoryName: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Editable Clauses 1..14 */}
                <div className="space-y-3">
                  {contractConfig.clauses.map((clause, idx) => (
                    <div
                      key={clause.id}
                      className="bg-white border border-[#F36B14]/20 rounded-xl p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#C2510A]">
                          Clause {clause.number}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={clause.title}
                        onChange={(e) => {
                          const next = [...contractConfig.clauses];
                          next[idx] = { ...clause, title: e.target.value };
                          setContractConfig({ ...contractConfig, clauses: next });
                        }}
                        className="w-full px-3 py-1.5 text-xs font-bold"
                      />
                      <textarea
                        rows={3}
                        value={clause.body}
                        onChange={(e) => {
                          const next = [...contractConfig.clauses];
                          next[idx] = { ...clause, body: e.target.value };
                          setContractConfig({ ...contractConfig, clauses: next });
                        }}
                        className="w-full px-3 py-2 text-xs leading-relaxed"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              /* A4-Proportioned Contract Document Preview */
              <div
                id="gvox-contract-preview-sheet"
                className="bg-white border border-[#F36B14]/30 rounded-xl overflow-hidden text-[#111111] max-w-[820px] mx-auto shadow-sm"
              >
                <div className="bg-[#F36B14] text-white px-6 py-5 border-b-4 border-[#D95A0B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xl sm:text-2xl font-extrabold tracking-tight">
                      G-VOX ELECTION SERVICE AGREEMENT
                    </div>
                    <div className="text-xs font-semibold text-white/95">
                      {contractConfig.gvoxLegalEntity} &amp; {clientDisplayName} ·{' '}
                      {electionDisplayTitle}
                    </div>
                  </div>
                  <div className="sm:text-right text-xs space-y-0.5 tabular-nums">
                    <div className="font-extrabold font-mono">
                      REF: {contractConfig.agreementReference}
                    </div>
                    <div>Date: {formatDisplayDate(contractConfig.agreementDate)}</div>
                  </div>
                </div>

                <div className="p-6 space-y-5 text-xs sm:text-[13px] leading-relaxed">
                  {/* Top Summary Box */}
                  <div className="bg-[#FFF1E6] border border-[#F36B14]/35 rounded-xl p-4 space-y-1">
                    <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#C2510A]">
                      {contractConfig.pricingMode === 'agreed'
                        ? 'Total Agreed Election Running Cost'
                        : 'Total Estimated Election Running Cost (Non-Binding Estimate Schedule)'}
                    </div>
                    <div className="text-xl font-extrabold font-mono text-[#111111] tabular-nums">
                      {formatNaira(breakdown.finalElectionRunningCost)}
                    </div>
                    <div className="text-xs text-[#111111]/80 tabular-nums">
                      Estimated Voters: {formatCount(breakdown.estimatedVoters)} · Team Leads:{' '}
                      {formatCount(breakdown.numberOfTeamLeads)} · Total SMS Expense:{' '}
                      {formatNaira(breakdown.totalSmsExpense)} · G-VOX Service Charges:{' '}
                      {formatNaira(breakdown.totalServiceCharge)}
                    </div>
                  </div>

                  {/* 14 Clauses */}
                  <div className="space-y-4">
                    {contractConfig.clauses.map((clause) => (
                      <div key={clause.id} className="space-y-1 break-inside-avoid">
                        <h4 className="text-xs sm:text-sm font-extrabold text-[#C2510A] border-b border-[#F36B14]/15 pb-1">
                          {clause.number}. {clause.title}
                        </h4>
                        <p className="text-xs text-[#111111]/90 whitespace-pre-line">
                          {clause.body}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Schedule Table */}
                  <div className="space-y-2 break-inside-avoid">
                    <h4 className="text-xs font-extrabold uppercase tracking-wide text-[#C2510A]">
                      Financial Schedule Summary
                    </h4>
                    <div className="overflow-x-auto border border-[#F36B14]/25 rounded-lg">
                      <table className="w-full text-xs">
                        <thead className="bg-[#F36B14] text-white">
                          <tr>
                            <th className="px-3 py-2 text-left">Schedule Item</th>
                            <th className="px-3 py-2 text-right">Basis / Volume</th>
                            <th className="px-3 py-2 text-right">Amount (₦)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F36B14]/15">
                          <tr>
                            <td className="px-3 py-2 font-semibold">Voter SMS Communication</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {formatCount(breakdown.totalVoterSmsPages, true)} pages
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                              {formatNaira(breakdown.voterSmsCost)}
                            </td>
                          </tr>
                          <tr>
                            <td className="px-3 py-2 font-semibold">
                              Team Lead SMS Communication
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {formatCount(breakdown.totalTeamLeadSmsPages, true)} pages
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                              {formatNaira(breakdown.teamLeadSmsCost)}
                            </td>
                          </tr>
                          <tr>
                            <td className="px-3 py-2 font-semibold">
                              Additional SMS Contingency Pages
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {formatCount(breakdown.extraSmsAllowancePages, true)} pages
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                              {formatNaira(breakdown.extraSmsCost)}
                            </td>
                          </tr>
                          <tr>
                            <td className="px-3 py-2 font-semibold">
                              Emergency SMS Budget Provision
                            </td>
                            <td className="px-3 py-2 text-right font-mono">Reserve Allocation</td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                              {formatNaira(breakdown.emergencySmsBudget)}
                            </td>
                          </tr>
                          <tr>
                            <td className="px-3 py-2 font-semibold">G-VOX Service Charges</td>
                            <td className="px-3 py-2 text-right">
                              {describeServiceChargeMethod(breakdown)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                              {formatNaira(breakdown.totalServiceCharge)}
                            </td>
                          </tr>
                          <tr className="bg-[#FFF1E6] font-extrabold text-[#C2510A]">
                            <td colSpan={2} className="px-3 py-2.5">
                              {contractConfig.pricingMode === 'agreed'
                                ? 'TOTAL AGREED ELECTION RUNNING COST'
                                : 'TOTAL ESTIMATED ELECTION RUNNING COST'}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                              {formatNaira(breakdown.finalElectionRunningCost)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Signature Blocks */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-6 border-t border-[#F36B14]/25 text-xs break-inside-avoid">
                    <div className="space-y-8">
                      <div>
                        <div className="font-extrabold uppercase tracking-wide text-[#C2510A]">
                          For: {clientDisplayName}
                        </div>
                        <div className="text-[11px] text-[#111111]/70">
                          {contractConfig.clientAddress}
                        </div>
                      </div>
                      <div className="border-t border-[#111111]/40 pt-2 space-y-0.5">
                        <div>
                          Name:{' '}
                          {contractConfig.clientSignatoryName.trim() ||
                            '___________________________'}
                        </div>
                        <div>Title: {contractConfig.clientSignatoryTitle}</div>
                        <div>Signature &amp; Stamp: ___________________________</div>
                      </div>
                    </div>

                    <div className="space-y-8">
                      <div>
                        <div className="font-extrabold uppercase tracking-wide text-[#C2510A]">
                          For: {contractConfig.gvoxLegalEntity}
                        </div>
                        <div className="text-[11px] text-[#111111]/70">
                          {contractConfig.gvoxAddress}
                        </div>
                      </div>
                      <div className="border-t border-[#111111]/40 pt-2 space-y-0.5">
                        <div>
                          Name:{' '}
                          {contractConfig.gvoxSignatoryName.trim() || adminDisplayName}
                        </div>
                        <div>Title: {contractConfig.gvoxSignatoryTitle}</div>
                        <div>Date: {formatDisplayDate(contractConfig.agreementDate)}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </AdminModalFrame>
      )}
    </div>
  );
};

interface SummaryRowProps {
  label: string;
  value: string;
  strong?: boolean;
  highlight?: boolean;
}

const SummaryRow: React.FC<SummaryRowProps> = ({ label, value, strong, highlight }) => (
  <div className="flex items-center justify-between gap-3">
    <span
      className={`text-xs ${
        highlight
          ? 'font-extrabold text-[#C2510A]'
          : strong
          ? 'font-bold text-[#111111]'
          : 'font-medium text-[#111111]/75'
      }`}
    >
      {label}
    </span>
    <span
      className={`font-mono text-xs tabular-nums ${
        highlight
          ? 'font-extrabold text-[#C2510A]'
          : strong
          ? 'font-bold text-[#111111]'
          : 'font-semibold text-[#111111]'
      }`}
    >
      {value}
    </span>
  </div>
);
