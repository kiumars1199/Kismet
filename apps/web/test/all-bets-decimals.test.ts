// Dec 27: All bets split a number at its point and looked for the pieces: "fed funds above 3.25%" led with "Above 1.25%", "inflation above 2.5%" with 3.5%.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi, tokens } from "@/lib/data/kalshi-index";

const NOW = Date.parse("2026-12-26T14:00:00Z") / 1000;
const row = (ticker: string, title: string, label: string, topic: string, volume: number, start: number | null = null) => [ticker, title, label, topic, ticker.split("-")[0], 30, 32, 31, volume, NOW + 35 * 86_400, start];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  ...["1.25", "3.00", "3.25", "4.25"].map((n, k) => row(`KXFEDFUNDSYEAR-30JAN01-T${n}`, "Fed funds rate at end of 2029", `Above ${n}%`, "finance.fed", 900 - k)),
  ...["4.0", "3.5", "3.0", "2.5"].map((n, k) => row(`KXUSCPIYEAR-30FEB01-T${n}`, "US headline CPI inflation in December 2029", `Above ${n}%`, "finance.inflation", 900 - k)),
  row("KXNBATOTAL-26DEC27PORWAS-223", "Portland vs Washington: Total Points", "Over 223.5 points", "sports.nba", 50, NOW + 90_000), row("KXNBAGAME-26DEC27PORWAS-POR", "Portland vs Washington", "Portland", "sports.nba", 900, NOW + 90_000),
  row("KXBTCMAXY-27DEC31-150", "How high will Bitcoin get in 2027?", "$150,000 or above", "crypto.bitcoin", 50), row("KXBTCMAXY-27DEC31-100", "How high will Bitcoin get in 2027?", "$100,000 or above", "crypto.bitcoin", 90),
] } as never);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => r.subtitle);

it("a decimal is one word", () => {
  expect(tokens("above 3.25%, st. louis c.j. 3.50 45.0 v1.")).toEqual(["above", "3.25", "saint", "louis", "cj", "3.5", "45.0", "v1"].map((w) => (w === "saint" ? "st" : w)));
});
it("finds the bet at that number only", () => {
  expect(find("fed funds above 3.25%")).toEqual(["Above 3.25%"]);
  expect(find("fed funds over 3.25")).toEqual(["Above 3.25%"]);
  expect(find("inflation above 2.5%")).toEqual(["Above 2.5%"]);
  expect(find("blazers over 223.5")).toEqual(["Over 223.5 points"]);
  expect(find("bitcoin 150,000")).toEqual(["$150,000 or above"]);
});
it("a whole number leads with that number, not one that begins with it or a year", () => {
  expect(find("inflation above 3%")[0]).toBe("Above 3.0%");
});
it("no bet at that number: the bets it is about, not nothing", () => {
  expect(find("blazers wizards over 224.5").sort()).toEqual(["Over 223.5 points", "Portland"]);
  expect(find("blazers -7.5").sort()).toEqual(["Over 223.5 points", "Portland"]);
  expect(find("over 224.5")).toEqual([]);
  expect(find("zzqqy 4.5")).toEqual([]);
});
