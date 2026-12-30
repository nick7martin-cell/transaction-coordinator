import { supabase } from "@/lib/supabase";
import {
  activateTeamSteady,
  isRemovableWorkspace,
  loadAnyWorkspaceById,
  requireWriteWorkspace,
} from "@/lib/workspace";
import { requireRemovableWorkspace } from "@/lib/workspace-removal";

type Context = { params: Promise<{ id: string }> };

async function setArchived(id: string, archived: boolean): Promise<Response | null> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("workspaces")
    .update({ archived_at: archived ? now : null, updated_at: now })
    .eq("id", id)
    .eq("type", "client")
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[workspaces] archive update failed", error.message);
    return Response.json(
      { error: archived ? "Could not archive this workspace." : "Could not restore this workspace." },
      { status: 500 }
    );
  }
  if (!data) return Response.json({ error: "Workspace not found" }, { status: 404 });
  return null;
}

/** Archive the open client workspace. Its deals and billing are kept. */
export async function POST(req: Request, { params }: Context) {
  const { id } = await params;
  const target = await requireRemovableWorkspace(req, id);
  if ("error" in target) return target.error;

  const failure = await setArchived(id, true);
  if (failure) return failure;
  await activateTeamSteady();
  return Response.json({ success: true });
}

/** Restore an archived workspace. Allowed from any workspace, since archived ones can't be opened. */
export async function DELETE(req: Request, { params }: Context) {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write.error;
  const { id } = await params;

  const workspace = await loadAnyWorkspaceById(id).catch(() => null);
  if (!workspace) return Response.json({ error: "Workspace not found" }, { status: 404 });
  if (!isRemovableWorkspace(workspace)) {
    return Response.json({ error: "Team Steady can't be deleted or archived." }, { status: 403 });
  }

  const failure = await setArchived(id, false);
  if (failure) return failure;
  return Response.json({ success: true });
}
