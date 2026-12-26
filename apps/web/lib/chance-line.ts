// The one win chance a screen shows, and the line that says what it rests on. Its own file (Dec 26): it was in lib/ice-home.ts, which needs the whole
// topic list (lib/taxonomy.ts), so "Check a bet", and every page that loads it ahead for a quick tap, downloaded that list for one line of text.
import { chancePct } from "@/lib/chance";
import type { Market, Side } from "@/lib/types";

/** The win chance a row shows (0–1). One accessor on purpose: the model's estimate today, the fair value later
 *  (docs/launch/handoff.md), so no screen reads `win_prob` on its own. */
export const shownChance = (s: Pick<Side, "win_prob">) => s.win_prob;

/** M2a: the chance a row will show and what it rests on. "sharp" = sharp sportsbooks' fair chance (side.fair); "market" =
 *  the market's own chance after fees (what one share costs, price + fee, as a probability). Nothing shows this yet (M2b). */
export function chanceOf(m: Pick<Market, "us" | "best"> | null | undefined, s: Side): { p: number; basis: "sharp" | "market" } {
  return { p: chanceP(m, s), basis: s.fair && Number.isFinite(s.fair.prob) ? "sharp" : "market" };
}
/** chanceOf(m, s).p alone, with no quote text built: the list filters and sorts every open bet on it on every request. */
export function chanceP(m: (Pick<Market, "us" | "best"> & { id?: string }) | null | undefined, s: Side): number {
  if (s.fair && Number.isFinite(s.fair.prob)) return s.fair.prob;
  // A Kalshi bet's card shows Kalshi's own price as the chance ("49%", lib/kalshiHome.ts kalshiChancePct), so its chance filters, facets and
  // sorts read that same number, not price + fee (audit, Dec 12: "Chance 50%+" listed a card saying 49%). A side with no ask has no chance.
  if (m?.id?.startsWith("kalshi:")) return s.ask > 0 && s.ask < 1 ? s.ask : 0;
  const us = m?.us && s.side_index === m.best.side_index ? m.us : null;   // betQuote's ask and fee (cardVenue's rule), without its text
  const ask = us ? us.ask : s.ask, fee = us ? us.fee : s.fee;
  return Math.min(0.99, ask != null ? ask + (fee ?? 0) : s.mid);   // price + fee can pass 99%: never print 100%
}

/** "81%": a chance or price as a whole percent. Never cents. */
export const wholePct = chancePct;

/** The one plain chance line a row prints: "Sharp sportsbooks: 72%" (what sharp sportsbooks give the bet) or "Market price: 72%"
 *  (the market's own chance after fees). Whole percent. Every list, the detail and the digest use this and no other wording. */
export const CHANCE_BASIS_LABEL = { sharp: "Sharp sportsbooks", market: "Market price" } as const;
export const chanceLineText = (c: { p: number; basis: "sharp" | "market" }) => `${CHANCE_BASIS_LABEL[c.basis]}: ${wholePct(c.p)}`;
export const chanceLine = (m: Pick<Market, "us" | "best"> | null | undefined, s: Side) => chanceLineText(chanceOf(m, s));
