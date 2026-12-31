// Dec 31: "ravens -3.5" in Check a bet and the header's search led with "Bengals to win, or lose by 3 in the 4th quarter", and "arsenal win or draw" with
// Arsenal to win: the side typed was read only on the first four bets found, and the bet asked for was not among them. On the fixture's games.
import { expect, it } from "vitest";
import { GET as check } from "@/app/api/check/search/route";
import { GET as suggest } from "@/app/api/suggest/route";

const names = async (get: (r: Request) => Promise<Response>, path: string, q: string): Promise<string[]> =>
  ((await (await get(new Request(`http://localhost${path}?q=${encodeURIComponent(q)}`))).json()) as { markets: { question: string }[] }).markets.map((m) => m.question);

it.each([["Check a bet", check, "/api/check/search"], ["the header's search", suggest, "/api/suggest"]] as const)("%s: a spread and a winner typed are that bet", async (_, get, path) => {
  const spread = await names(get, path, "denmark -1.5");
  expect(spread.length).toBeGreaterThan(0);
  for (const n of spread) expect(n).toMatch(/^Denmark to win by 2 or more/);
  for (const n of await names(get, path, "norway +1.5")) expect(n).toMatch(/^Norway to win, or lose by 1/);
  for (const [q, want] of [["texans moneyline", "Texans to beat Colts"], ["texans lose", "Colts to beat Texans"]]) expect(await names(get, path, q!), q).toEqual([want]);   // once, not twice
  const [dog] = await names(get, path, "nfl underdogs"), [fav] = await names(get, path, "nfl favorites");   // was a player's or a quarter's bet
  expect([dog, fav].sort()).toEqual(["Colts to beat Texans", "Texans to beat Colts"]);
  expect(await names(get, path, "nfl underdogs")).toHaveLength(1);
});

it("two teams typed: each one's game, in the order typed", async () => {
  for (const q of ["colts and norway", "colts or norway"]) {
    expect(await names(check, "/api/check/search", q), q).toEqual(["Colts to beat Texans", "Norway to beat Denmark"]);
  }
  expect(await names(check, "/api/check/search", "colts and nosuchteam")).toEqual([]);
});
