// K1: the home "Most likely" list as Kalshi bets (lib/data/kalshi-home.ts, lib/data/kalshi-live.ts, kalshiListBody in respond.ts,
// /api/flags?ven=kalshi). The price is Kalshi's own BUY price (yes_ask / no_ask, exact), the payout is after Kalshi's fee (1 / (ask + 0.07 x ask x (1 - ask)), as Kalshi's app shows it),
// the chance is the sharp-sportsbook fair chance of a matched Polymarket side else Kalshi's price, and with KALSHI_DATA_PERMISSION off
// there is no Kalshi row anywhere.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MarketsResponse } from "@/lib/api";
import { indexFromFile, indexFromKalshi, searchKalshi } from "@/lib/data/kalshi-index";
import { liveCandidates, liveFigures } from "@/lib/live";
import { buildKalshiHomeStore, fairByTicker, kalshiBetMarket, withLiveAsks } from "@/lib/data/kalshi-home";
import { LIVE_TTL_MS, _setKalshiFetch, askDollars, liveQuotes } from "@/lib/data/kalshi-live";
import { isKalshiBet, kalshiAgeNote, kalshiFee, kalshiFeeLine, kalshiPays, kalshiPaysText, kalshiPct, kalshiStakePays } from "@/lib/kalshiHome";
import { betQuote } from "@/lib/betFigures";
import { isKalshiWinner } from "@/lib/kalshiGame";
import type { KalshiFile, Market } from "@/lib/types";
import { kalshiChanceLine } from "@/lib/kalshiChance";
import fixture from "./fixtures/kalshi.json";

vi.mock("@/lib/auth/server", () => ({ getMe: async () => ({ user: { id: "u1", email: "u@x.test" }, tier: "premium", beta: false }) }));

const SCAN = 1795111601;   // the Kalshi fixture's fetched_at: "now" under DATA_CLOCK=scan
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
// [ticker, title, subtitle, topic, series, yes_bid, yes_ask, last, volume, close_epoch]
const row = (over: Partial<Record<number, unknown>> = {}): Tuple =>
  Object.assign(["KXNFLGAME-26DEC00-X", "Colts at Texans", "Houston", "sports.nfl", "KXNFLGAME", 82, 84, 83, 1000, SCAN + 86_400], over) as Tuple;
const fair = (prob: number) => ({ prob, source: "sharp" as const, books: 5, at: SCAN });
const matched = (ticker: string, ask: number, prob: number): Pick<Market, "sides"> =>
  ({ sides: [{ side_index: 0, xvenue: { venue: "kalshi", ticker, ask, fee: 0.011, mult: 1.17, url: "https://kalshi.com/markets/kxnflgame", at: SCAN }, fair: fair(prob) }] }) as unknown as Pick<Market, "sides">;

describe("Kalshi's buy price and the payout Kalshi shows", () => {
  it("the ask is yes_ask / no_ask: the *_dollars string when present (exact), else the integer cents; never last_price or bid", () => {
    expect(askDollars({ yes_ask_dollars: "0.5200", no_ask_dollars: "0.4800" }, "yes")).toBe(0.52);
    expect(askDollars({ yes_ask_dollars: "0.5250", no_ask_dollars: "0.4750" }, "yes")).toBe(0.525);   // sub-cent
    expect(askDollars({ yes_ask_dollars: "0.5250", no_ask_dollars: "0.4750" }, "no")).toBe(0.475);
    expect(askDollars({ yes_ask: 52, no_ask: 48 }, "yes")).toBe(0.52);                                  // the older integer cents
    expect(askDollars({ yes_ask: 52, no_ask: 48 }, "no")).toBe(0.48);
    expect(askDollars({ yes_ask_dollars: "0.5300", yes_ask: 52 }, "yes")).toBe(0.53);                    // dollars win
    expect(askDollars({ last_price_dollars: "0.5100", yes_bid_dollars: "0.5000", yes_ask_dollars: "" }, "yes")).toBeNull();   // no ask = no price
    expect(askDollars({ yes_ask_dollars: "0.0000", yes_ask: 0 }, "yes")).toBeNull();
    expect(askDollars({ no_ask_dollars: "1.0000" }, "no")).toBeNull();
  });
  it("the headline payout is after Kalshi's fee, as Kalshi's app shows it: 66c is 1.48x (not 1.52x)", () => {
    expect(kalshiPaysText(0.66)).toBe("1.48x");
    expect(kalshiFee(0.66)).toBeCloseTo(0.0157, 4);
    expect(kalshiPays(0.52)).toBeCloseTo(1 / (0.52 + 0.07 * 0.52 * 0.48), 9);
    expect(kalshiPaysText(0.52)).toBe("1.86x");
    expect(kalshiPaysText(0.1)).toBe("9.41x");
    expect(kalshiPays(null)).toBeNull();
    expect(kalshiPays(0)).toBeNull();
    expect(kalshiPays(1)).toBeNull();
  });
  it("$10 at 91c pays $10.92 on Kalshi", () => {
    expect(kalshiStakePays(0.91, 10)).toBe("$10.92");
  });
  it("the price is a whole percent when the ask is whole cents, one decimal when Kalshi quotes sub-cent", () => {
    expect(kalshiPct(0.52)).toBe("52%");
    expect(kalshiPct(0.07)).toBe("7%");
    expect(kalshiPct(0.525)).toBe("52.5%");
    expect(kalshiPct(0.005)).toBe("0.5%");
  });
  it("Kalshi's fee is the unrounded 0.07 x P x (1-P) per contract, and the Details line says it is already in the payout", () => {
    expect(kalshiFee(0.64)).toBeCloseTo(0.0161, 4);
    const m = kalshiBetMarket(row({ 5: 51, 6: 52 }), new Map(), SCAN)!;
    expect(kalshiFeeLine(m.sides[0]!)).toMatch(/^Kalshi fee: about \d+¢ a contract, already in the payout above\.$/);
    expect(betQuote(m, m.sides[0]!).pays).toBeCloseTo(kalshiPays(0.52)!, 9);   // every list read of the payout is the after-fee one
  });
});

