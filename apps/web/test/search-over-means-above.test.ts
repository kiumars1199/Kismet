// Jan 1: Kalshi writes "Above 3.0%" and people type "over 3". "inflation over 3", "gas over 3" and "beekeeper over 50" found nothing in Check a bet, and
// "movie reviews" or "tomatometer" none of Kalshi's 178 Rotten Tomatoes bets.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildStore } from "@/lib/data/store";
import { kalshiWordHits } from "@/lib/check/kalshi-find";

const NOW = Date.parse("2027-01-01T14:00:00Z") / 1000, DAY = 86_400;
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (ticker: string, title: string, label: string, topic: string, bid: number | null, ask: number | null, days: number) =>
  [ticker, title, label, topic, ticker.split("-")[0], bid, ask, ask ?? bid, 1000, NOW + days * DAY, null];
const cpi = (month: string, name: string, line: string, bid: number | null, ask: number | null, days: number) =>
  row(`KXCPIYOY-${month}-T${line}`, `CPI YoY in ${name}`, `Above ${line}%`, "finance.inflation", bid, ask, days);
const rt = (film: string, title: string, n: number, bid: number, ask: number) => row(`KXRT-${film}-${n}`, `${title} · Rotten Tomatoes score`, `Above ${n}`, "culture.movies", bid, ask, 20);
const rows = [
  cpi("27JAN", "January", "3.0", 60, 62, 40), cpi("27JAN", "January", "3.3", 20, 22, 40), cpi("26DEC", "December", "3.1", 70, 72, 10),
  cpi("26DEC", "December", "3.6", null, 1, 10), cpi("26DEC", "December", "3.8", null, 1, 10),   // nobody sells the No of these two
  rt("BEE", "The Beekeeper 2", 50, 50, 52), rt("BEE", "The Beekeeper 2", 75, 20, 22), rt("LOR", "Lords of War", 50, 30, 32),
];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as never);
const ks = buildKalshiHomeStore(ix, buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));
const check = (q: string) => kalshiWordHits(ks, q).map((h) => h.question), all = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).total;

it("over and under a number: the nearest line first, on the side typed", () => {
  expect(check("inflation over 3").slice(0, 2)).toEqual([expect.stringMatching(/January: Above 3\.0%/), expect.stringMatching(/December: Above 3\.1%/)]);
  expect(check("inflation under 3").slice(0, 2)).toEqual([expect.stringMatching(/January: 3\.0% or below/), expect.stringMatching(/December: 3\.1% or below/)]);
  expect(check("inflation under 3").filter((t) => /: Above/.test(t))).toEqual([]);   // "Above 3.6%" at 93x led this list
  expect(check("beekeeper over 50")).toEqual([expect.stringMatching(/Beekeeper 2 .*: Above 50/)]);
  expect(check("beekeeper under 50")).toEqual([expect.stringMatching(/Beekeeper 2 .*: 50 or below/)]);
});

it.each(["movies", "movie reviews", "movie scores", "tomatometer", "rt score", "critics score"])("%s finds the Rotten Tomatoes bets", (q) => {
  expect(check(q).length, "Check a bet").toBe(3);
  expect(all(q), "All bets").toBe(3);
});
