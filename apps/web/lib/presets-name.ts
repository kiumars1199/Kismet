// #53 (Marc, Nov 20): the "Save this view" dialog starts with a name built from the filters that are on, so a view can
// be saved in one tap. Nothing on (the default view): "My view". Plain words only (lib/banned.ts), at most 60 characters.
import { closeWindows, inWindow, type CloseWindow } from "@/lib/filters/closes";
import type { FilterState } from "@/lib/filters/state";
import { TAXONOMY } from "@/lib/taxonomy";

const CATEGORY: Record<string, string> = {
  sports: "Sports", crypto: "Crypto", politics: "Politics", finance: "Finance", culture: "Culture",
  weather: "Weather", tech: "Tech", geopolitics: "World", other: "Other",
};
const x = (n: number) => `${Number(n.toFixed(2))}x`;
const hours = (h: number) => (h < 48 ? `${h}h` : `${Math.round(h / 24)} days`);

export const phoneZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { return undefined; } };
/** "Tomorrow" is saved as the word, not the date: the view kept that one day and was empty from the day after (Dec 30). */
export const savedDay = (s: FilterState, now = Date.now()): { closes_day?: "tomorrow" } =>
  s.closes_from !== undefined && inWindow(s, closeWindows(now, phoneZone()).tomorrow) ? { closes_day: "tomorrow" } : {};
/** ...and is that day again whenever the view is opened. An alert, read on the server, keeps the zone it was made in (`tz`). */
export function openedDay(query: unknown, now = Date.now()): CloseWindow | undefined {
  const q = query as { closes_day?: unknown; tz?: unknown } | null | undefined;
  return q?.closes_day === "tomorrow" ? closeWindows(now, typeof q.tz === "string" ? q.tz : phoneZone()).tomorrow : undefined;
}

/** "Closes today" and "this week" (lib/filters/closes.ts: a day's end) are saved as the next 24 hours and 7 days, so the view still finds bets tomorrow. */
export function rolling(s: FilterState, now = Date.now()): FilterState {
  if (s.closes_from !== undefined || s.closes_to === undefined) return s;
  const h = (s.closes_to - now / 1000) / 3600;
  // only those two: "Closes by" Friday, picked on Tuesday, stays Friday (a week's end is always over six days away; 143: a day the clocks change)
  return h > 24 && (h <= 143 || h > 168) ? s : { ...s, closes_to: undefined, closes_within_h: h <= 24 ? 24 : 168 };
}

export function suggestViewName(state: FilterState): string {
  const s = rolling(state);   // named as it is saved
  const parts: string[] = [];
  if (s.q?.trim()) parts.push(`“${s.q.trim()}”`);
  const topics = (s.topics ?? []).map((id) => TAXONOMY[id]?.label).filter((l): l is string => !!l);
  if (topics.length) parts.push(topics.slice(0, 2).join(", ") + (topics.length > 2 ? ` +${topics.length - 2}` : ""));
  const cats = (s.categories ?? []).map((c) => CATEGORY[c] ?? c);
  if (cats.length) parts.push(cats.slice(0, 2).join(", ") + (cats.length > 2 ? ` +${cats.length - 2}` : ""));
  if (s.exclude_categories?.length) parts.push(`No ${s.exclude_categories.map((c) => (CATEGORY[c] ?? c).toLowerCase()).join(", ")}`);
  if (s.side === "favorite") parts.push("Favorites");
  if (s.side === "underdog") parts.push("Underdogs");
  if (s.pays_min !== undefined && s.pays_max !== undefined) parts.push(`Pays ${x(s.pays_min)}–${x(s.pays_max)}`);
  else if (s.pays_min !== undefined) parts.push(`Pays ${x(s.pays_min)}+`);
  else if (s.pays_max !== undefined) parts.push(`Pays under ${x(s.pays_max)}`);
  if (s.win_prob_min !== undefined && s.win_prob_min > 0) parts.push(`${Math.round(s.win_prob_min * 100)}%+ to win`);
  if (s.live_only) parts.push("Live");
  if (savedDay(s).closes_day) parts.push("Tomorrow");
  if (s.closes_within_h !== undefined) parts.push(`Closes in ${hours(s.closes_within_h)}`);
  if (s.edge_low_positive) parts.push("Confident");
  if (s.validated_only) parts.push("Tested");
  if (s.watchlisted_only) parts.push("My list");
  if (s.favorites_only) parts.push("My topics");
  const name = parts.slice(0, 3).join(" · ");
  if (!name) return "My view";
  return name.length <= 60 ? name : `${name.slice(0, 59).trimEnd()}…`;
}
