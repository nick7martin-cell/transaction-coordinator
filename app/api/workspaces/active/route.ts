import { cookies } from "next/headers";
import { WORKSPACE_COOKIE } from "@/lib/workspace-ids";
import {
  loadWorkspaceById,
  requireWriteWorkspace,
  workspaceCookieOptions,
} from "@/lib/workspace";

export async function POST(req: Request) {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write.error;

  const body = (await req.json()) as { workspaceId?: string };
  const workspaceId = body.workspaceId?.trim();
  if (!workspaceId) {
    return Response.json({ error: "workspaceId is required" }, { status: 400 });
  }

  const workspace = await loadWorkspaceById(workspaceId);
  if (!workspace) {
    return Response.json({ error: "Workspace not found" }, { status: 404 });
  }

  const cookieStore = await cookies();
  cookieStore.set(WORKSPACE_COOKIE, workspace.id, workspaceCookieOptions());
  return Response.json({ workspace });
}
