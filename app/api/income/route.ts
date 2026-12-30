import {
  availableIncomeYears,
  buildIncomeRows,
  computeIncomeSummary,
} from "@/lib/income-tracker";
import {
  allManualEntries,
  ensure2026PaidKeysSeeded,
  loadIncomeTrackerState,
  loadPaidKeys,
  manualEntriesForYear,
  saveCloseDateOverride,
  savePaidKeys,
} from "@/lib/income-store";
import {
  isHandledIncomeRowId,
  isIsoCloseDate,
  updateHandledTransactionCloseDate,
} from "@/lib/income-close-date";
import { loadTransactionIncomeInputs } from "@/lib/load-transaction-income-inputs";
import { parseYearParam } from "@/lib/central-time";
import { loadClientIncome } from "@/lib/client-income";
import { TEAM_STEADY_WORKSPACE_ID } from "@/lib/workspace-ids";
import { requireWriteWorkspace, withActiveWorkspace } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return withActiveWorkspace(async (workspace) => {
  const { searchParams } = new URL(req.url);
  const year = parseYearParam(searchParams.get("year"));

  if (year == null) {
    return Response.json({ error: "Invalid year" }, { status: 400 });
  }

  if (workspace.type === "client") {
    try {
      const income = await loadClientIncome(workspace.id, year);
      return Response.json(income, { headers: { "Cache-Control": "no-store" } });
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to load income data" },
        { status: 500 }
      );
    }
  }

  try {
    if (year === 2026) {
      await ensure2026PaidKeysSeeded();
    }

    const [inputs, trackerState] = await Promise.all([
      loadTransactionIncomeInputs(TEAM_STEADY_WORKSPACE_ID),
      loadIncomeTrackerState(),
    ]);

    const manualEntries = manualEntriesForYear(year);
    const rows = buildIncomeRows(
      inputs,
      trackerState.keys,
      year,
      allManualEntries(),
      trackerState.closeDateOverrides
    );
    const summary = computeIncomeSummary(rows, year);

    const availableYears = availableIncomeYears(inputs, trackerState.closeDateOverrides);

    return Response.json(
      {
        year,
        rows,
        summary,
        availableYears,
        manualEntryCount: manualEntries.length,
        paidKeysWritable: trackerState.writable,
        warning: trackerState.writable
          ? undefined
          : "Paid toggles won't save until you run supabase-income-tracker-fix.sql in Supabase.",
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to load income data" },
      { status: 500 }
    );
  }
  });
}

export async function PATCH(req: Request) {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write.error;
  if (write.workspace.type !== "team") {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const { id, paid, closeDate } = body as {
      id?: string;
      paid?: boolean;
      closeDate?: string;
    };

    if (!id) {
      return Response.json({ error: "id is required" }, { status: 400 });
    }

    const hasPaid = typeof paid === "boolean";
    const hasCloseDate = typeof closeDate === "string";

    if (!hasPaid && !hasCloseDate) {
      return Response.json(
        { error: "paid and/or closeDate is required" },
        { status: 400 }
      );
    }

    if (hasCloseDate) {
      if (!isIsoCloseDate(closeDate)) {
        return Response.json({ error: "Invalid closeDate" }, { status: 400 });
      }
      if (id.startsWith("base-pay-")) {
        return Response.json({ error: "Cannot edit base pay close date" }, { status: 400 });
      }

      if (isHandledIncomeRowId(id)) {
        await updateHandledTransactionCloseDate(
          id,
          closeDate,
          TEAM_STEADY_WORKSPACE_ID
        );
      } else {
        const trackerState = await loadIncomeTrackerState();
        if (!trackerState.writable) {
          return Response.json(
            {
              error:
                "Cannot save close date — run supabase-income-tracker-fix.sql in Supabase SQL Editor.",
            },
            { status: 503 }
          );
        }
        await saveCloseDateOverride(id, closeDate, trackerState);
      }
    }

    if (hasPaid) {
      const paidState = await loadPaidKeys();
      if (!paidState.writable) {
        return Response.json(
          {
            error:
              "Cannot save paid status — run supabase-income-tracker-fix.sql in Supabase SQL Editor.",
          },
          { status: 503 }
        );
      }
      if (paid) paidState.keys.add(id);
      else paidState.keys.delete(id);
      await savePaidKeys(paidState.keys);
    }

    return Response.json({
      success: true,
      id,
      ...(hasPaid ? { paid } : {}),
      ...(hasCloseDate ? { closeDate } : {}),
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to update income row" },
      { status: 500 }
    );
  }
}
