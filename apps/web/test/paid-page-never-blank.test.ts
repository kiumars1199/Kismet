// Kalshi's live prices drop a bet that left the payout range a list was picked for. The likeliest bets sit on the range's edge, so a paid page could
// lose all of them: it said "2 bets" over nothing, and a Dashboard panel of 6 said nothing matched with more bets on the next page (Dec 25).
import { afterEach, expect, it, vi } from "vitest";
import { indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const state = vi.hoisted(() => ({ rows: [] as unknown[], live: {} as Record<string, number> }));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows: state.rows, fetchedAt: SCAN }) }));
vi.mock("@/lib/data/kalshi-live", async (orig) => ({ ...(await orig<typeof import("@/lib/data/kalshi-live")>()), liveQuotesOn: () => true,
  liveQuotes: async (ts: string[]) => new Map(ts.filter((t) => state.live[t]).map((t) => [t, { yes: state.live[t]! / 100, no: 1.01 - state.live[t]! / 100, at: SCAN }])) }));

const { kalshiListBody } = await import("@/lib/data/respond");
const { _resetKalshiHome } = await import("@/lib/data/kalshi-home");
const { getStore } = await import("@/lib/data/store");
const { defaultState } = await import("@/lib/filters/state");

const T = (id: string) => `KXNBAGAME-26DEC22${id}-A`;
const game = (id: string, ask: number, hours = 10): Tuple => [T(id), `${id} to win`, id, "sports.nba", "KXNBAGAME", ask - 1, ask, ask, 1000, SCAN + hours * 3600] as unknown as Tuple;
const paid = async (rows: Tuple[], more = {}) => {
  state.rows = rows;
  _resetKalshiHome();
  return (await kalshiListBody(await getStore(), { ...defaultState(), view: "flags", strict_tier: true, venue: "kalshi", page_size: 3, pays_min: 1.1, pays_max: 1.5, sort: { key: "win_prob", dir: "desc" }, ...more }, "pro", "s"))!;
};
const names = ["AAA", "BBB", "CCC", "DDD", "EEE", "FFF", "GGG", "HHH", "JJJ", "KKK", "LLL", "MMM"];
const many = () => names.map((n, i) => game(n, 90 - i));   // 90% down to 79%: all pay 1.1-1.5x
const gone = (ns: string[]) => Object.fromEntries(ns.map((n) => [T(n), 96]));   // pays under 1.1x now
const ids = (b: Awaited<ReturnType<typeof paid>>) => b.rows.map((r) => r.market.kalshi_ticker);
afterEach(() => { state.rows = []; state.live = {}; });

it("the whole first page left the range: the next page with bets is served, under its own number", async () => {
  state.live = gone(names.slice(0, 6));
  const b = await paid(many());
  expect(ids(b)).toEqual(["GGG", "HHH", "JJJ"].map(T));
  expect([b.page, b.pages]).toEqual([3, 4]);   // "Show more" asks for page 4 next
  expect(ids(await paid(many(), { page: 4 }))).toEqual(["KKK", "LLL", "MMM"].map(T));
});

it("a page that kept some bets stays that page", async () => {
  state.live = gone(["AAA", "BBB"]);
  const b = await paid(many());
  expect(ids(b)).toEqual([T("CCC")]);
  expect([b.page, b.total]).toEqual([1, 12]);
});

it("a one-page list is counted as it is: none left reads as none, not '2 bets' over nothing", async () => {
  const two = many().slice(0, 2);
  expect((await paid(two)).total).toBe(2);
  state.live = gone(["AAA"]);
  expect((await paid(two)).total).toBe(1);
  state.live = gone(["AAA", "BBB"]);
  expect(await paid(two)).toMatchObject({ total: 0, rows: [] });
});

// Dec 29: with no payout range picked (every search), a price ladder was folded to its likeliest bet, "$38,000 or above" at 99%, and that one then
// dropped for paying under 1.1x: "bitcoin" on Today said no bet was open while All bets had 80.
it("a price ladder with no payout range picked shows its likeliest bet that pays 1.1x or more", async () => {
  const rung = (usd: number, ask: number): Tuple => [`KXBTCD-26DEC2217-T${usd}`, "Bitcoin price today at 5pm EST?", `$${usd},000 or above`, "crypto.bitcoin", "KXBTCD", ask - 1, ask, ask, 1000, SCAN + 36000] as unknown as Tuple;
  const ladder = [rung(38, 99), rung(45, 97), rung(47, 88), rung(48, 70), rung(50, 6)];
  const any = { pays_min: undefined, pays_max: undefined, page_size: 20 };
  const b = await paid(ladder, any);
  expect(b.rows.some((r) => r.market.kalshi_ticker === "KXBTCD-26DEC2217-T47" && r.side.ask === 0.88)).toBe(true);
  expect(b.total).toBe(b.rows.length);
  expect(ids(await paid(ladder, { ...any, q: "bitcoin" }))).toContain("KXBTCD-26DEC2217-T47");
  expect((await paid([rung(38, 99), rung(47, 88)], { pays_max: 1.05, pays_min: 1 })).rows).toEqual([]);   // still nothing under 1.1x
});
