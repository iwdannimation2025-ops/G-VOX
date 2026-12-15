import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  History,
  Layers,
  Lock,
  Palette,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { useVoting } from '../../../context/VotingContext';
import { AdminModalFrame } from '../AdminModalFrame';
import {
  CertificateTemplatePreview,
  PreviewCertificateData,
  PreviewTemplateConfig,
} from './CertificateTemplatePreview';
import { OfficialReportPreviewModal } from './OfficialReportPreviewModal';
import { formatWat12hDateTime } from '../../../utils/watTime';

export type ReportsCentreSection =
  | 'election_reports'
  | 'voters_registers'
  | 'candidate_registers'
  | 'election_results'
  | 'participation_certificates'
  | 'winner_certificates'
  | 'certificate_templates'
  | 'bulk_generator'
  | 'certificate_verification'
  | 'history';

interface ElectionReportsCertificateCentreProps {
  initialSection?: ReportsCentreSection;
}

const VOTER_EXPORT_FIELDS = [
  { key: 'voterId', label: 'Voter ID' },
  { key: 'fullName', label: 'Full Name' },
  { key: 'phone', label: 'Phone Number' },
  { key: 'email', label: 'Email Address' },
  { key: 'department', label: 'Department / Group' },
  { key: 'constituency', label: 'Constituency' },
  { key: 'pollingUnit', label: 'Polling Unit' },
  { key: 'accreditationStatus', label: 'Accreditation Status' },
  { key: 'votingStatus', label: 'Voting Status' },
  { key: 'votedAt', label: 'Voted Time' },
];

const SECTIONS_META: Array<{
  id: ReportsCentreSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'election_reports', label: 'Election Reports', icon: FileText },
  { id: 'voters_registers', label: 'Voters Registers', icon: UserCheck },
  { id: 'candidate_registers', label: 'Candidate Registers', icon: Users },
  { id: 'election_results', label: 'Election Results', icon: BarChart3 },
  { id: 'participation_certificates', label: 'Participation Certificates', icon: Award },
  { id: 'winner_certificates', label: 'Winner Certificates', icon: ShieldCheck },
  { id: 'certificate_templates', label: 'Certificate Templates', icon: Palette },
  { id: 'bulk_generator', label: 'Bulk Certificate Generator', icon: Layers },
  { id: 'certificate_verification', label: 'Certificate Verification', icon: QrCode },
  { id: 'history', label: 'Report & Certificate History', icon: History },
];

