// Dec 30: a game's title is only its teams, so its league's name found nothing on Today ("mls", "wnba", "nascar") or anywhere ("europa league", "fa cup",
// "ufc fights", "hoops"), and "nhl goals" listed soccer.
import { describe, expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildStore } from "@/lib/data/store";
import { leagueWords } from "@/lib/kalshiLeagues";

const NOW = Date.parse("2026-12-30T14:00:00Z") / 1000, SOCCER = "sports.soccer";
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (ticker: string, title: string, label: string, topic: string, starts: number | null = NOW + 8 * 3600) =>
  [ticker, title, label, topic, ticker.split("-")[0], 58, 60, 59, 500, starts === null ? NOW + 8 * 3600 : NOW + 15 * 86_400, starts];
const rows = [
  row("KXSERIEAGAME-26DEC30JUVUDI-JUV", "Juventus vs Udinese", "Juventus", SOCCER), row("KXMLSGAME-26DEC30MIALAG-MIA", "Miami vs LA Galaxy", "Miami", SOCCER),
  row("KXUELGAME-26DEC30ROMLYO-ROM", "Roma vs Lyon", "Roma", SOCCER), row("KXFACUPGAME-26DEC30LEEHUL-LEE", "Leeds vs Hull", "Leeds", SOCCER), row("KXWCGAME-26DEC30USAMEX-USA", "USA vs Mexico", "USA", SOCCER),
  row("KXNHLGAME-26DEC30EDMDAL-EDM", "Edmonton at Dallas", "Edmonton", "sports.nhl"), row("KXNHLTOTAL-26DEC30EDMDAL-6", "Edmonton at Dallas: Total Goals", "Over 6.5 goals scored", "sports.nhl"),
  row("KXNBAGAME-26DEC30LALBOS-LAL", "Los Angeles L at Boston", "Los Angeles L", "sports.nba"), row("KXWNBAGAME-26DEC30LVNY-LV", "Las Vegas at New York", "Las Vegas", "sports"),
  row("KXNCAAMBGAME-26DEC30DUKUNC-DUK", "Duke at North Carolina", "Duke", "sports.ncaab"), row("KXUFCFIGHT-26DEC30TOPPIM-TOP", "Topuria vs Pimblett", "Ilia Topuria", "sports.ufc"),
  row("KXNASCARRACE-26DEC30-LAR", "Daytona 500 Winner", "Kyle Larson", "sports", null), row("KXPGATOUR-26DEC30-SCH", "The Sentry Winner", "Scottie Scheffler", "sports.golf", null),
  row("KXWTI-26DEC30-70", "WTI Oil above $70?", "Yes", "finance.commodities", null), row("KXHIGHNY-26DEC30-B40", "Highest temperature in NYC today?", "40° to 41°", "weather.highest-temperature", null),
];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as never);
const ks = buildKalshiHomeStore(ix, buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));
const series = (ids: string[]) => [...new Set(ids.map((id) => id.replace(/^.*KX/, "").split("-")[0]!))].sort();
const all = (q: string) => series(searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => r.ticker)), check = (q: string) => series(kalshiWordHits(ks, q).map((h) => h.id));

describe.each([["All bets", all], ["Check a bet", check]] as const)("%s", (_, find) => {
  it.each([
    ["mls", ["MLSGAME"]], ["mls tonight", ["MLSGAME"]], ["europa league", ["UELGAME"]], ["fa cup", ["FACUPGAME"]], ["world cup", ["WCGAME"]], ["serie a", ["SERIEAGAME"]], ["italian soccer", ["SERIEAGAME"]],
    ["wnba", ["WNBAGAME"]], ["cbb", ["NCAAMBGAME"]], ["college hoops", ["NCAAMBGAME"]], ["ufc fights", ["UFCFIGHT"]], ["ufc fight tonight", ["UFCFIGHT"]], ["fights", ["UFCFIGHT"]],
    ["nascar", ["NASCARRACE"]], ["pga", ["PGATOUR"]], ["nhl goals", ["NHLTOTAL"]], ["hockey goals tonight", ["NHLTOTAL"]], ["how hot will it be in nyc", ["HIGHNY"]],
  ])("'%s'", (q, want) => { expect(find(q)).toEqual(want); });
  it("'nba' is not the WNBA", () => { expect(find("nba")).toEqual(["NBAGAME"]); });
});

it("'oil' starts with oil, not the Oilers, whose games still follow", () => {
  const found = searchKalshi(ix, { q: "oil", page: 1, page_size: 20 }, NOW).rows.map((r) => r.ticker.split("-")[0]);
  expect(found[0]).toBe("KXWTI");
  expect(found).toContain("KXNHLGAME");
});
it("a series no league fits has no extra words", () => { expect([leagueWords("KXCPIYOY-27JAN"), leagueWords(undefined), leagueWords("KXWCQUALIFY")]).toEqual([[], [], []]); });
