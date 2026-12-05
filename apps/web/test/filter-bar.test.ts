// Mark's filter bar (Nov 20, date range Nov 22): bar values ↔ FilterState, round trip.
import { describe, expect, it } from "vitest";
import { GROUPS, SORTS, barPatch, barValues, dayEnd, dayOf, dayStart, sortPatch } from "@/components/screener/FilterBar";
import { parse } from "@/lib/filters/url";
import { defaultState } from "@/lib/filters/state";

const win = { today: { closes_after_h: undefined, closes_within_h: 8.5 }, week: { closes_after_h: undefined, closes_within_h: 100 } };
const none = { from: "", to: "" };

describe("filter bar", () => {
  it("round-trips sport, multiplier and date", () => {
    const v = { sport: "t:sports.soccer", mult: "2-3", date: "week", ...none };
    const s = { ...defaultState(), ...barPatch(v, win) };
    expect(s.topics).toEqual(["sports.soccer"]);
    expect([s.pays_min, s.pays_max]).toEqual([2, 3]);
    expect(s.closes_within_h).toBe(100);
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
