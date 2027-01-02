// Dec 27: All bets with "Kalshi" picked kept "Pays 3x+" on and ignored it: the list led with bets paying 1.55x and 1.25x.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { kalshiFiltered, kalshiPill, type KalshiFilter } from "@/lib/filters/kalshiList";
import { FilterState } from "@/lib/filters/state";

const NOW = 1_798_300_000, H = 3600;
// ticker, title, label, topic, series, bid, ask, last, volume, closes, starts
const rows = [
  ["KXNFLGAME-26DEC27AAABBB-AAA", "A at B", "A", "sports.nfl", "KXNFLGAME", 60, 63, 62, 900, NOW + 400 * H, NOW + 5 * H],
  ["KXNFLGAME-26DEC27AAABBB-BBB", "A at B", "B", "sports.nfl", "KXNFLGAME", 36, 38, 37, 800, NOW + 400 * H, NOW + 5 * H],
  ["KXBTC-26DEC28-T1", "Bitcoin price", "Above 95000", "crypto.btc", "KXBTC", 20, 25, 24, 700, NOW + 30 * H, null],
  ["KXSOLD-26DEC28-T1", "Nobody sells", "Yes", "crypto.btc", "KXSOLD", 20, null, 24, 600, NOW + 30 * H, null],
];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as never);
const list = (filter: KalshiFilter, q?: string) => searchKalshi(ix, { q, page: 1, page_size: 50, filter }, NOW).rows.map((r) => r.ask_cents);

it("keeps to the payout after the fee, as the row prints it", () => {
  expect(list({})).toEqual([63, 38, 25, null]);
  expect(list({ pays_min: 3 })).toEqual([25]);
  expect(list({ pays_min: 1.5, pays_max: 2 })).toEqual([63]);
  // 63c pays 1.547, printed 1.55x
  expect(list({ pays_min: 1.55 })).toEqual([63, 38, 25]);
  expect(list({ pays_max: 1.55 })).toEqual([]);
});
it("keeps to the chance, the time and the topics hidden", () => {
  expect(list({ win_prob_min: 0.55, win_prob_max: 0.8 })).toEqual([63]);
  expect(list({ win_prob_min: 0 })).toEqual([63, 38, 25, null]);      // "show long shots": nothing is hidden
  expect(list({ closes_within_h: 6 })).toEqual([63, 38]);             // a game counts from its start, not from when Kalshi closes it
  expect(list({ closes_from: NOW + 24 * H, closes_to: NOW + 48 * H })).toEqual([25, null]);
  expect(list({ exclude_categories: ["sports"] })).toEqual([25, null]);
});
it("a search keeps to them too, and never swaps in other bets", () => {
  expect(list({ pays_min: 3 }, "bitcoin")).toEqual([25]);
  expect(list({ pays_min: 10 }, "bitcoin")).toEqual([]);
});
it("names only the filters it answers to", () => {
  const s = FilterState.parse({ win_prob_min: 0 });
  expect(kalshiFiltered(s)).toBe(false);
  expect(["pays", "cf", "topics:sports.nfl"].every((k) => kalshiPill(k, FilterState.parse({})))).toBe(true);
  expect(["roi", "vol", "conf"].some((k) => kalshiPill(k, s)) || kalshiPill("wp", s)).toBe(false);
});
it("the Topic menu's counts: what each topic leaves, whichever topic is picked (Dec 27: it opened empty, \"No topic called “”.\")", () => {
  const counts = (o: object) => searchKalshi(ix, { page: 1, page_size: 50, counts: true, ...o }, NOW).topic_counts;
  const all = { categories: { sports: 2, crypto: 2 }, topics: { "sports.nfl": 2, "crypto.btc": 2 } };
  expect(counts({})).toEqual(all);
  expect(counts({ topics: ["sports.nfl"] })).toEqual(all);
  expect(counts({ filter: { pays_min: 3 } })).toEqual({ categories: { crypto: 1 }, topics: { "crypto.btc": 1 } });
  expect(counts({ q: "bitcoin" })).toEqual({ categories: { crypto: 1 }, topics: { "crypto.btc": 1 } });
});
