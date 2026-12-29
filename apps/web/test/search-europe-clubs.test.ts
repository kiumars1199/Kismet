// Dec 29: Kalshi writes Europe's clubs short ("Dortmund", "Milan" for AC Milan, "Inter", "Vallecano"), and their full names found nothing, or another
// club's games: "fc barcelona" Köln's, "atletico madrid" Real's, "inter milan" AC Milan's. Titles and labels are Kalshi's own from that day.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import { asSearched } from "@/lib/search/spelling";
import poly from "./fixtures/markets.json";

const NOW = Date.parse("2026-12-29T11:00:00Z") / 1000, START = NOW + 4 * 86_400, tz = "America/New_York";
beforeAll(() => { vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] }); });
afterAll(() => { vi.useRealTimers(); });

const LIGA = "sports.soccer.la-liga", BUND = "sports.soccer.bundesliga";
const GAMES: [string, string, string][] = [
  ["KXLALIGAGAME", "Espanyol vs Barcelona", LIGA], ["KXLALIGAGAME", "Real Madrid vs Getafe", LIGA], ["KXLALIGAGAME", "Vallecano vs Atletico", LIGA], ["KXLALIGAGAME", "Santander vs Bilbao", LIGA],
  ["KXLALIGAGAME", "Celta Vigo vs Deportivo De La Coruna", LIGA], ["KXSERIEAGAME", "Inter vs Sassuolo", "sports.soccer"], ["KXSERIEAGAME", "Monza vs Milan", "sports.soccer"], ["KXSERIEAGAME", "Roma vs Frosinone", "sports.soccer"],
  ["KXBUNDESLIGAGAME", "Dortmund vs Mainz", BUND], ["KXBUNDESLIGAGAME", "FC Köln vs Freiburg", BUND], ["KXBUNDESLIGAGAME", "Hamburg vs Leverkusen", BUND], ["KXBUNDESLIGAGAME", "Bayern Munich vs M´gladbach", BUND],
  ["KXBUNDESLIGAGAME", "Frankfurt vs Schalke", BUND], ["KXBUNDESLIGAGAME", "Bremen vs Union Berlin", BUND], ["KXMLSGAME", "Inter Miami vs Orlando", "sports.soccer"],
  ["KXNCAAMBGAME", "Miami (FL) vs NC St.", "sports.ncaab"], ["KXNCAAMBGAME", "Clemson vs Ohio St.", "sports.ncaab"], ["KXNCAAMBGAME", "FDU vs Villanova", "sports.ncaab"], ["KXNBAGAME", "Houston vs Los Angeles L", "sports.nba"],
];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: GAMES.map(([series, title, topic], i) =>
  [`${series}-27JAN02G${i}-X`, title, title.split(" vs ")[0]!, topic, series, 45, 47, 46, 100 - i, START + 9e5, START]) } as never);
const ks = buildKalshiHomeStore(ix, buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));

describe("a club's full name finds its game, and nobody else's", () => {
  it.each([
    ["fc barcelona", "Espanyol"], ["barcelona fc", "Espanyol"], ["real madrid cf", "Getafe"], ["atletico madrid", "Atletico"], ["Atlético de Madrid", "Atletico"], ["rayo vallecano", "Vallecano"], ["rayo", "Vallecano"],
    ["athletic bilbao", "Bilbao"], ["athletic club", "Bilbao"], ["racing santander", "Santander"], ["deportivo la coruna", "Coruna"], ["celta de vigo", "Celta"],
    ["inter milan", "Sassuolo"], ["internazionale", "Sassuolo"], ["inter milan sassuolo", "Sassuolo"], ["ac milan", "Monza"], ["milan", "Monza"], ["as roma", "Roma"],
    ["borussia dortmund", "Dortmund"], ["mainz 05", "Mainz"], ["1. FC Köln", "Freiburg"], ["cologne", "Freiburg"], ["fc koln", "Freiburg"], ["hamburger sv", "Hamburg"], ["hsv", "Hamburg"], ["bayer 04 leverkusen", "Leverkusen"],
    ["fc bayern münchen", "Bayern"], ["bayern munich", "Bayern"], ["borussia monchengladbach", "gladbach"], ["Mönchengladbach", "gladbach"], ["eintracht frankfurt", "Frankfurt"], ["schalke 04", "Schalke"], ["werder bremen", "Bremen"],
    ["inter miami", "Orlando"], ["nc state", "NC St."], ["north carolina state", "NC St."], ["fairleigh dickinson", "FDU"], ["la lakers", "Houston"],
  ])("%s: %s", (q, name) => {
    const all = searchKalshi(ix, { q, page: 1, page_size: 50, tz }, NOW).rows.map((r) => `${r.title} ${r.subtitle}`);
    const check = kalshiWordHits(ks, q, { tz }).map((h) => ks.byId.get(h.id)!.question), parlay = searchParlayBets(ks, q, ks).map((b) => JSON.stringify(b));
    for (const [where, found] of Object.entries({ all, check, parlay })) {
      expect(found.length, where).toBeGreaterThan(0);
      for (const f of found) expect(f, where).toContain(name);
    }
  });

  it("\"serie a\" is the league, in every search", () => {
    expect(searchKalshi(ix, { q: "serie a", page: 1, page_size: 50, tz }, NOW).total).toBe(3);
    expect(new Set(kalshiWordHits(ks, "serie a", { tz }).map((h) => ks.byId.get(h.id)!.question))).toEqual(new Set(["Inter vs Sassuolo", "Monza vs Milan", "Roma vs Frosinone"]));
  });

  // Review, Dec 29: "nc state" found nothing in Polymarket's "NC State vs. Duke", and the state's senate became the team
  it("finds Polymarket's titles, which have the full names", () => {
    const m0 = poly.markets[0]!, titles = ["NC State vs. Duke", "Will Democrats win the North Carolina State Senate?", "Inter Milan vs. Bologna FC 1909", "AC Milan vs. Lecce", "Athletic Club vs. Sevilla FC", "Club Atlético de Madrid vs. Getafe CF",
      "Borussia Mönchengladbach vs. 1. FC Köln", "BV Borussia 09 Dortmund vs. Hamburger SV", "Rayo Vallecano de Madrid vs. RC Celta de Vigo", "Real Racing Club de Santander vs. Girona FC"];
    const store = buildStore({ markets: { meta: { scanned_at: 1, rule: {} } /* before these bets closed */, markets: titles.map((t, i) => ({ ...m0, id: `t${i}`, question: t, event: t, slug: `s${i}`, event_slug: `e${i}` })) }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never);
    const first = (q: string) => apply(store, FilterState.parse({ q, view: "markets", group_by_event: false })).rows.map((r) => r.market.question);
    for (const [q, i] of [["nc state", 0], ["north carolina state", 0], ["nc state duke", 0], ["north carolina state senate", 1], ["inter milan", 2], ["athletic bilbao", 4], ["atletico madrid", 5], ["borussia monchengladbach", 6], ["cologne", 6],
      ["borussia dortmund", 7], ["hamburger sv", 7], ["rayo vallecano", 8], ["celta de vigo", 8], ["racing santander", 9]] as const) expect([...new Set(first(q))], q).toEqual([titles[i]]);
    expect(first("ac milan")[0]).toBe(titles[3]);
  });

  it("other searches stay as typed", () => {
    for (const q of ["north carolina state senate", "north carolina state sen", "north carolina state governor", "miami heat", "inter miami", "roma", "nc", "north carolina", "patrick mahomes 250", "sc freiburg game".replace("sc ", ""), "athletic"]) expect(asSearched(q), q).toBe(q);
  });
});
