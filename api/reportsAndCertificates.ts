import express from 'express';
import crypto from 'crypto';
import {
  CertificateCategory,
  CertificateOrientation,
  CertificateTemplateConfig,
  DEFAULT_CERTIFICATE_TEMPLATES,
  ReportClassification,
  buildSafeCertificateFileSlug,
  buildSafeReportFileSlug,
  computeElectionAnalytics,
  ensureCertificateTemplatesSeeded,
  filterRecordsForElection,
  generateReportReferenceId,
  generateUniqueCertificateId,
  resolveTargetElection,
  sanitizeVoterForRegister,
  stripForbiddenSecretsDeep,
} from './electionAnalyticsHelper.js';
import {
  VoterRegisterExportConfig,
  generateBulkCertificatesPdfBuffer,
  generateBulkCertificatesZipBuffer,
  generateCertificatePdfBuffer,
  generateElectionReportDocxBuffer,
  generateElectionReportPdfBuffer,
} from './reportDocumentGenerator.js';
import { persistToSupabase } from './db.js';

export interface ReportsAndCertificatesRouterDeps {
  memoryStore: any;
  getSessionFromRequest: (req: express.Request) => any;
  broadcastDataChange: (event: string, payload?: Record<string, any>) => void;
  ensureDatabaseHydrated: () => Promise<boolean>;
}

const ALLOWED_VOTER_FIELDS = new Set([
  'voterId',
  'fullName',
  'phone',
  'email',
  'department',
  'constituency',
  'pollingUnit',
  'gender',
  'accreditationStatus',
  'votingStatus',
  'votedAt',
]);

function resolveVerifyBaseUrl(req: express.Request): string {
  const configured = String(process.env.APP_URL || '').trim();
  if (configured) return configured;
  const host = req.get('host');
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  if (host) return `${proto}://${host}`;
  return 'https://gvox.org';
}

function getClientIp(req: express.Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.ip || '127.0.0.1';
}

function requireAdminAuth(
  deps: ReportsAndCertificatesRouterDeps,
  req: express.Request,
  res: express.Response,
  options: { requireMutate?: boolean; blockObserver?: boolean } = {}
): { session: any; adminRole: 'super_admin' | 'admin' | 'observer'; actorName: string } | null {
  const session = deps.getSessionFromRequest(req);
  if (!session) {
    res.status(401).json({
      success: false,
      message: 'Authentication required. Please sign in as an Administrator.',
    });
    return null;
  }

  if (session.role !== 'admin') {
    res.status(403).json({
      success: false,
      message: 'Forbidden: Only authorized Administrators may access Election Reports & Certificates.',
    });
    return null;
  }

  const subRoleRaw = String(session.user?.role || 'admin').toLowerCase();
  const adminRole: 'super_admin' | 'admin' | 'observer' =
    subRoleRaw === 'super_admin' ? 'super_admin' : subRoleRaw === 'observer' ? 'observer' : 'admin';

  if ((options.requireMutate || options.blockObserver) && adminRole === 'observer') {
    res.status(403).json({
      success: false,
      message: 'Forbidden: Observer accounts have read-only summary access and cannot perform this action.',
    });
    return null;
  }

  return {
    session,
    adminRole,
    actorName: String(session.user?.name || session.user?.username || 'Administrator'),
  };
}

function buildFilteredVotersRegister(
  memoryStore: any,
  electionId: string | undefined,
  params: {
    filterScope?: string;
    filterValue?: string;
    selectedFields?: string[];
    search?: string;
  }
): VoterRegisterExportConfig {
  const allElections = Array.isArray(memoryStore.elections) ? memoryStore.elections : [];
  const targetElection = resolveTargetElection(memoryStore, electionId);
  const votersRaw = filterRecordsForElection(memoryStore.voters || [], targetElection, allElections.length);

  const scopeRaw = String(params.filterScope || 'complete').toLowerCase();
  const scope: VoterRegisterExportConfig['filterScope'] =
    scopeRaw === 'by_department' ||
    scopeRaw === 'accredited_only' ||
    scopeRaw === 'not_voted' ||
    scopeRaw === 'voted'
      ? scopeRaw
      : 'complete';
  const filterValue = String(params.filterValue || '').trim().toLowerCase();
  const search = String(params.search || '').trim().toLowerCase();

  let rows = votersRaw.map(sanitizeVoterForRegister);

  if (scope === 'by_department' && filterValue) {
    rows = rows.filter(
      (r) =>
        r.department.toLowerCase() === filterValue ||
        r.constituency.toLowerCase() === filterValue
    );
  } else if (scope === 'accredited_only') {
    rows = rows.filter((r) => r.accreditationStatus === 'Accredited');
  } else if (scope === 'not_voted') {
    rows = rows.filter((r) => !r.hasVoted);
  } else if (scope === 'voted') {
    rows = rows.filter((r) => r.hasVoted);
  }

  if (search) {
    rows = rows.filter(
      (r) =>
        r.fullName.toLowerCase().includes(search) ||
        r.voterId.toLowerCase().includes(search) ||
        r.department.toLowerCase().includes(search) ||
        r.constituency.toLowerCase().includes(search) ||
        r.email.toLowerCase().includes(search)
    );
  }

  const selectedFields = (Array.isArray(params.selectedFields) ? params.selectedFields : [])
    .map((f) => String(f).trim())
    .filter((f) => ALLOWED_VOTER_FIELDS.has(f));

  return {
    include: true,
    filterScope: scope,
    filterValue: params.filterValue,
    selectedFields:
      selectedFields.length > 0
        ? selectedFields
        : ['voterId', 'fullName', 'department', 'accreditationStatus', 'votingStatus'],
    rows,
  };
}

async function recordReportHistory(
  memoryStore: any,
  entry: {
    reportId: string;
    reportReference: string;
    electionId: string;
    electionTitle: string;
    action: string;
    fromStatus?: string | null;
    toStatus?: string | null;
    version?: number;
    actorName: string;
    actorRole: string;
    notes?: string;
  }
) {
  if (!Array.isArray(memoryStore.reportApprovalHistory)) {
    memoryStore.reportApprovalHistory = [];
  }
  const rec = {
    id: `rpthist-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    ...entry,
    timestamp: new Date().toISOString(),
  };
  memoryStore.reportApprovalHistory.unshift(rec);
  await persistToSupabase('report_approval_history', rec.id, rec).catch(() => false);
  return rec;
}

async function recordCertificateAudit(
  memoryStore: any,
  entry: {
    certificateId?: string;
    electionId?: string;
    action: string;
    category?: string;
    recipientName?: string;
    actorName: string;
    actorRole: string;
    details: string;
  }
) {
  if (!Array.isArray(memoryStore.certificateAuditLogs)) {
    memoryStore.certificateAuditLogs = [];
  }
  const rec = {
    id: `certaud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    ...entry,
    timestamp: new Date().toISOString(),
  };
  memoryStore.certificateAuditLogs.unshift(rec);
  await persistToSupabase('certificate_audit_logs', rec.id, rec).catch(() => false);
  return rec;
}

