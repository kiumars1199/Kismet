// Dec 26: on All bets "nato" listed every gubernatorial race, "uk election" Ukraine's, "pga" every cup game (KXCUPGAME), and "mortgage rates"
// nothing at all, since the titles say Mortgage Rate.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi, singular, wordIn } from "@/lib/data/kalshi-index";
import { indexFromPmFile, searchUnpriced } from "@/lib/data/polymarket-index";

const NOW = 1_800_000_000;
const ROWS: [string, string, string][] = [
  ["KXNATO-27", "Will Austria join NATO?", "politics"], ["KXGOV-27", "Virginia gubernatorial winner", "politics"], ["KXUKPM-27", "Next UK election winner", "politics"], ["KXUKR-27", "Ukraine election winner", "politics"],
  ["KXPGATOUR-27", "The Sentry winner", "sports.golf"], ["KXCUPGAME-27", "Argentina Cup game", "sports.soccer"], ["KXMORT-27", "Mortgage rate high", "finance"], ["KXBEAST-27", "MrBeast subscribers", "culture"],
  ["KXNFLGAME-26DEC27KCDEN-KC", "Kansas City at Denver", "sports.nfl"], ["KXNFL1HWINNER-26DEC27KCDEN-KC", "Kansas City at Denver", "sports.nfl"], ["KXBOSS-27", "Next Boss of Hugo", "culture"],
];
const kalshi = indexFromFile({ meta: { fetched_at: NOW }, rows: ROWS.map(([k, t, topic], i) => [k, t, "", topic, k.split("-")[0], 40, 42, 41, 99 - i, NOW + 9e5, null]) } as never);
const poly = indexFromPmFile({ meta: { fetched_at: NOW }, rows: ROWS.map(([k, t, topic], i) => [k, t, t, `s-${i}`, topic.split(".")[0], "", [], 99 - i, NOW + 9e5]) } as never);
const onKalshi = (q: string) => searchKalshi(kalshi, { q, page: 1, page_size: 50 }, NOW).rows.map((r) => r.ticker.split("-")[0]);
const onPoly = (q: string) => searchUnpriced(poly, new Set<string>(), { q, limit: 50 }, NOW).rows.map((r) => r.id.split("-")[0]);

it("a word counts from its start", () => {
  for (const [q, want] of [["nato", ["KXNATO"]], ["uk election", ["KXUKPM"]], ["uk", ["KXUKPM"]], ["ukr", ["KXUKR"]], ["gubern", ["KXGOV"]], ["mortgage rates", ["KXMORT"]], ["Mortgage Rate", ["KXMORT"]]] as [string, string[]][]) {
    expect(onKalshi(q), `Kalshi: ${q}`).toEqual(want);
    expect(onPoly(q), `Polymarket: ${q}`).toEqual(want);
  }
});
it("a game's ticker: its teams anywhere, its series from the start", () => {
  expect(onKalshi("pga")).toEqual(["KXPGATOUR"]);
  expect(onKalshi("kc")).toEqual(["KXNFLGAME", "KXNFL1HWINNER"]);
  expect(onKalshi("nfl")).toEqual(["KXNFLGAME", "KXNFL1HWINNER"]);
  expect(onKalshi("1h")).toEqual(["KXNFL1HWINNER"]);
});
it("inside another word only when nothing else fits", () => {
  for (const find of [onKalshi, onPoly]) {
    for (const q of ["beast", "mr beast", "mrbeast", "scribers"]) expect(find(q), q).toEqual(["KXBEAST"]);
    expect(find("zzyzx")).toEqual([]);
  }
  expect([wordIn("gubernatorial", "nato"), wordIn("spain", "ai"), wordIn("the ai race", "ai"), wordIn("air fares", "ai"), wordIn("air fares", "air")]).toEqual([1, 0, 2, 0, 2]);
  expect(singular(["mortgage", "rates"])).toEqual(["mortgage", "rate"]);
  for (const w of [["boss"], ["odds"], ["texas"]]) expect(singular(w)).toEqual(w[0] === "texas" ? ["texa"] : undefined);   // "texa" still finds only Texas
});
