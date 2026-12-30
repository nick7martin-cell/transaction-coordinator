import { parseNullableFee } from "@/lib/client-fees";
import { supabase } from "@/lib/supabase";
import { mapWorkspace, requireWriteWorkspace } from "@/lib/workspace";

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
