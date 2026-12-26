// Sign out this device, or everywhere (docs/14 §1: revokes every session's refresh token).
import { NextResponse } from "next/server";
import { clientKey, rateLimit } from "@/lib/abuse";
import { TOPICS_COOKIE } from "@/lib/filters/default-topics";
import { COOKIE_OPTIONS, authEnabled, sameOrigin, supabaseServer } from "@/lib/auth/server";
import { ENDED_COOKIE } from "@/lib/auth/ended-cookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  if (!sameOrigin(req)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const refused = await rateLimit("auth_ip", clientKey(req));   // form navigation: rate limit, no BotID
  if (refused) return refused;
  if (authEnabled()) {
    const form = await req.formData().catch(() => null);
    const scope = form?.get("scope") === "global" ? "global" : "local";
    await (await supabaseServer()).auth.signOut({ scope });
  }
  const res = NextResponse.redirect(new URL("/", origin), 303);
  res.cookies.delete(TOPICS_COOKIE);   // F5: the topics hint belongs to the signed-in user
  // Back after signing out asks for the page they left (Account, My bets): it opened "Create your free account" for someone who has one
  // (Dec 26). Remembered the way an ended session is, so that page opens Log in. A deleted account clears it (middleware.ts, ?deleted=1).
  if (authEnabled()) res.cookies.set(ENDED_COOKIE, "1", { ...COOKIE_OPTIONS, maxAge: 30 * 86_400 });
  return res;
}