// Dec 26: Kalshi charges no fee on 14 series ("BTC price range EOY") and half on one; Kismet took the standard fee off all of them.
describe("a series with its own Kalshi fee", () => {
  const at = SCAN + 86_400;
  const file = (fee_mult?: Record<string, number>) => ({
    meta: { source: "Kalshi" as const, attribution: "", fetched_at: SCAN, n: 3, columns: [], ...(fee_mult ? { fee_mult } : {}) },
    rows: [
      ["KXBTCY-27JAN0100-B95000", "Bitcoin price on Jan 1, 2027?", "$90,000 to 99,999", "crypto.bitcoin", "KXBTCY", 48, 50, 49, 900, at],
      ["KXMLBEXTRAS-27APR01-X", "Extra innings?", "Yes", "sports.mlb", "KXMLBEXTRAS", 48, 50, 49, 800, at],
      ["KXNFLGAME-26DEC00-X", "Colts at Texans", "Houston", "sports.nfl", "KXNFLGAME", 48, 50, 49, 700, at],
    ] as Tuple[],
  });
  const base = { markets: [], meta: { rule: {} }, model: {}, backtest: {} } as unknown as Parameters<typeof buildKalshiHomeStore>[1];
  const build = (f: ReturnType<typeof file>) => buildKalshiHomeStore(indexFromFile(f), base);
  const [free, half, standard] = ["kalshi:KXBTCY-27JAN0100-B95000", "kalshi:KXMLBEXTRAS-27APR01-X", "kalshi:KXNFLGAME-26DEC00-X"];

  beforeEach(() => { vi.stubEnv("KALSHI_DATA_PERMISSION", "true"); });
  afterEach(() => { vi.unstubAllEnvs(); });
  it("no fee: 50% pays 2.00x and $10 pays $20.00; half the fee: 1.97x; the standard fee: 1.93x", () => {
    const ks = build(file({ KXBTCY: 0, KXMLBEXTRAS: 0.5 }));
    const pays = (id: string) => { const m = ks.byId.get(id)!; return kalshiPaysText(m.sides[0]!.ask, m.fee_mult); };
    expect(pays(free!)).toBe("2.00x");
    expect(pays(half!)).toBe("1.97x");
    expect(pays(standard!)).toBe("1.93x");
    const m = ks.byId.get(free!)!;
    expect(kalshiStakePays(m.sides[0]!.ask, 10, m.fee_mult)).toBe("$20.00");
    expect(m.sides[0]!.fee).toBe(0);
    expect(betQuote(m, m.sides[0]!).pays).toBeCloseTo(2, 9);   // ranges, sort and parlays read this one
    expect(kalshiFeeLine(m.sides[0]!)).toBe("Kalshi fee: none on this bet.");
    expect(ks.byId.get(standard!)!.fee_mult).toBeUndefined();
  });
  it("Kalshi's live price keeps the bet's own fee", () => {
    const m = withLiveAsks(build(file({ KXBTCY: 0 })).byId.get(free!)!, 0.4, 0.62, SCAN);
    expect(m.sides[0]!.fee).toBe(0);
    expect(m.sides[0]!.xvenue!.mult).toBe(2.5);
  });
  it("the search rows and the Live lines carry it too", () => {
    const ix = indexFromFile(file({ KXBTCY: 0 }));
    expect(searchKalshi(ix, { page: 1, page_size: 10 }, SCAN).rows.map((r) => r.fee_mult)).toEqual([0, undefined, undefined]);
    const started = Object.assign([...file().rows[2]!], { 10: SCAN - 60 }) as Tuple;
    expect(liveCandidates([started], SCAN, { KXNFLGAME: 0 })[0]!.fee_mult).toBe(0);
    expect(liveFigures(0.5, 0).pays).toBe("pays 2.00x");
    expect(liveFigures(0.5).pays).toBe("pays 1.93x");
  });
  it("a fee Kalshi sets for one bet wins over its series', in the list, the search rows and the Live lines", () => {
    const own = { KXBTCY: 0, "KXBTCY-27JAN0100-B95000": 1, "KXNFLGAME-26DEC00-X": 0.5 };
    const ks = build(file(own));
    const pays = (id: string) => { const m = ks.byId.get(id)!; return kalshiPaysText(m.sides[0]!.ask, m.fee_mult); };
    expect(pays(free!)).toBe("1.93x");
    expect(pays(standard!)).toBe("1.97x");
    expect(searchKalshi(indexFromFile(file(own)), { page: 1, page_size: 10 }, SCAN).rows.map((r) => r.fee_mult)).toEqual([1, undefined, 0.5]);
    const started = Object.assign([...file().rows[2]!], { 10: SCAN - 60 }) as Tuple;
    expect(liveCandidates([started], SCAN, own)[0]!.fee_mult).toBe(0.5);
  });
  it("a file from before the list existed: the standard fee everywhere", () => {
    const ks = build(file());
    for (const id of [free!, half!, standard!]) expect(ks.byId.get(id)!.sides[0]!.fee, id).toBeCloseTo(0.0175, 9);
  });
});

