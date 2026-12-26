// Sign out this device, or everywhere (docs/14 §1: revokes every session's refresh token).
import { NextResponse } from "next/server";
import { clientKey, rateLimit } from "@/lib/abuse";
import { TOPICS_COOKIE } from "@/lib/filters/default-topics";
import { COOKIE_OPTIONS, authEnabled, sameOrigin, supabaseServer } from "@/lib/auth/server";
import { ENDED_COOKIE } from "@/lib/auth/ended-cookie";
import { sessionCookies } from "@/lib/auth/service-down";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  if (!sameOrigin(req)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const refused = await rateLimit("auth_ip", clientKey(req));   // form navigation: rate limit, no BotID
  if (refused && !authEnabled()) return refused;
  // Sign out always signs this browser out (Dec 26). Two ways it did not:
  //  - over the sign-in limit (a few wrong passwords, then Sign out): the refusal came back as a page of raw JSON, still signed in;
  //  - the account service did not answer: whatever it left of the session stayed, and "Sign out everywhere" said nothing about the
  //    other devices it had not reached.
  // `unconfirmed`: the account service was not asked (over the limit) or did not confirm. This browser's session is then removed here,
  // and for "everywhere" the next page says the other devices are still signed in.
  let unconfirmed = false;
  let everywhere = false;
  if (authEnabled()) {
    const form = await req.formData().catch(() => null);
    everywhere = form?.get("scope") === "global";
    if (refused) unconfirmed = true;
    else {
      try { unconfirmed = !!(await (await supabaseServer()).auth.signOut({ scope: everywhere ? "global" : "local" })).error; }
      catch { unconfirmed = true; }
    }
  }
  const res = NextResponse.redirect(new URL(unconfirmed && everywhere ? "/login?error=others" : "/", origin), 303);
  if (unconfirmed) for (const name of sessionCookies(req.headers.get("cookie"))) res.cookies.set(name, "", { ...COOKIE_OPTIONS, maxAge: 0 });
  res.cookies.delete(TOPICS_COOKIE);   // F5: the topics hint belongs to the signed-in user
  // Back after signing out asks for the page they left (Account, My bets): it opened "Create your free account" for someone who has one
  // (Dec 26). Remembered the way an ended session is, so that page opens Log in. After deleting an account DELETED_COOKIE overrules it.
  if (authEnabled()) res.cookies.set(ENDED_COOKIE, "1", { ...COOKIE_OPTIONS, maxAge: 30 * 86_400 });
  return res;
}
