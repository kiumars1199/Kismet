// Marc, Dec 24: the Parlay page could only add from its own list. Its search finds any open game's bets, grouped by game.
import { describe, expect, it } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";
import { otherSiteReason, sameGameReason } from "@/lib/parlay";
import type { KalshiIndexFile } from "@/lib/types";

const SCAN = 1795111601;
type Tuple = KalshiIndexFile["rows"][number];
const row = (ticker: string, title: string, sub: string, topic: string, bid: number, ask: number, start: number | null): Tuple =>
  [ticker, title, sub, topic, ticker.split("-")[0]!, bid, ask, ask, 5000, SCAN + 14 * 86_400, start] as Tuple;
const meta = { instance: "kismet", platform: "polymarket", scanned_at: SCAN, model_half_life_days: null, markets_scanned: 0, flags: 0, tiers: { best: 0, edge: 0 }, rule: "" } as never;
const base = buildStore({ markets: { meta, markets: [] }, flags: { meta, flags: [] }, model: {} as never, backtest: {} as never });
const ks = buildKalshiHomeStore({ fetchedAt: SCAN, rows: [
  row("KXUCLTOTAL-26DEC08ARSBAY-2", "Arsenal vs Bayern: Total Goals", "Over 2.5 goals", "sports.soccer", 80, 82, SCAN + 5 * 3600),
  row("KXUCLGAME-26DEC08ARSBAY-ARS", "Arsenal vs Bayern", "Arsenal", "sports.soccer", 55, 57, SCAN + 5 * 3600),
  row("KXUCLGAME-26DEC08ARSBAY-BAY", "Arsenal vs Bayern", "Bayern", "sports.soccer", 22, 24, SCAN + 5 * 3600),
  row("KXNBAGAME-26DEC10LALBOS-BOS", "Los Angeles L at Boston", "Boston", "sports.nba", 60, 62, SCAN + 3 * 86_400),
  row("KXNBAGAME-26DEC09SACDEN-DEN", "Sacramento at Denver", "Denver", "sports.nba", 70, 72, null),
  row("KXNEXTTEAMNBA-26SMITH-DEN", "Next team for Joe Smith", "Denver", "sports.nba", 40, 42, null).with(9, SCAN + 86_400) as Tuple,   // over before the game is
] } as never, base, undefined);
const titles = (q: string) => searchParlayBets(base, q, ks).map((b) => b.title);

describe("parlay search", () => {
  it("finds both teams of a game, who wins before the totals", () => {
    const t = titles("arsenal");
    expect(t.slice(0, 2).join("|")).toMatch(/Arsenal.*\|.*Bayern/);
    expect(t.some((x) => /3 or more goals/i.test(x))).toBe(true);
    expect(t.findIndex((x) => /goals/i.test(x))).toBeGreaterThan(1);
    expect(t.filter((x) => /^Not |not to win/i.test(x))).toEqual([]);
  });
  it("finds a game days away, which today's list leaves out", () => expect(titles("boston")).toHaveLength(1));
  it("a game with no known start says so, so the page prints no wrong day", () => expect(searchParlayBets(base, "denver", ks)[0]).toMatchObject({ undated: true }));
  it("looks on the parlay's own site first, and on the other one only when that has nothing", () => {
    expect(searchParlayBets(base, "arsenal", ks, "polymarket").every((b) => b.kalshi)).toBe(true);   // Polymarket is empty here
    expect(searchParlayBets(base, "arsenal", undefined)).toEqual([]);
  });
  it("a team's game comes before a signing that is over sooner (Dec 31)", () => {
    const t = titles("denver");
    expect(t[0]).toMatch(/Denver to beat|Denver to win/);
    expect(t.some((x) => /Smith/.test(x))).toBe(true);
  });
  it("nothing found is an empty list", () => expect(titles("zzzz")).toEqual([]));
});

it("one game's winner and total can't join each other, even when the page has lost the game's key", () => {
  const a = { market_id: "a", event_id: "kalshi:KXNBAGAME-26DEC09SACDEN", game: "k:nba|26DEC09SACDEN" }, b = { market_id: "b", event_id: "kalshi:KXNBATOTAL-26DEC09SACDEN" };
  expect(sameGameReason(a, [b])).toContain("one bet per game");
  expect(sameGameReason(a, [{ ...b, event_id: "kalshi:KXNBATOTAL-26DEC09LALBOS" }])).toBeNull();
});

it("a parlay stays on one site", () => {
  expect(otherSiteReason(true, [{ market_id: "123", kalshi_ticker: null }])).toContain("on Polymarket");
  expect(otherSiteReason(true, [{ market_id: "kalshi:X", kalshi_ticker: "X" }])).toBeNull();
  expect(otherSiteReason(false, [])).toBeNull();
});
