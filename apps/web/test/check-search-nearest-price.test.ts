// Dec 27: "bitcoin 92000" and "sp500 6850" found nothing in Check a bet when Kalshi has no bet at that very number.
import { expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
const row = (t: string, title: string, sub: string, topic: string, ask = 42) => [t, title, sub, topic, t.split("-")[0], ask - 2, ask, ask - 1, 100, NOW + 90_000, null];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  ...[88000, 90000, 95000].map((n) => row(`KXBTCD-26DEC2817-T${n}`, "Bitcoin price on Dec 28?", `$${n.toLocaleString("en-US")} or above`, "crypto.bitcoin")),
  row("KXINXD-26DEC28-T6900", "S&P 500 close price on Dec 28?", "6,900 or above", "finance.daily-close"),
  row("KXPRES-28-JDV", "Who will win the next presidential election?", "J.D. Vance", "politics"),
] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const ks = buildKalshiHomeStore(ix, { markets: [], meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store);
const find = (q: string) => kalshiWordHits(ks, q).map((h) => `${h.id.split("-").at(-1)}/${h.side_index}`);

it("a price with no bet: the nearest ones, on the side typed", () => {
  expect(find("bitcoin 91000").slice(0, 2)).toEqual(["T90000/0", "T88000/0"]);
  expect(find("btc over $91k").slice(0, 2)).toEqual(["T90000/0", "T88000/0"]);
  expect(find("bitcoin under 91k").slice(0, 2)).toEqual(["T90000/1", "T88000/1"]);
  for (const q of ["sp500 6850", "s&p 500 6850"]) expect(find(q), q).toEqual(["T6900/0"]);
});

it("a price Kalshi has is found alone, and one far from any, or a year, finds nothing", () => {
  expect(find("bitcoin 90k")).toEqual(["T90000/0"]);
  expect(find("bitcoin 500000")).toEqual([]);
  expect(find("president 2032")).toEqual([]);
  expect(find("president 2028")).toEqual(["JDV/0"]);   // by its name, since Dec 31 (lib/search/spelling.ts)
});
