// Dec 29, with that day's real bets: a Kalshi link to a game's player points (kxnbapts-26dec29chiatl) found nothing in Check a bet, since a player's ticker has the
// player between the event and the line. A link to a game's total offered its four surest lines, "204 or more points" at 1.04x.
import { expect, it, vi } from "vitest";
import { kalshiLinkHits } from "@/lib/check/kalshi-find";
import { parseLink } from "@/lib/check/parse-link";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { buildStore } from "@/lib/data/store";

const NOW = Date.parse("2026-12-29T16:00:00Z") / 1000, G = "Chicago vs Atlanta";
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (ticker: string, title: string, label: string, ask: number) => [ticker, title, label, "sports.nba", ticker.split("-")[0], ask - 1, ask, ask, 50, NOW + 5 * 86_400, NOW + 8 * 3600];
const rows = [
  row("KXNBAGAME-26DEC29CHIATL-ATL", G, "Atlanta", 66), row("KXNBAGAME-26DEC29CHIATL-CHI", G, "Chicago", 36),
  ...[[10, 75], [15, 34], [20, 12]].map(([n, ask]) => row(`KXNBAPTS-26DEC29CHIATL-CHITJONES30-${n}`, `${G}: Points`, `Tre Jones: ${n}+`, ask!)),
  row("KXNBAPTS-26DEC29ORLCHA-CHAGALLEN8-10", "Orlando vs Charlotte: Points", "Grayson Allen: 10+", 50),
  ...[204, 206, 208, 230, 232, 234, 236, 260].map((n, i) => row(`KXNBATOTAL-26DEC29CHIATL-${n}`, `${G}: Total Points`, `Over ${n - 0.5} points`, [96, 95, 94, 56, 52, 47, 43, 5][i]!)),
];
const ks = buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: NOW }, rows } as never), buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));
const at = (path: string) => kalshiLinkHits(ks, parseLink(`https://kalshi.com/markets/${path}`)!.parts).map((h) => h.question.replace(/^[^:]*: /, ""));

it("a link to a game's player points: its players' bets, no other game's", () => {
  expect(at("kxnbapts/professional-basketball-points/kxnbapts-26dec29chiatl")).toEqual(["Tre Jones, 10 or more points", "Tre Jones, 15 or more points", "Tre Jones, 20 or more points"]);
});
it("a link to a total: the lines nearest even, likeliest first", () => {
  expect(at("kxnbatotal/x/kxnbatotal-26dec29chiatl")).toEqual(["230 or more points", "232 or more points", "234 or more points", "236 or more points"]);
});
it("a game's link is each team's bet as before; a league's page names no bet", () => {
  expect(at("kxnbagame/x/kxnbagame-26dec29chiatl")).toEqual(["Atlanta to beat Chicago", "Chicago to beat Atlanta"]);
  expect(at("kxnbapts")).toEqual([]);
});
