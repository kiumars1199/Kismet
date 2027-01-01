// Dec 31: "arsenal to win the premier league" and "premier league winner" led with the league's games, and "gop senate", "scotus" and "number one song" found nothing.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildStore } from "@/lib/data/store";
import { kalshiWordHits } from "@/lib/check/kalshi-find";

const NOW = Date.parse("2026-12-31T17:00:00Z") / 1000, SAT = NOW + 2 * 86_400;
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (ticker: string, title: string, label: string, topic: string, start: number | null = null) => [ticker, title, label, topic, ticker.split("-")[0], 40, 42, 41, 500, NOW + 20 * 86_400, start];
const EPL = "sports.soccer.premier-league";
const rows = [
  row("KXEPLGAME-27JAN02ARSLIV-ARS", "Arsenal vs Liverpool Winner?", "Arsenal", EPL, SAT), row("KXEPLGAME-27JAN02ARSLIV-LIV", "Arsenal vs Liverpool Winner?", "Liverpool", EPL, SAT),
  row("KXPREMIERLEAGUE-27-ARS", "English Premier League Winner?", "Arsenal", EPL),
  row("KXSENATE-28-R", "Which party will win the Senate?", "Republicans", "politics.elections"), row("KXTARIFF-27", "Will the Supreme Court strike down tariffs?", "Yes", "politics.courts"),
  row("KXSPOTIFYD-27JAN01-TAY", "Top song on Spotify on Jan 1?", "Taylor Swift: Opalite", "culture.music"),
];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as never);
const ks = buildKalshiHomeStore(ix, buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));
const all = (q: string) => searchKalshi(ix, { q, tz: "America/New_York", page: 1, page_size: 20 }, NOW).rows.map((r) => r.ticker.split("-")[0]);
const check = (q: string) => kalshiWordHits(ks, q).map((h) => h.id.replace("kalshi:", "").split("-")[0]);

it.each([
  ...["premier league winner", "epl winner", "who will win the premier league", "arsenal to win the premier league", "will arsenal win the epl", "arsenal win the league", "epl champion"].map((q) => [q, "KXPREMIERLEAGUE"]),
  ["gop senate", "KXSENATE"], ["scotus", "KXTARIFF"], ["number one song", "KXSPOTIFYD"], ["number 1 song", "KXSPOTIFYD"],
])("%s", (q, series) => {
  expect(all(q!)).toEqual([series]);
  expect(check(q!)).toEqual([series]);
});
it("the games are still there for the league and for a game", () => {
  for (const q of ["premier league", "arsenal liverpool winner", "arsenal win"]) { expect(all(q), q).toContain("KXEPLGAME"); expect(check(q), q).toContain("KXEPLGAME"); }
});
