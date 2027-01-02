// Dec 26: "underdogs", "favorites tonight", "long shots" and "pays 3x" found nothing on Kalshi's list in All bets, though it shows every price.
import { describe, expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";

const NOW = Date.parse("2026-12-26T14:00:00Z") / 1000, TONIGHT = NOW + 6 * 3600, LATER = NOW + 3 * 86_400;
let vol = 1000;
const row = (ticker: string, title: string, label: string, topic: string, ask: number | null, start: number | null) =>
  [ticker, title, label, topic, ticker.split("-")[0], ask === null ? null : ask - 1, ask, ask, vol--, NOW + 5 * 86_400, start];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXNFLGAME-26DEC26CININD-CIN", "Cincinnati vs Indianapolis", "Cincinnati", "sports.nfl", 80, TONIGHT),
  row("KXNFLGAME-26DEC26CININD-IND", "Cincinnati vs Indianapolis", "Indianapolis", "sports.nfl", 21, TONIGHT),
  row("KXNFLGAME-26DEC29ARINO-ARI", "Arizona vs New Orleans", "Arizona", "sports.nfl", 28, LATER),
  row("KXNFLGAME-26DEC29ARINO-NO", "Arizona vs New Orleans", "New Orleans", "sports.nfl", 73, LATER),
  row("KXEPLGAME-26DEC26LEEAVL-LEE", "Leeds vs Aston Villa", "Leeds", "sports.soccer.premier-league", 30, TONIGHT),
  row("KXEPLGAME-26DEC26LEEAVL-TIE", "Leeds vs Aston Villa", "Tie", "sports.soccer.premier-league", 27, TONIGHT),
  row("KXEPLGAME-26DEC26LEEAVL-AVL", "Leeds vs Aston Villa", "Aston Villa", "sports.soccer.premier-league", 45, TONIGHT),
  row("KXNFLSPREAD-26DEC26CININD-CIN7", "Cincinnati vs Indianapolis: Spread", "Cincinnati wins by over 7.5 points", "sports.nfl", 52, TONIGHT),
  row("KXRIEMANN-28", "When will the Riemann hypothesis win the Millennium Prize?", "Before 2028", "other", 9, null),
  row("KXNOASK-28", "Will it snow in July?", "Before 2028", "other", null, null),
  row("KXAI-30-SSI", "Best AI company at the end of the decade?", "Safe Superintelligence", "other", 5, null),
] } as never);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 } as never, NOW).rows.map((r) => r.subtitle);

describe("searches about the price", () => {
  it("favorites and underdogs are the teams of a game, on who wins; under half can still be the favorite in soccer, and a draw is neither", () => {
    expect(find("favorites")).toEqual(["Cincinnati", "New Orleans", "Aston Villa"]);
    expect(find("underdogs")).toEqual(["Indianapolis", "Arizona", "Leeds"]);
  });
  it("with a day, a sport or a team", () => {
    expect(find("favorites tonight")).toEqual(["Cincinnati", "Aston Villa"]);
    expect(find("nfl underdogs")).toEqual(["Indianapolis", "Arizona"]);
    expect(find("colts underdog")).toEqual(["Indianapolis"]);
  });
  it("a chance or a payout goes by the price to buy; a bet nobody is selling has neither", () => {
    expect(find("long shots tonight")).toEqual(["Indianapolis", "Leeds", "Tie"]);
    expect(find("long shots")).toContain("Before 2028");
    expect(find("long shots")).toHaveLength(6);
    expect(find("nfl pays 3x")).toEqual(["Arizona"]);
  });
  it("\"safe bets\" is about the price, not a name with Safe in it; the name is still found by itself", () => {
    expect(find("safe bets")).toEqual(["Cincinnati"]);
    expect(find("safe")).toEqual(["Safe Superintelligence"]);
    expect(find("safe superintelligence")).toEqual(["Safe Superintelligence"]);
  });
  it("what the list can't tell still finds nothing", () => {
    expect(find("underdogs spread")).toEqual([]);
  });
});
