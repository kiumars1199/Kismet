// Plain-language labels and token classes shared by rows, cards, BetCard and the drawer (docs/06 § Display language).
import { TAXONOMY, topicsOf } from "@/lib/taxonomy";
import { formatCount, money, type Chance } from "@/lib/format";
import type { Execution, Market, Verdict } from "@/lib/types";

/** Return color: ≥10% strong green, 3–10% green, 0–3% grey, <0 red. */
export function returnTone(roi: number | null | undefined): string {
  if (typeof roi !== "number" || !Number.isFinite(roi)) return "text-muted";
  return roi >= 10 ? "text-accent font-semibold" : roi >= 3 ? "text-positive" : roi >= 0 ? "text-muted" : "text-negative";
}

export const chanceTone = (c: Chance | null) =>
  c === "Leans your way" ? "text-soft" : c === "Long shot" ? "text-warning" : "text-muted";

/** Short topic label for a market: the sports league, else the category ("Weather & Climate" → "Weather"). */
/** The topic a market sits under, as a breadcrumb: label as on the cards, linking to All markets filtered to it. */
export function topicCrumb(m: Pick<Market, "category" | "niche" | "tags" | "market_type">): { label: string; href: string } {
  const ids = topicsOf(m as Market);
  let id: string = m.category;
  if (m.category === "sports") {
    const named = [...ids].filter((x) => !x.endsWith(".other"));
    id = named.find((x) => x.split(".").length === 3) ?? named.find((x) => x.split(".").length === 2) ?? id;
  }
  return { label: topicLabel(m), href: `/markets?${id.includes(".") ? "t" : "c"}=${encodeURIComponent(id)}` };
}

export function topicLabel(m: Pick<Market, "category" | "niche" | "tags" | "market_type">): string {
  const ids = topicsOf(m as Market);
  if (m.category === "sports") {
    // docs/17 fix 14: the league or competition when known ("La Liga"), else the sport ("Soccer")
    const named = [...ids].filter((id) => !id.endsWith(".other"));
    const t = named.find((id) => id.split(".").length === 3) ?? named.find((id) => id.split(".").length === 2);
    if (t) return TAXONOMY[t]!.label;
  }
  return (TAXONOMY[m.category]?.label ?? m.category).split(" & ")[0]!;
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  "worth it": "Fair fill",
  thin: "Spread eats most of this",
  "not worth it": "Price too high right now",
  "no sellers": "No sellers right now",
  "no book": "No order book right now",
};

export type Note = { text: string; tone: "warning" | "negative" | "muted" };

/** Quiet price-check notes for a row/card: only speaks up when something's wrong. The "unusually high" edge warning
 *  lives in the drawer only (docs/17 fix 1): repeated on every card it was noise; cards show what similar bets returned. */
export function rowNotes(x: Execution | undefined): Note[] {
  const out: Note[] = [];
  if (x?.verdict === "not worth it") out.push({ text: VERDICT_LABEL["not worth it"], tone: "negative" });
  else if (x?.verdict === "thin") out.push({ text: VERDICT_LABEL.thin, tone: "warning" });
  if (x && x.book_ok !== false && x.verdict !== "not worth it" && x.capacity_usd != null && x.capacity_usd < 100)
    out.push({ text: `Only ~${money(Math.round(x.capacity_usd))} available at this price`, tone: "warning" });
  return out;
}

export const NOTE_TONE: Record<Note["tone"], string> = { warning: "text-warning", negative: "text-negative", muted: "text-muted" };

/** P9: "pts" was unexplained; T-289: the help, the number and the verdict are all lib/betFigures (the gap, won − price). */
export { PTS_HELP } from "@/lib/betFigures";
/** Tone class for a verdict (lib/betFigures `verdict`). */
export const VERDICT_TONE = { up: "text-soft", thin: "text-muted", down: "text-negative" } as const;

const TYPE_WORDS: Record<Market["market_type"], string> = {
  moneyline: "match-winner bets", spreads: "handicap bets", totals: "over/under bets", props: "prop bets",
  "yes/no": "yes/no bets", "multi-outcome": "multiple-choice bets",
};
/** The engine's own kinds of history (pipeline classify), in words. Not the card's topic: a La Liga bet's history is all of soccer. */
const NICHE_WORDS: Record<string, string> = {
  nfl: "NFL", nba: "NBA", nhl: "NHL", mlb: "MLB", ufc: "UFC", f1: "F1", cfb: "college football", ncaab: "college basketball",
  bitcoin: "Bitcoin", ethereum: "Ethereum", solana: "Solana", xrp: "XRP", fed: "Fed", sports: "other sports", crypto: "other crypto",
};
const CATEGORY_WORDS: Record<string, string> = { sports: "sports", crypto: "crypto", geopolitics: "world news" };
/** What the estimate is built from, in words: model_level nmt / niche / cat / all. It names the history that was really used (Dec 24: a bet on
 *  a basketball player whose estimate stands on every sport said "NBA bets of every kind", and a La Liga one "La Liga bets"). */
export function basisWords(m: Pick<Market, "category" | "niche" | "market_type">, s: { model_level: string }): string {
  const niche = NICHE_WORDS[m.niche] ?? m.niche;
  switch (s.model_level) {
    case "nmt": return `${niche} ${TYPE_WORDS[m.market_type]}`;
    case "niche": return `${niche} bets`;
    case "cat": return `${CATEGORY_WORDS[m.category] ?? m.category} bets of every kind`;
    default: return "bets of every kind";
  }
}
/** How long before closing the past prices were read, in words. */
export const beforeClose = (h: number): string => (h <= 1 ? "about an hour" : h < 24 ? `about ${h} hours` : h < 48 ? "about a day" : h < 168 ? `about ${Math.round(h / 24)} days` : "about a week");
/** "about 240 similar past bets"; never a four-digit count on a card. */
export const pastBets = (n: number) => (n >= 1000 ? "over a thousand similar past bets" : `about ${Math.max(1, Math.round(n))} similar past bets`);
/** The drawer's and cards' plain sentence for what an estimate stands on: "about 130 similar past bets in NFL match-winner bets". */
export const similarBasis = (m: Pick<Market, "category" | "niche" | "market_type">, s: { model_level: string; model_neff: number }) => `${pastBets(s.model_neff)} in ${basisWords(m, s)}`;
/** The basis behind a number, one tap away, in plain words (it read "Model: NBA · props · ~1 h · 308 eff. samples · 2,142 events (category level)").
 *  Same facts: the sample, the events, what kind of bets, how long before closing. The technical line stays in the drawer's "Details for pros". */
export const plainBasis = (m: Pick<Market, "category" | "niche" | "market_type" | "horizon_h">, s: { model_level: string; model_neff: number; model_events: number }): string =>
  `Based on ${formatCount(s.model_events)} past events in ${basisWords(m, s)}, priced ${beforeClose(m.horizon_h)} before closing. Many overlap, so we count them as about ${formatCount(Math.max(1, s.model_neff))} separate bets.`;
