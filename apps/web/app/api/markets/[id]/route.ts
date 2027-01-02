import { clientKey, rateLimit } from "@/lib/abuse";
import type { MarketResponse } from "@/lib/api";
import { canBeta } from "@/lib/beta";
import { isKalshiId, kalshiDetail, kalshiListRead } from "@/lib/data/kalshi-detail";
import { apiRowBudget, liveMarketBody, notFound, withTier } from "@/lib/data/respond";
import { derive } from "@/lib/data/derive";
import { freeView } from "@/lib/data/gate";
import { reveal } from "@/lib/data/reveals";
import { can, type Tier } from "@/lib/entitlements";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ?detail=1 = the details panel opening. Free: exact numbers for 3 markets a day (docs/08), ranges otherwise.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = new URL(req.url).searchParams.get("detail") === "1";
  return withTier(req, "markets", async (store, tier, me) => {
    if (isKalshiId(id)) {   // My list and price alerts: the same bet, live quote and row budget as its page (/m/kalshi:<ticker>)
      if (!canBeta(me, "kalshi")) return notFound("Market");
      const k = await kalshiDetail(can(tier, "exact_edge") ? store : freeView(store), id, async () => !(await rateLimit("book", clientKey(req, me.user?.id))));
      if (!k) return (await kalshiListRead()) ? notFound("Market") : Response.json({ error: "Data is temporarily unavailable" }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
      return (await apiRowBudget(req, tier, me, [k.id])) ?? Response.json({ market: { ...k, derived: derive(k) }, segment: "", curve: null, backtest: null, event_markets: [] } satisfies MarketResponse);
    }
    const m = store.byId.get(id) ?? store.flagsById.get(id);
    if (!m) return notFound("Market");
    const over = await apiRowBudget(req, tier, me, [m.id]);
    if (over) return over;
    let shown: Tier = tier;
    let reveals_left: number | undefined;
    if (!can(tier, "exact_edge") && detail) {
      const r = await reveal(req, tier, me.user, id);
      if (r.ok) shown = "pro";
      reveals_left = r.left;
    }
    return Response.json({ ...(await liveMarketBody(store, m, tier, shown)), ...(reveals_left !== undefined ? { reveals_left } : {}) });
  });
}
