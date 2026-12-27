// Dec 27: "spy", "tsla" and "gta vi" found nothing, in All bets with Kalshi picked and in Check a bet's search.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import type { Store } from "@/lib/data/store";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
const row = (t: string, title: string, sub: string, topic: string) => [t, title, sub, topic, t.split("-")[0], 40, 42, 41, 100, NOW + 86_400, null];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXINXD-26DEC28-T6900", "S&P 500 close price on Dec 28?", "6,900 or above", "finance.daily-close"),
  row("KXNASDAQ100-26DEC28-T25000", "Nasdaq-100 close price on Dec 28?", "25,000 or above", "finance.daily-close"),
  row("KXTESLA-26Q4-450000", "Tesla deliveries in Q4?", "Above 450,000", "finance.stocks"),
  row("KXGTA6-27", "Will GTA 6 be released before 2027?", "Yes", "culture"),
] } as unknown as KalshiIndexFile);

it("a ticker or a Roman numeral finds the name the title uses", () => {
  const ks = buildKalshiHomeStore(ix, { markets: [], meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store);
  for (const [q, want] of [["spy", "KXINXD"], ["spx 6900", "KXINXD"], ["qqq", "KXNASDAQ100"], ["tsla deliveries", "KXTESLA"], ["gta vi", "KXGTA6"], ["GTA VI release", "KXGTA6"]] as const) {
    expect(searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => r.ticker.split("-")[0]), `All bets: ${q}`).toEqual([want]);
    expect(apply(ks, FilterState.parse({ q, view: "markets", group_by_event: false, page_size: 20 })).rows.map((r) => r.market.kalshi_ticker!.split("-")[0]), `Check a bet: ${q}`).toEqual([want]);
  }
});
