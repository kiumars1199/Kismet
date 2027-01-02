// Dec 26: "jmu +6.5" in Check a bet offered "James Madison to win by 7 or more points". +6.5 is the other bet: they win, or lose by 6 or less, which on
// Kalshi is No on "Pittsburgh wins by over 6.5".
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { buildStore } from "@/lib/data/store";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { searchParlayBets } from "@/lib/data/parlaySearch";

const NOW = Date.parse("2026-12-26T14:00:00Z") / 1000;
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (ticker: string, title: string, label: string, topic: string, ask: number) => [ticker, title, label, topic, ticker.split("-")[0], ask - 2, ask, ask, 50, NOW + 5 * 86_400, NOW + 8 * 3600];
const N = "Cincinnati vs Indianapolis", C = "James Madison vs Pittsburgh", Y = "New York G vs New York J";
const rows = [
  row("KXNFLGAME-26DEC26CININD-CIN", N, "Cincinnati", "sports.nfl", 80), row("KXNFLGAME-26DEC26CININD-IND", N, "Indianapolis", "sports.nfl", 21),
  ...[3, 7, 10].map((x) => row(`KXNFLSPREAD-26DEC26CININD-CIN${x}`, `${N}: Spread`, `Cincinnati wins by over ${x}.5 points`, "sports.nfl", 70 - 3 * x)),
  row("KXNFLSPREAD-26DEC26CININD-IND3", `${N}: Spread`, "Indianapolis wins by over 3.5 points", "sports.nfl", 15),
  row("KXNFL1HSPREAD-26DEC26CININD-CIN7", `${N}: 1st Half Spread`, "Cincinnati wins by over 7.5 points", "sports.nfl", 40),
  row("KXNFLTEAMTOTAL-26DEC26CININD-IND8", `${N}: Team Total`, "Indianapolis over 7.5 points", "sports.nfl", 94),
  row("KXNCAAFSPREAD-26DEC26JMUPITT-JMU7", `${C}: Spread`, "James Madison wins by over 6.5 points", "sports.cfb", 55),
  row("KXNCAAFSPREAD-26DEC26JMUPITT-PITT7", `${C}: Spread`, "Pittsburgh wins by over 6.5 points", "sports.cfb", 16),
  row("KXNFLSPREAD-26DEC27NYGNYJ-NYG3", `${Y}: Spread`, "New York G wins by over 3.5 points", "sports.nfl", 45),
  row("KXNFLSPREAD-26DEC27NYGNYJ-NYJ3", `${Y}: Spread`, "New York J wins by over 3.5 points", "sports.nfl", 25),
  row("KXNCAAFSPREAD-26DEC26MSUPUR-MSU3", "Michigan St. vs Purdue: Spread", "Michigan St. wins by over 3.5 points", "sports.cfb", 45),
  row("KXNFLGAME-26DEC28ARINO-ARI", "Arizona vs New Orleans", "Arizona", "sports.nfl", 28), row("KXNFLGAME-26DEC28ARINO-NO", "Arizona vs New Orleans", "New Orleans", "sports.nfl", 73),
  row("KXNFLTEAMTOTAL-26DEC28ARINO-ARI36", "Arizona vs New Orleans: Team Total", "Arizona over 35.5 points", "sports.nfl", 3),
  row("KXNFLRSHYDS-26DEC28ARINO-AK30", "Arizona vs New Orleans: Rushing Yards", "Alvin Kamara: 30+", "sports.nfl", 40),
  row("KXNBASPREAD-26DEC26OKCDEN-OKC5", "Oklahoma City vs Denver: Spread", "Oklahoma City wins by over 5.5 points", "sports.nba", 45),
];
const store = buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never);
const ks = buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: NOW }, rows } as never), store);
const find = (q: string) => kalshiWordHits(ks, q).map((h) => h.question);

