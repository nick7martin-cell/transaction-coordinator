-- One shared Zoho Mail connection for all client workspaces.
-- Additive and safe to run before the new app code is live. Server-only access.

BEGIN;

CREATE TABLE IF NOT EXISTS public.zoho_integration (
  id                      TEXT        PRIMARY KEY DEFAULT 'shared' CHECK (id = 'shared'),
  email                   TEXT        NOT NULL,
  account_id              TEXT        NOT NULL,
  data_center             TEXT        NOT NULL DEFAULT 'us',
  access_token_encrypted  TEXT        NOT NULL,
  refresh_token_encrypted TEXT        NOT NULL,
  expires_at              TIMESTAMPTZ NOT NULL,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.zoho_integration ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.zoho_integration FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.zoho_integration TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
