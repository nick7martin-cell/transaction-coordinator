"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { workspaceFetch } from "@/lib/workspace-fetch";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/components/workspace/workspace-provider";

export function WorkspaceSwitcher() {
  const { workspace, workspaces, switchWorkspace } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  function close(returnFocus = false) {
    setOpen(false);
    setAdding(false);
    setError(null);
    if (returnFocus) triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) close();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") close(true);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open && !adding) {
      menuRef.current
        ?.querySelector<HTMLButtonElement>('[aria-checked="true"]')
        ?.focus({ preventScroll: true });
    }
  }, [open, adding]);

  function onMenuKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(menuRef.current?.querySelectorAll("button") ?? []);
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const step = e.key === "ArrowDown" ? 1 : -1;
    items[(index + step + items.length) % items.length]?.focus();
  }

  async function addAgent(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await workspaceFetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent_name: name.trim(), email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.workspace?.id) {
        setError(data.error || "Could not create workspace");
        setSaving(false);
        return;
      }
      await switchWorkspace(data.workspace.id);
    } catch {
      setError("Could not create workspace");
    }
    setSaving(false);
  }

  if (!workspace) return null;

  const itemCls =
    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm outline-none hover:bg-line/60 focus-visible:bg-line/60";
  const inputCls =
    "w-full rounded-lg border border-line px-2.5 py-2 text-sm text-ink outline-none focus:border-brand";

  return (
    <div ref={rootRef} className="relative z-40 px-2 pb-3 xl:px-3">
      <p className="hidden xl:block text-[11px] font-semibold uppercase tracking-wider text-ink-mute mb-1.5">
        Workspace
      </p>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Active workspace: ${workspace.name}`}
        data-workspace-id={workspace.id}
        title={workspace.name}
        onClick={() => (open ? close() : setOpen(true))}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface px-2 py-2.5 shadow-card transition-colors hover:border-ink-mute/60 xl:justify-start xl:px-3"
      >
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
          style={{ backgroundColor: workspace.color }}
          aria-hidden
        >
          {workspace.name.trim().charAt(0).toUpperCase()}
        </span>
        <span className="hidden min-w-0 flex-1 truncate text-left text-sm font-semibold text-ink xl:block">
          {workspace.name}
        </span>
        <ChevronsUpDown className="hidden h-4 w-4 shrink-0 text-ink-mute xl:block" aria-hidden />
      </button>

      {open && (
        <div className="absolute left-2 top-full -mt-1.5 w-64 rounded-xl border border-line bg-surface p-1.5 shadow-lg xl:left-3">
          {adding ? (
            <form onSubmit={(e) => void addAgent(e)} className="space-y-2.5 p-2">
              <p className="text-sm font-semibold text-ink">New agent workspace</p>
              <input
                autoFocus
                required
                aria-label="Agent name"
                placeholder="Agent name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputCls}
              />
              <input
                type="email"
                aria-label="Agent email"
                placeholder="Agent email (optional)"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
              {error && <p role="alert" className="text-xs text-danger-ink">{error}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAdding(false);
                    setError(null);
                  }}
                  className="rounded-lg px-3 py-1.5 text-sm text-ink-soft hover:bg-line/60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !name.trim()}
                  className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                >
                  {saving ? "Creating…" : "Create"}
                </button>
              </div>
            </form>
          ) : (
            <div ref={menuRef} role="menu" aria-label="Workspaces" onKeyDown={onMenuKeyDown}>
              <div className="max-h-72 overflow-y-auto">
                {workspaces.map((item) => {
                  const active = item.id === workspace.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        close(true);
                        if (!active) void switchWorkspace(item.id);
                      }}
                      className={cn(itemCls, active ? "font-semibold text-ink" : "text-ink-soft")}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      {active && <Check className="h-4 w-4 shrink-0" aria-hidden />}
                    </button>
                  );
                })}
              </div>
              <div role="separator" className="my-1.5 border-t border-line" />
              <button
                type="button"
                role="menuitem"
                onClick={() => setAdding(true)}
                className={cn(itemCls, "font-medium text-ink")}
              >
                + Add new agent workspace
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
