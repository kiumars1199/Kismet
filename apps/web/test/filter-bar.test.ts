// Mark's filter bar (Nov 20, date range Nov 22): bar values ↔ FilterState, round trip.
import { describe, expect, it, vi } from "vitest";
import { GROUPS, SORTS, barPatch, barValues, dayEnd, dayOf, dayStart, sortPatch } from "@/components/screener/FilterBar";
import { parse } from "@/lib/filters/url";
import { closeWindows, withinHours } from "@/lib/filters/closes";
import { filterCount, hidesBets, hoursText } from "@/components/screener/TodayFilters";
import { rolling, suggestViewName } from "@/lib/presets-name";
import { toQuery } from "@/lib/filters/url";
import { FilterState, defaultState } from "@/lib/filters/state";

const NOW = Date.UTC(2026, 11, 26, 15, 0), win = closeWindows(NOW, "America/New_York");   // Saturday, 10 AM in New York
const none = { from: "", to: "" };

describe("filter bar", () => {
  it("round-trips sport, multiplier and date", () => {
    const v = { sport: "t:sports.soccer", mult: "2-3", date: "week", ...none };
    const s = { ...defaultState(), ...barPatch(v, win) };
    expect(s.topics).toEqual(["sports.soccer"]);
    expect([s.pays_min, s.pays_max]).toEqual([2, 3]);
    expect(s.closes_to).toBe(Date.UTC(2027, 0, 2, 5) / 1000 - 1);   // to the end of Friday, New York time
    expect(barValues(s, win)).toEqual(v);
  });
  it("any topic in the tree, not only sports with bets (tennis, stocks)", () => {
    expect({ ...defaultState(), ...barPatch({ sport: "t:sports.tennis", mult: "", date: "", ...none }, win) }.topics).toEqual(["sports.tennis"]);
    expect({ ...defaultState(), ...barPatch({ sport: "t:finance.stocks", mult: "", date: "", ...none }, win) }.topics).toEqual(["finance.stocks"]);
  });
  it("an old category link, open-ended multipliers and any date", () => {
    const s = { ...defaultState(), ...barPatch({ sport: "c:weather", mult: "5+", date: "", ...none }, win) };
    expect(s.categories).toEqual(["weather"]);
    expect([s.pays_min, s.pays_max]).toEqual([5, undefined]);
    expect(s.closes_within_h).toBeUndefined();
    expect(barValues({ ...s, pays_min: undefined, pays_max: 1.5 }, win).mult).toBe("lt1.5");
  });
  it("picked dates: a range, a single day, and To before From", () => {
    const r = barPatch({ sport: "", mult: "", date: "custom", from: "2026-11-20", to: "2026-11-23" }, win);
    expect(r.closes_from).toBe(dayStart("2026-11-20"));
    expect(r.closes_to).toBe(dayEnd("2026-11-23"));
    expect(r.closes_within_h).toBeUndefined();
    expect(barValues({ ...defaultState(), ...r }, win)).toMatchObject({ date: "custom", from: "2026-11-20", to: "2026-11-23" });
    const one = barPatch({ sport: "", mult: "", date: "custom", from: "2026-11-24", to: "" }, win);
    expect([one.closes_from, one.closes_to]).toEqual([dayStart("2026-11-24"), dayEnd("2026-11-24")]);
    const by = barPatch({ sport: "", mult: "", date: "custom", from: "", to: "2026-11-24" }, win);   // only To: up to that day (Dec 29: it cut nothing)
    expect([by.closes_from, by.closes_to]).toEqual([undefined, dayEnd("2026-11-24")]);
    const swapped = barPatch({ sport: "", mult: "", date: "custom", from: "2026-11-25", to: "2026-11-22" }, win);
    expect([swapped.closes_from, swapped.closes_to]).toEqual([dayStart("2026-11-22"), dayEnd("2026-11-25")]);
    expect(dayOf(dayStart("2026-11-22"))).toBe("2026-11-22");
  });
  it("all empty clears the filters", () => {
    expect(barPatch({ sport: "", mult: "", date: "", ...none }, win)).toEqual({
      closes_from: undefined, closes_to: undefined,
      topics: undefined, categories: undefined, pays_min: undefined, pays_max: undefined, closes_after_h: undefined, closes_within_h: undefined });
  });
});

describe("one sort control, one sport place (owner, Dec 5)", () => {
  const from = (key: string, dir: "asc" | "desc" = "desc") => ({ sort: { key, dir } }) as Pick<ReturnType<typeof defaultState>, "sort">;
  const opt = (k: string) => SORTS.find((o) => o.key === k)!;
  it("keeps every sort inside the one control: highest chance first, biggest payout, closing soonest", () => {
    expect(SORTS.map((o) => o.key)).toEqual(expect.arrayContaining(["win_prob", "pays", "closes"]));
    expect(opt("win_prob").label).toBe("Most likely to win");
  });
  it("biggest payout leaves the range; back to highest chance returns to the first range; closing soonest is the sort alone", () => {
    expect(sortPatch(opt("pays"), from("win_prob"))).toMatchObject({ sort: { key: "pays", dir: "desc" }, pays_min: undefined, pays_max: undefined });
    expect(sortPatch(opt("win_prob"), from("pays"))).toMatchObject({ sort: { key: "win_prob", dir: "desc" }, pays_min: 1.1, pays_max: 1.5 });
    expect(sortPatch(opt("win_prob"), from("closes", "asc"))).toEqual({ sort: { key: "win_prob", dir: "desc" } });
    expect(sortPatch(opt("closes"), from("win_prob"))).toEqual({ sort: { key: "closes", dir: "asc" } });
  });
  it("the More chip's groups list every category with sports first, and every topic the old dropdown offered", () => {
    expect(GROUPS[0]!.id).toBe("sports");
    const ids = GROUPS.flatMap((g) => g.topics.map((t) => t.id));
    for (const id of ["sports.tennis", "sports.cricket", "finance.stocks"]) expect(ids).toContain(id);
    expect(GROUPS.some((g) => g.id === "crypto")).toBe(true);
  });
  it("a topic link still reads into the state (t= and c=)", () => {
    expect(parse(new URLSearchParams("t=sports.tennis")).topics).toEqual(["sports.tennis"]);
    expect(parse(new URLSearchParams("c=weather")).categories).toEqual(["weather"]);
  });
});

