// "nfl underdogs", "long shots", "+150", "under 45%": searches for how likely a bet is, read the same way on the Parlay page and in Check a bet (Dec 27).
import { kalshiSearchRank } from "@/lib/kalshiGame";
import type { ParsedQuery } from "@/lib/search/parse";
import type { Side, StoreMarket } from "@/lib/types";

export interface OddsAsked {
  /** Teams by who is likelier to win. undefined = not asked, or asked about a spread or a total. */
  odds?: "favorite" | "underdog";
  /** What the list's filter needs beyond the words. It looks at one side of a bet, the likelier one, and leaves out those under 40%: "long shots" and
   *  "+150" found nothing, and "underdogs" had none under 40%. */
  filter: { market_types?: ["moneyline"]; side?: "underdog"; win_prob_min?: 0 };
}
export function oddsAsked(p: ParsedQuery): OddsAsked {
  const odds = (p.side === "favorite" || p.side === "underdog") && !p.marketTypes?.some((t) => t !== "moneyline") ? p.side : undefined;
  const low = odds === "underdog" || ((p.chance ?? p.price)?.[1] ?? 1) <= 0.5 || (p.pays?.[0] ?? 0) >= 2;
  return { odds, filter: { ...(odds ? { market_types: ["moneyline"], win_prob_min: 0 } : {}), ...(low ? { side: "underdog", win_prob_min: 0 } : {}) } };
}

/** Each game's team to win that costs most (its favorite), or its others. A draw is neither. */
export function teamsBy(ms: readonly StoreMarket[], odds: "favorite" | "underdog"): Set<string> {
  const ask = (m: StoreMarket) => m.sides[0]?.ask ?? 0, top = new Map<string, number>();
  const teams = ms.filter((m) => kalshiSearchRank(m) === 2 && ask(m) > 0 && !/^(?:tie|draw)$/i.test(m.sides[0]!.outcome));
  for (const m of teams) top.set(m.event_id, Math.max(top.get(m.event_id) ?? 0, ask(m)));
  return new Set(teams.filter((m) => (ask(m) === top.get(m.event_id)) === (odds === "favorite")).map((m) => m.id));
}

/** The same on Polymarket's bets, where one bet holds both teams (its likelier side is the favorite) and soccer has a Yes or No for each team: bet id → the side
 *  that is asked for. "underdogs" on Parlay began with the favorite (Dec 31). Two teams level are neither. */
export function polySidesBy(ms: readonly StoreMarket[], odds: "favorite" | "underdog"): Map<string, 0 | 1> {
  const out = new Map<string, 0 | 1>(), soccer = new Map<string, StoreMarket[]>();
  for (const m of ms) {
    const [a, b] = m.sides;
    if (m.market_type !== "moneyline" || !a?.ask || !b?.ask || /\bend in a draw\b/i.test(m.question)) continue;
    if (/^yes$/i.test(a.outcome)) { if (/\bwin on \d{4}-/i.test(m.question)) soccer.set(m.event_id, [...(soccer.get(m.event_id) ?? []), m]); }   // not "Will Chronicle play for Karmine Corp"
    else if (a.ask !== b.ask) {
      const n = (a.ask > b.ask) === (odds === "favorite") ? 0 : 1;
      // hardly traded, both sides can cost far over half: the cheaper one at 80% is no underdog
      if (odds === "favorite" || m.sides[n]!.ask! <= 0.5) out.set(m.id, n);
    }
  }
  for (const teams of soccer.values()) {
    const top = Math.max(...teams.map((m) => m.sides[0]!.ask!));
    if (teams.length === 2 && teams[0]!.sides[0]!.ask !== teams[1]!.sides[0]!.ask) for (const m of teams) if ((m.sides[0]!.ask === top) === (odds === "favorite")) out.set(m.id, 0);
  }
  return out;
}

/** "nba underdogs" in Check a bet and the header's search, Polymarket's bets: `bets` (who wins, the soonest first) on the team asked for, one per game.
 *  They listed "Al Horford: 2 or more 3-pointers made" (Dec 31). undefined = not asked: search as usual. */
export function polyTeamRows<R extends { market: StoreMarket; side: Side }>(p: ParsedQuery, bets: () => readonly R[]): R[] | undefined {
  const { odds } = oddsAsked(p);
  if (!odds) return undefined;
  const rows = bets(), sides = polySidesBy(rows.map((r) => r.market), odds), seen = new Set<string>();
  return rows.flatMap((r) => {
    const n = sides.get(r.market.id);
    if (n === undefined || seen.has(r.market.id)) return [];
    const ask = r.market.sides[n]!.ask ?? 0;
    if (p.chance && (ask < p.chance[0] || ask > p.chance[1])) return [];   // "big favorites" listed a 55% one (Jan 2)
    seen.add(r.market.id);
    return [{ ...r, side: r.market.sides[n]! }];
  });
}
/** The filter for `bets` above. */
export const TEAM_BETS = { view: "markets", group_by_event: false, market_types: ["moneyline"], win_prob_min: 0, sort: { key: "closes", dir: "asc" } } as const, TEAM_POOL = 1_000;
