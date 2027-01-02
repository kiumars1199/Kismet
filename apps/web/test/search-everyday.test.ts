// Dec 26: how people ask about the news, against Kalshi's own titles. "will the fed cut rates", "will bitcoin hit 100k", "will there be a recession" and
// "will the government shut down" found nothing; "snow" listed rain; "next president" began with the European Commission's.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildStore } from "@/lib/data/store";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { parse } from "@/lib/search/parse";

const NOW = Date.parse("2026-12-26T14:00:00Z") / 1000;
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (ticker: string, title: string, label: string, topic: string, volume: number) => [ticker, title, label, topic, ticker.split("-")[0], 30, 32, 31, volume, NOW + 35 * 86_400, null];
const rows = [
  row("KXFEDDECISION-27JAN-H0", "Fed decision in January?", "Fed maintains rate", "finance.fed", 9000), row("KXFEDDECISION-27JAN-C25", "Fed decision in January?", "Cut 25bps", "finance.fed", 8000),
  row("KXFEDDECISION-27JAN-H25", "Fed decision in January?", "Hike 25bps", "finance.fed", 700), row("KXGOVCUT-27", "Will the budget cut pass?", "Yes", "politics.congress", 50),
  row("KXBTCMAXY-27DEC31-100", "How high will Bitcoin get in 2027?", "$100,000 or above", "crypto.bitcoin", 5000),
  row("KXRECSSNBER-27", "Recession in 2027?", "In 2027", "other", 5000), row("KXGOVSHUT-27JAN31", "Government shutdown on January 31?", "Yes", "politics.congress", 5000),
  row("KXPRESPERSON-28-JV", "Who will win the next presidential election?", "JD Vance", "politics.elections", 900_000),
  row("KXEUPRES-29-DT", "Who will be the next European Commission president?", "Donald Tusk", "politics.elections", 20),
  row("KXSNOWNYM-27JAN-5", "New York City snow in January?", "Above 5.0 inches", "weather.precipitation", 500), row("KXRAINNYC-26DEC27", "Where will it rain this weekend?", "New York City", "weather.precipitation", 900),
  row("KXSB-27-SEA", "2027 Pro Football Champion?", "Seattle", "sports.nfl", 5000), row("KXU3-27JAN", "Unemployment rate in January?", "Above 4.5%", "finance.jobs", 500),
  row("KXVOTEA-28", "Snap election in Ruritania before 2028?", "Yes", "politics.elections", 1), row("KXVOTEB-28", "Snap election in Freedonia before 2028?", "Yes", "politics.elections", 90_000),
];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as never);
const ks = buildKalshiHomeStore(ix, buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));
const check = (q: string) => kalshiWordHits(ks, q).map((h) => h.question), all = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => `${r.title} ${r.subtitle ?? ""}`);

it.each([["Check a bet", check], ["All bets", all]] as const)("%s finds what was asked about, first", (_, find) => {
  for (const [q, first] of [
    ["will the fed cut rates", /Cut .*25 ?bps/], ["will the fed cut interest rates?", /Cut .*25 ?bps/], ["rate cut", /Cut .*25 ?bps/], ["fed rate hike", /Hike .*25 ?bps/], ["interest rates", /Fed decision/], ["fed meeting", /Fed decision/],
    ["will bitcoin hit 100k", /\$100,000 or above/], ["bitcoin over 100k", /\$100,000 or above/], ["bitcoin above $100,000", /\$100,000 or above/], ["btc over $100k", /\$100,000 or above/],
    ["will there be a recession", /Recession/], ["will the government shut down", /shutdown/], ["government shutdown", /shutdown/],
    ["next president", /presidential election/], ["who will be the next president?", /president/], ["nfl champion", /Pro Football Champion/], ["jobs report", /Unemployment/],
    ["snow in new york", /snow/], ["will it snow", /snow/], ["will it rain", /rain/i],
  ] as const) expect(find(q)[0], q).toMatch(first);
  for (const q of ["snow", "will it snow in nyc"]) expect(find(q).filter((t) => /rain/i.test(t)), q).toEqual([]);
  expect(find("rate cut")).toHaveLength(1);   // not the budget's
  expect(find("ecb rate cut")).toEqual([]);   // nor the Fed's
});
it("the other side of a price, a country's president, and what people trade", () => {
  expect(check("bitcoin under 100k")).toEqual([expect.stringMatching(/Below \$100,000/)]);
  expect(check("next european commission president")[0]).toMatch(/European Commission/);
  expect(check("next president")[0]).toMatch(/JD Vance/);
  expect(check("snap election 2028")[0]).toMatch(/Freedonia/);
});
it("a chance, a payout and a game's number are read as before", () => {
  expect(parse("bitcoin under 40c").price).toEqual([0, 0.4]);
  expect(parse("over 47.5 bengals").text).toEqual(["over", "47.5", "bengals"]);
  for (const end of ["", "?", "!", "."]) expect(parse(`chiefs tonight${end}`), end).toMatchObject({ text: ["chiefs"], closes: {} });
  expect(parse("pays 2.5x").pays).toEqual(parse("pays 2.5x?").pays);
  expect(parse("colts over 2x")).toMatchObject({ text: ["colts"], pays: [2, Infinity] });   // "over" was looked for in the titles until Dec 30
});
