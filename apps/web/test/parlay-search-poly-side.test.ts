// Dec 31, Parlay's search on Polymarket's bets: "ravens -3.5" listed "Bengals to win, or lose by 3 or less", "lakers lose" began with the Lakers to win, and
// "arsenal win" never listed Arsenal to win: its list started at a 40% chance, by the side Kismet lists. On the fixture's games.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets");
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: file, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);
const found = (q: string) => searchParlayBets(store, q, undefined, "polymarket").map((b) => b.title);

it("a winner or a spread typed is that bet, and not its opposite", () => {
  expect(found("colts moneyline")).toEqual(["Colts to beat Texans"]);
  expect(found("colts lose")).toEqual(["Texans to beat Colts"]);
  const line = found("denmark -1.5");
  expect(line.length).toBeGreaterThan(0);
  for (const t of line) expect(t).toMatch(/^Denmark to win by 2 or more/);
});
it("a team typed alone: its win, then the other side", () => {
  expect(found("colts").slice(0, 2)).toEqual(["Colts to beat Texans", "Texans to beat Colts"]);
  expect(found("texans").slice(0, 2)).toEqual(["Texans to beat Colts", "Colts to beat Texans"]);
});
it("underdogs and favorites: that team of each game, never both", () => {
  const ask = (b: { leg: { ask: number } }) => b.leg.ask, get = (q: string) => searchParlayBets(store, q, undefined, "polymarket");
  const [dog, ...dogs] = get("nfl underdogs"), [fav, ...favs] = get("nfl favorites");
  expect([dogs, favs]).toEqual([[], []]);   // the fixture's one NFL game
  expect(ask(dog!)).toBeLessThan(ask(fav!));
  expect([dog!.title, fav!.title].sort()).toEqual(["Colts to beat Texans", "Texans to beat Colts"]);
});
it("two teams typed: each one's bets", () => {
  for (const q of ["colts and denmark", "colts, denmark", "colts denmark parlay"]) {
    const t = found(q);
    expect(t[0], q).toBe("Colts to beat Texans");
    expect(t.some((x) => /^Denmark/.test(x)), q).toBe(true);
  }
  expect(found("colts and nosuchteam")).toEqual([]);
});
