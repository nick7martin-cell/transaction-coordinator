import { supabase } from "@/lib/supabase";
import type { Contact } from "@/lib/types";
import { requireWriteWorkspace } from "@/lib/workspace";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write.error;

  const { id } = await params;
  const body = await req.json();
  const { type, company_name, contact_name, email, phone } = body;

  const { data, error } = await supabase
    .from("contacts")
    .update({ type, company_name, contact_name, email: email || null, phone: phone || null })
    .eq("id", id)
    .eq("workspace_id", write.workspace.id)
    .select()
    .maybeSingle();

  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!data) return Response.json({ error: "Contact not found" }, { status: 404 });
  return Response.json({ contact: data as Contact });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write.error;

  const { id } = await params;
  const { data, error } = await supabase
    .from("contacts")
    .delete()
    .eq("id", id)
    .eq("workspace_id", write.workspace.id)
    .select("id")
    .maybeSingle();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!data) return Response.json({ error: "Contact not found" }, { status: 404 });
  return Response.json({ success: true });
}
