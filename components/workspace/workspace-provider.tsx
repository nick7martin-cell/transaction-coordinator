"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { setClientWorkspace } from "@/lib/workspace-client-store";
import { workspaceFetch } from "@/lib/workspace-fetch";
import type { Workspace } from "@/lib/workspace-types";

type WorkspaceContextValue = {
  workspace: Workspace | null;
  workspaces: Workspace[];
  archivedWorkspaces: Workspace[];
  loading: boolean;
  refresh: () => Promise<void>;
  switchWorkspace: (workspaceId: string) => Promise<void>;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const onLogin = pathname === "/login";
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [archivedWorkspaces, setArchivedWorkspaces] = useState<Workspace[]>([]);
  const [failed, setFailed] = useState(false);
  // Bumped whenever the session boundary changes so stale responses are ignored.
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++generation.current;
    setFailed(false);
    try {
      const res = await fetch("/api/workspaces", { cache: "no-store" });
      if (current !== generation.current) return;
      if (res.status === 401) {
        setClientWorkspace(null);
        const next = encodeURIComponent(window.location.pathname);
        window.location.replace(`/login?next=${next}`);
        return;
      }
      const data = await res.json();
      if (current !== generation.current) return;
      if (!res.ok || !data.active) throw new Error("Workspace unavailable");
      setClientWorkspace(data.active);
      setWorkspaces(data.workspaces ?? []);
      setArchivedWorkspaces(data.archived ?? []);
      setWorkspace(data.active);
    } catch {
      if (current !== generation.current) return;
      setFailed(true);
    }
  }, []);

  // The root layout survives client-side navigation, so reload the workspace
  // each time the user leaves the login page.
  useEffect(() => {
    if (onLogin) {
      generation.current++;
      setClientWorkspace(null);
      setWorkspace(null);
      setWorkspaces([]);
      setArchivedWorkspaces([]);
      setFailed(false);
      return;
    }
    void refresh();
    return () => {
      generation.current++;
    };
  }, [onLogin, refresh]);

  const switchWorkspace = useCallback(async (workspaceId: string) => {
    const res = await workspaceFetch("/api/workspaces/active", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId }),
    });
    if (!res.ok) return;
    // A deal page belongs to the previous workspace, so leave it.
    if (window.location.pathname.startsWith("/transactions/")) {
      window.location.assign("/transactions");
      return;
    }
    window.location.reload();
  }, []);

  const loading = !workspace && !failed && !onLogin;

  const value = useMemo(
    () => ({ workspace, workspaces, archivedWorkspaces, loading, refresh, switchWorkspace }),
    [workspace, workspaces, archivedWorkspaces, loading, refresh, switchWorkspace]
  );

  // Never render app pages without a known workspace: they would fall back to
  // Team Steady behavior and send writes without a workspace ID.
  if (!onLogin && !workspace) {
    if (failed) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-sm text-ink-mute">
          <p>Could not load your workspace.</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white"
          >
            Try again
          </button>
        </div>
      );
    }
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-ink-mute">
        Loading workspace…
      </div>
    );
  }

  return (
    <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used within WorkspaceProvider");
  }
  return ctx;
}
