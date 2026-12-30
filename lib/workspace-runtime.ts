import { AsyncLocalStorage } from "node:async_hooks";
import { registerServerTeamDefaultsCheck } from "@/lib/team-defaults";
import type { Workspace } from "@/lib/workspace-types";

const storage = new AsyncLocalStorage<Workspace>();

registerServerTeamDefaultsCheck(() => {
  const workspace = storage.getStore();
  return !workspace || workspace.type === "team";
});

export function runWithWorkspace<T>(workspace: Workspace, fn: () => T): T {
  return storage.run(workspace, fn);
}

export function getServerWorkspace(): Workspace | null {
  return storage.getStore() ?? null;
}
