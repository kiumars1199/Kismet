"use client";
// What the Today and Markets filters are made of: the sports, multipliers, dates and sorts, and how each reads and writes the URL's filter state.
// The bar that first drew them (Nov 20, with an Apply button) is gone: components/screener/TodayFilters.tsx applies each choice at once.
import type { FilterState } from "@/lib/filters/state";
import { TAXONOMY_TREE } from "@/lib/taxonomy";
import { BY_PAYOUT, RANGES, rangePatch } from "@/lib/ice-home";
import { inWindow, type CloseWindows } from "@/lib/filters/closes";

type Win = Pick<CloseWindows, "today" | "week">;   // lib/filters/closes.ts

/** Every category and its topics, always listed (Marc, Nov 22: tennis, cricket, politics, stocks, culture must be
 *  pickable even when they have no best bets right now). "Other" buckets are left out. They are reached from the "More" sport chip
 *  (components/screener/IceHome.tsx SportChips): the bar's own Sport or topic dropdown is gone (one place for the sport, owner Dec 5). */
export const GROUPS = TAXONOMY_TREE.filter((n) => n.id !== "other").map((n) => ({
  id: n.id, label: n.label, topics: (n.children ?? []).filter((c) => !c.id.endsWith(".other")).map((c) => ({ id: c.id, label: c.label })),
})).sort((a, b) => Number(b.id === "sports") - Number(a.id === "sports"));   // sports first (owner, Dec 5)

/** Local calendar day "YYYY-MM-DD" <-> unix s at its start / end, in the visitor's own time zone. */
export const dayStart = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return new Date(y!, m! - 1, dd!).getTime() / 1000; };
export const dayEnd = (d: string) => dayStart(d) + 86400 - 1;
/** YYYY-MM-DD of a unix time in `timeZone` (the clock's zone: the request's on the server and while hydrating, the
 *  browser's after, which is also the zone dayStart/dayEnd read the inputs in). No zone = this runtime's local day. */
export const dayOf = (unix: number, timeZone?: string) => {
  const t = new Date(unix * 1000);
  if (timeZone) { try { return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(t); } catch { /* local */ } }
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};

export const MULTIPLIERS: { key: string; label: string; min?: number; max?: number }[] = [
  { key: "lt1.5", label: "Under 1.5x", max: 1.5 },
  { key: "1.5-2", label: "1.5x–2x", min: 1.5, max: 2 },
  { key: "2-3", label: "2x–3x", min: 2, max: 3 },
  { key: "3-5", label: "3x–5x", min: 3, max: 5 },
  { key: "5+", label: "5x or more", min: 5 },
];
export const SORTS: { key: string; label: string; sort: FilterState["sort"] }[] = [
  { key: "roi", label: "Best return", sort: { key: "roi", dir: "desc" } },
  { key: "win_prob", label: "Most likely to win", sort: { key: "win_prob", dir: "desc" } },
  { key: "pays", label: "Biggest payout", sort: { key: "pays", dir: "desc" } },
  { key: "closes", label: "Closing soonest", sort: { key: "closes", dir: "asc" } },
];

/** The one sort control's patch. Biggest payout leaves the payout range (that view has no range tabs, lib/ice-home BY_PAYOUT); coming
 *  back from it to the highest chance goes to the first range again (the tabs' home). Any other change is the sort alone. */
export function sortPatch(o: { key: string; sort: FilterState["sort"] }, from: Pick<FilterState, "sort">): Partial<FilterState> {
  if (o.key === "pays") return { sort: BY_PAYOUT, pays_min: undefined, pays_max: undefined, win_prob_min: 0, strict_tier: true };
  if (o.key === "win_prob" && from.sort.key === "pays") return { ...rangePatch(RANGES[0]), win_prob_min: undefined };
  return { sort: o.sort };
}

/** Sport value when 2+ topics filter the list (saved "Your topics"): shown as "Your topics (N)", left as they are on Apply. */
export const MULTI = "multi";
/** The multi option's label: "Your topics (N)" only for the saved topics (fav=1); a hand-picked set is just "N topics". */
export const multiLabel = (s: Pick<FilterState, "topics" | "favorites_only">) => { const n = s.topics?.length ?? 0; return s.favorites_only ? `Your topics (${n})` : `${n} topics`; };
type Bar = { sport: string; mult: string; date: string; from: string; to: string };

/** The bar's values read from a FilterState ("" = any). date "custom" = the From/To days below, "hours" = a number of hours. */
export function barValues(s: FilterState, win: Win, timeZone?: string): Bar {
  const sport = s.topics?.length === 1 ? `t:${s.topics[0]}` : (s.topics?.length ?? 0) > 1 ? MULTI : s.categories?.length === 1 && !s.topics?.length ? `c:${s.categories[0]}` : "";
  const mult = MULTIPLIERS.find((m) => m.min === s.pays_min && m.max === s.pays_max)?.key ?? "";
  const custom = s.closes_from !== undefined || s.closes_to !== undefined;
  // "hours": a saved view, a link or the sheet's own "Closes within 6h". It is a filter too, so it counts and "Clear" takes it off
  const date = inWindow(s, win.today) ? "today" : inWindow(s, win.week) ? "week" : custom ? "custom" : s.closes_within_h !== undefined || s.closes_after_h !== undefined ? "hours" : "";
  const from = date === "custom" && s.closes_from !== undefined ? dayOf(s.closes_from, timeZone) : "";
  const to = date === "custom" && s.closes_to !== undefined ? dayOf(s.closes_to, timeZone) : "";
  return { sport, mult, date, from, to };
}

/** The FilterState patch for three bar values. */
export function barPatch(v: Bar, win: Win): Partial<FilterState> {
  const m = MULTIPLIERS.find((x) => x.key === v.mult);
  const w = v.date === "today" ? win.today : v.date === "week" ? win.week : null;
  // Airline-style range: one day picked = that day only; To before From is swapped.
  // Only To picked = up to that day (Dec 29: it cut nothing, and the page didn't say so).
  const [a, b] = v.from ? [v.from, v.to || v.from].sort() : ["", v.to];
  const custom = v.date === "custom" && !!b;
  return {
    closes_from: custom && a ? dayStart(a) : undefined, closes_to: custom ? dayEnd(b!) : w?.closes_to,
    ...(v.sport === MULTI ? {} : {
      topics: v.sport.startsWith("t:") ? [v.sport.slice(2)] : undefined,
      categories: v.sport.startsWith("c:") ? [v.sport.slice(2) as never] : undefined,
    }),
    pays_min: m?.min, pays_max: m?.max,
    closes_after_h: undefined, closes_within_h: undefined,
  };
}
