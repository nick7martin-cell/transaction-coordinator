-- Row-count and null checks for the workspace rollout.
--
-- Production:
-- 1. Take a production database backup (schema + data) before phase 1.
-- 2. Run the BEFORE phase 1 counts.
-- 3. After phase 1, run the AFTER phase 1 counts and null checks.
-- 4. After the new app is deployed, run the BEFORE phase 2 null check.
--    Every null_workspace_id value must be 0 before running phase 2.
--
-- Copy-database test procedure (never against production):
-- 1. Create a separate Supabase project.
-- 2. Restore a production schema-and-data dump into that project.
-- 3. Immediately run: DELETE FROM public.gmail_integration;
--    Do this before pointing any app at the copy.
-- 4. Point local env at the copy URL. Confirm it is not the production URL.
-- 5. Run the before checks, then phase 1, then the after checks.
-- 6. Test Gmail only with a throwaway account.

-- BEFORE phase 1
SELECT 'before' AS phase, 'extractions' AS table_name, COUNT(*) AS row_count FROM public.extractions
UNION ALL SELECT 'before', 'transactions', COUNT(*) FROM public.transactions
UNION ALL SELECT 'before', 'transaction_meta', COUNT(*) FROM public.transaction_meta
UNION ALL SELECT 'before', 'income_tracker', COUNT(*) FROM public.income_tracker
UNION ALL SELECT 'before', 'gmail_integration', COUNT(*) FROM public.gmail_integration
UNION ALL SELECT 'before', 'contacts', COUNT(*) FROM public.contacts
ORDER BY table_name;

-- Skip the review_queue queries if that table does not exist.
SELECT 'before' AS phase, 'review_queue' AS table_name, COUNT(*) AS row_count
FROM public.review_queue;

-- AFTER phase 1
SELECT 'after_phase1' AS phase, 'workspaces' AS table_name, COUNT(*) AS row_count FROM public.workspaces
UNION ALL SELECT 'after_phase1', 'extractions', COUNT(*) FROM public.extractions
UNION ALL SELECT 'after_phase1', 'transactions', COUNT(*) FROM public.transactions
UNION ALL SELECT 'after_phase1', 'transaction_meta', COUNT(*) FROM public.transaction_meta
UNION ALL SELECT 'after_phase1', 'income_tracker', COUNT(*) FROM public.income_tracker
UNION ALL SELECT 'after_phase1', 'gmail_integration', COUNT(*) FROM public.gmail_integration
UNION ALL SELECT 'after_phase1', 'contacts', COUNT(*) FROM public.contacts
ORDER BY table_name;

SELECT 'after_phase1' AS phase, 'review_queue' AS table_name, COUNT(*) AS row_count
FROM public.review_queue;

SELECT 'after_phase1_nulls' AS check_name, 'extractions' AS table_name, COUNT(*) AS null_workspace_id
FROM public.extractions WHERE workspace_id IS NULL
UNION ALL SELECT 'after_phase1_nulls', 'transactions', COUNT(*) FROM public.transactions WHERE workspace_id IS NULL
UNION ALL SELECT 'after_phase1_nulls', 'transaction_meta', COUNT(*) FROM public.transaction_meta WHERE workspace_id IS NULL
UNION ALL SELECT 'after_phase1_nulls', 'income_tracker', COUNT(*) FROM public.income_tracker WHERE workspace_id IS NULL
UNION ALL SELECT 'after_phase1_nulls', 'gmail_integration', COUNT(*) FROM public.gmail_integration WHERE workspace_id IS NULL
UNION ALL SELECT 'after_phase1_nulls', 'contacts', COUNT(*) FROM public.contacts WHERE workspace_id IS NULL;

SELECT 'after_phase1_nulls' AS check_name, 'review_queue' AS table_name, COUNT(*) AS null_workspace_id
FROM public.review_queue WHERE workspace_id IS NULL;

SELECT id, type, name FROM public.workspaces ORDER BY created_at;

-- On production this must return one row with team_steady_only = true.
SELECT tgname AS webhook, pg_get_triggerdef(oid) LIKE '%WHEN ((new.workspace_id = ''a0000000-0000-4000-8000-000000000001''::uuid))%' AS team_steady_only
FROM pg_trigger
WHERE tgrelid = 'public.transactions'::regclass AND tgname = 'NewTransaction';

-- BEFORE phase 2: every owned row must have a workspace_id.
-- Do not run phase 2 unless every null_workspace_id value below is 0.
SELECT 'before_phase2_nulls' AS check_name, 'extractions' AS table_name, COUNT(*) AS null_workspace_id
FROM public.extractions WHERE workspace_id IS NULL
UNION ALL SELECT 'before_phase2_nulls', 'transactions', COUNT(*) FROM public.transactions WHERE workspace_id IS NULL
UNION ALL SELECT 'before_phase2_nulls', 'transaction_meta', COUNT(*) FROM public.transaction_meta WHERE workspace_id IS NULL
UNION ALL SELECT 'before_phase2_nulls', 'income_tracker', COUNT(*) FROM public.income_tracker WHERE workspace_id IS NULL
UNION ALL SELECT 'before_phase2_nulls', 'gmail_integration', COUNT(*) FROM public.gmail_integration WHERE workspace_id IS NULL
UNION ALL SELECT 'before_phase2_nulls', 'contacts', COUNT(*) FROM public.contacts WHERE workspace_id IS NULL;

SELECT 'before_phase2_nulls' AS check_name, 'review_queue' AS table_name, COUNT(*) AS null_workspace_id
FROM public.review_queue WHERE workspace_id IS NULL;
