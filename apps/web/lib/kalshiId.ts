// The two Kalshi facts small shared pieces need (the header's bell, the "I placed this" button). In their own file: lib/kalshiHome.ts would put the
// whole title code in every page's first load, the landing's too (its 150 kB budget, pnpm check:js).
/** What a Kalshi bet's id starts with ("kalshi:<ticker>"). */
export const KALSHI_ID_PREFIX = "kalshi:";
/** Kalshi's taker fee per contract, in dollars: 7% x price x (1 - price). */
export const kalshiFee = (ask: number): number => 0.07 * ask * (1 - ask);
