import { isEmbeddedPropertyPhoto, publicPropertyPhotoUrl } from "@/lib/property-photo-storage";
import { partiesToWorksheet } from "@/lib/parties-worksheet";
import { supabase } from "@/lib/supabase";
import { buildTransactionUpdate } from "@/lib/transaction-db";
import {
  applyWorksheetDefaults,
  worksheetToExtractedConcessions,
} from "@/lib/worksheet-defaults";
import type { TransactionMeta, TransactionParty } from "@/lib/types";
import { coerceExtractedData } from "@/lib/types";
import { requireWriteWorkspace, withActiveWorkspace } from "@/lib/workspace";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  return withActiveWorkspace(async (workspace) => {
    const { id } = await params;
    const { data: deal } = await supabase
      .from("extractions")
      .select("id")
      .eq("id", id)
      .eq("workspace_id", workspace.id)
      .maybeSingle();
    if (!deal) {
      return Response.json({ error: "Transaction not found" }, { status: 404 });
    }

    const { data, error } = await supabase
      .from("transaction_meta")
      .select("*")
      .eq("transaction_id", id)
      .eq("workspace_id", workspace.id)
      .maybeSingle();

    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json({ meta: hydrateParties(data) });
  });
}

function hydrateParties(
  row: Record<string, unknown> | null
): TransactionMeta | null {
  if (!row) return row as null;
  const ws = (row.worksheet ?? {}) as Record<string, unknown>;
  const storedUrl = publicPropertyPhotoUrl(
    row.property_photo_path as string | undefined
  );
  if (storedUrl) {
    ws.propertyPhotoUrl = storedUrl;
  } else if (isEmbeddedPropertyPhoto(ws.propertyPhotoUrl)) {
    ws.propertyPhotoUrl = undefined;
  }
  const wsParties = ws._parties;
  if (Array.isArray(wsParties)) {
    row.parties = wsParties;
  } else if (!Array.isArray(row.parties)) {
    row.parties = row.parties ?? null;
  }
  return row as unknown as TransactionMeta;
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write.error;
  const { id } = await params;
  const body = await req.json();

  const { data: deal } = await supabase
    .from("extractions")
    .select("id")
    .eq("id", id)
    .eq("workspace_id", write.workspace.id)
    .maybeSingle();
  if (!deal) {
    return Response.json({ error: "Transaction not found" }, { status: 404 });
  }

  if (write.workspace.type === "client" && "commission" in body) {
    return Response.json(
      { error: "Commission splits are not used in client workspaces" },
      { status: 400 }
    );
  }

  const isClient = write.workspace.type === "client";
  const wsKeys = Object.keys((body.worksheet ?? {}) as Record<string, unknown>);
  // The MLS number lives on the deal page, so clients may save just that field.
  const mlsOnly = isClient && wsKeys.length === 1 && wsKeys[0] === "mlsNumber";
  if (isClient && "worksheet" in body && !("parties" in body) && !mlsOnly) {
    return Response.json(
      { error: "Closing worksheet is not available in this workspace" },
      { status: 404 }
    );
  }

  const { data: existing } = await supabase
    .from("transaction_meta")
    .select("*")
    .eq("transaction_id", id)
    .eq("workspace_id", write.workspace.id)
    .maybeSingle();

  const worksheet: Record<string, unknown> =
    write.workspace.type === "client"
      ? { ...((existing?.worksheet as Record<string, unknown>) ?? {}) }
      : "worksheet" in body || "parties" in body
        ? applyWorksheetDefaults(existing?.worksheet as Record<string, unknown>, {
            ...(existing?.worksheet ?? {}),
            ...(body.worksheet ?? {}),
          })
        : applyWorksheetDefaults(
            existing?.worksheet as Record<string, unknown>,
            (existing?.worksheet as Record<string, unknown>) ?? {}
          );

  if (mlsOnly) {
    worksheet.mlsNumber = String(body.worksheet.mlsNumber ?? "");
  }

  if (isClient && Array.isArray(body.parties)) {
    Object.assign(worksheet, partiesToWorksheet(body.parties as TransactionParty[]));
  }

  if ("parties" in body) {
    worksheet._parties = body.parties;
  } else if ("worksheet" in body) {
    const existingWs = (existing?.worksheet ?? {}) as Record<string, unknown>;
    if (Array.isArray(existingWs._parties) && !Array.isArray(worksheet._parties)) {
      worksheet._parties = existingWs._parties;
    }
  }

  const merged: Record<string, unknown> = {
    transaction_id: id,
    workspace_id: write.workspace.id,
    commission: "commission" in body ? body.commission : existing?.commission ?? {},
    worksheet,
    updated_at: new Date().toISOString(),
  };

  for (const k of ["lender_contact_id", "title_contact_id", "seller_title_contact_id"] as const) {
    if (k in body) merged[k] = body[k];
  }

  const { data, error } = await supabase
    .from("transaction_meta")
    .upsert(merged, { onConflict: "transaction_id" })
    .select()
    .single();

  if (error) {
    console.error("[meta PATCH] upsert failed:", error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }

  const wsPatch = body.worksheet as Record<string, unknown> | undefined;
  if (
    write.workspace.type === "team" &&
    wsPatch &&
    ("concessionsDollars" in wsPatch || "concessionsPct" in wsPatch)
  ) {
    const concessions = worksheetToExtractedConcessions(worksheet);
    const { data: extRow } = await supabase
      .from("extractions")
      .select("extracted_data")
      .eq("id", id)
      .eq("workspace_id", write.workspace.id)
      .maybeSingle();

    if (extRow?.extracted_data) {
      const extractedBase = {
        ...(extRow.extracted_data as Record<string, unknown>),
        ...concessions,
      };
      await supabase
        .from("extractions")
        .update({ extracted_data: extractedBase })
        .eq("id", id)
        .eq("workspace_id", write.workspace.id);
      const extracted = coerceExtractedData(extractedBase);
      await supabase
        .from("transactions")
        .update(buildTransactionUpdate({ extracted }))
        .eq("id", id)
        .eq("workspace_id", write.workspace.id);
    }
  }

  return Response.json({ meta: hydrateParties(data) });
}
