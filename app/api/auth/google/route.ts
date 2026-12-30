import { getGoogleAuthUrl } from "@/lib/gmail/oauth-client";
import { withActiveWorkspace } from "@/lib/workspace";

export async function GET() {
  try {
    return withActiveWorkspace(async (workspace) => {
      const url = getGoogleAuthUrl(workspace.id);
      return Response.redirect(url);
    });
  } catch (err) {
    console.error("[gmail] auth redirect failed", err);
    return Response.json(
      { error: "Gmail OAuth is not configured" },
      { status: 500 }
    );
  }
}
