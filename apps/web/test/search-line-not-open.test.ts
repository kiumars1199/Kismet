// Kalshi opens a game's spreads and totals a day or so before it. Until then "knicks -3.5" on Today said "no open bet and no open market" with the Knicks'
// next game open, and "cavaliers by 10" found nothing in All bets either (Dec 29, against that day's real bets).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { indexFromFile, indexFromKalshi, searchKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const state = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows: state.rows, fetchedAt: SCAN }) }));

const { kalshiListBody } = await import("@/lib/data/respond");
const { _resetKalshiHome } = await import("@/lib/data/kalshi-home");
const { getStore } = await import("@/lib/data/store");
const { freeView } = await import("@/lib/data/gate");
const { defaultState } = await import("@/lib/filters/state");
const { withoutNumber } = await import("@/lib/check/without-number");

const row = (ticker: string, title: string, label: string, ask: number, topic = "sports.nba"): Tuple => [ticker, title, label, topic, ticker.split("-")[0], ask - 1, ask, ask, 1000, SCAN + 36000] as unknown as Tuple;
const NYK = row("KXNBAGAME-26DEC22NYKUTA-NYK", "New York vs Utah", "New York", 70);
const SPREAD = row("KXNBASPREAD-26DEC22NYKUTA-NYK4", "New York vs Utah: Spread", "New York wins by over 3.5 points", 55);
const BTC = row("KXBTCD-26DEC2217-T47000", "Bitcoin price today at 5pm EST?", "$47,000 or above", 80, "crypto.bitcoin");
beforeEach(() => { state.rows = [NYK, BTC]; _resetKalshiHome(); });

const today = async (q: string, tier: "pro" | "free" = "pro") => {
  const s = await getStore();
  return (await kalshiListBody(tier === "free" ? freeView(s) : s, { ...defaultState(), view: "flags", strict_tier: true, venue: "kalshi", q }, tier, "s"))!;
};
const tickers = (b: Awaited<ReturnType<typeof today>>) => b.rows.map((r) => r.market.kalshi_ticker);

describe("a line nobody has opened yet", () => {
  it.each(["pro", "free"] as const)("Today, %s: the team's game, and it says so", async (tier) => {
    for (const q of ["knicks -3.5", "knicks by 10", "knicks over 230"]) {
      const b = await today(q, tier);
      expect(tickers(b), q).toEqual([NYK[0]]);
      expect(b.search?.relaxed, q).toBe(`No bet in this list matches “${q}” right now. Showing “knicks” instead.`);
    }
    expect(tickers(await today("bitcoin 92000", tier))).toEqual([BTC[0]]);
  });

  it("with the spread open, that is the answer and nothing is said", async () => {
    state.rows = [NYK, SPREAD];
    _resetKalshiHome();
    const b = await today("knicks -3.5");
    expect(tickers(b)).toEqual([SPREAD[0]]);
    expect(b.search?.relaxed).toBeUndefined();
  });

  it("the spread is open, only outside the payout range picked: it never says that no bet is open", async () => {
    state.rows = [NYK, SPREAD];
    _resetKalshiHome();
    const s = await getStore();
    const b = (await kalshiListBody(s, { ...defaultState(), view: "flags", strict_tier: true, venue: "kalshi", q: "knicks -3.5", pays_min: 1.1, pays_max: 1.5 }, "pro", "s"))!;
    expect(tickers(b)).toEqual([NYK[0]]);
    expect(b.search?.relaxed).toBe("No bet in this list matches “knicks -3.5” right now. Showing “knicks” instead.");
  });

  it("a team with no game still finds nothing", async () => {
    const b = await today("celtics -3.5");
    expect([b.total, b.search?.relaxed]).toEqual([0, undefined]);
  });

  it("All bets shows the game too", () => {
    const ix = indexFromFile({ meta: { fetched_at: SCAN }, rows: [NYK, BTC] } as never);
    for (const q of ["knicks -3.5", "knicks by 10", "knicks over 230"]) expect(searchKalshi(ix, { q, page: 1, page_size: 20 }, SCAN).rows.map((r) => r.ticker), q).toEqual([NYK[0]]);
    expect(searchKalshi(ix, { q: "celtics by 10", page: 1, page_size: 20 }, SCAN).total).toBe(0);
  });
});

it("what is left of a search without its number", () => {
  const out = (q: string) => withoutNumber(q, undefined, SCAN * 1000);
  expect(["knicks -3.5", "knicks +3½", "lakers o230.5", "lebron 25+ points", "bitcoin 92k", "s&p over 6,850"].map(out)).toEqual(["knicks", "knicks", "lakers", "lebron points", "bitcoin", "s&p"]);
  expect(["knicks", "game 7", "formula 1", "president 2028", "230", "-3.5", "49ers"].map(out)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
});
