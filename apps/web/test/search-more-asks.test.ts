// Dec 31: more of how people ask. "lakers vs warriors" listed only who wins in All bets, and "lakers at warriors" everything but that; "hot in miami",
// "miami over 80 degrees", "next president of the united states", "grand theft auto", "eggs" and "anything tonight" found nothing.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildStore } from "@/lib/data/store";
import { kalshiWordHits } from "@/lib/check/kalshi-find";

const NOW = Date.parse("2026-12-31T17:00:00Z") / 1000, TONIGHT = NOW + 8 * 3600;
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (ticker: string, title: string, label: string, topic: string, start: number | null = null) => [ticker, title, label, topic, ticker.split("-")[0], 40, 42, 41, 500, NOW + 20 * 86_400, start];
const rows = [
  row("KXNBAGAME-26DEC31LALGSW-LAL", "Los Angeles L vs Golden State Winner?", "Los Angeles L", "sports.nba", TONIGHT),
  row("KXNBATOTAL-26DEC31LALGSW-230", "Los Angeles L at Golden State: Total Points", "Over 230.5 points scored", "sports.nba", TONIGHT),
  row("KXNFLWINS-KC-27-T10", "Kansas City wins this season", "Over 10.5 wins", "sports.nfl"),
  row("KXHIGHMIA-27JAN20-T80", "Highest temperature in Miami on Jan 20, 2027?", "80° or above", "weather.miami"),
  row("KXPRESPERSON-28-JV", "Who will win the next presidential election?", "JD Vance", "politics.elections"),
  row("KXEGGS-27JAN", "Egg prices in January?", "Above $3.00", "finance.inflation"),
  row("KXGTA6-27", "Will GTA 6 be released before Feb 2027?", "Yes", "culture.games"),
  row("KXUFCFIGHT-27JAN24-PIM", "Gaethje vs Pimblett", "Paddy Pimblett", "sports.ufc", NOW + 19 * 86_400),
];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as never);
const ks = buildKalshiHomeStore(ix, buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));
const all = (q: string) => searchKalshi(ix, { q, tz: "America/New_York", page: 1, page_size: 20 }, NOW).rows.map((r) => r.ticker.split("-")[0]).sort();
const check = (q: string) => kalshiWordHits(ks, q).map((h) => h.id.replace("kalshi:", "").split("-")[0]).sort();
const GAME = ["KXNBAGAME", "KXNBATOTAL"];

const CASES: [string, string[]][] = [
  ...["lakers vs warriors", "lakers vs. warriors", "lakers v warriors", "lakers at warriors", "lakers versus golden state", "anything tonight"].map((q): [string, string[]] => [q, GAME]),
  ...["hot in miami", "will it be hot in miami", "miami over 80 degrees", "miami over 80", "miami 80 degrees", "will it hit 80 degrees in miami"].map((q): [string, string[]] => [q, ["KXHIGHMIA"]]),
  ...["next president of the united states", "who will be the next president of the usa", "next us president"].map((q): [string, string[]] => [q, ["KXPRESPERSON"]]),
  ...["grand theft auto", "grand theft auto 6", "gta vi release date"].map((q): [string, string[]] => [q, ["KXGTA6"]]),
  ...["price of eggs", "eggs", "eggs above 3"].map((q): [string, string[]] => [q, ["KXEGGS"]]),
  ["how many wins chiefs", ["KXNFLWINS"]], ["how many wins will the chiefs have", ["KXNFLWINS"]], ["paddy the baddy", ["KXUFCFIGHT"]],
];
it.each(CASES)("%s", (q, series) => {
  expect(all(q)).toEqual(series);
  expect([...new Set(check(q))]).toEqual(series);
});
