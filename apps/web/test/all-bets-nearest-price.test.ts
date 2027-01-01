// Dec 27: with Kalshi picked, "bitcoin 92000" and "sp500 6850" found nothing when Kalshi has no bet at that very number.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";

const row = (t: string, title: string, sub: string, topic: string, vol = 100) => [t, title, sub, topic, t.split("-")[0], 40, 42, 41, vol, 2e9, null];
const ix = indexFromFile({ meta: { fetched_at: 1 }, rows: [
  row("KXBTCMAXY-33-150000", "How high will Bitcoin get this year?", "Above $150,000", "crypto.bitcoin", 9000),
  ...[88000, 90000, 95000, 100000].map((n) => row(`KXBTCD-33MAY18-T${n}`, "Bitcoin price on May 18?", `$${n.toLocaleString("en-US")} or above`, "crypto.bitcoin")),
  row("KXINXD-33MAY18-T6900", "S&P 500 close price on May 18?", "6,900 or above", "finance.daily-close"),
  row("KXPRES-28-JDV", "Who will win the next presidential election?", "J.D. Vance", "politics"),
] } as never);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, 1).rows.map((r) => r.ticker.split("-").at(-1));

it("a number with no bet: the nearest ones", () => {
  for (const q of ["bitcoin 91000", "bitcoin 91,000", "btc $91k", "bitcoin over 91k"]) expect(find(q).slice(0, 2), q).toEqual(["T90000", "T88000"]);
  for (const q of ["sp500 6850", "s&p 500 6850", "s&p over 6850"]) expect(find(q), q).toEqual(["T6900"]);
});

it("a number Kalshi has is found alone, and one far from any finds nothing", () => {
  expect(find("bitcoin 90k")).toEqual(["T90000"]);
  expect(find("bitcoin above 95000")).toEqual(["T95000"]);
  expect(find("bitcoin 500000")).toEqual([]);
});

it("a year or a name alone is no price", () => {
  expect(find("bitcoin")).toHaveLength(5);
  expect(find("s&p 500")).toEqual(["T6900"]);
  expect(find("president 2032")).toEqual([]);
  expect(find("president 2028")).toEqual(["JDV"]);   // by its name, since Dec 31 (lib/search/spelling.ts)
});
