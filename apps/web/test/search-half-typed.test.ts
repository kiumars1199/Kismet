// Dec 29: the box asks at every letter. "tottenham" had its games, "tottenham h" nothing, until the last letter of "hotspur" was typed; "borussia d",
// "fc bar" and "fighting ir" had nothing all the way. A name still being typed is finished when nothing else is found.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";
import { finished } from "@/lib/search/finish";

const NOW = Date.parse("2026-12-29T11:00:00Z") / 1000, START = NOW + 10 * 3600, tz = "America/New_York";
beforeAll(() => { vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] }); });
afterAll(() => { vi.useRealTimers(); });

const GAMES: [string, string, string][] = [
  ["KXEPLGAME", "Tottenham vs Brighton", "sports.soccer.premier-league"], ["KXEPLGAME", "Arsenal vs Fulham", "sports.soccer.premier-league"], ["KXBUNDESLIGAGAME", "Dortmund vs Mainz", "sports.soccer.bundesliga"],
  ["KXLALIGAGAME", "Barcelona vs Espanyol", "sports.soccer.la-liga"], ["KXSERIEAGAME", "Inter vs Sassuolo", "sports.soccer"], ["KXSERIEAGAME", "Milan vs Monza", "sports.soccer"],
  ["KXNCAAFGAME", "Notre Dame vs Iowa", "sports.cfb"], ["KXDARTSMATCH", "Michael van Gerwen vs Ryan Joyce", "sports.other"], ["KXNFLGAME", "Kansas City vs Los Angeles C", "sports.nfl"],
];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: GAMES.map(([series, title, topic], i) =>
  [`${series}-26DEC29G${i}-X`, title, title.split(" vs ")[0]!, topic, series, 45, 47, 46, 100 - i, START + 9e5, START]) } as never);
const ks = buildKalshiHomeStore(ix, buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));
const games = (q: string) => [new Set(kalshiWordHits(ks, q, { tz }).map((h) => ks.byId.get(h.id)!.question)), new Set(searchParlayBets(ks, q, ks).map((b) => ks.byId.get(b.leg.market_id)!.question))];

describe("every letter from the first word on keeps the game", () => {
  it.each([
    ["tottenham hotspur", 4, "Tottenham vs Brighton"], ["gunners", 4, "Arsenal vs Fulham"], ["borussia dortmund", 4, "Dortmund vs Mainz"], ["fc barcelona", 4, "Barcelona vs Espanyol"],
    ["inter milan", 5, "Inter vs Sassuolo"], ["ac milan", 4, "Milan vs Monza"], ["fighting irish", 4, "Notre Dame vs Iowa"], ["world darts championship", 4, "Michael van Gerwen vs Ryan Joyce"],
  ] as const)("%s", (full, from, game) => {
    for (let n = from; n <= full.length; n++) {
      if (full[n - 1] === " ") continue;
      for (const found of games(full.slice(0, n))) expect(found, full.slice(0, n)).toEqual(new Set([game]));
    }
  });
});

it("nothing is finished that was found, whole, or no name's start", () => {
  expect(games("milan")).toEqual([new Set(["Milan vs Monza"]), new Set(["Milan vs Monza"])]);
  expect(finished("borussia d")).toBe("borussia dortmund");
  expect(finished("football ton")).toBe("football tonight");
  for (const q of ["", "gun", "tonight", "gunners", "zzzz", "chiefs xyz", "gun control"]) expect(finished(q), q).toBeUndefined();
  expect(kalshiWordHits(ks, "zzzz qqq", { tz })).toEqual([]);
});
