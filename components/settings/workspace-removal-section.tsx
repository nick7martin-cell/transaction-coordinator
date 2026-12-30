"use client";

import { useCallback, useEffect, useState } from "react";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { workspaceFetch } from "@/lib/workspace-fetch";
import { TEAM_STEADY_WORKSPACE_ID } from "@/lib/workspace-ids";
import type { WorkspaceRemovalInfo } from "@/lib/workspace-types";

const sectionCls = "rounded-2xl border border-slate-200/80 bg-white shadow-sm overflow-hidden";
const plainBtn =
  "rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

async function send(url: string, method: string, fallback: string, body?: unknown) {
  const res = await workspaceFetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || fallback);
  }
}

export function RemoveWorkspaceSection() {
  const { workspace } = useWorkspace();
  const id = workspace?.type === "client" && workspace.id !== TEAM_STEADY_WORKSPACE_ID ? workspace.id : null;
  const [info, setInfo] = useState<WorkspaceRemovalInfo | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const res = await workspaceFetch(`/api/workspaces/${id}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setInfo(data);
    } catch {
      setError("Could not check this workspace. Reload and try again.");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!id || !workspace) return null;
  const canDelete = info?.canDelete === true;

  async function startConfirm() {
    setError(null);
    // Contacts may have changed on this page since it loaded.
    await load();
    setConfirming(true);
  }

  async function confirmRemoval() {
    setBusy(true);
    setError(null);
    try {
      if (canDelete) {
        await send(`/api/workspaces/${id}`, "DELETE", "Could not delete this workspace.", { confirm: true });
      } else {
        await send(`/api/workspaces/${id}/archive`, "POST", "Could not archive this workspace.");
      }
      window.location.assign("/settings");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setConfirming(false);
      setBusy(false);
      await load();
    }
  }

  const removed = new Intl.ListFormat("en-US").format([
    "settings",
    ...(info?.contactCount ? [plural(info.contactCount, "saved contact")] : []),
    ...(info?.hasGmail ? ["Gmail connection"] : []),
  ]);

  return (
    <section className={sectionCls} aria-label="Remove workspace">
      <div className="border-b border-slate-100 px-6 py-4">
        <h2 className="text-base font-semibold text-slate-900">
          {!info ? "Remove workspace" : canDelete ? "Delete workspace" : "Archive workspace"}
        </h2>
        <p className="text-sm text-slate-500 mt-0.5">
          {!info
            ? error ? "" : "Checking this workspace…"
            : canDelete
              ? "This workspace has no deals or billing, so it can be permanently deleted."
              : `This workspace has ${info.dealCount ? plural(info.dealCount, "deal") : "deal or billing history"}, so it can only be archived. Archiving hides it from the workspace switcher and keeps everything in it.`}
        </p>
      </div>
      <div className="space-y-3 px-6 py-4">
        {info && !confirming && (
          <button
            type="button"
            onClick={() => void startConfirm()}
            className={
              canDelete
                ? "rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
                : plainBtn
            }
          >
            {canDelete ? "Delete workspace" : "Archive workspace"}
          </button>
        )}
        {info && confirming && (
          <div
            role="alertdialog"
            aria-label="Confirm"
            className={`space-y-3 rounded-xl border p-4 ${canDelete ? "border-red-200 bg-red-50" : "border-slate-200 bg-slate-50"}`}
          >
            <p className="text-sm text-slate-900">
              {canDelete
                ? `Permanently delete ${workspace.name}? Its ${removed} will be removed. This can't be undone.`
                : `Archive ${workspace.name}? You can restore it anytime from Settings.`}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                autoFocus
                disabled={busy}
                onClick={() => setConfirming(false)}
                className={`${plainBtn} bg-white`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmRemoval()}
                className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${canDelete ? "bg-red-600 hover:bg-red-700" : "bg-slate-900 hover:bg-slate-800"}`}
              >
                {canDelete
                  ? busy ? "Deleting…" : "Yes, delete permanently"
                  : busy ? "Archiving…" : "Yes, archive"}
              </button>
            </div>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
    </section>
  );
}

export function ArchivedWorkspacesSection() {
  const { archivedWorkspaces, refresh } = useWorkspace();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (archivedWorkspaces.length === 0) return null;

  async function restore(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await send(`/api/workspaces/${id}/archive`, "DELETE", "Could not restore this workspace.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not restore this workspace.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className={sectionCls} aria-label="Archived workspaces">
      <div className="border-b border-slate-100 px-6 py-4">
        <h2 className="text-base font-semibold text-slate-900">Archived workspaces</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          These are hidden from the workspace switcher. Restoring one brings back its deals and billing.
        </p>
      </div>
      <ul className="divide-y divide-slate-100">
        {archivedWorkspaces.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3 px-6 py-3">
            <span className="flex min-w-0 items-center gap-2.5 text-sm font-medium text-slate-900">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} aria-hidden />
              <span className="truncate">{item.name}</span>
            </span>
            <button
              type="button"
              disabled={busyId != null}
              aria-label={`Restore ${item.name}`}
              onClick={() => void restore(item.id)}
              className={plainBtn}
            >
              {busyId === item.id ? "Restoring…" : "Restore"}
            </button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="px-6 pb-4 text-sm text-red-700">{error}</p>}
    </section>
  );
}
