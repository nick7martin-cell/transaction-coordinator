import { supabase } from "@/lib/supabase";
import { isRemovableWorkspace, requireWriteWorkspace } from "@/lib/workspace";
import type { Workspace, WorkspaceRemovalInfo } from "@/lib/workspace-types";

/** Only the client workspace currently open can be deleted or archived. */
export async function requireRemovableWorkspace(
  req: Request,
  id: string
): Promise<{ workspace: Workspace } | { error: Response }> {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write;
  if (id !== write.workspace.id) {
    return {
      error: Response.json(
        { error: "Workspace changed in another tab. Reload and try again." },
        { status: 409 }
      ),
    };
  }
  if (!isRemovableWorkspace(write.workspace)) {
    return {
      error: Response.json(
        { error: "Team Steady can't be deleted or archived." },
        { status: 403 }
      ),
    };
  }
  return write;
}

async function countRows(table: string, workspaceId: string, optional = false): Promise<number> {
  const { count, error, status } = await supabase
    .from(table)
    .select("workspace_id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  if (optional && status === 404) return 0;
  if (error) throw new Error(error.message || `Could not check ${table}`);
  return count ?? 0;
}

/** Mirrors delete_empty_client_workspace in supabase-workspaces-archive.sql. */
export async function loadRemovalInfo(workspaceId: string): Promise<WorkspaceRemovalInfo> {
  const [deals, transactions, meta, income, review, contactCount, gmail] = await Promise.all([
    countRows("extractions", workspaceId),
    countRows("transactions", workspaceId),
    countRows("transaction_meta", workspaceId),
    countRows("income_tracker", workspaceId),
    countRows("review_queue", workspaceId, true),
    countRows("contacts", workspaceId),
    countRows("gmail_integration", workspaceId),
  ]);
  return {
    dealCount: deals,
    contactCount,
    hasGmail: gmail > 0,
    canDelete: deals + transactions + meta + income + review === 0,
  };
}
