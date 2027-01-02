// A Kalshi link to a game being played (Jan 2): its bets are open on Kalshi, so "We couldn't find an open bet at that link. Try searching" sent people
// looking for what Kismet doesn't check. Read by the server and the browser: no data loading here.
import { gameCode, kalshiGameKey } from "@/lib/kalshiGame";
import type { KalshiIndex } from "@/lib/data/kalshi-index";

export const STARTED = "That game has started. Kismet checks bets before the game only.";

/** Is this link a game under way? `rows`: Kalshi's open bets; `parts`: the link's ticker parts; `now`: unix seconds. */
export function linkStarted(rows: KalshiIndex["rows"], parts: readonly string[], now: number): boolean {
  const ids = parts.map((p) => p.toUpperCase()).filter((p) => gameCode(kalshiGameKey({ kalshi_ticker: p })));
  return ids.length > 0 && rows.some((t) => t[10] != null && t[10] <= now && ids.some((id) => t[0] === id || t[0].startsWith(`${id}-`)));
}

/** In the browser: what a 404 from the two check routes says, when it is this. */
export const startedText = async (r: Response): Promise<string | undefined> =>
  ((await r.json().catch(() => null)) as { code?: string } | null)?.code === "started" ? STARTED : undefined;
