// Dec 27: a player's numbers in box-score letters ("lebron pra", "judge hr", "mcdavid sog") found nothing in any search: Kalshi writes them out.
import { expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
const row = (t: string, title: string, sub: string, ask: number, niche = "sports.nfl", h = 0) => [t, title, sub, niche, t.split("-")[0], ask - 2, ask, ask - 1, 500, NOW + 90_000 + h * 3600, NOW + 20_000 + h * 3600];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
 ...([["NBAPTS","Points","LeBron James: 25+"],["NBAREB","Rebounds","LeBron James: 8+"],["NBAAST","Assists","LeBron James: 8+"],["NBA3PT","Threes","Stephen Curry: 4+"],["NBAPRA","Points + Rebounds + Assists","LeBron James: 40+"],["NBAPR","Points + Rebounds","LeBron James: 33+"],["NBARA","Rebounds + Assists","LeBron James: 15+"],["NBA2D","Double Double","LeBron James"],["NBA3D","Triple Double","LeBron James"],["NBASTL","Steals","LeBron James: 2+"],["NBABLK","Blocks","LeBron James: 2+"]] as const).map(([k,t,l])=>row("KX"+k+"-26DEC27GSWLAL-X","Golden State vs Los Angeles L: "+t,l,45,"sports.nba")),
 ...([["NFLPASSINT","Interceptions","Patrick Mahomes: 1+"],["NFLPASSTDS","Passing Touchdowns","Patrick Mahomes: 2+"],["NFLANYTD","Anytime Touchdown","Travis Kelce"],["NFLRSHYDS","Rushing Yards","Isiah Pacheco: 60+"],["NFLRECYDS","Receiving Yards","Travis Kelce: 50+"],["NFLREC","Receptions","Travis Kelce: 5+"],["NFLSACK","Sacks","Chris Jones: 1+"]] as const).map(([k,t,l])=>row("KX"+k+"-26DEC27DENKC-X","Denver vs Kansas City: "+t,l,45)),
 row("KXNHLSOG-26DEC27EDMDAL-X","Edmonton vs Dallas: Shots on Goal","Connor McDavid: 4+",45,"sports.nhl"), row("KXMLBHR-26DEC27NYYBOS-X","New York Y vs Boston: Home Runs","Aaron Judge: 1+",30,"sports.mlb"), row("KXMLBKS-26DEC27NYYBOS-Y","New York Y vs Boston: Strikeouts","Gerrit Cole: 7+",30,"sports.mlb"),
 row("KXEPLBTTS-26DEC27ARSCHE-BTTS","Arsenal vs Chelsea: Both Teams to Score","Both Teams to Score",55,"sports.soccer.premier-league"), row("KXEPLCORNERS-26DEC27ARSCHE-9","Arsenal vs Chelsea: Corners","Over 8.5 corners",55,"sports.soccer.premier-league"),
] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store;
const ks = buildKalshiHomeStore(ix, base);

const kind = (id: string) => id.replace(/^kalshi:/, "").split("-")[0]!.slice(2);

it.each([
  ["lebron pra", "NBAPRA"], ["lebron pr", "NBAPR"], ["lebron ra", "NBARA"], ["lebron dimes", "NBAAST"], ["curry 3pm", "NBA3PT"], ["curry three pointers made", "NBA3PT"],
  ["lebron dd", "NBA2D"], ["lebron td3", "NBA3D"], ["lebron stl", "NBASTL"], ["lebron blk", "NBABLK"], ["mahomes ints", "NFLPASSINT"], ["mahomes picks", "NFLPASSINT"],
  ["kelce atd", "NFLANYTD"], ["mcdavid sog", "NHLSOG"], ["judge hr", "MLBHR"], ["cole ks", "MLBKS"], ["cole k's", "MLBKS"],
])("%s", (q, want) => {
  expect(kind(kalshiWordHits(ks, q)[0]?.id ?? "")).toBe(want);
  expect(searchKalshi(ix, { q, page: 1, page_size: 25 }, NOW).rows.map((r) => kind(r.ticker))).toContain(want);
  expect(searchParlayBets(base, q, ks).map((b) => kind(b.leg.market_id))).toContain(want);
});

it("the words written out find what they did", () => {
  expect(kalshiWordHits(ks, "lebron rebounds").map((h) => kind(h.id))[0]).toBe("NBAREB");
  expect(kalshiWordHits(ks, "lebron triple double").map((h) => kind(h.id))).toEqual(["NBA3D"]);
  expect(kalshiWordHits(ks, "mahomes tds").map((h) => kind(h.id))).toEqual(["NFLPASSTDS"]);
});
