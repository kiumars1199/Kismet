// The landing's sample bets (Kalshi). Dec 22: the live page said "Today's bets most likely to win" over ONE bet: 32% to win, closing in 3 days.
// Free's top 3 of each range were mostly games about to end; the 2 h rule then threw them out and only a long shot was left.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiRow } from "@/lib/api";
import { indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;   // the fixtures' scan: "now" under DATA_CLOCK=scan
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const state = vi.hoisted(() => ({ rows: [] as unknown[], live: {} as Record<string, number> }));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows: state.rows, fetchedAt: SCAN }) }));
vi.mock("@/lib/data/kalshi-live", async (orig) => ({ ...(await orig<typeof import("@/lib/data/kalshi-live")>()), liveQuotesOn: () => true,
  liveQuotes: async (ts: string[]) => new Map(ts.filter((t) => state.live[t]).map((t) => [t, { yes: state.live[t]! / 100, no: 1.01 - state.live[t]! / 100, at: SCAN }])) }));

const { kalshiSampleRows, fillSample } = await import("@/components/landing/Landing");
const { _resetKalshiHome } = await import("@/lib/data/kalshi-home");
const { getStore } = await import("@/lib/data/store");
const { freeView } = await import("@/lib/data/gate");

/** One NBA game winner: Yes bought at `ask` percent, starting `hours` after the scan. No's price pays under 1.1x or is the long shot. */
const game = (id: string, ask: number, hours: number): Tuple =>
  [`KXNBAGAME-26DEC22${id}-A`, `${id} to win`, id, "sports.nba", "KXNBAGAME", ask - 1, ask, ask, 1000, SCAN + hours * 3600] as unknown as Tuple;
const sample = async (rows: Tuple[]) => {
  state.rows = rows;
  _resetKalshiHome();
  const out = await kalshiSampleRows(freeView(await getStore()));
  return out.map((r) => ({ q: r.market.question, chance: r.side.ask, h: (r.market.closes_at - SCAN) / 3600 }));
};
afterEach(() => { state.rows = []; state.live = {}; });

