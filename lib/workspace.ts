import { cookies } from "next/headers";
import { supabase } from "@/lib/supabase";
import {
  TEAM_STEADY_WORKSPACE_ID,
  WORKSPACE_COOKIE,
  WORKSPACE_HEADER,
} from "@/lib/workspace-ids";
import { runWithWorkspace } from "@/lib/workspace-runtime";
import "@/lib/workspace-runtime";
import type { Workspace } from "@/lib/workspace-types";

// "*" keeps the app working if the code is deployed before archived_at exists.
// mapWorkspace decides which fields leave the server.
const WORKSPACE_SELECT = "*";

function asNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function mapWorkspace(row: Record<string, unknown>): Workspace {
  return {
    id: String(row.id),
    type: row.type === "client" ? "client" : "team",
    name: String(row.name ?? ""),
    color: String(row.color ?? "#1d4ed8"),
    agent_name: (row.agent_name as string | null) ?? null,
    email: (row.email as string | null) ?? null,
    phone: (row.phone as string | null) ?? null,
    brokerage: (row.brokerage as string | null) ?? null,
    contract_to_close_fee: asNumber(row.contract_to_close_fee),
    dual_side_fee: asNumber(row.dual_side_fee),
    uses_remax_worksheet: row.uses_remax_worksheet === true,
    archived_at: (row.archived_at as string | null) ?? null,
  };
}

/** Workspaces shown in the switcher. */
export async function listWorkspaces(): Promise<Workspace[]> {
  return (await listAllWorkspaces()).filter((w) => !w.archived_at);
}

/** Active and archived workspaces. */
export async function listAllWorkspaces(): Promise<Workspace[]> {
  const { data, error } = await supabase
    .from("workspaces")
    .select(WORKSPACE_SELECT)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => mapWorkspace(row as Record<string, unknown>));
}

/** Loads a usable workspace. Archived workspaces are treated as missing. */
export async function loadWorkspaceById(id: string): Promise<Workspace | null> {
  const workspace = await loadAnyWorkspaceById(id);
  return workspace && !workspace.archived_at ? workspace : null;
}

export async function loadAnyWorkspaceById(id: string): Promise<Workspace | null> {
  const { data, error } = await supabase
    .from("workspaces")
    .select(WORKSPACE_SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapWorkspace(data as Record<string, unknown>) : null;
}

export async function getActiveWorkspace(): Promise<Workspace> {
  const cookieStore = await cookies();
  const preferred = cookieStore.get(WORKSPACE_COOKIE)?.value?.trim();
  if (preferred) {
    const match = await loadWorkspaceById(preferred);
    if (match) return match;
  }
  const team = await loadWorkspaceById(TEAM_STEADY_WORKSPACE_ID);
  if (!team) {
    throw new Error(
      "Team Steady workspace is missing. Run supabase-workspaces-phase1.sql first."
    );
  }
  return team;
}

export async function withActiveWorkspace<T>(
  fn: (workspace: Workspace) => Promise<T>
): Promise<T> {
  const workspace = await getActiveWorkspace();
  return runWithWorkspace(workspace, () => fn(workspace));
}

export function workspaceCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  };
}

export async function requireWriteWorkspace(
  req: Request
): Promise<{ workspace: Workspace } | { error: Response }> {
  const workspace = await getActiveWorkspace();
  const submitted = req.headers.get(WORKSPACE_HEADER)?.trim();
  if (!submitted || submitted !== workspace.id) {
    return {
      error: Response.json(
        {
          error:
            "Workspace changed in another tab. Reload and try again.",
        },
        { status: 409 }
      ),
    };
  }
  return { workspace };
}

export function isRemovableWorkspace(workspace: Workspace): boolean {
  return workspace.type === "client" && workspace.id !== TEAM_STEADY_WORKSPACE_ID;
}

export async function activateTeamSteady(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(WORKSPACE_COOKIE, TEAM_STEADY_WORKSPACE_ID, workspaceCookieOptions());
}

export function isTeamWorkspace(workspace: Workspace): boolean {
  return workspace.type === "team";
}
