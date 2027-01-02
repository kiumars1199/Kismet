// "shai over 30" when his open lines are 24.5 and 39.5, "lakers over 300": no bet has that number, so every search said nothing was found (Jan 1).
// The nearest lines there are, on the side typed. Polymarket's bets; Kalshi's have nearSides (lib/check/kalshi-find.ts). Asked only when the search finds nothing.
import { polySpread, polyTeam, spreadAsked } from "@/lib/check/spread";
import { totalAsked, type TotalAsk } from "@/lib/check/total";
import type { Store } from "@/lib/data/store";
import { parse } from "@/lib/search/parse";
import { plainLines } from "@/lib/search/typed";
import type { Side, StoreMarket } from "@/lib/types";
import { apply } from "./apply";
import { sideTyped, TEAM_LINE, type SideTyped } from "./sideTyped";
import { FilterState } from "./state";

const LINE = /^(.*)\bO\/U (\d+(?:\.\d+)?)/, MOST = 400;
/** A line further off than this share of the number typed is another kind of bet: "over 30" is a player's points, not his 5.5 assists. */
const FAR = 0.35;
const SPREAD = /^(.*?)\bSpread: .+ \(-(\d+(?:\.\d+)?)\)$/;

/** What a player does: "burrow 2 passing tds" is a line, however small its number. */
const STAT = /\b(?:touchdowns?|tds?|threes|3-pointers|points|pts|rebounds|assists|steals|blocks|receptions|catches|goals|corners)\b/i;

/** The number is a line, not the odds: "over 30 points", "threes under 3" (Jan 1: Check a bet took the 30 for a price, dropped it and began with "10 or more points"). */
export const lineTyped = (q: string): boolean => /\b(?:over|under|o\/u)\b/i.test(q) || STAT.test(q) || /\b(?:yards|yds)\b/i.test(q);

export interface NearLines { rows: { market: StoreMarket; side: Side }[]; /** there is a line at the number typed: "burrow 2 passing tds" */ exact: boolean; /** the search that finds them, and the reader that keeps only them */ q: string; sideTyped: SideTyped }

/** undefined = no number was typed, nobody was named, or no line is near it. `ok`: only these bets count (the parlay builder's can all be bought). */
export function nearLines(store: Store, typed: string, tz?: string, ok: (m: StoreMarket) => boolean = () => true): NearLines | undefined {
  const read = (s: string) => parse(s, { cities: store.search.cities, tz });
  const spread = spreadAsked(plainLines(typed), read);
  if (spread) return nearSpreads(store, spread, tz, ok);
  const league = leagueTotals(store, plainLines(typed), read, tz, ok);
  if (league) return league;
  const ask = totalAsked(plainLines(typed), read);
  if (!ask || ask.league || (!ask.way && ask.n < 9 && !STAT.test(ask.rest))) return undefined;   // a small number alone is part of a name: "game 7"
  const q = ask.rest.replace(/\s+/g, " ").trim(), found = lines(store, q, ask, tz, ok);
  // "chiefs over 45 points" is the game's total, not their own 34.5 (Jan 2). The game's title doesn't say "points"
  const game = POINTS.test(q) && !(found && found.off <= Math.max(3, ask.n * 0.1)) ? lines(store, q.replace(POINTS, " ").replace(/\s+/g, " ").trim(), ask, tz, (m) => ok(m) && GAME_LINE.test(m.question)) : undefined;
  return game && !(found && found.off <= game.off) ? game : found;
}

const POINTS = /\b(?:points?|pts)\b/gi;
function lines(store: Store, q: string, ask: TotalAsk, tz: string | undefined, ok: (m: StoreMarket) => boolean): (NearLines & { off: number }) | undefined {
  const f = { ...FilterState.parse({ q, tz, view: "markets", group_by_event: false, win_prob_min: 0 }), page_size: MOST };
  // the nearest line below and above the number, for each game's total and each thing a player does
  const near = new Map<string, { market: StoreMarket; side: Side; off: number }>();
  for (const { market, side } of apply(store, f, undefined, undefined, { quick: true, sideTyped }).rows) {
    const line = LINE.exec(market.question);
    if (!line || !ok(market)) continue;
    // one team's points: that team's, and the whole game's unless a half was typed
    const team = TEAM_LINE.exec(market.question);
    if (team && ((team[2] && !ask.read.periods) || !ask.typed.some((w) => polyTeam(market.niche, team[1]!).has(w)))) continue;
    const by = Number(line[2]) - ask.n, off = Math.abs(by), key = `${market.event_id} ${line[1]} ${by < 0}`, now = near.get(key);
    if (off <= Math.max(1, ask.n * FAR) && !(now && now.off <= off)) near.set(key, { market, side: ask.way ? side : market.sides[0]!, off });
  }
  if (!near.size) return undefined;
  const all = [...near.values()].sort((a, b) => a.off - b.off), exact = !all[0]!.off, rows = exact ? all.filter((r) => !r.off) : all, sides = new Map(rows.map((r) => [r.market.id, r.side]));
  return { rows, exact, q, off: all[0]!.off, sideTyped: () => (m) => sides.get(m.id) ?? null };
}

