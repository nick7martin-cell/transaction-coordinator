import {
  DEFAULT_CONTRACT_TO_CLOSE_FEE,
  DEFAULT_DUAL_SIDE_FEE,
} from "@/lib/client-fees";
import { supabase } from "@/lib/supabase";
import { WORKSPACE_COLORS } from "@/lib/workspace-ids";
import {
  listAllWorkspaces,
  listWorkspaces,
  mapWorkspace,
  requireWriteWorkspace,
  withActiveWorkspace,
} from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function GET() {
  return withActiveWorkspace(async (workspace) => {
    const all = await listAllWorkspaces();
    return Response.json({
      workspaces: all.filter((w) => !w.archived_at),
      archived: all.filter((w) => w.archived_at),
      active: workspace,
    });
  });
}

export async function POST(req: Request) {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write.error;

  const body = (await req.json()) as Record<string, unknown>;
  const agentName = typeof body.agent_name === "string" ? body.agent_name.trim() : "";
  if (!agentName) {
    return Response.json({ error: "Agent name is required" }, { status: 400 });
  }

  const existing = await listWorkspaces();
  const color =
    WORKSPACE_COLORS[existing.length % WORKSPACE_COLORS.length] ?? "#0f766e";
  const brokerage =
    typeof body.brokerage === "string" ? body.brokerage.trim() || null : null;

  const { data, error } = await supabase
    .from("workspaces")
    .insert({
      id: crypto.randomUUID(),
      type: "client",
      name: agentName,
      color,
      agent_name: agentName,
      email: typeof body.email === "string" ? body.email.trim() || null : null,
      phone: typeof body.phone === "string" ? body.phone.trim() || null : null,
      brokerage,
      contract_to_close_fee: DEFAULT_CONTRACT_TO_CLOSE_FEE,
      dual_side_fee: DEFAULT_DUAL_SIDE_FEE,
      uses_remax_worksheet: false,
    })
    .select()
    .single();

  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ workspace: mapWorkspace(data as Record<string, unknown>) });
}
