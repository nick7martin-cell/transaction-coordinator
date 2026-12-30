import { getActiveWorkspace, requireWriteWorkspace } from "@/lib/workspace";
import { disconnectZoho, getZohoStatus } from "@/lib/zoho/client";

export const dynamic = "force-dynamic";

export async function GET() {
  const workspace = await getActiveWorkspace();
  if (workspace.type !== "client") {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  return Response.json(await getZohoStatus(), { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(req: Request) {
  const write = await requireWriteWorkspace(req);
  if ("error" in write) return write.error;
  if (write.workspace.type !== "client") {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  try {
    return Response.json(await disconnectZoho());
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Couldn't disconnect Zoho Mail." },
      { status: 500 }
    );
  }
}
