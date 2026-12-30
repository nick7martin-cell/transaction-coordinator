import { parseNullableFee } from "@/lib/client-fees";
import { supabase } from "@/lib/supabase";
import {
  activateTeamSteady,
  mapWorkspace,
  requireWriteWorkspace,
} from "@/lib/workspace";
import { loadRemovalInfo, requireRemovableWorkspace } from "@/lib/workspace-removal";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write.error;

  const { id } = await params;
  if (id !== write.workspace.id) {
    return Response.json(
      { error: "Workspace changed in another tab. Reload and try again." },
      { status: 409 }
    );
  }
  if (write.workspace.type !== "client") {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const body = (await req.json()) as Record<string, unknown>;
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

  for (const key of ["agent_name", "email", "phone", "brokerage"] as const) {
    if (key in body) {
      const value = body[key];
      patch[key] = typeof value === "string" ? value.trim() || null : null;
    }
  }
  if ("agent_name" in patch && !patch.agent_name) {
    return Response.json({ error: "Agent name is required" }, { status: 400 });
  }
  if (typeof patch.agent_name === "string" && patch.agent_name) {
    patch.name = patch.agent_name;
  }

  for (const key of ["contract_to_close_fee", "dual_side_fee"] as const) {
    if (key in body) {
      const fee = parseNullableFee(body[key]);
      if (fee === undefined) {
        return Response.json({ error: "Enter a valid fee, or leave it blank" }, { status: 400 });
      }
      patch[key] = fee;
    }
  }

  const { data, error } = await supabase
    .from("workspaces")
    .update(patch)
    .eq("id", id)
    .eq("type", "client")
    .select()
    .maybeSingle();

  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!data) return Response.json({ error: "Workspace not found" }, { status: 404 });
  return Response.json({ workspace: mapWorkspace(data as Record<string, unknown>) });
}

/** Whether this client workspace can be deleted or only archived. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const target = await requireRemovableWorkspace(req, id);
  if ("error" in target) return target.error;
  try {
    return Response.json(await loadRemovalInfo(id), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Could not check this workspace" },
      { status: 500 }
    );
  }
}

/** Permanently deletes an empty client workspace. */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const target = await requireRemovableWorkspace(req, id);
  if ("error" in target) return target.error;
  const body = (await req.json().catch(() => ({}))) as { confirm?: unknown };
  if (body.confirm !== true) {
    return Response.json({ error: "Confirm before deleting this workspace." }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("delete_empty_client_workspace", {
    target_id: id,
  });
  if (error) {
    console.error("[workspaces] delete failed", error.message);
    return Response.json({ error: "Could not delete this workspace." }, { status: 500 });
  }
  if (data === "not_empty") {
    return Response.json(
      { error: "This workspace has deals or billing, so it can only be archived." },
      { status: 409 }
    );
  }
  if (data === "protected") {
    return Response.json({ error: "Team Steady can't be deleted." }, { status: 403 });
  }
  if (data !== "deleted") {
    return Response.json({ error: "Workspace not found" }, { status: 404 });
  }

  await activateTeamSteady();
  return Response.json({ success: true });
}
