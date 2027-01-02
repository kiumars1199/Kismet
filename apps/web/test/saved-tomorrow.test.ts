// Dec 30: a view saved with Closes: Tomorrow kept that one day, and was empty from the day after.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { closeWindows } from "@/lib/filters/closes";
import { defaultState } from "@/lib/filters/state";
import { alertQuery, asSaved, presetState, sameView, toQuery } from "@/lib/presets";
import { suggestViewName } from "@/lib/presets-name";
import type { AlertRule, Preset } from "@/lib/repo/types";
import { viewById } from "@/lib/views";
import { runRules, type Deps } from "@/lib/alerts";
import { LocalRepo } from "@/lib/repo/local";
import { ROW } from "@/lib/repo/schemas";

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const tomorrow = () => ({ ...defaultState(), q: "lakers", ...closeWindows(Date.now(), tz).tomorrow });   // what the Closes list sets
beforeEach(() => { vi.useFakeTimers({ now: new Date(2026, 11, 30, 15, 20) }); });
afterEach(() => { vi.useRealTimers(); });

it("is tomorrow again on every later day", () => {
  const stored = JSON.parse(JSON.stringify(toQuery(tomorrow())));
  expect(ROW.presets.shape.query.safeParse(stored).success).toBe(true);
  for (const [d, h] of [[30, 23], [31, 9], [38, 0]] as const) {
    vi.setSystemTime(new Date(2026, 11, d, h, 5));
    expect(presetState(stored)).toMatchObject({ q: "lakers", ...closeWindows(Date.now(), tz).tomorrow });
  }
});
it("is named after the day, and doesn't read as changed right after saving", () => {
  expect(suggestViewName(tomorrow())).toBe("“lakers” · Tomorrow");
  expect(asSaved(toQuery(tomorrow()), tomorrow())).toBeUndefined();
  expect(sameView(presetState(toQuery(tomorrow())), tomorrow())).toBe(true);
});
it("other picked days stay those days, and a broken saved view still opens", () => {
  const picked = { ...tomorrow(), closes_to: tomorrow().closes_to! + 86_400 };
  const stored = toQuery(picked);
  vi.setSystemTime(new Date(2027, 0, 9));
  expect(presetState(stored)).toMatchObject({ closes_from: picked.closes_from, closes_to: picked.closes_to });
  for (const bad of [null, undefined, {}, { closes_day: 5 }]) expect(presetState(bad)).toEqual({ ...defaultState(), page: 1 });
});
it("opens the same from search and dashboards", () => {
  const stored = toQuery(tomorrow());
  vi.setSystemTime(new Date(2027, 0, 5, 10));
  expect(viewById("a", [{ id: "a", name: "n", query: stored } as Preset])!.state).toMatchObject(closeWindows(Date.now(), tz).tomorrow);
});
it("an alert made from a day looks for that day again, wherever it runs, and one for today doesn't end at midnight", async () => {
  const asks = async (query: object, now: Date) => {
    let q: Record<string, unknown> = {};
    await runRules([{ id: "r", name: "n", enabled: true, kind: "preset_match", query, market_id: null, side_index: null, threshold: 1, channels: [], webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null, created_at: "" } as AlertRule],
      { repo: new LocalRepo(), memory: new Map(), now, timeZone: "UTC", fetchBook: async () => null, fetchMarket: async () => null, fetchMarkets: (async (f: Record<string, unknown>) => { q = f; return { rows: [] }; }) as unknown as Deps["fetchMarkets"] } as Deps);
    return q;
  };
  const later = new Date(2027, 0, 5, 10);
  const kept = alertQuery(tomorrow());
  expect(kept.tz).toBe(tz);
  expect(await asks(kept, later)).toMatchObject(closeWindows(later.getTime(), tz).tomorrow);
  expect(await asks({ ...kept, tz: "America/New_York" }, later)).toMatchObject(closeWindows(later.getTime(), "America/New_York").tomorrow);   // made in New York, run by the server
  const today = await asks(alertQuery({ ...defaultState(), ...closeWindows(Date.now(), tz).today }), later);
  expect([today.closes_to, today.closes_within_h]).toEqual([undefined, 24]);
});
