import type { ExtractionWorkspaceContext } from "@/lib/extraction-prompt";
import type { Workspace } from "@/lib/workspace-types";

export function extractionContextFor(
  workspace: Workspace
): ExtractionWorkspaceContext {
  return {
    teamDefaults: workspace.type === "team",
    agentName: workspace.agent_name,
    agentEmail: workspace.email,
    brokerage: workspace.brokerage,
  };
}
