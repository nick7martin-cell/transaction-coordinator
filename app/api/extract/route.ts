import { detectClientSide, fillClientAgentContact } from "@/lib/client-agent";
import { feeForSide } from "@/lib/client-fees";
import { extractFromDocuments } from "@/lib/extract-pdf";
import { partiesToWorksheet } from "@/lib/parties-worksheet";
import { supabase } from "@/lib/supabase";
import { buildTransactionRow } from "@/lib/transaction-db";
import { buildInitialParties } from "@/lib/transaction-seed";
import {
  countPdfFiles,
  filesToExtractionDocuments,
  isAllowedUploadFile,
  isPdfFile,
  primaryFileName,
} from "@/lib/upload-files";
import { mergePartiesFromExtraction } from "@/lib/party-merge";
import {
  applyWorksheetDefaults,
  worksheetConcessionsOverwrite,
} from "@/lib/worksheet-defaults";
import type { Contact } from "@/lib/types";
import { extractionContextFor } from "@/lib/workspace-extraction";
import { requireWriteWorkspace } from "@/lib/workspace";
import { runWithWorkspace } from "@/lib/workspace-runtime";

export async function POST(req: Request) {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write.error;
  return runWithWorkspace(write.workspace, () => extractInWorkspace(req, write.workspace));
}

async function extractInWorkspace(
  req: Request,
  workspace: import("@/lib/workspace-types").Workspace
) {
  try {
    const formData = await req.formData();
    const documentType = (formData.get("type") as string) || "purchase_agreement";
    const notesRaw = formData.get("notes");
    const notes =
      typeof notesRaw === "string" && notesRaw.trim() ? notesRaw.trim() : null;

    const uploaded = [
      ...formData.getAll("files"),
      ...(formData.has("pdf") ? [formData.get("pdf")] : []),
    ].filter((f): f is File => f instanceof File);

    if (uploaded.length === 0) {
      return Response.json({ error: "No files provided" }, { status: 400 });
    }

    const invalid = uploaded.filter((f) => !isAllowedUploadFile(f));
    if (invalid.length > 0) {
      return Response.json(
        {
          error:
            "Unsupported file type. Upload a PDF purchase agreement and optional JPEG, PNG, GIF, or WebP images.",
        },
        { status: 400 }
      );
    }

    const pdfCount = countPdfFiles(uploaded);
    if (pdfCount === 0) {
      return Response.json(
        { error: "Please include the purchase agreement PDF." },
        { status: 400 }
      );
    }
    if (pdfCount > 8) {
      return Response.json(
        { error: "Please upload at most 8 PDFs (PA, counteroffers, amendments)." },
        { status: 400 }
      );
    }

    const documents = await filesToExtractionDocuments(
      uploaded.sort((a, b) => {
        if (isPdfFile(a) && !isPdfFile(b)) return -1;
        if (!isPdfFile(a) && isPdfFile(b)) return 1;
        return 0;
      })
    );

    const result = await extractFromDocuments(
      documents,
      documentType,
      notes,
      extractionContextFor(workspace)
    );
    const fileName = primaryFileName(uploaded);

    const { data, error } = await supabase
      .from("extractions")
      .insert({
        document_type: documentType,
        file_name: fileName,
        extracted_data: result,
        flagged_for_review: result.flaggedForReview,
        confidence: result.confidence,
        workspace_id: workspace.id,
      })
      .select();

    if (error) {
      return Response.json({ error: error.message }, { status: 500 });
    }

    const transactionId = data[0].id as string;

    const { error: transactionError } = await supabase
      .from("transactions")
      .insert(
        {
          ...buildTransactionRow({
            id: transactionId,
            documentType,
            fileName,
            extracted: result,
          }),
          workspace_id: workspace.id,
        }
      );

    if (transactionError) {
      await supabase
        .from("extractions")
        .delete()
        .eq("id", transactionId)
        .eq("workspace_id", workspace.id);
      return Response.json({ error: transactionError.message }, { status: 500 });
    }

    const { data: contacts } = await supabase
      .from("contacts")
      .select("*")
      .eq("workspace_id", workspace.id)
      .order("type")
      .order("company_name");

    const mergedParties = mergePartiesFromExtraction(
      buildInitialParties(result, (contacts ?? []) as Contact[], {
        teamDefaults: workspace.type === "team",
      }),
      result
    ).parties;
    const isClient = workspace.type === "client";
    const parties = isClient
      ? mergedParties.map((p) => fillClientAgentContact(workspace, p))
      : mergedParties;
    const clientSide = isClient ? detectClientSide(workspace, result) : null;
    const worksheet =
      workspace.type === "team"
        ? applyWorksheetDefaults({}, {
            ...partiesToWorksheet(parties),
            ...worksheetConcessionsOverwrite(result),
            _parties: parties,
          })
        : {
            ...partiesToWorksheet(parties),
            _parties: parties,
          };

    await supabase.from("transaction_meta").upsert(
      {
        transaction_id: transactionId,
        workspace_id: workspace.id,
        commission: {},
        worksheet,
        ...(isClient
          ? { tc_side: clientSide, tc_fee: feeForSide(workspace, clientSide) }
          : {}),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "transaction_id" }
    );

    return Response.json({
      success: true,
      extraction: result,
      id: transactionId,
      flaggedForReview: result.flaggedForReview,
    });
  } catch (error) {
    return Response.json(
      { error: "Extraction failed", details: String(error) },
      { status: 500 }
    );
  }
}
