// Kalshi's monthly jobs report is titled "Jobs numbers in Dec 2026?" (its real title, Dec 30): the names the news uses found nothing.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const state = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows: state.rows, fetchedAt: SCAN }) }));

const { kalshiListBody } = await import("@/lib/data/respond");
const { _resetKalshiHome } = await import("@/lib/data/kalshi-home");
const { getStore } = await import("@/lib/data/store");
const { defaultState } = await import("@/lib/filters/state");
const { indexFromFile, searchKalshi } = await import("@/lib/data/kalshi-index");

const row = (ticker: string, title: string, label: string, topic: string): Tuple => [ticker, title, label, topic, ticker.split("-")[0], 39, 40, 40, 1000, SCAN + 36000] as unknown as Tuple;
const ROWS = [
  row("KXPAYROLLS-26DEC-T100000", "Jobs numbers in Dec 2026?", "Above 100,000", "finance.jobs"),
  row("KXU3-26DEC-T4.5", "Unemployment rate in December?", "Above 4.5%", "finance.jobs"),
  row("KXGDP-27JAN30-T2.5", "US GDP growth in Q4 2026?", "Above 2.5%", "finance"),
  row("KXNBAGAME-26DEC22BOSMIA-BOS", "Boston vs Miami", "Boston", "sports.nba"),
];
const ix = indexFromFile({ meta: { fetched_at: SCAN }, rows: ROWS } as never);
const all = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 10 }, SCAN).rows.map((r) => r.ticker.split("-")[0]).sort();
beforeEach(() => { state.rows = ROWS; _resetKalshiHome(); });
const today = async (q: string) =>
  (await kalshiListBody(await getStore(), { ...defaultState(), view: "flags", strict_tier: true, venue: "kalshi", q }, "pro", "s"))!.rows.map((r) => r.market.id.split(":")[1]!.split("-")[0]).sort();

describe("the jobs report by the names people use", () => {
  it.each([
    ["payrolls", ["KXPAYROLLS"]], ["nonfarm payrolls", ["KXPAYROLLS"]], ["non farm payrolls", ["KXPAYROLLS"]], ["non-farm payrolls december", ["KXPAYROLLS"]], ["nfp", ["KXPAYROLLS"]],
    ["job growth", ["KXPAYROLLS"]], ["jobs added", ["KXPAYROLLS"]], ["payrolls above 100000", ["KXPAYROLLS"]],
    ["labor market", ["KXPAYROLLS", "KXU3"]], ["employment report", ["KXPAYROLLS", "KXU3"]], ["unemployment", ["KXU3"]], ["gdp growth", ["KXGDP"]],
  ])("'%s'", async (q, want) => {
    expect(all(q)).toEqual(want);
    expect(await today(q)).toEqual(want);
  });
});