describe("kalshiBetMarket", () => {
  it("Yes is bought at the Yes ask, No at 1 - the Yes bid; side.fee is Kalshi's fee so every payout read is after the fee", () => {
    const m = kalshiBetMarket(row(), new Map(), SCAN)!;
    expect(isKalshiBet(m)).toBe(true);
    expect(m.id).toBe("kalshi:KXNFLGAME-26DEC00-X");
    expect(m.kalshi_ticker).toBe("KXNFLGAME-26DEC00-X");
    expect(m.url).toBe("https://kalshi.com/markets/kxnflgame/x/kxnflgame-26dec00");
    const [yes, no] = m.sides;
    expect(yes!.ask).toBe(0.84);
    expect(yes!.outcome).toBe("Houston");
    expect(yes!.fee).toBeCloseTo(0.07 * 0.84 * 0.16, 12);
    expect(no!.ask).toBeCloseTo(0.18, 9);   // 100 - 82, not the last trade (83) and not the Yes ask
    expect(no!.outcome).toBe("Not Houston");
    expect(yes!.xvenue?.fee).toBe(yes!.fee);
  });
  it("a market that is closed, or has no ask that pays at least 1.1x, is not a bet", () => {
    expect(kalshiBetMarket(row({ 9: SCAN - 1 }), new Map(), SCAN)).toBeNull();
    expect(kalshiBetMarket(row({ 9: null }), new Map(), SCAN)).toBeNull();
    expect(kalshiBetMarket(row({ 5: 2, 6: 98 }), new Map(), SCAN)).toBeNull();   // Yes at 98c and No at 98c: both pay about 1.02x
  });
  it("a side with no live ask is never the bet (a price of 1 pays nothing)", () => {
    const m = kalshiBetMarket(row({ 5: null }), new Map(), SCAN)!;
    expect(m.sides[1]!.ask).toBe(1);
    expect(m.sides[1]!.xvenue).toBeUndefined();
  });
  it("the chance is the matched Polymarket side's sharp-sportsbook fair chance, else Kalshi's own price", () => {
    const plain = kalshiBetMarket(row(), new Map(), SCAN)!;
    expect(kalshiChanceLine(plain, plain.sides[0]!)).toBe("Kalshi price: 84%");
    const hits = fairByTicker([matched("KXNFLGAME-26DEC00-X", 0.84, 0.64)]);
    const m = kalshiBetMarket(row(), hits, SCAN)!;
    expect(m.sides[0]!.fair?.prob).toBe(0.64);
    expect(m.sides[1]!.fair).toBeUndefined();   // the quote is nearer Yes (84c) than No (18c)
    expect(kalshiChanceLine(m, m.sides[0]!)).toBe("Sharp sportsbooks: 64%");
    expect(kalshiChanceLine(m, m.sides[1]!)).toBe("Kalshi price: 18%");
    const no = kalshiBetMarket(row(), fairByTicker([matched("KXNFLGAME-26DEC00-X", 0.18, 0.2)]), SCAN)!;
    expect(no.sides[1]!.fair?.prob).toBe(0.2);
    expect(no.sides[0]!.fair).toBeUndefined();
  });
  it("live asks replace the crawled ones, exactly (a sub-cent ask prints 52.5% and 1.84x)", () => {
    const m = kalshiBetMarket(row(), new Map(), SCAN)!;
    const live = withLiveAsks(m, 0.525, null, SCAN + 5);
    expect(live.sides[0]!.ask).toBe(0.525);
    expect(kalshiChanceLine(live, live.sides[0]!)).toBe("Kalshi price: 52.5%");
    expect(kalshiPaysText(live.sides[0]!.ask)).toBe("1.84x");
    expect(live.sides[0]!.xvenue?.at).toBe(SCAN + 5);
    // Kalshi answered with no No seller: the No side has no price (audit, Dec 12: the crawled price no longer existed on Kalshi)
    expect(kalshiPays(live.sides[1]!.ask)).toBeNull();
    expect(live.sides[1]!.xvenue).toBeUndefined();
    expect(kalshiAgeNote(live.sides[0]!, SCAN + 30)).toBeNull();                  // seconds old: no note
    expect(kalshiAgeNote(m.sides[0]!, SCAN + 12 * 60)).toBe("Kalshi price 12 min old");   // the crawled price says how old it is
  });
});

describe("audit fixes (Dec 12): a Kalshi card's chance is the number its filters read", () => {
  it("chance filters, facets and sorts read Kalshi's price alone, as the card prints it (49% is not 50%+)", async () => {
    const { chanceP } = await import("@/lib/ice-home");
    const m = kalshiBetMarket(row({ 5: 47, 6: 49 }), new Map(), SCAN)!;
    expect(kalshiChanceLine(m, m.sides[0]!)).toBe("Kalshi price: 49%");
    expect(chanceP(m, m.sides[0]!)).toBe(0.49);
    const priced = withLiveAsks(m, 0.49, null, SCAN + 5);
    expect(chanceP(priced, priced.sides[1]!)).toBe(0);   // no seller on that side: no chance to filter on
  });
  it("a sharp chance prints >99% / <1%, never 100% or 0%", async () => {
    const { kalshiChancePct } = await import("@/lib/kalshiHome");
    expect(kalshiChancePct({ ask: 0.97, fair: fair(0.996) })).toBe(">99%");
    expect(kalshiChancePct({ ask: 0.02, fair: fair(0.004) })).toBe("<1%");
    expect(kalshiChancePct({ ask: 0.5, fair: fair(0.64) })).toBe("64%");
  });
});

