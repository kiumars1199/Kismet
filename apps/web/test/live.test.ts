// Live page (step 8): which games are live, grouping and order, the payout line, and the server gate and cache.
import { afterEach, describe, expect, it, vi } from "vitest";
import { groupLive, liveAsk, liveCandidates, liveFigures, LIVE_LABEL, LIVE_MAX_GAMES, LIVE_MAX_LINES } from "@/lib/live";
import { kalshiPaysText } from "@/lib/kalshiHome";
import { _setKalshiFetch } from "@/lib/data/kalshi-live";
import type { KalshiIndexFile } from "@/lib/types";

type Tuple = KalshiIndexFile["rows"][number];
const NOW = 1_800_000_000;
const row = (ticker: string, title: string, sub: string, start: number | null, close: number | null = NOW + 86_400, topic = "sports.nba"): Tuple =>
  [ticker, title, sub, topic, ticker.split("-")[0]!, 40, 42, 41, 100, close, start];

const ROWS: Tuple[] = [
  row("KXNHLGAME-26DEC08BOSTOR-TOR", "Boston at Toronto", "Toronto", NOW - 7_200, NOW + 86_400, "sports.nhl"),
  row("KXNBATOTAL-26DEC08SACDEN-225", "Sacramento at Denver: Total Points", "Over 225.5 points", NOW - 3_600),
  row("KXNBAGAME-26DEC08SACDEN-SAC", "Sacramento at Denver", "Sacramento", NOW - 3_600),
  row("KXNBAGAME-26DEC08SACDEN-DEN", "Sacramento at Denver", "Denver", NOW - 3_600),
  row("KXNHLGAME-26DEC08BOSTOR-BOS", "Boston at Toronto", "Boston", NOW - 7_200, NOW + 86_400, "sports.nhl"),
  // not live: not started, unknown start, settled, long over, a quarter market, fantasy
  row("KXNBAGAME-26DEC09LALMIA-LAL", "Lakers at Heat", "Lakers", NOW + 600),
  row("KXNBAGAME-26DEC09BKNNYK-BKN", "Nets at Knicks", "Nets", null),
  row("KXNBAGAME-26DEC07AAABBB-AAA", "A at B", "A", NOW - 3_600, NOW - 10),
  row("KXNBAGAME-26DEC01CCCDDD-CCC", "C at D", "C", NOW - 13 * 3600),
  row("KXNBA1QTOTAL-26DEC08SACDEN-55", "Sacramento at Denver: 1st Quarter Total", "Over 55", NOW - 3_600),
  row("KXNFLFFWEEK-26DEC08-X", "Fantasy", "X", NOW - 3_600),
];
const asks = (o: Record<string, number | null>) => new Map(Object.entries(o));
const ALL = asks({
  "KXNBAGAME-26DEC08SACDEN-SAC": 0.62, "KXNBAGAME-26DEC08SACDEN-DEN": 0.39, "KXNBATOTAL-26DEC08SACDEN-225": 0.525,
  "KXNHLGAME-26DEC08BOSTOR-BOS": 0.45, "KXNHLGAME-26DEC08BOSTOR-TOR": 0.56,
});

describe("which games are live", () => {
  it("only started, unsettled, full-game markets of games with a known start in the last 12 h", () => {
    const keys = liveCandidates(ROWS, NOW).map((c) => c.ticker).sort();
    expect(keys).toEqual(["KXNBAGAME-26DEC08SACDEN-DEN", "KXNBAGAME-26DEC08SACDEN-SAC", "KXNBATOTAL-26DEC08SACDEN-225", "KXNHLGAME-26DEC08BOSTOR-BOS", "KXNHLGAME-26DEC08BOSTOR-TOR"]);
  });
});

