// K2: the detail of one Kalshi bet: price = Kalshi's ask exactly, payout after Kalshi's fee, the fee line, the age of a crawled price, and the switch-off 404.
import { afterEach, describe, expect, it, vi } from "vitest";
import { _setKalshiFetch } from "@/lib/data/kalshi-live";
import { kalshiDetailFigures } from "@/lib/kalshiChance";

vi.mock("@/lib/auth/server", () => ({ getMe: async () => ({ user: { id: "u1", email: "u@x.test" }, tier: "premium", beta: false }) }));

const SCAN = 1795111601;
const TICKER = "KXNFLGAME-26DEC00-X";

describe("Kalshi bet detail", () => {
  afterEach(() => { vi.unstubAllEnvs(); _setKalshiFetch(null); });
  const setup = async () => {
    vi.resetModules();
    vi.stubEnv("DATA_CLOCK", "scan");
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    const { getStore } = await import("@/lib/data/store");
    const store = await getStore();
    const kd = await import("@/lib/data/kalshi-detail");
    const live = await import("@/lib/data/kalshi-live");
    return { store, kd, live };
  };
  const quote = (yes: string, no: string) => (async () => new Response(JSON.stringify({ markets: [{ ticker: TICKER, yes_ask_dollars: yes, no_ask_dollars: no }] }), { status: 200 })) as unknown as typeof fetch;

  it("live quote: price, payout and fee come from Kalshi's ask exactly", async () => {
    const { store, kd, live } = await setup();
    live._setKalshiFetch(quote("0.8200", "0.1900"));
    const m = await kd.kalshiDetail(store, `kalshi:${TICKER}`);
    expect(m).not.toBeNull();
    const nowS = m!.sides[0]!.xvenue!.at;
    const yes = kalshiDetailFigures(m!, m!.sides[0]!, nowS);
    expect(yes.price).toBe("82%");
    expect(yes.pays).toBe("1.20x");
    expect(yes.fee).toMatch(/^Kalshi fee: (about \d+|under 1)¢ a contract, already in the payout above\.$/);
    expect(yes.age).toBeNull();
    const no = kalshiDetailFigures(m!, m!.sides[1]!, nowS);
    expect(no.price).toBe("19%");
    expect(no.pays).toBe("4.98x");
  });

  it("little on sale: the page says how much there is at this price, for the side it is about; plenty, or no answer, says nothing", async () => {
    const { store, kd, live } = await setup();
    const { kalshiThinLine } = await import("@/lib/kalshiHome");
    const sized = (sizes: object) => (async () => new Response(JSON.stringify({ markets: [{ ticker: TICKER, yes_ask_dollars: "0.8200", no_ask_dollars: "0.1900", ...sizes }] }), { status: 200 })) as unknown as typeof fetch;
    const lines = async (sizes: object) => {
      live._setKalshiFetch(sized(sizes));
      const m = (await kd.kalshiDetail(store, `kalshi:${TICKER}`))!;
      return m.sides.map((x) => kalshiThinLine(x, 10));
    };
    // Yes: 5 contracts x $0.83 = about $4. No fills against the Yes bids: 200 of them is plenty.
    expect(await lines({ yes_ask_size_fp: "5.00", yes_bid_size_fp: "200.00" })).toEqual([
      "Only about $4 of this bet is on sale at this price right now. The rest may cost more and pay less.", null]);
    expect(await lines({ yes_ask_size_fp: "900.00", yes_bid_size_fp: "2.00" })).toEqual([
      null, "Less than $1 of this bet is on sale at this price right now. The rest may cost more and pay less."]);
    expect(await lines({})).toEqual([null, null]);
    expect(await lines({ yes_ask_size_fp: "", yes_bid_size_fp: null })).toEqual([null, null]);
  });

  it("sub-cent ask: one decimal, payout from the exact value", async () => {
    const { store, kd, live } = await setup();
    live._setKalshiFetch(quote("0.5250", "0.4800"));
    const m = (await kd.kalshiDetail(store, `kalshi:${TICKER}`))!;
    const f = kalshiDetailFigures(m, m.sides[0]!, m.sides[0]!.xvenue!.at);
    expect(f.price).toBe("52.5%");
    expect(f.pays).toBe("1.84x");
    expect(f.chance).toBe("Kalshi price: 52.5%");   // no sportsbook line matched: Kalshi's own price
  });

  it("quote failure: the crawled price stays and says how old it is", async () => {
    const { store, kd, live } = await setup();
    live._setKalshiFetch((async () => new Response("no", { status: 500 })) as unknown as typeof fetch);
    const m = (await kd.kalshiDetail(store, `kalshi:${TICKER}`))!;
    const s = m.sides[0]!;
    expect(kalshiDetailFigures(m, s, s.xvenue!.at + 60).age).toBeNull();
    expect(kalshiDetailFigures(m, s, s.xvenue!.at + 12 * 60).age).toBe("Kalshi price 12 min old");
  });

  it("quote failure after a good look: the price read then stays, not the older crawled one (Jan 1)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { store, kd, live } = await setup();
    const id = `kalshi:${TICKER}`;
    live._setKalshiFetch(quote("0.5250", "0.4800"));
    const real = Date.now();
    const first = (await kd.kalshiDetail(store, id))!.sides[0]!;
    vi.spyOn(Date, "now").mockImplementation(() => real + 60_000);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 429 })));
    const then = (await kd.kalshiDetail(store, id, async () => false))!.sides[0]!;
    expect(first.ask).toBe(0.525);
    expect([then.ask, then.xvenue!.at]).toEqual([0.525, first.xvenue!.at]);
    vi.unstubAllGlobals();
    vi.mocked(Date.now).mockRestore();
  });

  it("a matched bet reads 'Sharp sportsbooks: N%'", async () => {
    const { store, kd, live } = await setup();
    live._setKalshiFetch(quote("0.8200", "0.1900"));
    const m = (await kd.kalshiDetail(store, `kalshi:${TICKER}`))!;
    const side = { ...m.sides[0]!, fair: { prob: 0.64, source: "sharp" as const, books: 5, at: SCAN } };
    expect(kalshiDetailFigures(m, side, SCAN).chance).toMatch(/^Sharp sportsbooks: 64%/);
    expect(kalshiDetailFigures(m, side, SCAN).sharp).toBe(true);
  });

  it("switch off, a Polymarket id or an unknown ticker: no detail (the page is a 404)", async () => {
    const { store, kd } = await setup();
    expect(await kd.kalshiDetail(store, "kalshi:NOPE-1")).toBeNull();
    expect(await kd.kalshiDetail(store, "0xabc")).toBeNull();
    vi.stubEnv("KALSHI_DATA_PERMISSION", "false");
    expect(await kd.kalshiDetail(store, `kalshi:${TICKER}`)).toBeNull();
  });
  it("a side nobody is selling shows no price, no payout and no bet button (audit, Dec 12: it showed 0.00x and 100%)", async () => {
    const { store, kd, live } = await setup();
    live._setKalshiFetch(quote("0.0300", ""));
    const m = (await kd.kalshiDetail(store, `kalshi:${TICKER}`))!;
    const f = kalshiDetailFigures(m, m.sides[1]!, m.sides[0]!.xvenue!.at);
    expect(f).toMatchObject({ price: "—", pays: "—", priced: false, fee: null });
    expect(f.chance).toBe("No price on Kalshi for this side right now.");
    expect(kalshiDetailFigures(m, m.sides[0]!, m.sides[0]!.xvenue!.at).priced).toBe(true);
  });

  it("a server that has not built the list answers from the bet's own event, exactly as the full build would, and builds nothing else", async () => {
    const { store } = await setup();
    const kh = await import("@/lib/data/kalshi-home");
    const { getKalshiIndex } = await import("@/lib/data/store");
    const { freeView } = await import("@/lib/data/gate");
    const ids = (await getKalshiIndex())!.rows.map((r) => `kalshi:${r[0]}`);
    expect(ids.length).toBeGreaterThan(3);
    for (const st of [store, freeView(store)]) {
      kh._resetKalshiHome();
      const alone = [];
      for (const id of ids) alone.push((await kh.getKalshiBet(st, id))!.market);
      const full = (await kh.getKalshiHomeStore(st));
      expect(alone).toEqual(ids.map((id) => full?.byId.get(id)));
      expect(alone.some(Boolean)).toBe(true);
      expect((await kh.getKalshiBet(st, ids[0]!))!.market).toBe(full?.byId.get(ids[0]!));   // built: the list's own row
    }
  });
});
