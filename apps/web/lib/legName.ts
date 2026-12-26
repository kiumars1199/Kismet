// A parlay bet's name. Its own file, not lib/parlay.ts: that one is on pages that never name a bet (test/bundle-imports.test.ts).
import { fullTitle, plainTitle } from "@/lib/card";
import type { Leg } from "@/lib/combos";
import { KALSHI_ID_PREFIX, kalshiTitle } from "@/lib/kalshiHome";

/** A parlay's bet in plain words, from what a saved leg keeps: the Kalshi card's title for a Kalshi bet, else the cards' own. `game`: the game
 *  stands beside it (the Parlay page), so the title need not name it. A Polymarket bet that Kalshi also lists carries a ticker too: the id decides. */
export const legName = (l: Pick<Leg, "market_id" | "question" | "outcome" | "event" | "side_index" | "niche">, game = false): string =>
  l.market_id.startsWith(KALSHI_ID_PREFIX) ? kalshiTitle(l.question, l.outcome)
    : (game ? plainTitle : fullTitle)({ question: l.question, event: l.event, category: "other", niche: l.niche ?? "", market_type: "yes/no" } as never, { outcome: l.outcome, side_index: l.side_index });
