// Dec 30, Kalshi's own bets: "nfl mvp" began with A.J. Brown at 1% on Today, in the order of the players' codes, and with Jahmyr Gibbs at 3% on All bets,
// the most traded. Brock Purdy, at 66%, was sixth and fifth. "super bowl" on Today had San Francisco, the favorite, sixteenth.
import { expect, it } from "vitest";
import { buildSearch } from "@/lib/search/index";
import { likeliestFirst, isNamedAnswer } from "@/lib/search/favoritesFirst";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import type { KalshiIndexFile, StoreMarket } from "@/lib/types";

const bet = (ticker: string, question: string, outcome: string, yes: number, volume: number): StoreMarket => {
  const sides = [{ side_index: 0, outcome, ask: yes, win_prob: yes }, { side_index: 1, outcome: `Not ${outcome}`, ask: 1.01 - yes, win_prob: 1 - yes }];
  return { id: `kalshi:${ticker}`, kalshi_ticker: ticker, question, event: question, event_id: `kalshi:${ticker.replace(/-[^-]*$/, "")}`, category: "sports", niche: "nfl", tags: ["sports", "nfl"], market_type: "yes/no", volume, sides, best: sides[0], derived: {} } as unknown as StoreMarket;
};
const mvp = ([["ABRO", "A.J. Brown", 0.01, 10917], ["AJEA", "Ashton Jeanty", 0.01, 21470], ["BMAY", "Baker Mayfield", 0.01, 343624], ["BPUR", "Brock Purdy", 0.66, 4731436], ["JALL", "Josh Allen", 0.2, 4868852], ["JBUR", "Joe Burrow", 0.01, 5212901], ["JGIB", "Jahmyr Gibbs", 0.03, 6356736], ["JSMI", "Jaxon Smith-Njigba", 0.14, 5189583]] as const)
  .map(([t, n, p, v]) => bet(`KXNFLMVP-27-${t}`, "MVP Winner?", n, p, v));
const champ = ([["BUF", "Buffalo", 0.2, 19725192], ["CAR", "Carolina", 0.02, 11131307], ["CHI", "Chicago", 0.1, 23961287], ["LAR", "Los Angeles R", 0.01, 21175221], ["SF", "San Francisco", 0.29, 26479101]] as const)
  .map(([t, n, p, v]) => bet(`KXSB-27-${t}`, "Pro Football Champion", n, p, v));
const all = [...mvp, ...champ], ix = buildSearch(all, new Map());
const found = (q: string) => [...ix.find(q)!].sort((a, b) => b[1] - a[1]).map(([id]) => all.find((m) => m.id === id)!.sides[0]!.outcome);

it("Today: the likeliest name first", () => {
  expect(found("nfl mvp").slice(0, 4)).toEqual(["Brock Purdy", "Josh Allen", "Jaxon Smith-Njigba", "Jahmyr Gibbs"]);
  expect(found("super bowl").slice(0, 3)).toEqual(["San Francisco", "Buffalo", "Chicago"]);
  expect(found("super bowl")).toHaveLength(champ.length);
});
it("a name typed still finds that name alone", () => {
  expect(found("brown mvp")).toEqual(["A.J. Brown"]);
  expect(found("49ers super bowl")).toEqual(["San Francisco"]);
});
it("each question's names keep the places that question had", () => {
  const list = [["a", 1], ["b", 1], ["a", 9], [undefined, 50], ["b", 5]] as const;
  expect(likeliestFirst(list, ([g]) => g, ([, p]) => p)).toEqual([["a", 9], ["b", 5], ["a", 1], [undefined, 50], ["b", 1]]);
});
it.each([["KXNFLMVP-27-BPUR", "Brock Purdy", true], ["KXBTCD-27JAN0117-T37499.99", "$37,500 or above", false], ["KXNFLGAME-27JAN03SFSEA-SF", "San Francisco", false], ["KXX-27", "Yes", false]])("%s %s: a name among many: %s", (t, o, is) => {
  expect(isNamedAnswer(t, o)).toBe(is);
});
it("All bets: the likeliest name first, and the underdogs asked for are not", () => {
  const rows = mvp.map((m) => [m.kalshi_ticker, m.question, m.sides[0]!.outcome, "sports.nfl", "KXNFLMVP", Math.round(m.sides[0]!.ask * 100) - 1, Math.round(m.sides[0]!.ask * 100), null, m.volume, 2_000_000_000, null]);
  const list = indexFromFile({ meta: { fetched_at: 1_800_000_000 }, rows } as unknown as KalshiIndexFile);
  const names = (q: string) => searchKalshi(list, { q, page: 1, page_size: 50 }, 1_800_000_000).rows.map((r) => r.subtitle);
  expect(names("nfl mvp").slice(0, 4)).toEqual(["Brock Purdy", "Josh Allen", "Jaxon Smith-Njigba", "Jahmyr Gibbs"]);
  expect(names("underdogs mvp")[0]).not.toBe("Brock Purdy");
});
// Dec 30: put in order by the asking price, a name nobody wants, offered at 99%, stood above the favorite.
const unwanted = bet("KXNFLMVP-27-AAAA", "MVP Winner?", "Nobody Buys", 0.99, 1);
unwanted.sides[1]!.ask = 1;
it("a name offered high that nobody is buying is no favorite: Today", () => {
  const ms = [unwanted, ...mvp], names = [...buildSearch(ms, new Map()).find("nfl mvp")!].sort((a, b) => b[1] - a[1]).map(([id]) => ms.find((m) => m.id === id)!.sides[0]!.outcome);
  expect(names[0]).toBe("Brock Purdy");
  expect(names.indexOf("Nobody Buys")).toBeGreaterThan(names.indexOf("Jahmyr Gibbs"));
});
it.each([0, null])("a name offered high that nobody is buying is no favorite: All bets, bid %s", (bid) => {
  const row = (t: string, n: string, b: number | null, a: number, v: number) => [t, "MVP Winner?", n, "sports.nfl", "KXNFLMVP", b, a, null, v, 2_000_000_000, null];
  const rows = [row("KXNFLMVP-27-AAAA", "Nobody Buys", bid, 99, 9e6), row("KXNFLMVP-27-JALL", "Josh Allen", 19, 20, 500), row("KXNFLMVP-27-BPUR", "Brock Purdy", 65, 66, 400)];
  const list = indexFromFile({ meta: { fetched_at: 1_800_000_000 }, rows } as unknown as KalshiIndexFile);
  expect(searchKalshi(list, { q: "nfl mvp", page: 1, page_size: 50 }, 1_800_000_000).rows.map((r) => r.subtitle)).toEqual(["Brock Purdy", "Josh Allen", "Nobody Buys"]);
});
