// Direct Kalshi fair chances (output/kalshi_fair.json, engine/fair/attach.py write_kalshi): a Kalshi bet's own ticker carries the
// sharp-sportsbook chance for Yes and No; a started or stale side is dropped; the matched Polymarket side (fairByTicker) is the fallback.
import { describe, expect, it, vi } from "vitest";
import { directFair, fairByTicker, kalshiBetMarket } from "@/lib/data/kalshi-home";
import type { indexFromKalshi } from "@/lib/data/kalshi-index";
import { KalshiFair } from "@/lib/schemas";
import { kalshiChanceLine } from "@/lib/kalshiChance";
import type { KalshiFairFile, Market } from "@/lib/types";

vi.mock("@/lib/auth/server", () => ({ getMe: async () => ({ user: { id: "u1", email: "u@x.test" }, tier: "premium", beta: false }) }));

const NOW = 1795111601;
const TICKER = "KXNFLGAME-26DEC00-X";
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const row = (): Tuple => [TICKER, "Colts at Texans", "Houston", "sports.nfl", "KXNFLGAME", 82, 84, 83, 1000, NOW + 86_400] as Tuple;
const side = (prob: number, over: Partial<{ at: number; start: number }> = {}) => ({ prob, source: "sharp" as const, books: 4, at: NOW - 600, start: NOW + 7200, ...over });
const file = (rows: KalshiFairFile["rows"], max_age_s = 36 * 3600): KalshiFairFile => ({ generated_at: NOW - 300, max_age_s, rows });

describe("directFair", () => {
  it("yes is side 0 and no is side 1, and `start` is not passed on", () => {
    const [y, n] = directFair(file({ [TICKER]: { yes: side(0.7), no: side(0.3) } }), TICKER, NOW);
    expect(y).toEqual({ prob: 0.7, source: "sharp", books: 4, at: NOW - 600 });
    expect(n).toEqual({ prob: 0.3, source: "sharp", books: 4, at: NOW - 600 });
    expect(y).not.toHaveProperty("start");
  });
  it("a started game and a stale snapshot are dropped, side by side", () => {
    const f = file({ [TICKER]: { yes: side(0.7, { start: NOW }), no: side(0.3, { at: NOW - 40 * 3600 }) } });
    expect(directFair(f, TICKER, NOW)).toEqual([undefined, undefined]);
    expect(directFair(file({ [TICKER]: { yes: side(0.7, { start: NOW }), no: side(0.3) } }), TICKER, NOW)[1]?.prob).toBe(0.3);
  });
  it("no file or no row is no fair", () => {
    expect(directFair(undefined, TICKER, NOW)).toEqual([undefined, undefined]);
    expect(directFair(file({}), TICKER, NOW)).toEqual([undefined, undefined]);
  });
});

describe("kalshiBetMarket with a direct fair chance", () => {
  it("uses the direct hit for Yes and No, and the card reads the sportsbooks line", () => {
    const m = kalshiBetMarket(row(), new Map(), NOW, file({ [TICKER]: { yes: side(0.9), no: side(0.1) } }))!;
    expect(m.sides[0].fair?.prob).toBe(0.9);
    expect(m.sides[1].fair?.prob).toBe(0.1);
    expect(m.sides[0].fair).not.toHaveProperty("start");
    expect(m.sides[0].win_prob).toBe(0.9);
    const line = kalshiChanceLine(m as Pick<Market, "us" | "best">, m.sides[0]);
    expect(line).toMatch(/^Sharp sportsbooks: 90%/);
    expect(line).not.toMatch(/No sportsbook line/);
  });
  it("only one side matched: the other keeps Kalshi's price", () => {
    const m = kalshiBetMarket(row(), new Map(), NOW, file({ [TICKER]: { yes: side(0.9) } }))!;
    expect(m.sides[0].fair?.prob).toBe(0.9);
    expect(m.sides[1].fair).toBeUndefined();
    expect(kalshiChanceLine(m as Pick<Market, "us" | "best">, m.sides[1])).toMatch(/^Kalshi price:/);
  });
  it("a started game falls back to fairByTicker, which still works", () => {
    const pm = [{ sides: [{ side_index: 0, xvenue: { venue: "kalshi", ticker: TICKER, ask: 0.84, fee: 0.01, mult: 1.2, url: "https://kalshi.com/markets/kxnflgame", at: NOW }, fair: { prob: 0.8, source: "sharp", books: 3, at: NOW } }] }] as unknown as Pick<Market, "sides">[];
    const started = file({ [TICKER]: { yes: side(0.9, { start: NOW - 1 }) } });
    const m = kalshiBetMarket(row(), fairByTicker(pm), NOW, started)!;
    expect(m.sides[0].fair?.prob).toBe(0.8);
    expect(kalshiBetMarket(row(), fairByTicker(pm), NOW)!.sides[0].fair?.prob).toBe(0.8);   // no file at all
  });
  it("without any fair the side has none", () => {
    const m = kalshiBetMarket(row(), new Map(), NOW, file({}))!;
    expect(m.sides[0].fair).toBeUndefined();
  });
});

