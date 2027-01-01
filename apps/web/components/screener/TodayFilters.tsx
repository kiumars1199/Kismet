"use client";
// Today (owner, Dec 8): everything that is not the payout range or the sport sits behind ONE "Filters" button (the sheet in FilterPanel).
// This is the top of that sheet: where to look (Kalshi / Polymarket), Multiplier, Date, Sort, "On Polymarket US" and saved views. Every
// choice applies at once (no Apply button). The pure parts (the count on the button, what Clear does, the sport groups) are unit-tested.
import { useEffect, useState } from "react";
import { SavedViews } from "@/components/presets/SavedViews";
import type { ApiRow } from "@/lib/api";
import { choices } from "@/lib/filters/choices";
import type { CloseWindows } from "@/lib/filters/closes";
import { plural } from "@/lib/format";
import { defaultState, type FilterState } from "@/lib/filters/state";
import { BY_CHANCE, rangeOf, sportLabel } from "@/lib/ice-home";
import { MULTIPLIERS, SORTS, barPatch, barValues, sortPatch } from "./FilterBar";
import { SortNote } from "./SortNote";
import { useZone } from "@/components/clock";
import { VenueSwitch } from "./IceHome";

type Change = (p: Partial<FilterState>, opts?: { replace?: boolean }) => void;
export type TodayWin = Pick<CloseWindows, "today" | "week">;

// What the sport chips, the payout range and the page itself own: not counted as "filters" (the button counts what is inside the sheet).
const OWN = new Set(["q", "tz", "v", "view", "sort", "page", "page_size", "win_prob_floor_default", "group_by_event", "ladder", "us", "verdicts", "venue",
  "pays_min", "pays_max", "strict_tier", "topics", "categories", "favorites_only", "closes_within_h", "closes_after_h", "closes_from", "closes_to", "tier"]);

/** The advanced filters that are on (the rest of the sheet: topics tree aside, market type, price, time, activity ...). */
function advancedOn(s: FilterState): string[] {
  return Object.entries(s).filter(([k, v]) => !OWN.has(k) && v !== undefined && v !== false && !(k === "win_prob_min" && v === 0 && s.sort.key === "pays") && !(k === "side" && v === "best")).map(([k]) => k);
}

/** The order nobody chose: most likely first on Today, and in a search also the search's own order (best match first; Dec 23: every search read "Filters (1)"). */
const usual = (s: FilterState) => [BY_CHANCE, ...(s.q?.trim() ? [defaultState().sort] : [])].some((o) => s.sort.key === o.key && s.sort.dir === o.dir);

/** The number on "Filters (2)": venue other than Kalshi, a Multiplier, a Date, a sort other than most-likely-first, Polymarket US, and any advanced filter. */
export function filterCount(s: FilterState, win: TodayWin, kalshi: boolean): number {
  const v = barValues(s, win);
  return (kalshi && s.venue === "polymarket" ? 1 : 0) + (v.mult ? 1 : 0) + (v.date ? 1 : 0) + (usual(s) ? 0 : 1) + (s.us ? 1 : 0) + choices(advancedOn(s));
}

/** Is a filter on that can hide a bet? The order hides none, whichever it is, and neither does "show long shots" (a least chance of 0). */
export const hidesBets = (s: FilterState, win: TodayWin, kalshi: boolean): boolean =>
  filterCount({ ...s, sort: BY_CHANCE, win_prob_min: s.win_prob_min || undefined }, win, kalshi) > 0;

/** "Clear": everything in the sheet back to the opening view. The payout range tab and the sport the user picked stay. */
export function clearPatch(s: FilterState, homeRange: { min: number; max?: number }, kalshi: boolean): Partial<FilterState> {
  const patch: Record<string, unknown> = {};
  for (const k of advancedOn(s)) patch[k] = undefined;
  const on = rangeOf(s);
  const search = !!s.q?.trim();   // a search has no payout tabs: Clear never puts a range on it (it hid most of the results)
  return {
    ...patch, us: false, side: "best", sort: search ? defaultState().sort : BY_CHANCE, strict_tier: true,
    ...(kalshi ? { venue: "kalshi" as const } : {}),
    pays_min: search ? undefined : on ? on.min : homeRange.min, pays_max: search ? undefined : on ? on.max : homeRange.max,
    closes_within_h: undefined, closes_after_h: undefined, closes_from: undefined, closes_to: undefined,
  } as Partial<FilterState>;
}

/** The list grouped by sport: sports with the most bets first (ties keep the order they first appear in), and inside a sport the
 *  incoming order (the chance-first ranking) is untouched. Cards of one game are already one slot, so they stay together. */
export function groupBySport<T extends { rows: ApiRow[] }>(slots: T[]): { sport: string; slots: T[] }[] {
  const by = new Map<string, T[]>();
  for (const sl of slots) {
    const k = sportLabel(sl.rows[0]!.market);
    by.set(k, [...(by.get(k) ?? []), sl]);
  }
  return [...by.entries()].map(([sport, list]) => ({ sport, slots: list })).sort((a, b) => b.slots.length - a.slots.length);   // stable: ties keep first appearance
}

/** A window in hours, as the Date control names it: "Next 24 hours", "Next 4 days". */
export const hoursText = (s: Pick<FilterState, "closes_within_h" | "closes_after_h">): string => {
  const h = s.closes_within_h;
  if (h === undefined || s.closes_after_h !== undefined) return "Custom";
  return h < 48 ? `Next ${plural(Math.round(h), "hour")}` : `Next ${Math.round(h / 24)} days`;
};

