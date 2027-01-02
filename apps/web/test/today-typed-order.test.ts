// Dec 30: "biggest payout", "most popular" and "closing soon" on Today kept the likeliest bet first, under a pill that said "Biggest payout first".
import { expect, it, vi } from "vitest";
import type { indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const row = (id: string, ask: number, volume: number, hours: number): Tuple => [`KXNBAGAME-26DEC22${id}-A`, `${id} to win`, id, "sports.nba", "KXNBAGAME", ask - 1, ask, ask, volume, SCAN + hours * 3600] as unknown as Tuple;
const rows = [row("AAA", 85, 100, 9), row("BBB", 80, 900, 12), row("CCC", 62, 500, 3)];
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows, fetchedAt: SCAN }) }));

const { kalshiListBody } = await import("@/lib/data/respond");
const { getStore } = await import("@/lib/data/store");
const { freeView } = await import("@/lib/data/gate");
const { defaultState } = await import("@/lib/filters/state");
const { rangePays } = await import("@/lib/betFigures");

const today = async (plan: "pro" | "free", q: string, more = {}) => {
  const s = await getStore(), b = (await kalshiListBody(plan === "free" ? freeView(s) : s, { ...defaultState(), view: "flags", strict_tier: true, venue: "kalshi", sort: { key: "win_prob", dir: "desc" }, q, ...more }, plan, "u:1"))!;
  return { names: [...new Set(b.rows.map((r) => r.market.question.slice(0, 3)))], pays: b.rows.map((r) => rangePays(r.market as never, r.side as never)!), chips: b.search?.chips.map((c) => c.label) };
};
const sorted = (xs: number[]) => [...xs].sort((a, b) => b - a);

for (const plan of ["pro", "free"] as const) {
  it(`${plan}: an order typed is the list's order`, async () => {
    const big = await today(plan, "nba biggest payout");
    expect(big.pays.length).toBeGreaterThan(2);
    expect(big.pays).toEqual(sorted(big.pays));
    expect(big.chips).toEqual(["NBA", "Biggest payout first"]);
    expect((await today(plan, "nba most popular")).names).toEqual(["BBB", "CCC", "AAA"]);
    expect((await today(plan, "nba closing soon")).names).toEqual(["CCC", "AAA", "BBB"]);
  });
  it(`${plan}: no pill says what isn't known of these bets`, async () => {
    expect((await today(plan, "best nba bets")).chips).toEqual(["NBA"]);
    expect((await today(plan, "good nba bets")).chips).toEqual(["NBA"]);
    expect((await today(plan, "best nba bets")).names).toEqual((await today(plan, "nba")).names);
  });
}
it("an order picked on the page wins over the one typed", async () => {
  const r = await today("pro", "nba closing soon", { sort: { key: "pays", dir: "desc" } });
  expect(r.pays).toEqual(sorted(r.pays));
  expect(r.chips).toEqual(["NBA"]);
});
