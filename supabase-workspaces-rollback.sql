-- Rollback workspace schema. Refuses to run if any client workspace data exists.
-- Never reassigns client rows onto Team Steady.

BEGIN;

DO $$
DECLARE
  client_workspaces INTEGER;
  foreign_rows INTEGER;
  extra_singletons INTEGER;
BEGIN
  SELECT COUNT(*) INTO client_workspaces
  FROM public.workspaces
  WHERE type = 'client';

  SELECT
    (SELECT COUNT(*) FROM public.extractions WHERE workspace_id IS DISTINCT FROM 'a0000000-0000-4000-8000-000000000001') +
    (SELECT COUNT(*) FROM public.transactions WHERE workspace_id IS DISTINCT FROM 'a0000000-0000-4000-8000-000000000001') +
    (SELECT COUNT(*) FROM public.transaction_meta WHERE workspace_id IS DISTINCT FROM 'a0000000-0000-4000-8000-000000000001') +
    (SELECT COUNT(*) FROM public.income_tracker WHERE workspace_id IS DISTINCT FROM 'a0000000-0000-4000-8000-000000000001') +
    (SELECT COUNT(*) FROM public.gmail_integration WHERE workspace_id IS DISTINCT FROM 'a0000000-0000-4000-8000-000000000001') +
    (SELECT COUNT(*) FROM public.contacts WHERE workspace_id IS DISTINCT FROM 'a0000000-0000-4000-8000-000000000001')
  INTO foreign_rows;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'review_queue'
  ) THEN
    foreign_rows := foreign_rows + (
      SELECT COUNT(*) FROM public.review_queue
      WHERE workspace_id IS DISTINCT FROM 'a0000000-0000-4000-8000-000000000001'
    );
  END IF;

  SELECT
    (SELECT COUNT(*) FROM public.gmail_integration WHERE id IS DISTINCT FROM 'default') +
    (SELECT COUNT(*) FROM public.income_tracker WHERE id IS DISTINCT FROM 'default')
  INTO extra_singletons;

  IF client_workspaces > 0 OR foreign_rows > 0 OR extra_singletons > 0 THEN
    RAISE EXCEPTION
      'Rollback aborted: client workspace data exists (client_workspaces=%, foreign_rows=%, extra_singletons=%). Restore from backup instead of merging client rows into Team Steady.',
      client_workspaces, foreign_rows, extra_singletons;
  END IF;
END $$;

-- Remove the Team Steady condition from the "NewTransaction" webhook before
-- dropping workspace_id. The webhook URL and other settings are preserved.
DO $$
DECLARE
  def TEXT;
  cond CONSTANT TEXT := ' WHEN ((new.workspace_id = ''a0000000-0000-4000-8000-000000000001''::uuid))';
BEGIN
  SELECT pg_get_triggerdef(t.oid) INTO def
  FROM pg_trigger t
  WHERE t.tgrelid = 'public.transactions'::regclass
    AND t.tgname = 'NewTransaction'
    AND NOT t.tgisinternal;

  IF def IS NOT NULL AND position(cond IN def) > 0 THEN
    def := 'CREATE OR REPLACE TRIGGER ' || substr(def, length('CREATE TRIGGER ') + 1);
    EXECUTE overlay(def PLACING '' FROM position(cond IN def) FOR length(cond));
  END IF;
END $$;

DROP INDEX IF EXISTS public.gmail_integration_workspace_id_key;
DROP INDEX IF EXISTS public.income_tracker_workspace_id_key;

ALTER TABLE public.extractions DROP CONSTRAINT IF EXISTS extractions_workspace_id_fkey;
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_workspace_id_fkey;
ALTER TABLE public.transaction_meta DROP CONSTRAINT IF EXISTS transaction_meta_workspace_id_fkey;
ALTER TABLE public.income_tracker DROP CONSTRAINT IF EXISTS income_tracker_workspace_id_fkey;
ALTER TABLE public.gmail_integration DROP CONSTRAINT IF EXISTS gmail_integration_workspace_id_fkey;
ALTER TABLE public.contacts DROP CONSTRAINT IF EXISTS contacts_workspace_id_fkey;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'review_queue'
  ) THEN
    ALTER TABLE public.review_queue DROP CONSTRAINT IF EXISTS review_queue_workspace_id_fkey;
  END IF;
END $$;

ALTER TABLE public.transaction_meta DROP CONSTRAINT IF EXISTS transaction_meta_tc_side_check;
ALTER TABLE public.transaction_meta DROP CONSTRAINT IF EXISTS transaction_meta_listing_docs_fee_check;
ALTER TABLE public.transaction_meta DROP CONSTRAINT IF EXISTS transaction_meta_listing_docs_side_check;

DROP INDEX IF EXISTS public.extractions_workspace_id_idx;
DROP INDEX IF EXISTS public.transactions_workspace_id_idx;
DROP INDEX IF EXISTS public.transaction_meta_workspace_id_idx;
DROP INDEX IF EXISTS public.income_tracker_workspace_id_idx;
DROP INDEX IF EXISTS public.gmail_integration_workspace_id_idx;
DROP INDEX IF EXISTS public.contacts_workspace_id_idx;
DROP INDEX IF EXISTS public.review_queue_workspace_id_idx;

ALTER TABLE public.extractions DROP COLUMN IF EXISTS workspace_id;
ALTER TABLE public.transactions DROP COLUMN IF EXISTS workspace_id;
ALTER TABLE public.transaction_meta DROP COLUMN IF EXISTS workspace_id;
ALTER TABLE public.income_tracker DROP COLUMN IF EXISTS workspace_id;
ALTER TABLE public.gmail_integration DROP COLUMN IF EXISTS workspace_id;
ALTER TABLE public.contacts DROP COLUMN IF EXISTS workspace_id;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'review_queue'
  ) THEN
    DROP INDEX IF EXISTS public.review_queue_workspace_id_idx;
    ALTER TABLE public.review_queue DROP COLUMN IF EXISTS workspace_id;
  END IF;
END $$;

ALTER TABLE public.transaction_meta DROP COLUMN IF EXISTS tc_side;
ALTER TABLE public.transaction_meta DROP COLUMN IF EXISTS tc_fee;
ALTER TABLE public.transaction_meta DROP COLUMN IF EXISTS listing_docs_enabled;
ALTER TABLE public.transaction_meta DROP COLUMN IF EXISTS listing_docs_fee;
ALTER TABLE public.transaction_meta DROP COLUMN IF EXISTS billed_at;
ALTER TABLE public.transaction_meta DROP COLUMN IF EXISTS paid_at;
ALTER TABLE public.transaction_meta DROP COLUMN IF EXISTS paid_amount;

DROP TABLE IF EXISTS public.workspaces;

COMMIT;
