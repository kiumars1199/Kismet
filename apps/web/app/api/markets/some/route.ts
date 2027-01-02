// GET /api/markets/some?ids=a,b,… → { markets: { [id]: StoreMarket | null } }: several bets at once, each as /api/markets/[id] gives its own row
// (null = not listed any more; left out = we could not tell just now). My list asked for each saved bet by itself: with more than 60 saved it ran into the 60 a minute (Dec 25).
import { clientKey, rateLimit } from "@/lib/abuse";
import { SOME_MAX, type SomeMarkets } from "@/lib/api";
import { canBeta } from "@/lib/beta";
import { isKalshiId, kalshiDetail, kalshiListRead } from "@/lib/data/kalshi-detail";
import { liveQuotes, liveQuotesOn } from "@/lib/data/kalshi-live";
import { derive } from "@/lib/data/derive";
import { freeView } from "@/lib/data/gate";
import { apiRowBudget, liveMarketRows, withTier } from "@/lib/data/respond";
import { can } from "@/lib/entitlements";
import { kalshiTickerOf } from "@/lib/kalshiHome";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ids = [...new Set((new URL(req.url).searchParams.get("ids") ?? "").split(",").filter(Boolean))];
  if (!ids.length || ids.length > SOME_MAX || ids.some((id) => id.length > 200)) return Response.json({ error: `ids: 1 to ${SOME_MAX}` }, { status: 400 });
  return withTier(req, "markets", async (store, tier, me) => {
    const out: SomeMarkets["markets"] = Object.fromEntries(ids.map((id) => [id, null]));
    const kalshi = canBeta(me, "kalshi") ? ids.filter(isKalshiId) : [];
    const own = ids.filter((id) => !isKalshiId(id)).flatMap((id) => store.byId.get(id) ?? store.flagsById.get(id) ?? []);
    // Kalshi is asked for all of them in one go; each bet then reads that answer and never asks again by itself
    const quotes = kalshi.length && liveQuotesOn()
      ? liveQuotes(kalshi.map((id) => kalshiTickerOf({ id })), { allow: async () => !(await rateLimit("book", clientKey(req, me.user?.id))) }) : null;
    const seen = can(tier, "exact_edge") ? store : freeView(store);
    const [poly, kal] = await Promise.all([
      liveMarketRows(store, own, tier),
      Promise.resolve(quotes).then(() => Promise.all(kalshi.map((id) => kalshiDetail(seen, id, async () => false)))),
    ]);
    for (const m of poly) out[m.id] = m;
    if (kal.some((m) => !m) && !(await kalshiListRead())) for (const id of kalshi) delete out[id];
    for (const m of kal) if (m) out[m.id] = { ...m, derived: derive(m) };
    return (await apiRowBudget(req, tier, me, ids.filter((id) => out[id]))) ?? Response.json({ markets: out } satisfies SomeMarkets, { headers: { "Cache-Control": "private, no-store" } });
  });
}
