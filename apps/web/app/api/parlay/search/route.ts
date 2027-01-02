// GET /api/parlay/search?q=<team or game>&site=kalshi|polymarket: the open game bets those words find, ready to add to a parlay. Only for a viewer who has the builder
// (Premium, lib/beta.ts combos): it carries the chances the builder shows. Same rate limit as the header's suggestions.
import { z } from "zod";
import { canBeta } from "@/lib/beta";
import { foundCache } from "@/lib/check/kalshi-find";
import { getKalshiHomeStore, kalshiHomeOn } from "@/lib/data/kalshi-home";
import { clientKey, rateLimit } from "@/lib/abuse";
import { parlayAtLivePrices } from "@/lib/data/parlayBets";
import { parlaySearch, type ParlayFound } from "@/lib/data/parlaySearch";
import { withTier } from "@/lib/data/respond";
import { requestZone } from "@/lib/zone-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type ParlaySearchResponse = ParlayFound;
const Q = z.string().trim().min(2).max(80);

export async function GET(req: Request): Promise<Response> {
  const params = new URL(req.url).searchParams, q = Q.safeParse(params.get("q") ?? "");
  if (!q.success) return Response.json({ error: "Type 2 to 80 characters" }, { status: 400 });
  return withTier(req, "suggest", async (store, _tier, me) => {
    if (!canBeta(me, "combos")) return Response.json({ error: "Not available" }, { status: 404 });
    const ks = (await kalshiHomeOn(me)) ? await getKalshiHomeStore(store).catch(() => undefined) : undefined;
    const { bets: found, why } = parlaySearch(store, q.data, ks, params.get("site") === "polymarket" ? "polymarket" : "kalshi", (await requestZone()) ?? undefined);   // "tonight" is the phone's, not New York's (Dec 30)
    const bets = await parlayAtLivePrices(found, { allow: async () => !(await rateLimit("book", clientKey(req, me.user?.id))) });   // a real Kalshi request counts like the lists'
    return Response.json({ bets, why } satisfies ParlaySearchResponse, { headers: foundCache(!!ks) });
  });
}
