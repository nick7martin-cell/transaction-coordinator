import { cookies } from "next/headers";
import { getActiveWorkspace } from "@/lib/workspace";
import { connectZoho, ZOHO_STATE_COOKIE, zohoStateMatches } from "@/lib/zoho/client";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const done = (result: string) =>
    Response.redirect(new URL(`/settings?zoho=${result}`, req.url));

  const cookieStore = await cookies();
  const expected = cookieStore.get(ZOHO_STATE_COOKIE)?.value;
  cookieStore.set(ZOHO_STATE_COOKIE, "", { path: "/api/auth/zoho", maxAge: 0 });

  if (!zohoStateMatches(expected, searchParams.get("state"))) return done("error");
  if (searchParams.get("error")) return done("denied");
  const code = searchParams.get("code");
  if (!code) return done("error");

  try {
    const workspace = await getActiveWorkspace();
    if (workspace.type !== "client") return done("error");
    await connectZoho(code, searchParams.get("location"), req.url);
    return done("connected");
  } catch (err) {
    console.error("[zoho] callback failed:", err instanceof Error ? err.message : "unknown");
    return done("error");
  }
}
