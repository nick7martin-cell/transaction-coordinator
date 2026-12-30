import { getClientWorkspace } from "@/lib/workspace-client-store";

let serverUsesTeamDefaults: (() => boolean) | null = null;

export function registerServerTeamDefaultsCheck(fn: () => boolean): void {
  serverUsesTeamDefaults = fn;
}

/** Team Steady roster, title defaults, and canonical email rewrites. */
export function usesTeamSteadyDefaults(): boolean {
  if (typeof window !== "undefined") {
    const workspace = getClientWorkspace();
    return !workspace || workspace.type === "team";
  }
  return serverUsesTeamDefaults ? serverUsesTeamDefaults() : true;
}