describe("kalshi_fair.json loading", () => {
  it("the schema keeps valid sides and drops malformed ones", () => {
    const f = KalshiFair.parse({ generated_at: NOW, max_age_s: 100, rows: { A: { yes: side(0.6), no: { prob: 2 } }, B: { yes: "x" }, C: {} } });
    expect(Object.keys(f.rows)).toEqual(["A"]);
    expect(f.rows.A!.yes?.prob).toBe(0.6);
    expect(f.rows.A!.no).toBeUndefined();
    expect(KalshiFair.safeParse({ rows: [] }).success).toBe(false);
  });
  it("a missing file is an empty map and does not throw", async () => {
    const { getKalshiFair } = await import("@/lib/data/store");
    const f = await getKalshiFair();
    expect(f.rows).toEqual({});
  });
});

describe("matched side's chance goes to the side the engine names (audit round 2, Dec 12)", () => {
  const near = (): Tuple => [TICKER, "A at B: Total Points", "Over 225.5 points", "sports.nba", "KXNBATOTAL", 49, 50, 50, 1000, NOW + 86_400] as Tuple;
  const hit = (ask: number, prob: number, side?: "yes" | "no") => ({ side_index: 0, xvenue: { venue: "kalshi", ticker: TICKER, ask, fee: 0.0175, mult: 1.9, url: "https://kalshi.com/markets/kxnbatotal", at: NOW, ...(side ? { side } : {}) }, fair: { prob, source: "sharp", books: 4, at: NOW } });
  it("a near 50/50 market after a 1-cent move keeps Yes and No straight", () => {
    // Kalshi now: Yes 50c, No 51c. The Over (Kalshi Yes) was matched at 51c, the Under (Kalshi No) at 50c: by price they look swapped.
    const pm = [{ sides: [hit(0.51, 0.53, "yes")] }, { sides: [hit(0.5, 0.47, "no")] }] as unknown as Pick<Market, "sides">[];
    const m = kalshiBetMarket(near(), fairByTicker(pm), NOW)!;
    expect(m.sides[0].fair?.prob).toBe(0.53);
    expect(m.sides[1].fair?.prob).toBe(0.47);
  });
  it("older output without the side still uses the nearer price", () => {
    const pm = [{ sides: [hit(0.5, 0.6)] }] as unknown as Pick<Market, "sides">[];
    expect(kalshiBetMarket(near(), fairByTicker(pm), NOW)!.sides[0].fair?.prob).toBe(0.6);
  });
});

describe("sub-cent Kalshi prices (audit, Dec 12)", () => {
  it("4.5 cents in the index is a 0.045 ask (Kalshi's 20.83x), and 95.3 bid is a 4.7 cent No ask", () => {
    const t = [TICKER, "Colts at Texans", "Houston", "sports.nfl", "KXNFLGAME", 95.3, 4.5, 4.5, 1000, NOW + 86_400] as Tuple;
    const m = kalshiBetMarket(t, new Map(), NOW)!;
    expect(m.sides[0]!.ask).toBe(0.045);
    expect(m.sides[1]!.ask).toBe(0.047);
  });
});
