// Check a bet search (Dec 24): "ohio state" listed Ohio (vs Ball State) bets above Ohio State's. Each word matched somewhere in the title,
// and the list is in the screener's order, which knows nothing about the words. Titles that hold the typed words together, as typed, go
// first; the rest keep their order. One word, or no title with the phrase: nothing changes. Pure.

import { teamCities } from "@/lib/kalshiTeams";
import type { StoreMarket } from "@/lib/types";

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** How many of the screener's rows the route looks through before it keeps 4: enough for a phrase to be found past the first few. */
export const PHRASE_POOL = 24;

/** `rows` with those whose text holds the whole of `q` as a phrase first (on word boundaries). Stable; never drops or adds a row. */
export function phraseFirst<T>(rows: readonly T[], q: string, text: (row: T) => string): T[] {
  const phrase = norm(q);
  if (!phrase.includes(" ")) return [...rows];
  // part by part: "eagles niners" was found across the "|" between a spread's two names, and who wins came after it (Jan 2)
  const has = (row: T) => text(row).split("|").some((part) => ` ${norm(part)} `.includes(` ${phrase} `));
  const first: T[] = [], rest: T[] = [];
  for (const r of rows) (has(r) ? first : rest).push(r);
  return first.length ? [...first, ...rest] : [...rows];
}

/** A game's teams with their cities. Its title says "Giants vs. Cowboys", so "new york giants" began with "to make the playoffs" (Jan 1). */
export const fullTeams = (m: StoreMarket): string => (m.market_type === "moneyline" ? m.sides.flatMap((s) => teamCities(m.niche, s.outcome).map((c) => `${c} ${s.outcome}`)) : []).join(" | ");

/** "gold" began with the Golden Eagles and "oil" with the Oilers, with gold's and oil's own prices below or not shown (Jan 1): a typed word also matches
 *  the start of a longer one. Titles that hold every typed word itself go first. "chief" still means the Chiefs: a plural is the same word. None that
 *  does, or all: nothing changes. */
export function ownWordsFirst<T>(rows: readonly T[], q: string, text: (row: T) => string): T[] {
  const words = norm(q).split(" ").filter(Boolean);
  if (!words.length) return [...rows];
  const has = (row: T) => { const t = ` ${norm(text(row))} `; return words.every((w) => t.includes(` ${w} `) || t.includes(` ${w}s `)); };
  const first: T[] = [], rest: T[] = [];
  for (const r of rows) (has(r) ? first : rest).push(r);
  return [...first, ...rest];
}
