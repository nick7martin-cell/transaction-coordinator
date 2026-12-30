import type { Workspace } from "@/lib/workspace-types";

let clientWorkspace: Workspace | null = null;

export function setClientWorkspace(workspace: Workspace | null): void {
  clientWorkspace = workspace;
}

export function getClientWorkspace(): Workspace | null {
  return clientWorkspace;
}
