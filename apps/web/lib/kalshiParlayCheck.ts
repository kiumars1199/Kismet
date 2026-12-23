// Dec 23 (Marc added Kalshi's API keys): does the site get Kalshi's own parlay prices right now? One real lookup for two open games, the same one
// the Parlay page makes (lib/kalshiCombo.ts), shared by every server for CHECK_TTL_S, so visitors to /status never cause more than that. Server only.
import "server-only";
import type { StoreMarket } from "@/lib/types";
import { kalshiKeyProblem } from "@/lib/kalshiAuth";
import { lookupCombo, type ComboCheckBody } from "@/lib/kalshiCombo";
import { isKalshiGame } from "@/lib/kalshiGame";

export const CHECK_TTL_S = 6 * 3600;
/** on: Kalshi answered (a price, or nobody selling that pair now). estimate: no key, or Kalshi refused it. unknown: this try says neither. */
export type ParlayPrices = { state: "on" | "estimate" | "unknown"; why: string };

/** Up to two pairs of the busiest open games that start in the next days: each leg from another event. */
export function checkPairs(markets: Pick<StoreMarket, "id" | "event_id" | "kalshi_ticker" | "niche" | "volume" | "hours_to_close">[]): ComboCheckBody["legs"][] {
  const seen = new Set<string>();
  const games = markets.filter((m) => m.kalshi_ticker && isKalshiGame(m) && m.hours_to_close > 6)
    .sort((a, b) => b.volume - a.volume)
    .filter((m) => !seen.has(m.event_id) && !!seen.add(m.event_id));
  const leg = (m: (typeof games)[number]) => ({ ticker: m.kalshi_ticker!, side: "yes" as const });
  return [games.slice(0, 2), games.slice(2, 4)].filter((p) => p.length === 2).map((p) => p.map(leg));
}

export async function parlayPrices(markets: () => Promise<Parameters<typeof checkPairs>[0]>, look: typeof lookupCombo = lookupCombo): Promise<ParlayPrices> {
  const problem = kalshiKeyProblem();
  if (problem) return { state: "estimate", why: problem };
  let why = "no games to try";
  for (const legs of checkPairs(await markets())) {
    const q = await look({ legs });
    if (q.ok) return { state: "on", why: "priced" };
    if (q.code === "no_ask") return { state: "on", why: q.error };
    if (q.code === "auth" || q.code === "no_key") return { state: "estimate", why: q.error };
    why = q.error;
  }
  return { state: "unknown", why };
}