describe("Closes today stays on, and stays visible (Dec 26: gone from the page 15 minutes later, the list still cut to today)", () => {
  const today = { ...defaultState(), view: "flags" as const, sort: { key: "win_prob" as const, dir: "desc" as const }, ...barPatch({ sport: "", mult: "", date: "today", ...none }, win) };
  const at = (h: number) => closeWindows(NOW + h * 3_600_000, "America/New_York");

  it("hours later, after any number of scans, it still reads Closes today and counts as a filter", () => {
    for (const h of [0, 0.3, 5, 13.9]) {
      expect(barValues(today, at(h)).date).toBe("today");
      expect(filterCount(today, at(h), false)).toBe(1);
    }
    expect(at(13.9).today.closes_to).toBe(Date.UTC(2026, 11, 27, 5) / 1000 - 1);   // 11:59:59 PM, never past midnight
  });
  it("a window in hours (a saved view, an old link) is a filter too: counted, and named", () => {
    const six = { ...today, closes_to: undefined, closes_within_h: 6 };
    expect([barValues(six, win).date, filterCount(six, win, false), hoursText(six)]).toEqual(["hours", 1, "Next 6 hours"]);
    expect(hoursText({ closes_within_h: 96 })).toBe("Next 4 days");
    expect(hoursText({ closes_within_h: 1 })).toBe("Next 1 hour");
    expect(hoursText({ closes_within_h: 30, closes_after_h: 6 })).toBe("Custom");
  });
  it("yesterday's Closes today is no filter; picked days that are over stay", () => {
    vi.useFakeTimers({ now: NOW });
    expect(parse(toQuery(today)).closes_to).toBe(win.today.closes_to);
    vi.setSystemTime(NOW + 15 * 3_600_000);
    expect(parse(toQuery(today)).closes_to).toBeUndefined();
    expect(parse(toQuery({ ...today, closes_from: 1000, closes_to: 2000 })).closes_to).toBe(2000);
    vi.useRealTimers();
  });
  it("saved as the next 24 hours or 7 days, so the view works tomorrow", () => {
    expect(rolling(today, NOW)).toMatchObject({ closes_to: undefined, closes_within_h: 24 });
    expect(rolling({ ...today, ...win.week }, NOW)).toMatchObject({ closes_to: undefined, closes_within_h: 168 });
    const days = { ...today, closes_from: 1, closes_to: 2 };
    expect(rolling(days, NOW)).toEqual(days);
    for (const h of [48, 100, 140, 200]) { const by = { ...defaultState(), closes_to: NOW / 1000 + h * 3600 }; expect(rolling(by, NOW)).toEqual(by); }   // "Closes by" a day they picked
    vi.useFakeTimers({ now: NOW });
    expect(suggestViewName(today)).toBe("Closes in 24h");
    vi.useRealTimers();
  });
  it("choosing a number of hours takes the place of a chosen day, and taking it off leaves other dates alone", () => {
    const six = { ...today, ...withinHours(6) };
    expect([six.closes_within_h, six.closes_to, barValues(six, win).date]).toEqual([6, undefined, "hours"]);
    expect({ ...today, ...withinHours(undefined) }.closes_to).toBe(win.today.closes_to);
  });
  it("tomorrow is the next calendar day", () => {
    expect(win.tomorrow).toEqual({ closes_from: Date.UTC(2026, 11, 27, 5) / 1000, closes_to: Date.UTC(2026, 11, 28, 5) / 1000 - 1 });
  });
});

it("an empty Today blames the filters only when one that hides bets is on: never the order, a sport or a payout tab (Jan 1)", () => {
  const win = closeWindows(Date.UTC(2027, 0, 1, 12), "UTC");
  const hides = (over: Record<string, unknown>) => hidesBets(FilterState.parse({ venue: "kalshi", ...over }), win, true);
  const byChance = { key: "win_prob", dir: "desc" };
  expect(hides({})).toBe(false);
  expect(hides({ sort: byChance, pays_min: 1.1, pays_max: 1.5, topics: ["sports.nfl"] })).toBe(false);
  expect(hides({ sort: { key: "closes", dir: "asc" } })).toBe(false);
  expect(hides({ sort: { key: "pays", dir: "desc" }, win_prob_min: 0 })).toBe(false);
  expect(hides({ sort: byChance, price_min: 0.7 })).toBe(true);
  expect(hides({ closes_within_h: 1 })).toBe(true);
  expect(hides({ watchlisted_only: true })).toBe(true);
});
