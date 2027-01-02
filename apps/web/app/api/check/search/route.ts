// GET /api/check/search?q=<words> (SPEC F1): public, minimal word lookup for the checker, so a signed-out visitor can find a
// market. Kalshi bets first, Polymarket fills the rest. Returns at most 4 rows of id, title, side and payout multiplier, nothing else (no edge, return, chance or bands).
// Rate-limited like /api/suggest (the "suggest" rule, per IP signed out / per user) and BotID-checked via withTier.
import { z } from "zod";
import { foundCache, kalshiLinkHits, kalshiWordHits, mergeHits, type CheckHit } from "@/lib/check/kalshi-find";
import { getKalshiHomeStore, kalshiHomeOn } from "@/lib/data/kalshi-home";
import { authEnabled } from "@/lib/auth/server";
import { parseLink } from "@/lib/check/parse-link";
import { asksNothing } from "@/lib/check/asks-nothing";
import { onlySport, teamPlays, typedSides, winnersAsked, winnersFirst, winsGame } from "@/lib/check/named-side";
import { eachOf, inTurns, severalAsked } from "@/lib/check/several";
import { polyTeamRows, TEAM_BETS, TEAM_POOL } from "@/lib/check/odds";
import { shortNames } from "@/lib/kalshiTeams";
import { anyGame, favorites, mostTraded } from "@/lib/search/anyGame";
import { otherSchoolsLast } from "@/lib/collegeTeams";
import { onPlayer, withoutNumber, withoutPlayoffs, withoutStat } from "@/lib/check/without-number";
import { fullTeams, ownWordsFirst, PHRASE_POOL, phraseFirst } from "@/lib/check/phrase-first";
import { searchable } from "@/lib/check/words";
import { withoutOdds } from "@/lib/check/typed-odds";
import { nearestPrices, priceAsked } from "@/lib/check/typed-price";
import { anyDay, withoutDay } from "@/lib/check/without-day";
import { fullTitle } from "@/lib/card";
import { withTier } from "@/lib/data/respond";
import { requestZone } from "@/lib/zone-server";
import { betQuote } from "@/lib/betFigures";
import { apply } from "@/lib/filters/apply";
import { lineTyped, nearLines } from "@/lib/filters/nearLines";
import { sideTyped } from "@/lib/filters/sideTyped";
import { FilterState } from "@/lib/filters/state";
import { parse } from "@/lib/search/parse";
import { clubWins } from "@/lib/search/leads";
import type { Side, StoreMarket } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** `any_day`: nothing is open for the day typed ("nfl tonight"); these words without the day do find bets. Only with no markets. */
export interface CheckSearchResponse { markets: CheckHit[]; any_day?: string }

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
    const tz = (await requestZone()) ?? undefined;   // "tonight" is the phone's, not New York's (Dec 30)
    // the title names the side ("Singapore vs Brazil: 5 or more goals", as its card says it), the right-hand word the site: as Kalshi's rows
    const hit = (r: { market: StoreMarket; side: Side }): CheckHit => ({
      id: r.market.id, question: fullTitle(r.market, r.side), side_index: r.side.side_index, outcome: "Polymarket", pays: betQuote(r.market, r.side).pays,   // after the fee, as Kalshi's beside it and as the bet's own page
    });
    const find = (q: string): CheckHit[] => {
      const kalshi = ks ? kalshiWordHits(ks, q, { tz }) : [];
      // sideTyped: "ravens -3.5" and "arsenal win or draw" look for that bet among all found; read only on the first four, it was not one of them (Dec 31)
      // more than the 4 shown, so a title holding the words as typed ("ohio state") can lead the ones that only hold each word somewhere
      const found = apply(store, FilterState.parse({ q, tz, view: "markets", group_by_event: false, page_size: PHRASE_POOL }), undefined, undefined, { quick: true, sideTyped });
      const read = (s: string) => parse(s, { cities: store.search.cities, tz });
      // a soccer game has 67 bets, and who wins it was not among the first 24: "real madrid getafe" began with its corners (Jan 1)
      const asRead = read(q).text.join(" ").replace(/ st$/, " state");
      // "georgia" had West Georgia's game among them, and not Georgia's own
      // "barca" began with Espanyol de Barcelona (Jan 2)
      const clubFirst = (rows: typeof found.rows) => (winnersAsked(read(q)) ? [...rows].sort((a, b) => clubWins(b.market, asRead) - clubWins(a.market, asRead)) : rows);
      const own = (rows: typeof found.rows) => otherSchoolsLast(rows, asRead);
      const few = onlySport(read(q)) ? found.rows.filter(winsGame).length < 4 : !found.rows.some((r) => winsGame(r) && own([r, ...found.rows])[0] === r);
      if (found.total > found.rows.length && few && winnersAsked(read(q))) {   // "big payout" began with a 1.07x favorite (Jan 1)
        const wins = apply(store, { ...FilterState.parse({ q, tz, ...TEAM_BETS }), page_size: PHRASE_POOL }, undefined, undefined, { quick: true }).rows.filter(winsGame);
        found.rows = [...wins, ...found.rows.filter((r) => !wins.some((w) => w.market === r.market))];
      }
      const games = anyGame(read(q)) ? apply(store, { ...FilterState.parse({ q, tz, ...TEAM_BETS }), page_size: TEAM_POOL }, undefined, undefined, { quick: true }).rows.filter(winsGame) : [];
      const title = (r: (typeof found.rows)[number]) => [r.market.question, r.market.event ?? "", fullTitle(r.market, r.side), fullTeams(r.market), ...shortNames(r.market.event ?? "")].join(" | ");   // "sixers" is the 76ers too, not only cricket's Sydney Sixers
      // as typed, and as read: "man u" is "manchester united", and Manchester City against Leeds United holds both words; "ohio st" is Ohio State, not Ohio against North Dakota State
      const lead = own(phraseFirst(phraseFirst(ownWordsFirst(clubFirst(winnersFirst(found.rows, q, read)), asRead, title), asRead, title), q, title)).slice(0, 4);
      const teams = polyTeamRows(read(q), () => apply(store, { ...FilterState.parse({ q, tz, ...TEAM_BETS }), page_size: TEAM_POOL }, undefined, undefined, { quick: true }).rows);
      const page = { rows: (games.length ? favorites(mostTraded(games, (m) => m.event_id)) : teams ?? typedSides(lead, q, read)).slice(0, 4) };
      const poly = page.rows.map(hit);
      // a Kalshi bet's page needs an account: signed out, the bets that can be checked right here come first, with one place kept for Kalshi (mergeHits)
      return parsed.data.kalshi === "first" ? [...kalshi, ...poly]   // both sites' in full: a parlay's bets are all from one, so neither may push the other out
        : mergeHits(kalshi, poly, me.user || !authEnabled() ? "kalshi" : "poly");
    };
    let markets = find(parsed.data.q);
    const near = () => nearLines(store, parsed.data.q, tz)?.rows.slice(0, 4).map(hit) ?? [];
    if (!markets.length && lineTyped(parsed.data.q)) markets = near();
    // "lakers 60", "spurs +150": odds typed after the name found nothing, each read as a word the title must hold (lib/check/typed-odds.ts).
    // Only when the search as typed finds nothing, and never down to filler words alone. Not for the parlay checker ("first"): its search
    // is its own (lib/data/parlaySearch.ts reads a number as a line).
    if (!markets.length && parsed.data.kalshi !== "first") {
      const plain = withoutOdds(parsed.data.q);
      if (plain && !asksNothing(plain, store.search.cities)) markets = find(plain);
    }
    // "shai over 30": his nearest lines, on that side (Jan 1)
    if (!markets.length) markets = near();
    // "bitcoin 100k" with no bet at that price: the nearest ones. Every bet, both sides: of the first 200 rows, each bet on its likelier side, "bitcoin
    // above 100k" offered $54,000 with $75,000 open (Jan 2)
    const at = markets.length ? undefined : priceAsked(parsed.data.q);
    if (at && !asksNothing(at.rest, store.search.cities)) {
      const { rows } = apply(store, { ...FilterState.parse({ q: at.rest, tz, view: "markets", group_by_event: false, win_prob_min: 0 }), page_size: 1_000 }, undefined, undefined, { quick: true });
      const below = /\b(?:under|below)\b/i.test(parsed.data.q), once = [...new Map(rows.map((r) => [r.market.id, r])).values()];
      markets = nearestPrices(once, at, (r) => r.market, /\b(?:over|above|reach(?:es)?|hits?)\b/i.test(parsed.data.q)).slice(0, 4).map((r) => hit({ ...r, side: r.market.sides.find((s) => s.side_index === (below && /\b(?:above|reach|hit)\b/i.test(r.market.question) && !/\(LOW\)/.test(r.market.question) ? 1 : 0)) ?? r.side }));
    }
    const team = markets.length ? undefined : withoutPlayoffs(parsed.data.q);   // "bills playoffs": their games
    if (team && !asksNothing(team, store.search.cities)) markets = find(team);
    // "ravens and chiefs", "bills or chiefs": no one bet has both, so each one's in turn, who wins first. Kalshi's search did this, Polymarket's found nothing (Dec 31)
    const several = markets.length ? undefined : severalAsked(parsed.data.q);
    const each = several && eachOf(several.parts, (p) => { const wins = find(`${p} ml`), rows = wins.flatMap((h) => { const m = store.byId.get(h.id); return m ? [{ market: m, side: m.best }] : []; });
      if (several.teams && rows.length === wins.length && !teamPlays(rows, parse(p, { cities: store.search.cities, tz }))) return [];   // a Kalshi bet has its own check
      return wins.length || several.teams ? wins : find(p); }, several.any);
    if (each) markets = inTurns(each).filter((h, i, all) => all.findIndex((x) => x.id === h.id && x.side_index === h.side_index) === i).slice(0, 4);
    const named = markets.length ? undefined : withoutDay(parsed.data.q, store.search.cities, tz);
    if (named) markets = find(named);
    // "derrick henry 100 yards" with nothing near 100: his yards. "jokic rebounds" with only his points open: those (Jan 2). All bets has the same (lib/data/respond.ts)
    // Not the parlay checker, as above
    const alone = !markets.length && parsed.data.kalshi !== "first", bare = alone ? withoutNumber(parsed.data.q, tz) : undefined;
    if (bare && !priceAsked(parsed.data.q) && !asksNothing(bare, store.search.cities)) markets = find(bare);
    const name = markets.length || !alone ? undefined : withoutStat(bare ?? parsed.data.q);
    if (name && !asksNothing(name, store.search.cities)) {
      const rows = apply(store, { ...FilterState.parse({ q: name, tz, view: "markets", group_by_event: false, win_prob_min: 0 }), page_size: PHRASE_POOL }, undefined, undefined, { quick: true }).rows;
      if (onPlayer(rows, name) || teamPlays(rows, parse(name, { cities: store.search.cities, tz }))) markets = find(name);
    }
    const other = markets.length ? undefined : anyDay(parsed.data.q, store.search.cities, tz);
    return Response.json({ markets, ...(other && find(other).length ? { any_day: other } : {}) } satisfies CheckSearchResponse, { headers: foundCache(!!ks || !parsed.data.kalshi) });
  });
}
