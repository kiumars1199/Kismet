// Dec 31: how people ask, against Kalshi's own titles. "2028 election", "vance 2028", "will btc go up", "lakers win it all", "nba overs", "player points",
// "ufc main event" and "+150 or better" found nothing on Check a bet and All bets.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildStore } from "@/lib/data/store";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { parse } from "@/lib/search/parse";

const NOW = Date.parse("2026-12-31T17:00:00Z") / 1000, TONIGHT = NOW + 8 * 3600;
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (ticker: string, title: string, label: string, topic: string, start: number | null = null) => [ticker, title, label, topic, ticker.split("-")[0], 40, 42, 41, 500, NOW + 20 * 86_400, start];
const rows = [
  row("KXNBA-27-LAL", "Pro Basketball Champion", "Los Angeles L", "sports.nba"),
  row("KXNBAGAME-26DEC31LALGSW-LAL", "Los Angeles L vs Golden State Winner?", "Los Angeles L", "sports.nba", TONIGHT),
  row("KXNBAPTS-26DEC31LALGSW-LALLJAMES23-25", "Los Angeles L at Golden State: Points", "LeBron James: 25+", "sports.nba", TONIGHT),
  row("KXNBATOTAL-26DEC31LALGSW-230", "Los Angeles L at Golden State: Total Points", "Over 230.5 points scored", "sports.nba", TONIGHT),
  row("KXBTC15M-26DEC311215-15", "BTC price up in next 15 mins?", "Target Price: $88,000", "crypto.bitcoin"),
  row("KXPRESPERSON-28-JV", "Who will win the next presidential election?", "JD Vance", "politics.elections"),
  row("KXUFCFIGHT-27JAN24-AAA", "Gaethje vs Pimblett", "Justin Gaethje", "sports.ufc", NOW + 19 * 86_400),
  row("KXGOVSHUT-27JAN31", "Government shutdown on January 31?", "Yes", "politics.congress"),
];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as never);
const ks = buildKalshiHomeStore(ix, buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));
const all = (q: string) => searchKalshi(ix, { q, tz: "America/New_York", page: 1, page_size: 20 }, NOW).rows.map((r) => r.ticker.split("-")[0]), check = (q: string) => kalshiWordHits(ks, q);

it.each([
  ["2028 election", "KXPRESPERSON"], ["vance 2028", "KXPRESPERSON"], ["who will win 2028", "KXPRESPERSON"], ["president 2028", "KXPRESPERSON"], ["next president", "KXPRESPERSON"],
  ["will btc go up", "KXBTC15M"], ["bitcoin down", "KXBTC15M"], ["lakers win it all", "KXNBA"], ["nba overs", "KXNBATOTAL"], ["unders tonight", "KXNBATOTAL"], ["player points", "KXNBAPTS"], ["nba player stats", "KXNBAPTS"],
  ["ufc main event", "KXUFCFIGHT"], ["will the government shut down", "KXGOVSHUT"],
])("%s", (q, series) => {
  expect(all(q)).toEqual([series]);
  expect(check(q).map((h) => h.id.replace("kalshi:", "").split("-")[0])).toEqual([series]);
});
it("the side asked for", () => {
  expect(check("nba overs")[0]!.question).toMatch(/231 or more/);
  expect(check("nba unders")[0]!.question).toMatch(/230 or fewer/);
  expect(check("will btc go up")[0]!.side_index).toBe(0);
  for (const q of ["will btc go down", "bitcoin down"]) expect(check(q)[0]!.side_index, q).toBe(1);
  expect(check("will the government shut down")[0]!.side_index).toBe(0);
});
it("odds and money", () => {
  expect(parse("+150 or better")).toMatchObject({ text: [], pays: [2.5, Infinity] });
  expect(parse("-110 or better").pays![0]).toBeCloseTo(1.91);
  for (const q of ["win $100 on $20", "make $50 with $10", "$20 win $100", "bet $20 win $100"]) expect(parse(q), q).toMatchObject({ text: [], pays: [4.35, 5.75] });
  expect(parse("even odds").pays).toEqual(parse("even money").pays);
  expect(parse("nba pick em").chance).toEqual([0.4, 0.55]);
});
