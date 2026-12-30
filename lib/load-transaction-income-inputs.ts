import { type CommissionResult } from "@/lib/commission";
import type { TransactionIncomeInput } from "@/lib/income-tracker";
import { supabase } from "@/lib/supabase";
import { normalizeTransactionRow } from "@/lib/transaction-lifecycle";
import {
  type Transaction,
  type TransactionParty,
} from "@/lib/types";

/** Full extraction + commission payload used for year deal stats and income rows. */
export async function loadTransactionIncomeInputs(
  workspaceId: string
): Promise<TransactionIncomeInput[]> {
  const [{ data: extractions, error: extError }, { data: metaRows, error: metaError }] =
    await Promise.all([
      supabase
        .from("extractions")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false }),
      supabase
        .from("transaction_meta")
        .select("transaction_id, commission, worksheet")
        .eq("workspace_id", workspaceId),
    ]);

  if (extError) throw new Error(extError.message);
  if (metaError) throw new Error(metaError.message);

  const metaById = new Map(
    (metaRows ?? []).map((row) => [row.transaction_id as string, row])
  );

  return (extractions ?? []).map((row) => {
    const transaction = normalizeTransactionRow(row) as Transaction;
    const meta = metaById.get(transaction.id);
    const ws = (meta?.worksheet ?? {}) as Record<string, unknown>;
    const parties = Array.isArray(ws._parties)
      ? (ws._parties as TransactionParty[])
      : [];
    return {
      transaction,
      commission: (meta?.commission as CommissionResult | null) ?? null,
      parties,
    };
  });
}
