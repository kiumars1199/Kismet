// Dec 26: on All bets "chiefs tonight", "nfl spreads", "football" and "nba tomorrow" found no Kalshi bet: every word was looked for in the titles.
import { parse } from "@/lib/search/parse";
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";

const NOW = Date.parse("2026-12-27T17:00:00Z") / 1000;   // Sunday noon in New York
const H = 3600, T = "Kansas City at Denver", U = "Los Angeles L at Boston";
const row = (series: string, tail: string, title: string, label: string, topic: string, hours: number, vol: number) =>
  [`${series}-${tail}`, title, label, topic, series, 40, 42, 41, vol, NOW + 5 * 24 * H, NOW + hours * H];   // Kalshi closes a game's bets days after it
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXNFLGAME", "26DEC27KCDEN-KC", T, "Kansas City", "sports.nfl", 8, 90), row("KXNFLTOTAL", "26DEC27KCDEN-48", `${T}: Total Points`, "Over 47.5 points scored", "sports.nfl", 8, 80),
  row("KXNFLSPREAD", "26DEC27KCDEN-KC4", `${T}: Spread`, "Kansas City wins by over 3.5 points", "sports.nfl", 8, 70), row("KXNFL1HWINNER", "26DEC27KCDEN-KC", `${T}: First Half Winner`, "Kansas City", "sports.nfl", 8, 60),
  row("KXNFLPASSYDS", "26DEC27KCDEN-KCPM15-250", `${T}: Passing Yards`, "Patrick Mahomes: 250+", "sports.nfl", 8, 50), row("KXNBAGAME", "26DEC28LALBOS-LAL", U, "Los Angeles L", "sports.nba", 32, 40),
  row("KXONION", "27", "Will the Onion Futures Act be repealed?", "Before 2027", "other", 300, 99), row("KXNFLFIRSTTD", "26DEC27KCDEN-KCTK87", `${T}: 1st Touchdown`, "Travis Kelce", "sports.nfl", 8, 20),
  row("KXHIGHNY", "26DEC27-B50", "Highest temperature in NYC on Dec 27", "50 or above", "weather.other", 9, 30),
] } as never);
const find = (q: string, more: object = {}) => searchKalshi(ix, { q, page: 1, page_size: 50, tz: "America/New_York", ...more }, NOW).rows.map((r) => r.ticker.split("-")[0]!.slice(2));
const NFL = ["NFLGAME", "NFLTOTAL", "NFLSPREAD", "NFL1HWINNER", "NFLPASSYDS", "NFLFIRSTTD"];

it("a day, a sport and a kind of bet are read, not looked for in the titles", () => {
  for (const [q, want] of [
    ["football", NFL], ["nfl tonight", NFL], ["football sunday", NFL], ["nba tomorrow", ["NBAGAME"]], ["lakers tomorrow", ["NBAGAME"]], ["nba tonight", []], ["nfl tomorrow", []],
    ["nfl spreads", ["NFLSPREAD"]], ["nfl totals", ["NFLTOTAL"]], ["nfl props", ["NFLPASSYDS", "NFLFIRSTTD"]], ["chiefs spread tonight", ["NFLSPREAD"]], ["chiefs first half tonight", ["NFL1HWINNER"]],
    ["mahomes tonight", ["NFLPASSYDS"]], ["nyc weather today", ["HIGHNY"]],
    // these found nothing, and "player props" listed the Onion Futures Act first
    ["player props", ["NFLPASSYDS", "NFLFIRSTTD"]], ["tonights games", [...NFL.slice(0, 5), "HIGHNY", "NFLFIRSTTD"]], ["tonight’s nfl games", NFL], ["chiefs to cover", ["NFLSPREAD"]], ["first touchdown scorer", ["NFLFIRSTTD"]], ["td scorer", ["NFLFIRSTTD"]],
  ] as const) expect(find(q), q).toEqual(want);
});
it("words that are in the titles still work as before", () => {
  expect(find("chiefs").slice(0, 3)).toEqual(["NFLGAME", "NFLTOTAL", "NFLSPREAD"]);
  expect(find("chiefs spread")).toEqual(["NFLSPREAD"]);
});
it("nothing is claimed that this list can't check, and the visitor's own topic still holds", () => {
  for (const q of ["nfl pays 3x", "nfl underdogs", "nfl over 60%"]) expect(find(q), q).toEqual([]);
  expect(find("tonight", { topics: ["weather"] })).toEqual(["HIGHNY"]);
  expect(find("football", { topics: ["sports.nba"] })).toEqual([]);
});
it("a chance over or under a number", () => {   // Dec 27: "under 40%" was 40% and up
  expect(parse("nfl over 60%")).toMatchObject({ chance: [0.6, 1], text: [] });
  expect(parse("nfl under 40%")).toMatchObject({ chance: [0, 0.4], text: [], liftsLongShotFloor: true });
  expect(parse("nba 30% or less").chance).toEqual([0, 0.3]);
  expect(find("nfl under 60%")).toContain("NFLGAME");
});
it("the day is the visitor's", () => {
  expect(find("nba monday")).toEqual(["NBAGAME"]);
  expect(find("nba tuesday")).toEqual([]);
  expect(find("nba tuesday", { tz: "Asia/Tokyo" })).toEqual(["NBAGAME"]);
});
