import { createTransactionGmailDraft } from "@/lib/gmail/create-transaction-draft";
import { createClientZohoDraft } from "@/lib/zoho/create-client-draft";
import { requireWriteWorkspace } from "@/lib/workspace";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write.error;

  const { id } = await params;

  if (write.workspace.type === "client") {
    try {
      await createClientZohoDraft(id, write.workspace);
      return Response.json({ success: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to create draft";
      console.error("[zoho] draft-email failed", id, message);
      return Response.json(
        { error: message },
        { status: message === "Transaction not found" ? 404 : 500 }
      );
    }
  }

  try {
    await createTransactionGmailDraft(id, write.workspace);
    return Response.json({ success: true });
  } catch (err) {
    console.error("[gmail] draft-email failed", id, err);
    const message = err instanceof Error ? err.message : "Failed to create draft";
    return Response.json(
      { error: message },
      { status: message === "Transaction not found" ? 404 : 500 }
    );
  }
}