describe("grouping and order", () => {
  const body = groupLive(liveAsk(liveCandidates(ROWS, NOW)), ALL, NOW);
  it("groups by the ticker tail, most recently started game first", () => {
    expect(body.games.map((g) => g.key)).toEqual(["26DEC08SACDEN", "26DEC08BOSTOR"]);
  });
  it("lists a game's markets neutrally: the game winner first (by ticker), then the total. Never by price", () => {
    expect(body.games[0]!.lines.map((l) => l.ticker)).toEqual(["KXNBAGAME-26DEC08SACDEN-DEN", "KXNBAGAME-26DEC08SACDEN-SAC", "KXNBATOTAL-26DEC08SACDEN-225"]);
    expect(body.games[1]!.lines.map((l) => l.ticker)).toEqual(["KXNHLGAME-26DEC08BOSTOR-BOS", "KXNHLGAME-26DEC08BOSTOR-TOR"]);
  });
  it("the same rows in any input order give the same answer", () => {
    const rev = groupLive(liveAsk(liveCandidates(ROWS.slice().reverse(), NOW)), ALL, NOW);
    expect(rev).toEqual(body);
  });
  it("plain titles; no model or sportsbook field on a line", () => {
    const l = body.games[0]!.lines;
    expect(l[1]!.title).toBe("Sacramento to beat Denver");
    expect(Object.keys(l[0]!).sort()).toEqual(["ask", "ticker", "title", "url"]);
    expect(body.games[0]!.title).toBe("Sacramento at Denver");
  });
  it("a market with no live price is dropped, and a game with none disappears", () => {
    const b = groupLive(liveAsk(liveCandidates(ROWS, NOW)), asks({ "KXNBAGAME-26DEC08SACDEN-SAC": 0.62, "KXNBAGAME-26DEC08SACDEN-DEN": null }), NOW);
    expect(b.games.map((g) => [g.key, g.lines.length])).toEqual([["26DEC08SACDEN", 1]]);
  });
  it("caps games and lines so one poll stays within the quote batch", () => {
    const many = Array.from({ length: 20 }, (_, i) => Array.from({ length: 12 }, (_, j) => row(`KXNBAGAME-26DEC08G${String(i).padStart(2, "0")}-T${String(j).padStart(2, "0")}`, "A at B", "A", NOW - 100 - i))).flat();
    const ask = liveAsk(liveCandidates(many, NOW));
    expect(ask.length).toBe(LIVE_MAX_GAMES * LIVE_MAX_LINES);
    expect(ask.length).toBeLessThanOrEqual(100);
    expect(new Set(ask.map((c) => c.key)).size).toBe(LIVE_MAX_GAMES);
  });
  it("more bets than fit: who wins, then the most traded spreads of either team and totals, listed by ticker (Dec 30: only one team's spreads)", () => {
    const bet = (t: string, title: string, sub: string, volume: number): Tuple => { const r = [...row(t, title, sub, NOW - 60)] as Tuple; r[8] = volume; return r; };
    const g = "26DEC29HOULAL", rows = [
      bet(`KXNBAGAME-${g}-HOU`, "Houston vs Los Angeles", "Houston", 50), bet(`KXNBAGAME-${g}-LAL`, "Houston vs Los Angeles", "Los Angeles", 40),
      ...[2, 4, 10, 12, 14, 16, 18].map((n) => bet(`KXNBASPREAD-${g}-HOU${n}`, "Houston vs Los Angeles: Spread", `Houston wins by over ${n - 0.5} Points`, 1000 - n * 50)),
      ...[2, 4, 10].map((n) => bet(`KXNBASPREAD-${g}-LAL${n}`, "Houston vs Los Angeles: Spread", `Los Angeles wins by over ${n - 0.5} Points`, 940 - n)),
      ...[210, 220, 228, 236].map((n) => bet(`KXNBATOTAL-${g}-${n}`, "Houston vs Los Angeles: Total Points", `Over ${n}.5 points scored`, 500 - Math.abs(n - 225))),
    ];
    const want = [`KXNBAGAME-${g}-HOU`, `KXNBAGAME-${g}-LAL`, `KXNBASPREAD-${g}-LAL2`, `KXNBASPREAD-${g}-LAL4`, `KXNBASPREAD-${g}-LAL10`, `KXNBATOTAL-${g}-220`, `KXNBATOTAL-${g}-228`, `KXNBATOTAL-${g}-236`];
    expect(liveAsk(liveCandidates(rows, NOW)).map((c) => c.ticker)).toEqual(want);
    expect(liveAsk(liveCandidates([...rows].reverse(), NOW)).map((c) => c.ticker)).toEqual(want);
  });
  it("more games than fit: the ones traded most stay, however many small games started after them; the newest still comes first", () => {
    const traded = (r: Tuple, volume: number): Tuple => { const t = [...r] as Tuple; t[8] = volume; return t; };
    const small = Array.from({ length: 40 }, (_, i) => traded(row(`KXNCAAMBGAME-26DEC08S${String(i).padStart(2, "0")}-A`, "C at D", "C", NOW - 60 - i, undefined, "sports.ncaab"), 100 + i));
    const big = [traded(row("KXNFLGAME-26DEC08KCDEN-KC", "Kansas City at Denver", "Kansas City", NOW - 9_000, undefined, "sports.nfl"), 900_000), traded(row("KXNFLGAME-26DEC08KCDEN-DEN", "Kansas City at Denver", "Denver", NOW - 9_000, undefined, "sports.nfl"), 5)];
    const ask = liveAsk(liveCandidates([...small, ...big], NOW));
    const games = groupLive(ask, new Map(ask.map((c) => [c.ticker, 0.5])), NOW).games;
    expect(games).toHaveLength(LIVE_MAX_GAMES);
    expect(games.at(-1)!.title).toBe("Kansas City at Denver");
    expect(games.map((g) => g.startedAt)).toEqual(games.map((g) => g.startedAt).sort((a, b) => b - a));
    // begun 6 h ago, so most likely over and waiting for its result: it gives its place up
    const over = traded(row("KXNBAGAME-26DEC08OLDOLD-A", "Old at Older", "Old", NOW - 6 * 3600), 5_000_000);
    expect(liveAsk(liveCandidates([over, ...small, ...big], NOW), NOW).map((c) => c.key)).not.toContain("26DEC08OLDOLD");
  });
});

