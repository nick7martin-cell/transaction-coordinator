import { saveTokensFromCode } from "@/lib/gmail/oauth-client";
import { readGmailOAuthState } from "@/lib/gmail/oauth-state";
import { loadWorkspaceById } from "@/lib/workspace";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const error = searchParams.get("error");
  const state = searchParams.get("state");

  const settingsUrl = new URL("/settings", req.url);

  if (error) {
    settingsUrl.searchParams.set("gmail", "error");
    return Response.redirect(settingsUrl);
  }

  if (!code) {
    settingsUrl.searchParams.set("gmail", "error");
    return Response.redirect(settingsUrl);
  }

  const workspaceId = readGmailOAuthState(state);
  if (!workspaceId) {
    settingsUrl.searchParams.set("gmail", "error");
    return Response.redirect(settingsUrl);
  }

  try {
    const workspace = await loadWorkspaceById(workspaceId);
    if (!workspace || workspace.type !== "team") {
      settingsUrl.searchParams.set("gmail", "error");
      return Response.redirect(settingsUrl);
    }
    const email = await saveTokensFromCode(code, workspace.id);
    settingsUrl.searchParams.set("gmail", "connected");
    settingsUrl.searchParams.set("email", email);
    return Response.redirect(settingsUrl);
  } catch (err) {
    console.error("[gmail] OAuth callback failed", err);
    settingsUrl.searchParams.set("gmail", "error");
    return Response.redirect(settingsUrl);
  }
}
