import {
  buildIncomeRows,
} from "@/lib/income-tracker";
import {
  loadIncomeTrackerState,
  manualEntriesForYear,
} from "@/lib/income-store";
import { loadTransactionIncomeInputs } from "@/lib/load-transaction-income-inputs";
import { computeTeamYearStats } from "@/lib/team-stats";

export const dynamic = "force-dynamic";

export async function GET() {
  const year = new Date().getFullYear();

  try {
    const [inputs, trackerState] = await Promise.all([
      loadTransactionIncomeInputs(),
      loadIncomeTrackerState(),
    ]);

    const rows = buildIncomeRows(
      inputs,
      trackerState.keys,
      year,
      manualEntriesForYear(year),
      trackerState.closeDateOverrides
    );

    return Response.json(
      { stats: computeTeamYearStats(rows, year, inputs) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to load team stats" },
      { status: 500 }
    );
  }
}