describe("the figures on a line", () => {
  it("Kalshi's price as a percent and the payout after Kalshi's fee, no cents", () => {
    expect(liveFigures(0.66)).toEqual({ price: "Kalshi price 66%", pays: "pays 1.48x" });
    expect(liveFigures(0.525)).toEqual({ price: "Kalshi price 52.5%", pays: "pays 1.84x" });
    expect(liveFigures(0.39).pays).toBe(`pays ${kalshiPaysText(0.39)}`);
    expect(JSON.stringify(liveFigures(0.66))).not.toContain("¢");
  });
  it("the label is verbatim", () => {
    expect(LIVE_LABEL).toBe("Live: Kalshi's price right now. No sportsbook chance during the game.");
  });
});

describe("server: snapshot cache and the gate", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.doUnmock("@/lib/auth/server"); vi.doUnmock("@/lib/data/store"); _setKalshiFetch(null); });
  const setup = async (me: { user: unknown; tier: string; beta?: boolean; paused_until?: string | null }) => {
    vi.resetModules();
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    vi.doMock("@/lib/auth/server", () => ({ getMe: async () => ({ beta: false, paused_until: null, ...me }) }));
    vi.doMock("@/lib/abuse", () => ({ clientKey: () => "k", rateLimit: async () => null }));
    const nowS = Math.floor(Date.now() / 1000);
    vi.doMock("@/lib/data/store", () => ({ getKalshiIndex: async () => ({ fetchedAt: nowS, hay: [], rows: ROWS.map((r) => { const c = r.slice() as Tuple; if (c[10] != null) c[10] = nowS - (NOW - c[10]); if (c[9] != null) c[9] = nowS + (c[9] - NOW); return c; }) }) }));
    const fetched: string[] = [];
    const live = await import("@/lib/data/kalshi-live");
    live._setKalshiFetch((async (url: string) => {
      fetched.push(String(url));
      const tickers = decodeURIComponent(new URL(String(url)).searchParams.get("tickers") ?? "").split(",");
      return new Response(JSON.stringify({ markets: tickers.filter((t) => ALL.get(t) != null).map((t) => ({ ticker: t, yes_ask_dollars: String(ALL.get(t)), no_ask_dollars: "0.5" })) }), { status: 200 });
    }) as unknown as typeof fetch);
    const data = await import("@/lib/data/live");
    const route = await import("@/app/api/live/route");
    return { data, route, fetched };
  };
  const call = (route: { GET: (r: Request) => Promise<Response> }) => route.GET(new Request("http://x.test/api/live"));

  it("Free: 403, no prices, and Kalshi is never asked", async () => {
    const { route, fetched } = await setup({ user: { id: "u" }, tier: "free" });
    const res = await call(route);
    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).not.toMatch(/ask|Kalshi price|games/);
    expect(fetched).toEqual([]);
  });
  it("signed out: 401", async () => {
    const { route } = await setup({ user: null, tier: "free" });
    expect((await call(route)).status).toBe(401);
  });
  it("Pro and Premium: 200 with the grouped games", async () => {
    for (const tier of ["pro", "premium"]) {
      const { route } = await setup({ user: { id: "u" }, tier });
      const res = await call(route);
      expect(res.status).toBe(200);
      const b = await res.json();
      expect(b.games.map((g: { key: string }) => g.key)).toEqual(["26DEC08SACDEN", "26DEC08BOSTOR"]);
      expect(res.headers.get("cache-control")).toContain("no-store");
    }
  });
  it("many viewers inside 10 s cost one Kalshi request; after 10 s a new one", async () => {
    const { data, fetched } = await setup({ user: { id: "u" }, tier: "pro" });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const t0 = Date.now();
      await Promise.all(Array.from({ length: 25 }, () => data.liveSnapshot()));
      vi.setSystemTime(t0 + 9_000);
      await data.liveSnapshot();
      expect(fetched.length).toBe(1);   // 5 tickers: one chunk
      vi.setSystemTime(t0 + 10_500);
      await data.liveSnapshot();
      expect(fetched.length).toBe(2);
    } finally { vi.useRealTimers(); }
  });
  it("Kalshi down: says so (unavailable), never an empty 'no games'", async () => {
    const { data } = await setup({ user: { id: "u" }, tier: "pro" });
    const live = await import("@/lib/data/kalshi-live");
    live._setKalshiFetch((async () => new Response("no", { status: 500 })) as unknown as typeof fetch);
    const b = await data.liveSnapshot(Date.now() + 60_000);   // past the held answer
    expect(b).toMatchObject({ games: [], unavailable: true });
  });
  it("Kalshi's list of bets not read: the same, not 'no games' (Jan 2)", async () => {
    await setup({ user: { id: "u" }, tier: "pro" });
    vi.resetModules();
    vi.doMock("@/lib/data/store", () => ({ getKalshiIndex: async () => undefined }));
    const { liveSnapshot } = await import("@/lib/data/live");
    expect(await liveSnapshot()).toMatchObject({ games: [], unavailable: true });
  });
});
