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

-- Lookup Indexes for High-Speed Filtering
CREATE INDEX IF NOT EXISTS idx_voters_voter_id ON public.voters ((data->>'voterId'));
CREATE INDEX IF NOT EXISTS idx_voters_email ON public.voters ((LOWER(data->>'email')));
CREATE INDEX IF NOT EXISTS idx_voters_election_id ON public.voters ((data->>'electionId'));
CREATE INDEX IF NOT EXISTS idx_voters_has_voted ON public.voters ((data->>'hasVoted'));

CREATE INDEX IF NOT EXISTS idx_candidates_position_id ON public.candidates ((data->>'positionId'));
CREATE INDEX IF NOT EXISTS idx_candidates_election_id ON public.candidates ((data->>'electionId'));

CREATE INDEX IF NOT EXISTS idx_votes_receipt_id ON public.votes ((data->>'receiptId'));
CREATE INDEX IF NOT EXISTS idx_votes_voter_id ON public.votes ((data->>'voterId'));
CREATE INDEX IF NOT EXISTS idx_votes_candidate_id ON public.votes ((data->>'candidateId'));

CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON public.audit_logs ((data->>'timestamp') DESC);

-- Grant schema & table privileges explicitly to service_role (prevents 42501 permission denied errors)
-- while keeping anon and authenticated direct browser roles locked out.
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

REVOKE ALL ON TABLE public.elections FROM anon, authenticated;
REVOKE ALL ON TABLE public.admins FROM anon, authenticated;
REVOKE ALL ON TABLE public.staff FROM anon, authenticated;
REVOKE ALL ON TABLE public.positions FROM anon, authenticated;
REVOKE ALL ON TABLE public.candidates FROM anon, authenticated;
REVOKE ALL ON TABLE public.voters FROM anon, authenticated;
REVOKE ALL ON TABLE public.votes FROM anon, authenticated;
REVOKE ALL ON TABLE public.checkouts FROM anon, authenticated;
REVOKE ALL ON TABLE public.audit_logs FROM anon, authenticated;
REVOKE ALL ON TABLE public.hero_banners FROM anon, authenticated;
REVOKE ALL ON TABLE public.banner_media FROM anon, authenticated;
REVOKE ALL ON TABLE public.candidate_deliveries FROM anon, authenticated;
REVOKE ALL ON TABLE public.voter_photo_records FROM anon, authenticated;
REVOKE ALL ON TABLE public.system_meta FROM anon, authenticated;
REVOKE ALL ON TABLE public.system_events FROM anon, authenticated;

-- Enable Row Level Security and attach explicit service_role full-access policies
ALTER TABLE public.elections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checkouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hero_banners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.banner_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidate_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voter_photo_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_events ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
  tbls TEXT[] := ARRAY[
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
    'system_events'
  ];
BEGIN
  FOREACH tbl IN ARRAY tbls LOOP
    EXECUTE format('DROP POLICY IF EXISTS "service_role_full_access" ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY "service_role_full_access" ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);',
      tbl
    );
  END LOOP;
END
$$;
