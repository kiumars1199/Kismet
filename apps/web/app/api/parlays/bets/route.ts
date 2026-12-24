// GET /api/parlays/bets?q=<words> → { bets: ParlayBet[] }: today's parlay bets that match the words, from ALL of today's games, not only the
// 30 the Parlay page lists (owner, Dec 23: "I can't search, I can just add from the given ones"). The same rules as that list
// (lib/data/parlayBets.ts: open, not started, within a day, one bet a game, Kalshi when it has enough games), so a bet found here is a bet
// the list could have shown, with the same numbers. The builder is Premium's (lib/beta.ts combos): everyone else gets none.
// The same answer for everyone on the plan: no personal picks.
import { canBeta } from "@/lib/beta";
import { getKalshiHomeStore, preloadKalshi } from "@/lib/data/kalshi-home";
import { parlayBets, type ParlayBet } from "@/lib/data/parlayBets";
import { withTier } from "@/lib/data/respond";
import { matchBets, PARLAY_SEARCH_MAX, PARLAY_SEARCH_MIN } from "@/lib/parlay-search";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface ParlayBetsResponse { bets: ParlayBet[] }

export const GET = (req: Request) => withTier(req, "suggest", async (store, _tier, me) => {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (q.length < PARLAY_SEARCH_MIN || q.length > 120) return Response.json({ error: "Type 2 to 120 characters" }, { status: 400 });
  if (!canBeta(me, "combos")) return Response.json({ bets: [] } satisfies ParlayBetsResponse);
  preloadKalshi();
  const ks = await getKalshiHomeStore(store).catch(() => undefined);   // as the page does: Kalshi games first
  const all = parlayBets(store, Number.POSITIVE_INFINITY, ks);
  return Response.json({ bets: matchBets(all, q).slice(0, PARLAY_SEARCH_MAX) } satisfies ParlayBetsResponse, { headers: { "Cache-Control": "private, max-age=30" } });
});
