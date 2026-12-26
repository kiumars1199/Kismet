// Check a bet's word search (Dec 24). In a game each team has its own Kalshi bet. The search listed the likelier side of each, so typing the
// underdog ("Utah") gave "Denver at Utah: Utah not to win" and "Denver to beat Utah": one bet twice, and never "Utah to beat Denver".
import { describe, expect, it, vi } from "vitest";
import { indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const rows = vi.hoisted(() => [] as unknown[]);
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows, fetchedAt: SCAN }) }));
const bet = (event: string, title: string, label: string, ask: number, series = "KXNBAGAME") =>
  [`${event}-${label.replace(/[^a-z0-9]/gi, "").slice(0, 3).toUpperCase()}`, title, label, "sports.nba", series, ask - 1, ask, ask, 1000, SCAN + 8 * 3600] as unknown as Tuple;
rows.push(
  bet("KXNBAGAME-26DEC22DENUTA", "Denver at Utah", "Utah", 21), bet("KXNBAGAME-26DEC22DENUTA", "Denver at Utah", "Denver", 80),
  bet("KXNBAGAME-26DEC22MIAORL", "Miami at Orlando", "Miami", 45), bet("KXNBAGAME-26DEC22MIAORL", "Miami at Orlando", "Orlando", 56),
  bet("KXNBATOTAL-26DEC22PHXSAC", "Phoenix at Sacramento: Total Points", "Over 225.5 points", 30, "KXNBATOTAL"),
);

vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
const { GET } = await import("@/app/api/check/search/route");
const { GET: suggest } = await import("@/app/api/suggest/route");
type Hit = { id: string; question: string; side_index: number; pays: number };
const kalshi = async (q: string) => ((await (await GET(new Request(`http://localhost/api/check/search?q=${encodeURIComponent(q)}&kalshi=1`))).json()).markets as Hit[]).filter((m) => m.id.startsWith("kalshi:"));

describe("Check a bet: a team typed into the search", () => {
  it("the underdog: its own bet to win is offered, first, and no bet is listed twice", async () => {
    const hits = await kalshi("Utah");
    expect(hits.map((h) => h.question)).toEqual(["Utah to beat Denver", "Denver to beat Utah"]);
    expect(hits[0]).toMatchObject({ id: "kalshi:KXNBAGAME-26DEC22DENUTA-UTA", side_index: 0 });
    expect(hits[0]!.pays).toBeGreaterThan(4);        // bought at 21 cents: the underdog's payout, not the favourite's
    expect(hits[1]!.pays).toBeLessThan(1.3);
  });
  it("the favourite: unchanged, and the other team's bet is its own too", async () => {
    expect((await kalshi("Denver")).map((h) => h.question)).toEqual(["Denver to beat Utah", "Utah to beat Denver"]);
  });
  it("no team's bet reads 'not to win'", async () => {
    for (const q of ["Utah", "Denver", "Miami", "Orlando"]) for (const h of await kalshi(q)) expect(h.question).not.toMatch(/not to win/);
  });
  it("a bet that is not a team's win keeps its likelier side", async () => {
    const [total] = await kalshi("Phoenix");
    expect(total).toMatchObject({ id: "kalshi:KXNBATOTAL-26DEC22PHXSAC-OVE", side_index: 1 });   // under is likelier at 30 cents for over
  });
});

it("the header's search too (Dec 26): each team's own bet to win", async () => {
  const { markets } = await (await suggest(new Request("http://localhost/api/suggest?q=Utah&view=flags"))).json();
  const k = (markets as Hit[]).filter((m) => m.id.startsWith("kalshi:"));
  expect(k.map((h) => h.question)).toEqual(["Utah to beat Denver", "Denver to beat Utah"]);
});
