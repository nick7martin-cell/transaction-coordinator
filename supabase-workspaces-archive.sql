-- Archive and delete client workspaces. Additive and safe to run before the new app code is live.
-- Requires supabase-workspaces-phase2.sql (foreign keys to workspaces).
-- Team Steady UUID: a0000000-0000-4000-8000-000000000001

BEGIN;

ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_archive_client_only;
ALTER TABLE public.workspaces ADD CONSTRAINT workspaces_archive_client_only
  CHECK (
    archived_at IS NULL
    OR (type = 'client' AND id <> 'a0000000-0000-4000-8000-000000000001')
  );

CREATE OR REPLACE FUNCTION public.protect_team_workspace()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.type <> 'client' OR OLD.id = 'a0000000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'Team Steady cannot be deleted';
  END IF;
  RETURN OLD;
END $$;

REVOKE ALL ON FUNCTION public.protect_team_workspace() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS protect_team_workspace ON public.workspaces;
CREATE TRIGGER protect_team_workspace
  BEFORE DELETE ON public.workspaces
  FOR EACH ROW EXECUTE FUNCTION public.protect_team_workspace();

-- Deletes a client workspace only when it has no deals or billing.
-- Returns 'deleted', 'not_found', 'protected' or 'not_empty'.
CREATE OR REPLACE FUNCTION public.delete_empty_client_workspace(target_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  target_type TEXT;
  has_history BOOLEAN;
BEGIN
  -- The row lock makes a concurrent deal insert wait, then fail on its foreign key.
  SELECT w.type INTO target_type FROM public.workspaces w WHERE w.id = target_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF target_type <> 'client' OR target_id = 'a0000000-0000-4000-8000-000000000001' THEN
    RETURN 'protected';
  END IF;

  has_history :=
    EXISTS (SELECT 1 FROM public.extractions WHERE workspace_id = target_id)
    OR EXISTS (SELECT 1 FROM public.transactions WHERE workspace_id = target_id)
    OR EXISTS (SELECT 1 FROM public.transaction_meta WHERE workspace_id = target_id)
    OR EXISTS (SELECT 1 FROM public.income_tracker WHERE workspace_id = target_id);
  IF NOT has_history AND to_regclass('public.review_queue') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.review_queue WHERE workspace_id = $1)'
      INTO has_history USING target_id;
  END IF;
  IF has_history THEN RETURN 'not_empty'; END IF;

  DELETE FROM public.contacts WHERE workspace_id = target_id;
  DELETE FROM public.gmail_integration WHERE workspace_id = target_id;
  DELETE FROM public.workspaces WHERE id = target_id;
  RETURN 'deleted';
END $$;

REVOKE ALL ON FUNCTION public.delete_empty_client_workspace(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_empty_client_workspace(UUID) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
