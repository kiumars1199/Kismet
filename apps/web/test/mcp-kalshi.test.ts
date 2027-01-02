// Dec 29: the connector said its best bets were "the same list" as the site's home over Polymarket's bets, months after that page had moved to
// Kalshi's, and it could neither find nor open a Kalshi bet.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { indexFromKalshi } from "@/lib/data/kalshi-index";
import type { Me } from "@/lib/auth/server";

const SCAN = 1795111601;
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const state = vi.hoisted(() => ({ rows: [] as unknown[], on: true }));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => state.on }));
vi.mock("@/lib/beta", async (orig) => ({ ...(await orig<typeof import("@/lib/beta")>()), canBeta: () => state.on }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows: state.rows, fetchedAt: SCAN }) }));
vi.mock("@/lib/data/kalshi-live", async (orig) => ({ ...(await orig<typeof import("@/lib/data/kalshi-live")>()), liveQuotesOn: () => false }));

const saved = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("@/lib/auth/server", async (orig) => {
  const chain = { select: () => chain, eq: () => chain, order: () => chain, range: async () => ({ data: saved.list, error: null }) };
  return { ...(await orig<typeof import("@/lib/auth/server")>()), supabaseAdmin: () => ({ from: () => chain }) };
});
const { bestBets, searchMarkets, getMarket, myList } = await import("@/lib/mcp/server");
const { _resetKalshiHome } = await import("@/lib/data/kalshi-home");
const { getStore } = await import("@/lib/data/store");

const T = (id: string) => `KXNBAGAME-26DEC22${id}-A`;
const game = (id: string, ask: number, hours = 10): Tuple => [T(id), `${id} to win`, id, "sports.nba", "KXNBAGAME", ask - 1, ask, ask, 1000, SCAN + hours * 3600] as unknown as Tuple;
const me = { user: { id: "u1" }, tier: "premium" } as unknown as Me;
const text = (r: { content: unknown[] }) => (r.content as { text: string }[]).map((c) => c.text).join("\n");
const ids = (t: string) => [...t.matchAll(/\/m\/([^\s?]+)/g)].map((m) => decodeURIComponent(m[1]!));

beforeEach(() => {
  vi.stubEnv("DATA_CLOCK", "scan");
  state.on = true;
  state.rows = [game("AAA", 60), game("BBB", 88), game("CCC", 30, 60)];
  _resetKalshiHome();
});
afterEach(() => vi.unstubAllEnvs());

it("best_bets is Today's Kalshi list, who wins a game first, likeliest first, each with its payout and where the chance comes from", async () => {
  const t = text(await bestBets({}, me, await getStore()));
  expect(ids(t)).toEqual(["BBB", "AAA", "CCC"].map((x) => `kalshi:${T(x)}`));   // CCC last though its No is at 71%: "not to win" comes after the teams to win (Dec 29)
  expect(t).toMatch(/Kalshi price: 88% · pays 1\.1\dx after the fee \(\$10 → \$11\.\d\d\)/);
  expect(t).toContain("the chance is Kalshi's own price; no sportsbook line was matched");
  expect(t).not.toMatch(/return|edge|good price|¢/i);
});

it("the payout and closing filters apply", async () => {
  const s = await getStore();
  expect(ids(text(await bestBets({ pays_min: 1.5, pays_max: 3 }, me, s)))).toEqual([`kalshi:${T("AAA")}`]);
  expect(ids(text(await bestBets({ closing_within_hours: 24 }, me, s))).join()).not.toContain("CCC");
});

it("Polymarket's list stays, asked for by name, by a tier, or with no Kalshi data", async () => {
  const s = await getStore();
  for (const a of [{ site: "polymarket" as const }, { tier: "all" as const }]) expect(text(await bestBets(a, me, s))).toContain("Best bets on Polymarket");
  state.on = false;
  expect(text(await bestBets({}, me, s))).toContain("Best bets on Polymarket");
  expect((await bestBets({ site: "kalshi" }, me, s)).isError).toBe(true);
});

it("search_markets finds Kalshi's bets, and get_market opens one by its link or its id", async () => {
  const s = await getStore();
  const found = text(await searchMarkets({ query: "BBB" }, me, s));
  expect(found).toContain('Kalshi bets matching "BBB"');
  expect(found).not.toContain("most likely to win first");   // a search has its own order: 69%, 84%, 9% for "nba mvp" (Dec 30)
  expect(ids(found)[0]).toBe(`kalshi:${T("BBB")}`);
  expect(text(await searchMarkets({ query: "BBB", only_flagged: true }, me, s))).not.toContain("Kalshi bets matching");
  for (const id of [`kalshi:${T("BBB")}`, `https://kismetodds.com/m/${encodeURIComponent(`kalshi:${T("BBB")}`)}?side=0`]) {
    const t = text(await getMarket({ market_id: id }, me, s));
    expect(t).toContain("Kalshi price: 88%");
    expect(t).toContain("The other side:");
  }
  expect((await getMarket({ market_id: "kalshi:KXNONE-1" }, me, s)).isError).toBe(true);
});

it("a price nobody buys at isn't passed on as a chance", async () => {
  const lone = [...game("DDD", 40)] as unknown[];
  lone[5] = null;   // one seller at 40%, no buyer
  state.rows = [lone, game("BBB", 88)];
  const s = await getStore(), open = async (id: string) => text(await getMarket({ market_id: `kalshi:${T(id)}` }, me, s));
  const t = await open("DDD");
  expect(t).toContain("Kalshi price: 40%");
  expect(t).toContain("Basis: Kalshi's own price, which is not a chance here. Not a Kismet estimate. Nobody is offering to buy this right now. 40% is only what sellers ask, so the real chance may be much lower.");
  expect(t).toContain("Basis: no price, so no chance.");   // the other side, which nobody sells
  expect(t).not.toContain("the chance is Kalshi's own price");
  expect(await open("BBB")).toContain("the chance is Kalshi's own price");
});

it("my_list names every saved bet: an open one with its price, one that is gone by the words kept when it was saved, never by its id", async () => {
  saved.list = [
    { market_id: `kalshi:${T("AAA")}`, side_index: 0, snapshot: null },
    { market_id: "kalshi:KXNBAGAME-26DEC01DENUTA-DEN", side_index: 0, snapshot: { question: "Denver at Utah", outcome: "Denver" } },
    { market_id: "0xgone", side_index: 1, snapshot: { question: "Will it rain?", outcome: "No" } },
    { market_id: "0xold", side_index: 1, snapshot: null },
  ];
  const t = text(await myList({}, me, await getStore()));
  expect(t).toMatch(/1\. .*AAA.*\n.*Kalshi price: 60%/);
  expect(t).toContain("2. Denver to beat Utah · no longer listed (it is over or was removed).");
  expect(t).toContain("3. Will it rain?: No · no longer listed");
  expect(t).toContain("4. Market 0xold · no longer listed");
  expect(t).not.toContain("KXNBAGAME-26DEC01");
});
