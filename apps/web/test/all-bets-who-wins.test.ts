// Dec 27: with Kalshi picked, "lakers over celtics" led with a player's points and "chelsea to win" with Arsenal (more traded).
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";

const row = (t: string, title: string, sub: string, vol: number, topic: string, start: number | null = 1.9e9) => [t, title, sub, topic, t.split("-")[0], 40, 42, 41, vol, 2e9, start];
const N = "26DEC27LALBOS", ng = "Los Angeles L vs Boston", S = "26DEC28ARSCHE", sg = "Arsenal vs Chelsea";
const ix = indexFromFile({ meta: { fetched_at: 1 }, rows: [
  row("KXNBA-27-LAL", "Pro Basketball Champion", "Los Angeles L", 50000, "sports.nba", null),
  row("KXNBAGAME-26DEC30LALDEN-LAL", "Los Angeles L vs Denver", "Los Angeles L", 20000, "sports.nba", 1.9e9 + 3 * 86400),
  row(`KXNBAGAME-${N}-BOS`, ng, "Boston", 9500, "sports.nba"), row(`KXNBAGAME-${N}-LAL`, ng, "Los Angeles L", 9000, "sports.nba"),
  row(`KXNBAPTS-${N}-LALLJAMES23-25`, `${ng}: Points`, "LeBron James: 25+", 9900, "sports.nba"),
  row(`KXNBATOTAL-${N}-225`, `${ng}: Total Points`, "Over 224.5 points scored", 100, "sports.nba"),
  row(`KXEPLGAME-${S}-ARS`, sg, "Arsenal", 5000, "sports.soccer"), row(`KXEPLGAME-${S}-CHE`, sg, "Chelsea", 4000, "sports.soccer"), row(`KXEPLGAME-${S}-TIE`, sg, "Tie", 3000, "sports.soccer"),
  row("KXATPMATCH-26DEC28ALCSIN-SIN", "Alcaraz vs Sinner", "Jannik Sinner", 900, "sports.tennis"), row("KXATPMATCH-26DEC28ALCSIN-ALC", "Alcaraz vs Sinner", "Carlos Alcaraz", 800, "sports.tennis"),
] } as never);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, 1).rows.map((r) => r.ticker.replace("KX", ""));

it("one team over another starts with that team to win", () => {
  for (const q of ["lakers over celtics", "lakers beat celtics", "will the lakers beat the celtics?", "celtics lose to lakers"]) expect(find(q)[0], q).toBe(`NBAGAME-${N}-LAL`);
  expect(find("celtics over lakers")[0]).toBe(`NBAGAME-${N}-BOS`);
  expect(find("alcaraz to beat sinner")[0]).toBe("ATPMATCH-26DEC28ALCSIN-ALC");
});

it("a team to win starts with that team, its next game first", () => {
  expect(find("chelsea to win")[0]).toBe(`EPLGAME-${S}-CHE`);
  for (const q of ["lakers to win", "will the lakers win", "lakers ml"]) expect(find(q).slice(0, 2), q).toEqual([`NBAGAME-${N}-LAL`, "NBAGAME-26DEC30LALDEN-LAL"]);
});

it("two teams, a total or just a name: as it was", () => {
  expect(find("lakers celtics ml").sort()).toEqual([`NBAGAME-${N}-BOS`, `NBAGAME-${N}-LAL`]);
  expect(find("lakers celtics over")[0]).toBe(`NBATOTAL-${N}-225`);
  expect(find("arsenal chelsea")[0]).toBe(`EPLGAME-${S}-ARS`);
});