it("minus: the team wins by more than that", () => {
  for (const q of ["bengals -7.5", "cincinnati -7.5", "Bengals -7.5 spread", "bengals −7.5", "-7.5 bengals", "colts bengals -7.5"]) expect(find(q)[0], q).toBe(`${N}: Cincinnati to win by 8 or more points`);
  expect(find("jmu -6.5")).toEqual([`${C}: James Madison to win by 7 or more points`]);
});
it("plus: the other team doesn't win by more than that", () => {
  for (const q of ["colts +7.5", "indianapolis +7.5", "bengals colts +7.5"]) expect(find(q)[0], q).toBe(`${N}: Cincinnati not to win by 8 or more points`);
  expect(find("jmu +6.5")).toEqual([`${C}: Pittsburgh not to win by 7 or more points`]);
});
it("a line Kalshi doesn't have: the nearest ones, on the same side", () => {
  expect(find("colts +8.5").slice(0, 2)).toEqual([`${N}: Cincinnati not to win by 8 or more points`, `${N}: Cincinnati not to win by 11 or more points`]);
  expect(find("bengals -4")[0]).toBe(`${N}: Cincinnati to win by 4 or more points`);
});
it("a half only when it is typed", () => {
  expect(find("bengals -7.5 1st half")).toEqual([`${N}: Cincinnati to win by 8 or more points in the 1st half`]);
  expect(find("bengals -7.5").join()).not.toContain("half");
});
it("a name written short, or longer than Kalshi's", () => {
  expect(find("michigan state -3.5")).toEqual(["Michigan St. vs Purdue: Michigan St. to win by 4 or more points"]);
  expect(find("okc -5.5")).toEqual(["Oklahoma City vs Denver: Oklahoma City to win by 6 or more points"]);
  expect(find("nuggets +5.5")).toEqual(["Oklahoma City vs Denver: Oklahoma City not to win by 6 or more points"]);
});
it("two teams of one city go by their names; the city alone picks neither", () => {
  expect(find("jets +3.5")).toEqual(["New York Giants vs New York Jets: New York Giants not to win by 4 or more points"]);
  expect(find("giants -3.5")).toEqual(["New York Giants vs New York Jets: New York Giants to win by 4 or more points"]);
});
it("in words: \"to win by 8\" is 8 or more", () => {
  for (const q of ["bengals to win by 8", "bengals by 8", "bengals win by 8 or more", "cincinnati by 8+", "bengals to win by more than 7", "bengals by at least 8 points", "colts bengals by 8"])
    expect(find(q)[0], q).toBe(`${N}: Cincinnati to win by 8 or more points`);
  expect(find("bengals by 4")[0]).toBe(`${N}: Cincinnati to win by 4 or more points`);
  // the losing side, or a "not": no line is read, so the side is never turned round
  for (const q of ["colts to lose by 8", "bengals not to win by 8"]) expect(find(q).some((t) => t.includes("Indianapolis to win by")), q).toBe(false);
});
it("who beats whom: the team named first wins, not the one next to the number", () => {
  for (const q of ["bengals beat colts by 8", "bengals over colts by 8", "bengals to beat the colts by 8", "will bengals beat colts by 8", "bengals beating colts by 8", "bengals defeat colts by 8", "bengals win against colts by 8", "bengals beat indianapolis -7.5"])
    expect(find(q)[0], q).toBe(`${N}: Cincinnati to win by 8 or more points`);
  expect(find("colts beat bengals by 4")[0]).toBe(`${N}: Indianapolis to win by 4 or more points`);
  expect(find("bengals vs colts by 8").join()).not.toContain("to win by");   // by whom? The game itself, as "bengals vs colts" lists it
  expect(find("bengals vs colts -7.5").join()).not.toContain("not to win by");
});
it("the parlay builder's search too", () => {
  const legs = (q: string) => searchParlayBets(store, q, ks).map((b) => b.title);
  expect(legs("jmu +6.5")).toEqual([`${C}: Pittsburgh not to win by 7 or more points`]);
  expect(legs("bengals -7.5")[0]).toBe(`${N}: Cincinnati to win by 8 or more points`);
  expect(legs("bengals")[0]).toBe("Cincinnati to beat Indianapolis");
});
it("no spread on that game: who wins it, not a bet with a 3 in it", () => {
  for (const q of ["saints -3", "cardinals +3"]) {
    expect(find(q).slice(0, 2).sort(), q).toEqual(["Arizona to beat New Orleans", "New Orleans to beat Arizona"]);
    expect(searchParlayBets(store, q, ks).slice(0, 2).map((b) => b.title).sort(), q).toEqual(["Arizona to beat New Orleans", "New Orleans to beat Arizona"]);
  }
});
it("a search as long as the box allows, with a spread in it, still answers", () => {
  expect(find(`${"abcdefg ".repeat(14)}+6.5`)).toEqual([]);
  expect(find(`${"abcdefg ".repeat(14)}o44.5`)).toEqual([]);
});
it("odds and plain searches are as before", () => {
  expect(find("colts")[0]).toBe("Cincinnati to beat Indianapolis");
  expect(find("colts +350").join()).not.toContain("not to win by");
});
