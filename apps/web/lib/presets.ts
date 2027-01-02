// Presets (docs/04 § Presets, docs/05 F-07): built-ins as FilterState patches + saving the current view.
import { clientTier, quota, type Tier } from "@/lib/entitlements";
import { FilterState, defaultState, type FilterInput } from "@/lib/filters/state";
import { serialize } from "@/lib/filters/url";
import { BY_CHANCE } from "@/lib/ice-home";
import { openedDay, phoneZone, rolling, savedDay } from "@/lib/presets-name";
import { getRepo, type Preset } from "@/lib/repo";
import { TAXONOMY } from "@/lib/taxonomy";
import { track } from "@/lib/telemetry";

export interface BuiltinPreset { id: string; name: string; patch: FilterInput }

/** Built-ins are read-only (duplicate to edit). Ids are stable so active/default detection survives reloads.
 *  Dec 24: plain questions about the whole list, most likely first. Before, two asked for the model's picks (none today: an empty page), four for
 *  a positive edge, and one was called "Cheap longshots to avoid", which reads as advice. Payouts start at 1.1x, like Today. */
const LIKELY = { pays_min: 1.1, sort: BY_CHANCE } satisfies FilterInput;
export const BUILTIN_PRESETS: BuiltinPreset[] = [
  { id: "builtin:best-bets", name: "Most likely right now", patch: LIKELY },
  { id: "builtin:most-likely", name: "80% chance or more", patch: { ...LIKELY, win_prob_min: 0.8 } },
  { id: "builtin:closing-6h", name: "Closing in 6 hours", patch: { ...LIKELY, closes_within_h: 6 } },
  { id: "builtin:nfl-favorites", name: "NFL, next 4 days", patch: { ...LIKELY, topics: ["sports.nfl"], closes_within_h: 96 } },
  { id: "builtin:soccer-pregame", name: "Soccer, next 2 days", patch: { ...LIKELY, topics: ["sports.soccer"], closes_within_h: 48 } },
  { id: "builtin:weather-tomorrow", name: "Weather, next 36 hours", patch: { ...LIKELY, topics: ["weather"], closes_within_h: 36 } },
  { id: "builtin:crypto-daily", name: "Crypto", patch: { ...LIKELY, categories: ["crypto"] } },
  // win_prob_min 0: these sit under the 40% default floor
  { id: "builtin:longshots", name: "Pays 3x or more", patch: { ...LIKELY, pays_min: 3, win_prob_min: 0 } },
];
for (const p of BUILTIN_PRESETS) for (const t of p.patch.topics ?? []) console.assert(t in TAXONOMY, `preset ${p.id}: unknown topic ${t}`);

/** Full state a preset query stands for (replaces every filter, not a merge). Bad stored data falls back to default. */
export function presetState(query: unknown): FilterState {
  const r = FilterState.safeParse({ ...(query as object), ...openedDay(query), page: 1 });
  return r.success ? r.data : defaultState();
}

/** What an alert keeps of a view: as a saved view, so "Closes today" doesn't end at midnight, and the phone's zone for its days (Dec 30). */
export const alertQuery = (state: FilterState) => ({ ...toQuery(state), tz: phoneZone() ?? state.tz });

/** Patch that replaces every field (unset ones explicitly undefined), so `{...state, ...patch}` can't keep stale filters. */
export const replacePatch = (s: FilterState): Partial<FilterState> =>
  ({ ...Object.fromEntries(Object.keys(FilterState.shape).map((k) => [k, undefined])), ...s });

/** Two states show the same view (page ignored). */
export const sameView = (a: FilterState, b: FilterState) =>
  serialize({ ...a, page: 1 }).toString() === serialize({ ...b, page: 1 }).toString();

/** What gets stored: the FilterState minus paging, with "Closes today" as the next 24 hours (rolling) and "Tomorrow" as the word (savedDay). Dec 29: Save on a view already there kept
 *  today's own midnight, and the view was dead the next day. */
export const toQuery = (state: FilterState) => ({ ...rolling(state), ...savedDay(state), page: 1 });

/** Saving can change a view (rolling): the patch that shows it as it was saved, or undefined when it already does. Without it the view reads "modified" at once. */
export function asSaved(query: unknown, state: FilterState): Partial<FilterState> | undefined {
  const saved = presetState(query);
  return sameView(saved, state) ? undefined : replacePatch(saved);
}

/** Thrown when the tier's preset quota is used up. */
export class PresetQuotaError extends Error {
  constructor(readonly limit: number) { super(`Preset limit reached (${limit})`); }
}

/** What a failed save says. At the plan's limit "Try again" can never work, so it says what will. */
export const saveError = (e: unknown): string =>
  e instanceof PresetQuotaError ? `You can keep ${e.limit} saved ${e.limit === 1 ? "view" : "views"} on your plan. Delete one or upgrade.` : "Couldn’t save. Try again.";

const tier = (): Tier => clientTier();   // the server enforces the same quota on save

/** Save the current view as a user preset (C1 "Save as preset", PresetBar, "+ Save this view"). */
export async function savePresetFromState(state: FilterState, name?: string, emoji: string | null = null): Promise<Preset> {
  const repo = getRepo();
  const all = await repo.presets.list();
  const limit = quota(tier(), "presets");
  if (all.length >= limit) throw new PresetQuotaError(limit);
  const saved = await repo.presets.insert({
    name: name?.trim() || `My view ${all.length + 1}`, emoji,
    query: toQuery(state), columns: null, sort: state.sort,
    is_default: false, position: Math.max(-1, ...all.map((p) => p.position)) + 1,
  });
  track("preset_saved", { count: all.length + 1 }); // never the name or the filter values
  return saved;
}

/** Query key that carries a shared preset's name; not a FilterState key, so parse() ignores it. */
export const SHARE_KEY = "preset";

/** Link that reproduces a view; the receiver gets "Save to my presets". */
export function shareLink(state: FilterState, name: string, base: string): string {
  const p = serialize({ ...state, page: 1 });
  p.set(SHARE_KEY, name);
  return `${base}?${p}`;
}
