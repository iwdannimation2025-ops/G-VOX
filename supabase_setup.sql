-- G-VOX one-time Supabase setup: database schema.
-- Paste this whole file into Supabase Dashboard -> SQL Editor -> New query -> Run.

-- G-VOX Digital Voting Platform — Supabase PostgreSQL Schema
-- Run this script once in your Supabase Dashboard -> SQL Editor.
-- All tables store normalized electoral records in JSONB keyed by string ID,
-- protected by Row Level Security (server-side Service Role access only).

CREATE TABLE IF NOT EXISTS public.elections (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.admins (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.staff (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.positions (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.candidates (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.voters (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.votes (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.checkouts (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.hero_banners (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.banner_media (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.candidate_deliveries (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.voter_photo_records (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.system_meta (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.system_events (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- COMMUNITY DELEGATE SELF-REGISTRATION TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.registration_settings (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.electoral_team_leads (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.team_lead_access_codes (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.delegate_submissions (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.community_delegates (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.delegate_registration_codes (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sms_dispatch_batches (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sms_delivery_logs (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.registration_audit_logs (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Lookup Indexes for High-Speed Filtering
CREATE INDEX IF NOT EXISTS idx_voters_voter_id ON public.voters ((data->>'voterId'));
CREATE INDEX IF NOT EXISTS idx_voters_email ON public.voters ((LOWER(data->>'email')));
CREATE INDEX IF NOT EXISTS idx_voters_phone ON public.voters ((data->>'phone'));
CREATE INDEX IF NOT EXISTS idx_voters_election_id ON public.voters ((data->>'electionId'));
CREATE INDEX IF NOT EXISTS idx_voters_has_voted ON public.voters ((data->>'hasVoted'));

CREATE INDEX IF NOT EXISTS idx_candidates_position_id ON public.candidates ((data->>'positionId'));
CREATE INDEX IF NOT EXISTS idx_candidates_election_id ON public.candidates ((data->>'electionId'));

CREATE INDEX IF NOT EXISTS idx_votes_receipt_id ON public.votes ((data->>'receiptId'));
CREATE INDEX IF NOT EXISTS idx_votes_voter_id ON public.votes ((data->>'voterId'));
CREATE INDEX IF NOT EXISTS idx_votes_candidate_id ON public.votes ((data->>'candidateId'));

CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON public.audit_logs ((data->>'timestamp') DESC);

CREATE INDEX IF NOT EXISTS idx_team_leads_election ON public.electoral_team_leads ((data->>'electionId'));
CREATE INDEX IF NOT EXISTS idx_team_leads_phone ON public.electoral_team_leads ((data->>'phone'));
CREATE INDEX IF NOT EXISTS idx_tl_codes_hash ON public.team_lead_access_codes ((data->>'codeHash'));
CREATE INDEX IF NOT EXISTS idx_tl_codes_lead ON public.team_lead_access_codes ((data->>'teamLeadId'));
CREATE INDEX IF NOT EXISTS idx_submissions_lead ON public.delegate_submissions ((data->>'teamLeadId'));
CREATE INDEX IF NOT EXISTS idx_submissions_election ON public.delegate_submissions ((data->>'electionId'));
CREATE INDEX IF NOT EXISTS idx_submissions_ref ON public.delegate_submissions ((data->>'submissionReference'));
CREATE INDEX IF NOT EXISTS idx_delegates_submission ON public.community_delegates ((data->>'submissionId'));
CREATE INDEX IF NOT EXISTS idx_delegates_election_phone ON public.community_delegates ((data->>'electionId'), (data->>'normalizedPhone'));
CREATE INDEX IF NOT EXISTS idx_delegates_approval ON public.community_delegates ((data->>'approvalStatus'));
CREATE INDEX IF NOT EXISTS idx_delegates_reg_status ON public.community_delegates ((data->>'registrationStatus'));
CREATE INDEX IF NOT EXISTS idx_del_codes_hash ON public.delegate_registration_codes ((data->>'codeHash'));
CREATE INDEX IF NOT EXISTS idx_del_codes_delegate ON public.delegate_registration_codes ((data->>'delegateId'));
CREATE INDEX IF NOT EXISTS idx_sms_batches_submission ON public.sms_dispatch_batches ((data->>'submissionId'));
CREATE INDEX IF NOT EXISTS idx_sms_logs_batch ON public.sms_delivery_logs ((data->>'batchId'));
CREATE INDEX IF NOT EXISTS idx_sms_logs_delegate ON public.sms_delivery_logs ((data->>'delegateId'));
CREATE INDEX IF NOT EXISTS idx_reg_audit_timestamp ON public.registration_audit_logs ((data->>'timestamp') DESC);

-- =============================================================================
-- SMS NOTIFICATION CENTRE & BULK VOTER MESSAGING TABLES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.sms_provider_configs (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sms_campaigns (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sms_message_records (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sms_delivery_reports (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.voter_communication_preferences (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sms_centre_audit_logs (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sms_campaigns_election ON public.sms_campaigns ((data->>'electionId'));
CREATE INDEX IF NOT EXISTS idx_sms_campaigns_idempotency ON public.sms_campaigns ((data->>'idempotencyKey'));
CREATE INDEX IF NOT EXISTS idx_sms_msg_records_campaign ON public.sms_message_records ((data->>'campaignId'));
CREATE INDEX IF NOT EXISTS idx_sms_msg_records_provider_id ON public.sms_message_records ((data->>'providerMessageId'));
CREATE INDEX IF NOT EXISTS idx_sms_msg_records_phone ON public.sms_message_records ((data->>'recipientPhone'));
CREATE INDEX IF NOT EXISTS idx_sms_dlr_provider_id ON public.sms_delivery_reports ((data->>'providerMessageId'));
CREATE INDEX IF NOT EXISTS idx_voter_prefs_phone ON public.voter_communication_preferences ((data->>'normalizedPhone'));

-- =============================================================================
-- SECURITY GRANTS & ROW LEVEL SECURITY (SERVICE ROLE ONLY)
-- =============================================================================

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

DO $$
DECLARE
  tbl TEXT;
  all_tbls TEXT[] := ARRAY[
    'elections',
    'admins',
    'staff',
    'positions',
    'candidates',
    'voters',
    'votes',
    'checkouts',
    'audit_logs',
    'hero_banners',
    'banner_media',
    'candidate_deliveries',
    'voter_photo_records',
    'system_meta',
    'system_events',
    'registration_settings',
    'electoral_team_leads',
    'team_lead_access_codes',
    'delegate_submissions',
    'community_delegates',
    'delegate_registration_codes',
    'sms_dispatch_batches',
    'sms_delivery_logs',
    'registration_audit_logs',
    'sms_provider_configs',
    'sms_campaigns',
    'sms_message_records',
    'sms_delivery_reports',
    'voter_communication_preferences',
    'sms_centre_audit_logs',
    'scratch_card_batches',
    'scratch_cards',
    'team_lead_scratch_card_requests',
    'delegate_scratch_card_allocations',
    'scratch_card_sms_logs',
    'election_reports',
    'election_report_versions',
    'certificate_templates',
    'issued_certificates',
    'certificate_verification_logs',
    'report_approval_history',
    'certificate_audit_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY all_tbls LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated;', tbl);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "service_role_full_access" ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY "service_role_full_access" ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);',
      tbl
    );
  END LOOP;
END
$$;

-- Scratch Card Voting Tables & Indexes (G-VOX Authentication Mode Upgrade)
CREATE TABLE IF NOT EXISTS public.scratch_card_batches (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.scratch_cards (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scratch_card_batches_election_id
  ON public.scratch_card_batches ((data->>'electionId'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_scratch_cards_serial_hash_unique
  ON public.scratch_cards ((data->>'serialHash'));

CREATE INDEX IF NOT EXISTS idx_scratch_cards_election_id
  ON public.scratch_cards ((data->>'electionId'));

CREATE INDEX IF NOT EXISTS idx_scratch_cards_batch_id
  ON public.scratch_cards ((data->>'batchId'));

CREATE INDEX IF NOT EXISTS idx_scratch_cards_status
  ON public.scratch_cards ((data->>'status'));

CREATE INDEX IF NOT EXISTS idx_scratch_cards_request_id
  ON public.scratch_cards ((data->>'requestId'));

CREATE INDEX IF NOT EXISTS idx_scratch_cards_normalized_phone
  ON public.scratch_cards ((data->>'normalizedPhone'));

REVOKE ALL ON TABLE public.scratch_card_batches FROM anon, authenticated;
ALTER TABLE public.scratch_card_batches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_full_access" ON public.scratch_card_batches;
CREATE POLICY "service_role_full_access" ON public.scratch_card_batches
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.scratch_cards FROM anon, authenticated;
ALTER TABLE public.scratch_cards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_full_access" ON public.scratch_cards;
CREATE POLICY "service_role_full_access" ON public.scratch_cards
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Team Lead Scratch Card Allocation & Distribution Tables
CREATE TABLE IF NOT EXISTS public.team_lead_scratch_card_requests (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.delegate_scratch_card_allocations (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.scratch_card_sms_logs (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tl_sc_requests_election_id
  ON public.team_lead_scratch_card_requests ((data->>'electionId'));

CREATE INDEX IF NOT EXISTS idx_tl_sc_requests_team_lead_id
  ON public.team_lead_scratch_card_requests ((data->>'teamLeadId'));

CREATE INDEX IF NOT EXISTS idx_tl_sc_requests_status
  ON public.team_lead_scratch_card_requests ((data->>'status'));

CREATE INDEX IF NOT EXISTS idx_delegate_sc_alloc_request_id
  ON public.delegate_scratch_card_allocations ((data->>'requestId'));

CREATE INDEX IF NOT EXISTS idx_delegate_sc_alloc_election_phone
  ON public.delegate_scratch_card_allocations ((data->>'electionId'), (data->>'normalizedPhone'));

CREATE INDEX IF NOT EXISTS idx_delegate_sc_alloc_card_id
  ON public.delegate_scratch_card_allocations ((data->>'cardId'));

CREATE INDEX IF NOT EXISTS idx_sc_sms_logs_request_id
  ON public.scratch_card_sms_logs ((data->>'requestId'));

CREATE INDEX IF NOT EXISTS idx_sc_sms_logs_allocation_id
  ON public.scratch_card_sms_logs ((data->>'allocationId'));

CREATE INDEX IF NOT EXISTS idx_sc_sms_logs_card_id
  ON public.scratch_card_sms_logs ((data->>'cardId'));

REVOKE ALL ON TABLE public.team_lead_scratch_card_requests FROM anon, authenticated;
ALTER TABLE public.team_lead_scratch_card_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_full_access" ON public.team_lead_scratch_card_requests;
CREATE POLICY "service_role_full_access" ON public.team_lead_scratch_card_requests
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.delegate_scratch_card_allocations FROM anon, authenticated;
ALTER TABLE public.delegate_scratch_card_allocations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_full_access" ON public.delegate_scratch_card_allocations;
CREATE POLICY "service_role_full_access" ON public.delegate_scratch_card_allocations
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.scratch_card_sms_logs FROM anon, authenticated;
ALTER TABLE public.scratch_card_sms_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_full_access" ON public.scratch_card_sms_logs;
CREATE POLICY "service_role_full_access" ON public.scratch_card_sms_logs
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- =============================================================================
-- ELECTION REPORTS, RESULTS & CERTIFICATE MANAGEMENT CENTRE TABLES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.election_reports (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.election_report_versions (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.certificate_templates (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.issued_certificates (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.certificate_verification_logs (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.report_approval_history (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.certificate_audit_logs (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_election_reports_election_id
  ON public.election_reports ((data->>'electionId'));

CREATE INDEX IF NOT EXISTS idx_election_reports_status
  ON public.election_reports ((data->>'status'));

CREATE INDEX IF NOT EXISTS idx_election_report_versions_report_id
  ON public.election_report_versions ((data->>'reportId'));

CREATE INDEX IF NOT EXISTS idx_issued_certificates_cert_id
  ON public.issued_certificates ((data->>'certificateId'));

CREATE INDEX IF NOT EXISTS idx_issued_certificates_election_id
  ON public.issued_certificates ((data->>'electionId'));

CREATE INDEX IF NOT EXISTS idx_issued_certificates_category
  ON public.issued_certificates ((data->>'category'));

CREATE INDEX IF NOT EXISTS idx_issued_certificates_status
  ON public.issued_certificates ((data->>'verificationStatus'));

CREATE INDEX IF NOT EXISTS idx_cert_verify_logs_cert_id
  ON public.certificate_verification_logs ((data->>'certificateId'));

CREATE INDEX IF NOT EXISTS idx_report_approval_history_report_id
  ON public.report_approval_history ((data->>'reportId'));

CREATE INDEX IF NOT EXISTS idx_certificate_audit_logs_timestamp
  ON public.certificate_audit_logs ((data->>'timestamp') DESC);

REVOKE ALL ON TABLE public.election_reports FROM anon, authenticated;
ALTER TABLE public.election_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_full_access" ON public.election_reports;
CREATE POLICY "service_role_full_access" ON public.election_reports
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.election_report_versions FROM anon, authenticated;
ALTER TABLE public.election_report_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_full_access" ON public.election_report_versions;
CREATE POLICY "service_role_full_access" ON public.election_report_versions
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.certificate_templates FROM anon, authenticated;
ALTER TABLE public.certificate_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_full_access" ON public.certificate_templates;
CREATE POLICY "service_role_full_access" ON public.certificate_templates
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.issued_certificates FROM anon, authenticated;
ALTER TABLE public.issued_certificates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_full_access" ON public.issued_certificates;
CREATE POLICY "service_role_full_access" ON public.issued_certificates
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.certificate_verification_logs FROM anon, authenticated;
ALTER TABLE public.certificate_verification_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_full_access" ON public.certificate_verification_logs;
CREATE POLICY "service_role_full_access" ON public.certificate_verification_logs
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.report_approval_history FROM anon, authenticated;
ALTER TABLE public.report_approval_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_full_access" ON public.report_approval_history;
CREATE POLICY "service_role_full_access" ON public.report_approval_history
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.certificate_audit_logs FROM anon, authenticated;
ALTER TABLE public.certificate_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_full_access" ON public.certificate_audit_logs;
CREATE POLICY "service_role_full_access" ON public.certificate_audit_logs
  FOR ALL TO service_role USING (true) WITH CHECK (true);

