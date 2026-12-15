import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  Send,
  Users,
  CheckCircle2,
  XCircle,
  Wallet,
  Copy,
  Download,
  FileSpreadsheet,
  RefreshCw,
  CheckSquare,
  Square,
  Search,
  AlertTriangle,
  ShieldCheck,
  Settings,
  History,
  Upload,
  Maximize2,
  Minimize2,
  RotateCcw,
  Printer,
  Ban,
  Check,
  Radio,
  Lock,
  Eye,
  FileText,
  Sparkles,
  Link2,
  Plus,
  Trash2,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import {
  Admin,
  SmsCampaign,
  SmsCampaignMessageRecord,
  SmsCentreOverview,
  SmsDeliveryReportRecord,
  SmsDirectoryResponse,
  SmsDirectoryVoterItem,
  SmsSelectionMode,
  SmsTransactionRecord,
} from '../../types';
import {
  ADMIN_ELECTION_SMS_TEMPLATES,
  DEFAULT_GVOX_SMS_LINK,
  ONE_PAGE_SMS_LIMIT_ERROR,
  calculateSmsSegments,
  ensureOfficialSmsLinkAtEnd,
  normalizeToProviderInternationalPhone,
  prepareAndValidateOnePageSms,
  validateBulkRecipientsOnePageSms,
} from '../../utils/smsUtils';
import { AdminModalFrame } from './AdminModalFrame';
import { VoterCredentialsSmsWorkspace } from './VoterCredentialsSmsWorkspace';

type SmsCentreSubTab = 'credentials_dispatch' | 'overview' | 'directory' | 'composer' | 'history' | 'settings';

interface RegistrationSmsRecord {
  id: string;
  voterId: string;
  fullName: string;
  phone: string;
  constituency: string;
  electionId?: string;
  status: string;
  credentialsActive: boolean;
  credentialStatus: string;
  registrationSmsStatus: 'pending' | 'submitted' | 'sent' | 'delivered' | 'failed' | 'rejected';
  registrationSmsSentAt?: string;
  registrationSmsDeliveredAt?: string;
  registrationSmsAttempts: number;
  registrationSmsError?: string | null;
  providerMessageId?: string | null;
  providerBatchId?: string | number | null;
  providerResponse?: string | null;
  errorDescription?: string | null;
  registeredAt?: string;
}

