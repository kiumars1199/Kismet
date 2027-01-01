// Jan 1: "nfl playoffs" found nothing on All bets and college football's champion in Check a bet; "bills playoffs" nothing on Today either.
import { expect, it, vi } from "vitest";
import { withoutNumber, withoutPlayoffs } from "@/lib/check/without-number";
import { indexFromKalshi, searchKalshi } from "@/lib/data/kalshi-index";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));

it.each([
  ["nfl playoffs", "nfl"], ["bills playoffs", "bills"], ["will the bills make the playoffs?", "will the bills"], ["NHL postseason", "NHL"], ["nfl playoff games", "nfl"], ["Celtics play-offs", "Celtics"],
])("%s: the name stays", (q, want) => { expect(withoutPlayoffs(q)).toBe(want); expect(withoutNumber(q)).toBe(want); });
it("no name, or no such word: as typed", () => {
  for (const q of ["playoffs", "make the playoffs", "bills", "playoffsville bills", "bills to win?"]) expect(withoutPlayoffs(q), q).toBeUndefined();
  expect(withoutNumber("bitcoin 92000")).toBe("bitcoin");
});

const now = Date.UTC(2027, 0, 11) / 1000, close_time = "2027-02-20T00:00:00Z";
const row = (ticker: string, title: string, subtitle: string, start_ts?: number) => ({ ticker, title, subtitle, topic: "sports.nfl", series_ticker: ticker.split("-")[0]!, yes_bid_cents: 50, yes_ask_cents: 52, volume: 10, close_time, start_ts });
const game = row("KXNFLGAME-27JAN17BUFKC-BUF", "Buffalo vs Kansas City", "Buffalo", now + 6 * 86400), open = row("KXNFLPLAYOFF-27-BUF", "Pro Football Playoff Qualifiers", "Buffalo");
const all = (rows: unknown[], q: string) => searchKalshi(indexFromKalshi({ meta: { fetched_at: now }, markets: rows } as never), { q, page: 1, page_size: 50 }, now).rows.map((r) => r.ticker);
it("All bets: the team's bets, unless Kalshi has that very bet", () => {
  for (const q of ["nfl playoffs", "bills playoffs"]) expect(all([game], q), q).toEqual([game.ticker]);
  expect(all([game, open], "bills playoffs")).toEqual([open.ticker]);
});
it("Check a bet: the league's or the team's, not another league's champion", async () => {
  const { GET } = await import("@/app/api/check/search/route");
  const ask = async (q: string) => ((await (await GET(new Request(`https://x.test/api/check/search?q=${encodeURIComponent(q)}&kalshi=1`))).json()) as { markets: { question: string }[] }).markets.map((m) => m.question);
  const named = await ask("barcelona");
  expect(named.length).toBeGreaterThan(0);
  expect(await ask("barcelona playoffs")).toEqual(named);
});