const NUMBER = /(?:^|\s)([ou])?(\d{1,3}(?:\.\d)?)(?=\s|$)/gi, TOTAL_WORD = /\b(?:over\s*\/\s*under|o\/u|over|under|total|totals|points?|pts|goals?|scored)\b/gi;
/** A game's own total: not one team's, one half's, a player's or its corners. */
const GAME_LINE = /\bvs\.? .+: O\/U (\d+(?:\.\d+)?)$/;
/** "nfl over 45.5" (Jan 1: nothing was found, with totals at 44.5 and 46.5 in every game): a league and a number, and nobody named. Each game's nearest totals, close to the number. */
function leagueTotals(store: Store, typed: string, read: (s: string) => ReturnType<typeof parse>, tz: string | undefined, ok: (m: StoreMarket) => boolean): NearLines | undefined {
  const found = [...typed.matchAll(NUMBER)], m = found[0];
  if (!m || found.length > 1) return undefined;
  const q = typed.replace(m[0], " ").replace(TOTAL_WORD, " ").replace(/\s+/g, " ").trim();
  if (!q || (q === typed.replace(m[0], " ").replace(/\s+/g, " ").trim() && !m[1])) return undefined;   // "nfl 45": no over, under or total
  const p = read(q);
  if (p.text.length || !p.topics?.length || !p.topics.every((t) => t.startsWith("sports.")) || p.marketTypes || p.periods) return undefined;
  const under = m[1]?.toLowerCase() === "u" || /\bunder\b/i.test(typed.replace(/\bover\s*\/\s*under\b/gi, " ")), x = Number(m[2]), n = Number.isInteger(x) ? x + (under ? -0.5 : 0.5) : x;
  const f = { ...FilterState.parse({ q, tz, view: "markets", group_by_event: false, win_prob_min: 0, market_types: ["totals"] }), page_size: 2_000 };
  const near = new Map<string, { market: StoreMarket; side: Side; off: number }>();
  for (const { market } of apply(store, f, undefined, undefined, { quick: true }).rows) {
    const line = GAME_LINE.exec(market.question), side = market.sides.find((s) => s.outcome === (under ? "Under" : "Over"));
    if (!line || !side || !ok(market)) continue;
    const by = Number(line[1]) - n, off = Math.abs(by), key = `${market.event_id} ${by < 0}`, now = near.get(key);
    if (off <= Math.max(1, n * 0.05) && !(now && now.off <= off)) near.set(key, { market, side, off });
  }
  if (!near.size) return undefined;
  const all = [...near.values()].sort((a, b) => a.off - b.off || a.market.closes_at - b.market.closes_at), exact = !all[0]!.off, rows = exact ? all.filter((r) => !r.off) : all, sides = new Map(rows.map((r) => [r.market.id, r.side]));
  return { rows, exact, q, sideTyped: () => (k) => sides.get(k.id) ?? null };
}

/** "chiefs -12.5" with lines at 10.5 and 13.5 open: the nearest below and above, on the side of the team typed, one game's each. */
function nearSpreads(store: Store, ask: NonNullable<ReturnType<typeof spreadAsked>>, tz: string | undefined, ok: (m: StoreMarket) => boolean): NearLines | undefined {
  const q = ask.rest.replace(/\s+/g, " ").trim();
  const f = { ...FilterState.parse({ q, tz, view: "markets", group_by_event: false, win_prob_min: 0 }), page_size: MOST };
  const near = new Map<string, { market: StoreMarket; side: Side; off: number }>();
  for (const { market } of apply(store, f, undefined, undefined, { quick: true }).rows) {
    const x = polySpread(market, ask), line = SPREAD.exec(market.question);
    if (x?.off === undefined || !line || !ok(market)) continue;
    const key = `${market.event_id} ${line[1]} ${Number(line[2]) < ask.n}`, now = near.get(key);
    if (!(now && now.off <= x.off)) near.set(key, { market, side: market.sides[x.side]!, off: x.off });
  }
  if (!near.size) return undefined;
  const all = [...near.values()].sort((a, b) => a.off - b.off), exact = !all[0]!.off, rows = exact ? all.filter((r) => !r.off) : all, sides = new Map(rows.map((r) => [r.market.id, r.side]));
  return { rows, exact, q, sideTyped: () => (m) => sides.get(m.id) ?? null };
}