export const ElectionReportsCertificateCentre: React.FC<ElectionReportsCertificateCentreProps> = ({
  initialSection = 'election_reports',
}) => {
  const { authSession, election: activeContextElection, notifyCrudFeedback } = useVoting();
  const token = authSession.token || '';

  const [activeSection, setActiveSection] = useState<ReportsCentreSection>(initialSection);
  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  const [selectedElectionId, setSelectedElectionId] = useState<string>(
    activeContextElection?.id || ''
  );

  const [isLoading, setIsLoading] = useState(true);
  const [adminRole, setAdminRole] = useState<'super_admin' | 'admin' | 'observer'>('admin');
  const [metrics, setMetrics] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [electionsList, setElectionsList] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [reportVersions, setReportVersions] = useState<any[]>([]);
  const [templates, setTemplates] = useState<PreviewTemplateConfig[]>([]);
  const [certificates, setCertificates] = useState<any[]>([]);
  const [historyData, setHistoryData] = useState<{
    reportApprovalHistory: any[];
    certificateAuditLogs: any[];
    certificateVerificationLogs: any[];
  }>({ reportApprovalHistory: [], certificateAuditLogs: [], certificateVerificationLogs: [] });

  // Report generation form options
  const [reportPositionId, setReportPositionId] = useState<string>('');
  const [includeVotersAppendix, setIncludeVotersAppendix] = useState<boolean>(false);
  const [voterScope, setVoterScope] = useState<'complete' | 'by_department' | 'accredited_only' | 'not_voted' | 'voted'>('complete');
  const [voterFilterValue, setVoterFilterValue] = useState<string>('');
  const [selectedVoterFields, setSelectedVoterFields] = useState<string[]>([
    'voterId',
    'fullName',
    'department',
    'accreditationStatus',
    'votingStatus',
  ]);
  const [returningOfficerName, setReturningOfficerName] = useState<string>(
    authSession.user?.name || 'Chief Returning Officer'
  );
  const [reportNotes, setReportNotes] = useState<string>('');
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);

  // Voters register state
  const [votersRows, setVotersRows] = useState<any[]>([]);
  const [voterDepartments, setVoterDepartments] = useState<string[]>([]);
  const [voterSearch, setVoterSearch] = useState<string>('');
  const [loadingVoters, setLoadingVoters] = useState(false);

  // Report preview & amendment modal state
  const [previewReport, setPreviewReport] = useState<any | null>(null);
  const [amendModalReport, setAmendModalReport] = useState<any | null>(null);
  const [amendReason, setAmendReason] = useState<string>('');

  // Certificates search / filters & Modals
  const [certSearch, setCertSearch] = useState('');
  const [certCategoryFilter, setCertCategoryFilter] = useState('');
  const [certStatusFilter, setCertStatusFilter] = useState('');
  const [previewCert, setPreviewCert] = useState<PreviewCertificateData | null>(null);
  const [revokeTargetCert, setRevokeTargetCert] = useState<any | null>(null);
  const [revokeReason, setRevokeReason] = useState('');

  // Participation single issuance form
  const [partVoterId, setPartVoterId] = useState('');
  const [partManualName, setPartManualName] = useState('');
  const [partTemplateId, setPartTemplateId] = useState('tpl-gvox-signature');
  const [partOrientation, setPartOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [isIssuingCert, setIsIssuingCert] = useState(false);

  // Winner issuance template choice
  const [winnerTemplateId, setWinnerTemplateId] = useState('tpl-gvox-signature');
  const [winnerOrientation, setWinnerOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [winnerShowVoteTotals, setWinnerShowVoteTotals] = useState(true);

  // Template customization studio
  const [editingTemplate, setEditingTemplate] = useState<PreviewTemplateConfig | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);

  // Bulk generator state
  const [bulkCategory, setBulkCategory] = useState<'PARTICIPATION' | 'WINNER'>('PARTICIPATION');
  const [bulkFilter, setBulkFilter] = useState<'all_eligible' | 'voted_only' | 'by_department' | 'selected_ids'>('voted_only');
  const [bulkDept, setBulkDept] = useState('');
  const [bulkSelectedVoterIds, setBulkSelectedVoterIds] = useState<string[]>([]);
  const [bulkTemplateId, setBulkTemplateId] = useState('tpl-gvox-signature');
  const [bulkOrientation, setBulkOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkProgressPct, setBulkProgressPct] = useState(0);
  const [bulkResult, setBulkResult] = useState<any | null>(null);

  // Verification tab state
  const [verifyQueryId, setVerifyQueryId] = useState('');
  const [verifyLookupResult, setVerifyLookupResult] = useState<any | null>(null);
  const [verifyingLookup, setVerifyingLookup] = useState(false);

  // History subfilter
  const [historySearch, setHistorySearch] = useState('');
  const [historyStream, setHistoryStream] = useState<'all' | 'reports' | 'certificates' | 'verifications'>('all');

  const isObserver = adminRole === 'observer';

  const authHeaders = useMemo(
    () => ({
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token]
  );

  const loadAllData = useCallback(async () => {
    setIsLoading(true);
    try {
      const qs = selectedElectionId ? `?electionId=${encodeURIComponent(selectedElectionId)}` : '';
      const [ovRes, repRes, tplRes, certRes, histRes] = await Promise.all([
        fetch(`/api/reports-centre/overview${qs}`, { headers: authHeaders }),
        fetch(`/api/reports-centre/reports${qs}`, { headers: authHeaders }),
        fetch('/api/reports-centre/templates', { headers: authHeaders }),
        fetch(`/api/reports-centre/certificates${qs}`, { headers: authHeaders }),
        fetch('/api/reports-centre/history', { headers: authHeaders }),
      ]);

      const [ov, rep, tpl, cert, hist] = await Promise.all([
        ovRes.json(),
        repRes.json(),
        tplRes.json(),
        certRes.json(),
        histRes.json(),
      ]);

      if (ov.success) {
        setAdminRole(ov.adminRole || 'admin');
        setMetrics(ov.metrics);
        setAnalytics(ov.analytics);
        setElectionsList(ov.elections || []);
        if (!selectedElectionId && ov.analytics?.election?.id) {
          setSelectedElectionId(ov.analytics.election.id);
        }
      }
      if (rep.success) {
        setReports(rep.reports || []);
        setReportVersions(rep.versions || []);
      }
      if (tpl.success) {
        const list = tpl.templates || [];
        setTemplates(list);
        if (!editingTemplate && list.length > 0) {
          setEditingTemplate(list[0]);
        }
      }
      if (cert.success) {
        setCertificates(cert.certificates || []);
      }
      if (hist.success) {
        setHistoryData({
          reportApprovalHistory: hist.reportApprovalHistory || [],
          certificateAuditLogs: hist.certificateAuditLogs || [],
          certificateVerificationLogs: hist.certificateVerificationLogs || [],
        });
      }
    } catch {
      notifyCrudFeedback('error', 'Failed to load Election Reports & Certificate Centre data.');
    } finally {
      setIsLoading(false);
    }
  }, [authHeaders, selectedElectionId, editingTemplate, notifyCrudFeedback]);

  const loadVotersRegister = useCallback(async () => {
    if (isObserver) return;
    setLoadingVoters(true);
    try {
      const params = new URLSearchParams();
      if (selectedElectionId) params.set('electionId', selectedElectionId);
      params.set('scope', voterScope);
      if (voterFilterValue) params.set('filterValue', voterFilterValue);
      if (voterSearch) params.set('search', voterSearch);
      params.set('fields', selectedVoterFields.join(','));
      const res = await fetch(`/api/reports-centre/voters-register?${params.toString()}`, {
        headers: authHeaders,
      });
      const data = await res.json();
      if (data.success) {
        setVotersRows(data.voters || []);
        setVoterDepartments(data.departments || []);
      }
    } catch {
      // silent fallback
    } finally {
      setLoadingVoters(false);
    }
  }, [isObserver, selectedElectionId, voterScope, voterFilterValue, voterSearch, selectedVoterFields, authHeaders]);

  useEffect(() => {
    void loadAllData();
  }, [selectedElectionId]);

  useEffect(() => {
    if (!isObserver) {
      void loadVotersRegister();
    }
  }, [activeSection, voterScope, voterFilterValue, voterSearch, selectedElectionId, isObserver]);

  const downloadAuthenticatedFile = async (
    url: string,
    defaultFilename: string,
    method: 'GET' | 'POST' = 'GET',
    body?: any
  ) => {
    try {
      const res = await fetch(url, {
        method,
        headers: authHeaders,
        body: method === 'POST' ? JSON.stringify(body || {}) : undefined,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        notifyCrudFeedback('error', err.message || 'Download failed.');
        return;
      }
      const disp = res.headers.get('content-disposition') || '';
      const match = disp.match(/filename="([^"]+)"/i);
      const filename = match?.[1] || defaultFilename;
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
      notifyCrudFeedback('success', `Downloaded ${filename}`);
      void loadAllData();
    } catch {
      notifyCrudFeedback('error', 'Network error while downloading document.');
    }
  };

  const handleGenerateReport = async () => {
    if (isObserver) return;
    setIsGeneratingReport(true);
    try {
      const res = await fetch('/api/reports-centre/reports/generate', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          electionId: selectedElectionId || analytics?.election?.id,
          positionId: reportPositionId || null,
          includeVotersRegister: includeVotersAppendix,
          voterFilterScope: voterScope,
          voterFilterValue,
          voterFields: selectedVoterFields,
          returningOfficerName,
          notes: reportNotes,
          initialStatus: 'DRAFT',
        }),
      });
      const data = await res.json();
      if (!data.success) {
        notifyCrudFeedback('error', data.message || 'Could not generate report.');
        return;
      }
      notifyCrudFeedback('success', `Generated report ${data.report.reportReference} (${data.report.status}).`);
      setPreviewReport(data.report);
      await loadAllData();
    } catch {
      notifyCrudFeedback('error', 'Failed to generate election report.');
    } finally {
      setIsGeneratingReport(false);
    }
  };

  const handleReportWorkflow = async (
    reportId: string,
    action: 'SUBMIT_FOR_VERIFICATION' | 'APPROVE' | 'ISSUE_OFFICIAL' | 'AMEND',
    reason?: string
  ) => {
    try {
      const res = await fetch(`/api/reports-centre/reports/${encodeURIComponent(reportId)}/workflow`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          action,
          amendmentReason: reason || '',
        }),
      });
      const data = await res.json();
      if (!data.success) {
        notifyCrudFeedback('error', data.message || 'Workflow action failed.');
        return;
      }
      notifyCrudFeedback('success', `Report ${data.report.reportReference} is now ${data.report.status}.`);
      setAmendModalReport(null);
      setAmendReason('');
      await loadAllData();
    } catch {
      notifyCrudFeedback('error', 'Failed updating report approval status.');
    }
  };

  const handleIssueParticipationCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isObserver) return;
    setIsIssuingCert(true);
    try {
      const res = await fetch('/api/reports-centre/certificates/issue', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          electionId: selectedElectionId || analytics?.election?.id,
          category: 'PARTICIPATION',
          recipientId: partVoterId || undefined,
          recipientName: partManualName || undefined,
          templateId: partTemplateId,
          orientation: partOrientation,
        }),
      });
      const data = await res.json();
      if (res.status === 409 && data.code === 'DUPLICATE_CERTIFICATE') {
        notifyCrudFeedback('error', data.message);
        return;
      }
      if (!data.success) {
        notifyCrudFeedback('error', data.message || 'Certificate issuance failed.');
        return;
      }
      notifyCrudFeedback('success', `Issued Participation Certificate ${data.certificate.certificateId}`);
      setPartManualName('');
      setPreviewCert(data.certificate);
      await loadAllData();
    } finally {
      setIsIssuingCert(false);
    }
  };

  const handleIssueWinnerCert = async (positionId: string, candidateId: string, regenerate = false) => {
    if (isObserver) return;
    setIsIssuingCert(true);
    try {
      const res = await fetch('/api/reports-centre/certificates/issue', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          electionId: selectedElectionId || analytics?.election?.id,
          category: 'WINNER',
          positionId,
          candidateId,
          templateId: winnerTemplateId,
          orientation: winnerOrientation,
          showVoteTotalsOnWinner: winnerShowVoteTotals,
          regenerate,
          regenerateReason: regenerate ? 'Authorized replacement issue by Administrator' : undefined,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        notifyCrudFeedback('error', data.message || 'Unable to issue Winner Certificate.');
        return;
      }
      notifyCrudFeedback('success', `Issued Winner Certificate ${data.certificate.certificateId}`);
      setPreviewCert(data.certificate);
      await loadAllData();
    } finally {
      setIsIssuingCert(false);
    }
  };

  const handleBulkGenerate = async () => {
    if (isObserver) return;
    setBulkRunning(true);
    setBulkProgressPct(25);
    setBulkResult(null);
    const timer = setInterval(() => {
      setBulkProgressPct((prev) => (prev < 88 ? prev + 14 : prev));
    }, 220);

    try {
      const res = await fetch('/api/reports-centre/certificates/bulk-generate', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          electionId: selectedElectionId || analytics?.election?.id,
          category: bulkCategory,
          participationFilter: bulkFilter,
          departmentFilter: bulkDept,
          selectedVoterIds: bulkSelectedVoterIds,
          templateId: bulkTemplateId,
          orientation: bulkOrientation,
        }),
      });
      const data = await res.json();
      setBulkProgressPct(100);
      if (!data.success) {
        notifyCrudFeedback('error', data.message || 'Bulk generation failed.');
        return;
      }
      setBulkResult(data);
      notifyCrudFeedback(
        'success',
        `Bulk complete: ${data.issuedCount} issued, ${data.skippedDuplicatesCount} duplicates skipped.`
      );
      await loadAllData();
    } catch {
      notifyCrudFeedback('error', 'Bulk generation encountered a network error.');
    } finally {
      clearInterval(timer);
      setBulkRunning(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!editingTemplate || isObserver) return;
    setSavingTemplate(true);
    try {
      const res = await fetch(`/api/reports-centre/templates/${encodeURIComponent(editingTemplate.id)}`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify(editingTemplate),
      });
      const data = await res.json();
      if (!data.success) {
        notifyCrudFeedback('error', data.message || 'Failed saving template.');
        return;
      }
      notifyCrudFeedback('success', `Template "${data.template.name}" saved.`);
      await loadAllData();
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleUploadTemplateAsset = (
    file: File | undefined,
    field: 'organizationLogoUrl' | 'signature1Url' | 'signature2Url' | 'officialSealUrl'
  ) => {
    if (!file || !editingTemplate) return;
    if (file.size > 2 * 1024 * 1024) {
      notifyCrudFeedback('error', 'Please upload an image under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setEditingTemplate({ ...editingTemplate, [field]: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRevokeCertificate = async () => {
    if (!revokeTargetCert || !revokeReason.trim()) return;
    try {
      const res = await fetch(
        `/api/reports-centre/certificates/${encodeURIComponent(revokeTargetCert.certificateId)}/revoke`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ reason: revokeReason }),
        }
      );
      const data = await res.json();
      if (!data.success) {
        notifyCrudFeedback('error', data.message || 'Failed revoking certificate.');
        return;
      }
      notifyCrudFeedback('success', `Certificate ${revokeTargetCert.certificateId} revoked.`);
      setRevokeTargetCert(null);
      setRevokeReason('');
      await loadAllData();
    } catch {
      notifyCrudFeedback('error', 'Failed revoking certificate.');
    }
  };

  const handleVerifyLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const id = verifyQueryId.trim();
    if (!id) return;
    setVerifyingLookup(true);
    try {
      const res = await fetch(`/api/public/verify-certificate/${encodeURIComponent(id)}`);
      const data = await res.json();
      setVerifyLookupResult(data);
      await loadAllData();
    } finally {
      setVerifyingLookup(false);
    }
  };

  const filteredCertificates = useMemo(() => {
    return certificates.filter((c) => {
      if (certCategoryFilter && c.category !== certCategoryFilter) return false;
      if (certStatusFilter && c.verificationStatus !== certStatusFilter) return false;
      if (certSearch) {
        const q = certSearch.toLowerCase();
        const hit =
          String(c.certificateId || '').toLowerCase().includes(q) ||
          String(c.recipientName || '').toLowerCase().includes(q) ||
          String(c.positionTitle || '').toLowerCase().includes(q) ||
          String(c.electionTitle || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [certificates, certCategoryFilter, certStatusFilter, certSearch]);

  const templatesMap = useMemo(() => {
    const m = new Map<string, PreviewTemplateConfig>();
    for (const t of templates) m.set(t.id, t);
    return m;
  }, [templates]);

  const activeTemplateFor = (tplId?: string): PreviewTemplateConfig => {
    return (
      (tplId && templatesMap.get(tplId)) ||
      templates[0] || {
        id: 'tpl-gvox-signature',
        styleKey: 'gvox_signature',
        name: 'G-VOX Signature Design',
        accentColor: '#F36B14',
        secondaryColor: '#111111',
        orientation: 'landscape',
        headingParticipation: 'CERTIFICATE OF PARTICIPATION',
        headingWinner: 'CERTIFICATE OF ELECTION VICTORY',
        subheadingText: 'Official G-VOX Electoral Certification',
        bodyTextParticipation: 'Verified participant in the G-VOX Electronic Election.',
        bodyTextWinner: 'Duly elected candidate certified by official election returns.',
        footerNote: 'Verified via G-VOX QR Code.',
        signatory1Name: 'Chief Returning Officer',
        signatory1Title: 'Returning Officer',
        signatory2Name: 'Electoral Administrator',
        signatory2Title: 'Approving Authority',
        organizationLogoUrl: '',
        signature1Url: '',
        signature2Url: '',
        officialSealUrl: '',
        showVoteTotalsOnWinner: true,
        showCandidatePhotoOnWinner: true,
      }
    );
  };

  const getReportPdfUrl = (reportId: string, posId?: string | null) => {
    const params = new URLSearchParams({ format: 'pdf' });
    if (posId) params.set('positionId', posId);
    if (includeVotersAppendix && !isObserver) {
      params.set('includeVoters', '1');
      params.set('voterScope', voterScope);
      if (voterFilterValue) params.set('voterFilterValue', voterFilterValue);
      params.set('voterFields', selectedVoterFields.join(','));
    }
    return `/api/reports-centre/reports/${encodeURIComponent(reportId)}/download?${params.toString()}`;
  };

  const getReportDocxUrl = (reportId: string, posId?: string | null) => {
    const params = new URLSearchParams({ format: 'docx' });
    if (posId) params.set('positionId', posId);
    if (includeVotersAppendix && !isObserver) {
      params.set('includeVoters', '1');
      params.set('voterScope', voterScope);
      if (voterFilterValue) params.set('voterFilterValue', voterFilterValue);
      params.set('voterFields', selectedVoterFields.join(','));
    }
    return `/api/reports-centre/reports/${encodeURIComponent(reportId)}/download?${params.toString()}`;
  };

  return (
    <div className="space-y-6">
      {/* Executive Header Bar with Election Filter & Observer Notice */}
      <div className="bg-white border border-[#111111]/10 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#C2510A]">
            G-VOX Reporting &amp; Certification Command
          </p>
          <h2 className="text-xl font-black text-[#111111] tracking-tight">
            Election Reports, Results &amp; Certificate Management Centre
          </h2>
          <p className="text-xs text-[#111111]/70">
            Generate audited PDF &amp; Word reports, verify position results, customize 5 institutional certificate designs, and verify QR credentials.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            value={selectedElectionId}
            onChange={(e) => setSelectedElectionId(e.target.value)}
            aria-label="Filter by election"
            className="bg-[#FFF1E6]/60 border border-[#F36B14]/25 rounded-xl px-3 py-2 text-xs font-bold text-[#111111] focus:outline-none focus:border-[#F36B14] max-w-[260px]"
          >
            {electionsList.map((el) => (
              <option key={el.id} value={el.id}>
                {el.title} ({String(el.status || 'active').toUpperCase()})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void loadAllData()}
            className="admin-cmd-btn admin-cmd-btn-surface text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#F36B14] ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Data</span>
          </button>
        </div>
      </div>

      {isObserver && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-950 flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            <strong>Observer Read-Only Mode:</strong> You can inspect election reports, candidate lists, results, and verify certificates. Private voter lists, approvals, template edits, and certificate issuance are restricted to authorized Administrators.
          </span>
        </div>
      )}

      {/* KPI Metrics Strip (10 Core Indicators, Clean Flat Typography) */}
      {metrics && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
          <div className="bg-white border border-[#111111]/10 rounded-xl p-3.5">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#111111]/60">Elections · Completed</p>
            <p className="text-xl font-black text-[#111111] mt-1">
              {metrics.totalElections} <span className="text-xs font-bold text-[#111111]/55">/ {metrics.completedElections} closed</span>
            </p>
          </div>
          <div className="bg-white border border-[#111111]/10 rounded-xl p-3.5">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#111111]/60">Reports · Official</p>
            <p className="text-xl font-black text-[#F36B14] mt-1">
              {metrics.reportsGenerated} <span className="text-xs font-bold text-[#111111]/55">/ {metrics.officialReportsIssued} official</span>
            </p>
          </div>
          <div className="bg-white border border-[#111111]/10 rounded-xl p-3.5">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#111111]/60">Awaiting Approval</p>
            <p className="text-xl font-black text-[#C2510A] mt-1">
              {metrics.reportsAwaitingApproval} <span className="text-xs font-bold text-[#111111]/55">reports</span>
            </p>
          </div>
          <div className="bg-white border border-[#111111]/10 rounded-xl p-3.5">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#111111]/60">Certificates Issued</p>
            <p className="text-xl font-black text-[#111111] mt-1">
              {metrics.participationCertificatesGenerated} <span className="text-xs font-bold text-[#111111]/55">part · {metrics.winnerCertificatesGenerated} win</span>
            </p>
          </div>
          <div className="bg-white border border-[#111111]/10 rounded-xl p-3.5">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#111111]/60">Registry Status</p>
            <p className="text-xl font-black text-emerald-700 mt-1">
              {metrics.validCertificates} <span className="text-xs font-bold text-red-700">/ {metrics.revokedCertificates} revoked · {metrics.certificatesAwaitingIssuance} pending</span>
            </p>
          </div>
        </div>
      )}

      {/* 10-Section Navigation Tabs */}
      <div className="bg-white border border-[#111111]/10 rounded-2xl p-2 flex flex-wrap gap-1.5">
        {SECTIONS_META.map((sec) => {
          const Icon = sec.icon;
          const active = activeSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveSection(sec.id)}
              className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                active
                  ? 'bg-[#F36B14] text-white shadow-xs'
                  : 'bg-[#FFF1E6]/45 text-[#111111] hover:bg-[#FFF1E6]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white' : 'text-[#F36B14]'}`} />
              <span>{sec.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION 1: ELECTION REPORTS */}
      {activeSection === 'election_reports' && (
        <div className="space-y-5">
          {/* Generate Official Report Builder */}
          <div className="bg-white border border-[#111111]/10 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#111111]/10 pb-3">
              <div>
                <h3 className="text-base font-black text-[#111111]">Automatic Election Report Generator</h3>
                <p className="text-xs text-[#111111]/70">
                  Compiles Cover Page, Election Info, Candidate &amp; Voters Registers, Turnout Denominator Statistics, Results by Position, Executive Summary &amp; Administrative Certification into PDF and editable DOCX.
                </p>
              </div>
              {analytics && (
                <span className="text-[11px] font-mono font-bold text-[#C2510A]">
                  {analytics.election.isScratchCardElection ? 'Scratch Card Mode' : 'Registered Voter Mode'} · Turnout: {analytics.statistics.turnoutPercentage.toFixed(1)}%
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-bold text-[#111111] block">Report Scope</label>
                <select
                  value={reportPositionId}
                  onChange={(e) => setReportPositionId(e.target.value)}
                  className="w-full bg-[#FFF1E6]/40 border border-[#111111]/15 rounded-xl px-3 py-2 font-semibold text-[#111111]"
                >
                  <option value="">Complete Election Report (All Positions + Appendices)</option>
                  {(analytics?.positions || []).map((p: any) => (
                    <option key={p.positionId} value={p.positionId}>
                      Single Position Only: {p.positionTitle}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-[#111111] block">Chief Returning Officer</label>
                <input
                  type="text"
                  value={returningOfficerName}
                  onChange={(e) => setReturningOfficerName(e.target.value)}
                  className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2 text-[#111111]"
                  placeholder="Enter Returning Officer full name"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-[#111111] block">Observations / Notes (Optional)</label>
                <input
                  type="text"
                  value={reportNotes}
                  onChange={(e) => setReportNotes(e.target.value)}
                  className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2 text-[#111111]"
                  placeholder="e.g., Verified digital returns with 0 irregularities"
                />
              </div>
            </div>

            {!isObserver && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#111111]/10">
                <label className="flex items-center gap-2 text-xs font-bold text-[#111111] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeVotersAppendix}
                    onChange={(e) => setIncludeVotersAppendix(e.target.checked)}
                    className="accent-[#F36B14] w-4 h-4"
                  />
                  <span>Include Authorized Voters Register Appendix ({voterScope.replace(/_/g, ' ')}, {selectedVoterFields.length} fields — Voting Access Codes excluded)</span>
                </label>

                <button
                  type="button"
                  disabled={isGeneratingReport || !analytics}
                  onClick={handleGenerateReport}
                  className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                >
                  <FileText className="w-4 h-4 text-white" />
                  <span>{isGeneratingReport ? 'Compiling Report...' : 'Generate Draft Election Report'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Generated Reports Lifecycle Table */}
          <div className="bg-white border border-[#111111]/10 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#111111]/10 flex items-center justify-between">
              <h4 className="text-sm font-black text-[#111111]">Generated Reports &amp; Approval Workflow</h4>
              <span className="text-xs font-mono text-[#111111]/60 tabular-nums">{reports.length} report(s)</span>
            </div>

            {reports.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#111111]/65">
                No election reports generated yet. Use the generator above to compile an official election report.
              </div>
            ) : (
              <div className="divide-y divide-[#111111]/10">
                {reports.map((rpt) => {
                  const st = String(rpt.status || 'DRAFT').toUpperCase();
                  return (
                    <div key={rpt.id} className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-black text-[#111111]">{rpt.reportReference}</span>
                          <span className="text-[#111111]/40">·</span>
                          <span className="font-extrabold text-[#C2510A]">
                            {st.replace(/_/g, ' ')} (v{rpt.version || 1})
                          </span>
                          <span className="text-[#111111]/40">·</span>
                          <span className="text-[#111111]/65 font-mono">
                            {formatWat12hDateTime(rpt.updatedAt || rpt.createdAt, { shortMonth: true })}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-[#111111] truncate">{rpt.electionTitle}</p>
                        <p className="text-[11px] text-[#111111]/65">
                          Generated by {rpt.generatedByName}
                          {rpt.approvedByName ? ` · Approved by ${rpt.approvedByName}` : ''}
                          {rpt.amendmentReason ? ` · Amendment: ${rpt.amendmentReason}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewReport(rpt)}
                          className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#F36B14]" />
                          <span>Preview</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            downloadAuthenticatedFile(
                              getReportPdfUrl(rpt.id, rpt.positionId),
                              `GVOX_Election_Report_${rpt.reportReference}.pdf`
                            )
                          }
                          className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                        >
                          <Download className="w-3.5 h-3.5 text-[#F36B14]" />
                          <span>PDF</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            downloadAuthenticatedFile(
                              getReportDocxUrl(rpt.id, rpt.positionId),
                              `GVOX_Election_Report_${rpt.reportReference}.docx`
                            )
                          }
                          className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-[#F36B14]" />
                          <span>Word (.docx)</span>
                        </button>

                        {!isObserver && st === 'DRAFT' && (
                          <button
                            type="button"
                            onClick={() => handleReportWorkflow(rpt.id, 'SUBMIT_FOR_VERIFICATION')}
                            className="admin-cmd-btn admin-cmd-btn-soft text-xs"
                          >
                            <span>Submit Verification</span>
                          </button>
                        )}

                        {!isObserver && (st === 'DRAFT' || st === 'AWAITING_VERIFICATION') && (
                          <button
                            type="button"
                            onClick={() => handleReportWorkflow(rpt.id, 'APPROVE')}
                            className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                            <span>Approve Results</span>
                          </button>
                        )}

                        {!isObserver && st === 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() => handleReportWorkflow(rpt.id, 'ISSUE_OFFICIAL')}
                            className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-white" />
                            <span>Issue Official</span>
                          </button>
                        )}

                        {!isObserver && (st === 'OFFICIAL' || st === 'APPROVED' || st === 'AMENDED') && (
                          <button
                            type="button"
                            onClick={() => setAmendModalReport(rpt)}
                            className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                          >
                            <span>Amend (v{(rpt.version || 1) + 1})</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2: VOTERS REGISTERS */}
      {activeSection === 'voters_registers' && (
        <div className="bg-white border border-[#111111]/10 rounded-2xl p-5 space-y-4">
          {isObserver ? (
            <div className="p-8 text-center text-xs text-[#111111]/70 space-y-2">
              <Lock className="w-8 h-8 text-[#F36B14] mx-auto" />
              <p className="font-extrabold text-sm text-[#111111]">Private Voters Register Restricted</p>
              <p>Observer accounts cannot view or export individual voter contact registers.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-black text-[#111111]">Authorized Voters Register &amp; Field Selection</h3>
                  <p className="text-xs text-[#111111]/70">
                    Passwords, voting access codes, scratch card serials, and candidate vote selections are strictly omitted.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={voterScope}
                    onChange={(e) => setVoterScope(e.target.value as any)}
                    className="bg-[#FFF1E6]/60 border border-[#F36B14]/25 rounded-xl px-3 py-2 text-xs font-bold text-[#111111]"
                  >
                    <option value="complete">Complete Voters List</option>
                    <option value="accredited_only">Accredited Voters Only</option>
                    <option value="voted">Voters Who Successfully Voted</option>
                    <option value="not_voted">Registered Voters Not Voted</option>
                    <option value="by_department">Filter by Department / Group</option>
                  </select>

                  {voterScope === 'by_department' && (
                    <select
                      value={voterFilterValue}
                      onChange={(e) => setVoterFilterValue(e.target.value)}
                      className="bg-white border border-[#111111]/15 rounded-xl px-3 py-2 text-xs font-bold text-[#111111]"
                    >
                      <option value="">All Departments</option>
                      {voterDepartments.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  )}

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#111111]/50 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={voterSearch}
                      onChange={(e) => setVoterSearch(e.target.value)}
                      placeholder="Search voter name or ID..."
                      className="pl-8 pr-3 py-2 bg-white border border-[#111111]/15 rounded-xl text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Selectable Export Fields */}
              <div className="p-3 rounded-xl bg-[#FFF1E6]/45 border border-[#F36B14]/15 space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                  Selectable Fields Included in Register View &amp; PDF/DOCX Export
                </p>
                <div className="flex flex-wrap gap-3 text-xs">
                  {VOTER_EXPORT_FIELDS.map((fld) => (
                    <label key={fld.key} className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-[#111111]">
                      <input
                        type="checkbox"
                        checked={selectedVoterFields.includes(fld.key)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedVoterFields([...selectedVoterFields, fld.key]);
                          } else if (selectedVoterFields.length > 1) {
                            setSelectedVoterFields(selectedVoterFields.filter((k) => k !== fld.key));
                          }
                        }}
                        className="accent-[#F36B14]"
                      />
                      <span>{fld.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto border border-[#111111]/10 rounded-xl">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="bg-[#111111] text-white text-[10px] uppercase">
                    <tr>
                      <th className="px-3 py-2.5">S/N</th>
                      {selectedVoterFields.map((fk) => (
                        <th key={fk} className="px-3 py-2.5">
                          {VOTER_EXPORT_FIELDS.find((x) => x.key === fk)?.label || fk}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#111111]/10">
                    {loadingVoters ? (
                      <tr><td colSpan={selectedVoterFields.length + 1} className="p-8 text-center text-[#111111]/60">Loading register...</td></tr>
                    ) : votersRows.length === 0 ? (
                      <tr><td colSpan={selectedVoterFields.length + 1} className="p-8 text-center text-[#111111]/60">No voter records match this filter.</td></tr>
                    ) : (
                      votersRows.map((row, idx) => (
                        <tr key={row.id || idx} className="hover:bg-[#FFF1E6]/35">
                          <td className="px-3 py-2 font-mono">{idx + 1}</td>
                          {selectedVoterFields.map((fk) => (
                            <td key={fk} className="px-3 py-2">
                              {String(row[fk] ?? '—')}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* SECTION 3: CANDIDATE REGISTERS */}
      {activeSection === 'candidate_registers' && (
        <div className="space-y-4">
          {(analytics?.positions || []).length === 0 ? (
            <div className="bg-white border border-[#111111]/10 rounded-2xl p-10 text-center text-xs text-[#111111]/65">
              No elective positions or candidates found for this election.
            </div>
          ) : (
            (analytics?.positions || []).map((pos: any) => (
              <div key={pos.positionId} className="bg-white border border-[#111111]/10 rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FFF1E6]/50 border-b border-[#F36B14]/15 flex items-center justify-between">
                  <h3 className="text-sm font-black text-[#111111]">{pos.positionTitle}</h3>
                  <span className="text-xs font-mono font-bold text-[#C2510A] tabular-nums">
                    {pos.totalCandidates} Aspirant(s)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#111111] text-white text-[10px] uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Candidate</th>
                        <th className="px-4 py-2.5">Candidate ID</th>
                        <th className="px-4 py-2.5">Party / Affiliation</th>
                        <th className="px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#111111]/10">
                      {pos.candidates.map((c: any) => (
                        <tr key={c.candidateId}>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              {c.photoUrl ? (
                                <img
                                  src={c.photoUrl}
                                  alt={c.fullName}
                                  className="w-8 h-8 rounded-lg object-cover object-top border border-[#111111]/15 shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-lg bg-[#FFF1E6] text-[#C2510A] font-black flex items-center justify-center shrink-0">
                                  {c.fullName.charAt(0)}
                                </div>
                              )}
                              <span className="font-bold text-[#111111]">{c.fullName}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-mono">{c.candidateNumber || c.candidateId.slice(0, 10)}</td>
                          <td className="px-4 py-2.5">{c.partyOrAffiliation}</td>
                          <td className="px-4 py-2.5 font-semibold text-emerald-700">{c.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* SECTION 4: ELECTION RESULTS */}
      {activeSection === 'election_results' && analytics && (
        <div className="space-y-4">
          <div className="bg-white border border-[#111111]/10 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <p className="font-extrabold text-[#111111]">
                {analytics.statistics.turnoutFormula}
              </p>
              <p className="text-[#111111]/70">
                Denominator: <strong>{analytics.statistics.eligibleElectorateDenominator}</strong> ({analytics.statistics.denominatorDescription}) · Recorded Ballots: <strong>{analytics.statistics.totalRecordedBallots}</strong> · Turnout: <strong className="text-[#F36B14]">{analytics.statistics.turnoutPercentage.toFixed(2)}%</strong>
              </p>
            </div>
            <span className={`font-extrabold ${analytics.hasApprovedResultsReport ? 'text-emerald-700' : 'text-amber-700'}`}>
              {analytics.hasApprovedResultsReport ? 'Results Report Verified & Approved' : 'Results Pending Official Report Approval'}
            </span>
          </div>

          {analytics.positions.map((pos: any) => (
            <div key={pos.positionId} className="bg-white border border-[#111111]/10 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#111111]/10 pb-3">
                <div>
                  <h3 className="text-base font-black text-[#111111]">{pos.positionTitle}</h3>
                  <p className="text-xs text-[#111111]/65 tabular-nums">
                    Total Valid Votes Cast: <strong>{pos.totalVotesCast}</strong> · Outcome Status: <strong>{pos.status.replace(/_/g, ' ')}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {reports[0] && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadAuthenticatedFile(
                          getReportPdfUrl(reports[0].id, pos.positionId),
                          `Position_Report_${pos.positionTitle.replace(/\s+/g, '_')}.pdf`
                        )
                      }
                      className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                    >
                      <Download className="w-3.5 h-3.5 text-[#F36B14]" />
                      <span>Position PDF</span>
                    </button>
                  )}
                </div>
              </div>

              {pos.isTie && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-bold flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Tie Detected between {pos.tiedCandidateNames.join(' & ')}. Winner declaration and Winner Certificate issuance are blocked until resolved.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
                <div className="lg:col-span-2 overflow-x-auto">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead className="bg-[#F36B14] text-white text-[10px] uppercase">
                      <tr>
                        <th className="px-3 py-2">Rank</th>
                        <th className="px-3 py-2">Candidate</th>
                        <th className="px-3 py-2">Party / Group</th>
                        <th className="px-3 py-2">Votes</th>
                        <th className="px-3 py-2">% Share</th>
                        <th className="px-3 py-2">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#111111]/10">
                      {pos.candidates.map((c: any) => (
                        <tr key={c.candidateId} className={c.isWinner ? 'bg-[#FFF1E6]/50 font-semibold' : ''}>
                          <td className="px-3 py-2 font-mono">#{c.rank}</td>
                          <td className="px-3 py-2 font-bold">{c.fullName}</td>
                          <td className="px-3 py-2">{c.partyOrAffiliation}</td>
                          <td className="px-3 py-2 font-mono font-black text-[#C2510A]">{c.votesCount}</td>
                          <td className="px-3 py-2 font-mono">{c.percentageOfValidVotes.toFixed(1)}%</td>
                          <td className="px-3 py-2">{c.outcomeLabel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {pos.candidates.length > 0 && (
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={pos.candidates} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                        <XAxis dataKey="fullName" tick={{ fontSize: 10 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                        <Tooltip formatter={(val: any) => [`${val} votes`, 'Votes']} />
                        <Bar dataKey="votesCount" radius={[6, 6, 0, 0]}>
                          {pos.candidates.map((c: any) => (
                            <Cell key={c.candidateId} fill={c.isWinner ? '#F36B14' : '#111111'} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SECTION 5: PARTICIPATION CERTIFICATES */}
      {activeSection === 'participation_certificates' && (
        <div className="space-y-5">
          {!isObserver && (
            <form onSubmit={handleIssueParticipationCert} className="bg-white border border-[#111111]/10 rounded-2xl p-5 space-y-4">
              <h3 className="text-base font-black text-[#111111]">Issue Individual Election Participation Certificate</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="font-bold text-[#111111] block">Select Accredited Voter</label>
                  <select
                    value={partVoterId}
                    onChange={(e) => {
                      setPartVoterId(e.target.value);
                      if (e.target.value) setPartManualName('');
                    }}
                    className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2"
                  >
                    <option value="">-- Choose Voter or Type Below --</option>
                    {votersRows.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.fullName} ({v.voterId}) {v.hasVoted ? '· Voted' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#111111] block">Or Participant Name</label>
                  <input
                    type="text"
                    value={partManualName}
                    onChange={(e) => {
                      setPartManualName(e.target.value);
                      if (e.target.value) setPartVoterId('');
                    }}
                    placeholder="Full name (for scratch card / delegate)"
                    className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#111111] block">Design Template</label>
                  <select
                    value={partTemplateId}
                    onChange={(e) => setPartTemplateId(e.target.value)}
                    className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2"
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#111111] block">Orientation</label>
                  <select
                    value={partOrientation}
                    onChange={(e) => setPartOrientation(e.target.value as any)}
                    className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2"
                  >
                    <option value="landscape">A4 Landscape (Default)</option>
                    <option value="portrait">A4 Portrait</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isIssuingCert || (!partVoterId && !partManualName.trim())}
                  className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                >
                  <Award className="w-4 h-4 text-white" />
                  <span>{isIssuingCert ? 'Issuing Certificate...' : 'Issue Participation Certificate'}</span>
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-[#111111]/10 rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-black text-[#111111]">Issued Participation Certificates</h4>
              <input
                type="text"
                value={certSearch}
                onChange={(e) => setCertSearch(e.target.value)}
                placeholder="Search recipient or Certificate ID..."
                className="bg-white border border-[#111111]/15 rounded-xl px-3 py-1.5 text-xs"
              />
            </div>

            <div className="divide-y divide-[#111111]/10">
              {filteredCertificates
                .filter((c) => c.category === 'PARTICIPATION')
                .map((cert) => (
                  <div key={cert.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-extrabold text-[#111111]">
                        {cert.recipientName} <span className="font-mono text-[#C2510A]">· {cert.certificateId}</span>
                      </p>
                      <p className="text-[11px] text-[#111111]/65">
                        {cert.electionTitle} · Status: <strong className={cert.verificationStatus === 'REVOKED' ? 'text-red-700' : 'text-emerald-700'}>{cert.verificationStatus}</strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewCert(cert)}
                        className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#F36B14]" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadAuthenticatedFile(
                            `/api/reports-centre/certificates/${encodeURIComponent(cert.certificateId)}/download`,
                            `GVOX_Participation_Certificate_${cert.recipientName}.pdf`
                          )
                        }
                        className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                      >
                        <Download className="w-3.5 h-3.5 text-[#F36B14]" />
                        <span>PDF</span>
                      </button>
                      {!isObserver && cert.verificationStatus === 'VALID' && (
                        <button
                          type="button"
                          onClick={() => setRevokeTargetCert(cert)}
                          className="admin-cmd-btn admin-cmd-btn-surface text-xs text-red-700"
                        >
                          <span>Revoke</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              {filteredCertificates.filter((c) => c.category === 'PARTICIPATION').length === 0 && (
                <p className="py-6 text-center text-xs text-[#111111]/60">No participation certificates issued yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 6: WINNER CERTIFICATES */}
      {activeSection === 'winner_certificates' && analytics && (
        <div className="space-y-4">
          {!analytics.hasApprovedResultsReport && (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950">
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-extrabold">Winner Certificate Issuance Gated Pending Official Approval</p>
                  <p className="mt-0.5">
                    Generate and approve an Election Report under <strong>Election Reports</strong> before issuing Winner Certificates.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveSection('election_reports')}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs shrink-0"
              >
                <span>Go to Election Reports</span>
              </button>
            </div>
          )}

          {!isObserver && (
            <div className="bg-white border border-[#111111]/10 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="font-bold text-[#111111] block mb-1">Winner Certificate Template</label>
                <select
                  value={winnerTemplateId}
                  onChange={(e) => setWinnerTemplateId(e.target.value)}
                  className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2"
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold text-[#111111] block mb-1">Orientation</label>
                <select
                  value={winnerOrientation}
                  onChange={(e) => setWinnerOrientation(e.target.value as any)}
                  className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2"
                >
                  <option value="landscape">A4 Landscape</option>
                  <option value="portrait">A4 Portrait</option>
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 font-bold text-[#111111] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={winnerShowVoteTotals}
                    onChange={(e) => setWinnerShowVoteTotals(e.target.checked)}
                    className="accent-[#F36B14]"
                  />
                  <span>Display total votes &amp; % share on Winner Certificate</span>
                </label>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {analytics.positions.map((pos: any) => {
              const winner = pos.candidates.find((c: any) => c.isWinner);
              const existingCert = winner
                ? certificates.find(
                    (c) =>
                      c.electionId === analytics.election.id &&
                      c.category === 'WINNER' &&
                      c.positionId === pos.positionId &&
                      c.verificationStatus === 'VALID'
                  )
                : null;

              return (
                <div key={pos.positionId} className="bg-white border border-[#111111]/10 rounded-2xl p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-black text-[#111111]">{pos.positionTitle}</h4>
                    <span className="font-mono font-bold text-[#C2510A] tabular-nums">{pos.totalVotesCast} votes</span>
                  </div>

                  {pos.isTie ? (
                    <p className="text-amber-800 font-semibold">
                      Tie detected ({pos.tiedCandidateNames.join(' & ')}). Cannot declare winner.
                    </p>
                  ) : winner ? (
                    <div className="flex items-center gap-3 bg-[#FFF1E6]/45 p-3 rounded-xl border border-[#F36B14]/15">
                      {winner.photoUrl ? (
                        <img src={winner.photoUrl} alt={winner.fullName} className="w-11 h-11 rounded-lg object-cover object-top shrink-0" />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-[#F36B14] text-white font-black flex items-center justify-center shrink-0">
                          {winner.fullName.charAt(0)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-black text-[#111111] truncate">{winner.fullName}</p>
                        <p className="text-[11px] text-[#111111]/70">
                          {winner.partyOrAffiliation} · {winner.votesCount} votes ({winner.percentageOfValidVotes.toFixed(1)}%)
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[#111111]/60 italic">No winner available for this position yet.</p>
                  )}

                  {winner && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      {existingCert ? (
                        <>
                          <span className="font-mono font-bold text-emerald-700">Issued: {existingCert.certificateId}</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewCert(existingCert)}
                              className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#F36B14]" />
                              <span>Preview</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                downloadAuthenticatedFile(
                                  `/api/reports-centre/certificates/${encodeURIComponent(existingCert.certificateId)}/download`,
                                  `GVOX_Winner_Certificate_${winner.fullName}.pdf`
                                )
                              }
                              className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                            >
                              <Download className="w-3.5 h-3.5 text-white" />
                              <span>PDF</span>
                            </button>
                            {!isObserver && (
                              <button
                                type="button"
                                onClick={() => handleIssueWinnerCert(pos.positionId, winner.candidateId, true)}
                                className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                              >
                                <span>Reissue</span>
                              </button>
                            )}
                          </div>
                        </>
                      ) : (
                        !isObserver && (
                          <button
                            type="button"
                            disabled={!analytics.hasApprovedResultsReport || isIssuingCert}
                            onClick={() => handleIssueWinnerCert(pos.positionId, winner.candidateId)}
                            className="admin-cmd-btn admin-cmd-btn-primary text-xs w-full"
                          >
                            <Award className="w-3.5 h-3.5 text-white" />
                            <span>Issue Official Winner Certificate</span>
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 7: CERTIFICATE TEMPLATES STUDIO */}
      {activeSection === 'certificate_templates' && editingTemplate && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-5 bg-white border border-[#111111]/10 rounded-2xl p-5 space-y-4 text-xs">
            <div>
              <h3 className="text-base font-black text-[#111111]">5 Official Certificate Design Templates</h3>
              <p className="text-[#111111]/70">Customize headings, logos, signatures, official seal, and orientation with instant real-data preview.</p>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setEditingTemplate({ ...tpl })}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    editingTemplate.id === tpl.id
                      ? 'bg-[#FFF1E6] border-[#F36B14]'
                      : 'bg-white border-[#111111]/12 hover:border-[#F36B14]/45'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-[#111111]">{tpl.name}</span>
                    <span className="font-mono text-[10px] uppercase text-[#C2510A]">{tpl.orientation}</span>
                  </div>
                </button>
              ))}
            </div>

            {!isObserver && (
              <div className="space-y-3 border-t border-[#111111]/10 pt-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-bold text-[#111111] block mb-1">Orientation</label>
                    <select
                      value={editingTemplate.orientation}
                      onChange={(e) =>
                        setEditingTemplate({ ...editingTemplate, orientation: e.target.value as any })
                      }
                      className="w-full bg-white border border-[#111111]/15 rounded-xl px-2.5 py-2"
                    >
                      <option value="landscape">Landscape (A4)</option>
                      <option value="portrait">Portrait (A4)</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-[#111111] block mb-1">Subheading</label>
                    <input
                      type="text"
                      value={editingTemplate.subheadingText}
                      onChange={(e) => setEditingTemplate({ ...editingTemplate, subheadingText: e.target.value })}
                      className="w-full bg-white border border-[#111111]/15 rounded-xl px-2.5 py-2"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-[#111111] block mb-1">Participation Heading</label>
                  <input
                    type="text"
                    value={editingTemplate.headingParticipation}
                    onChange={(e) =>
                      setEditingTemplate({ ...editingTemplate, headingParticipation: e.target.value })
                    }
                    className="w-full bg-white border border-[#111111]/15 rounded-xl px-2.5 py-2"
                  />
                </div>

                <div>
                  <label className="font-bold text-[#111111] block mb-1">Winner Heading</label>
                  <input
                    type="text"
                    value={editingTemplate.headingWinner}
                    onChange={(e) => setEditingTemplate({ ...editingTemplate, headingWinner: e.target.value })}
                    className="w-full bg-white border border-[#111111]/15 rounded-xl px-2.5 py-2"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-bold text-[#111111] block mb-1">Signatory 1 Name</label>
                    <input
                      type="text"
                      value={editingTemplate.signatory1Name}
                      onChange={(e) => setEditingTemplate({ ...editingTemplate, signatory1Name: e.target.value })}
                      className="w-full bg-white border border-[#111111]/15 rounded-xl px-2.5 py-2"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#111111] block mb-1">Signatory 1 Title</label>
                    <input
                      type="text"
                      value={editingTemplate.signatory1Title}
                      onChange={(e) => setEditingTemplate({ ...editingTemplate, signatory1Title: e.target.value })}
                      className="w-full bg-white border border-[#111111]/15 rounded-xl px-2.5 py-2"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-bold text-[#111111] block mb-1">Signatory 2 Name</label>
                    <input
                      type="text"
                      value={editingTemplate.signatory2Name}
                      onChange={(e) => setEditingTemplate({ ...editingTemplate, signatory2Name: e.target.value })}
                      className="w-full bg-white border border-[#111111]/15 rounded-xl px-2.5 py-2"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#111111] block mb-1">Signatory 2 Title</label>
                    <input
                      type="text"
                      value={editingTemplate.signatory2Title}
                      onChange={(e) => setEditingTemplate({ ...editingTemplate, signatory2Title: e.target.value })}
                      className="w-full bg-white border border-[#111111]/15 rounded-xl px-2.5 py-2"
                    />
                  </div>
                </div>

                {/* Upload Organization Logo / Signatures / Seal */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <label className="admin-cmd-btn admin-cmd-btn-surface text-[11px] cursor-pointer justify-center">
                    <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>Org Logo</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      className="hidden"
                      onChange={(e) => handleUploadTemplateAsset(e.target.files?.[0], 'organizationLogoUrl')}
                    />
                  </label>
                  <label className="admin-cmd-btn admin-cmd-btn-surface text-[11px] cursor-pointer justify-center">
                    <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>Signature 1</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      className="hidden"
                      onChange={(e) => handleUploadTemplateAsset(e.target.files?.[0], 'signature1Url')}
                    />
                  </label>
                  <label className="admin-cmd-btn admin-cmd-btn-surface text-[11px] cursor-pointer justify-center">
                    <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>Official Seal</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      className="hidden"
                      onChange={(e) => handleUploadTemplateAsset(e.target.files?.[0], 'officialSealUrl')}
                    />
                  </label>
                </div>

                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingTemplate.showVoteTotalsOnWinner}
                      onChange={(e) =>
                        setEditingTemplate({ ...editingTemplate, showVoteTotalsOnWinner: e.target.checked })
                      }
                      className="accent-[#F36B14]"
                    />
                    <span>Show vote totals on Winner Cert</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingTemplate.showCandidatePhotoOnWinner}
                      onChange={(e) =>
                        setEditingTemplate({ ...editingTemplate, showCandidatePhotoOnWinner: e.target.checked })
                      }
                      className="accent-[#F36B14]"
                    />
                    <span>Show candidate photo</span>
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handleSaveTemplate}
                  disabled={savingTemplate}
                  className="admin-cmd-btn admin-cmd-btn-primary text-xs w-full"
                >
                  <CheckCircle2 className="w-4 h-4 text-white" />
                  <span>{savingTemplate ? 'Saving Template...' : 'Save Template Configuration'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="xl:col-span-7 bg-white border border-[#111111]/10 rounded-2xl p-5 space-y-3">
            <h4 className="text-sm font-black text-[#111111]">
              Live Preview with Real Election Record ({editingTemplate.name})
            </h4>
            <CertificateTemplatePreview
              template={editingTemplate}
              certificate={{
                certificateId: 'GVOX-PREVIEW-2026',
                category: analytics?.positions?.[0]?.winnerCandidateName ? 'WINNER' : 'PARTICIPATION',
                recipientName:
                  analytics?.positions?.[0]?.winnerCandidateName ||
                  votersRows[0]?.fullName ||
                  'Authorized Recipient',
                organization: analytics?.election?.organization || 'G-VOX Electoral Authority',
                electionTitle: analytics?.election?.title || 'Official Institution Election',
                electionDate: analytics?.election?.endDate,
                positionTitle: analytics?.positions?.[0]?.positionTitle || null,
                candidatePhotoUrl: analytics?.positions?.[0]?.candidates?.[0]?.photoUrl || '',
                votesCount: analytics?.positions?.[0]?.candidates?.[0]?.votesCount,
                votePercentage: analytics?.positions?.[0]?.candidates?.[0]?.percentageOfValidVotes,
                verificationStatus: 'VALID',
              }}
            />
          </div>
        </div>
      )}

      {/* SECTION 8: BULK CERTIFICATE GENERATOR */}
      {activeSection === 'bulk_generator' && (
        <div className="bg-white border border-[#111111]/10 rounded-2xl p-5 space-y-5 text-xs">
          {isObserver ? (
            <div className="p-8 text-center text-[#111111]/70">
              Bulk certificate generation is disabled in Observer mode.
            </div>
          ) : (
            <>
              <div>
                <h3 className="text-base font-black text-[#111111]">Bulk Certificate Generation &amp; Bundle Export</h3>
                <p className="text-[#111111]/70">
                  Generates unique Certificate IDs and QR verification codes per recipient while automatically preventing duplicate or ineligible issuance.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="font-bold text-[#111111] block mb-1">Certificate Type</label>
                  <select
                    value={bulkCategory}
                    onChange={(e) => setBulkCategory(e.target.value as any)}
                    className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2 font-bold"
                  >
                    <option value="PARTICIPATION">Participation Certificates</option>
                    <option value="WINNER">Election Winner Certificates</option>
                  </select>
                </div>

                {bulkCategory === 'PARTICIPATION' && (
                  <div>
                    <label className="font-bold text-[#111111] block mb-1">Participant Eligibility Filter</label>
                    <select
                      value={bulkFilter}
                      onChange={(e) => setBulkFilter(e.target.value as any)}
                      className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2"
                    >
                      <option value="voted_only">Only Voters Who Successfully Voted</option>
                      <option value="all_eligible">All Eligible Accredited Participants</option>
                      <option value="by_department">Specific Department / Group</option>
                      <option value="selected_ids">Selected Voters Only</option>
                    </select>
                  </div>
                )}

                {bulkCategory === 'PARTICIPATION' && bulkFilter === 'by_department' && (
                  <div>
                    <label className="font-bold text-[#111111] block mb-1">Department / Group</label>
                    <select
                      value={bulkDept}
                      onChange={(e) => setBulkDept(e.target.value)}
                      className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2"
                    >
                      <option value="">Choose Department</option>
                      {voterDepartments.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="font-bold text-[#111111] block mb-1">Design Template</label>
                  <select
                    value={bulkTemplateId}
                    onChange={(e) => setBulkTemplateId(e.target.value)}
                    className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2"
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-[#111111] block mb-1">Page Orientation</label>
                  <select
                    value={bulkOrientation}
                    onChange={(e) => setBulkOrientation(e.target.value as any)}
                    className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2"
                  >
                    <option value="landscape">A4 Landscape</option>
                    <option value="portrait">A4 Portrait</option>
                  </select>
                </div>
              </div>

              {bulkCategory === 'PARTICIPATION' && bulkFilter === 'selected_ids' && (
                <div className="border border-[#111111]/10 rounded-xl p-3 max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {votersRows.map((v) => (
                    <label key={v.id} className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bulkSelectedVoterIds.includes(v.id)}
                        onChange={(e) => {
                          if (e.target.checked) setBulkSelectedVoterIds([...bulkSelectedVoterIds, v.id]);
                          else setBulkSelectedVoterIds(bulkSelectedVoterIds.filter((id) => id !== v.id));
                        }}
                        className="accent-[#F36B14]"
                      />
                      <span className="truncate">{v.fullName} ({v.voterId})</span>
                    </label>
                  ))}
                </div>
              )}

              {bulkRunning && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-bold text-[#C2510A]">
                    <span>Generating Unique Certificate IDs &amp; QR Codes...</span>
                    <span>{bulkProgressPct}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-[#FFF1E6] rounded-full overflow-hidden">
                    <div className="h-full bg-[#F36B14] transition-all duration-200" style={{ width: `${bulkProgressPct}%` }} />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleBulkGenerate}
                  disabled={bulkRunning}
                  className="admin-cmd-btn admin-cmd-btn-primary text-xs"
                >
                  <Layers className="w-4 h-4 text-white" />
                  <span>{bulkRunning ? 'Generating Batch...' : 'Run Bulk Certificate Generator'}</span>
                </button>

                <button
                  type="button"
                  disabled={certificates.filter((c) => c.verificationStatus === 'VALID').length === 0}
                  onClick={() =>
                    downloadAuthenticatedFile(
                      '/api/reports-centre/certificates/bulk-download',
                      'GVOX_Bulk_Certificates.pdf',
                      'POST',
                      {
                        format: 'pdf',
                        certificateIds: bulkResult?.certificates?.map((c: any) => c.certificateId) || [],
                      }
                    )
                  }
                  className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                >
                  <Download className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Bulk Multi-Page PDF</span>
                </button>

                <button
                  type="button"
                  disabled={certificates.filter((c) => c.verificationStatus === 'VALID').length === 0}
                  onClick={() =>
                    downloadAuthenticatedFile(
                      '/api/reports-centre/certificates/bulk-download',
                      'GVOX_Certificates_Archive.zip',
                      'POST',
                      {
                        format: 'zip',
                        certificateIds: bulkResult?.certificates?.map((c: any) => c.certificateId) || [],
                      }
                    )
                  }
                  className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                >
                  <Download className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Download ZIP Archive</span>
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="admin-cmd-btn admin-cmd-btn-surface text-xs"
                >
                  <Printer className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Print Batch</span>
                </button>
              </div>

              {bulkResult && (
                <div className="p-4 rounded-xl bg-[#FFF1E6]/50 border border-[#F36B14]/25 space-y-2">
                  <p className="font-extrabold text-[#111111]">
                    Batch Result: {bulkResult.issuedCount} Issued · {bulkResult.skippedDuplicatesCount} Duplicates Skipped · {bulkResult.ineligibleSkippedCount} Ineligible Skipped
                  </p>
                  {bulkResult.ineligibleSkipped?.length > 0 && (
                    <p className="text-[11px] text-[#111111]/75">
                      Skipped details: {bulkResult.ineligibleSkipped.slice(0, 5).map((s: any) => `${s.name} (${s.reason})`).join('; ')}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* SECTION 9: CERTIFICATE VERIFICATION & REGISTRY */}
      {activeSection === 'certificate_verification' && (
        <div className="space-y-5 text-xs">
          <form onSubmit={handleVerifyLookup} className="bg-white border border-[#111111]/10 rounded-2xl p-5 space-y-3">
            <h3 className="text-base font-black text-[#111111]">Verify Certificate Authenticity (Public QR Verification)</h3>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={verifyQueryId}
                onChange={(e) => setVerifyQueryId(e.target.value)}
                placeholder="Enter Certificate ID (e.g., GVOX-WIN-2026-... or GVOX-PART-...)"
                className="flex-1 min-w-[240px] bg-white border border-[#111111]/15 rounded-xl px-3.5 py-2 font-mono uppercase"
              />
              <button
                type="submit"
                disabled={verifyingLookup}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                <QrCode className="w-4 h-4 text-white" />
                <span>{verifyingLookup ? 'Verifying...' : 'Verify Certificate'}</span>
              </button>
            </div>

            {verifyLookupResult && (
              <div
                className={`p-4 rounded-xl border ${
                  verifyLookupResult.valid
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-red-50 border-red-200 text-red-950'
                }`}
              >
                {verifyLookupResult.certificate ? (
                  <div className="space-y-1">
                    <p className="font-black text-sm">
                      Status: {verifyLookupResult.verificationStatus} · {verifyLookupResult.certificate.certificateId}
                    </p>
                    <p>
                      Recipient: <strong>{verifyLookupResult.certificate.recipientName}</strong> · Category: <strong>{verifyLookupResult.certificate.category}</strong> · Election: <strong>{verifyLookupResult.certificate.electionTitle}</strong>
                    </p>
                    {verifyLookupResult.certificate.positionTitle && (
                      <p>Position Won: <strong>{verifyLookupResult.certificate.positionTitle}</strong></p>
                    )}
                    {verifyLookupResult.certificate.revocationReason && (
                      <p className="text-red-700 font-bold">
                        Revocation Reason: {verifyLookupResult.certificate.revocationReason}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="font-bold">{verifyLookupResult.message || 'Certificate not found.'}</p>
                )}
              </div>
            )}
          </form>

          {/* Searchable Certificate Registry */}
          <div className="bg-white border border-[#111111]/10 rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-black text-[#111111]">All Issued Certificates Registry</h4>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={certCategoryFilter}
                  onChange={(e) => setCertCategoryFilter(e.target.value)}
                  className="bg-white border border-[#111111]/15 rounded-xl px-2.5 py-1.5"
                >
                  <option value="">All Categories</option>
                  <option value="PARTICIPATION">Participation</option>
                  <option value="WINNER">Winner</option>
                </select>
                <select
                  value={certStatusFilter}
                  onChange={(e) => setCertStatusFilter(e.target.value)}
                  className="bg-white border border-[#111111]/15 rounded-xl px-2.5 py-1.5"
                >
                  <option value="">All Statuses</option>
                  <option value="VALID">VALID</option>
                  <option value="REVOKED">REVOKED</option>
                </select>
                <input
                  type="text"
                  value={certSearch}
                  onChange={(e) => setCertSearch(e.target.value)}
                  placeholder="Search ID, name, position..."
                  className="bg-white border border-[#111111]/15 rounded-xl px-3 py-1.5"
                />
              </div>
            </div>

            <div className="overflow-x-auto border border-[#111111]/10 rounded-xl">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="bg-[#111111] text-white text-[10px] uppercase">
                  <tr>
                    <th className="px-3 py-2">Certificate ID</th>
                    <th className="px-3 py-2">Recipient</th>
                    <th className="px-3 py-2">Category</th>
                    <th className="px-3 py-2">Election / Position</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111111]/10">
                  {filteredCertificates.map((c) => (
                    <tr key={c.id}>
                      <td className="px-3 py-2 font-mono font-bold text-[#C2510A]">{c.certificateId}</td>
                      <td className="px-3 py-2 font-bold text-[#111111]">{c.recipientName}</td>
                      <td className="px-3 py-2">{c.category}</td>
                      <td className="px-3 py-2">
                        {c.electionTitle}
                        {c.positionTitle ? ` · ${c.positionTitle}` : ''}
                      </td>
                      <td className="px-3 py-2">
                        <span className={c.verificationStatus === 'REVOKED' ? 'font-bold text-red-700' : 'font-bold text-emerald-700'}>
                          {c.verificationStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPreviewCert(c)}
                          className="admin-cmd-btn admin-cmd-btn-surface !py-1 !px-2 text-[11px]"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadAuthenticatedFile(
                              `/api/reports-centre/certificates/${encodeURIComponent(c.certificateId)}/download`,
                              `${c.certificateId}.pdf`
                            )
                          }
                          className="admin-cmd-btn admin-cmd-btn-surface !py-1 !px-2 text-[11px]"
                        >
                          PDF
                        </button>
                        {!isObserver && c.verificationStatus === 'VALID' && (
                          <button
                            type="button"
                            onClick={() => setRevokeTargetCert(c)}
                            className="admin-cmd-btn admin-cmd-btn-surface !py-1 !px-2 text-[11px] text-red-700"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredCertificates.length === 0 && (
                    <tr><td colSpan={6} className="p-8 text-center text-[#111111]/60">No matching certificates found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 10: REPORT AND CERTIFICATE HISTORY */}
      {activeSection === 'history' && (
        <div className="bg-white border border-[#111111]/10 rounded-2xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-[#111111]">Immutable Report Approval, Certificate &amp; Verification Audit Trail</h3>
              <p className="text-[#111111]/70">
                Tracks report versions, approvals, downloads, certificate generation, reprints, revocations, and public QR verification scans.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={historyStream}
                onChange={(e) => setHistoryStream(e.target.value as any)}
                className="bg-white border border-[#111111]/15 rounded-xl px-2.5 py-1.5 font-bold"
              >
                <option value="all">All Activity Streams</option>
                <option value="reports">Report Approvals &amp; Versions</option>
                <option value="certificates">Certificate Actions</option>
                <option value="verifications">Public QR Verification Logs</option>
              </select>
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search history..."
                className="bg-white border border-[#111111]/15 rounded-xl px-3 py-1.5"
              />
            </div>
          </div>

          <div className="divide-y divide-[#111111]/10 max-h-[520px] overflow-y-auto border border-[#111111]/10 rounded-xl">
            {[
              ...(historyStream === 'all' || historyStream === 'reports'
                ? historyData.reportApprovalHistory.map((h) => ({
                    id: h.id,
                    stream: 'REPORT',
                    action: h.action,
                    actor: `${h.actorName} (${h.actorRole})`,
                    summary: `${h.reportReference} — ${h.notes || ''}`,
                    timestamp: h.timestamp,
                  }))
                : []),
              ...(historyStream === 'all' || historyStream === 'certificates'
                ? historyData.certificateAuditLogs.map((h) => ({
                    id: h.id,
                    stream: 'CERTIFICATE',
                    action: h.action,
                    actor: `${h.actorName} (${h.actorRole})`,
                    summary: h.details,
                    timestamp: h.timestamp,
                  }))
                : []),
              ...(historyStream === 'all' || historyStream === 'verifications'
                ? historyData.certificateVerificationLogs.map((h) => ({
                    id: h.id,
                    stream: 'QR_VERIFY',
                    action: `VERIFY_${h.result}`,
                    actor: `Public Lookup (${h.ipAddress || 'Web'})`,
                    summary: `Verified Certificate ID ${h.certificateId} -> Result: ${h.result}`,
                    timestamp: h.timestamp,
                  }))
                : []),
            ]
              .filter((row) => {
                if (!historySearch) return true;
                const q = historySearch.toLowerCase();
                return (
                  row.action.toLowerCase().includes(q) ||
                  row.summary.toLowerCase().includes(q) ||
                  row.actor.toLowerCase().includes(q)
                );
              })
              .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)))
              .map((row) => (
                <div key={row.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-extrabold text-[#C2510A]">{row.stream}</span>
                      <span className="text-[#111111]/40">·</span>
                      <span className="font-extrabold text-[#111111]">{row.action}</span>
                    </div>
                    <p className="text-[#111111]/80">{row.summary}</p>
                    <p className="text-[11px] text-[#111111]/55">Actor: {row.actor}</p>
                  </div>
                  <span className="font-mono text-[11px] text-[#111111]/60 shrink-0 tabular-nums">
                    {formatWat12hDateTime(row.timestamp, { shortMonth: true })}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Report Document Preview Modal */}
      {previewReport && (
        <OfficialReportPreviewModal
          report={previewReport}
          analytics={analytics}
          votersPreviewRows={votersRows}
          selectedVoterFields={selectedVoterFields}
          includeVotersRegister={includeVotersAppendix && !isObserver}
          onDownloadPdf={() =>
            downloadAuthenticatedFile(
              getReportPdfUrl(previewReport.id, previewReport.positionId),
              `GVOX_Election_Report_${previewReport.reportReference}.pdf`
            )
          }
          onDownloadDocx={() =>
            downloadAuthenticatedFile(
              getReportDocxUrl(previewReport.id, previewReport.positionId),
              `GVOX_Election_Report_${previewReport.reportReference}.docx`
            )
          }
          onClose={() => setPreviewReport(null)}
        />
      )}

      {/* Certificate Live Preview Modal */}
      {previewCert && (
        <AdminModalFrame
          onClose={() => setPreviewCert(null)}
          title={`Certificate Preview · ${previewCert.certificateId}`}
          subtitle={`${previewCert.recipientName} · ${previewCert.category}`}
          icon={<Award className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="4xl"
          bodyClassName="p-4 sm:p-6 bg-[#F8FAFC]"
        >
          <CertificateTemplatePreview
            certificate={previewCert}
            template={activeTemplateFor((previewCert as any).templateId)}
            showExportActions
            onDownloadServerPdf={() =>
              downloadAuthenticatedFile(
                `/api/reports-centre/certificates/${encodeURIComponent(previewCert.certificateId)}/download`,
                `GVOX_${previewCert.category === 'WINNER' ? 'Winner' : 'Participation'}_Certificate_${previewCert.recipientName}.pdf`
              )
            }
          />
        </AdminModalFrame>
      )}

      {/* Amend Report Modal */}
      {amendModalReport && (
        <AdminModalFrame
          onClose={() => setAmendModalReport(null)}
          title={`Issue Amended Report Version (v${(amendModalReport.version || 1) + 1})`}
          subtitle={`Previous versions remain preserved (${amendModalReport.reportReference})`}
          icon={<ClipboardCheck className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="md"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <>
              <button type="button" onClick={() => setAmendModalReport(null)} className="admin-cmd-btn admin-cmd-btn-surface text-xs">
                Cancel
              </button>
              <button
                type="button"
                disabled={!amendReason.trim()}
                onClick={() => handleReportWorkflow(amendModalReport.id, 'AMEND', amendReason)}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                Confirm Amended Version
              </button>
            </>
          }
        >
          <div className="space-y-2">
            <label className="font-bold text-[#111111] block">Mandatory Reason for Amendment *</label>
            <textarea
              rows={3}
              value={amendReason}
              onChange={(e) => setAmendReason(e.target.value)}
              placeholder="Explain why an amended report version is being issued..."
              className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2"
            />
          </div>
        </AdminModalFrame>
      )}

      {/* Revoke Certificate Modal */}
      {revokeTargetCert && (
        <AdminModalFrame
          onClose={() => setRevokeTargetCert(null)}
          title={`Revoke Certificate ${revokeTargetCert.certificateId}`}
          subtitle={`Recipient: ${revokeTargetCert.recipientName}`}
          icon={<XCircle className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="md"
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <>
              <button type="button" onClick={() => setRevokeTargetCert(null)} className="admin-cmd-btn admin-cmd-btn-surface text-xs">
                Cancel
              </button>
              <button
                type="button"
                disabled={!revokeReason.trim()}
                onClick={handleRevokeCertificate}
                className="admin-cmd-btn admin-cmd-btn-primary text-xs"
              >
                Confirm Revocation
              </button>
            </>
          }
        >
          <div className="space-y-2">
            <p className="text-[#111111]/80">
              Revoking immediately flags this certificate as <strong>REVOKED</strong> across QR verification lookups and preserves the action in the audit log.
            </p>
            <label className="font-bold text-[#111111] block">Mandatory Revocation Reason *</label>
            <textarea
              rows={3}
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="State official revocation reason..."
              className="w-full bg-white border border-[#111111]/15 rounded-xl px-3 py-2"
            />
          </div>
        </AdminModalFrame>
      )}
    </div>
  );
};
