import { parseYearParam } from "@/lib/central-time";
import {
  availableIncomeYears,
  buildIncomeRows,
} from "@/lib/income-tracker";
import {
  loadIncomeTrackerState,
  allManualEntries,
} from "@/lib/income-store";
import { loadTransactionIncomeInputs } from "@/lib/load-transaction-income-inputs";
import { computeTeamYearStats } from "@/lib/team-stats";
import { TEAM_STEADY_WORKSPACE_ID } from "@/lib/workspace-ids";
import { withActiveWorkspace } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return withActiveWorkspace(async (workspace) => {
    if (workspace.type !== "team") {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    const year = parseYearParam(new URL(req.url).searchParams.get("year"));
    if (year == null) {
      return Response.json({ error: "Invalid year" }, { status: 400 });
    }

    try {
      const [inputs, trackerState] = await Promise.all([
        loadTransactionIncomeInputs(TEAM_STEADY_WORKSPACE_ID),
        loadIncomeTrackerState(),
      ]);

      const rows = buildIncomeRows(
        inputs,
        trackerState.keys,
        year,
        allManualEntries(),
        trackerState.closeDateOverrides
      );

      return Response.json(
        {
          stats: computeTeamYearStats(rows, year, inputs),
          availableYears: availableIncomeYears(inputs, trackerState.closeDateOverrides),
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to load team stats" },
        { status: 500 }
      );
    }
  });
}
