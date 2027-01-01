// Jan 1, "My list only" on Today: the server lists and counts only the bets sent to it (FilterState.ids), each on the side that was saved.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { apply } from "@/lib/filters/apply";
import { FilterState, type FilterInput } from "@/lib/filters/state";

const SCAN = 1795111601, DAY = SCAN + 86_400;   // SCAN: "now" under DATA_CLOCK=scan
type Rows = Parameters<typeof indexFromFile>[0]["rows"];
const LIKELY = "kalshi:KXNFLGAME-26DEC00-X", OTHER = "kalshi:KXNBAGAME-26DEC00-X", B90 = "kalshi:KXBTCD-26DEC00-T90000", B95 = "kalshi:KXBTCD-26DEC00-T95000";
const list = (over: FilterInput) => {
  vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
  const store = buildKalshiHomeStore(indexFromFile({
    meta: { source: "Kalshi" as const, attribution: "", fetched_at: SCAN, n: 4, columns: [] },
    rows: [
      ["KXNFLGAME-26DEC00-X", "Colts at Texans", "Houston", "sports.nfl", "KXNFLGAME", 78, 80, 79, 1000, DAY],
      ["KXNBAGAME-26DEC00-X", "Celtics at Knicks", "New York", "sports.nba", "KXNBAGAME", 78, 80, 79, 1000, DAY],
      ["KXBTCD-26DEC00-T90000", "Bitcoin price today?", "$90,000 or above", "crypto.bitcoin", "KXBTCD", 78, 80, 79, 1000, DAY],
      ["KXBTCD-26DEC00-T95000", "Bitcoin price today?", "$95,000 or above", "crypto.bitcoin", "KXBTCD", 68, 70, 69, 1000, DAY],
    ] as Rows,
  }), { markets: [], meta: { rule: {} }, model: {}, backtest: {} } as unknown as Parameters<typeof buildKalshiHomeStore>[1]);
  const page = apply(store, FilterState.parse({ view: "flags", strict_tier: true, sort: { key: "win_prob", dir: "desc" }, ...over }));
  vi.unstubAllEnvs();
  return { total: page.total, rows: page.rows.map((r) => `${r.market.id}~${r.side.side_index}`), categories: page.facets.categories };
};

it("only the saved bets, in the list and in the counts", () => {
  expect(list({}).total).toBeGreaterThan(1);
  const mine = list({ ids: [`${LIKELY}~0`] });
  expect([mine.total, mine.rows]).toEqual([1, [`${LIKELY}~0`]]);
  expect(mine.categories.sports).toBe(1);
});
it("the side saved, at the payout that side pays: the other side is another bet", () => {
  expect(list({ ids: [`${LIKELY}~1`], pays_min: 1.1, pays_max: 1.5 }).total).toBe(0);
  expect(list({ ids: [`${LIKELY}~1`], pays_min: 3 }).rows).toEqual([`${LIKELY}~1`]);
  expect(list({ ids: [`${LIKELY}~0`], pays_min: 3 }).total).toBe(0);
});
it("both sides saved: each is in its own payout range", () => {
  const ids = [`${LIKELY}~0`, `${LIKELY}~1`];
  expect(list({ ids, pays_min: 1.1, pays_max: 1.5 }).rows).toEqual([`${LIKELY}~0`]);
  expect(list({ ids, pays_min: 3 }).rows).toEqual([`${LIKELY}~1`]);
});
it("two saved bets on one price are both listed, not folded into the likelier one", () => {
  expect(list({ ids: [`${B90}~0`, `${B95}~0`] }).rows).toEqual([`${B90}~0`, `${B95}~0`]);
});
it("a bet saved without its side is listed on its likelier side; an id no bet has lists nothing", () => {
  expect(list({ ids: [OTHER] }).rows).toEqual([`${OTHER}~0`]);
  expect(list({ ids: ["none"] }).total).toBe(0);
});
