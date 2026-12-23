// UI v2 home (docs/design/ui-v2 Main, A-HomeByPayout, Empty): the pure parts. Payout ranges, the default view, the one
// "chance we show" accessor and the sport label on a row. No React, so it is unit-tested (test/ice-home.test.ts).
import { bestPay, betQuote } from "@/lib/betFigures";
import { chancePct } from "@/lib/chance";
import type { FilterState } from "@/lib/filters/state";
import { TAXONOMY, topicsOf } from "@/lib/taxonomy";
import type { Market, Side } from "@/lib/types";
import { numberText } from "@/lib/intl";

/** The three payout ranges, in the order of the tabs. `max` is exclusive (lib/filters/apply `below`). */
export const RANGES = [
  { key: "safer", label: "1.1–1.5x", min: 1.1, max: 1.5 },
  { key: "mid", label: "1.5–3x", min: 1.5, max: 3 },
  { key: "big", label: "3x+", min: 3, max: undefined as number | undefined },
] as const;
export type Range = (typeof RANGES)[number];

/** Highest chance first, inside a range (docs/design/ui-v2 README: Core rules). */
export const BY_CHANCE: FilterState["sort"] = { key: "win_prob", dir: "desc" };
export const BY_PAYOUT: FilterState["sort"] = { key: "pays", dir: "desc" };

/** The patch that selects a range tab. */
export const rangePatch = (r: Range): Partial<FilterState> => ({ pays_min: r.min, pays_max: r.max, sort: BY_CHANCE, strict_tier: true });
/** Which tab the state is on, if it is on one. */
export const rangeOf = (s: Pick<FilterState, "pays_min" | "pays_max">): Range | undefined =>
  RANGES.find((r) => r.min === s.pays_min && r.max === s.pays_max);
/** M7: the range to go to from an empty one: the nearest range after it (wrapping round) that has bets. `counts` is per RANGES entry;
 *  null (not loaded yet) and 0 never count, and the range it is on never answers. undefined = no range has bets (or none is known yet). */
export function nextRangeWithBets(on: Range | undefined, counts: readonly (number | null)[]): Range | undefined {
  const from = on ? RANGES.findIndex((r) => r.key === on.key) : -1;
  for (let k = 1; k <= RANGES.length; k++) {
    const i = (from + k) % RANGES.length;
    if (i !== from && (counts[i] ?? 0) > 0) return RANGES[i];
  }
  return undefined;
}
/** M7: where the home moves on its own from an empty payout range, or undefined. Never in a search, on the by-payout view, while counts
 *  load, with a bet drawer open (?m= would be lost), or after it already jumped once on this page (Back onto an empty range stays). */
export function rangeJumpTarget(a: { q: string; byPayout: boolean; zeroNow: boolean; on: Range | undefined; counts: readonly (number | null)[]; drawerOpen: boolean; jumpedAlready: boolean }): Range | undefined {
  if (a.q || a.byPayout || !a.zeroNow || !a.on || a.drawerOpen || a.jumpedAlready) return undefined;
  if (a.counts[RANGES.findIndex((r) => r.key === a.on!.key)] !== 0) return undefined;
  return nextRangeWithBets(a.on, a.counts);
}
export const byPayout = (s: Pick<FilterState, "sort">) => s.sort.key === "pays";

/** The home with nothing chosen in the URL opens on the first range, highest chance first. A URL that names a range or
 *  a sort is the user's own and is left alone (so "Highest payout" can clear the range). */
export const HOME_DEFAULTS: Partial<FilterState> = { pays_min: RANGES[0].min, pays_max: RANGES[0].max, sort: BY_CHANCE, strict_tier: true };
/** `params` as Today asks for its list when it opens on `range`: the page's first request, and the lists a new scan gets ready (lib/data/warm.ts),
 *  so both are the same query and share one cached page. Changes and returns `params`. */
export function homeParams(range: { min: number; max?: number }, params = new URLSearchParams()): URLSearchParams {
  params.set("x0", String(range.min));
  if (range.max !== undefined) params.set("x1", String(range.max));
  params.set("s", `${HOME_DEFAULTS.sort!.key}.${HOME_DEFAULTS.sort!.dir}`);
  params.set("bt", "1");   // the home always judges Best bets at the price its rows show
  return params;
}
/** The home's defaults for the range the user's payout preference opens on (lib/payout-pref defaultPayoutRange). */
export const homeDefaults = (r: { min: number; max?: number }): Partial<FilterState> => ({ ...HOME_DEFAULTS, pays_min: r.min, pays_max: r.max });
export const HOME_DEFAULT_KEYS = ["x0", "x1", "s", "c", "q"] as const;   // a URL that names a range, a sort, a category or a search is the user's own (a search spans every range)
/** Does the URL choose the home's view itself (so the payout-preference range is left alone)? A hand-picked topic (t= without fav=1) does;
 *  the saved topics alone (fav=1&t=…, what onboarding and the "Your topics" redirect add) do not: the user's payout preference still applies. */
export function ownsHome(params: Pick<URLSearchParams, "has" | "get">): boolean {
  if (HOME_DEFAULT_KEYS.some((k) => params.has(k))) return true;
  const fav = params.get("fav");
  return params.has("t") && fav !== "1" && fav !== "true";
}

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

/** What a row prints: chance, price, payout. All from the data contract (side.win_prob, the venue price, betQuote, side.xvenue).
 *  `pays` is THE place a row's payout comes from: at the price the row already uses (the Polymarket US quote on a US card, else the side's own),
 *  the venue its price and its bet button are for. `venueLine` (M3) is the comparison "Pays more on Kalshi: 1.92x vs 1.85x" on a bet matched on
 *  Kalshi, else null; `nowS` adds the age of an old Kalshi quote. It never changes the payout above. */
export function rowFigures(m: Pick<Market, "us" | "best">, s: Side, nowS?: number) {
  const q = betQuote(m, s);
  return { chance: wholePct(shownChance(s)), price: wholePct(q.ask), pays: q.paysText ?? "—", venueLine: bestPay(m, s, nowS).line };
}

/** "Soccer", "NFL", "Crypto": the sport on a row. Sports show their topic, everything else its category. */
export function sportLabel(m: Market): string {
  if (m.category !== "sports") return TAXONOMY[m.category]?.label ?? m.category;
  const ids = [...topicsOf(m)].filter((id) => id.startsWith("sports.") && !id.endsWith(".other")).sort((a, b) => a.split(".").length - b.split(".").length);
  return (ids[0] && TAXONOMY[ids[0]]?.label) || "Sports";
}

/** Sport chips from the facet counts: the biggest sports first, then Crypto. Counts of 0 are left out. */
export function sportChips(facets: { topics: Record<string, number>; categories: Record<string, number> } | undefined, max = 6) {
  if (!facets) return [] as { id: string; label: string; cat: boolean; n: number }[];
  const topics = Object.entries(facets.topics)
    .filter(([id, n]) => n > 0 && id.startsWith("sports.") && id.split(".").length === 2 && !id.endsWith(".other"))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max - 1)
    .map(([id, n]) => ({ id, label: TAXONOMY[id]?.label ?? id, cat: false, n }));
  const crypto = (facets.categories.crypto ?? 0) > 0 ? [{ id: "crypto", label: "Crypto", cat: true, n: facets.categories.crypto! }] : [];
  return [...topics, ...crypto];
}

/** "8 bets", "1 bet". */
export const betsText = (n: number) => `${numberText(n)} ${n === 1 ? "bet" : "bets"}`;
