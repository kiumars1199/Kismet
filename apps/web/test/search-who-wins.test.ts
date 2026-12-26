// Dec 26: "will the colts win" and "colts ml" offered the Bengals first (the likelier team), "colts lose", "colts upset bengals" and "chase to score"
// found nothing, and the parlay builder listed "79 or fewer" first for "taylor over 80".
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { buildStore } from "@/lib/data/store";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { searchParlayBets } from "@/lib/data/parlaySearch";

const NOW = Date.parse("2026-12-26T14:00:00Z") / 1000, T = "Cincinnati vs Indianapolis", Y = "New York G vs New York J", S = "Arsenal vs Chelsea";
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (ticker: string, title: string, label: string, topic: string, ask: number) => [ticker, title, label, topic, ticker.split("-")[0], ask - 2, ask, ask, 50, NOW + 5 * 86_400, NOW + 8 * 3600];
const rows = [
  row("KXNFLGAME-26DEC26CININD-CIN", T, "Cincinnati", "sports.nfl", 80), row("KXNFLGAME-26DEC26CININD-IND", T, "Indianapolis", "sports.nfl", 21),
  ...[3, 7].map((x) => row(`KXNFLSPREAD-26DEC26CININD-CIN${x}`, `${T}: Spread`, `Cincinnati wins by over ${x}.5 points`, "sports.nfl", 70 - 3 * x)),
  row("KXNFLSPREAD-26DEC26CININD-IND3", `${T}: Spread`, "Indianapolis wins by over 3.5 points", "sports.nfl", 15),
  row("KXNFLTOTAL-26DEC26CININD-48", `${T}: Total Points`, "Over 47.5 points scored", "sports.nfl", 40),
  row("KXNFLRSHYDS-26DEC26CININD-JT80", `${T}: Rushing Yards`, "Jonathan Taylor: 80+", "sports.nfl", 28),
  row("KXNFLANYTD-26DEC26CININD-JC", `${T}: Anytime Touchdown`, "Ja'Marr Chase", "sports.nfl", 55),
  row("KXNFLGAME-26DEC27NYGNYJ-NYG", Y, "New York G", "sports.nfl", 60), row("KXNFLGAME-26DEC27NYGNYJ-NYJ", Y, "New York J", "sports.nfl", 41),
  row("KXEPLGAME-26DEC27ARSCFC-ARS", S, "Arsenal", "sports.soccer.premier-league", 55), row("KXEPLGAME-26DEC27ARSCFC-CFC", S, "Chelsea", "sports.soccer.premier-league", 22),
  row("KXEPLGAME-26DEC27ARSCFC-TIE", S, "Tie", "sports.soccer.premier-league", 25),
];
const store = buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never);
const ks = buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: NOW }, rows } as never), store);
const check = (q: string) => kalshiWordHits(ks, q).map((h) => h.question), parlay = (q: string) => searchParlayBets(store, q, ks).map((b) => b.title);
const COLTS = "Indianapolis to beat Cincinnati", BENGALS = "Cincinnati to beat Indianapolis";

it.each([["Check a bet", check], ["the parlay builder", parlay]] as const)("%s: the team named is the one offered", (_, find) => {
  for (const q of ["will the colts win", "colts win", "colts to win outright", "colts ml", "colts moneyline", "colts win today?", "colts beat bengals", "colts to beat the bengals", "colts over bengals", "colts upset bengals", "bengals lose", "bengals to lose", "bengals lose to colts"])
    expect(find(q)[0], q).toBe(COLTS);
  for (const q of ["bengals win", "bengals beat colts", "colts lose", "colts lose to bengals", "will the colts lose"]) expect(find(q)[0], q).toBe(BENGALS);
  for (const q of ["colts lose", "colts lose to bengals"]) expect(find(q), q).toEqual([BENGALS]);   // nothing on the other side under it
  expect(find("bengals won't win")).toEqual([`${T}: Cincinnati not to win`]);
  expect(find("jets win")[0]).toBe("New York Jets to beat New York Giants");
  expect(find("giants lose")[0]).toBe("New York Jets to beat New York Giants");
  expect(find("chelsea lose")).toEqual(["Arsenal to beat Chelsea"]);   // never the draw
});
it("to cover is that team's own spread", () => {
  expect(check("colts to cover")[0]).toBe(`${T}: Indianapolis to win by 4 or more points`);
  expect(check("bengals cover the spread")[0]).toBe(`${T}: Cincinnati to win by 8 or more points`);   // of its lines, the one nearest even
});
it("two teams, or none, before the word: no side is guessed", () => {
  for (const q of ["bengals colts ml", "who wins bengals colts", "bengals vs colts winner"]) expect(check(q)[0], q).toBe(BENGALS);   // the likelier, as before
  expect(check("new york win").sort()).toEqual(["New York Giants to beat New York Jets", "New York Jets to beat New York Giants"]);
  expect(check("colts over 47.5")).toEqual([`${T}: 48 or more points`]);
});
it("players and totals: the side typed first, in both", () => {
  for (const find of [check, parlay]) {
    expect(find("chase to score")[0]).toMatch(/Touchdown: Ja'Marr Chase$/);
    expect(find("chase won’t score")[0]).toMatch(/not Ja'Marr Chase$/);
    for (const q of ["taylor over 80", "taylor 80+"]) expect(find(q)[0], q).toContain("80 or more");
    expect(find("taylor under 80")[0]).toContain("79 or fewer");
    expect(find("bengals colts under 47.5")[0]).toBe(`${T}: 47 or fewer points`);
  }
});