describe("live quotes: one batched call, 10 s cache, 3 s timeout, fall back to the crawl", () => {
  afterEach(() => _setKalshiFetch(null));
  const body = (...ms: Record<string, unknown>[]) => new Response(JSON.stringify({ markets: ms }), { status: 200 });
  const m1 = { ticker: "A-1", yes_ask_dollars: "0.5200", no_ask_dollars: "0.4800" };
  const m2 = { ticker: "B-1", yes_ask: 30, no_ask: 71 };

  it("fetches the batch once, with every ticker, and serves the next 10 s from memory", async () => {
    const f = vi.fn(async () => body(m1, m2));
    let t = 1_000_000;
    const now = () => t;
    const a = await liveQuotes(["A-1", "B-1", "A-1"], { fetch: f as unknown as typeof fetch, now });
    expect(f).toHaveBeenCalledTimes(1);
    expect(String((f.mock.calls[0] as unknown[])[0])).toMatch(/\/markets\?tickers=A-1%2CB-1/);
    expect(a.get("A-1")).toMatchObject({ yes: 0.52, no: 0.48 });
    expect(a.get("B-1")).toMatchObject({ yes: 0.3, no: 0.71 });
    t += LIVE_TTL_MS - 1;
    await liveQuotes(["A-1"], { fetch: f as unknown as typeof fetch, now });
    expect(f).toHaveBeenCalledTimes(1);   // still fresh
    t += 2;
    await liveQuotes(["A-1"], { fetch: f as unknown as typeof fetch, now });
    expect(f).toHaveBeenCalledTimes(2);   // 10 s later: asked again
  });
  it("two requests for the same batch share one call in flight", async () => {
    let n = 0;
    const f = vi.fn(async () => { n++; await new Promise((r) => setTimeout(r, 20)); return body({ ...m1, ticker: "C-1" }); });
    const [a, b] = await Promise.all([liveQuotes(["C-1"], { fetch: f as unknown as typeof fetch }), liveQuotes(["C-1"], { fetch: f as unknown as typeof fetch })]);
    expect(n).toBe(1);
    expect(a.get("C-1")?.yes).toBe(0.52);
    expect(b.get("C-1")?.yes).toBe(0.52);
  });
  it("a failure, a bad status, or a refused rate limit returns nothing (the crawled price stays)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await liveQuotes(["D-1"], { fetch: (async () => { throw new Error("timeout"); }) as unknown as typeof fetch })).size).toBe(0);
    expect((await liveQuotes(["E-1"], { fetch: (async () => new Response("no", { status: 503 })) as unknown as typeof fetch })).size).toBe(0);
    const f = vi.fn(async () => body({ ...m1, ticker: "F-1" }));
    expect((await liveQuotes(["F-1"], { fetch: f as unknown as typeof fetch, allow: async () => false })).size).toBe(0);
    expect(f).not.toHaveBeenCalled();
  });
  it("no answer: the price this server read last is used when it is newer than the caller's own, with the time it was read (Jan 1)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let t = 1_000_000_000;
    const now = () => t, no = (async () => new Response("no", { status: 429 })) as unknown as typeof fetch;
    const ok = (async () => body({ ...m1, ticker: "G-1" }, { ...m1, ticker: "H-1", no_ask_dollars: undefined, no_ask: 0 })) as unknown as typeof fetch;
    await liveQuotes(["G-1", "H-1"], { fetch: ok, now });
    t += 60_000;
    const q = await liveQuotes(["G-1", "H-1"], { fetch: no, now, since: 999_000 });
    expect([...q.keys()]).toEqual(["G-1"]);   // H-1 had no seller on one side then; it may have one now
    expect(q.get("G-1")).toMatchObject({ at: 1_000_000 });
    expect((await liveQuotes(["G-1"], { fetch: no, now, since: 1_000_030 })).size).toBe(0);   // the caller's own price is newer
    expect((await liveQuotes(["G-1"], { fetch: no, now })).size).toBe(0);   // Live: right now or not at all
  });
});

