import { randomBytes, timingSafeEqual } from "node:crypto";
import type { OpeningEmailDraft } from "@/lib/gmail/draft-email";
import { decryptToken, encryptToken } from "@/lib/gmail/token-crypto";
import { supabase } from "@/lib/supabase";
import { buildZohoDraftPayload, serializeZohoDraft } from "@/lib/zoho/draft-payload";

/** Server-only. Tokens handled here must never reach a response or a log. */

const SCOPES = ["ZohoMail.accounts.READ", "ZohoMail.messages.CREATE"];
const TABLE = "zoho_integration";
const ROW_ID = "shared";
const TIMEOUT_MS = 15_000;

export const ZOHO_STATE_COOKIE = "handled_zoho_state";
export const ZOHO_NOT_CONNECTED = "Zoho Mail isn't connected yet.";
const RECONNECT = "The Zoho Mail connection expired. Reconnect it in Settings.";

/** Fixed hosts per Zoho data center. Hosts are never taken from the request. */
const DATA_CENTERS: Record<string, { accounts: string; mail: string }> = {
  us: { accounts: "https://accounts.zoho.com", mail: "https://mail.zoho.com" },
  eu: { accounts: "https://accounts.zoho.eu", mail: "https://mail.zoho.eu" },
  in: { accounts: "https://accounts.zoho.in", mail: "https://mail.zoho.in" },
  au: { accounts: "https://accounts.zoho.com.au", mail: "https://mail.zoho.com.au" },
  jp: { accounts: "https://accounts.zoho.jp", mail: "https://mail.zoho.jp" },
  ca: { accounts: "https://accounts.zohocloud.ca", mail: "https://mail.zohocloud.ca" },
  cn: { accounts: "https://accounts.zoho.com.cn", mail: "https://mail.zoho.com.cn" },
  ae: { accounts: "https://accounts.zoho.ae", mail: "https://mail.zoho.ae" },
  sa: { accounts: "https://accounts.zoho.sa", mail: "https://mail.zoho.sa" },
};

function hosts(dataCenter: string) {
  if (!Object.hasOwn(DATA_CENTERS, dataCenter)) {
    throw new Error("This Zoho data center isn't supported.");
  }
  return DATA_CENTERS[dataCenter];
}

function defaultDataCenter(): string {
  return process.env.ZOHO_DATA_CENTER?.trim().toLowerCase() || "us";
}

export function zohoConfigured(): boolean {
  return Boolean(
    process.env.ZOHO_CLIENT_ID?.trim() &&
      process.env.ZOHO_CLIENT_SECRET?.trim() &&
      process.env.GMAIL_TOKEN_ENCRYPTION_KEY
  );
}

function credentials() {
  const clientId = process.env.ZOHO_CLIENT_ID?.trim();
  const clientSecret = process.env.ZOHO_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret || !process.env.GMAIL_TOKEN_ENCRYPTION_KEY) {
    throw new Error("Zoho Mail isn't set up on the server yet.");
  }
  return { clientId, clientSecret };
}

function redirectUri(requestUrl: string): string {
  return (
    process.env.ZOHO_REDIRECT_URI?.trim() ||
    new URL("/api/auth/zoho/callback", requestUrl).toString()
  );
}

export function createZohoAuthRequest(requestUrl: string): { url: string; state: string } {
  const { clientId } = credentials();
  const state = randomBytes(32).toString("base64url");
  const url = new URL("/oauth/v2/auth", hosts(defaultDataCenter()).accounts);
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri(requestUrl),
    scope: SCOPES.join(","),
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();
  return { url: url.toString(), state };
}

export function zohoStateMatches(expected: string | undefined, actual: string | null): boolean {
  if (!expected || !actual) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  return a.length === b.length && timingSafeEqual(a, b);
}

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
};

async function requestToken(dataCenter: string, params: Record<string, string>): Promise<TokenResponse> {
  const { clientId, clientSecret } = credentials();
  const res = await fetch(`${hosts(dataCenter).accounts}/oauth/v2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...params, client_id: clientId, client_secret: clientSecret }),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // Zoho reports token errors with HTTP 200 and an `error` field.
  const data = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || data.error || !data.access_token) {
    const code = typeof data.error === "string" ? data.error.slice(0, 60) : `HTTP ${res.status}`;
    console.error("[zoho] token request failed:", code);
    return { error: code };
  }
  return data;
}

async function revokeToken(dataCenter: string, token: string): Promise<boolean> {
  try {
    const res = await fetch(`${hosts(dataCenter).accounts}/oauth/v2/token/revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.error("[zoho] revoke failed:", res.status);
    return res.ok;
  } catch {
    console.error("[zoho] revoke request failed");
    return false;
  }
}

type ZohoEnvelope<T> = {
  status?: { code?: number; description?: string };
  data?: T;
};

class ZohoApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function readEnvelope<T>(res: Response, what: string): Promise<T> {
  const json = (await res.json().catch(() => null)) as ZohoEnvelope<T> | null;
  const code = json?.status?.code ?? res.status;
  if (res.ok && json && code >= 200 && code < 300) return json.data as T;

  const detail = json?.data as { errorCode?: unknown; moreInfo?: unknown } | undefined;
  const info = [detail?.errorCode, detail?.moreInfo]
    .filter((v): v is string => typeof v === "string")
    .join(": ")
    .slice(0, 200);
  console.error(`[zoho] ${what} failed:`, code, info);
  if (code === 401) throw new ZohoApiError(code, RECONNECT);
  if (code === 403) {
    throw new ZohoApiError(code, "Zoho refused this request. Your Zoho plan or admin settings may block API access.");
  }
  if (code === 429) throw new ZohoApiError(code, "Zoho is limiting requests right now. Try again in a few minutes.");
  throw new ZohoApiError(code, `Zoho couldn't ${what}${info ? ` (${info})` : ""}.`);
}

function apiHeaders(accessToken: string): Record<string, string> {
  return {
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: `Zoho-oauthtoken ${accessToken}`,
  };
}

async function getApi<T>(dataCenter: string, accessToken: string, path: string, what: string): Promise<T> {
  const res = await fetch(`${hosts(dataCenter).mail}${path}`, {
    headers: apiHeaders(accessToken),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return readEnvelope<T>(res, what);
}

type ZohoAccount = {
  accountId?: string | number;
  type?: string;
  enabled?: boolean;
  mailboxAddress?: string;
  primaryEmailAddress?: string;
  emailAddress?: { isPrimary?: boolean; mailId?: string }[];
  sendMailDetails?: { fromAddress?: string; signatureId?: string | number }[];
};

type ZohoSignature = { id?: string | number; content?: string };

function expiryFrom(seconds: number | undefined): string {
  return new Date(Date.now() + (seconds && seconds > 0 ? seconds : 3600) * 1000).toISOString();
}

type StoredConnection = {
  email: string;
  account_id: string;
  data_center: string;
  access_token_encrypted: string;
  refresh_token_encrypted: string;
  expires_at: string;
};

async function loadConnection(): Promise<StoredConnection | null> {
  const { data, error } = await supabase
    .from(TABLE)
    .select("email, account_id, data_center, access_token_encrypted, refresh_token_encrypted, expires_at")
    .eq("id", ROW_ID)
    .maybeSingle();
  if (error) {
    console.error("[zoho] could not load connection:", error.message);
    throw new Error("Couldn't load the Zoho Mail connection.");
  }
  return data as StoredConnection | null;
}

export async function connectZoho(code: string, location: string | null, requestUrl: string): Promise<void> {
  const dataCenter = location?.trim().toLowerCase() || defaultDataCenter();
  const tokens = await requestToken(dataCenter, {
    code,
    grant_type: "authorization_code",
    redirect_uri: redirectUri(requestUrl),
  });
  if (!tokens.access_token) throw new Error("Zoho didn't accept the connection.");
  if (!tokens.refresh_token) throw new Error("Zoho didn't return a long-lived token.");

  try {
    if (tokens.scope) {
      const granted = new Set(
        tokens.scope
          .toLowerCase()
          .split(/[\s,]+/)
          .filter((s) => s.startsWith("zohomail."))
      );
      const expected = SCOPES.map((s) => s.toLowerCase());
      if (granted.size !== expected.length || !expected.every((s) => granted.has(s))) {
        throw new Error("Zoho granted different permissions than requested.");
      }
    }

    const accounts = await getApi<ZohoAccount[]>(dataCenter, tokens.access_token, "/api/accounts", "load the account");
    const account = (Array.isArray(accounts) ? accounts : []).find(
      (a) => a.type === "ZOHO_ACCOUNT" && a.enabled !== false && a.accountId
    );
    const email =
      account?.mailboxAddress ||
      account?.emailAddress?.find((e) => e.isPrimary)?.mailId ||
      account?.primaryEmailAddress;
    if (!account || !email) throw new Error("No Zoho mailbox was found for this login.");

    const previous = await loadConnection();
    const { error } = await supabase.from(TABLE).upsert({
      id: ROW_ID,
      email,
      account_id: String(account.accountId),
      data_center: dataCenter,
      access_token_encrypted: encryptToken(tokens.access_token),
      refresh_token_encrypted: encryptToken(tokens.refresh_token),
      expires_at: expiryFrom(tokens.expires_in),
      updated_at: new Date().toISOString(),
    });
    if (error) {
      console.error("[zoho] could not save connection:", error.message);
      throw new Error("Couldn't save the Zoho Mail connection.");
    }
    if (previous) {
      try {
        const old = decryptToken(previous.refresh_token_encrypted);
        if (old !== tokens.refresh_token) await revokeToken(previous.data_center, old);
      } catch {
        // The old token is unreadable, so there is nothing to revoke.
      }
    }
  } catch (err) {
    await revokeToken(dataCenter, tokens.refresh_token);
    throw err;
  }
}

/** The only connection details that may be shown in the browser. */
export async function getZohoStatus(): Promise<{ connected: boolean; email: string | null; configured: boolean }> {
  const configured = zohoConfigured();
  const { data, error } = await supabase.from(TABLE).select("email").eq("id", ROW_ID).maybeSingle();
  if (error || !data?.email) return { connected: false, email: null, configured };
  return { connected: true, email: data.email as string, configured };
}

/** Returns whether Zoho confirmed that access was cancelled. */
export async function disconnectZoho(): Promise<{ revoked: boolean }> {
  const connection = await loadConnection();
  if (!connection) return { revoked: true };
  let revoked = false;
  try {
    revoked = await revokeToken(connection.data_center, decryptToken(connection.refresh_token_encrypted));
  } catch {
    revoked = false;
  }
  const { error } = await supabase.from(TABLE).delete().eq("id", ROW_ID);
  if (error) {
    console.error("[zoho] could not remove connection:", error.message);
    throw new Error("Couldn't disconnect Zoho Mail.");
  }
  return { revoked };
}

export async function isZohoConnected(): Promise<boolean> {
  return (await getZohoStatus()).connected;
}

async function accessTokenFor(connection: StoredConnection): Promise<string> {
  if (new Date(connection.expires_at).getTime() > Date.now() + 60_000) {
    return decryptToken(connection.access_token_encrypted);
  }
  const tokens = await requestToken(connection.data_center, {
    grant_type: "refresh_token",
    refresh_token: decryptToken(connection.refresh_token_encrypted),
  });
  if (!tokens.access_token) {
    throw new Error(
      tokens.error === "invalid_code" || tokens.error === "invalid_token"
        ? RECONNECT
        : "Couldn't reach Zoho Mail. Try again in a few minutes."
    );
  }
  const { error } = await supabase
    .from(TABLE)
    .update({
      access_token_encrypted: encryptToken(tokens.access_token),
      expires_at: expiryFrom(tokens.expires_in),
      updated_at: new Date().toISOString(),
    })
    .eq("id", ROW_ID)
    .eq("refresh_token_encrypted", connection.refresh_token_encrypted);
  if (error) console.error("[zoho] could not cache refreshed token:", error.message);
  return tokens.access_token;
}

/** The signature linked to the sending address, else the first one. Never blocks a draft. */
async function loadSignature(connection: StoredConnection, accessToken: string): Promise<string | null> {
  try {
    const [accounts, signatures] = await Promise.all([
      getApi<ZohoAccount[]>(connection.data_center, accessToken, "/api/accounts", "load the account"),
      getApi<ZohoSignature[]>(connection.data_center, accessToken, "/api/accounts/signature", "load the signature"),
    ]);
    const list = (Array.isArray(signatures) ? signatures : []).filter((s) => s.content?.trim());
    const account = (Array.isArray(accounts) ? accounts : []).find(
      (a) => String(a.accountId) === connection.account_id
    );
    const linked = account?.sendMailDetails?.find(
      (d) => d.fromAddress?.toLowerCase() === connection.email.toLowerCase()
    )?.signatureId;
    const match = list.find((s) => linked != null && String(s.id) === String(linked));
    return (match ?? list[0])?.content ?? null;
  } catch {
    return null;
  }
}

/** Saves a draft in the shared mailbox. Makes one attempt and never retries. */
export async function saveZohoDraft(draft: OpeningEmailDraft): Promise<void> {
  const connection = await loadConnection();
  if (!connection) throw new Error(ZOHO_NOT_CONNECTED);

  buildZohoDraftPayload(connection.email, draft); // Fail on missing recipients before calling Zoho.
  const accessToken = await accessTokenFor(connection);
  const signature = await loadSignature(connection, accessToken);
  const body = serializeZohoDraft(buildZohoDraftPayload(connection.email, draft, signature));

  let res: Response;
  try {
    res = await fetch(
      `${hosts(connection.data_center).mail}/api/accounts/${encodeURIComponent(connection.account_id)}/messages`,
      {
        method: "POST",
        headers: apiHeaders(accessToken),
        body,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
  } catch {
    console.error("[zoho] draft request did not complete");
    throw new Error("Zoho didn't respond. Check your Zoho Drafts folder before trying again.");
  }

  try {
    await readEnvelope<unknown>(res, "save the draft");
  } catch (err) {
    if (err instanceof ZohoApiError && err.status === 401) {
      // Force a refresh on the next attempt.
      await supabase
        .from(TABLE)
        .update({ expires_at: new Date(0).toISOString() })
        .eq("id", ROW_ID)
        .eq("refresh_token_encrypted", connection.refresh_token_encrypted);
      throw new Error("The Zoho Mail session expired. Try again, or reconnect Zoho Mail in Settings.");
    }
    throw err;
  }
}
