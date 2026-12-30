-- Phase 1: additive workspace schema. Safe to run while the current live app is still deployed.
-- Do NOT run phase 2 until the new app code is live.
-- Team Steady UUID: a0000000-0000-4000-8000-000000000001
--
-- Required before this script:
-- 1. Take a production database backup (schema + data). Keep the dump until
--    Team Steady totals match the pre-change baseline and client isolation is verified.
-- 2. On a copy database only: restore the copy, then immediately
--    DELETE FROM public.gmail_integration;
--    before pointing any app at that copy.

BEGIN;

CREATE TABLE IF NOT EXISTS public.workspaces (
  id                      UUID        PRIMARY KEY,
  type                    TEXT        NOT NULL CHECK (type IN ('team', 'client')),
  name                    TEXT        NOT NULL,
  color                   TEXT        NOT NULL DEFAULT '#1d4ed8',
  agent_name              TEXT,
  email                   TEXT,
  phone                   TEXT,
  brokerage               TEXT,
  contract_to_close_fee   NUMERIC,
  dual_side_fee           NUMERIC,
  uses_remax_worksheet    BOOLEAN     NOT NULL DEFAULT false,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.workspaces (
  id, type, name, color, brokerage, uses_remax_worksheet
) VALUES (
  'a0000000-0000-4000-8000-000000000001',
  'team',
  'Team Steady',
  '#1d4ed8',
  'RE/MAX Results',
  true
)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.workspaces TO service_role;
REVOKE ALL ON TABLE public.workspaces FROM anon, authenticated;

ALTER TABLE public.extractions
  ADD COLUMN IF NOT EXISTS workspace_id UUID DEFAULT 'a0000000-0000-4000-8000-000000000001';
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS workspace_id UUID DEFAULT 'a0000000-0000-4000-8000-000000000001';
ALTER TABLE public.transaction_meta
  ADD COLUMN IF NOT EXISTS workspace_id UUID DEFAULT 'a0000000-0000-4000-8000-000000000001';
ALTER TABLE public.income_tracker
  ADD COLUMN IF NOT EXISTS workspace_id UUID DEFAULT 'a0000000-0000-4000-8000-000000000001';
ALTER TABLE public.gmail_integration
  ADD COLUMN IF NOT EXISTS workspace_id UUID DEFAULT 'a0000000-0000-4000-8000-000000000001';
ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS workspace_id UUID DEFAULT 'a0000000-0000-4000-8000-000000000001';
ALTER TABLE IF EXISTS public.review_queue
  ADD COLUMN IF NOT EXISTS workspace_id UUID DEFAULT 'a0000000-0000-4000-8000-000000000001';

UPDATE public.extractions
  SET workspace_id = 'a0000000-0000-4000-8000-000000000001'
  WHERE workspace_id IS NULL;
UPDATE public.transactions
  SET workspace_id = 'a0000000-0000-4000-8000-000000000001'
  WHERE workspace_id IS NULL;
UPDATE public.transaction_meta
  SET workspace_id = 'a0000000-0000-4000-8000-000000000001'
  WHERE workspace_id IS NULL;
UPDATE public.income_tracker
  SET workspace_id = 'a0000000-0000-4000-8000-000000000001'
  WHERE workspace_id IS NULL;
UPDATE public.gmail_integration
  SET workspace_id = 'a0000000-0000-4000-8000-000000000001'
  WHERE workspace_id IS NULL;
UPDATE public.contacts
  SET workspace_id = 'a0000000-0000-4000-8000-000000000001'
  WHERE workspace_id IS NULL;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'review_queue'
  ) THEN
    UPDATE public.review_queue
      SET workspace_id = 'a0000000-0000-4000-8000-000000000001'
      WHERE workspace_id IS NULL;
  END IF;
END $$;

ALTER TABLE public.transaction_meta
  ADD COLUMN IF NOT EXISTS tc_side TEXT;
ALTER TABLE public.transaction_meta
  ADD COLUMN IF NOT EXISTS tc_fee NUMERIC;
ALTER TABLE public.transaction_meta
  ADD COLUMN IF NOT EXISTS listing_docs_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.transaction_meta
  ADD COLUMN IF NOT EXISTS listing_docs_fee NUMERIC;
ALTER TABLE public.transaction_meta
  ADD COLUMN IF NOT EXISTS billed_at TIMESTAMPTZ;
ALTER TABLE public.transaction_meta
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
ALTER TABLE public.transaction_meta
  ADD COLUMN IF NOT EXISTS paid_amount NUMERIC;

CREATE INDEX IF NOT EXISTS extractions_workspace_id_idx
  ON public.extractions (workspace_id);
CREATE INDEX IF NOT EXISTS transactions_workspace_id_idx
  ON public.transactions (workspace_id);
CREATE INDEX IF NOT EXISTS transaction_meta_workspace_id_idx
  ON public.transaction_meta (workspace_id);
CREATE INDEX IF NOT EXISTS income_tracker_workspace_id_idx
  ON public.income_tracker (workspace_id);
CREATE INDEX IF NOT EXISTS gmail_integration_workspace_id_idx
  ON public.gmail_integration (workspace_id);
CREATE INDEX IF NOT EXISTS contacts_workspace_id_idx
  ON public.contacts (workspace_id);
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'review_queue'
  ) THEN
    CREATE INDEX IF NOT EXISTS review_queue_workspace_id_idx
      ON public.review_queue (workspace_id);
  END IF;
END $$;

-- Limit the "NewTransaction" webhook (Make.com) to Team Steady.
-- The existing trigger definition is reused so the webhook URL stays out of this file.
DO $$
DECLARE
  def TEXT;
  marker CONSTANT TEXT := ' FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(';
BEGIN
  SELECT pg_get_triggerdef(t.oid) INTO def
  FROM pg_trigger t
  WHERE t.tgrelid = 'public.transactions'::regclass
    AND t.tgname = 'NewTransaction'
    AND NOT t.tgisinternal;

  IF def IS NULL THEN
    RAISE NOTICE 'NewTransaction webhook not found; nothing to limit';
    RETURN;
  END IF;

  IF position('WHEN ((new.workspace_id = ''a0000000-0000-4000-8000-000000000001''::uuid))' IN def) > 0 THEN
    RETURN;
  END IF;

  IF def NOT LIKE 'CREATE TRIGGER "NewTransaction" AFTER INSERT ON public.transactions' || marker || '%' THEN
    RAISE EXCEPTION 'Phase 1 aborted: NewTransaction webhook has an unexpected definition';
  END IF;

  def := 'CREATE OR REPLACE TRIGGER ' || substr(def, length('CREATE TRIGGER ') + 1);
  def := overlay(def PLACING
    ' FOR EACH ROW WHEN (NEW.workspace_id = ''a0000000-0000-4000-8000-000000000001''::uuid) EXECUTE FUNCTION supabase_functions.http_request('
    FROM position(marker IN def) FOR length(marker));
  EXECUTE def;
END $$;

COMMIT;
