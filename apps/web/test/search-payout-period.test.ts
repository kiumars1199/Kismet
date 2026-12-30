// Dec 30: "over 2x", "at least 2x", "this month", "next week" and "tonite" were looked for as words in a bet's title and found nothing.
import { describe, expect, it, vi } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { parse } from "@/lib/search/parse";

const now = Date.parse("2026-12-30T06:00:00Z"), ctx = { now, tz: "Asia/Beirut" };   // Wednesday, 8 AM
vi.useFakeTimers({ now, toFake: ["Date"] });
const H = 3_600, at = (iso: string) => Date.parse(iso) / 1000;

describe("a payout with a word for more or less", () => {
  it.each([
    ["over 2x", 2, Infinity], ["at least 2x", 2, Infinity], ["more than 2x", 2, Infinity], ["above 1.5x", 1.5, Infinity], [">2x", 2, Infinity], ["at least 2x or more", 2, Infinity],
    ["bets that pay more than 2x", 2, Infinity], ["at most 2x", 1, 2], ["under 1.5x", 1, 1.5],
  ])("'%s'", (q, lo, hi) => { expect(parse(q, ctx)).toMatchObject({ text: [], pays: [lo, hi] }); });
  it("a game's number and a win chance are read as before", () => {
    expect(parse("lakers over 220.5", ctx)).toMatchObject({ text: ["lakers", "over", "220.5"] });
    expect(parse("lakers over 60%", ctx)).toMatchObject({ text: ["lakers"], chance: [0.6, 1] });
    expect(parse("nba 2x", ctx).pays).toEqual([1.74, 2.3]);
  });
});

describe("a time in everyday words", () => {
  it.each([
    ["nba next week", "2027-01-03T22:00Z", "2027-01-10T22:00Z"], ["nba next weekend", "2027-01-08T22:00Z", "2027-01-10T22:00Z"],
    ["nba this month", "2026-12-30T06:00Z", "2027-01-01T05:00Z"], ["nba by end of the year", "2026-12-30T06:00Z", "2027-01-01T05:00Z"],
    ["nba next month", "2027-01-01T05:00Z", "2027-02-01T05:00Z"], ["nba next year?", "2027-01-01T05:00Z", "2028-01-01T05:00Z"],
    ["nba tonite", "2026-12-30T06:00Z", "2026-12-31T02:00Z"], ["nba tmrw", "2026-12-30T22:00Z", "2026-12-31T22:00Z"], ["nba tomorrow night", "2026-12-30T22:00Z", "2027-01-01T02:00Z"],
    ["nba in the next hour", "2026-12-30T06:00Z", "2026-12-30T07:00Z"], ["nba in 30 minutes", "2026-12-30T06:00Z", "2026-12-30T06:30Z"],
  ])("'%s'", (q, from, to) => {
    const p = parse(q, ctx);
    expect(p.text).toEqual([]);
    expect([p.closes!.from, p.closes!.to].map((t) => new Date(t).toISOString())).toEqual([from, to].map((t) => new Date(t).toISOString()));
  });
  it("on a Sunday, next week starts tomorrow; on a Monday, in seven days", () => {
    const start = (iso: string) => new Date(parse("next week", { now: Date.parse(iso), tz: "UTC" }).closes!.from).toISOString().slice(0, 10);
    expect([start("2027-01-03T12:00Z"), start("2027-01-04T12:00Z")]).toEqual(["2027-01-04", "2027-01-11"]);
  });
  it("'before next year' is part of a title, not a time", () => { expect(parse("resign before next year", ctx).closes).toBeUndefined(); });
  it("'starting soon' lists what is on soonest", () => { expect(parse("nba starting soon", ctx)).toMatchObject({ text: [], sort: { key: "closes", dir: "asc" } }); });
});

it("All bets: finds those bets, and a title that says the words comes first", () => {
  const row = (ticker: string, title: string, label: string, topic: string, ask: number, closes: number, starts: number | null = null) => [ticker, title, label, topic, ticker.split("-")[0], ask - 2, ask, ask, 100, closes, starts];
  const ix = indexFromFile({ meta: { fetched_at: now / 1000 }, rows: [
    row("KXNBAGAME-26DEC30LALBOS-LAL", "Los Angeles L at Boston", "Los Angeles L", "sports.nba", 30, now / 1000 + 200 * H, now / 1000 + 10 * H),
    row("KXNBAGAME-26DEC30LALBOS-BOS", "Los Angeles L at Boston", "Boston", "sports.nba", 72, now / 1000 + 200 * H, now / 1000 + 10 * H),
    row("KXNBAGAME-27JAN05MIANYK-NYK", "Miami at New York", "New York", "sports.nba", 60, at("2027-01-19T00:00Z"), at("2027-01-06T00:00Z")),
    row("KXBTCMAXM-27JAN31-100", "How high will Bitcoin get this month?", "$100,000 or above", "crypto.bitcoin", 10, at("2027-02-01T05:00Z")),
    row("KXBTCD-26DEC31-90", "Bitcoin price on Dec 31?", "$90,000 or above", "crypto.bitcoin", 50, at("2026-12-31T22:00Z")),
  ] } as never);
  const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20, tz: "Asia/Beirut" }, now / 1000).rows.map((r) => r.ticker);
  expect(find("nba over 2x")).toEqual(["KXNBAGAME-26DEC30LALBOS-LAL"]);
  expect(find("nba next week")).toEqual(["KXNBAGAME-27JAN05MIANYK-NYK"]);
  expect(find("nba tonite")).toHaveLength(2);
  expect(find("bitcoin this month")).toEqual(["KXBTCMAXM-27JAN31-100"]);
});
