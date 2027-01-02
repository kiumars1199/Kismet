// Dec 26: Kalshi sells a game's total at 223.5, 225.5, ... and a player's points at 20+, 25+. "blazers wizards over 224.5", the number on a sportsbook,
// found nothing in Check a bet or the parlay builder.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";
import { kalshiWordHits } from "@/lib/check/kalshi-find";

const NOW = Date.parse("2026-12-26T14:00:00Z") / 1000;
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (ticker: string, title: string, label: string, topic: string, ask: number) => [ticker, title, label, topic, ticker.split("-")[0], ask - 2, ask, ask, 50, NOW + 5 * 86_400, NOW + 8 * 3600];
const G = "Portland vs Washington", N = "Cincinnati vs Indianapolis";
const rows = [
  row("KXNBAGAME-26DEC26PORWAS-POR", G, "Portland", "sports.nba", 60),
  ...[219, 223, 225].map((x, i) => row(`KXNBATOTAL-26DEC26PORWAS-${x}`, `${G}: Total Points`, `Over ${x}.5 points`, "sports.nba", 58 - 6 * i)),
  ...[20, 25].map((x) => row(`KXNBAPTS-26DEC26PORWAS-AVDIJA${x}`, `${G}: Points`, `Deni Avdija: ${x}+`, "sports.nba", 90 - 2 * x)),
  row("KXNFLTOTAL-26DEC26CININD-47", `${N}: Total Points`, "Over 47.5 points", "sports.nfl", 48),
  row("KXNFLRSHYDS-26DEC26CININD-JT45", `${N}: Rushing Yards`, "Jonathan Taylor: 45+", "sports.nfl", 80),
  ...["Cincinnati", "Indianapolis"].map((t) => row(`KXNFLTEAMTOTAL-26DEC26CININD-${t.slice(0, 3).toUpperCase()}24`, `${N}: Team Total`, `${t} over 24.5 points`, "sports.nfl", 50)),
];
const store = buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never);
const ks = buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: NOW }, rows } as never), store);
const find = (q: string) => kalshiWordHits(ks, q).map((h) => h.question.replace(/^[^:]*: /, ""));

it("a total Kalshi doesn't sell: the nearest ones, on the side typed", () => {
  expect(find("blazers wizards over 224.5")).toEqual(["224 or more points", "226 or more points", "220 or more points"]);
  for (const q of ["blazers wizards u224.5", "portland washington under 224.5"]) expect(find(q), q).toEqual(["223 or fewer points", "225 or fewer points", "219 or fewer points"]);
  expect(find("blazers wizards over 223.5")).toEqual(["224 or more points"]);   // the exact one alone, as before
});
it("a player's number", () => {
  expect(find("avdija over 23.5 points")).toEqual(["Deni Avdija, 25 or more points"]);   // 20 is not near
  expect(find("avdija under 23.5 points")[0]).toBe("Deni Avdija, 24 or fewer points");
});
it("the game's total before a player's number, and one team's total only for that team", () => {
  expect(find("bengals colts over 46.5")[0]).toBe("48 or more points");
  expect(find("colts over 23.5")).toEqual(["Indianapolis to score 25 or more points"]);
});
it("a number far from any bet, or a name nothing has, still finds nothing", () => {
  for (const q of ["blazers wizards over 150", "zzyzx over 224.5", "over 224.5 zzyzx"]) expect(find(q), q).toEqual([]);
});
it("the parlay builder too", () => {
  expect(searchParlayBets(store, "blazers wizards over 224.5", ks).map((b) => b.title)[0]).toBe(`${G}: 224 or more points`);
});

it("a league and a number: its games' nearest totals, in Check a bet, the parlay builder and All bets, never a player's yards", () => {   // Jan 2: "nfl over 45.5" found nothing
  const base = buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never);
  const legs = (q: string) => searchParlayBets(base, q, ks).map((b) => b.title.replace(/^[^:]*: /, ""));
  const all = (q: string) => { const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as never); return searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => r.ticker); };
  expect(find("nfl over 46")).toEqual(["48 or more points"]);
  expect(find("nfl under 46")).toEqual(["47 or fewer points"]);
  expect(legs("nfl over 46")).toEqual(["48 or more points"]);
  expect(find("nba over 222")[0]).toBe("224 or more points");
  expect(all("nfl over 46")[0]).toBe("KXNFLTOTAL-26DEC26CININD-47");
  expect(find("nfl over 90")).toEqual([]);
});
