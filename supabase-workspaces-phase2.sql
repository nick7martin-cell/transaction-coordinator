-- Phase 2: enforce workspace constraints after the new app code is live.
-- Run the before-phase-2 null workspace_id check in supabase-workspaces-checks.sql first.
-- This script also refuses to continue if any owned row still has a null workspace_id.

BEGIN;

DO $$
DECLARE
  null_count INTEGER := 0;
  review_queue_exists BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'review_queue'
  ) INTO review_queue_exists;

  SELECT
    (SELECT COUNT(*) FROM public.extractions WHERE workspace_id IS NULL) +
    (SELECT COUNT(*) FROM public.transactions WHERE workspace_id IS NULL) +
    (SELECT COUNT(*) FROM public.transaction_meta WHERE workspace_id IS NULL) +
    (SELECT COUNT(*) FROM public.income_tracker WHERE workspace_id IS NULL) +
    (SELECT COUNT(*) FROM public.gmail_integration WHERE workspace_id IS NULL) +
    (SELECT COUNT(*) FROM public.contacts WHERE workspace_id IS NULL)
  INTO null_count;

  IF review_queue_exists THEN
    null_count := null_count + (
      SELECT COUNT(*) FROM public.review_queue WHERE workspace_id IS NULL
    );
  END IF;

  IF null_count > 0 THEN
    RAISE EXCEPTION 'Phase 2 aborted: % rows still have null workspace_id', null_count;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.workspaces
    WHERE id = 'a0000000-0000-4000-8000-000000000001' AND type = 'team'
  ) THEN
    RAISE EXCEPTION 'Phase 2 aborted: Team Steady workspace is missing';
  END IF;
END $$;

ALTER TABLE public.extractions ALTER COLUMN workspace_id DROP DEFAULT;
ALTER TABLE public.transactions ALTER COLUMN workspace_id DROP DEFAULT;
ALTER TABLE public.transaction_meta ALTER COLUMN workspace_id DROP DEFAULT;
ALTER TABLE public.income_tracker ALTER COLUMN workspace_id DROP DEFAULT;
ALTER TABLE public.gmail_integration ALTER COLUMN workspace_id DROP DEFAULT;
ALTER TABLE public.contacts ALTER COLUMN workspace_id DROP DEFAULT;

ALTER TABLE public.extractions ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.transactions ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.transaction_meta ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.income_tracker ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.gmail_integration ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.contacts ALTER COLUMN workspace_id SET NOT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'review_queue'
  ) THEN
    ALTER TABLE public.review_queue ALTER COLUMN workspace_id DROP DEFAULT;
    ALTER TABLE public.review_queue ALTER COLUMN workspace_id SET NOT NULL;
  END IF;
END $$;

ALTER TABLE public.extractions
  DROP CONSTRAINT IF EXISTS extractions_workspace_id_fkey;
ALTER TABLE public.extractions
  ADD CONSTRAINT extractions_workspace_id_fkey
  FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id);

ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_workspace_id_fkey;
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_workspace_id_fkey
  FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id);

ALTER TABLE public.transaction_meta
  DROP CONSTRAINT IF EXISTS transaction_meta_workspace_id_fkey;
ALTER TABLE public.transaction_meta
  ADD CONSTRAINT transaction_meta_workspace_id_fkey
  FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id);

ALTER TABLE public.income_tracker
  DROP CONSTRAINT IF EXISTS income_tracker_workspace_id_fkey;
ALTER TABLE public.income_tracker
  ADD CONSTRAINT income_tracker_workspace_id_fkey
  FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id);

ALTER TABLE public.gmail_integration
  DROP CONSTRAINT IF EXISTS gmail_integration_workspace_id_fkey;
ALTER TABLE public.gmail_integration
  ADD CONSTRAINT gmail_integration_workspace_id_fkey
  FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id);

ALTER TABLE public.contacts
  DROP CONSTRAINT IF EXISTS contacts_workspace_id_fkey;
ALTER TABLE public.contacts
  ADD CONSTRAINT contacts_workspace_id_fkey
  FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'review_queue'
  ) THEN
    ALTER TABLE public.review_queue
      DROP CONSTRAINT IF EXISTS review_queue_workspace_id_fkey;
    ALTER TABLE public.review_queue
      ADD CONSTRAINT review_queue_workspace_id_fkey
      FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS gmail_integration_workspace_id_key
  ON public.gmail_integration (workspace_id);
CREATE UNIQUE INDEX IF NOT EXISTS income_tracker_workspace_id_key
  ON public.income_tracker (workspace_id);

ALTER TABLE public.transaction_meta
  DROP CONSTRAINT IF EXISTS transaction_meta_tc_side_check;
ALTER TABLE public.transaction_meta
  ADD CONSTRAINT transaction_meta_tc_side_check
  CHECK (tc_side IS NULL OR tc_side IN ('buyer', 'seller', 'dual'));

ALTER TABLE public.transaction_meta
  DROP CONSTRAINT IF EXISTS transaction_meta_listing_docs_fee_check;
ALTER TABLE public.transaction_meta
  ADD CONSTRAINT transaction_meta_listing_docs_fee_check
  CHECK (
    listing_docs_fee IS NULL
    OR listing_docs_fee IN (100, 150)
  );

ALTER TABLE public.transaction_meta
  DROP CONSTRAINT IF EXISTS transaction_meta_listing_docs_side_check;
ALTER TABLE public.transaction_meta
  ADD CONSTRAINT transaction_meta_listing_docs_side_check
  CHECK (
    NOT listing_docs_enabled
    OR (tc_side IS NOT NULL AND tc_side IN ('seller', 'dual') AND listing_docs_fee IS NOT NULL)
  );

COMMIT;
