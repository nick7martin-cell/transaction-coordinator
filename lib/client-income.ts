import { currentYear, FIRST_TRACKED_YEAR, yearOfIsoDate, yearOfTimestamp, yearRange } from "@/lib/central-time";
import { billedAmount, feeNeeded, listingDocsAmount, mapClientDealFees } from "@/lib/client-fees";
import type { ClientDealSide } from "@/lib/workspace-types";
import { supabase } from "@/lib/supabase";
import { coerceExtractedData } from "@/lib/types";
import { resolveStatus } from "@/lib/transaction-lifecycle";
import type { Transaction } from "@/lib/types";

export type ClientIncomeRow = {
  id: string;
  address: string | null;
  status: string;
  closeDate: string | null;
  side: ClientDealSide | null;
  tcFee: number | null;
  listingDocsFee: number | null;
  listingDocsEnabled: boolean;
  billedAmount: number | null;
  billedAt: string | null;
  paidAt: string | null;
  paidAmount: number | null;
  feeNeeded: boolean;
  cancelled: boolean;
};

export type ClientIncomeSummary = {
  billedTotal: number;
  collectedTotal: number;
  outstandingTotal: number;
  listingDocsTotal: number;
  feeNeededCount: number;
  billedCount: number;
  outstandingCount: number;
  unbilledTotal: number;
  unbilledCount: number;
};

export async function loadClientIncome(workspaceId: string, year: number): Promise<{
  year: number;
  availableYears: number[];
  rows: ClientIncomeRow[];
  summary: ClientIncomeSummary;
}> {
  const [{ data: extractions, error: extError }, { data: metaRows, error: metaError }] =
    await Promise.all([
      supabase
        .from("extractions")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false }),
      supabase
        .from("transaction_meta")
        .select(
          "transaction_id, tc_side, tc_fee, listing_docs_enabled, listing_docs_fee, billed_at, paid_at, paid_amount"
        )
        .eq("workspace_id", workspaceId),
    ]);

  if (extError) throw new Error(extError.message);
  if (metaError) throw new Error(metaError.message);

  const metaById = new Map(
    (metaRows ?? []).map((row) => [row.transaction_id as string, row])
  );

  const years: number[] = [FIRST_TRACKED_YEAR];
  const rows: ClientIncomeRow[] = [];

  for (const row of extractions ?? []) {
    const transaction = row as Transaction;
    const extracted = coerceExtractedData(transaction.extracted_data);
    const status = resolveStatus(transaction);
    const fees = mapClientDealFees(
      metaById.get(transaction.id) as Record<string, unknown> | undefined
    );
    // Deals count in the year they close. Without a closing date, fall back to
    // the billing date and then the date the deal was added.
    const dealYear =
      yearOfIsoDate(extracted.closingDate) ??
      yearOfTimestamp(fees.billed_at ?? fees.paid_at) ??
      yearOfTimestamp(transaction.created_at) ??
      currentYear();
    years.push(dealYear);
    if (dealYear !== year) continue;

    rows.push({
      id: transaction.id,
      address: extracted.propertyAddress,
      status,
      closeDate: extracted.closingDate,
      side: fees.tc_side,
      tcFee: fees.tc_fee,
      listingDocsFee: listingDocsAmount(fees),
      listingDocsEnabled: listingDocsAmount(fees) != null,
      billedAmount: billedAmount(fees),
      billedAt: fees.billed_at,
      paidAt: fees.paid_at,
      paidAmount: fees.paid_amount,
      feeNeeded: feeNeeded(fees),
      cancelled: status === "cancelled",
    });
  }

  const summary: ClientIncomeSummary = {
    billedTotal: 0,
    collectedTotal: 0,
    outstandingTotal: 0,
    listingDocsTotal: 0,
    feeNeededCount: 0,
    billedCount: 0,
    outstandingCount: 0,
  unbilledTotal: 0,
  unbilledCount: 0,
  };

  for (const row of rows) {
    if (row.cancelled) {
      if (row.paidAmount != null) summary.collectedTotal += row.paidAmount;
      continue;
    }
    if (row.feeNeeded) summary.feeNeededCount += 1;
    if (!row.billedAt && row.billedAmount != null) {
      summary.unbilledTotal += row.billedAmount;
      summary.unbilledCount += 1;
    }
    if (row.billedAt && row.billedAmount != null) {
      summary.billedTotal += row.billedAmount;
      summary.billedCount += 1;
      if (row.listingDocsEnabled && row.listingDocsFee != null) {
        summary.listingDocsTotal += row.listingDocsFee;
      }
      if (!row.paidAt) {
        summary.outstandingTotal += row.billedAmount;
        summary.outstandingCount += 1;
      }
    }
    if (row.paidAmount != null) summary.collectedTotal += row.paidAmount;
  }

  return { year, availableYears: yearRange(years), rows, summary };
}
