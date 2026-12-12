// Used by the Chrome extension (docs/09): open CORS. Shaped by the caller's plan (T-44).
// T-276: needs an account. The middleware lets it through without cookies (the extension's worker sends none), so
// this route checks: a site session, or the extension's signed bearer token (lib/trade/server.ts). Else 401.
import { pausedResponse } from "@/lib/account/pause";
import { authEnabled, getMeForUser, getUser, pausedUntilForUser, type Me } from "@/lib/auth/server";
import { apiRowBudget, eventBody, notFound, withTier } from "@/lib/data/respond";
import { DEMO_MODE } from "@/lib/config";
import { verifyExtToken } from "@/lib/trade/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ext = verifyExtToken(req.headers.get("authorization")?.replace(/^Bearer /, ""));
  let extMe: Me | undefined;
  if (ext && authEnabled() && !DEMO_MODE) {   // F8: a bearer call carries no cookie, so withTier can't see the pause
    // Audit, Dec 12: the token's user, with their plan read now (a paid extension user was shaped as Free: withTier saw no cookie)
    extMe = await getMeForUser({ id: ext.uid, email: ext.sub, verified: true }).catch(() => undefined);
    const paused = pausedResponse({ paused_until: extMe ? extMe.paused_until : await pausedUntilForUser(ext.uid) });
    if (paused) return new Response(paused.body, { status: 423, headers: { ...CORS, "Cache-Control": "private, no-store" } });
  }
  if (authEnabled() && !ext && !(await getUser())) {
    return Response.json({ error: "Sign in to use this." }, { status: 401, headers: { ...CORS, "Cache-Control": "private, no-store" } });
  }
  // No BotID: the Chrome extension calls this from its worker (no BotID script there); rate limit only.
  return withTier(req, "markets", async (store, tier, me) => {
    // Next has decoded the param already; an extra decode threw on a literal "%" (audit, Dec 12: a 500). Kept for links encoded twice.
    let key = slug;
    try { key = decodeURIComponent(slug); } catch { /* a literal "%": the slug as it is */ }
    const markets = store.bySlug.get(key.toLowerCase());
    const body = markets && eventBody(store, markets, tier);
    if (!body) return notFound("Event", CORS);
    const over = await apiRowBudget(req, tier, me, body.markets.map((m) => m.id));
    if (over) { for (const [k, v] of Object.entries(CORS)) over.headers.set(k, v); return over; }
    return Response.json(body, { headers: CORS });
  }, { headers: CORS, bot: false, me: extMe });
}
