// Free gets the top 3 bets of each payout range. They were picked at the crawled price, then Kalshi's live price dropped any that had left the
// range: the likeliest sit on its edge (90% pays 1.10x), so a point of movement could empty it (Dec 25). Picked with spares now, kept at live prices.
import { afterEach, expect, it, vi } from "vitest";
import { indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const state = vi.hoisted(() => ({ rows: [] as unknown[], live: {} as Record<string, number> }));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows: state.rows, fetchedAt: SCAN }) }));
vi.mock("@/lib/data/kalshi-live", async (orig) => ({ ...(await orig<typeof import("@/lib/data/kalshi-live")>()), liveQuotesOn: () => true,
  liveQuotes: async (ts: string[]) => new Map(ts.filter((t) => state.live[t]).map((t) => [t, { yes: state.live[t]! / 100, no: 1.01 - state.live[t]! / 100, at: SCAN }])) }));

const { kalshiListBody } = await import("@/lib/data/respond");
const { _resetKalshiHome } = await import("@/lib/data/kalshi-home");
const { getStore } = await import("@/lib/data/store");
const { freeView } = await import("@/lib/data/gate");
const { defaultState } = await import("@/lib/filters/state");
const { rangePays } = await import("@/lib/betFigures");

const T = (id: string) => `KXNBAGAME-26DEC22${id}-A`;
const game = (id: string, ask: number, hours = 10): Tuple => [T(id), `${id} to win`, id, "sports.nba", "KXNBAGAME", ask - 1, ask, ask, 1000, SCAN + hours * 3600] as unknown as Tuple;
const free = async (rows: Tuple[], more = {}) => {
  state.rows = rows;
  _resetKalshiHome();
  const body = (await kalshiListBody(freeView(await getStore()), { ...defaultState(), view: "flags", strict_tier: true, venue: "kalshi", page_size: 50, sort: { key: "win_prob", dir: "desc" }, ...more }, "free", "u:1"))!;
  return body.rows.map((r) => ({ id: r.market.kalshi_ticker!, ask: r.side.ask, pays: rangePays(r.market as never, r.side as never)! }));
};
const names = ["AAA", "BBB", "CCC", "DDD", "EEE", "FFF", "GGG", "HHH", "JJJ", "KKK", "LLL", "MMM"];
const many = () => names.map((n, i) => game(n, 90 - i));   // 90% down to 79%: all pay 1.1-1.5x
afterEach(() => { state.rows = []; state.live = {}; });

it("live prices push the top 3 out of their range: the next 3 take their places", async () => {
  const range = { pays_min: 1.1, pays_max: 1.5 };
  expect((await free(many(), range)).map((r) => r.id)).toEqual(["AAA", "BBB", "CCC"].map(T));
  state.live = Object.fromEntries(["AAA", "BBB", "CCC"].map((n) => [T(n), 96]));
  expect((await free(many(), range)).map((r) => r.id)).toEqual(["DDD", "EEE", "FFF"].map(T));
});

it("Free never gets more than 3 bets of a range, nor one market twice, whatever the live prices do", async () => {
  const mix = [...many(), ...names.map((n, i) => game(`${n}2`, 62 - i)), ...names.map((n, i) => game(`${n}3`, 30 - i))];
  for (const live of [{}, Object.fromEntries(mix.map((t) => [t[0], 80])), Object.fromEntries(mix.map((t, i) => [t[0], 20 + ((i * 7) % 70)]))]) {
    state.live = live as Record<string, number>;
    const out = await free(mix);
    expect(out.length).toBeLessThanOrEqual(9);
    expect(new Set(out.map((r) => r.id)).size).toBe(out.length);
    for (const [lo, hi] of [[1.1, 1.5], [1.5, 3], [3, Infinity]] as const) expect(out.filter((r) => r.pays >= lo && r.pays < hi).length).toBeLessThanOrEqual(3);
  }
});
