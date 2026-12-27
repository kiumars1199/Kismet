// The card's payout multiplier text on its own, so small client modules (lib/parlay, the global combo tray) can print it
// without pulling lib/card into every page's first-load JS (the / budget, scripts/perf/landing-js.mjs).
import { KALSHI_ID_PREFIX } from "@/lib/kalshiId";

export const multX = (x: number) => `${x >= 100 ? Math.round(x) : x >= 10 ? x.toFixed(1).replace(/\.0$/, "") : x.toFixed(2)}x`;
/** A Kalshi payout multiplier as Kalshi's card prints it: two decimals at any size ("20.83x"), never "1.00x" above 1. */
export const kalshiMultText = (x: number): string => {
  const r = Math.round(x * 100) / 100;
  // a 99.5c bet pays 1.0047x ($10 -> $10.05): never print "1.00x" for a payout above 1 (audit, Dec 12)
  if (!(r <= 1 && x > 1)) return `${r.toFixed(2)}x`;
  // the fewest decimals (3 or more) that still read above 1: 0.999 pays 1.00093 -> "1.0009x", never "1.000x" (review, Dec 12)
  for (let d = 3; d < 8; d++) { const t = (Math.floor(x * 10 ** d) / 10 ** d).toFixed(d); if (Number(t) > 1) return `${t}x`; }
  return ">1x";
};
/** What a bet pays, as its own card prints it, for code that holds only its id: it said "1.2x" beside a card's 1.25x (Dec 26), and "1.00x" for a
 *  Kalshi bet that pays 1.004x (Dec 27). */
export const hitPays = (m: { id: string; pays: number | null }): string => (!m.pays ? "—" : m.id.startsWith(KALSHI_ID_PREFIX) ? kalshiMultText(m.pays) : multX(m.pays));
