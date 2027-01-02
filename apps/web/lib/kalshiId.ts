// The two Kalshi facts small shared pieces need (the header's bell, the "I placed this" button). In their own file: lib/kalshiHome.ts would put the
// whole title code in every page's first load, the landing's too (its 150 kB budget, pnpm check:js).
/** What a Kalshi bet's id starts with ("kalshi:<ticker>"). */
export const KALSHI_ID_PREFIX = "kalshi:";
/** Kalshi's taker fee per contract, in dollars: 7% x price x (1 - price), times the bet's own multiplier (Market.fee_mult: 0 where Kalshi charges none). */
export const kalshiFee = (ask: number, mult = 1): number => 0.07 * mult * ask * (1 - ask);
/** A bet's own fee multiplier from the index's `meta.fee_mult`: its ticker first (Kalshi can set one for a single game or bet), then its series.
 *  Undefined = the standard fee. `t`: an index row (ticker first, series fifth). */
export const feeMultIn = (all: Record<string, number> | undefined, t: readonly [string, unknown, unknown, unknown, string, ...unknown[]]): number | undefined =>
  all && (all[t[0]] ?? all[t[4]]);
