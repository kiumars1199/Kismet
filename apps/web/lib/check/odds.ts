// "nfl underdogs", "long shots", "+150", "under 45%": searches for how likely a bet is, read the same way on the Parlay page and in Check a bet (Dec 27).
import { kalshiSearchRank } from "@/lib/kalshiGame";
import type { ParsedQuery } from "@/lib/search/parse";
import type { StoreMarket } from "@/lib/types";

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
