// @vitest-environment jsdom
// Dec 30: "lakers tonight" on the Parlay page said "No open games match" though they play tomorrow, "bitcoin" said to try a team's name, and "tonight" was
// New York's night on every phone.
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { ParlaySearch } from "@/app/combos/ParlaySearch";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { parlaySearch, type ParlayFound } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";
import { parse } from "@/lib/search/parse";

const NOW = Date.parse("2026-12-30T18:00:00Z") / 1000, H = 3600;
beforeAll(() => { vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] }); });
afterAll(() => { vi.useRealTimers(); });
afterEach(cleanup);
const game = (day: string, a: string, b: string, x: string, y: string, start: number) => [[a, x, 60], [b, y, 42]].map(([code, label, ask]) =>
  [`KXNBAGAME-26${day}${a}${b}-${code}`, `${x} vs ${y}`, label, "sports.nba", "KXNBAGAME", (ask as number) - 1, ask, ask, 500, start + 3 * H, start]);
const rows = [
  ...game("DEC30", "DAL", "MIA", "Dallas", "Miami", NOW + 6 * H),           // 7 PM in New York, 2 AM tomorrow in Beirut
  ...game("DEC31", "LAL", "HOU", "Los Angeles Lakers", "Houston", NOW + 31 * H),
  ["KXBTC-26DEC31-T100000", "Bitcoin price on Dec 31, 2026?", "$100,000 or above", "crypto.bitcoin", "KXBTC", 40, 42, 59, 900, NOW + 30 * H, null],
];
const base = buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never);
const ks = buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: NOW }, rows } as never), base);
const ask = (q: string, tz = "America/New_York") => parlaySearch(base, q, ks, "kalshi", tz);
const show = (q: string, res: ParlayFound) => render(<ParlaySearch isAdded={() => false} onToggle={() => {}} notice={null} search={{ text: q, setText() {}, clear() {}, q, on: true, res: { q, ...res }, retry() {} } as never} />);

it("no game when asked: the next one, and it says so", () => {
  const res = ask("lakers tonight");
  expect(res.why).toBe("next");
  expect(res.bets[0]!.title).toBe("Los Angeles Lakers to beat Houston");
  show("lakers tonight", res);
  expect(screen.getByTestId("parlay-next-games").textContent).toBe("No open games match “lakers tonight”. These are the next ones.");
});
it("a game that is when asked needs no note", () => {
  const res = ask("nba tonight");
  expect(res.why).toBeUndefined();
  expect([...new Set(res.bets.map((b) => b.leg.event))]).toHaveLength(1);
  show("nba tonight", res);
  expect(screen.queryByTestId("parlay-next-games")).toBeNull();
});
it("a bet that isn't a sport's says why, with the way to it", () => {
  const res = ask("bitcoin");
  expect(res).toEqual({ bets: [], why: "other" });
  show("bitcoin", res);
  expect(screen.queryByTestId("parlay-no-match")).toBeNull();
  expect(screen.getByTestId("parlay-not-sports").textContent).toContain("This search finds sports bets. For a parlay with other bets, use Check a parlay.");   // the checker takes any bet
  expect(screen.getByRole("link", { name: "See the open bets for “bitcoin”" }).getAttribute("href")).toBe("/markets?q=bitcoin");
  expect(ask("zzzzzz")).toEqual({ bets: [] });
});
it("today is the phone's day", () => {
  const tomorrow = (tz: string) => ask("nba tomorrow", tz).bets.map((b) => b.title);
  expect(tomorrow("America/New_York").join()).not.toContain("Dallas");
  expect(tomorrow("Asia/Beirut").join()).toContain("Dallas");
  expect(kalshiWordHits(ks, "mavericks tomorrow", { tz: "America/New_York" })).toEqual([]);
  expect(kalshiWordHits(ks, "mavericks tomorrow", { tz: "Asia/Beirut" })[0]!.question).toContain("Dallas");
});
it("how a parlay is asked for is not a bet's name", () => {
  for (const q of ["same game parlay", "3 leg parlay", "same-game parlays"]) expect(parse(q).text, q).toEqual([]);
  expect(parse("lakers same game parlay").text).toEqual(["lakers"]);
});
