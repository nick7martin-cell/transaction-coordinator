"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, Mail } from "lucide-react";
import { workspaceFetch } from "@/lib/workspace-fetch";

type Status = { connected: boolean; email: string | null; configured: boolean };

const BANNERS: Record<string, string> = {
  connected: "Zoho Mail is connected for all client workspaces.",
  denied: "Zoho Mail wasn't connected because access was declined.",
  error: "Zoho Mail connection failed. Please try again.",
};

const plainBtn =
  "inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50";

export function ZohoSection() {
  const result = useSearchParams().get("zoho");
  const [status, setStatus] = useState<Status | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await workspaceFetch("/api/auth/zoho/status", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error();
      setStatus({ connected: !!data.connected, email: data.email ?? null, configured: !!data.configured });
    } catch {
      setStatus({ connected: false, email: null, configured: false });
      setBanner("Couldn't check the Zoho Mail connection. Reload and try again.");
    }
  }, []);

  useEffect(() => {
    if (result && BANNERS[result]) setBanner(BANNERS[result]);
    void load();
  }, [load, result]);

  async function disconnect() {
    setBusy(true);
    try {
      const res = await workspaceFetch("/api/auth/zoho/status", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      window.history.replaceState(null, "", "/settings");
      setBanner(
        data.revoked
          ? "Zoho Mail is disconnected."
          : "Zoho Mail is disconnected here, but Zoho didn't confirm it. Remove Handled under Connected Apps in your Zoho account."
      );
      setStatus((s) => (s ? { ...s, connected: false, email: null } : s));
    } catch {
      setBanner("Couldn't disconnect Zoho Mail. Please try again.");
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <section aria-label="Zoho Mail" className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="border-b border-slate-100 px-6 py-4">
        <div className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-slate-500" />
          <h2 className="text-base font-semibold text-slate-900">Zoho Mail</h2>
        </div>
        <p className="text-sm text-slate-500 mt-1">
          All client workspaces share this account. Handled only saves drafts there and never sends email.
        </p>
      </div>

      <div className="px-6 py-5">
        {banner && (
          <p role="status" className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            {banner}
          </p>
        )}

        {!status ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking connection…
          </div>
        ) : status.connected ? (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900">
                {confirming ? "Disconnect for all client workspaces?" : "Connected"}
              </p>
              <p className="mt-0.5 truncate text-sm text-slate-500">{status.email}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {confirming ? (
                <>
                  <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={plainBtn}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void disconnect()}
                    className="inline-flex h-10 items-center justify-center rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    {busy ? "Disconnecting…" : "Yes, disconnect"}
                  </button>
                </>
              ) : (
                <>
                  {status.configured && (
                    <a href="/api/auth/zoho" className={plainBtn}>
                      Reconnect
                    </a>
                  )}
                  <button type="button" onClick={() => setConfirming(true)} className={plainBtn}>
                    Disconnect
                  </button>
                </>
              )}
            </div>
          </div>
        ) : status.configured ? (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">Connect once to create drafts from any client workspace.</p>
            <a
              href="/api/auth/zoho"
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
            >
              Connect Zoho Mail
            </a>
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            Zoho Mail isn&apos;t set up yet. Add the Zoho Client ID and Client Secret to the server settings first.
          </p>
        )}
      </div>
    </section>
  );
}
