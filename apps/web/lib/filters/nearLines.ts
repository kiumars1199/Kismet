// "shai over 30" when his open lines are 24.5 and 39.5, "lakers over 300": no bet has that number, so every search said nothing was found (Jan 1).
// The nearest lines there are, on the side typed. Polymarket's bets; Kalshi's have nearSides (lib/check/kalshi-find.ts). Asked only when the search finds nothing.
import { polySpread, spreadAsked } from "@/lib/check/spread";
import { totalAsked } from "@/lib/check/total";
import type { Store } from "@/lib/data/store";
import { parse } from "@/lib/search/parse";
import { plainLines } from "@/lib/search/typed";
import type { Side, StoreMarket } from "@/lib/types";
import { apply } from "./apply";
import { sideTyped, type SideTyped } from "./sideTyped";
import { FilterState } from "./state";

const LINE = /^(.*)\bO\/U (\d+(?:\.\d+)?)/, MOST = 400;
/** A line further off than this share of the number typed is another kind of bet: "over 30" is a player's points, not his 5.5 assists. */
const FAR = 0.35;
const SPREAD = /^(.*?)\bSpread: .+ \(-(\d+(?:\.\d+)?)\)$/;

/** What a player does: "burrow 2 passing tds" is a line, however small its number. */
const STAT = /\b(?:touchdowns?|tds?|threes|3-pointers|points|pts|rebounds|assists|steals|blocks|receptions|catches|goals|corners)\b/i;

export interface NearLines { rows: { market: StoreMarket; side: Side }[]; /** there is a line at the number typed: "burrow 2 passing tds" */ exact: boolean; /** the search that finds them, and the reader that keeps only them */ q: string; sideTyped: SideTyped }

/** undefined = no number was typed, nobody was named, or no line is near it. */
export function nearLines(store: Store, typed: string, tz?: string): NearLines | undefined {
  const read = (s: string) => parse(s, { cities: store.search.cities, tz });
  const spread = spreadAsked(plainLines(typed), read);
  if (spread) return nearSpreads(store, spread, tz);
  const ask = totalAsked(plainLines(typed), read);
  if (!ask || (!ask.way && ask.n < 9 && !STAT.test(ask.rest))) return undefined;   // a small number alone is part of a name: "game 7"
  const q = ask.rest.replace(/\s+/g, " ").trim();
  const f = { ...FilterState.parse({ q, tz, view: "markets", group_by_event: false, win_prob_min: 0 }), page_size: MOST };
  // the nearest line below and above the number, for each game's total and each thing a player does
  const near = new Map<string, { market: StoreMarket; side: Side; off: number }>();
  for (const { market, side } of apply(store, f, undefined, undefined, { quick: true, sideTyped }).rows) {
    const line = LINE.exec(market.question);
    if (!line) continue;
    const by = Number(line[2]) - ask.n, off = Math.abs(by), key = `${market.event_id} ${line[1]} ${by < 0}`, now = near.get(key);
    if (off <= Math.max(1, ask.n * FAR) && !(now && now.off <= off)) near.set(key, { market, side: ask.way ? side : market.sides[0]!, off });
  }
  if (!near.size) return undefined;
  const all = [...near.values()].sort((a, b) => a.off - b.off), exact = !all[0]!.off, rows = exact ? all.filter((r) => !r.off) : all, sides = new Map(rows.map((r) => [r.market.id, r.side]));
  return { rows, exact, q, sideTyped: () => (m) => sides.get(m.id) ?? null };
}

/** "chiefs -12.5" with lines at 10.5 and 13.5 open: the nearest below and above, on the side of the team typed, one game's each. */
function nearSpreads(store: Store, ask: NonNullable<ReturnType<typeof spreadAsked>>, tz?: string): NearLines | undefined {
  const q = ask.rest.replace(/\s+/g, " ").trim();
  const f = { ...FilterState.parse({ q, tz, view: "markets", group_by_event: false, win_prob_min: 0 }), page_size: MOST };
  const near = new Map<string, { market: StoreMarket; side: Side; off: number }>();
  for (const { market } of apply(store, f, undefined, undefined, { quick: true }).rows) {
    const x = polySpread(market, ask), line = SPREAD.exec(market.question);
    if (x?.off === undefined || !line) continue;
    const key = `${market.event_id} ${line[1]} ${Number(line[2]) < ask.n}`, now = near.get(key);
    if (!(now && now.off <= x.off)) near.set(key, { market, side: market.sides[x.side]!, off: x.off });
  }
  if (!near.size) return undefined;
  const all = [...near.values()].sort((a, b) => a.off - b.off), exact = !all[0]!.off, rows = exact ? all.filter((r) => !r.off) : all, sides = new Map(rows.map((r) => [r.market.id, r.side]));
  return { rows, exact, q, sideTyped: () => (m) => sides.get(m.id) ?? null };
}
