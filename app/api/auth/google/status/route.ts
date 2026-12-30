import { getGmailConnectionStatus } from "@/lib/gmail/oauth-client";
import { withActiveWorkspace } from "@/lib/workspace";

export async function GET() {
  try {
    return withActiveWorkspace(async (workspace) => {
      if (workspace.type !== "team") {
        return Response.json({ connected: false, email: null });
      }
      const status = await getGmailConnectionStatus(workspace.id);
      return Response.json(status);
    });
  } catch (err) {
    console.error("[gmail] status check failed", err);
    return Response.json({ connected: false, email: null });
  }
}
