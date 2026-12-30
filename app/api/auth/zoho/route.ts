import { cookies } from "next/headers";
import { getActiveWorkspace } from "@/lib/workspace";
import { createZohoAuthRequest, ZOHO_STATE_COOKIE } from "@/lib/zoho/client";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const workspace = await getActiveWorkspace();
  if (workspace.type !== "client") {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const { url, state } = createZohoAuthRequest(req.url);
    (await cookies()).set(ZOHO_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/auth/zoho",
      maxAge: 600,
    });
    return Response.redirect(url);
  } catch (err) {
    console.error("[zoho] connect failed:", err instanceof Error ? err.message : "unknown");
    return Response.redirect(new URL("/settings?zoho=error", req.url));
  }
}
