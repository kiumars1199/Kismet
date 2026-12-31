// Today shows each bet's likelier side. With a line typed that was often the opposite of the search: "tre jones over 14.5" gave "Not Tre Jones: 15+", and
// "lakers -5.5" gave "Not Los Angeles Lakers wins by over 5.5" (Dec 29, that day's real bets).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const state = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows: state.rows, fetchedAt: SCAN }) }));

const { kalshiListBody } = await import("@/lib/data/respond");
const { _resetKalshiHome } = await import("@/lib/data/kalshi-home");
const { getStore } = await import("@/lib/data/store");
const { defaultState } = await import("@/lib/filters/state");

const row = (ticker: string, title: string, label: string, ask: number, topic = "sports.nba"): Tuple => [ticker, title, label, topic, ticker.split("-")[0], ask - 1, ask, ask, 1000, SCAN + 36000] as unknown as Tuple;
beforeEach(() => {
  state.rows = [
    row("KXNBASPREAD-26DEC22HOULAL-LAL5", "Houston vs Los Angeles Lakers: Spread", "Los Angeles Lakers wins by over 5.5 points", 31),
    row("KXNBASPREAD-26DEC22HOULAL-LAL2", "Houston vs Los Angeles Lakers: Spread", "Los Angeles Lakers wins by over 2.5 points", 40),
    row("KXNBASPREAD-26DEC22HOULAL-HOU5", "Houston vs Los Angeles Lakers: Spread", "Houston wins by over 5.5 points", 42),
    row("KXNBATOTAL-26DEC22CHIATL-229", "Chicago vs Atlanta: Total Points", "Over 229.5 points", 60),
    row("KXNBAPTS-26DEC22CHIATL-CHITJONES30-15", "Chicago vs Atlanta: Points", "Tre Jones: 15+", 34),
    row("KXNBAGAME-26DEC22BOSMIA-BOS", "Boston vs Miami", "Boston", 36),
    row("KXNBAGAME-26DEC22BOSMIA-MIA", "Boston vs Miami", "Miami", 66),
    row("KXBTCD-26DEC2217-T46999.99", "Bitcoin price today at 5pm EST?", "$47,000 or above", 30, "crypto.bitcoin"),
    row("KXCPIYOY-27JAN-T3.2", "CPI YoY in January", "Above 3.2%", 36, "finance.inflation"),
    row("KXAAAGASW-27JAN04-3.32", "US gas prices this week", "Above 3.3200", 40, "finance.commodities"),
    row("KXU3-27JAN-T4.5", "Unemployment rate in January?", "Above 4.5%", 70, "finance.jobs"),
  ];
  _resetKalshiHome();
});
const today = async (q: string, more: object = {}) => {
  const b = (await kalshiListBody(await getStore(), { ...defaultState(), view: "flags", strict_tier: true, venue: "kalshi", q, ...more }, "pro", "s"))!;
  return b.rows.map((r) => r.side.outcome);
};

// Dec 31, on that day's real bets: "arsenal draw" gave "Arsenal vs Brentford: not a draw", "real madrid or draw" only the draw, and "not chiefs" the Chiefs to win
describe("a draw, a team not to win, a team not to lose", () => {
  beforeEach(() => {
    const at = "KXEPLGAME-26DEC22ARSBRE", g = "Arsenal vs Brentford";
    state.rows = [
      row(`${at}-ARS`, g, "Arsenal", 62, "sports.soccer"), row(`${at}-BRE`, g, "Brentford", 16, "sports.soccer"), row(`${at}-TIE`, g, "Tie", 24, "sports.soccer"),
      row("KXSB-27-KC", "Pro Football Champion", "Kansas City", 20, "sports.nfl"),
    ];
    _resetKalshiHome();
  });
  it.each([
    ["arsenal draw", ["Tie"]], ["arsenal to draw", ["Tie"]], ["soccer draws", ["Tie"]], ["arsenal not a draw", ["Not Tie"]],
    ["arsenal or draw", ["Not Brentford"]], ["arsenal to win or tie", ["Not Brentford"]], ["arsenal won't lose", ["Not Brentford"]],
    ["not arsenal", ["Not Arsenal"]], ["arsenal not to win", ["Not Arsenal"]], ["arsenal lose", ["Brentford"]],
    ["chiefs not to win super bowl", ["Not Kansas City"]], ["chiefs don't win the super bowl", ["Not Kansas City"]], ["chiefs win super bowl", ["Kansas City"]],
  ])("%s", async (q, sides) => { expect(await today(q)).toEqual(sides); });
});

