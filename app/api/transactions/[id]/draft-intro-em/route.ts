import { createIntroEmGmailDraft } from "@/lib/gmail/create-intro-em-draft";
import { requireWriteWorkspace } from "@/lib/workspace";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write.error;
  if (write.workspace.type !== "team") {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const { id } = await params;

  try {
    await createIntroEmGmailDraft(id, write.workspace.id);
    return Response.json({ success: true });
  } catch (err) {
    console.error("[gmail] draft-intro-em failed", id, err);
    const message = err instanceof Error ? err.message : "Failed to create draft";
    return Response.json(
      { error: message },
      { status: message === "Transaction not found" ? 404 : 500 }
    );
  }
}
