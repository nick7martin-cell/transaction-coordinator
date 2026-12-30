import { teamSteadyAgentNameFromCommission, type CommissionResult } from "@/lib/commission";
import { publicPropertyPhotoUrl } from "@/lib/property-photo-storage";
import { supabase } from "@/lib/supabase";
import { applyReviewDismissToTransaction } from "@/lib/extraction-postprocess";
import { normalizeTransactionRow } from "@/lib/transaction-lifecycle";
import { coerceExtractedData, type Transaction } from "@/lib/types";

export type TransactionListMetaRow = {
  transaction_id: string;
  commission: unknown;
  property_photo_path?: string | null;
};

function isMissingPropertyPhotoPathColumn(error: { message?: string } | null): boolean {
  const msg = error?.message?.toLowerCase() ?? "";
  return msg.includes("property_photo_path") && msg.includes("does not exist");
}

/** Meta for list view — works before and after supabase-property-photos.sql. */
export async function fetchTransactionListMeta(
  workspaceId: string
): Promise<{
  rows: TransactionListMetaRow[];
  error: string | null;
}> {
  const withPath = await supabase
    .from("transaction_meta")
    .select("transaction_id, commission, property_photo_path")
    .eq("workspace_id", workspaceId);

  if (!withPath.error) {
    return { rows: (withPath.data ?? []) as TransactionListMetaRow[], error: null };
  }

  if (!isMissingPropertyPhotoPathColumn(withPath.error)) {
    return { rows: [], error: withPath.error.message };
  }

  const fallback = await supabase
    .from("transaction_meta")
    .select("transaction_id, commission")
    .eq("workspace_id", workspaceId);

  if (fallback.error) {
    return { rows: [], error: fallback.error.message };
  }

  return { rows: (fallback.data ?? []) as TransactionListMetaRow[], error: null };
}

export function photoUrlFromListMetaRow(row: TransactionListMetaRow): string | null {
  return publicPropertyPhotoUrl(row.property_photo_path);
}

/** PostgREST projection — avoids shipping full extracted_data JSONB on list loads. */
export const EXTRACTION_LIST_SELECT = `
  id,
  document_type,
  file_name,
  flagged_for_review,
  status,
  status_manual,
  confidence,
  created_at,
  propertyAddress:extracted_data->propertyAddress,
  purchasePrice:extracted_data->purchasePrice,
  closingDate:extracted_data->closingDate,
  lifecycle:extracted_data->_lifecycle,
  reviewDismissed:extracted_data->_reviewDismissed,
  extractionErrors:extracted_data->errors
`.replace(/\s+/g, " ");

export type ExtractionListRow = {
  id: string;
  document_type: string;
  file_name: string;
  flagged_for_review: boolean;
  status: Transaction["status"];
  status_manual: boolean | null;
  confidence: number | null;
  created_at: string;
  propertyAddress: unknown;
  purchasePrice: unknown;
  closingDate: unknown;
  lifecycle: unknown;
  reviewDismissed: unknown;
  extractionErrors: unknown;
};

export function extractionListRowToTransaction(
  row: ExtractionListRow,
  opts: { teamSteadyAgentName?: string | null; propertyPhotoUrl?: string | null }
): Transaction {
  const extracted_data: Record<string, unknown> = {
    ...coerceExtractedData({
      propertyAddress: row.propertyAddress,
      purchasePrice: row.purchasePrice,
      closingDate: row.closingDate,
    }),
  };
  if (row.lifecycle && typeof row.lifecycle === "object") {
    extracted_data._lifecycle = row.lifecycle;
  }
  if (row.reviewDismissed === true) {
    extracted_data._reviewDismissed = true;
  }
  if (Array.isArray(row.extractionErrors)) {
    extracted_data.errors = row.extractionErrors;
  }

  const txn = normalizeTransactionRow({
    id: row.id,
    document_type: row.document_type,
    file_name: row.file_name,
    flagged_for_review: row.flagged_for_review,
    status: row.status,
    status_manual: row.status_manual ?? undefined,
    confidence: row.confidence ?? 0,
    created_at: row.created_at,
    extracted_data,
    propertyPhotoUrl: opts.propertyPhotoUrl ?? null,
    teamSteadyAgentName: opts.teamSteadyAgentName ?? null,
  } as unknown as Record<string, unknown>);

  if (row.flagged_for_review === false) {
    return { ...txn, flagged_for_review: false };
  }
  if (row.reviewDismissed === true) {
    return applyReviewDismissToTransaction(txn);
  }
  return txn;
}

export function agentNameFromMetaCommission(commission: unknown): string | null {
  return teamSteadyAgentNameFromCommission(commission as CommissionResult | null);
}
