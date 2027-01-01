// The Parlay checker's title and description: also the card a chat app draws for a shared parlay (Share on the checker copies /check/combo?legs=…).
// A friend's parlay came up as "Parlay checker. Add 2 or more bets…" (Dec 31), as if they had sent an empty form. The card now says it is a parlay
// and of how many bets. The count is in the link itself, so no bet data is loaded for it.
import type { Metadata } from "next";
import { parseLegsParam } from "./comboLegs";

export const PARLAY_METADATA = { title: "Parlay checker", description: "Add 2 or more bets and see the chance they all win, and what the parlay pays." } satisfies Metadata;

export function parlayMetadata(legs: string | undefined): Metadata {
  const n = parseLegsParam(legs).length;
  if (n < 2) return PARLAY_METADATA;
  return { ...PARLAY_METADATA, title: `A parlay of ${n} bets`, description: `See the ${n} bets, the chance ${n === 2 ? "both" : "they all"} win, and what the parlay pays. Market analytics, not financial advice. 18+.` };
}