function getSafeTemplatesMap(memoryStore: any): Map<string, CertificateTemplateConfig> {
  const templates = ensureCertificateTemplatesSeeded(memoryStore);
  const map = new Map<string, CertificateTemplateConfig>();
  for (const t of templates) {
    if (t && t.id) map.set(String(t.id), t);
  }
  return map;
}

function findTemplateById(memoryStore: any, templateId?: string): CertificateTemplateConfig {
  const templates = ensureCertificateTemplatesSeeded(memoryStore);
  if (templateId) {
    const found = templates.find((t) => t.id === templateId || t.styleKey === templateId);
    if (found) return found;
  }
  return templates.find((t) => t.isDefault) || templates[0] || DEFAULT_CERTIFICATE_TEMPLATES[0];
}

export function createReportsAndCertificatesRouter(deps: ReportsAndCertificatesRouterDeps): express.Router {
  const router = express.Router();
  const { memoryStore, broadcastDataChange, ensureDatabaseHydrated } = deps;

  // =========================================================================
  // 1. OVERVIEW & ELECTION ANALYTICS
  // =========================================================================
  router.get('/reports-centre/overview', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res);
    if (!auth) return;

    ensureCertificateTemplatesSeeded(memoryStore);
    const electionId = req.query.electionId ? String(req.query.electionId) : undefined;
    const analytics = computeElectionAnalytics(memoryStore, electionId);

    const elections = Array.isArray(memoryStore.elections) ? memoryStore.elections : [];
    const reports = Array.isArray(memoryStore.electionReports) ? memoryStore.electionReports : [];
    const certificates = Array.isArray(memoryStore.issuedCertificates) ? memoryStore.issuedCertificates : [];

    const validCerts = certificates.filter((c: any) => String(c.verificationStatus).toUpperCase() === 'VALID').length;
    const revokedCerts = certificates.filter((c: any) => String(c.verificationStatus).toUpperCase() === 'REVOKED').length;

    const metrics = {
      totalElections: elections.length,
      completedElections: elections.filter((e: any) => String(e.status).toLowerCase() === 'closed').length,
      reportsGenerated: reports.length,
      reportsAwaitingApproval: reports.filter(
        (r: any) => r.status === 'DRAFT' || r.status === 'AWAITING_VERIFICATION'
      ).length,
      officialReportsIssued: reports.filter(
        (r: any) => r.status === 'OFFICIAL' || r.status === 'AMENDED'
      ).length,
      participationCertificatesGenerated: certificates.filter((c: any) => c.category === 'PARTICIPATION').length,
      winnerCertificatesGenerated: certificates.filter((c: any) => c.category === 'WINNER').length,
      certificatesAwaitingIssuance: analytics
        ? Math.max(
            0,
            analytics.positions.filter((p) => Boolean(p.winnerCandidateId) && !p.isTie).length -
              certificates.filter(
                (c: any) =>
                  c.electionId === analytics.election.id &&
                  c.category === 'WINNER' &&
                  c.verificationStatus === 'VALID'
              ).length
          )
        : 0,
      validCertificates: validCerts,
      revokedCertificates: revokedCerts,
    };

    return res.json(
      stripForbiddenSecretsDeep({
        success: true,
        adminRole: auth.adminRole,
        metrics,
        analytics,
        elections: elections.map((e: any) => ({
          id: String(e.id || e._id),
          title: String(e.title || e.electionTitle || 'Election'),
          organization: String(e.organization || ''),
          status: String(e.status || 'active'),
          votingAuthMode: String(e.votingAuthMode || 'registered_voters'),
          startDate: e.startDate || '',
          endDate: e.endDate || '',
        })),
      })
    );
  });

  // =========================================================================
  // 2. FILTERED VOTERS REGISTER (RESTRICTED TO AUTHORIZED ADMINS; NO SECRETS)
  // =========================================================================
  router.get('/reports-centre/voters-register', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res, { blockObserver: true });
    if (!auth) return;

    const electionId = req.query.electionId ? String(req.query.electionId) : undefined;
    const filterScope = req.query.scope ? String(req.query.scope) : 'complete';
    const filterValue = req.query.filterValue ? String(req.query.filterValue) : '';
    const search = req.query.search ? String(req.query.search) : '';
    const fieldsRaw = req.query.fields ? String(req.query.fields) : '';
    const selectedFields = fieldsRaw ? fieldsRaw.split(',').map((s) => s.trim()) : undefined;

    const register = buildFilteredVotersRegister(memoryStore, electionId, {
      filterScope,
      filterValue,
      selectedFields,
      search,
    });

    const departments = Array.from(
      new Set(
        (memoryStore.voters || [])
          .map((v: any) => String(v.department || v.constituency || '').trim())
          .filter(Boolean)
      )
    ).sort();

    return res.json({
      success: true,
      filterScope: register.filterScope,
      selectedFields: register.selectedFields,
      totalCount: register.rows.length,
      departments,
      voters: register.rows,
    });
  });

  // =========================================================================
  // 3. ELECTION REPORTS LIST, GENERATION, WORKFLOW & SERVER-SIDE DOWNLOADS
  // =========================================================================
  router.get('/reports-centre/reports', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res);
    if (!auth) return;

    const electionId = req.query.electionId ? String(req.query.electionId) : '';
    const statusFilter = req.query.status ? String(req.query.status).toUpperCase() : '';
    const search = req.query.search ? String(req.query.search).toLowerCase() : '';

    let reports = Array.isArray(memoryStore.electionReports) ? [...memoryStore.electionReports] : [];
    if (electionId) reports = reports.filter((r) => String(r.electionId) === electionId);
    if (statusFilter) reports = reports.filter((r) => String(r.status).toUpperCase() === statusFilter);
    if (search) {
      reports = reports.filter(
        (r) =>
          String(r.reportReference || '').toLowerCase().includes(search) ||
          String(r.electionTitle || '').toLowerCase().includes(search) ||
          String(r.organization || '').toLowerCase().includes(search)
      );
    }

    reports.sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
    const versions = Array.isArray(memoryStore.electionReportVersions) ? memoryStore.electionReportVersions : [];

    return res.json(
      stripForbiddenSecretsDeep({
        success: true,
        reports,
        versions,
      })
    );
  });

  router.post('/reports-centre/reports/generate', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res, { requireMutate: true });
    if (!auth) return;

    const {
      electionId,
      positionId,
      includeVotersRegister = false,
      voterFilterScope = 'complete',
      voterFilterValue = '',
      voterFields = ['voterId', 'fullName', 'department', 'accreditationStatus', 'votingStatus'],
      returningOfficerName = auth.actorName,
      notes = '',
      initialStatus = 'DRAFT',
    } = req.body || {};

    const analytics = computeElectionAnalytics(memoryStore, electionId);
    if (!analytics) {
      return res.status(404).json({ success: false, message: 'Target election could not be found.' });
    }

    const allowedInitial: ReportClassification =
      String(initialStatus).toUpperCase() === 'AWAITING_VERIFICATION' ? 'AWAITING_VERIFICATION' : 'DRAFT';

    if (!Array.isArray(memoryStore.electionReports)) memoryStore.electionReports = [];
    if (!Array.isArray(memoryStore.electionReportVersions)) memoryStore.electionReportVersions = [];

    const now = new Date().toISOString();
    const reportId = `rpt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const reportReference = generateReportReferenceId();

    const reportRecord = {
      id: reportId,
      reportReference,
      electionId: analytics.election.id,
      electionTitle: analytics.election.title,
      organization: analytics.election.organization,
      positionId: positionId || null,
      status: allowedInitial,
      version: 1,
      includeVotersRegister: Boolean(includeVotersRegister),
      voterFilterScope,
      voterFilterValue,
      voterFields,
      returningOfficerName: String(returningOfficerName || auth.actorName),
      notes: String(notes || ''),
      generatedByName: auth.actorName,
      generatedByRole: auth.adminRole,
      createdAt: now,
      updatedAt: now,
      approvedAt: null,
      approvedByName: null,
      approvedByRole: null,
      analyticsSnapshot: analytics,
    };

    const versionRecord = {
      id: `rptver-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      reportId,
      reportReference,
      version: 1,
      status: allowedInitial,
      createdAt: now,
      createdByName: auth.actorName,
      reason: 'Initial report generation',
      analyticsSnapshot: analytics,
    };

    memoryStore.electionReports.unshift(reportRecord);
    memoryStore.electionReportVersions.unshift(versionRecord);
    await persistToSupabase('election_reports', reportRecord.id, reportRecord).catch(() => false);
    await persistToSupabase('election_report_versions', versionRecord.id, versionRecord).catch(() => false);

    await recordReportHistory(memoryStore, {
      reportId,
      reportReference,
      electionId: analytics.election.id,
      electionTitle: analytics.election.title,
      action: 'REPORT_GENERATED',
      fromStatus: null,
      toStatus: allowedInitial,
      version: 1,
      actorName: auth.actorName,
      actorRole: auth.adminRole,
      notes: `Generated report (${allowedInitial})`,
    });

    broadcastDataChange('data_changed', { type: 'ELECTION_REPORT_GENERATED', reportId });
    return res.status(201).json(stripForbiddenSecretsDeep({ success: true, report: reportRecord }));
  });

  router.post('/reports-centre/reports/:reportId/workflow', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res, { requireMutate: true });
    if (!auth) return;

    const reportId = String(req.params.reportId || '');
    const { action, amendmentReason = '', returningOfficerName, notes } = req.body || {};
    const reports = Array.isArray(memoryStore.electionReports) ? memoryStore.electionReports : [];
    const report = reports.find((r: any) => String(r.id) === reportId || String(r.reportReference) === reportId);

    if (!report) {
      return res.status(404).json({ success: false, message: 'Election report not found.' });
    }

    const previousStatus = String(report.status || 'DRAFT');
    const act = String(action || '').toUpperCase();
    const now = new Date().toISOString();

    let nextStatus: ReportClassification = previousStatus as ReportClassification;
    if (act === 'SUBMIT_FOR_VERIFICATION') {
      nextStatus = 'AWAITING_VERIFICATION';
    } else if (act === 'APPROVE') {
      nextStatus = 'APPROVED';
      report.approvedAt = now;
      report.approvedByName = auth.actorName;
      report.approvedByRole = auth.adminRole;
    } else if (act === 'ISSUE_OFFICIAL') {
      if (previousStatus !== 'APPROVED' && previousStatus !== 'OFFICIAL' && previousStatus !== 'AMENDED') {
        return res.status(400).json({
          success: false,
          message: 'Report must be verified and APPROVED before it can be issued as OFFICIAL.',
        });
      }
      nextStatus = 'OFFICIAL';
      report.officialIssuedAt = now;
      report.officialIssuedByName = auth.actorName;
    } else if (act === 'AMEND') {
      if (!String(amendmentReason || '').trim()) {
        return res.status(400).json({
          success: false,
          message: 'An amendment reason is required when issuing an amended report version.',
        });
      }
      nextStatus = 'AMENDED';
      report.version = Number(report.version || 1) + 1;
      report.amendmentReason = String(amendmentReason).trim();
      report.amendedAt = now;
      report.amendedByName = auth.actorName;

      // Refresh snapshot on amendment
      const freshAnalytics = computeElectionAnalytics(memoryStore, report.electionId);
      if (freshAnalytics) {
        report.analyticsSnapshot = freshAnalytics;
      }

      if (!Array.isArray(memoryStore.electionReportVersions)) memoryStore.electionReportVersions = [];
      const versionRec = {
        id: `rptver-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        reportId: report.id,
        reportReference: report.reportReference,
        version: report.version,
        status: 'AMENDED',
        createdAt: now,
        createdByName: auth.actorName,
        reason: report.amendmentReason,
        analyticsSnapshot: report.analyticsSnapshot,
      };
      memoryStore.electionReportVersions.unshift(versionRec);
      await persistToSupabase('election_report_versions', versionRec.id, versionRec).catch(() => false);
    } else {
      return res.status(400).json({ success: false, message: 'Unsupported workflow action.' });
    }

    if (returningOfficerName !== undefined) report.returningOfficerName = String(returningOfficerName);
    if (notes !== undefined) report.notes = String(notes);
    report.status = nextStatus;
    report.updatedAt = now;

    await persistToSupabase('election_reports', report.id, report).catch(() => false);
    await recordReportHistory(memoryStore, {
      reportId: report.id,
      reportReference: report.reportReference,
      electionId: report.electionId,
      electionTitle: report.electionTitle,
      action: `REPORT_${act}`,
      fromStatus: previousStatus,
      toStatus: nextStatus,
      version: report.version,
      actorName: auth.actorName,
      actorRole: auth.adminRole,
      notes: act === 'AMEND' ? report.amendmentReason : `Transitioned to ${nextStatus}`,
    });

    broadcastDataChange('data_changed', { type: 'ELECTION_REPORT_UPDATED', reportId: report.id });
    return res.json(stripForbiddenSecretsDeep({ success: true, report }));
  });

  router.get('/reports-centre/reports/:reportId/download', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res);
    if (!auth) return;

    const reportId = String(req.params.reportId || '');
    const format = String(req.query.format || 'pdf').toLowerCase();
    const positionIdFilter = req.query.positionId ? String(req.query.positionId) : null;
    const includeAppendices = req.query.includeAppendices !== '0';
    const includeVotersRegisterParam = req.query.includeVoters === '1';

    const reports = Array.isArray(memoryStore.electionReports) ? memoryStore.electionReports : [];
    const report = reports.find((r: any) => String(r.id) === reportId || String(r.reportReference) === reportId);
    if (!report) {
      return res.status(404).json({ success: false, message: 'Report record not found.' });
    }

    // Recompute live analytics for draft/awaiting or use verified snapshot for official/approved/amended
    const analytics =
      report.status === 'OFFICIAL' || report.status === 'AMENDED'
        ? report.analyticsSnapshot || computeElectionAnalytics(memoryStore, report.electionId)
        : computeElectionAnalytics(memoryStore, report.electionId) || report.analyticsSnapshot;

    if (!analytics) {
      return res.status(404).json({ success: false, message: 'Associated election data unavailable.' });
    }

    // Observers may NOT download private voter lists
    const includeVoters =
      auth.adminRole !== 'observer' && (includeVotersRegisterParam || Boolean(report.includeVotersRegister));

    const voterRegister = includeVoters
      ? buildFilteredVotersRegister(memoryStore, report.electionId, {
          filterScope: req.query.voterScope ? String(req.query.voterScope) : report.voterFilterScope,
          filterValue: req.query.voterFilterValue ? String(req.query.voterFilterValue) : report.voterFilterValue,
          selectedFields: req.query.voterFields
            ? String(req.query.voterFields).split(',')
            : report.voterFields,
        })
      : undefined;

    const fileBase = buildSafeReportFileSlug(analytics.election.title, analytics.election.startDate);
    const suffix = positionIdFilter ? `_${positionIdFilter.slice(0, 8)}` : '';

    await recordReportHistory(memoryStore, {
      reportId: report.id,
      reportReference: report.reportReference,
      electionId: report.electionId,
      electionTitle: report.electionTitle,
      action: `REPORT_DOWNLOADED_${format.toUpperCase()}`,
      fromStatus: report.status,
      toStatus: report.status,
      version: report.version,
      actorName: auth.actorName,
      actorRole: auth.adminRole,
      notes: `Downloaded ${format.toUpperCase()}${positionIdFilter ? ` (Position ${positionIdFilter})` : ' (Full Election)'}`,
    });

    if (format === 'docx') {
      const buffer = await generateElectionReportDocxBuffer({
        reportRecord: report,
        analytics,
        positionIdFilter,
        includeAppendices,
        voterRegister,
      });
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${fileBase}${suffix}.docx"`);
      return res.send(buffer);
    }

    const buffer = await generateElectionReportPdfBuffer({
      reportRecord: report,
      analytics,
      positionIdFilter,
      includeAppendices,
      voterRegister,
      verifyBaseUrl: resolveVerifyBaseUrl(req),
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileBase}${suffix}.pdf"`);
    return res.send(buffer);
  });

  // =========================================================================
  // 4. CERTIFICATE DESIGN TEMPLATES MANAGEMENT
  // =========================================================================
  router.get('/reports-centre/templates', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res);
    if (!auth) return;

    const templates = ensureCertificateTemplatesSeeded(memoryStore);
    return res.json({ success: true, templates });
  });

  router.put('/reports-centre/templates/:templateId', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res, { requireMutate: true });
    if (!auth) return;

    const templates = ensureCertificateTemplatesSeeded(memoryStore);
    const targetId = String(req.params.templateId || '');
    const idx = templates.findIndex((t) => t.id === targetId || t.styleKey === targetId);
    if (idx < 0) {
      return res.status(404).json({ success: false, message: 'Certificate template not found.' });
    }

    const existing = templates[idx];
    const body = req.body || {};
    const nextOrient: CertificateOrientation = body.orientation === 'portrait' ? 'portrait' : 'landscape';

    const updated: CertificateTemplateConfig = {
      ...existing,
      name: body.name !== undefined ? String(body.name).slice(0, 80) : existing.name,
      description: body.description !== undefined ? String(body.description).slice(0, 260) : existing.description,
      accentColor: body.accentColor !== undefined ? String(body.accentColor).slice(0, 20) : existing.accentColor,
      secondaryColor: body.secondaryColor !== undefined ? String(body.secondaryColor).slice(0, 20) : existing.secondaryColor,
      orientation: body.orientation !== undefined ? nextOrient : existing.orientation,
      headingParticipation:
        body.headingParticipation !== undefined ? String(body.headingParticipation).slice(0, 120) : existing.headingParticipation,
      headingWinner: body.headingWinner !== undefined ? String(body.headingWinner).slice(0, 120) : existing.headingWinner,
      subheadingText: body.subheadingText !== undefined ? String(body.subheadingText).slice(0, 160) : existing.subheadingText,
      bodyTextParticipation:
        body.bodyTextParticipation !== undefined ? String(body.bodyTextParticipation).slice(0, 500) : existing.bodyTextParticipation,
      bodyTextWinner: body.bodyTextWinner !== undefined ? String(body.bodyTextWinner).slice(0, 500) : existing.bodyTextWinner,
      footerNote: body.footerNote !== undefined ? String(body.footerNote).slice(0, 220) : existing.footerNote,
      signatory1Name: body.signatory1Name !== undefined ? String(body.signatory1Name).slice(0, 100) : existing.signatory1Name,
      signatory1Title: body.signatory1Title !== undefined ? String(body.signatory1Title).slice(0, 100) : existing.signatory1Title,
      signatory2Name: body.signatory2Name !== undefined ? String(body.signatory2Name).slice(0, 100) : existing.signatory2Name,
      signatory2Title: body.signatory2Title !== undefined ? String(body.signatory2Title).slice(0, 100) : existing.signatory2Title,
      organizationLogoUrl:
        body.organizationLogoUrl !== undefined ? String(body.organizationLogoUrl) : existing.organizationLogoUrl,
      signature1Url: body.signature1Url !== undefined ? String(body.signature1Url) : existing.signature1Url,
      signature2Url: body.signature2Url !== undefined ? String(body.signature2Url) : existing.signature2Url,
      officialSealUrl: body.officialSealUrl !== undefined ? String(body.officialSealUrl) : existing.officialSealUrl,
      showVoteTotalsOnWinner:
        body.showVoteTotalsOnWinner !== undefined ? Boolean(body.showVoteTotalsOnWinner) : existing.showVoteTotalsOnWinner,
      showCandidatePhotoOnWinner:
        body.showCandidatePhotoOnWinner !== undefined
          ? Boolean(body.showCandidatePhotoOnWinner)
          : existing.showCandidatePhotoOnWinner,
      isDefault: body.isDefault !== undefined ? Boolean(body.isDefault) : existing.isDefault,
      updatedAt: new Date().toISOString(),
      updatedBy: auth.actorName,
    };

    if (updated.isDefault) {
      for (const tpl of templates) tpl.isDefault = false;
      updated.isDefault = true;
    }

    templates[idx] = updated;
    await persistToSupabase('certificate_templates', updated.id, updated).catch(() => false);
    broadcastDataChange('data_changed', { type: 'CERTIFICATE_TEMPLATE_UPDATED', templateId: updated.id });

    return res.json({ success: true, template: updated });
  });

  // =========================================================================
  // 5. CERTIFICATES REGISTRY, SINGLE ISSUANCE, BULK GENERATION & REVOCATION
  // =========================================================================
  router.get('/reports-centre/certificates', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res);
    if (!auth) return;

    const electionId = req.query.electionId ? String(req.query.electionId) : '';
    const category = req.query.category ? String(req.query.category).toUpperCase() : '';
    const status = req.query.status ? String(req.query.status).toUpperCase() : '';
    const search = req.query.search ? String(req.query.search).toLowerCase() : '';

    let list = Array.isArray(memoryStore.issuedCertificates) ? [...memoryStore.issuedCertificates] : [];
    if (electionId) list = list.filter((c: any) => String(c.electionId) === electionId);
    if (category) list = list.filter((c: any) => String(c.category).toUpperCase() === category);
    if (status) list = list.filter((c: any) => String(c.verificationStatus).toUpperCase() === status);
    if (search) {
      list = list.filter(
        (c: any) =>
          String(c.certificateId || '').toLowerCase().includes(search) ||
          String(c.recipientName || '').toLowerCase().includes(search) ||
          String(c.positionTitle || '').toLowerCase().includes(search) ||
          String(c.electionTitle || '').toLowerCase().includes(search) ||
          String(c.organization || '').toLowerCase().includes(search)
      );
    }

    list.sort((a: any, b: any) => String(b.issueDate || '').localeCompare(String(a.issueDate || '')));
    return res.json(stripForbiddenSecretsDeep({ success: true, certificates: list }));
  });

  router.post('/reports-centre/certificates/issue', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res, { requireMutate: true });
    if (!auth) return;

    const {
      electionId,
      category: rawCategory = 'PARTICIPATION',
      recipientId,
      recipientName: bodyRecipientName,
      positionId,
      candidateId,
      templateId,
      orientation,
      customDescription,
      signatory1Name,
      signatory1Title,
      signatory2Name,
      signatory2Title,
      showVoteTotalsOnWinner,
      regenerate = false,
      regenerateReason = 'Authorized certificate replacement',
    } = req.body || {};

    const category: CertificateCategory =
      String(rawCategory).toUpperCase() === 'WINNER' ? 'WINNER' : 'PARTICIPATION';

    const analytics = computeElectionAnalytics(memoryStore, electionId);
    if (!analytics) {
      return res.status(404).json({ success: false, message: 'Election not found.' });
    }

    if (!Array.isArray(memoryStore.issuedCertificates)) memoryStore.issuedCertificates = [];

    const template = findTemplateById(memoryStore, templateId);
    let recipientKey = String(recipientId || '').trim();
    let recipientName = String(bodyRecipientName || '').trim();
    let resolvedPositionId: string | null = null;
    let resolvedPositionTitle: string | null = null;
    let candidatePhotoUrl = '';
    let votesCount: number | undefined;
    let votePercentage: number | undefined;

    if (category === 'WINNER') {
      // STRICT GUARD: Block Winner Certificates until election results report is APPROVED / OFFICIAL
      if (!analytics.hasApprovedResultsReport) {
        return res.status(409).json({
          success: false,
          code: 'RESULTS_NOT_APPROVED',
          message:
            'Winner Certificates cannot be issued until an Election Report for this election is verified and officially APPROVED.',
        });
      }

      const pos = analytics.positions.find(
        (p) =>
          (positionId && p.positionId === String(positionId)) ||
          (candidateId && p.candidates.some((c) => c.candidateId === String(candidateId)))
      );
      if (!pos) {
        return res.status(404).json({ success: false, message: 'Target position or candidate not found.' });
      }
      if (pos.isTie) {
        return res.status(409).json({
          success: false,
          code: 'POSITION_TIED',
          message: `Cannot issue Winner Certificate for "${pos.positionTitle}": position result is tied (${pos.tiedCandidateNames.join(' & ')}).`,
        });
      }
      const winner = candidateId
        ? pos.candidates.find((c) => c.candidateId === String(candidateId) && c.isWinner)
        : pos.candidates.find((c) => c.isWinner);

      if (!winner) {
        return res.status(409).json({
          success: false,
          message: `Candidate is not the certified winner for "${pos.positionTitle}".`,
        });
      }

      recipientKey = `winner:${pos.positionId}:${winner.candidateId}`;
      recipientName = winner.fullName;
      resolvedPositionId = pos.positionId;
      resolvedPositionTitle = pos.positionTitle;
      candidatePhotoUrl = winner.photoUrl || '';
      votesCount = winner.votesCount;
      votePercentage = winner.percentageOfValidVotes;
    } else {
      if (!recipientName && recipientId) {
        const voter = (memoryStore.voters || []).find(
          (v: any) => String(v.id) === String(recipientId) || String(v.voterId) === String(recipientId)
        );
        if (voter) {
          recipientName = String(voter.name || voter.fullName || '');
          recipientKey = `voter:${String(voter.id || voter.voterId)}`;
        }
      }
      if (!recipientName) {
        return res.status(400).json({ success: false, message: 'Recipient full name is required.' });
      }
      if (!recipientKey) {
        recipientKey = `participant:${recipientName.toLowerCase().replace(/\s+/g, '_')}`;
      }
    }

    // Duplicate prevention check
    const existingValid = memoryStore.issuedCertificates.find(
      (c: any) =>
        c.electionId === analytics.election.id &&
        c.category === category &&
        c.recipientKey === recipientKey &&
        c.verificationStatus === 'VALID'
    );

    if (existingValid && !regenerate) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_CERTIFICATE',
        existingCertificateId: existingValid.certificateId,
        message: `An active ${category} certificate (${existingValid.certificateId}) has already been issued to "${recipientName}". Authorize regeneration if a replacement is needed.`,
      });
    }

    const now = new Date().toISOString();
    const certificateId = generateUniqueCertificateId(memoryStore.issuedCertificates, category);

    let versionNumber = 1;
    let replacesCertificateId: string | null = null;
    if (existingValid && regenerate) {
      versionNumber = Number(existingValid.versionNumber || 1) + 1;
      replacesCertificateId = existingValid.certificateId;
      existingValid.verificationStatus = 'REVOKED';
      existingValid.revokedAt = now;
      existingValid.revokedByName = auth.actorName;
      existingValid.revocationReason = `Superseded by authorized replacement ${certificateId} (${String(regenerateReason || 'Reissue')})`;
      existingValid.replacedByCertificateId = certificateId;
      await persistToSupabase('issued_certificates', existingValid.id, existingValid).catch(() => false);
    }

    const certRecord = {
      id: certificateId,
      certificateId,
      category,
      electionId: analytics.election.id,
      electionTitle: analytics.election.title,
      organization: analytics.election.organization,
      electionDate: analytics.election.endDate || analytics.election.startDate || now,
      recipientKey,
      recipientId: recipientId || candidateId || null,
      recipientName,
      positionId: resolvedPositionId,
      positionTitle: resolvedPositionTitle,
      candidatePhotoUrl,
      votesCount:
        showVoteTotalsOnWinner !== undefined
          ? showVoteTotalsOnWinner
            ? votesCount
            : undefined
          : template.showVoteTotalsOnWinner
          ? votesCount
          : undefined,
      votePercentage,
      templateId: template.id,
      orientation: orientation === 'portrait' ? 'portrait' : orientation === 'landscape' ? 'landscape' : template.orientation,
      description:
        String(customDescription || '').trim() ||
        (category === 'WINNER' ? template.bodyTextWinner : template.bodyTextParticipation),
      signatory1Name: String(signatory1Name || template.signatory1Name),
      signatory1Title: String(signatory1Title || template.signatory1Title),
      signatory2Name: String(signatory2Name || template.signatory2Name),
      signatory2Title: String(signatory2Title || template.signatory2Title),
      organizationLogoUrl: template.organizationLogoUrl || analytics.election.logoUrl || '',
      signature1Url: template.signature1Url || '',
      signature2Url: template.signature2Url || '',
      officialSealUrl: template.officialSealUrl || '',
      issueDate: now,
      issuedByName: auth.actorName,
      issuedByRole: auth.adminRole,
      verificationStatus: 'VALID' as const,
      versionNumber,
      replacesCertificateId,
      reprintCount: 0,
      qrVerificationUrl: `${resolveVerifyBaseUrl(req)}/?verify-cert=${encodeURIComponent(certificateId)}`,
    };

    memoryStore.issuedCertificates.unshift(certRecord);
    await persistToSupabase('issued_certificates', certRecord.id, certRecord).catch(() => false);

    await recordCertificateAudit(memoryStore, {
      certificateId,
      electionId: analytics.election.id,
      action: regenerate ? 'CERTIFICATE_REGENERATED' : 'CERTIFICATE_ISSUED',
      category,
      recipientName,
      actorName: auth.actorName,
      actorRole: auth.adminRole,
      details: regenerate
        ? `Regenerated ${category} certificate ${certificateId} (v${versionNumber}) replacing ${replacesCertificateId} for ${recipientName}.`
        : `Issued ${category} certificate ${certificateId} to ${recipientName}${resolvedPositionTitle ? ` (${resolvedPositionTitle})` : ''}.`,
    });

    broadcastDataChange('data_changed', { type: 'CERTIFICATE_ISSUED', certificateId });
    return res.status(201).json(stripForbiddenSecretsDeep({ success: true, certificate: certRecord }));
  });

  router.post('/reports-centre/certificates/bulk-generate', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res, { requireMutate: true });
    if (!auth) return;

    const {
      electionId,
      category: rawCategory = 'PARTICIPATION',
      participationFilter = 'voted_only', // all_eligible | voted_only | selected_ids | by_department
      departmentFilter = '',
      selectedVoterIds = [],
      templateId,
      orientation,
    } = req.body || {};

    const category: CertificateCategory =
      String(rawCategory).toUpperCase() === 'WINNER' ? 'WINNER' : 'PARTICIPATION';

    const analytics = computeElectionAnalytics(memoryStore, electionId);
    if (!analytics) {
      return res.status(404).json({ success: false, message: 'Target election not found.' });
    }

    if (category === 'WINNER' && !analytics.hasApprovedResultsReport) {
      return res.status(409).json({
        success: false,
        code: 'RESULTS_NOT_APPROVED',
        message:
          'Bulk Winner Certificates cannot be generated until an Election Report for this election is verified and APPROVED.',
      });
    }

    if (!Array.isArray(memoryStore.issuedCertificates)) memoryStore.issuedCertificates = [];
    const template = findTemplateById(memoryStore, templateId);
    const now = new Date().toISOString();
    const baseVerifyUrl = resolveVerifyBaseUrl(req);

    const created: any[] = [];
    const skippedDuplicates: Array<{ name: string; existingCertificateId: string }> = [];
    const ineligibleSkipped: Array<{ name: string; reason: string }> = [];
    const errors: Array<{ name: string; error: string }> = [];

    if (category === 'WINNER') {
      for (const pos of analytics.positions) {
        if (pos.isTie) {
          ineligibleSkipped.push({
            name: pos.positionTitle,
            reason: `Tied result between ${pos.tiedCandidateNames.join(' & ')}`,
          });
          continue;
        }
        const winner = pos.candidates.find((c) => c.isWinner);
        if (!winner) {
          ineligibleSkipped.push({ name: pos.positionTitle, reason: 'No declared winner / zero votes' });
          continue;
        }
        const recipientKey = `winner:${pos.positionId}:${winner.candidateId}`;
        const dup = memoryStore.issuedCertificates.find(
          (c: any) =>
            c.electionId === analytics.election.id &&
            c.category === 'WINNER' &&
            c.recipientKey === recipientKey &&
            c.verificationStatus === 'VALID'
        );
        if (dup) {
          skippedDuplicates.push({ name: `${winner.fullName} (${pos.positionTitle})`, existingCertificateId: dup.certificateId });
          continue;
        }

        const certificateId = generateUniqueCertificateId(memoryStore.issuedCertificates, 'WINNER');
        const cert = {
          id: certificateId,
          certificateId,
          category: 'WINNER' as const,
          electionId: analytics.election.id,
          electionTitle: analytics.election.title,
          organization: analytics.election.organization,
          electionDate: analytics.election.endDate || analytics.election.startDate || now,
          recipientKey,
          recipientId: winner.candidateId,
          recipientName: winner.fullName,
          positionId: pos.positionId,
          positionTitle: pos.positionTitle,
          candidatePhotoUrl: winner.photoUrl || '',
          votesCount: template.showVoteTotalsOnWinner ? winner.votesCount : undefined,
          votePercentage: winner.percentageOfValidVotes,
          templateId: template.id,
          orientation: orientation === 'portrait' ? 'portrait' : orientation === 'landscape' ? 'landscape' : template.orientation,
          description: template.bodyTextWinner,
          signatory1Name: template.signatory1Name,
          signatory1Title: template.signatory1Title,
          signatory2Name: template.signatory2Name,
          signatory2Title: template.signatory2Title,
          organizationLogoUrl: template.organizationLogoUrl || analytics.election.logoUrl || '',
          signature1Url: template.signature1Url || '',
          signature2Url: template.signature2Url || '',
          officialSealUrl: template.officialSealUrl || '',
          issueDate: now,
          issuedByName: auth.actorName,
          issuedByRole: auth.adminRole,
          verificationStatus: 'VALID' as const,
          versionNumber: 1,
          replacesCertificateId: null,
          reprintCount: 0,
          qrVerificationUrl: `${baseVerifyUrl}/?verify-cert=${encodeURIComponent(certificateId)}`,
        };
        memoryStore.issuedCertificates.unshift(cert);
        await persistToSupabase('issued_certificates', cert.id, cert).catch(() => false);
        created.push(cert);
      }
    } else {
      const allElections = Array.isArray(memoryStore.elections) ? memoryStore.elections : [];
      const targetElection = resolveTargetElection(memoryStore, electionId);
      const voters = filterRecordsForElection(memoryStore.voters || [], targetElection, allElections.length).map(
        sanitizeVoterForRegister
      );

      let candidatesList = voters;
      if (participationFilter === 'selected_ids') {
        const wanted = new Set((Array.isArray(selectedVoterIds) ? selectedVoterIds : []).map(String));
        candidatesList = voters.filter((v) => wanted.has(v.id) || wanted.has(v.voterId));
      } else if (participationFilter === 'by_department') {
        const dept = String(departmentFilter || '').trim().toLowerCase();
        candidatesList = voters.filter(
          (v) => v.department.toLowerCase() === dept || v.constituency.toLowerCase() === dept
        );
      }

      // If scratch card election with delegate allocations and no traditional voters, include verified delegates who received allocations
      if (candidatesList.length === 0 && analytics.election.isScratchCardElection) {
        const allocs = (memoryStore.delegateScratchCardAllocations || []).filter(
          (a: any) => a && a.electionId === analytics.election.id && a.delegateName
        );
        candidatesList = allocs.map((a: any) => ({
          id: String(a.id),
          voterId: String(a.id),
          fullName: String(a.delegateName),
          phone: String(a.phone || ''),
          email: '',
          department: 'Scratch Card Delegate',
          constituency: 'Delegate Pool',
          pollingUnit: 'Scratch Card Portal',
          gender: '',
          accreditationStatus: 'Accredited' as const,
          votingStatus: 'Voted' as const,
          hasVoted: true,
          registrationDate: String(a.createdAt || now),
          votedAt: a.createdAt || null,
          credentialStatus: 'active',
        }));
      }

      for (const v of candidatesList) {
        if (v.accreditationStatus === 'Disabled') {
          ineligibleSkipped.push({ name: v.fullName, reason: 'Disabled voter account' });
          continue;
        }
        if (participationFilter === 'voted_only' && !v.hasVoted) {
          ineligibleSkipped.push({ name: v.fullName, reason: 'Did not submit a ballot' });
          continue;
        }

        const recipientKey = `voter:${v.id || v.voterId}`;
        const dup = memoryStore.issuedCertificates.find(
          (c: any) =>
            c.electionId === analytics.election.id &&
            c.category === 'PARTICIPATION' &&
            c.recipientKey === recipientKey &&
            c.verificationStatus === 'VALID'
        );
        if (dup) {
          skippedDuplicates.push({ name: v.fullName, existingCertificateId: dup.certificateId });
          continue;
        }

        const certificateId = generateUniqueCertificateId(memoryStore.issuedCertificates, 'PARTICIPATION');
        const cert = {
          id: certificateId,
          certificateId,
          category: 'PARTICIPATION' as const,
          electionId: analytics.election.id,
          electionTitle: analytics.election.title,
          organization: analytics.election.organization,
          electionDate: analytics.election.endDate || analytics.election.startDate || now,
          recipientKey,
          recipientId: v.voterId || v.id,
          recipientName: v.fullName,
          positionId: null,
          positionTitle: null,
          candidatePhotoUrl: '',
          templateId: template.id,
          orientation: orientation === 'portrait' ? 'portrait' : orientation === 'landscape' ? 'landscape' : template.orientation,
          description: template.bodyTextParticipation,
          signatory1Name: template.signatory1Name,
          signatory1Title: template.signatory1Title,
          signatory2Name: template.signatory2Name,
          signatory2Title: template.signatory2Title,
          organizationLogoUrl: template.organizationLogoUrl || analytics.election.logoUrl || '',
          signature1Url: template.signature1Url || '',
          signature2Url: template.signature2Url || '',
          officialSealUrl: template.officialSealUrl || '',
          issueDate: now,
          issuedByName: auth.actorName,
          issuedByRole: auth.adminRole,
          verificationStatus: 'VALID' as const,
          versionNumber: 1,
          replacesCertificateId: null,
          reprintCount: 0,
          qrVerificationUrl: `${baseVerifyUrl}/?verify-cert=${encodeURIComponent(certificateId)}`,
        };
        memoryStore.issuedCertificates.unshift(cert);
        await persistToSupabase('issued_certificates', cert.id, cert).catch(() => false);
        created.push(cert);
      }
    }

    await recordCertificateAudit(memoryStore, {
      electionId: analytics.election.id,
      action: 'BULK_CERTIFICATES_GENERATED',
      category,
      actorName: auth.actorName,
      actorRole: auth.adminRole,
      details: `Bulk generated ${created.length} ${category} certificates (skipped ${skippedDuplicates.length} duplicates, ${ineligibleSkipped.length} ineligible).`,
    });

    broadcastDataChange('data_changed', { type: 'BULK_CERTIFICATES_GENERATED', count: created.length });
    return res.json(
      stripForbiddenSecretsDeep({
        success: true,
        issuedCount: created.length,
        skippedDuplicatesCount: skippedDuplicates.length,
        ineligibleSkippedCount: ineligibleSkipped.length,
        skippedDuplicates,
        ineligibleSkipped,
        errors,
        certificates: created,
      })
    );
  });

  router.post('/reports-centre/certificates/:certificateId/revoke', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res, { requireMutate: true });
    if (!auth) return;

    const certId = String(req.params.certificateId || '');
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      return res.status(400).json({ success: false, message: 'A formal revocation reason is required.' });
    }

    const list = Array.isArray(memoryStore.issuedCertificates) ? memoryStore.issuedCertificates : [];
    const cert = list.find((c: any) => String(c.certificateId).toUpperCase() === certId.toUpperCase());
    if (!cert) {
      return res.status(404).json({ success: false, message: 'Certificate record not found.' });
    }

    cert.verificationStatus = 'REVOKED';
    cert.revokedAt = new Date().toISOString();
    cert.revokedByName = auth.actorName;
    cert.revocationReason = reason;

    await persistToSupabase('issued_certificates', cert.id, cert).catch(() => false);
    await recordCertificateAudit(memoryStore, {
      certificateId: cert.certificateId,
      electionId: cert.electionId,
      action: 'CERTIFICATE_REVOKED',
      category: cert.category,
      recipientName: cert.recipientName,
      actorName: auth.actorName,
      actorRole: auth.adminRole,
      details: `Revoked certificate ${cert.certificateId} for ${cert.recipientName}. Reason: ${reason}`,
    });

    broadcastDataChange('data_changed', { type: 'CERTIFICATE_REVOKED', certificateId: cert.certificateId });
    return res.json(stripForbiddenSecretsDeep({ success: true, certificate: cert }));
  });

  router.get('/reports-centre/certificates/:certificateId/download', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res);
    if (!auth) return;

    const certId = String(req.params.certificateId || '');
    const list = Array.isArray(memoryStore.issuedCertificates) ? memoryStore.issuedCertificates : [];
    const cert = list.find((c: any) => String(c.certificateId).toUpperCase() === certId.toUpperCase());
    if (!cert) {
      return res.status(404).json({ success: false, message: 'Certificate record not found.' });
    }

    const template = findTemplateById(memoryStore, cert.templateId);
    const pdfBuf = await generateCertificatePdfBuffer(cert, template, resolveVerifyBaseUrl(req));

    cert.reprintCount = Number(cert.reprintCount || 0) + 1;
    await persistToSupabase('issued_certificates', cert.id, cert).catch(() => false);
    await recordCertificateAudit(memoryStore, {
      certificateId: cert.certificateId,
      electionId: cert.electionId,
      action: 'CERTIFICATE_DOWNLOADED_PDF',
      category: cert.category,
      recipientName: cert.recipientName,
      actorName: auth.actorName,
      actorRole: auth.adminRole,
      details: `Downloaded PDF for certificate ${cert.certificateId} (${cert.recipientName}).`,
    });

    const filename = `${buildSafeCertificateFileSlug(cert.category, cert.recipientName)}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(pdfBuf);
  });

  router.post('/reports-centre/certificates/bulk-download', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res);
    if (!auth) return;

    const format = String(req.body?.format || 'pdf').toLowerCase();
    const certificateIds = Array.isArray(req.body?.certificateIds)
      ? req.body.certificateIds.map((id: any) => String(id).toUpperCase())
      : [];

    const allCerts = Array.isArray(memoryStore.issuedCertificates) ? memoryStore.issuedCertificates : [];
    const selected =
      certificateIds.length > 0
        ? allCerts.filter((c: any) => certificateIds.includes(String(c.certificateId).toUpperCase()))
        : allCerts.filter((c: any) => c.verificationStatus === 'VALID').slice(0, 100);

    if (selected.length === 0) {
      return res.status(400).json({ success: false, message: 'No certificates selected for bulk export.' });
    }

    const templatesMap = getSafeTemplatesMap(memoryStore);
    const verifyBaseUrl = resolveVerifyBaseUrl(req);

    await recordCertificateAudit(memoryStore, {
      action: `BULK_CERTIFICATES_DOWNLOADED_${format.toUpperCase()}`,
      actorName: auth.actorName,
      actorRole: auth.adminRole,
      details: `Exported ${selected.length} certificate(s) as bulk ${format.toUpperCase()}.`,
    });

    if (format === 'zip') {
      const zipBuf = await generateBulkCertificatesZipBuffer(selected, templatesMap, verifyBaseUrl);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="GVOX_Certificates_Archive.zip"');
      return res.send(zipBuf);
    }

    const pdfBuf = await generateBulkCertificatesPdfBuffer(selected, templatesMap, verifyBaseUrl);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="GVOX_Bulk_Certificates.pdf"');
    return res.send(pdfBuf);
  });

  // =========================================================================
  // 6. REPORT & CERTIFICATE HISTORY / AUDIT TRAIL
  // =========================================================================
  router.get('/reports-centre/history', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const auth = requireAdminAuth(deps, req, res);
    if (!auth) return;

    return res.json(
      stripForbiddenSecretsDeep({
        success: true,
        reportApprovalHistory: Array.isArray(memoryStore.reportApprovalHistory)
          ? memoryStore.reportApprovalHistory
          : [],
        certificateAuditLogs: Array.isArray(memoryStore.certificateAuditLogs)
          ? memoryStore.certificateAuditLogs
          : [],
        certificateVerificationLogs: Array.isArray(memoryStore.certificateVerificationLogs)
          ? memoryStore.certificateVerificationLogs
          : [],
      })
    );
  });

  // =========================================================================
  // 7. PUBLIC READ-ONLY QR CERTIFICATE VERIFICATION ENDPOINT
  // =========================================================================
  router.get('/public/verify-certificate/:certificateId', async (req, res) => {
    await ensureDatabaseHydrated().catch(() => false);
    const certId = String(req.params.certificateId || '').trim().toUpperCase();
    if (!certId) {
      return res.status(400).json({ success: false, message: 'Certificate ID is required.' });
    }

    const list = Array.isArray(memoryStore.issuedCertificates) ? memoryStore.issuedCertificates : [];
    const cert = list.find((c: any) => String(c.certificateId || '').toUpperCase() === certId);

    if (!Array.isArray(memoryStore.certificateVerificationLogs)) {
      memoryStore.certificateVerificationLogs = [];
    }

    const verificationResult = !cert
      ? 'NOT_FOUND'
      : String(cert.verificationStatus).toUpperCase() === 'REVOKED'
      ? 'REVOKED'
      : 'VALID';

    const verifyLog = {
      id: `vfy-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      certificateId: certId,
      result: verificationResult,
      ipAddress: getClientIp(req),
      timestamp: new Date().toISOString(),
    };
    memoryStore.certificateVerificationLogs.unshift(verifyLog);
    if (memoryStore.certificateVerificationLogs.length > 500) {
      memoryStore.certificateVerificationLogs = memoryStore.certificateVerificationLogs.slice(0, 500);
    }
    await persistToSupabase('certificate_verification_logs', verifyLog.id, verifyLog).catch(() => false);

    if (!cert) {
      return res.status(404).json({
        success: false,
        valid: false,
        verificationStatus: 'NOT_FOUND',
        message: 'No official G-VOX certificate matches this Certificate ID.',
      });
    }

    // Strictly return ONLY safe verification metadata — NEVER expose voter PII, PINs, codes, or ballots
    return res.json({
      success: true,
      valid: verificationResult === 'VALID',
      verificationStatus: verificationResult,
      certificate: {
        certificateId: cert.certificateId,
        category: cert.category,
        recipientName: cert.recipientName,
        organization: cert.organization,
        electionTitle: cert.electionTitle,
        positionTitle: cert.category === 'WINNER' ? cert.positionTitle || null : null,
        issueDate: cert.issueDate,
        electionDate: cert.electionDate,
        verificationStatus: cert.verificationStatus,
        versionNumber: cert.versionNumber || 1,
        revocationReason: verificationResult === 'REVOKED' ? cert.revocationReason || 'Revoked by Electoral Authority' : null,
        revokedAt: verificationResult === 'REVOKED' ? cert.revokedAt || null : null,
      },
    });
  });

  return router;
}
