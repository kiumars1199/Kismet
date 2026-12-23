// Today (Dec 8): the count on "Filters", what "Clear" does, and the sport groups.
import { describe, expect, it } from "vitest";
import { clearPatch, filterCount, groupBySport } from "./TodayFilters";
import { RANGES, rangeOf } from "@/lib/ice-home";
import { defaultState, type FilterState } from "@/lib/filters/state";
import type { ApiRow } from "@/lib/api";

const win = { today: { closes_after_h: undefined, closes_within_h: 24 }, week: { closes_after_h: undefined, closes_within_h: 168 } };
const home = (o: Partial<FilterState> = {}): FilterState => ({ ...defaultState(), view: "flags", venue: "kalshi", pays_min: 1.1, pays_max: 1.5, sort: { key: "win_prob", dir: "desc" }, strict_tier: true, ...o });
const row = (category: string, topics: string[] = []) => ({ market: { category, tags: topics.map((t) => t.split(".")[1]), niche: "", id: `${category}${topics}` } }) as unknown as ApiRow;

describe("filterCount", () => {
  it("the opening view, any payout range and any sport count nothing", () => {
    expect(filterCount(home(), win, true)).toBe(0);
    expect(filterCount(home({ pays_min: 3, pays_max: undefined, topics: ["sports.nba"] }), win, true)).toBe(0);
  });
  it("counts each thing inside the sheet once: venue, multiplier, date, sort, Polymarket US, advanced", () => {
    expect(filterCount(home({ venue: "polymarket" }), win, true)).toBe(1);
    expect(filterCount(home({ venue: "polymarket" }), win, false)).toBe(0);   // no switch, so no venue choice
    expect(filterCount(home({ pays_min: 1.5, pays_max: 2 }), win, true)).toBe(1);
    expect(filterCount(home({ closes_within_h: 168 }), win, true)).toBe(1);
    expect(filterCount(home({ sort: { key: "closes", dir: "asc" } }), win, true)).toBe(1);
    expect(filterCount(home({ us: true, volume_min: 1000 }), win, true)).toBe(2);
    expect(filterCount(home({ venue: "polymarket", pays_min: 1.5, pays_max: 2, closes_within_h: 24 }), win, true)).toBe(3);
  });
  it("Biggest payout is one choice, not two (it also sets a chance floor)", () => {
    expect(filterCount(home({ pays_min: undefined, pays_max: undefined, sort: { key: "pays", dir: "desc" }, win_prob_min: 0 }), win, true)).toBe(1);
  });
});

describe("clearPatch", () => {
  it("puts the sheet back to the opening view and keeps the range and the sport", () => {
    const s = home({ venue: "polymarket", pays_min: 1.5, pays_max: 3, closes_within_h: 24, us: true, volume_min: 5, sort: { key: "closes", dir: "asc" }, topics: ["sports.nba"] });
    const next = { ...s, ...clearPatch(s, { min: 1.1, max: 1.5 }, true) };
    expect(filterCount(next, win, true)).toBe(0);
    expect(rangeOf(next)?.key).toBe("mid");
    expect(next.topics).toEqual(["sports.nba"]);
    expect(next.venue).toBe("kalshi");
  });
  it("a multiplier that is not a range tab goes back to the opening range", () => {
    const s = home({ pays_min: 2, pays_max: 3 });
    const next = { ...s, ...clearPatch(s, { min: RANGES[1].min, max: RANGES[1].max }, true) };
    expect(rangeOf(next)?.key).toBe("mid");
  });
});

describe("a search (Dec 23: it said Filters (1) with nothing chosen, and Clear hid most of the results behind a payout range)", () => {
  const search = (o: Partial<FilterState> = {}): FilterState => ({ ...defaultState(), view: "flags", venue: "kalshi", q: "nfl", strict_tier: true, ...o });
  it("counts nothing until something is chosen", () => {
    expect(filterCount(search(), win, true)).toBe(0);
    expect(filterCount(search({ q: "  " }), win, true)).toBe(1);   // no words: not a search
    expect(filterCount(search({ closes_within_h: 168 }), win, true)).toBe(1);
  });
  it("Clear takes the choices off and leaves every result", () => {
    const s = search({ venue: "polymarket", pays_min: 1.5, pays_max: 2, sort: { key: "closes", dir: "asc" }, volume_min: 5 });
    const next = { ...s, ...clearPatch(s, { min: 1.1, max: 1.5 }, true) };
    expect(next).toMatchObject({ q: "nfl", venue: "kalshi", sort: defaultState().sort });
    expect([next.pays_min, next.pays_max, filterCount(next, win, true)]).toEqual([undefined, undefined, 0]);
  });
});

describe("groupBySport", () => {
  it("sports with the most bets first, ties in first-seen order, and the ranking inside a sport untouched", () => {
    const slots = [row("sports", ["sports.nba"]), row("sports", ["sports.soccer"]), row("sports", ["sports.nfl"]), row("sports", ["sports.soccer"]), row("sports", ["sports.nba"]), row("sports", ["sports.soccer"]), row("crypto")]
      .map((r, i) => ({ rows: [{ ...r, i }] as unknown as ApiRow[] }));
    const g = groupBySport(slots);
    expect(g.map((x) => x.sport)).toEqual(["Soccer", "NBA", "NFL", "Crypto"]);
    expect(g[0]!.slots.map((s) => (s.rows[0] as unknown as { i: number }).i)).toEqual([1, 3, 5]);
    expect(g[1]!.slots.map((s) => (s.rows[0] as unknown as { i: number }).i)).toEqual([0, 4]);
  });
});