describe("the Kalshi bets list", () => {
  afterEach(() => { vi.unstubAllEnvs(); _setKalshiFetch(null); });
  const load = async () => {
    vi.resetModules();
    vi.stubEnv("DATA_CLOCK", "scan");
    return import("@/app/api/flags/route");
  };
  const get = async (GET: (r: Request) => Promise<Response>, qs: string) => {
    const res = await GET(new Request(`http://test/api/flags?${qs}`));
    return { status: res.status, body: (await res.json()) as MarketsResponse };
  };

  it("builds the store from the fixture's crawl", async () => {
    const { getStore } = await import("@/lib/data/store");
    const ks = buildKalshiHomeStore(indexFromKalshi(fixture as unknown as KalshiFile), await getStore());
    expect(ks.markets.length).toBeGreaterThan(10);
    expect(ks.markets.every(isKalshiBet)).toBe(true);
    expect(ks.meta.platform).toBe("kalshi");
    expect(ks.meta.scanned_at).toBe(SCAN);
  });

  it("switch off: ven=kalshi is the Polymarket list (no Kalshi row, no Kalshi wording)", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "false");
    const { GET } = await load();
    const { status, body } = await get(GET, "ven=kalshi&x0=1.1&x1=1.5&s=win_prob.desc&bt=1");
    expect(status).toBe(200);
    expect(body.rows.length).toBeGreaterThan(0);
    expect(body.rows.some((r) => isKalshiBet(r.market))).toBe(false);
    expect(JSON.stringify(body)).not.toMatch(/kalshi:|Kalshi price|Bet on Kalshi/);
  });

  it("switch on: ven=kalshi lists Kalshi bets in the range, highest chance first, payout after the fee", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    const { GET } = await load();
    const { status, body } = await get(GET, "ven=kalshi&x0=1.1&x1=1.5&s=win_prob.desc&bt=1&ps=50");
    expect(status).toBe(200);
    expect(body.honest).toBe(true);
    expect(body.rows.length).toBeGreaterThan(2);
    expect(body.rows.every((r) => isKalshiBet(r.market))).toBe(true);
    // sports first (owner, Dec 5; test/sports-first.test.ts), highest chance first inside the sports and inside the rest
    const sports = body.rows.filter((r) => r.market.category === "sports");
    expect(body.rows.slice(0, sports.length)).toEqual(sports);
    // who wins a game before its spreads, totals and players (Dec 29; test/today-winners-first.test.ts)
    const wins = sports.filter((r) => isKalshiWinner(r.market, r.side));
    expect(sports.slice(0, wins.length)).toEqual(wins);
    for (const block of [wins, sports.slice(wins.length), body.rows.slice(sports.length)]) {
      const chances = block.map((r) => r.side.fair?.prob ?? r.side.ask);
      expect(chances).toEqual([...chances].sort((a, b) => b - a));
    }
    for (const r of body.rows) {
      const pays = kalshiPays(r.side.ask)!;
      expect(pays).toBeGreaterThanOrEqual(1.1);
      expect(pays).toBeLessThan(1.5);
      expect(r.side.fee).toBeCloseTo(kalshiFee(r.side.ask), 12);
      expect(r.market.url).toMatch(/^https:\/\/kalshi\.com\/markets\/\S+$/);
    }
  });

  it("switch on: Sport or topic and Date narrow the Kalshi rows", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    const { GET } = await load();
    const all = await get(GET, "ven=kalshi&x0=1.1&s=win_prob.desc&bt=1&ps=50");
    const nfl = await get(GET, "ven=kalshi&x0=1.1&s=win_prob.desc&bt=1&ps=50&t=sports.nfl");
    expect(nfl.body.total).toBeGreaterThan(0);
    expect(nfl.body.total).toBeLessThan(all.body.total);
    expect(nfl.body.rows.every((r) => isKalshiBet(r.market) && r.market.tags.includes("nfl"))).toBe(true);
    const soon = await get(GET, "ven=kalshi&x0=1.1&s=win_prob.desc&bt=1&ps=50&cw=24");
    expect(soon.body.total).toBeLessThan(all.body.total);
  });

  it("switch on: venue=polymarket is the existing Polymarket list, untouched", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    const { GET } = await load();
    const { body } = await get(GET, "ven=polymarket&x0=1.1&x1=1.5&s=win_prob.desc&bt=1");
    expect(body.rows.length).toBeGreaterThan(0);
    expect(body.rows.some((r) => isKalshiBet(r.market))).toBe(false);
  });

  it("Free gets Kalshi's live price too: exact, not banded, from the live quote (no 15-minute delay)", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    vi.resetModules();
    vi.stubEnv("DATA_CLOCK", "scan");
    const live = await import("@/lib/data/kalshi-live");
    const f = vi.fn(async (u: string | URL | Request) => {
      const want = new URL(String(u)).searchParams.get("tickers")!.split(",");
      return new Response(JSON.stringify({ markets: want.map((ticker) => ({ ticker, yes_ask_dollars: "0.8250", no_ask_dollars: "0.1750" })) }), { status: 200 });
    });
    live._setKalshiFetch(f as unknown as typeof fetch);
    const { kalshiListBody } = await import("@/lib/data/respond");
    const { getStore } = await import("@/lib/data/store");
    const state = (await import("@/lib/filters/state")).defaultState();
    const body = (await kalshiListBody(await getStore(), { ...state, view: "flags", strict_tier: true, pays_min: 1.1, pays_max: 1.5, sort: { key: "win_prob", dir: "desc" }, venue: "kalshi" }, "free", "k"))!;
    expect(f).toHaveBeenCalledTimes(1);   // one batched call for the page
    expect(body.free_daily).toBeGreaterThan(0);   // Free keeps its sample of top bets per range ...
    expect(body.rows.length).toBeGreaterThan(0);
    for (const r of body.rows) {          // ... but every number it sees is Kalshi's live one
      expect(r.side.ranges).toBeUndefined();
      expect(r.side.xvenue?.at).toBeGreaterThan(SCAN);
      expect([0.825, 0.175]).toContain(r.side.ask);
    }
  });

  it("a bet whose live price moves it out of its range is not shown there (Dec 10: a 1.09x bet among bets paying 1.1x and up)", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    vi.resetModules();
    vi.stubEnv("DATA_CLOCK", "scan");
    const live = await import("@/lib/data/kalshi-live");
    const { kalshiListBody } = await import("@/lib/data/respond");
    const { getStore } = await import("@/lib/data/store");
    const state = (await import("@/lib/filters/state")).defaultState();
    const q = { ...state, view: "flags" as const, strict_tier: true, pays_min: 1.1, pays_max: 1.5, sort: { key: "win_prob" as const, dir: "desc" as const }, venue: "kalshi" as const, page_size: 50 };
    live._setKalshiFetch(null);
    const crawled = (await kalshiListBody(await getStore(), q, "premium", "k"))!;
    expect(crawled.rows.length).toBeGreaterThan(1);
    const moved = crawled.rows[0]!.market.kalshi_ticker!;
    // the first bet's price jumps to 95¢ (pays under 1.1x after the fee); every other bet keeps its crawled price
    live._setKalshiFetch((async (u: string | URL | Request) => {
      const want = new URL(String(u)).searchParams.get("tickers")!.split(",");
      return new Response(JSON.stringify({ markets: want.filter((t) => t === moved).map((ticker) => ({ ticker, yes_ask_dollars: "0.9500", no_ask_dollars: "0.9500" })) }), { status: 200 });
    }) as unknown as typeof fetch);
    const body = (await kalshiListBody(await getStore(), q, "premium", "k"))!;
    expect(body.rows.map((r) => r.market.kalshi_ticker)).not.toContain(moved);
    expect(body.rows.length).toBe(crawled.rows.length - 1);
    for (const r of body.rows) {
      const pays = betQuote(r.market, r.side).pays!;
      expect(pays).toBeGreaterThanOrEqual(1.1);
      expect(pays).toBeLessThan(1.5);
    }
    live._setKalshiFetch(null);
  });
  it("live prices re-sort the page and re-check the chance filter (audit, Dec 12)", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    vi.resetModules();
    vi.stubEnv("DATA_CLOCK", "scan");
    const live = await import("@/lib/data/kalshi-live");
    const { kalshiListBody } = await import("@/lib/data/respond");
    const { getStore } = await import("@/lib/data/store");
    const state = (await import("@/lib/filters/state")).defaultState();
    const q = { ...state, view: "flags" as const, strict_tier: true, pays_min: 1.1, sort: { key: "win_prob" as const, dir: "desc" as const }, venue: "kalshi" as const, page_size: 50, win_prob_max: 0.85 };
    live._setKalshiFetch(null);
    const crawled = (await kalshiListBody(await getStore(), q, "premium", "k"))!;
    expect(crawled.rows.length).toBeGreaterThan(2);
    const last = crawled.rows[crawled.rows.length - 1]!.market.kalshi_ticker!;
    const first = crawled.rows[0]!.market.kalshi_ticker!;
    // the last bet gets cheaper (its shown chance drops); the first jumps above the 85% cap
    live._setKalshiFetch((async (u: string | URL | Request) => {
      const want = new URL(String(u)).searchParams.get("tickers")!.split(",");
      const ms = want.flatMap((ticker) => ticker === first ? [{ ticker, yes_ask_dollars: "0.9000", no_ask_dollars: "0.9000" }] : ticker === last ? [{ ticker, yes_ask_dollars: "0.0300", no_ask_dollars: "0.0300" }] : []);
      return new Response(JSON.stringify({ markets: ms }), { status: 200 });
    }) as unknown as typeof fetch);
    const body = (await kalshiListBody(await getStore(), q, "premium", "k"))!;
    const tickers = body.rows.map((r) => r.market.kalshi_ticker);
    expect(tickers).not.toContain(first);
    const sports = body.rows.filter((r) => r.market.category === "sports");
    // who wins a game before its spreads, totals and players (Dec 29; test/today-winners-first.test.ts)
    const wins = sports.filter((r) => isKalshiWinner(r.market, r.side));
    expect(sports.slice(0, wins.length)).toEqual(wins);
    for (const block of [wins, sports.slice(wins.length), body.rows.slice(sports.length)]) {
      const chances = block.map((r) => r.side.fair?.prob ?? r.side.ask);
      expect(chances).toEqual([...chances].sort((a, b) => b - a));
    }
    live._setKalshiFetch(null);
  });
  it("a fresh server answers a paid list from the shared cache without building the Kalshi bets (Marc, Dec 11: slow on refresh)", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    vi.stubEnv("DATA_CLOCK", "scan");
    vi.stubEnv("VERCEL", "1");
    // Vercel's data cache, as one map every "server" shares; it stores JSON, like the real one
    const shared = new Map<string, string>();
    vi.doMock("next/cache", () => ({
      unstable_cache: <T,>(fn: () => Promise<T>, parts: string[]) => async () => {
        const k = parts.join("|");
        if (!shared.has(k)) shared.set(k, JSON.stringify(await fn()));
        return JSON.parse(shared.get(k)!) as T;
      },
    }));
    const state = (await import("@/lib/filters/state")).defaultState();
    const q = { ...state, view: "flags" as const, strict_tier: true, pays_min: 1.1, pays_max: 1.5, sort: { key: "win_prob" as const, dir: "desc" as const }, venue: "kalshi" as const, page_size: 50 };
    const builds = vi.fn();
    vi.doMock("@/lib/data/kalshi-home", async (orig) => {
      const real = await orig<typeof import("@/lib/data/kalshi-home")>();
      return { ...real, getKalshiHomeStore: (...a: Parameters<typeof real.getKalshiHomeStore>) => (builds(), real.getKalshiHomeStore(...a)) };
    });
    const server = async () => {
      vi.resetModules();
      builds.mockClear();
      (await import("@/lib/data/kalshi-live"))._setKalshiFetch(null);
      const { kalshiListBody } = await import("@/lib/data/respond");
      const { getStore } = await import("@/lib/data/store");
      return { body: (await kalshiListBody(await getStore(), q, "premium", "k"))!, built: builds.mock.calls.length };
    };
    const first = await server();
    expect(first.body.rows.length).toBeGreaterThan(1);
    expect(first.built).toBe(1);                     // the first server builds the Kalshi bets
    expect(shared.size).toBe(1);
    const fresh = await server();
    expect(fresh.body).toEqual(first.body);          // the same list, scan time and counts ...
    expect(JSON.parse(JSON.stringify(first.body))).toEqual(first.body);   // (a list page survives the cache's JSON as it is)
    expect(fresh.built).toBe(0);                     // ... with nothing built on the fresh server
    vi.doUnmock("next/cache");
    vi.doUnmock("@/lib/data/kalshi-home");
  });
  it("a fresh server answers Free from the shared cache too, never with a paid page, and never with an old one (Dec 23)", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    vi.stubEnv("DATA_CLOCK", "scan");
    vi.stubEnv("VERCEL", "1");
    const shared = new Map<string, string>();
    vi.doMock("next/cache", () => ({
      unstable_cache: <T,>(fn: () => Promise<T>, parts: string[]) => async () => {
        const k = parts.join("|");
        if (!shared.has(k)) shared.set(k, JSON.stringify(await fn()));
        return JSON.parse(shared.get(k)!) as T;
      },
    }));
    const state = (await import("@/lib/filters/state")).defaultState();
    const q = { ...state, view: "flags" as const, strict_tier: true, sort: { key: "win_prob" as const, dir: "desc" as const }, venue: "kalshi" as const, page_size: 50 };
    const loads = vi.fn();
    const server = async (tier: "free" | "premium", more: Partial<typeof q> = {}, share = true) => {
      vi.resetModules();
      loads.mockClear();
      (await import("@/lib/data/kalshi-live"))._setKalshiFetch(null);
      const { kalshiListBody } = await import("@/lib/data/respond");
      const { getStore } = await import("@/lib/data/store");
      return (await kalshiListBody(async () => { loads(); return getStore(); }, { ...q, ...more }, tier, `u:${Math.random()}`, undefined, undefined, share))!;
    };
    const own = await server("free", {}, false);     // worked out here, no cache: what Free may see
    expect(shared.size).toBe(0);
    const paid = await server("premium");
    const free = await server("free");               // the paid page is in the cache by now
    expect(free).toEqual(own);
    expect(free.free_daily).toBeTruthy();
    expect(free.rows.length).toBeLessThan(paid.rows.length);
    expect(shared.size).toBe(2);
    expect(await server("free")).toEqual(own);       // another visitor, a fresh server: the same list ...
    expect(loads).not.toHaveBeenCalled();            // ... with no bet data loaded
    expect(await server("premium")).toEqual(paid);
    await server("free", { favorites_only: true, topics: ["nothing-here"] } as Partial<typeof q>);
    expect([...shared.keys()].filter((k) => k.endsWith("lane:free-spares-topics"))).toHaveLength(1);   // "Your topics" may fall back to other bets: its own page
    // Dec 26: the list was made ready, then a game on it started. It leaves the list (and the count), though nothing is loaded or built
    const first = Math.min(...paid.rows.map((r) => r.market.closes_at)), gone = paid.rows.filter((r) => r.market.closes_at === first).length;
    vi.stubEnv("DATA_CLOCK", "");
    const clock = vi.spyOn(Date, "now").mockReturnValue(first * 1000 + 1000);
    const asMade = new Map(shared);
    for (const [k, v] of shared) shared.set(k, v.replace(/"made":\d+/, `"made":${Date.now() - 60_000}`));
    const later = await server("premium");
    expect(loads).not.toHaveBeenCalled();
    expect(later.rows.map((r) => r.market.id)).toEqual(paid.rows.filter((r) => r.market.closes_at > first).map((r) => r.market.id));
    expect(later.total).toBe(paid.total - gone);
    expect((await server("free")).rows.every((r) => r.market.closes_at > first)).toBe(true);
    clock.mockRestore();
    vi.stubEnv("DATA_CLOCK", "scan");
    for (const [k, v] of asMade) shared.set(k, v);
    // a quiet night: the cache still holds the list, made too long ago to show
    for (const [k, v] of shared) shared.set(k, v.replace(/"made":\d+/, `"made":${Date.now() - 31 * 60_000}`));
    expect(await server("free")).toEqual(own);
    expect(loads).toHaveBeenCalled();
    vi.doUnmock("next/cache");
  });
  it("a new scan gets Today's lists ready: each range, Free and paid, opens on a fresh server with nothing loaded (Dec 23)", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    vi.stubEnv("DATA_CLOCK", "scan");
    vi.stubEnv("VERCEL", "1");
    const shared = new Map<string, string>();
    vi.doMock("next/cache", () => ({
      unstable_cache: <T,>(fn: () => Promise<T>, parts: string[]) => async () => {
        const k = parts.join("|");
        if (!shared.has(k)) shared.set(k, JSON.stringify(await fn()));
        return JSON.parse(shared.get(k)!) as T;
      },
    }));
    vi.resetModules();
    const { warmLists } = await import("@/lib/data/warm");
    expect(await warmLists(-1)).toBe(6);   // out of time after the home's own lists: no sport is started
    expect(shared.size).toBe(6);
    const ready = await warmLists();
    expect(ready).toBeGreaterThan(6);
    expect(shared.size).toBe(ready);
    vi.resetModules();
    const { kalshiListBody } = await import("@/lib/data/respond");
    const { homeParams, RANGES, sportChips } = await import("@/lib/ice-home");
    const { parse, serialize } = await import("@/lib/filters/url");
    const { BEST_BETS_VERDICTS } = await import("@/lib/filters/state");
    const loads = vi.fn(async () => { throw new Error("nothing should load"); });
    for (const tier of ["free", "pro", "premium"] as const) for (const r of RANGES) {
      const f = parse(homeParams(r));   // what app/signed-in/best/page.tsx asks for
      const body = (await kalshiListBody(loads, { ...f, view: "flags", venue: "kalshi", page: 1 }, tier, "u:someone"))!;
      expect(body.rows).toBeDefined();
      // Dec 26: the browser's own requests, for the tabs' counts and a tap on a sport chip, find them too. They carry its Best bets default (vd=).
      const chips = sportChips(body.facets);
      if (r === RANGES[0]) expect(chips.length).toBeGreaterThan(0);
      for (const patch of [{}, ...(r === RANGES[0] ? chips : []).map((c) => (c.cat ? { categories: [c.id] } : { topics: [c.id] }))]) for (const range of RANGES) {
        const asked = serialize({ ...f, ...patch, view: "flags", venue: "kalshi", verdicts: BEST_BETS_VERDICTS, pays_min: range.min, pays_max: "max" in range ? range.max : undefined } as typeof f);
        expect(asked.get("vd")).toBeTruthy();
        expect((await kalshiListBody(loads, parse(asked), tier, "u:someone"))!.rows).toBeDefined();
      }
    }
    expect(loads).not.toHaveBeenCalled();
    vi.doUnmock("next/cache");
  });
  it("a filter tap answered from the shared cache loads no bet data on a fresh server (Marc, Dec 11: 1.9 s data load on a tap)", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    vi.stubEnv("DATA_CLOCK", "scan");
    vi.stubEnv("VERCEL", "1");
    const shared = new Map<string, string>();
    vi.doMock("next/cache", () => ({
      unstable_cache: <T,>(fn: () => Promise<T>, parts: string[]) => async () => {
        const k = parts.join("|");
        if (!shared.has(k)) shared.set(k, JSON.stringify(await fn()));
        return JSON.parse(shared.get(k)!) as T;
      },
    }));
    const loads = vi.fn();
    vi.doMock("@/lib/data/store", async (orig) => {
      const real = await orig<typeof import("@/lib/data/store")>();
      return {
        ...real,
        getStore: () => (loads("store"), real.getStore()),
        getStoreFor: (...a: Parameters<typeof real.getStoreFor>) => (loads("store"), real.getStoreFor(...a)),
        getKalshiIndex: () => (loads("index"), real.getKalshiIndex()),
      };
    });
    const qs = "ven=kalshi&x0=1.1&x1=1.5&s=win_prob.desc&bt=1";
    const server = async () => {
      vi.resetModules();
      loads.mockClear();
      (await import("@/lib/data/kalshi-live"))._setKalshiFetch(null);
      const { GET } = await import("@/app/api/flags/route");
      const { kalshiHomeOn } = await import("@/lib/data/kalshi-home");
      const { getMe } = await import("@/lib/auth/server");
      const on = await kalshiHomeOn(await getMe());   // the page's "is Kalshi on" check
      return { ...(await get(GET, qs)), on, loads: loads.mock.calls.map((c) => c[0] as string) };
    };
    const first = await server();
    expect(first.status).toBe(200);
    expect(first.body.rows.length).toBeGreaterThan(1);
    expect(first.loads).toContain("store");          // the first server loads the data and builds the list
    const fresh = await server();
    expect(fresh.status).toBe(200);
    expect(fresh.body).toEqual(first.body);          // the same list ...
    expect(first.on && fresh.on).toBe(true);         // Kalshi is on for both
    expect(fresh.loads).toEqual([]);                 // ... with no bet data and no Kalshi index loaded on the fresh server
    vi.doUnmock("next/cache");
    vi.doUnmock("@/lib/data/store");
  });
  it("the shared page key tells sorts apart (audit, Dec 12: every sort shared one cached page)", async () => {
    const { sharedPageKey } = await import("@/lib/data/shared-page");
    const state = (await import("@/lib/filters/state")).defaultState();
    const a = sharedPageKey({ ...state, sort: { key: "win_prob", dir: "desc" } });
    const b = sharedPageKey({ ...state, sort: { key: "pays", dir: "desc" } });
    const c = sharedPageKey({ ...state, sort: { key: "win_prob", dir: "asc" } });
    expect(new Set([a, b, c]).size).toBe(3);
    expect(sharedPageKey({ ...state, sort: { key: "win_prob", dir: "desc" } })).toBe(a);   // and the same query gives the same key
  });

  it("a Free view never gets the paid Kalshi build, nor paid the Free one (audit, Dec 12)", async () => {
    vi.resetModules();
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    vi.stubEnv("DATA_CLOCK", "scan");
    const { getStore } = await import("@/lib/data/store");
    const { freeView } = await import("@/lib/data/gate");
    const { getKalshiHomeStore } = await import("@/lib/data/kalshi-home");
    const live = await getStore();
    const paid = (await getKalshiHomeStore(live))!;
    const free = (await getKalshiHomeStore(freeView(live)))!;
    expect(paid).toBeDefined();
    expect(free).not.toBe(paid);                      // the Free view's first request builds its own, it is not handed the paid build
    expect(await getKalshiHomeStore(live)).toBe(paid);
    expect(await getKalshiHomeStore(freeView(live))).toBe(free);
  });

  it("a Free view's Kalshi bets carry kalshi_fair.json's chance as a whole percent, never the exact one or the edge from it (paywall audit, Dec 12)", async () => {
    vi.resetModules();
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    vi.stubEnv("DATA_CLOCK", "scan");
    const T = "KXNBAGAME-26DEC04-X";   // in the Kalshi fixture: Boston Yes 72c
    const side = (prob: number) => ({ prob, source: "sharp" as const, books: 3, at: SCAN - 60, start: SCAN + 86_400 });
    const file = { generated_at: SCAN - 60, max_age_s: 36 * 3600, rows: { [T]: { yes: side(0.7437), no: side(0.2563) } } };
    vi.doMock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiFair: async () => file }));
    const { getStore } = await import("@/lib/data/store");
    const { freeView } = await import("@/lib/data/gate");
    const { getKalshiHomeStore } = await import("@/lib/data/kalshi-home");
    const live = await getStore();
    const paid = (await getKalshiHomeStore(live))!.byId.get(`kalshi:${T}`)!;
    expect(paid.sides[0].fair?.prob).toBe(0.7437);   // paid plans keep the file's chance
    const free = (await getKalshiHomeStore(freeView(live)))!.byId.get(`kalshi:${T}`)!;
    expect(free.sides.map((s) => s.fair?.prob)).toEqual([0.74, 0.26]);
    expect(free.sides.map((s) => s.win_prob)).toEqual([0.74, 0.26]);
    const json = JSON.stringify(free);
    expect(json).not.toContain("0.7437");
    expect(json).not.toContain("0.2563");
    expect(free.sides[0].edge).toBeCloseTo(0.74 - 0.72, 9);   // the gap between the two numbers the card shows, nothing finer
    vi.doUnmock("@/lib/data/store");
  });
});
