// "games today", "who wins tonight": no sport and no team named. Both lists began with whatever came first on the clock, a little-known Counter-Strike match (Jan 2).
// The games people trade most lead; esports, and the sports with a hundred small matches a day, come after. The same for everyone.
import type { Side, StoreMarket } from "@/lib/types";
import type { ParsedQuery } from "./parse";

export const anyGame = (p: ParsedQuery): boolean => !p.text.length && p.topics?.length === 1 && p.topics[0] === "sports" && (!p.sort || p.sort.key === "volume") && !p.pays && !p.chance && !p.price;

const SMALL = new Set(["esports", "tennis", "cricket", "sports"]);
/** Stable: a game's own bets keep their order. `game`: which game a bet is on. */
export function mostTraded<R extends { market: StoreMarket }>(rows: readonly R[], game: (m: StoreMarket) => string): R[] {
  const keys = rows.map((r) => game(r.market)), most = new Map<string, number>();
  rows.forEach(({ market: m }, i) => most.set(keys[i]!, Math.max(most.get(keys[i]!) ?? 0, m.volume || 0)));
  const small = (r: R) => Number(SMALL.has(r.market.niche));
  return rows.map((r, i) => ({ r, n: most.get(keys[i]!)! })).sort((a, b) => small(a.r) - small(b.r) || b.n - a.n).map(({ r }) => r);
}

/** One bet a game, its favorite to win: of Polymarket's three for a soccer game, not "Espanyol to win or draw". */
export function favorites(rows: readonly { market: StoreMarket }[]): { market: StoreMarket; side: Side }[] {
  const best = new Map<string, { market: StoreMarket; side: Side }>();
  for (const { market: m } of rows) {
    if (/\bdraw\?$/i.test(m.question)) continue;
    for (const side of /^yes$/i.test(m.sides[0]!.outcome) ? [m.sides[0]!] : m.sides) {
      const now = best.get(m.event_id);
      if (!now || side.win_prob > now.side.win_prob) best.set(m.event_id, { market: m, side });
    }
  }
  return [...best.values()];
}