describe("kalshiSampleRows", () => {
  it("the likeliest bets all close within 2 h: the page still gets 3 likely bets of today, never the long shot", async () => {
    const soon = ["AAA", "BBB", "CCC"].flatMap((x, i) => [game(`${x}HI`, 88 - i, 1), game(`${x}MID`, 60 - i, 1), game(`${x}LO`, 32 - i, 1)]);
    const out = await sample([...soon, game("LONGSHOT", 31, 72), game("DDD", 80, 8), game("EEE", 74, 9), game("FFF", 58, 20)]);
    expect(out).toHaveLength(3);
    for (const b of out) { expect(b.chance).toBeGreaterThanOrEqual(0.5); expect(b.h).toBeGreaterThanOrEqual(3); expect(b.h).toBeLessThanOrEqual(24); }
  });
  it("too few today: later days fill the page, today's first", async () => {
    const out = await sample([game("LATER", 85, 60), game("LATEST", 82, 70), game("TODAY", 70, 10)]);
    expect(out.map((b) => b.h)).toEqual([10, 60, 70]);
  });
  it("short of games today: another game from a later day comes before a second line of today's game", async () => {
    const line = (series: string, ask: number) => [`${series}-26DEC22AABB-X`, "Aa at Bb: Total Points", "Over 140.5 points", "sports.nba", series, ask - 1, ask, ask, 1000, SCAN + 10 * 3600] as unknown as Tuple;
    const out = await sample([line("KXNBATOTAL", 65), line("KXNBASPREAD", 62), game("LATER", 80, 60), game("LATEST", 75, 70)]);
    expect(out.map((b) => b.h)).toEqual([10, 60, 70]);
  });
  // Dec 24: the third of "Today's bets most likely to win" was a 32% bet two days away. The likeliest bets of a payout range sit on its edge (90%
  // pays 1.10x), so one point of live movement takes them all out of it, and nothing behind them was asked for.
  it("live prices push the likeliest bets out of their range: the likely bets behind them are shown, not a long shot", async () => {
    const edge = [["AAA", 90], ["BBB", 89], ["CCC", 88]] as const;
    state.live = Object.fromEntries(edge.map(([id]) => [`KXNBAGAME-26DEC22${id}-A`, 96]));
    const out = await sample([...edge.map(([id, a]) => game(id, a, 8)), game("DDD", 78, 9), game("EEE", 75, 10), game("FFF", 72, 30)]);
    expect(out.map((b) => b.q)).toEqual(["DDD to win", "EEE to win", "FFF to win"]);
  });
  it("only two likely games: a second likely line of one comes before a bet that will probably lose; with one, the long shot fills the page last", async () => {
    const line = (ask: number, n: number) => [`KXNBATOTAL-26DEC22AABB-${n}`, "Aa at Bb: Total Points", `Over ${n}.5 points`, "sports.nba", "KXNBATOTAL", ask - 1, ask, ask, 1000, SCAN + 10 * 3600] as unknown as Tuple;
    const three = await sample([line(80, 120), line(62, 140), game("OTHER", 70, 9), game("LONGSHOT", 5, 48)]);
    expect(three).toHaveLength(3);
    for (const b of three) expect(b.chance).toBeGreaterThanOrEqual(0.5);
    expect((await sample([game("ONE", 80, 8), game("LONGSHOT", 5, 48)])).map((b) => b.h)).toEqual([8, 48]);
  });
  // Dec 26: the three samples were Chinese, Korean and Japanese basketball, on a day with NFL, NBA and college games.
  describe("leagues people know come first", () => {
    const of = (topic: string, series: string, id: string, ask: number, hours: number) =>
      [`${series}-26DEC22${id}-A`, `${id} to win`, id, topic, series, ask - 1, ask, ask, 1000, SCAN + hours * 3600] as unknown as Tuple;
    const abroad = [of("sports.other", "KXCBAGAME", "CHINA", 89, 6), of("sports.other", "KXKBLGAME", "KOREA", 88, 6), of("sports.other", "KXBLEAGUEGAME", "JAPAN", 87, 6), of("sports.other", "KXBBLGAME", "GERMANY", 64, 6)];
    const names = async (rows: Tuple[]) => (await sample(rows)).map((b) => b.q).sort();
    it.each([
      ["sports.nfl", "KXNFLGAME"], ["sports.nba", "KXNBAGAME"], ["sports.nhl", "KXNHLGAME"], ["sports.cfb", "KXNCAAFGAME"], ["sports.ncaab", "KXNCAAMBGAME"],
    ])("%s before likelier games from little-known leagues", async (topic, series) => {
      expect(await names([...abroad, of(topic, series, "AA", 70, 8), of(topic, series, "BB", 60, 9), of(topic, series, "CC", 55, 10)])).toEqual(["AA to win", "BB to win", "CC to win"]);
    });
    it("one today: the next days' games come before little-known ones today", async () => {
      expect(await names([...abroad, game("NOW", 60, 8), game("TOMORROW", 70, 30), game("AFTER", 58, 60)])).toEqual(["AFTER to win", "NOW to win", "TOMORROW to win"]);
    });
    it("too few of them: other leagues fill the page, and a season-long bet does not jump ahead", async () => {
      const out = await sample([...abroad, game("NOW", 60, 8), game("SEASON", 85, 24 * 60)]);
      expect(out.map((b) => b.q)).toEqual(["NOW to win", "CHINA to win", "KOREA to win"]);
    });
    it("the likeliest bets are all one game's totals: other familiar games are still found", async () => {
      const totals = [90, 89, 88, 66, 65, 64].map((ask, i) => [`KXNBATOTAL-26DEC22AABB-${i}`, "Aa at Bb: Total Points", `Over ${120 + i}.5 points`, "sports.nba", "KXNBATOTAL", ask - 1, ask, ask, 1000, SCAN + 8 * 3600] as unknown as Tuple);
      const out = await names([...abroad, ...totals, game("DDD", 78, 9), game("EEE", 58, 10)]);
      expect(out).toEqual(expect.arrayContaining(["DDD to win", "EEE to win"]));
      expect(out.filter((q) => /CHINA|KOREA|JAPAN|GERMANY/.test(q))).toEqual([]);
    });
  });
  // Dec 26, live after the change above: two familiar bets and a soccer one. An early game's winner, spread, totals and team totals all sat at 80% and
  // 60%, and equal chances go to the earlier start, so that one game took every place in every step.
  describe("one early game's bets take every place", () => {
    const bet = (topic: string, series: string, tail: string, ask: number, hours: number) =>
      [`${series}-26DEC22${tail}-X`, `${tail} ${series}`, "Yes", topic, series, ask - 1, ask, ask, 1000, SCAN + hours * 3600] as unknown as Tuple;
    const crowd = [80, 60].flatMap((ask) => ["GAME", "SPREAD", "TOTAL", "TEAMTOTAL"].map((k, i) => bet("sports.nba", `KXNBA${k}`, "EARLY", ask, 5 + i / 1000)))
      .map((t, i) => { const c = [...(t as unknown as unknown[])]; c[0] = `${c[0]}${i}`; return c as unknown as Tuple; });
    const soccer = [bet("sports.soccer", "KXEPLTOTAL", "SOCCERA", 89, 4), bet("sports.soccer", "KXEPLTOTAL", "SOCCERB", 88, 4)];
    const tails = async (rows: Tuple[]) => (await sample(rows)).map((b) => b.q.split(" ")[0]).sort();
    it("today's games in other familiar leagues are found", async () => {
      expect(await tails([...crowd, ...soccer, bet("sports.cfb", "KXNCAAFGAME", "BOWL", 80, 9), bet("sports.nhl", "KXNHLGAME", "ICE", 60, 9)])).toEqual(["BOWL", "EARLY", "ICE"]);
    });
    it("tomorrow's are found when today has no other", async () => {
      expect(await tails([...crowd, ...soccer, bet("sports.nfl", "KXNFLGAME", "SUNDAY", 80, 26), bet("sports.nba", "KXNBAGAME", "NEXT", 60, 30)])).toEqual(["EARLY", "NEXT", "SUNDAY"]);
    });
  });
  // Dec 26, live: two of the three were one game's, on a night with eight NBA games. The page never shows a "Spread" title, but a game's spread took the
  // game's one place (equal chance, earlier id) and was only then thrown out, so the game was lost.
  it("a game's spread, which the page never shows, does not use up the game's place", async () => {
    const line = (kind: string, tail: string, ask: number) => [`KXNBA${kind}-26DEC22${tail}-X${ask}`, `${tail}: ${kind === "SPREAD" ? "Spread" : "Total Points"}`, "Over 220.5 points", "sports.nba", `KXNBA${kind}`, ask - 1, ask, ask, 1000, SCAN + 8 * 3600] as unknown as Tuple;
    const out = await sample([...["AABB", "CCDD", "EEFF"].flatMap((g) => [line("SPREAD", g, 85), line("TOTAL", g, 85), line("SPREAD", g, 60), line("TOTAL", g, 60)]), game("ZZZ", 55, 60)]);
    expect(out.map((b) => b.q).sort()).toEqual(["AABB: Total Points", "CCDD: Total Points", "EEFF: Total Points"]);
  });
  it("no Kalshi rows: no sample (the page falls back to Polymarket)", async () => {
    expect(await sample([])).toEqual([]);
  });
});

