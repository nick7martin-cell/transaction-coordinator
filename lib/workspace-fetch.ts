import { WORKSPACE_HEADER } from "@/lib/workspace-ids";
import { getClientWorkspace } from "@/lib/workspace-client-store";

export async function workspaceFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const workspace = getClientWorkspace();
  const headers = new Headers(init?.headers);
  if (workspace?.id) {
    headers.set(WORKSPACE_HEADER, workspace.id);
  }
  return fetch(input, { ...init, headers });
}
