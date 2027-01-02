// Dec 26: every letter typed in search went through all 164,000 Kalshi bets, counted every filter and sorted every match, to show four. Now only
// the bets the words find are looked at, and a short list as someone types skips the counts and the full sort. The bets shown must stay the same.
import { beforeAll, expect, it, vi } from "vitest";
import { apply, firstOf } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import type { Store } from "@/lib/data/store";

vi.stubEnv("DATA_CLOCK", "scan");
vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
let stores: [string, Store][];
beforeAll(async () => {
  vi.spyOn(Date, "now").mockReturnValue(Date.now());   // "tonight" starts now: one now for both sides of each comparison
  const store = await (await import("@/lib/data/store")).getStore();
  stores = [["polymarket", store], ["kalshi", (await (await import("@/lib/data/kalshi-home")).getKalshiHomeStore(store))!]];
});
const QUERIES = ["a", "t", "the", "texans", "texnas", "win", "nfl", "nba tonight", "over", "bitcoin", "celtics", "boston win", "temperature", "2x", "soonest nfl", "zzyzx"];

it("a search that looks only at its matches gives the page, counts and order of one that goes through every bet", () => {
  let found = 0;
  for (const [name, store] of stores) {
    // one id too many: the search goes through the whole list, as it always did
    const whole = Object.create(store, { byId: { value: new Map([...store.byId, ["x", store.markets[0]!]]) }, flagsById: { value: new Map([...store.flagsById, ["x", store.markets[0]!]]) } }) as Store;
    for (const q of QUERIES) for (const f of [{ view: "markets" }, { view: "flags" }, { view: "flags", strict_tier: true }, { view: "markets", categories: ["sports"], sort: { key: "volume", dir: "desc" } }] as const) {
      const state = FilterState.parse({ q, ...f }), got = apply(store, state);
      expect(got, `${name} "${q}" ${JSON.stringify(f)}`).toEqual(apply(whole, state));
      found += got.total;
    }
  }
  expect(found).toBeGreaterThan(100);
});

it("the short list as someone types has the same bets, order and total", () => {
  for (const [name, store] of stores) for (const q of QUERIES) for (const f of [{ page_size: 4 }, { page_size: 12 }, { page_size: 3, page: 2 }, { page_size: 200, sort: { key: "closes", dir: "asc" } }, { page_size: 4, view: "flags" }, { page_size: 4, view: "flags", strict_tier: true }] as const) {
    const state = FilterState.parse({ q, group_by_event: false, ...f });
    const { facets: _a, ...want } = apply(store, state), { facets: _b, ...got } = apply(store, state, undefined, undefined, { quick: true });
    expect(got, `${name} "${q}" ${JSON.stringify(f)}`).toEqual(want);
  }
});

it("firstOf is the start of the sorted list", () => {
  let seed = 3;
  for (const [len, n] of [[0, 4], [3, 4], [500, 4], [500, 60], [500, 100], [41, 5]] as const) {
    const xs = Array.from({ length: len }, () => (seed = (seed * 1103515245 + 12345) % 2147483648) % 300);
    const cmp = (a: number, b: number) => a - b;
    expect(firstOf(xs, n, cmp)).toEqual([...xs].sort(cmp).slice(0, n));
  }
});
