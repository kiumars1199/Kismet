// Built-in views (docs/04 § Presets) as URL patches, plus lookup of a user's saved preset.
// Used by dashboards and alert rules. ponytail: Lane D1's preset bar may define the same list; lead can dedupe.
import { FilterState, type FilterInput } from "@/lib/filters/state";
import { parse, toQuery } from "@/lib/filters/url";
import { openedDay } from "@/lib/presets-name";
import type { Preset } from "@/lib/repo/types";

/** Dec 24: every one of these reads Today's own list (`bt=1` strict_tier: Kalshi's bets, most likely first). Before, they asked for the model's
 *  picks or a positive edge, and nothing passes that test today: an alert made on "Most likely right now", the one the editor offers first,
 *  could never go off, and its dashboard panels were empty. */
const HOME = "view=flags&bt=1&x0=1.1&s=win_prob.desc";
const BUILTIN_VIEWS = [
  { id: "builtin:best", name: "Most likely right now", qs: HOME },
  { id: "builtin:likely", name: "80% chance or more", qs: `${HOME}&wp=0.8` },
  { id: "builtin:closing", name: "Closing in 6 hours", qs: `${HOME}&cw=6` },
  { id: "builtin:nfl-fav", name: "NFL, next 4 days", qs: `${HOME}&t=sports.nfl&cw=96` },
  { id: "builtin:soccer", name: "Soccer, next 2 days", qs: `${HOME}&t=sports.soccer&cw=48` },
  { id: "builtin:weather", name: "Weather, next 36 hours", qs: `${HOME}&t=weather&cw=36` },
  { id: "builtin:crypto", name: "Crypto", qs: `${HOME}&c=crypto` },
  { id: "builtin:capacity", name: "Most likely right now", qs: HOME, old: true },   // was "Big capacity": still opens for a panel or alert made with it, no longer offered
  { id: "builtin:all", name: "All bets", qs: "" },
] as const;

/** A built-in view's filters as they are now, for an alert made with one (its row keeps a copy of the filters of that day). */
export const builtinState = (id: string | undefined): FilterState | null => { const b = BUILTIN_VIEWS.find((v) => v.id === id); return b ? parse(b.qs) : null; };

/** Today's own list opens on Kalshi: the same question asked from anywhere else (an alert, a panel) gets the same bets. */
export const onHomeVenue = (f: FilterState): FilterState => (f.view === "flags" && f.strict_tier && f.venue === "all" ? { ...f, venue: "kalshi" } : f);

export interface View { id: string; name: string; state: FilterState }

export function viewById(id: string | null | undefined, presets: Preset[]): View | null {
  if (!id) return null;
  const b = BUILTIN_VIEWS.find((v) => v.id === id);
  if (b) return { id, name: b.name, state: parse(b.qs) };
  const p = presets.find((x) => x.id === id);
  if (!p) return null;
  const r = FilterState.safeParse({ ...(p.query as object | null), ...openedDay(p.query) });
  return r.success ? { id, name: p.name, state: r.data } : null;
}

/** Saved views in the order of their own bar, which can be rearranged. The menus and search had them as the browser held them (Dec 30). */
export const inBarOrder = (presets: readonly Preset[]): Preset[] => [...presets].sort((a, b) => a.position - b.position);

export const allViews = (presets: Preset[]) => [
  ...BUILTIN_VIEWS.filter((v) => !("old" in v)).map((v) => ({ id: v.id, name: v.name })),
  ...inBarOrder(presets).map((p) => ({ id: p.id, name: p.name })),
];

/** Link that opens a view in the screener ("/?…" or "/markets?…"). */
export function viewHref(state: FilterInput): string {
  const s = FilterState.parse(state);
  const { view, ...rest } = s;
  return `${view === "flags" ? "/" : "/markets"}${toQuery({ ...rest, view: "markets" } as FilterState)}`;
}
