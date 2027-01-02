// Dec 30: "5 to 1 odds" was read as "pays 1x", "80-90%" as "90% and up"; "90 percent", "50/50" and "most popular" were looked for in the titles.
import { describe, expect, it } from "vitest";
import { parse } from "@/lib/search/parse";

describe("a win chance as people type it", () => {
  it.each([
    ["80-90%", 0.8, 0.9], ["80% to 90%", 0.8, 0.9], ["between 80% and 90%", 0.8, 0.9], ["60 to 70 percent chance", 0.6, 0.7], ["90 percent", 0.9, 1], ["above 90 percent", 0.9, 1],
    ["90% or higher", 0.9, 1], ["90%+ chance", 0.9, 1], ["40% or lower", 0, 0.4], ["under 40 percent", 0, 0.4], ["60%", 0.6, 1], ["50/50", 0.4, 0.55], ["50 50 bets", 0.4, 0.55], ["sure bets", 0.8, 1], ["high chance", 0.8, 1],
  ])("'%s'", (q, lo, hi) => { expect(parse(`nba ${q}`)).toMatchObject({ text: [], topics: ["sports.nba"], chance: [lo, hi] }); });
});

describe("a payout as people type it", () => {
  it.each([["5 to 1 odds", 6], ["5/1 odds", 6], ["3/2 odds", 2.5], ["double or nothing", 2], ["triple my money", 3], ["10x my money", 10], ["2.5 odds", 2.5]])("'%s'", (q, n) => {
    const p = parse(q);
    expect(p.text).toEqual([]);
    expect(p.pays![0]).toBeCloseTo(0.87 * n, 1);
    expect(p.pays![1]).toBeCloseTo(1.15 * n, 1);
  });
  it("'5/1 odds' in April is not May 1", () => {
    const now = Date.parse("2027-04-10T12:00:00Z");
    expect(parse("5/1 odds", { now }).closes).toBeUndefined();
    expect(parse("nba 5/1", { now }).closes).toBeDefined();
  });
  it("a range", () => { for (const q of ["1.5x to 2x", "between 1.5x and 2x", "1.5-2x"]) expect(parse(q), q).toMatchObject({ text: [], pays: [1.5, 2] }); });
});

it("an order", () => {
  for (const q of ["most popular", "popular bets", "trending"]) expect(parse(q), q).toMatchObject({ text: [], sort: { key: "volume" } });
  for (const q of ["high payout", "big payouts"]) expect(parse(q), q).toMatchObject({ text: [], sort: { key: "pays" } });
});

it("scores, lines, dates and the economy are read as before", () => {
  expect(parse("arsenal 2 to 1").text).toEqual(["arsenal", "2", "1"]);
  expect(parse("lakers 110-105").text).toEqual(["lakers", "110-105"]);
  expect(parse("unemployment 4.5 percent").text).toEqual(["unemployment", "4.5"]);
  expect(parse("fed cut 0.25%").text).toEqual(["cut", "25bps"]);
  expect(parse("trump approval above 40%").text).toEqual(["approval", "40"]);
  expect(parse("nba +15%").roiMin).toBe(15);
  expect(parse("sure").text).toEqual(["sure"]);
});
