// GET /api/check/search?q=<words> (SPEC F1): public, minimal word lookup for the checker, so a signed-out visitor can find a
// market. Kalshi bets first, Polymarket fills the rest. Returns at most 4 rows of id, title, side and payout multiplier, nothing else (no edge, return, chance or bands).
// Rate-limited like /api/suggest (the "suggest" rule, per IP signed out / per user) and BotID-checked via withTier.
import { z } from "zod";
import { kalshiLinkHits, kalshiWordHits, mergeHits, type CheckHit } from "@/lib/check/kalshi-find";
import { getKalshiHomeStore, kalshiHomeOn } from "@/lib/data/kalshi-home";
import { authEnabled } from "@/lib/auth/server";
import { parseLink } from "@/lib/check/parse-link";
import { asksNothing } from "@/lib/check/asks-nothing";
import { PHRASE_POOL, phraseFirst } from "@/lib/check/phrase-first";
import { searchable } from "@/lib/check/words";
import { fullTitle } from "@/lib/card";
import { withTier } from "@/lib/data/respond";
import { betQuote } from "@/lib/betFigures";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface CheckSearchResponse { markets: CheckHit[] }

/** kalshi=1: the caller can open a Kalshi bet's own page. "first": the parlay checker, which takes a Kalshi bet as a leg (no page needed): Kalshi leads for everyone. */
// Two letters or digits, not two characters: an emoji or only signs is nothing to look for (lib/check/words.ts). A link always has them.
const Query = z.object({ q: z.string().trim().min(2).max(400).refine(searchable), kalshi: z.enum(["1", "first"]).nullable() }).strict();

export async function GET(req: Request): Promise<Response> {
  const parsed = Query.safeParse({ q: new URL(req.url).searchParams.get("q") ?? "", kalshi: new URL(req.url).searchParams.get("kalshi") });
  if (!parsed.success) return Response.json({ error: "Type at least 2 characters (at most 400)" }, { status: 400 });
  return withTier(req, "suggest", async (store, _tier, me) => {
    const ks = parsed.data.kalshi && (await kalshiHomeOn(me)) ? await getKalshiHomeStore(store).catch(() => undefined) : undefined;
    const link = parseLink(parsed.data.q);   // a pasted Kalshi link (the header's search box): the bet it names, nothing else
    if (link) return Response.json({ markets: ks && link.venue === "kalshi" ? kalshiLinkHits(ks, link.parts) : [] } satisfies CheckSearchResponse);
    // only filler words ("the", "who will win"): the search drops them, and with nothing left it listed the top of both lists as if they matched
    if (asksNothing(parsed.data.q, store.search.cities)) return Response.json({ markets: [] } satisfies CheckSearchResponse);
    if (parsed.data.q.length > 120) return Response.json({ error: "Type at most 120 characters" }, { status: 400 });
    const kalshi = ks ? kalshiWordHits(ks, parsed.data.q, { own: true }) : [];
    // more than the 4 shown, so a title holding the words as typed ("ohio state") can lead the ones that only hold each word somewhere
    const found = apply(store, FilterState.parse({ q: parsed.data.q, view: "markets", group_by_event: false, page_size: PHRASE_POOL }), undefined, undefined, { quick: true });
    const page = { rows: phraseFirst(found.rows, parsed.data.q, (r) => `${r.market.question} | ${r.market.event ?? ""} | ${fullTitle(r.market, r.side)}`).slice(0, 4) };
    // the title names the side ("Singapore vs Brazil: 5 or more goals", as its card says it), the right-hand word the site: as Kalshi's rows
    const poly = page.rows.map((r) => ({
      id: r.market.id, question: fullTitle(r.market, r.side), side_index: r.side.side_index, outcome: "Polymarket", pays: betQuote(r.market, r.side).pays,   // after the fee, as Kalshi's beside it and as the bet's own page
    }));
    // a Kalshi bet's page needs an account: signed out, the bets that can be checked right here come first, with one place kept for Kalshi (mergeHits)
    const markets = parsed.data.kalshi === "first" ? [...kalshi, ...poly]   // both sites' in full: a parlay's bets are all from one, so neither may push the other out
      : mergeHits(kalshi, poly, me.user || !authEnabled() ? "kalshi" : "poly");
    return Response.json({ markets } satisfies CheckSearchResponse, { headers: { "Cache-Control": "private, max-age=30" } });
  });
}
