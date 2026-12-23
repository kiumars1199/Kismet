// Dec 22: "Check a bet" said "We couldn't find an open market at that link" for a Kalshi link unless Polymarket had the same bet, and its word search
// never looked at Kalshi.
import { describe, expect, it, vi } from "vitest";
import { indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;   // the fixtures' scan
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const EVENT = "KXNBAGAME-26DEC22DENUTA";
const rows = vi.hoisted(() => [] as unknown[]);
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows, fetchedAt: SCAN }) }));
const team = (name: string, ask: number) =>
  [`${EVENT}-${name.slice(0, 3).toUpperCase()}`, "Denver at Utah", name, "sports.nba", "KXNBAGAME", ask - 1, ask, ask, 1000, SCAN + 8 * 3600] as unknown as Tuple;
rows.push(team("Utah", 21), team("Denver", 80));

vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
const { POST } = await import("@/app/api/check/route");
const { GET } = await import("@/app/api/check/search/route");
const check = (link: string) => POST(new Request("http://localhost/api/check", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost", host: "localhost" }, body: JSON.stringify({ link }) }));

describe("a Kalshi link", () => {
  it("one bet's ticker: that bet", async () => {
    const r = await check(`https://kalshi.com/markets/kxnbagame/nba-game/${EVENT.toLowerCase()}-uta`);
    expect(r.status).toBe(200);
    expect((await r.json()).hits).toMatchObject([{ id: `kalshi:${EVENT}-UTA`, question: "Utah to beat Denver", side_index: 0, outcome: "Kalshi" }]);
  });
  it("the game's page: each team once, the likelier first", async () => {
    const { hits } = await (await check(`https://kalshi.com/markets/kxnbagame/nba-game/${EVENT.toLowerCase()}`)).json();
    expect(hits.map((h: { question: string }) => h.question)).toEqual(["Denver to beat Utah", "Utah to beat Denver"]);
    expect(hits[0].pays).toBeGreaterThan(1.2);
  });
  it("nothing there: still a plain 404", async () => {
    expect((await check("https://kalshi.com/markets/kxnope/x/kxnope-1")).status).toBe(404);
  });
});

it("words: Kalshi's bet first, once per game, Polymarket named as such", async () => {
  const { markets } = await (await GET(new Request("http://localhost/api/check/search?q=Denver&kalshi=1"))).json();
  expect(markets[0]).toMatchObject({ id: `kalshi:${EVENT}-DEN`, question: "Denver to beat Utah", outcome: "Kalshi" });
  expect(markets.filter((m: { question: string }) => m.question === "Denver to beat Utah")).toHaveLength(1);
  expect(markets.length).toBeLessThanOrEqual(4);
  for (const m of markets as { id: string; outcome: string }[]) if (!m.id.startsWith("kalshi:")) expect(m.outcome).toMatch(/ · Polymarket$/);
});

describe("the header's search box", () => {
  it("suggests the Kalshi bet first, with its payout and no model return", async () => {
    const { GET: suggest } = await import("@/app/api/suggest/route");
    const { markets } = await (await suggest(new Request("http://localhost/api/suggest?q=Denver&view=flags"))).json();
    expect(markets[0]).toMatchObject({ id: `kalshi:${EVENT}-DEN`, question: "Denver to beat Utah", outcome: "Kalshi", roi_pct: null });
    expect(markets[0].pays).toBeGreaterThan(1.2);
    expect(markets.length).toBeLessThanOrEqual(4);
  });
  it("a pasted Kalshi link finds that bet; one that isn't open finds nothing", async () => {
    const find = async (q: string) => (await (await GET(new Request(`http://localhost/api/check/search?${new URLSearchParams({ q, kalshi: "1" })}`))).json()).markets;
    expect(await find(`https://kalshi.com/markets/kxnbagame/professional-basketball-game/${EVENT.toLowerCase()}`)).toHaveLength(2);
    expect(await find("https://kalshi.com/markets/kxnope/x/kxnope-1")).toEqual([]);
  });
});

it("a caller that can't open Kalshi bets (the parlay checker) gets none", async () => {
  const { markets } = await (await GET(new Request("http://localhost/api/check/search?q=Denver"))).json();
  expect(markets.some((m: { id: string }) => m.id.startsWith("kalshi:"))).toBe(false);
});