describe("fillSample", () => {
  const r = (id: string, g: string) => ({ market: { id, event_id: g }, side: { side_index: 0 } }) as unknown as ApiRow;
  const ids = (rows: ApiRow[]) => rows.map((x) => x.market.id);
  it("keeps what it has, adds other games first, repeats no market", () => {
    expect(ids(fillSample([r("a", "g1")], [r("a", "g1"), r("a2", "g1"), r("b", "g2")], 3))).toEqual(["a", "b", "a2"]);
    expect(ids(fillSample([r("a", "g1")], [r("a2", "g1"), r("b", "g2"), r("c", "g3")], 3))).toEqual(["a", "b", "c"]);
  });
});

describe("parts of a game", () => {
  const part = (series: string, tail: string, ask: number) => [`${series}-26DEC22${tail}-X`, `${tail}: Total Points`, "Over 20.5 points", "sports.nba", series, ask - 1, ask, ask, 1000, SCAN + 8 * 3600] as unknown as Tuple;
  it("likelier quarters and halves never push whole games off the page", async () => {
    const parts = ["AABB", "CCDD", "EEFF"].flatMap((g, i) => [part("KXNBA1QTOTAL", g, 89 - i), part("KXNBA1HTOTAL", g, 64 - i)]);
    const out = await sample([...parts, game("GGG", 80, 8), game("HHH", 74, 9), game("III", 58, 20)]);
    expect(out.map((b) => b.q)).toEqual(["GGG to win", "HHH to win", "III to win"]);
  });
  it("a Kalshi quarter or half is not a full-game bet in the filters", async () => {
    const { derive } = await import("@/lib/data/derive");
    const p = (t: string) => derive({ question: "A at B", tags: [], category: "sports", hours_to_close: 5, kalshi_ticker: t } as never).period;
    expect([p("KXNCAAF1QTOTAL-26DEC22X-1"), p("KXNBA2HSPREAD-26DEC22X-1"), p("KXNBAGAME-26DEC22X-1"), p("KXNBATOTAL-26DEC22X-1")]).toEqual(["1Q", "2H", "full", "full"]);
  });
});
