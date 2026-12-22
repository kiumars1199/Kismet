// GET /api/check/search?q=<words> (SPEC F1): public, minimal word lookup for the checker, so a signed-out visitor can find a
// market. Kalshi bets first, Polymarket fills the rest. Returns at most 4 rows of id, title, side and payout multiplier, nothing else (no edge, return, chance or bands).
// Rate-limited like /api/suggest (the "suggest" rule, per IP signed out / per user) and BotID-checked via withTier.
import { z } from "zod";
import { MAX_HITS, kalshiWordHits, type CheckHit } from "@/lib/check/kalshi-find";
import { getKalshiHomeStore, kalshiHomeOn } from "@/lib/data/kalshi-home";
import { withTier } from "@/lib/data/respond";
import { apply, paysOf } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface CheckSearchResponse { markets: CheckHit[] }

const Query = z.object({ q: z.string().trim().min(2).max(120) }).strict();

export async function GET(req: Request): Promise<Response> {
  const parsed = Query.safeParse({ q: new URL(req.url).searchParams.get("q") ?? "" });
  if (!parsed.success) return Response.json({ error: "Type at least 2 characters (at most 120)" }, { status: 400 });
  return withTier(req, "suggest", async (store, _tier, me) => {
    const ks = (await kalshiHomeOn(me)) ? await getKalshiHomeStore(store).catch(() => undefined) : undefined;
    const kalshi = ks ? kalshiWordHits(ks, parsed.data.q) : [];
    const page = apply(store, FilterState.parse({ q: parsed.data.q, view: "markets", group_by_event: false, page_size: 4 }));
    const markets = [...kalshi, ...page.rows.map((r) => ({
      id: r.market.id, question: r.market.question, side_index: r.side.side_index, outcome: ks ? `${r.side.outcome} · Polymarket` : r.side.outcome, pays: paysOf(r.side),
    }))].slice(0, MAX_HITS);
    return Response.json({ markets } satisfies CheckSearchResponse, { headers: { "Cache-Control": "private, max-age=30" } });
  });
}
