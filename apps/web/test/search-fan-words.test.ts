// Dec 26: a fan's words for Kalshi's. "arsenal draw", "kelce catches", "lebron boards", "pantoja by knockout" and "who is playing tonight" found nothing,
// and the parlay builder listed "not Travis Kelce" first for "kelce td".
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";
import { kalshiWordHits } from "@/lib/check/kalshi-find";

const NOW = Date.parse("2026-12-26T14:00:00Z") / 1000;
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (ticker: string, title: string, label: string, topic: string, ask: number) => [ticker, title, label, topic, ticker.split("-")[0], ask - 2, ask, ask, 50, NOW + 5 * 86_400, NOW + 8 * 3600];
const A = "Arsenal vs Chelsea", N = "Kansas City vs Denver", L = "Los Angeles L vs Boston", U = "Pantoja vs Royval", EPL = "sports.soccer.premier-league";
const rows = [
  row("KXEPLGAME-26DEC27ARSCFC-ARS", A, "Arsenal", EPL, 50), row("KXEPLGAME-26DEC27ARSCFC-CFC", A, "Chelsea", EPL, 24), row("KXEPLGAME-26DEC27ARSCFC-TIE", A, "Tie", EPL, 27),
  row("KXNFLGAME-26DEC26KCDEN-KC", N, "Kansas City", "sports.nfl", 62), row("KXNFLTOTAL-26DEC26KCDEN-44", `${N}: Total Points`, "Over 43.5 points scored", "sports.nfl", 40),
  row("KXNFLANYTD-26DEC26KCDEN-TK", `${N}: Anytime Touchdown`, "Travis Kelce", "sports.nfl", 35), row("KXNFLREC-26DEC26KCDEN-TK5", `${N}: Receptions`, "Travis Kelce: 5+", "sports.nfl", 45),
  row("KXNFLPASSTDS-26DEC26KCDEN-PM2", `${N}: Passing Touchdowns`, "Patrick Mahomes: 2+", "sports.nfl", 45),
  row("KXNBAREB-26DEC26LALBOS-LJ8", `${L}: Rebounds`, "LeBron James: 8+", "sports.nba", 44), row("KXNCAAF-27-OSU", "College Football Playoff Championship", "Ohio St.", "sports.cfb", 20),
  row("KXUFCMOV-27JAN03AAABBB-AAAKO", `${U}: Method of Victory`, "Alexandre Pantoja wins by KO/TKO/DQ", "sports.ufc", 20),
];
const store = buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never);
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as never), ks = buildKalshiHomeStore(ix, store);
const check = (q: string) => kalshiWordHits(ks, q).map((h) => h.question), parlay = (q: string) => searchParlayBets(store, q, ks).map((b) => b.title);
const all = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => `${r.title}: ${r.subtitle ?? ""}`);

it.each([["Check a bet", check], ["All bets", all], ["the parlay builder", parlay]] as const)("%s knows a fan's word for it", (_, find) => {
  for (const [q, first] of [
    ["draw", /draw|tie/i], ["arsenal draw", /draw|tie/i], ["will arsenal draw?", /draw|tie/i], ["kelce catches", /Receptions/i], ["kelce 5 catches", /Receptions/i], ["mahomes 2 td passes", /Passing Touchdowns/i],
    ["lebron boards", /Rebounds/i], ["pantoja by knockout", /KO/], ["cfp", /College Football Playoff/], ["who is playing tonight", /./], ["what games are on today?", /./],
  ] as const) expect(find(q)[0], q).toMatch(first);
});
it("the parlay builder lists the bet itself before its No, unless a No was typed", () => {
  expect(parlay("kelce td")[0]).toBe(`${N}: Anytime Touchdown: Travis Kelce`);
  expect(parlay("kelce no td")[0]).toBe(`${N}: Anytime Touchdown: not Travis Kelce`);
  expect(parlay("kelce catches")[0]).toContain("5 or more");
  expect(parlay("kelce under 5 catches")[0]).toContain("4 or fewer");
  expect(parlay("chiefs 43.5")[0]).toContain("43 or fewer");   // a total with no side typed: the likelier one, as before
});