const field = "flex flex-col gap-1";
const selectCls = "min-h-11 w-full rounded-[10px] border border-border bg-input px-2.5 text-base text-text focus:border-accent";
const link = "inline-flex min-h-11 flex-none items-center whitespace-nowrap rounded-full border border-border px-3.5 text-[14px] font-semibold text-text hover:bg-raised";

export function TodayControls({ state, win, kalshi, honest, usOn, set, onSave, close }: {
  state: FilterState; win: TodayWin; kalshi: boolean; honest: boolean; usOn: boolean; set: Change; onSave: () => void; close: () => void;
}) {
  const v = barValues(state, win, useZone().zone);
  const [custom, setCustom] = useState(false);   // "Pick dates…" chosen, and the two days not both in yet
  const [days, setDays] = useState({ from: v.from, to: v.to });   // the two days as typed: the second change must not lose the first while the URL catches up
  // The filter changed elsewhere (Reset, "Closes within 6h", a saved view): the boxes say what is on now. They kept the old days, over a list no longer cut to them (Dec 29).
  const mine = barPatch({ ...v, date: "custom", ...days }, win);
  const same = v.date !== "hours" && mine.closes_from === state.closes_from && mine.closes_to === state.closes_to;
  useEffect(() => { if (!same) { setCustom(false); setDays({ from: v.from, to: v.to }); } }, [state.closes_from, state.closes_to, v.date]);   // eslint-disable-line react-hooks/exhaustive-deps -- only when the filter itself changes, never while a day is being typed
  const dateValue = custom ? "custom" : v.date;
  const apply = (next: Partial<typeof v>) => {
    const { topics: _t, categories: _c, ...rest } = barPatch({ ...v, ...next }, win);
    // one control changes one thing: the Multiplier leaves the date alone and the Date leaves the payout range alone
    const dates = ["closes_from", "closes_to", "closes_within_h", "closes_after_h"] as const;
    const pays = ["pays_min", "pays_max"] as const;
    const keys = "mult" in next ? pays : dates;
    set(Object.fromEntries(keys.map((k) => [k, rest[k]])) as Partial<FilterState>);
  };
  const sorts = honest ? SORTS.filter((o) => o.key !== "roi") : SORTS;
  const sortKey = sorts.find((o) => o.sort.key === state.sort.key && o.sort.dir === state.sort.dir)?.key ?? "";
  return (
    <div data-testid="today-controls" className="flex flex-col gap-3 border-b border-border px-4 pb-4 pt-2">
      {kalshi && <div className={field}><span className="text-xs text-muted">Where to bet</span><VenueSwitch state={state} set={set} /></div>}
      <div className="grid grid-cols-2 gap-2">
        <label className={field}>
          <span className="text-xs text-muted">Multiplier</span>
          <select data-testid="bar-mult" className={selectCls} value={v.mult} onChange={(e) => apply({ mult: e.target.value })}>
            <option value="">Any</option>
            {MULTIPLIERS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
        </label>
        <label className={field}>
          <span className="text-xs text-muted">Date</span>
          <select data-testid="bar-date" className={selectCls} value={dateValue}
            onChange={(e) => {
              const date = e.target.value;
              setCustom(date === "custom");
              if (date !== "custom") apply({ date, from: "", to: "" });
            }}>
            <option value="">Any</option>
            <option value="today">Closes today</option>
            <option value="week">Closes this week</option>
            <option value="custom">Pick dates…</option>
            {dateValue === "hours" && <option value="hours">{hoursText(state)}</option>}
          </select>
        </label>
      </div>
      {dateValue === "custom" && (
        <div data-testid="bar-dates" className="grid grid-cols-2 gap-2">
          {(["from", "to"] as const).map((k) => (
            <label key={k} className={field}>
              <span className="text-xs text-muted">{k === "from" ? "Closes from" : "Closes by"}</span>
              <input type="date" data-testid={`bar-${k}`} value={days[k]} min={k === "to" ? days.from || undefined : undefined}
                onChange={(e) => { const next = { ...days, [k]: e.target.value }; setDays(next); apply({ date: "custom", ...next }); }} className={`${selectCls} [color-scheme:dark]`} />
            </label>
          ))}
        </div>
      )}
      <label className={field}>
        <span className="text-xs text-muted">Sort by</span>
        <select data-testid="bar-sort" className={selectCls} value={sortKey} onChange={(e) => { const o = sorts.find((x) => x.key === e.target.value); if (o) set(sortPatch(o, state)); }}>
          {!sortKey && <option value="">Custom</option>}
          {sorts.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </label>
      <SortNote />
      <div role="group" aria-label="Views" className="flex flex-wrap items-center gap-2">
        {usOn && !(kalshi && state.venue === "kalshi") && (
          <button type="button" aria-pressed={state.us} data-testid="us-chip" className={`${link} ${state.us ? "border-accent bg-accent/12 text-accent" : ""}`}
            title="Only bets you can place on Polymarket US, at its price and fee" onClick={() => set({ us: !state.us })}>On Polymarket US</button>
        )}
        <button type="button" className={link} onClick={() => { close(); onSave(); }}>+ Save this view</button>
        <SavedViews onApply={(p) => { close(); set(p); }} className={link} />
      </div>
    </div>
  );
}