export const SmsNotificationCentrePanel: React.FC = () => {
  const { authSession, election, elections, notifyCrudFeedback } = useVoting();
  const token = authSession?.token || '';
  const currentAdmin = authSession?.user as Admin | undefined;
  const isSuperAdmin = String(currentAdmin?.role || '').toLowerCase() === 'super_admin';

  const [subTab, setSubTab] = useState<SmsCentreSubTab>('credentials_dispatch');
  const [selectedElectionId, setSelectedElectionId] = useState<string>(election?.id || '');

  // Overview state
  const [overview, setOverview] = useState<SmsCentreOverview | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [refreshingProvider, setRefreshingProvider] = useState(false);

  // Directory state
  const [selectionMode, setSelectionMode] = useState<SmsSelectionMode>('all_eligible');
  const [constituencyFilter, setConstituencyFilter] = useState('all');
  const [wardFilter, setWardFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [directory, setDirectory] = useState<SmsDirectoryResponse | null>(null);
  const [loadingDirectory, setLoadingDirectory] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [textareaExpanded, setTextareaExpanded] = useState(false);
  const [directorySubView, setDirectorySubView] = useState<'eligible' | 'excluded'>('eligible');
  const [copiedNumbers, setCopiedNumbers] = useState(false);

  // Manual phone import state
  const [rawImportText, setRawImportText] = useState('');
  const [importedResult, setImportedResult] = useState<{
    eligibleVoters: SmsDirectoryVoterItem[];
    commaSeparatedNumbers: string;
    totalTokens: number;
    invalidCount: number;
    duplicateCount: number;
    optedOutCount: number;
    finalEligibleCount: number;
    invalidTokens: string[];
  } | null>(null);
  const [importingList, setImportingList] = useState(false);

  // Composer state
  const [campaignName, setCampaignName] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [channel, setChannel] = useState<'generic' | 'dnd'>('generic');
  const [composerRecipients, setComposerRecipients] = useState<SmsDirectoryVoterItem[]>([]);
  const [composerSelectionMode, setComposerSelectionMode] = useState<SmsSelectionMode>('all_eligible');
  const [composerSelectionSummary, setComposerSelectionSummary] = useState('All eligible voters');
  const [estimateData, setEstimateData] = useState<{
    totalBillableSegments: number;
    unitPricePerSegment: number | null;
    estimatedCost: number | null;
    currency: string;
    insufficientBalance: boolean;
    senderReady: boolean;
    useCaseReady: boolean;
  } | null>(null);
  const [estimating, setEstimating] = useState(false);

  // Confirmation modal + Idempotency state
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [explicitChecked, setExplicitChecked] = useState(false);
  const [draftIdempotencyKey, setDraftIdempotencyKey] = useState('');
  const [sendingCampaign, setSendingCampaign] = useState(false);

  // Single-SMS Test modal state
  const [showTestModal, setShowTestModal] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState(
    `G-VOX Official Test Alert: SMSLive247 gateway verification.\n${DEFAULT_GVOX_SMS_LINK}`
  );
  const [testingSingle, setTestingSingle] = useState(false);
  const [testResultMsg, setTestResultMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Campaign History & Detail modal state
  const [campaigns, setCampaigns] = useState<SmsCampaign[]>([]);
  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('all');
  const [detailModalData, setDetailModalData] = useState<{
    campaign: SmsCampaign;
    messageRecords: SmsCampaignMessageRecord[];
    deliveryReports: SmsDeliveryReportRecord[];
  } | null>(null);
  const [detailFilterTab, setDetailFilterTab] = useState<'all' | 'failed'>('all');
  const [retryingCampaignId, setRetryingCampaignId] = useState<string | null>(null);
  const [simulatingDlr, setSimulatingDlr] = useState(false);

  // Settings form state (Super Admin)
  const [cfgSenderId, setCfgSenderId] = useState('');
  const [cfgSenderStatus, setCfgSenderStatus] = useState<
    'not_configured' | 'pending_approval' | 'approved' | 'rejected'
  >('pending_approval');
  const [cfgCompany, setCfgCompany] = useState('');
  const [cfgUseCase, setCfgUseCase] = useState('');
  const [cfgBaseUrl, setCfgBaseUrl] = useState('https://api.smslive247.com');
  const [cfgDefaultChannel, setCfgDefaultChannel] = useState<'generic' | 'dnd'>('generic');
  const [cfgPricePerSegment, setCfgPricePerSegment] = useState<string>('');
  const [cfgCurrency, setCfgCurrency] = useState('NGN');
  const [cfgBatchSize, setCfgBatchSize] = useState(100);
  const [cfgRateLimit, setCfgRateLimit] = useState(20);
  const [cfgAllowDuplicatePhones, setCfgAllowDuplicatePhones] = useState(false);
  const [cfgRequireSuperAdminExport, setCfgRequireSuperAdminExport] = useState(false);
  const [cfgUseCaseApproved, setCfgUseCaseApproved] = useState(true);
  const [cfgOfficialSiteLink, setCfgOfficialSiteLink] = useState(DEFAULT_GVOX_SMS_LINK);
  const [savingConfig, setSavingConfig] = useState(false);
  const [syncingSenderId, setSyncingSenderId] = useState(false);
  const [requestingSenderId, setRequestingSenderId] = useState(false);

  // Admin Short Site Link Editor & /s/:slug Creator state
  const [shortLinkDraft, setShortLinkDraft] = useState(DEFAULT_GVOX_SMS_LINK);
  const [savingShortLink, setSavingShortLink] = useState(false);
  const [showShortLinkCreator, setShowShortLinkCreator] = useState(false);
  const [newShortSlug, setNewShortSlug] = useState('vote');
  const [newShortTargetPath, setNewShortTargetPath] = useState('/');
  const [newShortCustomTarget, setNewShortCustomTarget] = useState('');
  const [newShortLabel, setNewShortLabel] = useState('');
  const [creatingShortLink, setCreatingShortLink] = useState(false);
  const [deletingShortLinkId, setDeletingShortLinkId] = useState<string | null>(null);

  // SMSLive247 Connection Test & Unified Transaction History state
  const [connTestPhone, setConnTestPhone] = useState('');
  const [connTestMessage, setConnTestMessage] = useState(
    `G-VOX Official Connection Test: SMSLive247 gateway active.\n${DEFAULT_GVOX_SMS_LINK}`
  );
  const [testingConnection, setTestingConnection] = useState(false);
  const [connTestResult, setConnTestResult] = useState<{
    ok: boolean;
    text: string;
    referenceId?: string;
  } | null>(null);
  const [transactions, setTransactions] = useState<SmsTransactionRecord[]>([]);
  const [loadingTransactions, setLoadingTransactions] = useState(false);
  const [txStatusFilter, setTxStatusFilter] = useState<
    'all' | 'pending' | 'submitted' | 'delivered' | 'failed' | 'rejected'
  >('all');
  const [txSearch, setTxSearch] = useState('');
  const [syncingDlr, setSyncingDlr] = useState(false);
  const [resettingCounters, setResettingCounters] = useState(false);

  const composerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedElectionId && election?.id) {
      setSelectedElectionId(election.id);
    }
  }, [election?.id, selectedElectionId]);

  const hydrateConfigForm = useCallback((cfg: SmsCentreOverview['config']) => {
    setCfgSenderId(cfg.senderId || '');
    setCfgSenderStatus(cfg.senderIdStatus || 'approved');
    setCfgCompany(cfg.senderIdCompany || '');
    setCfgUseCase(cfg.senderIdUseCase || '');
    const cleanBase =
      cfg.baseUrl && !/termii\.com/i.test(cfg.baseUrl)
        ? cfg.baseUrl
        : 'https://api.smslive247.com';
    setCfgBaseUrl(cleanBase);
    setCfgDefaultChannel(cfg.defaultChannel || 'generic');
    setCfgPricePerSegment(cfg.pricePerSegment === null ? '' : String(cfg.pricePerSegment));
    setCfgCurrency(cfg.currency || 'NGN');
    setCfgBatchSize(cfg.batchSize || 100);
    setCfgRateLimit(cfg.rateLimitPerSecond || 20);
    setCfgAllowDuplicatePhones(Boolean(cfg.allowDuplicatePhones));
    setCfgRequireSuperAdminExport(Boolean(cfg.requireSuperAdminForExport));
    setCfgUseCaseApproved(Boolean(cfg.providerUseCaseApproved));
    const activeLink = cfg.officialSiteLink || cfg.defaultSiteLink || DEFAULT_GVOX_SMS_LINK;
    setCfgOfficialSiteLink(activeLink);
    setShortLinkDraft(activeLink);
    setChannel(cfg.defaultChannel || 'generic');
  }, []);

  const loadOverview = useCallback(
    async (refreshProvider = false) => {
      if (!token) return;
      if (refreshProvider) setRefreshingProvider(true);
      else setLoadingOverview(true);
      try {
        const qs = new URLSearchParams();
        if (selectedElectionId) qs.set('electionId', selectedElectionId);
        if (refreshProvider) qs.set('refreshProvider', '1');

        const res = await fetch(`/api/sms-centre/overview?${qs.toString()}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success && json.overview) {
          setOverview(json.overview);
          hydrateConfigForm(json.overview.config);
        }
      } finally {
        setLoadingOverview(false);
        setRefreshingProvider(false);
      }
    },
    [token, selectedElectionId, hydrateConfigForm]
  );

  const loadDirectory = useCallback(
    async (auditView = false) => {
      if (!token) return;
      setLoadingDirectory(true);
      try {
        const qs = new URLSearchParams();
        if (selectedElectionId) qs.set('electionId', selectedElectionId);
        qs.set('mode', selectionMode);
        if (constituencyFilter !== 'all') qs.set('constituency', constituencyFilter);
        if (wardFilter !== 'all') qs.set('ward', wardFilter);
        if (searchTerm.trim()) qs.set('search', searchTerm.trim());
        if (auditView) qs.set('auditAction', 'view');

        const res = await fetch(`/api/sms-centre/directory?${qs.toString()}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success) {
          setDirectory(json);
          if (selectionMode !== 'individual') {
            setSelectedIds(new Set((json.eligibleVoters || []).map((v: SmsDirectoryVoterItem) => v.id)));
          }
        }
      } finally {
        setLoadingDirectory(false);
      }
    },
    [token, selectedElectionId, selectionMode, constituencyFilter, wardFilter, searchTerm]
  );

  const loadCampaigns = useCallback(async () => {
    if (!token) return;
    setLoadingCampaigns(true);
    try {
      const qs = new URLSearchParams();
      if (selectedElectionId) qs.set('electionId', selectedElectionId);
      if (historyStatusFilter !== 'all') qs.set('status', historyStatusFilter);
      if (historySearch.trim()) qs.set('search', historySearch.trim());

      const res = await fetch(`/api/sms-centre/campaigns?${qs.toString()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setCampaigns(Array.isArray(json.campaigns) ? json.campaigns : []);
      }
    } finally {
      setLoadingCampaigns(false);
    }
  }, [token, selectedElectionId, historyStatusFilter, historySearch]);

  // Registration Credential SMS state
  const [regSmsCounts, setRegSmsCounts] = useState<{
    total: number;
    submitted: number;
    sent: number;
    delivered: number;
    failed: number;
    rejected: number;
    pending: number;
  }>({ total: 0, submitted: 0, sent: 0, delivered: 0, failed: 0, rejected: 0, pending: 0 });
  const [regSmsRecords, setRegSmsRecords] = useState<RegistrationSmsRecord[]>([]);
  const [loadingRegSms, setLoadingRegSms] = useState(false);
  const [regSmsStatusFilter, setRegSmsStatusFilter] = useState<
    'all' | 'pending' | 'submitted' | 'sent' | 'delivered' | 'failed' | 'rejected'
  >('all');
  const [regSmsSearch, setRegSmsSearch] = useState('');
  const [resendingRegVoterId, setResendingRegVoterId] = useState<string | null>(null);
  const [resendingAllFailed, setResendingAllFailed] = useState(false);
  const [sendingAllPending, setSendingAllPending] = useState(false);

  const loadTransactions = useCallback(async () => {
    if (!token) return;
    setLoadingTransactions(true);
    try {
      const qs = new URLSearchParams();
      if (selectedElectionId) qs.set('electionId', selectedElectionId);
      if (txStatusFilter !== 'all') qs.set('status', txStatusFilter);
      if (txSearch.trim()) qs.set('search', txSearch.trim());
      const res = await fetch(`/api/sms-centre/transactions?${qs.toString()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setTransactions(Array.isArray(json.transactions) ? json.transactions : []);
      }
    } finally {
      setLoadingTransactions(false);
    }
  }, [token, selectedElectionId, txStatusFilter, txSearch]);

  const handleSyncDeliveryReports = async () => {
    if (!token) return;
    setSyncingDlr(true);
    try {
      const res = await fetch('/api/sms-centre/transactions/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        notifyCrudFeedback(
          'success',
          `Synchronized SMSLive247 delivery reports (${json.providerRecordsChecked || 0} checked, ${json.syncedCount || 0} updated).`
        );
        await Promise.all([
          loadOverview(true),
          loadTransactions(),
          loadCampaigns(),
          loadRegistrationSmsNotifications(),
        ]);
      } else {
        notifyCrudFeedback('error', json.error || 'Could not synchronize SMSLive247 delivery reports.');
      }
    } finally {
      setSyncingDlr(false);
    }
  };

  const handleResetSmsCounters = async () => {
    if (!token || !isSuperAdmin) return;
    setResettingCounters(true);
    try {
      const res = await fetch('/api/sms-centre/transactions/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        notifyCrudFeedback('success', json.message || 'SMS counters reset to 0.');
        await Promise.all([
          loadOverview(false),
          loadTransactions(),
          loadCampaigns(),
          loadRegistrationSmsNotifications(),
        ]);
      } else {
        notifyCrudFeedback('error', json.error || 'Could not reset SMS counters.');
      }
    } finally {
      setResettingCounters(false);
    }
  };

  const handleSuperAdminTestConnection = async () => {
    setConnTestResult(null);
    const norm = normalizeToProviderInternationalPhone(connTestPhone);
    if (!norm.valid) {
      setConnTestResult({
        ok: false,
        text: 'Enter a valid authorized Nigerian phone number (e.g. 08012345678).',
      });
      return;
    }
    if (!connTestOnePageValidation.valid) {
      const errText = connTestOnePageValidation.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR;
      setConnTestResult({ ok: false, text: errText });
      notifyCrudFeedback('error', errText);
      return;
    }
    setTestingConnection(true);
    try {
      const res = await fetch('/api/sms-centre/test-connection', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          to: norm.providerPhone,
          message: connTestOnePageValidation.finalMessage,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        const ref = json.result?.providerMessageId || json.transaction?.messageReferenceId || 'N/A';
        setConnTestResult({
          ok: true,
          referenceId: ref,
          text: `SMSLive247 API connected. Test SMS ${String(json.result?.status || 'submitted').toUpperCase()} to ${json.normalizedPhone}. Reference: ${ref}.`,
        });
        notifyCrudFeedback('success', 'SMSLive247 connection verified and test SMS submitted.');
        await Promise.all([loadOverview(true), loadTransactions()]);
      } else {
        const errText = json.error || json.result?.errorMessage || 'SMSLive247 connection test failed.';
        setConnTestResult({ ok: false, text: errText });
        notifyCrudFeedback('error', errText);
      }
    } finally {
      setTestingConnection(false);
    }
  };

  const loadRegistrationSmsNotifications = useCallback(async () => {
    setLoadingRegSms(true);
    try {
      const qs = new URLSearchParams();
      if (selectedElectionId) qs.set('electionId', selectedElectionId);
      if (regSmsStatusFilter !== 'all') qs.set('status', regSmsStatusFilter);
      if (regSmsSearch.trim()) qs.set('search', regSmsSearch.trim());

      const res = await fetch(`/api/admin/registration-sms-notifications?${qs.toString()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        if (json.counts) setRegSmsCounts(json.counts);
        setRegSmsRecords(Array.isArray(json.notifications) ? json.notifications : []);
      }
    } finally {
      setLoadingRegSms(false);
    }
  }, [token, selectedElectionId, regSmsStatusFilter, regSmsSearch]);

  const handleResendRegistrationSms = async (voterRecordId: string) => {
    setResendingRegVoterId(voterRecordId);
    try {
      const res = await fetch(`/api/admin/registration-sms-notifications/${encodeURIComponent(voterRecordId)}/resend`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        notifyCrudFeedback('success', json.message || 'Registration confirmation SMS resent successfully.');
      } else {
        notifyCrudFeedback('error', json.message || 'Failed to resend registration SMS.');
      }
      await loadRegistrationSmsNotifications();
    } finally {
      setResendingRegVoterId(null);
    }
  };

  const handleResendAllFailedRegistrationSms = async () => {
    setResendingAllFailed(true);
    try {
      const res = await fetch('/api/admin/registration-sms-notifications/resend-all-failed', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ electionId: selectedElectionId || 'all' }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        notifyCrudFeedback('success', json.message || 'Completed batch resend for failed registration SMS notifications.');
      } else {
        notifyCrudFeedback('error', json.message || 'Batch resend failed.');
      }
      await loadRegistrationSmsNotifications();
    } finally {
      setResendingAllFailed(false);
    }
  };

  const handleSendAllPendingRegistrationSms = async () => {
    setSendingAllPending(true);
    try {
      const res = await fetch('/api/admin/registration-sms-notifications/send-all-pending', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ electionId: selectedElectionId || 'all' }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        notifyCrudFeedback('success', json.message || 'Dispatched pending registration SMS notifications.');
      } else {
        notifyCrudFeedback('error', json.message || 'Batch pending SMS dispatch failed.');
      }
      await loadRegistrationSmsNotifications();
    } finally {
      setSendingAllPending(false);
    }
  };

  useEffect(() => {
    void loadOverview(false);
    void loadRegistrationSmsNotifications();
    void loadTransactions();
  }, [loadOverview, loadRegistrationSmsNotifications, loadTransactions]);

  useEffect(() => {
    if (subTab === 'directory') {
      void loadDirectory(true);
    } else if (subTab === 'history') {
      void loadCampaigns();
      void loadTransactions();
    } else if (subTab === 'credentials_dispatch') {
      void loadRegistrationSmsNotifications();
    } else if (subTab === 'settings') {
      void loadTransactions();
    }
  }, [subTab, loadDirectory, loadCampaigns, loadRegistrationSmsNotifications, loadTransactions]);

  // Live SSE synchronization
  useEffect(() => {
    const onSmsSse = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (!detail?.type) return;
      void loadOverview(false);
      void loadTransactions();
      if (subTab === 'history') void loadCampaigns();
      if (subTab === 'credentials_dispatch') void loadRegistrationSmsNotifications();
      if (detailModalData?.campaign?.id) {
        void openCampaignDetail(detailModalData.campaign.id, true);
      }
    };
    window.addEventListener('gvox_sms_centre_sse', onSmsSse);
    return () => window.removeEventListener('gvox_sms_centre_sse', onSmsSse);
  }, [loadOverview, loadCampaigns, loadRegistrationSmsNotifications, loadTransactions, subTab, detailModalData?.campaign?.id]);

  // Active directory numbers & recipient pool based on selection mode
  const activeDirectoryRecipients = useMemo(() => {
    if (selectionMode === 'imported') {
      return importedResult?.eligibleVoters || [];
    }
    const base = directory?.eligibleVoters || [];
    if (selectionMode === 'individual') {
      return base.filter((v) => selectedIds.has(v.id));
    }
    return base;
  }, [selectionMode, importedResult, directory, selectedIds]);

  const activeCommaSeparatedNumbers = useMemo(() => {
    return activeDirectoryRecipients.map((v) => v.normalizedPhone).join(', ');
  }, [activeDirectoryRecipients]);

  const activeOfficialSiteLink =
    overview?.config?.officialSiteLink || overview?.config?.defaultSiteLink || DEFAULT_GVOX_SMS_LINK;
  const savedShortLinks = overview?.config?.shortLinks || [];

  // Keep default test messages aligned with the active short link when untouched
  useEffect(() => {
    if (!activeOfficialSiteLink) return;
    setTestMessage((prev) =>
      prev.startsWith('G-VOX Official Test Alert: SMSLive247 gateway verification.')
        ? ensureOfficialSmsLinkAtEnd(prev, activeOfficialSiteLink)
        : prev
    );
    setConnTestMessage((prev) =>
      prev.startsWith('G-VOX Official Connection Test: SMSLive247 gateway active.')
        ? ensureOfficialSmsLinkAtEnd(prev, activeOfficialSiteLink)
        : prev
    );
  }, [activeOfficialSiteLink]);

  // Strict 1-page SMS validation + mandatory active official site link in real time
  const composerOnePageValidation = useMemo(
    () => prepareAndValidateOnePageSms(messageBody, activeOfficialSiteLink),
    [messageBody, activeOfficialSiteLink]
  );
  const segmentSummary = composerOnePageValidation.segments;

  const bulkRecipientValidation = useMemo(() => {
    if (!messageBody.trim() || composerRecipients.length === 0) return null;
    return validateBulkRecipientsOnePageSms(messageBody, composerRecipients, activeOfficialSiteLink);
  }, [messageBody, composerRecipients, activeOfficialSiteLink]);

  const composerBlockedByOnePage =
    !composerOnePageValidation.empty &&
    (composerOnePageValidation.exceedsOnePage ||
      Boolean(bulkRecipientValidation && bulkRecipientValidation.blockedCount > 0));

  const connTestOnePageValidation = useMemo(
    () => prepareAndValidateOnePageSms(connTestMessage, activeOfficialSiteLink),
    [connTestMessage, activeOfficialSiteLink]
  );

  const singleTestOnePageValidation = useMemo(
    () => prepareAndValidateOnePageSms(testMessage, activeOfficialSiteLink),
    [testMessage, activeOfficialSiteLink]
  );

  // Re-estimate campaign cost whenever recipients, message, link, or channel change
  useEffect(() => {
    if (!token || subTab !== 'composer') return;
    const timer = setTimeout(async () => {
      setEstimating(true);
      try {
        const res = await fetch('/api/sms-centre/campaigns/estimate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            electionId: selectedElectionId,
            message: messageBody,
            channel,
            recipientCount: composerRecipients.length,
            recipients: composerRecipients.slice(0, 500).map((r) => ({
              fullName: r.fullName,
              voterId: r.voterId,
              constituency: r.constituency,
              ward: r.ward,
              normalizedPhone: r.normalizedPhone,
            })),
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success) {
          setEstimateData({
            totalBillableSegments: json.totalBillableSegments,
            unitPricePerSegment: json.unitPricePerSegment,
            estimatedCost: json.estimatedCost,
            currency: json.currency,
            insufficientBalance: json.insufficientBalance,
            senderReady: json.senderReady,
            useCaseReady: json.useCaseReady,
          });
        }
      } finally {
        setEstimating(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [token, subTab, selectedElectionId, messageBody, channel, composerRecipients, activeOfficialSiteLink]);

  const recordAuditExport = async (exportType: 'COPY' | 'TXT_EXPORT' | 'CSV_EXPORT', count: number) => {
    if (!token) return;
    await fetch('/api/sms-centre/directory/audit-export', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        exportType,
        count,
        electionId: selectedElectionId,
        mode: selectionMode,
      }),
    }).catch(() => {});
  };

  const handleCopyAllNumbers = async () => {
    if (!activeCommaSeparatedNumbers) {
      notifyCrudFeedback('error', 'No eligible phone numbers available to copy.');
      return;
    }
    try {
      await navigator.clipboard.writeText(activeCommaSeparatedNumbers);
      setCopiedNumbers(true);
      setTimeout(() => setCopiedNumbers(false), 2000);
      await recordAuditExport('COPY', activeDirectoryRecipients.length);
      notifyCrudFeedback(
        'success',
        `Copied ${activeDirectoryRecipients.length} formatted phone numbers to clipboard.`
      );
    } catch {
      notifyCrudFeedback('error', 'Clipboard copy failed. Please select text manually.');
    }
  };

  const handleDownloadTxt = async () => {
    if (!activeCommaSeparatedNumbers) {
      notifyCrudFeedback('error', 'No eligible phone numbers available to download.');
      return;
    }
    const blob = new Blob([activeCommaSeparatedNumbers], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gvox_voter_phone_numbers_${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    await recordAuditExport('TXT_EXPORT', activeDirectoryRecipients.length);
    notifyCrudFeedback(
      'success',
      `Downloaded ${activeDirectoryRecipients.length} formatted phone numbers as TXT.`
    );
  };

  const handleDownloadCsv = async () => {
    if (activeDirectoryRecipients.length === 0) {
      notifyCrudFeedback('error', 'No eligible voter records available for CSV export.');
      return;
    }
    try {
      if (selectionMode === 'imported') {
        const escapeCell = (val: unknown) => {
          const s = String(val ?? '');
          const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
          return `"${safe.replace(/"/g, '""')}"`;
        };
        const lines = [
          ['Voter Name', 'Voter ID', 'Phone Number', 'Constituency', 'Ward'].map(escapeCell).join(','),
          ...activeDirectoryRecipients.map((v) =>
            [v.fullName, v.voterId, v.normalizedPhone, v.constituency, v.ward].map(escapeCell).join(',')
          ),
        ];
        const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `gvox_imported_phone_numbers_${Date.now()}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        await recordAuditExport('CSV_EXPORT', activeDirectoryRecipients.length);
        notifyCrudFeedback('success', 'Exported CSV file for imported recipients.');
        return;
      }

      const res = await fetch('/api/sms-centre/directory/export-csv', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          electionId: selectedElectionId,
          mode: selectionMode,
          constituency: constituencyFilter !== 'all' ? constituencyFilter : undefined,
          ward: wardFilter !== 'all' ? wardFilter : undefined,
          search: searchTerm.trim() || undefined,
          ids: selectionMode === 'individual' ? Array.from(selectedIds) : undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        notifyCrudFeedback('error', err.error || 'CSV export blocked.');
        return;
      }

      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gvox_voter_phone_numbers_${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notifyCrudFeedback(
        'success',
        `Downloaded structured CSV for ${activeDirectoryRecipients.length} eligible voters.`
      );
    } catch {
      notifyCrudFeedback('error', 'Failed to download CSV file.');
    }
  };

  const handleImportNumbers = async () => {
    if (!rawImportText.trim()) {
      notifyCrudFeedback('error', 'Paste comma-separated or line-by-line phone numbers first.');
      return;
    }
    setImportingList(true);
    try {
      const res = await fetch('/api/sms-centre/directory/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          electionId: selectedElectionId,
          rawNumbers: rawImportText,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setImportedResult(json);
        notifyCrudFeedback(
          'success',
          `Parsed ${json.finalEligibleCount} eligible phone numbers (${json.invalidCount} invalid, ${json.duplicateCount} duplicate, ${json.optedOutCount} opted-out).`
        );
      } else {
        notifyCrudFeedback('error', json.error || 'Failed to parse imported phone numbers.');
      }
    } finally {
      setImportingList(false);
    }
  };

  const handleImportFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRawImportText(String(reader.result || ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleTransferToComposer = () => {
    if (activeDirectoryRecipients.length === 0) {
      notifyCrudFeedback('error', 'Select at least one eligible voter before transferring to the SMS Composer.');
      return;
    }
    setComposerRecipients(activeDirectoryRecipients);
    setComposerSelectionMode(selectionMode);
    const labelMap: Record<SmsSelectionMode, string> = {
      all_eligible: `All eligible voters (${activeDirectoryRecipients.length})`,
      constituency: `Constituency: ${constituencyFilter} (${activeDirectoryRecipients.length})`,
      ward: `Ward / Voting Area: ${wardFilter} (${activeDirectoryRecipients.length})`,
      individual: `Individually selected (${activeDirectoryRecipients.length})`,
      filtered: `Filtered group (${activeDirectoryRecipients.length})`,
      imported: `Imported phone list (${activeDirectoryRecipients.length})`,
    };
    setComposerSelectionSummary(labelMap[selectionMode]);
    setSubTab('composer');
    setTimeout(() => composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    notifyCrudFeedback(
      'success',
      `Transferred ${activeDirectoryRecipients.length} eligible voters into SMS Composer.`
    );
  };

  const handleToggleVoterOptOut = async (voter: SmsDirectoryVoterItem) => {
    const nextOptOut = !voter.smsOptOut;
    const res = await fetch(`/api/sms-centre/preferences/${encodeURIComponent(voter.id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        smsOptOut: nextOptOut,
        administrativeSmsConsent: !nextOptOut,
        optOutReason: nextOptOut ? 'Opted out via Admin SMS Directory' : '',
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success) {
      notifyCrudFeedback(
        'success',
        `${voter.fullName} marked as ${nextOptOut ? 'Opted Out from SMS' : 'Eligible for SMS'}.`
      );
      await loadDirectory(false);
      await loadOverview(false);
    } else {
      notifyCrudFeedback('error', json.error || 'Could not update SMS preference.');
    }
  };

  const handleSelectTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = ADMIN_ELECTION_SMS_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    if (!campaignName.trim()) setCampaignName(tpl.subject);
    setMessageBody(ensureOfficialSmsLinkAtEnd(tpl.body, activeOfficialSiteLink));
  };

  const handleSaveShortLink = async (overrideLink?: string, resetToDefault = false) => {
    const candidate = (overrideLink ?? shortLinkDraft).trim();
    if (!resetToDefault && !candidate) {
      notifyCrudFeedback('error', 'Enter a short site link to append to outgoing SMS.');
      return;
    }
    setSavingShortLink(true);
    try {
      const res = await fetch('/api/sms-centre/short-link', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          resetToDefault ? { resetToDefault: true } : { officialSiteLink: candidate }
        ),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        const nextLink = json.officialSiteLink || DEFAULT_GVOX_SMS_LINK;
        setShortLinkDraft(nextLink);
        setCfgOfficialSiteLink(nextLink);
        if (messageBody.trim()) {
          setMessageBody((prev) => ensureOfficialSmsLinkAtEnd(prev, nextLink));
        }
        notifyCrudFeedback('success', `Outgoing SMS short link set to ${nextLink}.`);
        await loadOverview(false);
      } else {
        notifyCrudFeedback('error', json.error || 'Could not update short site link.');
      }
    } finally {
      setSavingShortLink(false);
    }
  };

  const handleCreateShortLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetPath =
      newShortTargetPath === '__custom__'
        ? newShortCustomTarget.trim() || '/'
        : newShortTargetPath;
    setCreatingShortLink(true);
    try {
      const res = await fetch('/api/sms-centre/short-links', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          slug: newShortSlug.trim(),
          targetPath,
          label: newShortLabel.trim() || undefined,
          setActive: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        const nextLink = json.officialSiteLink || json.shortLink?.shortUrl || activeOfficialSiteLink;
        setShortLinkDraft(nextLink);
        setCfgOfficialSiteLink(nextLink);
        setNewShortSlug('');
        setNewShortLabel('');
        setShowShortLinkCreator(false);
        if (messageBody.trim()) {
          setMessageBody((prev) => ensureOfficialSmsLinkAtEnd(prev, nextLink));
        }
        notifyCrudFeedback(
          'success',
          `Created & activated short link ${json.shortLink?.shortUrl || nextLink}.`
        );
        await loadOverview(false);
      } else {
        notifyCrudFeedback('error', json.error || 'Could not create short link.');
      }
    } finally {
      setCreatingShortLink(false);
    }
  };

  const handleDeleteShortLink = async (id: string) => {
    setDeletingShortLinkId(id);
    try {
      const res = await fetch(`/api/sms-centre/short-links/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        notifyCrudFeedback('success', 'Short link deleted.');
        await loadOverview(false);
      } else {
        notifyCrudFeedback('error', json.error || 'Failed to delete short link.');
      }
    } finally {
      setDeletingShortLinkId(null);
    }
  };

  const handleOpenConfirmModal = () => {
    if (composerRecipients.length === 0) {
      notifyCrudFeedback(
        'error',
        'No recipients loaded in SMS Composer. Select voters from Bulk Voter Phone Numbers first.'
      );
      return;
    }
    if (!campaignName.trim()) {
      notifyCrudFeedback('error', 'Enter a Campaign Name / Subject before sending.');
      return;
    }
    if (!messageBody.trim()) {
      notifyCrudFeedback('error', 'Enter an official election-administration SMS message.');
      return;
    }
    if (composerBlockedByOnePage) {
      notifyCrudFeedback('error', ONE_PAGE_SMS_LIMIT_ERROR);
      return;
    }
    setExplicitChecked(false);
    setDraftIdempotencyKey(`cmp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
    setShowConfirmModal(true);
  };

  const handleConfirmSendCampaign = async () => {
    if (!explicitChecked) {
      notifyCrudFeedback('error', 'Tick the explicit confirmation box before submitting.');
      return;
    }
    if (composerBlockedByOnePage) {
      notifyCrudFeedback('error', ONE_PAGE_SMS_LIMIT_ERROR);
      return;
    }
    setSendingCampaign(true);
    try {
      const payload: Record<string, any> = {
        confirmed: true,
        idempotencyKey: draftIdempotencyKey,
        electionId: selectedElectionId,
        campaignName: campaignName.trim(),
        templateId: selectedTemplateId || undefined,
        messageContent: messageBody.trim(),
        channel,
        selectionCriteria: composerSelectionMode,
        selectionSummary: composerSelectionSummary,
        constituency: constituencyFilter !== 'all' ? constituencyFilter : undefined,
        ward: wardFilter !== 'all' ? wardFilter : undefined,
        search: searchTerm.trim() || undefined,
      };
      if (composerSelectionMode === 'imported') {
        payload.importedPhones = composerRecipients.map((r) => r.normalizedPhone);
      } else {
        payload.recipientIds = composerRecipients.map((r) => r.id);
      }

      const res = await fetch('/api/sms-centre/campaigns/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setShowConfirmModal(false);
        notifyCrudFeedback(
          'success',
          json.duplicatePrevented
            ? 'Duplicate campaign prevented cleanly; opened existing campaign.'
            : json.message || 'Bulk SMS campaign queued cleanly.'
        );
        await loadOverview(false);
        await loadCampaigns();
        setSubTab('history');
      } else {
        const countSuffix =
          typeof json.blockedCount === 'number' && json.blockedCount > 0
            ? ` (Valid: ${json.validCount ?? 0}, Blocked: ${json.blockedCount})`
            : '';
        notifyCrudFeedback('error', `${json.error || 'Failed to queue bulk SMS campaign.'}${countSuffix}`);
      }
    } finally {
      setSendingCampaign(false);
    }
  };

  const handleSendTestSingle = async () => {
    setTestResultMsg(null);
    const norm = normalizeToProviderInternationalPhone(testPhone);
    if (!norm.valid) {
      setTestResultMsg({ ok: false, text: 'Enter a valid Nigerian number (e.g. 08012345678).' });
      return;
    }
    if (!singleTestOnePageValidation.valid) {
      setTestResultMsg({
        ok: false,
        text: singleTestOnePageValidation.errorMessage || ONE_PAGE_SMS_LIMIT_ERROR,
      });
      return;
    }
    setTestingSingle(true);
    try {
      const res = await fetch('/api/sms-centre/test-single', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          to: norm.providerPhone,
          message: singleTestOnePageValidation.finalMessage,
          channel,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setTestResultMsg({
          ok: true,
          text: `Test SMS ${json.result?.status?.toUpperCase()} to ${json.normalizedPhone} via ${json.result?.provider} (ID: ${json.result?.providerMessageId || 'N/A'}).`,
        });
      } else {
        setTestResultMsg({
          ok: false,
          text: json.error || json.result?.errorMessage || 'Single SMS test failed.',
        });
      }
    } finally {
      setTestingSingle(false);
    }
  };

  const openCampaignDetail = async (campaignId: string, silent = false) => {
    if (!token) return;
    const res = await fetch(`/api/sms-centre/campaigns/${encodeURIComponent(campaignId)}`, {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success) {
      setDetailModalData({
        campaign: json.campaign,
        messageRecords: json.messageRecords || [],
        deliveryReports: json.deliveryReports || [],
      });
      if (!silent) setDetailFilterTab('all');
    }
  };

  const handleRetryFailed = async (campaignId: string) => {
    setRetryingCampaignId(campaignId);
    try {
      const res = await fetch(`/api/sms-centre/campaigns/${encodeURIComponent(campaignId)}/retry-failed`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        notifyCrudFeedback('success', `Re-queued ${json.requeuedCount} failed recipients.`);
        await openCampaignDetail(campaignId, true);
        await loadCampaigns();
      } else {
        notifyCrudFeedback('error', json.error || 'Could not retry failed recipients.');
      }
    } finally {
      setRetryingCampaignId(null);
    }
  };

  const handleSimulateSandboxDlr = async (campaignId: string, status: 'DELIVERED' | 'FAILED') => {
    setSimulatingDlr(true);
    try {
      const res = await fetch('/api/sms-centre/webhooks/simulate-dlr', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ campaignId, status }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        notifyCrudFeedback('success', `Sandbox DLR processed for ${json.updatedCount} recipients (${status}).`);
        await openCampaignDetail(campaignId, true);
        await loadOverview(false);
        await loadCampaigns();
      } else {
        notifyCrudFeedback('error', json.error || 'Sandbox DLR simulation failed.');
      }
    } finally {
      setSimulatingDlr(false);
    }
  };

  const handleExportCampaignReportCsv = () => {
    if (!detailModalData) return;
    const { campaign, messageRecords } = detailModalData;
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const headers = [
      'Campaign Name',
      'Election',
      'Voter Name',
      'Voter ID',
      'Phone Number',
      'Constituency',
      'Ward',
      'Segments',
      'Status',
      'Provider Message ID',
      'Error Details',
      'Updated At',
    ];
    const rows = messageRecords.map((r) =>
      [
        campaign.campaignName,
        campaign.electionTitle,
        r.voterName,
        r.voterId || '',
        r.recipientPhone,
        r.constituency || '',
        r.ward || '',
        r.segments,
        r.status.toUpperCase(),
        r.providerMessageId || '',
        r.errorMessage || '',
        r.updatedAt,
      ]
        .map(esc)
        .join(',')
    );
    const blob = new Blob([[headers.map(esc).join(','), ...rows].join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gvox_sms_campaign_report_${campaign.id}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notifyCrudFeedback('success', 'Exported campaign delivery report CSV.');
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const res = await fetch('/api/sms-centre/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          baseUrl: cfgBaseUrl.trim(),
          senderId: cfgSenderId.trim(),
          senderIdStatus: cfgSenderStatus,
          senderIdCompany: cfgCompany.trim(),
          senderIdUseCase: cfgUseCase.trim(),
          defaultChannel: cfgDefaultChannel,
          pricePerSegment: cfgPricePerSegment.trim() === '' ? null : Number(cfgPricePerSegment),
          currency: cfgCurrency.trim() || 'NGN',
          batchSize: cfgBatchSize,
          rateLimitPerSecond: cfgRateLimit,
          allowDuplicatePhones: cfgAllowDuplicatePhones,
          requireSuperAdminForExport: cfgRequireSuperAdminExport,
          providerUseCaseApproved: cfgUseCaseApproved,
          officialSiteLink: cfgOfficialSiteLink.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        notifyCrudFeedback('success', 'SMS Gateway & Sender ID configuration saved.');
        await loadOverview(false);
      } else {
        notifyCrudFeedback('error', json.error || 'Failed to save SMS configuration.');
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSyncSenderId = async () => {
    setSyncingSenderId(true);
    try {
      const res = await fetch('/api/sms-centre/sender-id/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        notifyCrudFeedback(
          'success',
          json.message || `Synced Sender ID status: ${json.config?.senderIdStatus || 'updated'}.`
        );
        await loadOverview(false);
      } else {
        notifyCrudFeedback('error', json.error || 'Failed to sync Sender IDs from provider.');
      }
    } finally {
      setSyncingSenderId(false);
    }
  };

  const handleRequestSenderId = async () => {
    setRequestingSenderId(true);
    try {
      const res = await fetch('/api/sms-centre/sender-id/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          senderId: cfgSenderId.trim(),
          company: cfgCompany.trim(),
          useCase: cfgUseCase.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        notifyCrudFeedback('success', json.message || 'Sender ID approval request submitted.');
        await loadOverview(false);
      } else {
        notifyCrudFeedback('error', json.error || 'Sender ID request failed.');
      }
    } finally {
      setRequestingSenderId(false);
    }
  };

  const renderStatusColor = (st: string) => {
    switch (st) {
      case 'delivered':
      case 'approved':
      case 'completed':
      case 'connected':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'submitted':
      case 'sent':
      case 'processing':
      case 'pending_approval':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'failed':
      case 'rejected':
      case 'expired':
      case 'invalid_credentials':
      case 'disconnected':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'completed_with_errors':
        return 'bg-orange-50 text-orange-800 border-orange-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const cfg = overview?.config;
  const effectiveConnectionStatus =
    cfg?.connectionStatus ||
    overview?.balance?.connectionStatus ||
    (cfg?.apiConfigured ? 'disconnected' : 'not_configured');
  const lastVerifiedAt =
    cfg?.lastSuccessfulConnectionAt || overview?.balance?.lastSuccessfulConnectionAt;
  const totalFailedDeliveries = (overview?.messagesFailed ?? 0) + (overview?.messagesRejected ?? 0);

  return (
    <div className="space-y-5">
      {/* Top Bar: Election Selector + Internal Sub-Navigation + Provider Health */}
      <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[#F36B14] shrink-0" />
              <h2 className="text-base sm:text-lg font-extrabold text-[#111111] tracking-tight">
                VOTER CREDENTIALS &amp; SMS CENTRE
              </h2>
              {cfg && (
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold border uppercase ${renderStatusColor(
                    effectiveConnectionStatus
                  )}`}
                >
                  {cfg.providerDisplayName || cfg.provider.toUpperCase()} · {effectiveConnectionStatus.replace(/_/g, ' ')}
                </span>
              )}
              {cfg && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold border bg-[#FFFBF7] text-[#111111] border-[#F36B14]/25">
                  Sender ID: {cfg.senderId || 'G-VOX'}
                </span>
              )}
            </div>
            <p className="text-xs text-[#111111]/70">
              Admin-controlled Voter ID &amp; Voters Code SMS dispatch, official multi-carrier gateway telemetry, bulk voter outreach, and delivery verification.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-xs font-bold text-[#111111]">
              <span className="text-[#111111]/70">Election:</span>
              <select
                value={selectedElectionId}
                onChange={(e) => setSelectedElectionId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#F36B14]/25 bg-white text-xs font-bold text-[#111111] focus:outline-none focus:border-[#F36B14]"
              >
                {elections.map((el) => (
                  <option key={el.id} value={el.id}>
                    {el.title} ({el.status.toUpperCase()})
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => void handleSyncDeliveryReports()}
              disabled={syncingDlr}
              className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold gap-1.5"
              title="Query SMSLive247 delivery reports for submitted messages"
            >
              <ShieldCheck className={`w-3.5 h-3.5 text-[#F36B14] ${syncingDlr ? 'animate-pulse' : ''}`} />
              <span>{syncingDlr ? 'Syncing DLR...' : 'Sync DLR'}</span>
            </button>

            <button
              type="button"
              onClick={() => void loadOverview(true)}
              disabled={refreshingProvider}
              className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold gap-1.5"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#F36B14] ${refreshingProvider ? 'animate-spin' : ''}`}
              />
              <span>Sync Provider</span>
            </button>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#F36B14]/15">
          {(
            [
              {
                id: 'credentials_dispatch',
                label: `Voter Credentials & SMS${regSmsCounts.failed + regSmsCounts.rejected > 0 ? ` (${regSmsCounts.failed + regSmsCounts.rejected} Failed)` : ''}`,
                icon: ShieldCheck,
              },
              { id: 'overview', label: 'Overview & Telemetry', icon: Radio },
              { id: 'directory', label: 'Bulk Voter Phone Numbers', icon: Users },
              {
                id: 'composer',
                label: `SMS Composer${composerRecipients.length > 0 ? ` (${composerRecipients.length})` : ''}`,
                icon: Send,
              },
              { id: 'history', label: `History & Transactions (${campaigns.length})`, icon: History },
              { id: 'settings', label: 'SMS Gateway Configuration', icon: Settings },
            ] as { id: SmsCentreSubTab; label: string; icon: React.ComponentType<any> }[]
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition border cursor-pointer ${
                  active
                    ? 'bg-[#F36B14] text-white border-[#C85007] shadow-xs'
                    : 'bg-[#FFFBF7] text-[#111111] border-[#F36B14]/20 hover:border-[#F36B14]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-white' : 'text-[#F36B14]'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* SUB-TAB 1: OVERVIEW                                               */}
      {/* ================================================================= */}
      {subTab === 'overview' && (
        <div className="space-y-5">
          {/* KPI Metric Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            {[
              {
                label: 'Total SMS Sent',
                value: overview?.messagesTotalSent ?? 0,
                sub: `${overview?.messagesSubmitted ?? 0} awaiting carrier DLR · ${overview?.messagesPending ?? 0} pending`,
                icon: Send,
              },
              {
                label: 'Successful Deliveries',
                value: overview?.messagesDelivered ?? 0,
                sub: 'Confirmed delivered via DLR',
                icon: ShieldCheck,
              },
              {
                label: 'Failed / Rejected',
                value: totalFailedDeliveries,
                sub: `${overview?.messagesFailed ?? 0} failed · ${overview?.messagesRejected ?? 0} rejected`,
                icon: XCircle,
              },
              {
                label: 'SMS Balance (SMSLive247)',
                value: overview?.balance?.available
                  ? `${overview.balance.currency} ${Number(overview.balance.balance || 0).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                    })}`
                  : !cfg?.apiConfigured
                  ? 'Not Configured'
                  : 'Unavailable',
                sub:
                  overview?.balance?.error ||
                  overview?.balance?.accountName ||
                  overview?.balance?.accountEmail ||
                  'SMSLive247 Account Credits',
                icon: Wallet,
              },
              {
                label: 'Eligible SMS Recipients',
                value: overview?.eligibleSmsRecipients ?? 0,
                sub: `${overview?.totalRegisteredVoters ?? 0} registered · ${overview?.optedOutCount ?? 0} opted out`,
                icon: Users,
              },
              {
                label: 'API Connection Status',
                value: effectiveConnectionStatus.replace(/_/g, ' ').toUpperCase(),
                sub: lastVerifiedAt
                  ? `Last OK: ${new Date(lastVerifiedAt).toLocaleString()}`
                  : 'Verify via Test Connection',
                icon: Radio,
              },
              {
                label: 'Active Sender ID',
                value: cfg?.senderId || 'G-VOX',
                sub: `${cfg?.providerDisplayName || 'SMSLive247'} · ${cfg?.apiKeyMasked || 'Key unset'}`,
                icon: MessageSquare,
              },
              {
                label: 'Est. SMS Expenditure',
                value:
                  overview && overview.estimatedExpenditure > 0
                    ? `${overview.currency} ${overview.estimatedExpenditure.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                      })}`
                    : overview?.config?.pricePerSegment !== null && overview?.config?.pricePerSegment !== undefined
                    ? `${overview.currency} 0.00`
                    : 'Rate not set',
                sub: `${overview?.totalBillableSegments ?? 0} billable segments`,
                icon: FileSpreadsheet,
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="bg-white border border-[#F36B14]/20 rounded-2xl p-4 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#111111]/65">
                      {card.label}
                    </span>
                    <Icon className="w-4 h-4 text-[#F36B14] shrink-0" />
                  </div>
                  <div className="text-xl sm:text-2xl font-extrabold text-[#111111] tabular-nums">
                    {loadingOverview ? '—' : card.value}
                  </div>
                  <div className="text-[11px] text-[#111111]/65 truncate">{card.sub}</div>
                </div>
              );
            })}
          </div>

          {/* Quick Actions + Recent Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-[#111111]">Recent Bulk SMS Campaigns</h3>
                <button
                  type="button"
                  onClick={() => setSubTab('directory')}
                  className="admin-cmd-btn admin-cmd-btn-orange px-3 py-1.5 text-xs font-bold"
                >
                  Open Bulk Directory
                </button>
              </div>
              {!overview?.recentCampaigns?.length ? (
                <p className="text-xs text-[#111111]/65 py-6 text-center">
                  No SMS campaigns have been initiated for this election yet.
                </p>
              ) : (
                <div className="divide-y divide-[#F36B14]/10">
                  {overview.recentCampaigns.slice(0, 5).map((cmp) => (
                    <div
                      key={cmp.id}
                      className="py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#FFFBF7] px-2 rounded-lg"
                      onClick={() => {
                        setSubTab('history');
                        void openCampaignDetail(cmp.id);
                      }}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#111111] truncate">{cmp.campaignName}</p>
                        <p className="text-[11px] text-[#111111]/65 tabular-nums">
                          {cmp.recipientCount} voters · {cmp.submittedCount + cmp.sentCount} submitted ·{' '}
                          {cmp.deliveredCount} delivered · {cmp.failedCount + cmp.rejectedCount} failed
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border uppercase shrink-0 ${renderStatusColor(
                          cmp.status
                        )}`}
                      >
                        {cmp.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-[#111111]">Recent SMS Audit & Delivery Activity</h3>
                <div className="flex items-center gap-1.5">
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => setSubTab('settings')}
                      className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1.5 text-xs font-bold"
                    >
                      Gateway Config
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowTestModal(true)}
                    className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-xs font-bold"
                  >
                    Test Single SMS
                  </button>
                </div>
              </div>
              {!overview?.recentAuditLogs?.length ? (
                <p className="text-xs text-[#111111]/65 py-6 text-center">
                  No SMS Centre activity logged yet.
                </p>
              ) : (
                <div className="divide-y divide-[#F36B14]/10 max-h-64 overflow-y-auto">
                  {overview.recentAuditLogs.slice(0, 8).map((log) => (
                    <div key={log.id} className="py-2 px-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-[#111111]">{log.action}</span>
                        <span className="text-[10px] font-mono text-[#111111]/60 tabular-nums">
                          {new Date(log.timestamp).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#111111]/75 line-clamp-2 mt-0.5">{log.details}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 2: BULK VOTER PHONE NUMBERS DIRECTORY                     */}
      {/* ================================================================= */}
      {subTab === 'directory' && (
        <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F36B14]/15 pb-4">
            <div>
              <h3 className="text-base font-extrabold text-[#111111]">BULK VOTER PHONE NUMBERS</h3>
              <p className="text-xs text-[#111111]/70">
                Automatically retrieve, normalize (2348012345678 format), deduplicate, export, or dispatch bulk SMS to eligible voters for{' '}
                <span className="font-bold text-[#111111]">{directory?.electionTitle || election?.title}</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadDirectory(false)}
              disabled={loadingDirectory}
              className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#F36B14] ${loadingDirectory ? 'animate-spin' : ''}`} />
              <span>REFRESH VOTER NUMBERS</span>
            </button>
          </div>

          {/* Audience Scope Selector */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase text-[#111111]/70 mb-1">
                Target Cohort
              </label>
              <select
                value={selectionMode}
                onChange={(e) => setSelectionMode(e.target.value as SmsSelectionMode)}
                className="w-full px-3 py-2 rounded-xl border border-[#F36B14]/25 bg-white text-xs font-bold text-[#111111]"
              >
                <option value="all_eligible">All eligible voters (selected election)</option>
                <option value="constituency">Voters in selected constituency</option>
                <option value="ward">Voters in selected ward / voting area</option>
                <option value="individual">Individually selected voters</option>
                <option value="filtered">Manually filtered group</option>
                <option value="imported">Import phone list (paste / CSV)</option>
              </select>
            </div>

            {selectionMode !== 'imported' && (
              <>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#111111]/70 mb-1">
                    Constituency
                  </label>
                  <select
                    value={constituencyFilter}
                    onChange={(e) => setConstituencyFilter(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#F36B14]/25 bg-white text-xs font-bold text-[#111111]"
                  >
                    <option value="all">All Constituencies</option>
                    {(directory?.constituencies || []).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#111111]/70 mb-1">
                    Ward / Voting Area
                  </label>
                  <select
                    value={wardFilter}
                    onChange={(e) => setWardFilter(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#F36B14]/25 bg-white text-xs font-bold text-[#111111]"
                  >
                    <option value="all">All Wards / Areas</option>
                    {(directory?.wards || []).map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#111111]/70 mb-1">
                    Search Name / ID / Phone
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#111111]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      data-keep-case="true"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Name, Voter ID, Phone..."
                      className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#F36B14]/25 text-xs text-[#111111]"
                    />
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Optional Import Phone List Drawer */}
          {selectionMode === 'imported' && (
            <div className="bg-[#FFFBF7] border border-[#F36B14]/25 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#111111]">
                  Import & Normalize Nigerian Phone Numbers (Paste CSV/TXT or Upload File)
                </span>
                <label className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-xs font-bold cursor-pointer gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Upload TXT/CSV</span>
                  <input
                    type="file"
                    accept=".txt,.csv"
                    onChange={handleImportFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
              <textarea
                data-keep-case="true"
                rows={4}
                value={rawImportText}
                onChange={(e) => setRawImportText(e.target.value)}
                placeholder="08012345678, +2348098765432, 2347011223344..."
                className="w-full p-3 rounded-xl border border-[#F36B14]/25 font-mono text-xs text-[#111111] bg-white"
              />
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleImportNumbers()}
                  disabled={importingList}
                  className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-bold"
                >
                  {importingList ? 'Validating...' : 'Validate & Normalize Imported List'}
                </button>
                {importedResult && (
                  <span className="text-xs text-[#111111]/80 font-medium tabular-nums">
                    Valid eligible: <strong>{importedResult.finalEligibleCount}</strong> · Invalid:{' '}
                    {importedResult.invalidCount} · Duplicates: {importedResult.duplicateCount} · Opted-Out:{' '}
                    {importedResult.optedOutCount}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Directory Summary Strip */}
          {selectionMode !== 'imported' && directory && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 bg-[#FFFBF7] border border-[#F36B14]/15 rounded-xl p-3">
              {[
                { label: 'Voter Records Retrieved', value: directory.totalVoterRecords },
                { label: 'Valid Phone Numbers', value: directory.totalValidPhones },
                { label: 'Invalid Numbers', value: directory.totalInvalidPhones },
                { label: 'Duplicate Numbers', value: directory.totalDuplicatePhones },
                { label: 'Excluded (Opt-Out/Inactive)', value: directory.totalOptedOut + directory.totalInactiveExcluded },
                { label: 'Final Eligible Count', value: activeDirectoryRecipients.length, highlight: true },
              ].map((stat) => (
                <div key={stat.label} className="px-2 py-1">
                  <div className="text-[10px] font-bold uppercase text-[#111111]/60">{stat.label}</div>
                  <div
                    className={`text-lg font-extrabold tabular-nums ${
                      stat.highlight ? 'text-[#F36B14]' : 'text-[#111111]'
                    }`}
                  >
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Formatted Comma-Separated Phone Numbers Box */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-[#111111]">
                Comma-Separated Normalized Recipients ({activeDirectoryRecipients.length} numbers)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {selectionMode !== 'imported' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectionMode('individual');
                        setSelectedIds(
                          new Set((directory?.eligibleVoters || []).map((v) => v.id))
                        );
                      }}
                      className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1.5 text-[11px] font-bold gap-1"
                    >
                      <CheckSquare className="w-3.5 h-3.5 text-[#F36B14]" />
                      <span>SELECT ALL ELIGIBLE VOTERS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectionMode('individual');
                        setSelectedIds(new Set());
                      }}
                      className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1.5 text-[11px] font-bold gap-1"
                    >
                      <Square className="w-3.5 h-3.5 text-[#111111]/60" />
                      <span>CLEAR SELECTION</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setTextareaExpanded((p) => !p)}
                  className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1.5 text-[11px] font-bold gap-1"
                >
                  {textareaExpanded ? (
                    <Minimize2 className="w-3.5 h-3.5 text-[#F36B14]" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5 text-[#F36B14]" />
                  )}
                  <span>{textareaExpanded ? 'Collapse Box' : 'Expand Box'}</span>
                </button>
              </div>
            </div>

            <textarea
              readOnly
              data-keep-case="true"
              rows={textareaExpanded ? 10 : 4}
              value={activeCommaSeparatedNumbers}
              placeholder="No normalized eligible phone numbers match the current filter..."
              className="w-full p-3.5 rounded-xl border border-[#F36B14]/30 bg-[#FFFBF7] font-mono text-xs text-[#111111] leading-relaxed focus:outline-none"
            />

            {/* Required Export & Transfer Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleCopyAllNumbers()}
                className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
              >
                {copiedNumbers ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#F36B14]" />
                )}
                <span>COPY ALL PHONE NUMBERS</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadTxt()}
                className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>DOWNLOAD PHONE NUMBERS AS TXT</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadCsv()}
                className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>DOWNLOAD PHONE NUMBERS AS CSV</span>
              </button>
            </div>

            {/* Direct Transfer Button immediately beneath comma-separated box */}
            <div className="pt-1">
              <button
                type="button"
                onClick={handleTransferToComposer}
                disabled={activeDirectoryRecipients.length === 0}
                className="admin-cmd-btn admin-cmd-btn-orange px-5 py-3 text-xs sm:text-sm font-extrabold gap-2 w-full sm:w-auto"
              >
                <Send className="w-4 h-4" />
                <span>
                  SEND BULK SMS TO SELECTED VOTERS ({activeDirectoryRecipients.length})
                </span>
              </button>
            </div>
          </div>

          {/* Voter Roster & Excluded Inspection Table */}
          {selectionMode !== 'imported' && directory && (
            <div className="space-y-3 pt-2 border-t border-[#F36B14]/15">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDirectorySubView('eligible')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                    directorySubView === 'eligible'
                      ? 'bg-[#111111] text-white border-[#111111]'
                      : 'bg-white text-[#111111] border-[#111111]/15'
                  }`}
                >
                  Eligible Roster ({directory.eligibleVoters.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDirectorySubView('excluded')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                    directorySubView === 'excluded'
                      ? 'bg-[#111111] text-white border-[#111111]'
                      : 'bg-white text-[#111111] border-[#111111]/15'
                  }`}
                >
                  Excluded Records ({directory.excludedVoters.length})
                </button>
              </div>

              <div className="overflow-x-auto border border-[#111111]/10 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#FFFBF7] border-b border-[#111111]/10 text-[11px] uppercase text-[#111111]/70">
                    <tr>
                      {directorySubView === 'eligible' && (
                        <th className="py-2.5 px-3 w-10">Pick</th>
                      )}
                      <th className="py-2.5 px-3">Voter Name</th>
                      <th className="py-2.5 px-3">Voter ID</th>
                      <th className="py-2.5 px-3">Phone (Normalized)</th>
                      <th className="py-2.5 px-3">Constituency / Ward</th>
                      <th className="py-2.5 px-3">Status / Compliance</th>
                      <th className="py-2.5 px-3 text-right">Preference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#111111]/10">
                    {(directorySubView === 'eligible'
                      ? directory.eligibleVoters
                      : directory.excludedVoters
                    )
                      .slice(0, 150)
                      .map((v) => {
                        const checked = selectedIds.has(v.id);
                        return (
                          <tr key={`${v.id}-${v.exclusionReason || 'ok'}`} className="hover:bg-[#FFFBF7]/60">
                            {directorySubView === 'eligible' && (
                              <td className="py-2 px-3">
                                <input
                                  type="checkbox"
                                  checked={selectionMode === 'individual' ? checked : true}
                                  onChange={(e) => {
                                    if (selectionMode !== 'individual') {
                                      setSelectionMode('individual');
                                    }
                                    setSelectedIds((prev) => {
                                      const next = new Set(prev);
                                      if (e.target.checked) next.add(v.id);
                                      else next.delete(v.id);
                                      return next;
                                    });
                                  }}
                                  className="w-4 h-4 accent-[#F36B14]"
                                />
                              </td>
                            )}
                            <td className="py-2 px-3 font-bold text-[#111111]">{v.fullName}</td>
                            <td className="py-2 px-3 font-mono text-[#111111]/80">{v.voterId}</td>
                            <td className="py-2 px-3 font-mono tabular-nums">
                              {v.normalizedPhone || (
                                <span className="text-red-600">{v.rawPhone || 'Missing'}</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-[#111111]/80">
                              {v.constituency} / {v.ward}
                            </td>
                            <td className="py-2 px-3">
                              {v.eligible ? (
                                <span className="text-emerald-700 font-bold">
                                  Eligible{v.dndActive ? ' (DND Flag)' : ''}
                                </span>
                              ) : (
                                <span className="text-red-700 font-bold uppercase text-[10px]">
                                  {(v.exclusionReason || 'excluded').replace(/_/g, ' ')}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => void handleToggleVoterOptOut(v)}
                                className="admin-cmd-btn admin-cmd-btn-surface px-2 py-1 text-[11px] font-bold"
                              >
                                {v.smsOptOut ? 'Re-enable SMS' : 'Opt Out'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 3: SMS COMPOSER & COST ESTIMATOR                          */}
      {/* ================================================================= */}
      {subTab === 'composer' && (
        <div ref={composerRef} className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <div className="xl:col-span-2 bg-white border border-[#F36B14]/20 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F36B14]/15 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#111111]">
                  Compose Official Election Administration SMS
                </h3>
                <p className="text-xs text-[#111111]/70">
                  Authorized notices, polling schedule updates, and voter education only. No partisan campaign ads.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTestModal(true)}
                className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-xs font-bold gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>Send Single Test SMS</span>
              </button>
            </div>

            {cfg && (!cfg.apiConfigured || effectiveConnectionStatus === 'invalid_credentials') && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-extrabold">
                    {!cfg.apiConfigured
                      ? 'SMSLive247 Credentials Required'
                      : 'SMSLive247 API Authentication Error'}
                  </p>
                  <p className="mt-0.5">
                    {!cfg.apiConfigured
                      ? 'Set SMS_PROVIDER=smslive247, SMS_API_URL=https://api.smslive247.com, and SMS_API_KEY in server environment variables before dispatching live SMS.'
                      : overview?.balance?.error || 'Verify SMS_API_KEY in server configuration and test connection.'}{' '}
                    <button
                      type="button"
                      onClick={() => setSubTab('settings')}
                      className="underline font-bold"
                    >
                      Open SMS Gateway Configuration
                    </button>
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-[#111111] mb-1">
                  Campaign Name / Subject
                </label>
                <input
                  type="text"
                  data-keep-case="true"
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  placeholder="e.g. Ward Accreditation Reminder — Nov Election"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#F36B14]/25 text-xs font-semibold text-[#111111]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#111111] mb-1">
                  Sender ID & Delivery Route
                </label>
                <div className="flex items-center gap-2">
                  <div className="px-3 py-2.5 rounded-xl border border-[#111111]/15 bg-[#FFFBF7] text-xs font-mono font-bold text-[#111111] flex-1">
                    {cfg?.senderId || 'G-VOX'}
                  </div>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as 'generic' | 'dnd')}
                    className="px-3 py-2.5 rounded-xl border border-[#F36B14]/25 bg-white text-xs font-bold text-[#111111]"
                  >
                    <option value="generic">Generic Route</option>
                    <option value="dnd">DND Route (Approved Transactional)</option>
                  </select>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#111111] mb-1">
                Official Election-Administration Template (Optional)
              </label>
              <select
                value={selectedTemplateId}
                onChange={(e) => handleSelectTemplate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#F36B14]/25 bg-white text-xs font-semibold text-[#111111]"
              >
                <option value="">— Select an official template or write custom message —</option>
                {ADMIN_ELECTION_SMS_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    [{tpl.category}] {tpl.title}
                  </option>
                ))}
              </select>
            </div>

            {/* Admin Configurable Short Site Link & /s/:slug Creator */}
            <div className="rounded-xl border border-[#F36B14]/20 bg-[#FFFBF7] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-[#F36B14] shrink-0" />
                  <div>
                    <p className="text-xs font-extrabold text-[#111111]">
                      Appended Site Short Link:{' '}
                      <span className="font-mono text-[#F36B14]">{activeOfficialSiteLink}</span>
                    </p>
                    <p className="text-[11px] text-[#111111]/65">
                      Automatically placed at the end of every SMS and counted in the strict 1-page limit.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowShortLinkCreator((prev) => !prev)}
                  className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1.5 text-[11px] font-bold gap-1"
                >
                  <Plus className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>{showShortLinkCreator ? 'Hide Short Link Creator' : 'Create /s/ Short Link'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  data-keep-case="true"
                  maxLength={45}
                  value={shortLinkDraft}
                  onChange={(e) => setShortLinkDraft(e.target.value)}
                  placeholder={DEFAULT_GVOX_SMS_LINK}
                  className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-[#F36B14]/25 bg-white font-mono text-xs font-semibold text-[#111111]"
                />
                <button
                  type="button"
                  disabled={savingShortLink}
                  onClick={() => void handleSaveShortLink()}
                  className="admin-cmd-btn admin-cmd-btn-orange px-3 py-1.5 text-[11px] font-bold"
                >
                  {savingShortLink ? 'Saving...' : 'Save Site Link'}
                </button>
                <button
                  type="button"
                  disabled={savingShortLink || activeOfficialSiteLink === (overview?.config?.defaultSiteLink || DEFAULT_GVOX_SMS_LINK)}
                  onClick={() => void handleSaveShortLink(undefined, true)}
                  className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1.5 text-[11px] font-bold"
                >
                  Use Default ({overview?.config?.defaultSiteLink || DEFAULT_GVOX_SMS_LINK})
                </button>
              </div>

              {showShortLinkCreator && (
                <form
                  onSubmit={handleCreateShortLink}
                  className="p-3 rounded-lg bg-white border border-[#F36B14]/20 space-y-2.5 text-xs"
                >
                  <p className="font-extrabold text-[#111111]">
                    Create Built-In Short Redirect Link (/s/code)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-[#111111]/65 mb-1">
                        Short Code (e.g. vote)
                      </label>
                      <div className="flex items-center border border-[#F36B14]/25 rounded-lg overflow-hidden bg-white">
                        <span className="px-2 py-1.5 bg-[#FFFBF7] text-[11px] font-mono text-[#111111]/65 border-r border-[#F36B14]/20">
                          /s/
                        </span>
                        <input
                          type="text"
                          data-keep-case="true"
                          required
                          maxLength={24}
                          value={newShortSlug}
                          onChange={(e) => setNewShortSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                          placeholder="vote"
                          className="w-full px-2 py-1.5 font-mono text-xs text-[#111111] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-[#111111]/65 mb-1">
                        Portal Destination
                      </label>
                      <select
                        value={newShortTargetPath}
                        onChange={(e) => setNewShortTargetPath(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#F36B14]/25 bg-white text-xs font-semibold text-[#111111]"
                      >
                        <option value="/">Voter Login &amp; Portal (/)</option>
                        <option value="/?delegateRegister=1">Delegate Registration (/?delegateRegister=1)</option>
                        <option value="/?teamLeadPortal=1">Team Lead Portal (/?teamLeadPortal=1)</option>
                        <option value="__custom__">Custom Portal Path...</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-[#111111]/65 mb-1">
                        Label (Optional)
                      </label>
                      <input
                        type="text"
                        data-keep-case="true"
                        maxLength={60}
                        value={newShortLabel}
                        onChange={(e) => setNewShortLabel(e.target.value)}
                        placeholder="e.g. Nov Election Portal"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#F36B14]/25 text-xs text-[#111111]"
                      />
                    </div>
                  </div>

                  {newShortTargetPath === '__custom__' && (
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-[#111111]/65 mb-1">
                        Custom Portal Path (must start with /)
                      </label>
                      <input
                        type="text"
                        data-keep-case="true"
                        value={newShortCustomTarget}
                        onChange={(e) => setNewShortCustomTarget(e.target.value)}
                        placeholder="/?election=main"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#F36B14]/25 font-mono text-xs text-[#111111]"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] font-mono text-[#111111]/70">
                      Preview:{' '}
                      <strong>
                        {(activeOfficialSiteLink.split('/')[0] || DEFAULT_GVOX_SMS_LINK)}/s/{newShortSlug || 'code'}
                      </strong>
                    </span>
                    <button
                      type="submit"
                      disabled={creatingShortLink || !newShortSlug.trim()}
                      className="admin-cmd-btn admin-cmd-btn-orange px-3 py-1.5 text-[11px] font-bold"
                    >
                      {creatingShortLink ? 'Creating...' : 'Create & Set Active'}
                    </button>
                  </div>
                </form>
              )}

              {savedShortLinks.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-[#F36B14]/15">
                  <p className="text-[10px] font-bold uppercase text-[#111111]/65">
                    Saved Custom Short Links ({savedShortLinks.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {savedShortLinks.map((sl) => {
                      const isActive =
                        sl.shortUrl.toLowerCase() === activeOfficialSiteLink.toLowerCase();
                      return (
                        <div
                          key={sl.id}
                          className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-[11px] ${
                            isActive
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                              : 'bg-white border-[#111111]/15 text-[#111111]'
                          }`}
                        >
                          <span className="font-mono font-bold">{sl.shortUrl}</span>
                          <span className="text-[#111111]/55">→ {sl.targetPath}</span>
                          {!isActive && (
                            <button
                              type="button"
                              disabled={savingShortLink}
                              onClick={() => void handleSaveShortLink(sl.shortUrl)}
                              className="text-[#F36B14] font-bold hover:underline cursor-pointer"
                            >
                              Use
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={deletingShortLinkId === sl.id}
                            onClick={() => void handleDeleteShortLink(sl.id)}
                            title="Delete short link"
                            className="text-red-600 hover:text-red-800 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="text-xs font-bold text-[#111111]">
                  SMS Message Content (Strict 1-Page Limit + {activeOfficialSiteLink})
                </label>
                <span
                  className={`text-[11px] font-mono font-bold tabular-nums ${
                    composerBlockedByOnePage ? 'text-red-700' : 'text-[#111111]/70'
                  }`}
                >
                  {segmentSummary.septetOrUnitCount}/{segmentSummary.maxCharsFirstSegment} ({segmentSummary.encoding}) ·{' '}
                  <strong className={composerBlockedByOnePage ? 'text-red-700' : 'text-[#F36B14]'}>
                    {segmentSummary.segmentsPerRecipient} page(s)
                  </strong>
                </span>
              </div>
              <textarea
                data-keep-case="true"
                rows={5}
                value={messageBody}
                onChange={(e) => setMessageBody(e.target.value)}
                placeholder={`Write clear, verified election administration instructions... (${activeOfficialSiteLink} is automatically placed at the end)`}
                className={`w-full p-3.5 rounded-xl border text-xs sm:text-sm text-[#111111] leading-relaxed ${
                  composerBlockedByOnePage ? 'border-red-400 bg-red-50/30' : 'border-[#F36B14]/30'
                }`}
              />
              {!composerOnePageValidation.empty && (
                <div className="mt-2 p-2.5 rounded-lg bg-[#FFFBF7] border border-[#111111]/15 text-[11px] text-[#111111]/80 space-y-1">
                  <div className="flex items-center justify-between font-bold text-[#111111]">
                    <span>Final Outgoing SMS Preview (with {activeOfficialSiteLink} at end):</span>
                    <span className="font-mono text-[10px]">
                      {composerOnePageValidation.remainingCapacity >= 0
                        ? `${composerOnePageValidation.remainingCapacity} chars left`
                        : `${Math.abs(composerOnePageValidation.remainingCapacity)} chars over`}
                    </span>
                  </div>
                  <pre className="whitespace-pre-wrap font-mono text-[11px] text-[#111111] bg-white border border-[#111111]/10 rounded p-2">
                    {composerOnePageValidation.finalMessage}
                  </pre>
                </div>
              )}
              {composerBlockedByOnePage && (
                <div className="mt-2 p-3 rounded-lg bg-red-50 border border-red-300 text-[11px] text-red-800 space-y-1">
                  <div className="flex items-center gap-2 font-extrabold">
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                    <span>{ONE_PAGE_SMS_LIMIT_ERROR}</span>
                  </div>
                  {bulkRecipientValidation && (
                    <div className="pl-6 text-[11px]">
                      <span className="font-bold">
                        Per-Recipient Check: Valid: {bulkRecipientValidation.validCount} · Blocked (&gt; 1 page):{' '}
                        {bulkRecipientValidation.blockedCount}
                      </span>
                      {bulkRecipientValidation.blockedRecipients.length > 0 && (
                        <div className="mt-1 text-red-700">
                          Oversized recipients:{' '}
                          {bulkRecipientValidation.blockedRecipients
                            .slice(0, 4)
                            .map((b) => `${b.recipientName} (${b.lengthUnits}/${b.maxUnits} ${b.encoding})`)
                            .join(', ')}
                          {bulkRecipientValidation.blockedCount > 4
                            ? ` +${bulkRecipientValidation.blockedCount - 4} more`
                            : ''}
                        </div>
                      )}
                    </div>
                  )}
                  {segmentSummary.nonGsmCharacters.length > 0 && (
                    <div className="pl-6 text-[11px]">
                      Unicode characters reduce 1-page capacity from 160 to 70 chars:{' '}
                      {segmentSummary.nonGsmCharacters.join(' ')}
                    </div>
                  )}
                </div>
              )}
              {!composerBlockedByOnePage && bulkRecipientValidation && (
                <div className="mt-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 flex items-center justify-between gap-2 font-semibold">
                  <span>
                    Per-Recipient Check Passed: Valid: {bulkRecipientValidation.validCount} · Blocked: 0 (Strictly 1 SMS page)
                  </span>
                  <span className="font-mono">{segmentSummary.encoding}</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F36B14]/15">
              <button
                type="button"
                onClick={() => setSubTab('directory')}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2.5 text-xs font-bold"
              >
                Adjust Recipients ({composerRecipients.length})
              </button>

              <button
                type="button"
                onClick={handleOpenConfirmModal}
                disabled={
                  composerRecipients.length === 0 ||
                  !messageBody.trim() ||
                  !campaignName.trim() ||
                  composerBlockedByOnePage
                }
                className="admin-cmd-btn admin-cmd-btn-orange px-5 py-2.5 text-xs sm:text-sm font-extrabold gap-2"
              >
                <Send className="w-4 h-4" />
                <span>Review & Confirm Bulk Campaign</span>
              </button>
            </div>
          </div>

          {/* Right Column: Live Cost & Recipient Summary */}
          <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 space-y-4 h-fit">
            <h4 className="text-sm font-extrabold text-[#111111] border-b border-[#F36B14]/15 pb-2.5">
              Campaign Estimate & Balance Check
            </h4>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#111111]/70">Recipient Selection:</span>
                <span className="font-bold text-[#111111] text-right">{composerSelectionSummary}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#111111]/70">Eligible Recipients:</span>
                <span className="font-extrabold text-[#111111] tabular-nums">{composerRecipients.length}</span>
              </div>
              {bulkRecipientValidation && (
                <div className="flex justify-between">
                  <span className="text-[#111111]/70">One-Page Validation:</span>
                  <span
                    className={`font-extrabold tabular-nums ${
                      bulkRecipientValidation.blockedCount > 0 ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {bulkRecipientValidation.validCount} valid / {bulkRecipientValidation.blockedCount} blocked
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-[#111111]/70">Segments per Recipient:</span>
                <span
                  className={`font-bold tabular-nums ${
                    composerBlockedByOnePage ? 'text-red-700' : 'text-[#111111]'
                  }`}
                >
                  {segmentSummary.segmentsPerRecipient} ({segmentSummary.encoding})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#111111]/70">Total Billable Segments:</span>
                <span className="font-extrabold text-[#F36B14] tabular-nums">
                  {estimating
                    ? '...'
                    : estimateData?.totalBillableSegments ??
                      composerRecipients.length * segmentSummary.segmentsPerRecipient}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#111111]/70">Configured Unit Price / Segment:</span>
                <span className="font-bold text-[#111111] tabular-nums">
                  {estimateData?.unitPricePerSegment !== null && estimateData?.unitPricePerSegment !== undefined
                    ? `${estimateData.currency} ${estimateData.unitPricePerSegment}`
                    : 'Rate not set'}
                </span>
              </div>
              <div className="pt-2 border-t border-[#F36B14]/15 flex justify-between items-center">
                <span className="font-extrabold text-[#111111]">Estimated Total Cost:</span>
                <span className="text-base font-extrabold text-[#111111] tabular-nums">
                  {estimateData?.estimatedCost !== null && estimateData?.estimatedCost !== undefined
                    ? `${estimateData.currency} ${estimateData.estimatedCost.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                      })}`
                    : 'Rate not set'}
                </span>
              </div>
            </div>

            {estimateData?.insufficientBalance && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-bold">
                Insufficient wallet balance ({overview?.balance?.currency} {overview?.balance?.balance}) to cover estimated campaign expenditure.
              </div>
            )}

            <div className="p-3 rounded-xl bg-[#FFFBF7] border border-[#F36B14]/15 text-[11px] text-[#111111]/75 space-y-1">
              <p className="font-bold text-[#111111]">Opt-Out & DND Safeguard</p>
              <p>
                Duplicate, invalid, opted-out, and cross-election phone numbers are automatically stripped on the server before queueing.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 4: CAMPAIGN HISTORY & SMS TRANSACTION HISTORY             */}
      {/* ================================================================= */}
      {subTab === 'history' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-[#111111]">
                  SMS Campaign History & Delivery Verification
                </h3>
                <p className="text-xs text-[#111111]/70">
                  Inspect submitted vs carrier-confirmed delivered counts, retry failed recipients, and export official reports.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  data-keep-case="true"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search campaign..."
                  className="px-3 py-2 rounded-xl border border-[#F36B14]/25 text-xs text-[#111111]"
                />
                <select
                  value={historyStatusFilter}
                  onChange={(e) => setHistoryStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[#F36B14]/25 text-xs font-bold text-[#111111] bg-white"
                >
                  <option value="all">All Statuses</option>
                  <option value="queued">Queued</option>
                  <option value="processing">Processing</option>
                  <option value="completed">Completed</option>
                  <option value="completed_with_errors">Completed With Errors</option>
                  <option value="failed">Failed</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleSyncDeliveryReports()}
                  disabled={syncingDlr}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold gap-1.5"
                >
                  <ShieldCheck className={`w-3.5 h-3.5 text-[#F36B14] ${syncingDlr ? 'animate-pulse' : ''}`} />
                  <span>{syncingDlr ? 'Syncing...' : 'Sync Delivery Reports'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void loadCampaigns()}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#F36B14] ${loadingCampaigns ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#111111]/10 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#FFFBF7] border-b border-[#111111]/10 text-[11px] uppercase text-[#111111]/70">
                  <tr>
                    <th className="py-2.5 px-3">Campaign</th>
                    <th className="py-2.5 px-3">Initiated By</th>
                    <th className="py-2.5 px-3">Recipients / Seg</th>
                    <th className="py-2.5 px-3">Submitted / Sent</th>
                    <th className="py-2.5 px-3">Delivered</th>
                    <th className="py-2.5 px-3">Failed / Rejected</th>
                    <th className="py-2.5 px-3">Cost</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111111]/10">
                  {campaigns.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-xs text-[#111111]/60">
                        No campaigns recorded for the current filter.
                      </td>
                    </tr>
                  ) : (
                    campaigns.map((cmp) => (
                      <tr key={cmp.id} className="hover:bg-[#FFFBF7]/60">
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-[#111111]">{cmp.campaignName}</p>
                          <p className="text-[11px] text-[#111111]/65 line-clamp-1 max-w-xs">
                            {cmp.messageContent}
                          </p>
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-semibold">{cmp.initiatedByName}</p>
                          <p className="text-[10px] font-mono text-[#111111]/60">
                            {new Date(cmp.createdAt).toLocaleString()}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 tabular-nums font-bold">
                          {cmp.recipientCount} / {cmp.totalBillableSegments} seg
                        </td>
                        <td className="py-2.5 px-3 tabular-nums font-bold text-amber-800">
                          {cmp.submittedCount + cmp.sentCount}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums font-bold text-emerald-700">
                          {cmp.deliveredCount}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums font-bold text-red-700">
                          {cmp.failedCount + cmp.rejectedCount + cmp.expiredCount}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums">
                          {cmp.actualCost !== null
                            ? `${cmp.currency} ${cmp.actualCost}`
                            : cmp.estimatedCost !== null
                            ? `~${cmp.currency} ${cmp.estimatedCost}`
                            : 'Rate not set'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border uppercase ${renderStatusColor(
                              cmp.status
                            )}`}
                          >
                            {cmp.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => void openCampaignDetail(cmp.id)}
                            className="admin-cmd-btn admin-cmd-btn-surface px-2.5 py-1 text-[11px] font-bold gap-1"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#F36B14]" />
                            <span>Inspect</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Per-Message SMS Transaction History Ledger */}
          <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-[#111111]">SMS Transaction History</h3>
                <p className="text-xs text-[#111111]/70">
                  Full recipient ledger tracking reference ID, category, SMSLive247 response, delivery state, and error description.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  data-keep-case="true"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  placeholder="Phone, ref ID, category..."
                  className="px-3 py-2 rounded-xl border border-[#F36B14]/25 text-xs text-[#111111]"
                />
                <select
                  value={txStatusFilter}
                  onChange={(e) => setTxStatusFilter(e.target.value as any)}
                  className="px-3 py-2 rounded-xl border border-[#F36B14]/25 text-xs font-bold text-[#111111] bg-white"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="submitted">Submitted</option>
                  <option value="delivered">Delivered</option>
                  <option value="failed">Failed</option>
                  <option value="rejected">Rejected</option>
                </select>
                <button
                  type="button"
                  onClick={() => void loadTransactions()}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#F36B14] ${loadingTransactions ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#111111]/10 rounded-xl max-h-[420px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#FFFBF7] border-b border-[#111111]/10 text-[10px] uppercase text-[#111111]/70 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3">Recipient Phone</th>
                    <th className="py-2.5 px-3">Message Reference ID</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Date &amp; Time</th>
                    <th className="py-2.5 px-3">Provider Response</th>
                    <th className="py-2.5 px-3">Delivery Status</th>
                    <th className="py-2.5 px-3">Error Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111111]/10">
                  {transactions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#111111]/60">
                        {loadingTransactions ? 'Loading SMS transactions...' : 'No SMS transactions recorded for this filter.'}
                      </td>
                    </tr>
                  ) : (
                    transactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-[#FFFBF7]/60">
                        <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                          <span className="font-bold text-[#111111]">{tx.recipientPhone}</span>
                          {tx.recipientName ? (
                            <span className="block text-[10px] font-sans text-[#111111]/65">{tx.recipientName}</span>
                          ) : null}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-[#111111]/85 whitespace-nowrap">
                          {tx.messageReferenceId}
                          {tx.providerBatchId ? (
                            <span className="block text-[10px] text-[#111111]/55">Batch #{tx.providerBatchId}</span>
                          ) : null}
                        </td>
                        <td className="py-2 px-3 capitalize font-semibold text-[#111111]">
                          {tx.messageCategory.replace(/_/g, ' ')}
                        </td>
                        <td className="py-2 px-3 font-mono text-[10px] tabular-nums whitespace-nowrap text-[#111111]/75">
                          {new Date(tx.timestamp).toLocaleString()}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-[#111111]/80 max-w-[200px] truncate" title={tx.providerResponse}>
                          {tx.providerResponse || '—'}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border uppercase ${renderStatusColor(
                              tx.deliveryStatus
                            )}`}
                          >
                            {tx.deliveryStatus}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-[11px] text-red-700 max-w-[220px]">
                          {tx.errorDescription || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 5: SMS GATEWAY CONFIGURATION (SUPER ADMIN)                */}
      {/* ================================================================= */}
      {subTab === 'settings' && (
        <div className="space-y-5">
          {/* Super Admin SMSLive247 Telemetry & Test Connection Panel */}
          <div className="bg-white border border-[#F36B14]/25 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F36B14]/15 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#111111]">
                  SMS Gateway Configuration — {cfg?.providerDisplayName || 'SMSLive247'}
                </h3>
                <p className="text-xs text-[#111111]/70">
                  Live SMSLive247 REST API status, masked credential posture, account credit balance, delivery counters, and connection verification.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border uppercase ${renderStatusColor(
                    effectiveConnectionStatus
                  )}`}
                >
                  {effectiveConnectionStatus.replace(/_/g, ' ')}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSyncDeliveryReports()}
                  disabled={syncingDlr}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-xs font-bold gap-1.5"
                >
                  <ShieldCheck className={`w-3.5 h-3.5 text-[#F36B14] ${syncingDlr ? 'animate-pulse' : ''}`} />
                  <span>{syncingDlr ? 'Syncing DLR...' : 'Sync Delivery Reports'}</span>
                </button>
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => void handleResetSmsCounters()}
                    disabled={resettingCounters}
                    className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-xs font-bold gap-1.5 text-red-700"
                    title="Reset SMS sent counters and clear test/prior telemetry logs"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 ${resettingCounters ? 'animate-spin' : ''}`} />
                    <span>{resettingCounters ? 'Resetting...' : 'Reset Counters'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#FFFBF7] border border-[#F36B14]/15">
                <span className="text-[10px] font-bold uppercase text-[#111111]/60 block">Current Provider</span>
                <span className="font-extrabold text-[#111111] mt-0.5 block">
                  {cfg?.providerDisplayName || 'SMSLive247'}
                </span>
                <span className="text-[10px] font-mono text-[#111111]/60 truncate block">{cfg?.baseUrl}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#FFFBF7] border border-[#F36B14]/15">
                <span className="text-[10px] font-bold uppercase text-[#111111]/60 block">Sender ID &amp; API Secret</span>
                <span className="font-mono font-extrabold text-[#111111] mt-0.5 block">{cfg?.senderId || 'G-VOX'}</span>
                <span className="text-[10px] font-mono text-[#111111]/65 truncate block">
                  Key: {cfg?.apiKeyMasked || 'Not Configured'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#FFFBF7] border border-[#F36B14]/15">
                <span className="text-[10px] font-bold uppercase text-[#111111]/60 block">SMS Balance</span>
                <span className="font-extrabold text-[#111111] mt-0.5 block tabular-nums">
                  {overview?.balance?.available
                    ? `${overview.balance.currency} ${Number(overview.balance.balance || 0).toLocaleString()}`
                    : !cfg?.apiConfigured
                    ? 'Key Unset'
                    : 'Unavailable'}
                </span>
                <span className="text-[10px] text-[#111111]/65 truncate block">
                  {overview?.balance?.accountName || overview?.balance?.error || 'SMSLive247 Credits'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#FFFBF7] border border-[#F36B14]/15">
                <span className="text-[10px] font-bold uppercase text-[#111111]/60 block">Last API Connection</span>
                <span className="font-bold text-[#111111] mt-0.5 block tabular-nums">
                  {lastVerifiedAt ? new Date(lastVerifiedAt).toLocaleString() : 'Not verified yet'}
                </span>
                <span className="text-[10px] text-[#111111]/65 tabular-nums block">
                  Sent: {overview?.messagesTotalSent ?? 0} · Delivered: {overview?.messagesDelivered ?? 0} · Failed: {totalFailedDeliveries}
                </span>
              </div>
            </div>

            {/* Test SMS Connection Card */}
            <div className="rounded-xl border border-[#F36B14]/25 bg-[#FFFBF7] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold text-[#111111]">
                    Test SMS Connection (SMSLive247 Live Endpoint)
                  </h4>
                  <p className="text-[11px] text-[#111111]/70">
                    Authenticates with SMSLive247 and sends a single verification SMS to an authorized recipient phone number.
                  </p>
                </div>
                {!isSuperAdmin && (
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-700 inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Super Admin Only
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  data-keep-case="true"
                  disabled={!isSuperAdmin}
                  value={connTestPhone}
                  onChange={(e) => setConnTestPhone(e.target.value)}
                  placeholder="Authorized Phone (e.g. 08012345678)"
                  className="px-3 py-2 rounded-xl border border-[#F36B14]/25 bg-white font-mono text-xs text-[#111111]"
                />
                <div className="md:col-span-2 space-y-1">
                  <input
                    type="text"
                    data-keep-case="true"
                    disabled={!isSuperAdmin}
                    value={connTestMessage}
                    onChange={(e) => setConnTestMessage(e.target.value)}
                    placeholder={`Test message... (includes ${activeOfficialSiteLink})`}
                    className={`w-full px-3 py-2 rounded-xl border bg-white text-xs text-[#111111] ${
                      connTestOnePageValidation.exceedsOnePage ? 'border-red-400' : 'border-[#F36B14]/25'
                    }`}
                  />
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#111111]/65">
                    <span>
                      {connTestOnePageValidation.segments.septetOrUnitCount}/
                      {connTestOnePageValidation.segments.maxCharsFirstSegment} (
                      {connTestOnePageValidation.segments.encoding}) ·{' '}
                      {connTestOnePageValidation.segments.segmentsPerRecipient} page(s) · Ends with {activeOfficialSiteLink}
                    </span>
                  </div>
                </div>
              </div>

              {connTestOnePageValidation.exceedsOnePage && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{ONE_PAGE_SMS_LIMIT_ERROR}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={!isSuperAdmin || testingConnection || !connTestOnePageValidation.valid}
                  onClick={() => void handleSuperAdminTestConnection()}
                  className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-bold gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{testingConnection ? 'Verifying Connection...' : 'Test SMS Connection'}</span>
                </button>
                <span className="text-[11px] text-[#111111]/65">
                  Secret credentials (`SMS_API_KEY`) are stored server-side only and never displayed after saving.
                </span>
              </div>

              {connTestResult && (
                <div
                  className={`p-3 rounded-xl border text-xs font-semibold ${
                    connTestResult.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {connTestResult.text}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <form
              onSubmit={handleSaveConfig}
              className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#F36B14]/15 pb-3">
                <div>
                  <h3 className="text-sm font-extrabold text-[#111111]">
                    Gateway Settings &amp; Rate Controls
                  </h3>
                  <p className="text-[11px] text-[#111111]/70">
                    Super Admin controls for SMSLive247 API base URL, Sender ID, pricing per segment, batch size, and export guard.
                  </p>
                </div>
                {!isSuperAdmin && (
                  <span className="px-2 py-1 rounded bg-slate-100 text-[10px] font-bold text-slate-700 inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Read-Only (Super Admin Only)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#111111] mb-1">
                    Approved Sender ID
                  </label>
                  <input
                    type="text"
                    data-keep-case="true"
                    maxLength={11}
                    disabled={!isSuperAdmin}
                    value={cfgSenderId}
                    onChange={(e) => setCfgSenderId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#F36B14]/25 text-xs font-mono font-bold text-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#111111] mb-1">
                    Sender ID Approval Status
                  </label>
                  <select
                    disabled={!isSuperAdmin}
                    value={cfgSenderStatus}
                    onChange={(e) => setCfgSenderStatus(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-[#F36B14]/25 text-xs font-bold text-[#111111] bg-white"
                  >
                    <option value="not_configured">Not Configured</option>
                    <option value="pending_approval">Pending Provider Approval</option>
                    <option value="approved">Approved by Provider</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#111111] mb-1">Organization / Company</label>
                  <input
                    type="text"
                    data-keep-case="true"
                    disabled={!isSuperAdmin}
                    value={cfgCompany}
                    onChange={(e) => setCfgCompany(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#F36B14]/25 text-xs text-[#111111]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#111111] mb-1">SMSLive247 API Base URL</label>
                  <input
                    type="url"
                    data-keep-case="true"
                    disabled={!isSuperAdmin}
                    value={cfgBaseUrl}
                    onChange={(e) => setCfgBaseUrl(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#F36B14]/25 font-mono text-xs text-[#111111]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#111111] mb-1">
                  Official Outgoing SMS Short Site Link
                </label>
                <input
                  type="text"
                  data-keep-case="true"
                  maxLength={45}
                  disabled={!isSuperAdmin}
                  value={cfgOfficialSiteLink}
                  onChange={(e) => setCfgOfficialSiteLink(e.target.value)}
                  placeholder={DEFAULT_GVOX_SMS_LINK}
                  className="w-full px-3 py-2 rounded-xl border border-[#F36B14]/25 font-mono text-xs font-semibold text-[#111111]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#111111] mb-1">
                  Election Administration Use Case Declaration
                </label>
                <textarea
                  data-keep-case="true"
                  rows={2}
                  disabled={!isSuperAdmin}
                  value={cfgUseCase}
                  onChange={(e) => setCfgUseCase(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#F36B14]/25 text-xs text-[#111111]"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#111111] mb-1">Price / Segment</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!isSuperAdmin}
                    value={cfgPricePerSegment}
                    onChange={(e) => setCfgPricePerSegment(e.target.value)}
                    placeholder="Unset"
                    className="w-full px-3 py-2 rounded-xl border border-[#F36B14]/25 text-xs font-mono text-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#111111] mb-1">Currency</label>
                  <input
                    type="text"
                    data-keep-case="true"
                    disabled={!isSuperAdmin}
                    value={cfgCurrency}
                    onChange={(e) => setCfgCurrency(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#F36B14]/25 text-xs font-mono text-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#111111] mb-1">Batch Size</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    disabled={!isSuperAdmin}
                    value={cfgBatchSize}
                    onChange={(e) => setCfgBatchSize(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#F36B14]/25 text-xs font-mono text-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#111111] mb-1">Rate / sec</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    disabled={!isSuperAdmin}
                    value={cfgRateLimit}
                    onChange={(e) => setCfgRateLimit(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#F36B14]/25 text-xs font-mono text-[#111111]"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-1 text-xs">
                <label className="flex items-center gap-2 font-semibold text-[#111111]">
                  <input
                    type="checkbox"
                    disabled={!isSuperAdmin}
                    checked={cfgUseCaseApproved}
                    onChange={(e) => setCfgUseCaseApproved(e.target.checked)}
                    className="accent-[#F36B14] w-4 h-4"
                  />
                  <span>SMSLive247 transactional election-administration compliance verified</span>
                </label>
                <label className="flex items-center gap-2 font-semibold text-[#111111]">
                  <input
                    type="checkbox"
                    disabled={!isSuperAdmin}
                    checked={cfgAllowDuplicatePhones}
                    onChange={(e) => setCfgAllowDuplicatePhones(e.target.checked)}
                    className="accent-[#F36B14] w-4 h-4"
                  />
                  <span>Allow duplicate phone numbers across distinct voter records</span>
                </label>
                <label className="flex items-center gap-2 font-semibold text-[#111111]">
                  <input
                    type="checkbox"
                    disabled={!isSuperAdmin}
                    checked={cfgRequireSuperAdminExport}
                    onChange={(e) => setCfgRequireSuperAdminExport(e.target.checked)}
                    className="accent-[#F36B14] w-4 h-4"
                  />
                  <span>Restrict phone number copy/TXT/CSV export strictly to Super Admins</span>
                </label>
              </div>

              {isSuperAdmin && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-[#F36B14]/15">
                  <button
                    type="submit"
                    disabled={savingConfig}
                    className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-bold"
                  >
                    {savingConfig ? 'Saving...' : 'Save Configuration'}
                  </button>
                  {cfg?.provider === 'termii' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleSyncSenderId()}
                        disabled={syncingSenderId}
                        className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold"
                      >
                        {syncingSenderId ? 'Syncing...' : 'Sync Sender ID'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRequestSenderId()}
                        disabled={requestingSenderId}
                        className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold"
                      >
                        {requestingSenderId ? 'Submitting...' : 'Submit Sender ID Request'}
                      </button>
                    </>
                  )}
                </div>
              )}
            </form>

            {/* Recent SMS Transactions & Audit Trail */}
            <div className="space-y-4">
              <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between border-b border-[#F36B14]/15 pb-2.5">
                  <h3 className="text-sm font-extrabold text-[#111111]">
                    Recent SMS Transactions ({transactions.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSubTab('history')}
                    className="text-xs font-bold text-[#F36B14] hover:underline"
                  >
                    View Full Ledger
                  </button>
                </div>
                <div className="divide-y divide-[#111111]/10 max-h-56 overflow-y-auto">
                  {transactions.length === 0 ? (
                    <p className="text-xs text-[#111111]/60 py-6 text-center">
                      No SMS transactions recorded yet.
                    </p>
                  ) : (
                    transactions.slice(0, 10).map((tx) => (
                      <div key={tx.id} className="py-2 text-xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono font-bold text-[#111111] truncate">
                            {tx.recipientPhone}{' '}
                            <span className="font-sans font-normal text-[#111111]/65">
                              · {tx.messageCategory.replace(/_/g, ' ')}
                            </span>
                          </p>
                          <p className="text-[10px] font-mono text-[#111111]/55 truncate">
                            Ref: {tx.messageReferenceId} · {new Date(tx.timestamp).toLocaleString()}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border uppercase shrink-0 ${renderStatusColor(
                            tx.deliveryStatus
                          )}`}
                        >
                          {tx.deliveryStatus}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-extrabold text-[#111111] border-b border-[#F36B14]/15 pb-2.5">
                  SMS Privacy, Export &amp; Dispatch Audit Log
                </h3>
                <div className="divide-y divide-[#111111]/10 max-h-60 overflow-y-auto">
                  {(overview?.recentAuditLogs || []).length === 0 ? (
                    <p className="text-xs text-[#111111]/60 py-6 text-center">No audit events recorded yet.</p>
                  ) : (
                    (overview?.recentAuditLogs || []).map((log) => (
                      <div key={log.id} className="py-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-[#111111]">{log.action}</span>
                          <span className="text-[10px] font-mono text-[#111111]/60 tabular-nums">
                            {new Date(log.timestamp).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-[#111111]/80 mt-0.5">{log.details}</p>
                        <p className="text-[10px] text-[#111111]/55 mt-0.5">
                          Actor: {log.actorName} ({log.actorRole})
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB: VOTER CREDENTIALS & SMS CENTRE                           */}
      {/* ================================================================= */}
      {subTab === 'credentials_dispatch' && (
        <VoterCredentialsSmsWorkspace
          token={token}
          selectedElectionId={selectedElectionId}
          onElectionChange={setSelectedElectionId}
          elections={elections}
          isSuperAdmin={isSuperAdmin}
          notifyCrudFeedback={notifyCrudFeedback}
          onDispatchCompleted={() => {
            void loadOverview(false);
            void loadRegistrationSmsNotifications();
          }}
        />
      )}

      {/* ================================================================= */}
      {/* EXPLICIT CAMPAIGN CONFIRMATION MODAL                              */}
      {/* ================================================================= */}
      {showConfirmModal && (
        <AdminModalFrame
          title="Confirm Bulk SMS Campaign Dispatch"
          subtitle="Explicit Administrator Authorization Required"
          onClose={() => !sendingCampaign && setShowConfirmModal(false)}
          defaultSize="lg"
          closeDisabled={sendingCampaign}
        >
          <div className="space-y-4 text-xs">
            <div className="bg-[#FFFBF7] border border-[#F36B14]/25 rounded-xl p-4 space-y-2">
              <div className="flex justify-between">
                <span className="text-[#111111]/70">Campaign Name:</span>
                <span className="font-extrabold text-[#111111]">{campaignName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#111111]/70">Sender ID & Route:</span>
                <span className="font-mono font-bold text-[#111111]">
                  {cfg?.senderId || 'G-VOX'} ({channel.toUpperCase()})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#111111]/70">Eligible Recipients:</span>
                <span className="font-extrabold text-[#F36B14] tabular-nums">
                  {composerRecipients.length}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#111111]/70">Total Billable Segments:</span>
                <span className="font-bold tabular-nums">
                  {composerRecipients.length * segmentSummary.segmentsPerRecipient} ({segmentSummary.encoding})
                </span>
              </div>
              {bulkRecipientValidation && (
                <div className="flex justify-between">
                  <span className="text-[#111111]/70">Per-Recipient Validation:</span>
                  <span
                    className={`font-bold tabular-nums ${
                      bulkRecipientValidation.blockedCount > 0 ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    Valid: {bulkRecipientValidation.validCount} · Blocked: {bulkRecipientValidation.blockedCount}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-[#111111]/70">Estimated Cost:</span>
                <span className="font-extrabold text-[#111111] tabular-nums">
                  {estimateData?.estimatedCost !== null && estimateData?.estimatedCost !== undefined
                    ? `${estimateData.currency} ${estimateData.estimatedCost.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                      })}`
                    : 'Rate not set'}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-[#111111]/15 bg-white font-mono text-[11px] text-[#111111] whitespace-pre-wrap">
              {composerOnePageValidation.finalMessage}
            </div>

            {composerBlockedByOnePage && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-800 font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{ONE_PAGE_SMS_LIMIT_ERROR}</span>
              </div>
            )}

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={explicitChecked}
                onChange={(e) => setExplicitChecked(e.target.checked)}
                className="w-4 h-4 accent-[#F36B14] mt-0.5 shrink-0"
              />
              <span className="text-[#111111] font-semibold">
                I confirm this message is an authorized election-administration notification for the selected election and authorize submission to {composerRecipients.length} eligible voters.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={sendingCampaign}
                onClick={() => setShowConfirmModal(false)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!explicitChecked || sendingCampaign || composerBlockedByOnePage}
                onClick={() => void handleConfirmSendCampaign()}
                className="admin-cmd-btn admin-cmd-btn-orange px-5 py-2 text-xs font-extrabold gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingCampaign ? 'Submitting...' : 'Confirm & Submit Bulk SMS'}</span>
              </button>
            </div>
          </div>
        </AdminModalFrame>
      )}

      {/* ================================================================= */}
      {/* SINGLE-SMS GATEWAY TEST MODAL                                    */}
      {/* ================================================================= */}
      {showTestModal && (
        <AdminModalFrame
          title="Single-SMS Endpoint Verification Test"
          subtitle="Test Nigerian number formatting and SMS gateway response safely"
          onClose={() => setShowTestModal(false)}
          defaultSize="md"
        >
          <div className="space-y-3.5 text-xs">
            <div>
              <label className="block font-bold text-[#111111] mb-1">Test Phone Number</label>
              <input
                type="text"
                data-keep-case="true"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="08012345678 or 2348012345678"
                className="w-full px-3 py-2 rounded-xl border border-[#F36B14]/25 font-mono text-xs text-[#111111]"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-bold text-[#111111]">
                  Test Message (1 Page Max + {activeOfficialSiteLink})
                </label>
                <span
                  className={`font-mono text-[10px] font-bold ${
                    singleTestOnePageValidation.exceedsOnePage ? 'text-red-700' : 'text-[#111111]/65'
                  }`}
                >
                  {singleTestOnePageValidation.segments.septetOrUnitCount}/
                  {singleTestOnePageValidation.segments.maxCharsFirstSegment} (
                  {singleTestOnePageValidation.segments.encoding}) ·{' '}
                  {singleTestOnePageValidation.segments.segmentsPerRecipient} page(s)
                </span>
              </div>
              <textarea
                data-keep-case="true"
                rows={3}
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                className={`w-full p-3 rounded-xl border text-xs text-[#111111] ${
                  singleTestOnePageValidation.exceedsOnePage ? 'border-red-400' : 'border-[#F36B14]/25'
                }`}
              />
              {!singleTestOnePageValidation.empty && (
                <div className="mt-1.5 p-2 rounded-lg bg-[#FFFBF7] border border-[#111111]/10 font-mono text-[10px] whitespace-pre-wrap text-[#111111]/80">
                  {singleTestOnePageValidation.finalMessage}
                </div>
              )}
              {singleTestOnePageValidation.exceedsOnePage && (
                <div className="mt-1.5 p-2 rounded-lg bg-red-50 border border-red-200 text-[11px] font-bold text-red-700 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{ONE_PAGE_SMS_LIMIT_ERROR}</span>
                </div>
              )}
            </div>
            {testResultMsg && (
              <div
                className={`p-3 rounded-xl border font-semibold ${
                  testResultMsg.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {testResultMsg.text}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTestModal(false)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Close
              </button>
              <button
                type="button"
                disabled={testingSingle || !singleTestOnePageValidation.valid}
                onClick={() => void handleSendTestSingle()}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-bold"
              >
                {testingSingle ? 'Sending Test...' : 'Send Single Test SMS'}
              </button>
            </div>
          </div>
        </AdminModalFrame>
      )}

      {/* ================================================================= */}
      {/* CAMPAIGN DETAIL & REPORT MODAL                                    */}
      {/* ================================================================= */}
      {detailModalData && (
        <AdminModalFrame
          title={detailModalData.campaign.campaignName}
          subtitle={`Election: ${detailModalData.campaign.electionTitle} · Initiated by ${detailModalData.campaign.initiatedByName}`}
          onClose={() => setDetailModalData(null)}
          defaultSize="4xl"
          printHiddenChrome
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 bg-[#FFFBF7] border border-[#F36B14]/20 rounded-xl p-3.5 tabular-nums">
              <div>
                <div className="text-[10px] font-bold uppercase text-[#111111]/60">Queued</div>
                <div className="text-base font-extrabold">{detailModalData.campaign.queuedCount}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#111111]/60">Submitted</div>
                <div className="text-base font-extrabold text-amber-700">
                  {detailModalData.campaign.submittedCount}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#111111]/60">Sent</div>
                <div className="text-base font-extrabold text-amber-800">
                  {detailModalData.campaign.sentCount}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#111111]/60">Delivered</div>
                <div className="text-base font-extrabold text-emerald-700">
                  {detailModalData.campaign.deliveredCount}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#111111]/60">Failed / Rejected</div>
                <div className="text-base font-extrabold text-red-700">
                  {detailModalData.campaign.failedCount +
                    detailModalData.campaign.rejectedCount +
                    detailModalData.campaign.expiredCount}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#111111]/60">Segments</div>
                <div className="text-base font-extrabold">
                  {detailModalData.campaign.totalBillableSegments}
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-[#111111]/10 bg-white">
              <span className="font-bold text-[#111111]/65 uppercase text-[10px]">Message Content</span>
              <p className="mt-1 text-xs text-[#111111] whitespace-pre-wrap">
                {detailModalData.campaign.messageContent}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDetailFilterTab('all')}
                  className={`px-3 py-1.5 rounded-lg font-bold border ${
                    detailFilterTab === 'all'
                      ? 'bg-[#111111] text-white border-[#111111]'
                      : 'bg-white text-[#111111] border-[#111111]/15'
                  }`}
                >
                  All Recipients ({detailModalData.messageRecords.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailFilterTab('failed')}
                  className={`px-3 py-1.5 rounded-lg font-bold border ${
                    detailFilterTab === 'failed'
                      ? 'bg-[#111111] text-white border-[#111111]'
                      : 'bg-white text-[#111111] border-[#111111]/15'
                  }`}
                >
                  Failed Only (
                  {
                    detailModalData.messageRecords.filter(
                      (r) => r.status === 'failed' || r.status === 'rejected' || r.status === 'expired'
                    ).length
                  }
                  )
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {detailModalData.campaign.sandboxMode &&
                  detailModalData.campaign.sentCount + detailModalData.campaign.submittedCount > 0 && (
                    <button
                      type="button"
                      disabled={simulatingDlr}
                      onClick={() => void handleSimulateSandboxDlr(detailModalData.campaign.id, 'DELIVERED')}
                      className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-[11px] font-bold"
                    >
                      Simulate DLR Delivered (Sandbox)
                    </button>
                  )}

                {detailModalData.campaign.failedCount +
                  detailModalData.campaign.rejectedCount +
                  detailModalData.campaign.expiredCount >
                  0 && (
                  <button
                    type="button"
                    disabled={retryingCampaignId === detailModalData.campaign.id}
                    onClick={() => void handleRetryFailed(detailModalData.campaign.id)}
                    className="admin-cmd-btn admin-cmd-btn-orange px-3 py-1.5 text-[11px] font-bold gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry Failed Recipients</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleExportCampaignReportCsv}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-[11px] font-bold gap-1"
                >
                  <FileText className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Export CSV Report</span>
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-[11px] font-bold gap-1"
                >
                  <Printer className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Print / Save PDF</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#111111]/10 rounded-xl max-h-96 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#FFFBF7] border-b border-[#111111]/10 text-[10px] uppercase text-[#111111]/70">
                  <tr>
                    <th className="py-2 px-3">Voter</th>
                    <th className="py-2 px-3">Phone</th>
                    <th className="py-2 px-3">Area</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Provider ID</th>
                    <th className="py-2 px-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111111]/10">
                  {detailModalData.messageRecords
                    .filter((r) =>
                      detailFilterTab === 'failed'
                        ? r.status === 'failed' || r.status === 'rejected' || r.status === 'expired'
                        : true
                    )
                    .map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 px-3 font-bold">
                          {r.voterName}{' '}
                          <span className="text-[10px] font-mono text-[#111111]/60">({r.voterId})</span>
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums">{r.recipientPhone}</td>
                        <td className="py-2 px-3 text-[#111111]/75">
                          {r.constituency} / {r.ward}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border uppercase ${renderStatusColor(
                              r.status
                            )}`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-mono text-[10px]">
                          {r.providerMessageId || '—'}
                        </td>
                        <td className="py-2 px-3 text-[11px] text-red-700">
                          {r.errorMessage || r.providerStatusRaw || '—'}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </AdminModalFrame>
      )}
    </div>
  );
};
