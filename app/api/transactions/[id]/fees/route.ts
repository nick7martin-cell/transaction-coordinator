import {
  billedAmount,
  feesForSideChange,
  isClientDealSide,
  listingDocsAllowed,
  mapClientDealFees,
  parseNullableFee,
} from "@/lib/client-fees";
import { supabase } from "@/lib/supabase";
import { resolveStatus } from "@/lib/transaction-lifecycle";
import type { Transaction } from "@/lib/types";
import { requireWriteWorkspace } from "@/lib/workspace";
import type { ClientDealFees } from "@/lib/workspace-types";

function fail(error: string, status = 400) {
  return Response.json({ error }, { status });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write.error;
  const { workspace } = write;
  if (workspace.type !== "client") return fail("Not found", 404);

  const { id } = await params;
  const { data: deal } = await supabase
    .from("extractions")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!deal) return fail("Transaction not found", 404);

  const { data: existing, error: loadError } = await supabase
    .from("transaction_meta")
    .select("*")
    .eq("transaction_id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (loadError) return fail(loadError.message, 500);

  const current = mapClientDealFees(existing as Record<string, unknown> | null);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const next: ClientDealFees = { ...current };
  const now = new Date().toISOString();

  const editing =
    "tc_side" in body || "tc_fee" in body || "listing_docs_enabled" in body;
  if (editing && (current.billed_at || current.paid_at)) {
    return fail("Undo billing before changing this fee", 409);
  }

  if ("tc_side" in body) {
    const side = body.tc_side;
    if (side !== null && !isClientDealSide(side)) return fail("Invalid side");
    Object.assign(next, feesForSideChange(workspace, current, side));
  }

  if ("tc_fee" in body) {
    const fee = parseNullableFee(body.tc_fee);
    if (fee === undefined) return fail("Enter a valid fee, or leave it blank");
    next.tc_fee = fee;
  }

  if ("listing_docs_enabled" in body) {
    if (body.listing_docs_enabled === true) {
      if (!listingDocsAllowed(next.tc_side)) {
        return fail("Listing docs are only available on sell-side and dual-side deals");
      }
      const fee = parseNullableFee(body.listing_docs_fee ?? current.listing_docs_fee);
      if (fee !== 100 && fee !== 150) {
        return fail("Choose $100 or $150 for listing docs");
      }
      next.listing_docs_enabled = true;
      next.listing_docs_fee = fee;
    } else {
      next.listing_docs_enabled = false;
      next.listing_docs_fee = null;
    }
  }

  const total = billedAmount(next);
  switch (body.action) {
    case undefined:
      break;
    case "mark_billed":
      if (current.billed_at || current.paid_at) return fail("Already billed", 409);
      if (resolveStatus(deal as Transaction) === "cancelled") {
        return fail("Cancelled deals can't be billed");
      }
      if (!next.tc_side) return fail("Choose a side first");
      if (total == null) return fail("Fee needed");
      next.billed_at = now;
      break;
    case "mark_paid":
      if (current.paid_at) return fail("Already paid", 409);
      if (!current.billed_at) return fail("Mark billed first");
      if (total == null) return fail("Fee needed");
      next.paid_at = now;
      next.paid_amount = total;
      break;
    case "undo_paid":
      if (!current.paid_at) return fail("This deal isn't marked paid", 409);
      next.paid_at = null;
      next.paid_amount = null;
      break;
    case "undo_billed":
      if (current.paid_at) return fail("Undo the payment first", 409);
      if (!current.billed_at) return fail("This deal isn't marked billed", 409);
      next.billed_at = null;
      break;
    default:
      return fail("Unknown action");
  }

  // Only fee columns are written, so a concurrent contacts save is kept.
  const { data, error } = existing
    ? await supabase
        .from("transaction_meta")
        .update({ ...next, updated_at: now })
        .eq("transaction_id", id)
        .eq("workspace_id", workspace.id)
        .select()
        .single()
    : await supabase
        .from("transaction_meta")
        .upsert(
          {
            transaction_id: id,
            workspace_id: workspace.id,
            ...next,
            updated_at: now,
          },
          { onConflict: "transaction_id" }
        )
        .select()
        .single();

  if (error) return fail(error.message, 500);
  return Response.json({ fees: mapClientDealFees(data as Record<string, unknown>) });
}
