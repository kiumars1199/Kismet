// Jan 2, Polymarket's bets: "49ers" and "panthers" began a parlay with Charlotte's and Georgia State's college games, "sixers" with cricket's Sydney Sixers,
// and "niners" on All bets with a signing.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import { gameNicknamed } from "@/lib/kalshiTeams";
import type { StoreMarket } from "@/lib/types";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets"), base = file.markets.find((m: { question: string }) => m.question === "Colts vs. Texans");
const game = (a: string, b: string, niche: string, hours: number, event = `${a} vs. ${b}`): StoreMarket => {
  const m = { ...base, id: a, event_id: a, slug: a.toLowerCase().replace(/ /g, ""), niche, market_type: "moneyline", question: event, event, tags: [], starts_at: null, closes_at: file.meta.scanned_at + hours * 3600, hours_to_close: hours,
    sides: [a, b].map((outcome, i) => ({ ...base.sides[i], outcome })) };
  return { ...m, best: m.sides[1] };
};
const markets = [
  game("Charlotte 49ers", "Florida Atlantic Owls", "ncaab", 5), game("Eagles", "49ers", "nfl", 20),
  game("Georgia State Panthers", "Southern Miss Golden Eagles", "ncaab", 5), game("Seahawks", "Panthers", "nfl", 20),
  game("Melbourne Renegades", "Sydney Sixers", "cricket", 5, "Big Bash League: Melbourne Renegades vs Sydney Sixers"), game("76ers", "Bucks", "nba", 20),
];
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: { ...file, markets }, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);
const parlay = (q: string) => searchParlayBets(store, q, undefined, "polymarket")[0]?.leg.question;
const all = (q: string) => apply(store, FilterState.parse({ q, view: "markets", group_by_event: false, win_prob_min: 0 })).rows[0]?.market.question;

it.each([["49ers", "Eagles vs. 49ers"], ["niners", "Eagles vs. 49ers"], ["panthers", "Seahawks vs. Panthers"], ["sixers", "76ers vs. Bucks"]])("%s begins with that team's game", (q, want) => {
  expect(parlay(q)).toBe(want);
  expect(all(q)).toBe(want);
});
it("the other team, named in full, is still found first", () => {
  expect(parlay("charlotte 49ers")).toBe("Charlotte 49ers vs. Florida Atlantic Owls");
  expect(parlay("georgia state panthers")).toBe("Georgia State Panthers vs. Southern Miss Golden Eagles");
  expect(parlay("sydney sixers")).toMatch(/Sydney Sixers/);
});
it("only a professional team's nickname counts", () => {
  expect(gameNicknamed({ niche: "ncaab", event: "Charlotte 49ers vs. Florida Atlantic Owls" }, ["49ers"])).toBe(false);
  expect(gameNicknamed({ niche: "nhl", event: "Toronto Maple Leafs vs. Los Angeles Kings" }, ["kings"])).toBe(true);
  expect(gameNicknamed({ niche: "nhl", event: "Toronto Maple Leafs vs. Los Angeles Kings" }, ["angeles"])).toBe(false);
});
