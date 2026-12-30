import { isClientDealSide } from "@/lib/client-fees";
import { buildClientConnectionDraft } from "@/lib/gmail/client-draft";
import { supabase } from "@/lib/supabase";
import type { TransactionParty } from "@/lib/types";
import type { Workspace } from "@/lib/workspace-types";
import { isZohoConnected, saveZohoDraft, ZOHO_NOT_CONNECTED } from "@/lib/zoho/client";

export async function createClientZohoDraft(transactionId: string, workspace: Workspace): Promise<void> {
  if (workspace.type !== "client") throw new Error("Transaction not found");
  if (!(await isZohoConnected())) throw new Error(ZOHO_NOT_CONNECTED);

  const [{ data: txn, error: txnError }, { data: meta, error: metaError }] = await Promise.all([
    supabase
      .from("transactions")
      .select("property_address, inspection_period_days")
      .eq("id", transactionId)
      .eq("workspace_id", workspace.id)
      .maybeSingle(),
    supabase
      .from("transaction_meta")
      .select("worksheet, tc_side")
      .eq("transaction_id", transactionId)
      .eq("workspace_id", workspace.id)
      .maybeSingle(),
  ]);
  if (txnError || metaError) {
    console.error("[zoho] could not load deal:", (txnError ?? metaError)?.message);
    throw new Error("Couldn't load this deal.");
  }
  if (!txn) throw new Error("Transaction not found");

  const ws = (meta?.worksheet ?? {}) as Record<string, unknown>;
  await saveZohoDraft(
    buildClientConnectionDraft({
      workspace,
      parties: Array.isArray(ws._parties) ? (ws._parties as TransactionParty[]) : [],
      side: isClientDealSide(meta?.tc_side) ? meta.tc_side : null,
      propertyAddress: (txn.property_address as string | null) ?? null,
      inspectionPeriodDays:
        typeof txn.inspection_period_days === "number" ? txn.inspection_period_days : null,
    })
  );
}
