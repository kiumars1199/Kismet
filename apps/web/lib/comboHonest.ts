// M4 (docs/launch/PLAN-dec3.md): the plain words and the one extra-cost sum for a combo built from the honest list.
// Pure: shared by the Combos page, its detail sheet and tests. While no segment validates, nothing here says value, edge,
// best bet, top pick, worth it or stars: lib/data/edge.ts stays the only "is this a pick" rule.
import { chancePct } from "@/lib/chance";
import { comboX, type Leg } from "@/lib/combos";
import { CHANCE_BASIS_LABEL } from "@/lib/chance-line";

/** "About 18%": the combo's chance that every leg wins, as a whole percent. */
export function aboutPct(p: number): string {
  const t = chancePct(p);
  return t === "<1%" ? "Under 1%" : t === ">99%" ? "Over 99%" : `About ${t}`;
}

/** The one plain description of an honest combo: "All 3 legs win about 18% of the time. Pays 5.4x." */
export function honestComboLine(legs: number, chance: number, pays: number): string {
  const t = aboutPct(chance).replace(/^About /, "about ").replace(/^Under /, "under ").replace(/^Over /, "over ");
  return `${legs === 2 ? "Both legs" : `All ${legs} legs`} win ${t} of the time. Pays ${comboX(pays)}.`;
}

/** Where each leg's chance comes from, in the home list's own words: "Sharp sportsbooks 72% · Market price 65%". */
export function basisLine(legs: Pick<Leg, "p" | "basis" | "q_low">[]): string {
  return legs.map((l) => `${CHANCE_BASIS_LABEL[l.basis ?? "market"]} ${chancePct(l.p ?? l.q_low)}`).join(" · ");
}

/** The "how we got it" sentences in the detail: chance, payout, in plain words (no cents, no value words). */
export function honestExplain(legs: Pick<Leg, "p" | "q_low">[], chance: number, pays: number): { chance: string; pays: string } {
  const each = legs.map((l) => chancePct(l.p ?? l.q_low)).join(" × ");
  return {
    chance: `${legs.length === 2 ? "Both" : `All ${legs.length}`} bets have to win, so the chances multiply: ${each} ≈ ${chancePct(chance)}. These are different games, so we treat each result as separate.`,
    pays: `Each bet pays its own multiplier after fees and the winnings roll into the next one, so the payouts multiply to ${comboX(pays)}.`,
  };
}

/** Kalshi's combo price over the legs' own prices, whole percent: (Kalshi's price ÷ the legs' prices multiplied − 1) × 100.
 *  Both sides are asks before fees. null when Kalshi's price or any leg's price is missing. */
export function kalshiExtraPct(askCents: number | null | undefined, legs: Pick<Leg, "ask">[]): number | null {
  if (typeof askCents !== "number" || !(askCents > 0) || askCents >= 100 || legs.length < 2) return null;
  const legsPrice = legs.reduce((a, l) => a * l.ask, 1);
  if (!legs.every((l) => l.ask > 0 && l.ask < 1) || !(legsPrice > 0)) return null;
  return Math.round((askCents / 100 / legsPrice - 1) * 100);
}

/** "Kalshi's combo price takes about 26% more than the legs do": only when Kalshi's data permission is on and the price is there. */
export function kalshiExtraLine(o: { enabled: boolean; askCents: number | null | undefined; legs: Pick<Leg, "ask">[] }): string | null {
  if (!o.enabled) return null;
  const n = kalshiExtraPct(o.askCents, o.legs);
  if (n === null) return null;
  if (n >= 1) return `Kalshi's combo price takes about ${n}% more than the legs do`;
  if (n <= -1) return `Kalshi's combo price is about ${-n}% less than the legs' own prices`;
  return "Kalshi's combo price is about the same as the legs' own prices";
}

/** Every leg is priced on Kalshi itself: it has a Kalshi ticker and its link is Kalshi's. A leg priced on Polymarket (even one Kalshi also lists)
 *  is not compared with Kalshi's combo price. */
export const kalshiPricedLegs = (legs: Pick<Leg, "kalshi_ticker" | "url">[]): boolean =>
  legs.length >= 2 && legs.every((l) => !!l.kalshi_ticker && /^https?:\/\/([a-z0-9-]+\.)*kalshi\.com(\/|$)/i.test(l.url ?? ""));

/** Which side of the Kalshi market a leg buys, from its outcome label (never from its side index); null when the label is neither Yes nor No. */
export function kalshiLegSide(l: Pick<Leg, "outcome">): "yes" | "no" | null {
  const o = l.outcome.trim().toLowerCase();
  return o === "yes" ? "yes" : o === "no" ? "no" : null;
}
