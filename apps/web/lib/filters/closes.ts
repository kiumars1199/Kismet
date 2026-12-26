// "Closes today", "Tomorrow", "This week": days on the visitor's own calendar, kept as the times they start and end. They used to be hours counted
// from the last scan, and every new scan moved them: about 15 minutes later the page no longer knew its own filter, so "Filters (1)" and "Clear" went
// away while the list was still cut to today, and "today" ran past midnight (Dec 26). A day's end is also the same number for everyone in a time
// zone, so its lists are shared (lib/data/shared-page.ts); the hours changed every minute.
import { timeWindow } from "@/lib/search/parse";
import type { FilterState } from "./state";

const D = 86_400;
export type CloseWindow = Pick<FilterState, "closes_from" | "closes_to">;
export type CloseWindows = Record<"today" | "tomorrow" | "week", CloseWindow>;

/** The windows at `now` (ms) in `tz`. This week: today and the six days after it. */
export function closeWindows(now: number, tz?: string): CloseWindows {
  const midnight = timeWindow("today", now, tz).to / 1000;
  return {
    today: { closes_from: undefined, closes_to: midnight - 1 },
    tomorrow: { closes_from: midnight, closes_to: midnight + D - 1 },
    week: { closes_from: undefined, closes_to: midnight + 6 * D - 1 },
  };
}

/** "Closes within 6h": instead of a day picked before it. Both at once cut the list twice, and the page named only the day. */
export const withinHours = (h: number | undefined): Partial<FilterState> => (h === undefined ? { closes_within_h: undefined } : { closes_within_h: h, closes_from: undefined, closes_to: undefined });

export const inWindow = (s: CloseWindow, w: CloseWindow): boolean => s.closes_to !== undefined && s.closes_from === w.closes_from && s.closes_to === w.closes_to;