describe("Today shows the side of the line typed", () => {
  it.each([
    ["lakers -5.5", "Los Angeles Lakers wins by over 5.5 points"],
    ["lakers +5.5", "Not Houston wins by over 5.5 points"],
    ["rockets -5.5", "Houston wins by over 5.5 points"],
    ["rockets +5.5", "Not Los Angeles Lakers wins by over 5.5 points"],
    ["tre jones over 14.5", "Tre Jones: 15+"],
    ["tre jones 15+", "Tre Jones: 15+"],
    ["tre jones 15 points", "Tre Jones: 15+"],
    ["tre jones under 14.5", "Not Tre Jones: 15+"],
    ["bulls hawks over 229.5", "Over 229.5 points"],
    ["bulls hawks under 229.5", "Not Over 229.5 points"],
    ["bulls hawks u229.5", "Not Over 229.5 points"],
    ["bitcoin above 47000", "$47,000 or above"],
    ["bitcoin over 47000", "$47,000 or above"],
    ["bitcoin under $47k", "Not $47,000 or above"],
    ["bitcoin under 47,000", "Not $47,000 or above"],
    ["bitcoin under 47000", "Not $47,000 or above"],
  ])("%s", async (q, side) => { expect(await today(q)).toEqual([side]); });

  it.each([
    ["celtics win", "Boston"],
    ["will the celtics win", "Boston"],
    ["celtics ml", "Boston"],
    ["celtics lose", "Miami"],
    ["celtics won't win", "Not Boston"],
    ["celtics beat heat", "Boston"],
  ])("who wins: %s", async (q, side) => { expect(await today(q)).toEqual([side]); });

  it("no line typed: the likelier side, as before", async () => {
    expect(await today("tre jones")).toEqual(["Not Tre Jones: 15+"]);
    expect(await today("bitcoin")).toEqual(["Not $47,000 or above"]);
  });
  it("a payout or a chance is not a line", async () => {
    expect(await today("tre jones under 2x")).toEqual(["Not Tre Jones: 15+"]);
    expect(await today("tre jones over 60%")).toEqual(["Not Tre Jones: 15+"]);
  });
  it("outside the payout range picked, the opposite side does not stand in for it", async () => {
    expect(await today("tre jones over 14.5", { pays_min: 1.1, pays_max: 1.5 })).toEqual([]);
  });
});

describe("a number about the economy (Dec 30)", () => {
  it.each([
    ["inflation over 3.2%", ["Above 3.2%"]], ["inflation above 3.2%", ["Above 3.2%"]], ["cpi under 3.2%", ["Not Above 3.2%"]],
    ["unemployment below 4.5%", ["Not Above 4.5%"]], ["unemployment at most 4.5%", ["Not Above 4.5%"]], ["unemployment over 4.5%", ["Above 4.5%"]],
    ["inflation 3.2%", ["Not Above 3.2%"]],   // no way said: the likelier side, as before
    ["inflation over 60%", ["Not Above 3.2%"]],   // a win chance, not a line
  ])("'%s'", async (q, want) => { expect(await today(q)).toEqual(want); });
});

it.each(["gasoline", "gasoline prices", "price of gasoline"])("'%s' finds the gas price bets (Dec 30)", async (q) => { expect(await today(q)).toEqual(["Not Above 3.3200"]); });

it("Check a bet reads \"don't win\" as No too", async () => {
  const { askedIndex } = await import("@/lib/check/kalshi-find");
  expect(["chiefs don't win super bowl", "chiefs dont win super bowl", "chiefs win super bowl"].map(askedIndex)).toEqual([1, 1, undefined]);
});
