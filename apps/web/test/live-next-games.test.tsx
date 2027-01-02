// @vitest-environment jsdom
// Dec 31: with no game on, Live said "No games in progress on Kalshi right now." and stopped there. It now lists the games that start next.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LiveBoard } from "@/app/live/LiveBoard";
import { groupLive, LIVE_MAX_NEXT, liveCandidates, nextGames } from "@/lib/live";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import type { KalshiIndexFile } from "@/lib/types";

type Tuple = KalshiIndexFile["rows"][number];
const NOW = Date.parse("2026-12-31T17:00:00Z") / 1000, H = 3600;
const row = (ticker: string, title: string, sub: string, start: number | null, volume = 100, topic = "sports.nba"): Tuple =>
  [ticker, title, sub, topic, ticker.split("-")[0]!, 40, 42, 41, volume, NOW + 14 * 86_400, start];
const LAL = [row("KXNBAGAME-26DEC31LALGSW-LAL", "Los Angeles L vs Golden State Winner?", "Los Angeles L", NOW + 8 * H, 900), row("KXNBAGAME-26DEC31LALGSW-GSW", "Los Angeles L vs Golden State Winner?", "Golden State", NOW + 8 * H, 900)];
const BOS = [row("KXNBAGAME-26DEC31BOSNYK-BOS", "Boston vs New York Winner?", "Boston", NOW + 2 * H, 500), row("KXNBAGAME-26DEC31BOSNYK-NYK", "Boston vs New York Winner?", "New York", NOW + 2 * H, 500)];
const LATER = row("KXNBAGAME-27JAN03MIACHI-MIA", "Miami vs Chicago Winner?", "Miami", NOW + 70 * H, 9_000);
const NOT = [
  row("KXNBATOTAL-26DEC31LALGSW-230", "Los Angeles L at Golden State: Total Points", "Over 230.5", NOW + 8 * H),
  row("KXNBAGAME-26DEC31AAABBB-AAA", "A vs B Winner?", "A", NOW - H), row("KXNBAGAME-27JAN20CCCDDD-CCC", "C vs D Winner?", "C", NOW + 20 * 86_400), row("KXNBAGAME-26DEC31EEEFFF-EEE", "E vs F Winner?", "E", null),
];
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("each game of the next 24 hours once, the first to start first", () => {
  const got = nextGames([...LAL, LATER, ...NOT, ...BOS], NOW);
  expect(got.map((g) => [g.title, g.startsAt])).toEqual([["Boston vs New York", NOW + 2 * H], ["Los Angeles L vs Golden State", NOW + 8 * H]]);
  expect(got.map((g) => g.key)).toEqual([BOS, LAL].map((r) => r[0]![0].split("-")[1]));
});
it("none in a day: the ones of the week; many: the ones traded most", () => {
  expect(nextGames([LATER, ...NOT], NOW).map((g) => g.title)).toEqual(["Miami vs Chicago"]);
  const many = Array.from({ length: 20 }, (_, i) => row(`KXNCAAMBGAME-26DEC31AA${String.fromCharCode(65 + i)}ZZZ-Z`, `Team ${i} vs Z Winner?`, "Z", NOW + H + i, 1));
  const got = nextGames([...many, ...LAL], NOW);
  expect(got).toHaveLength(LIVE_MAX_NEXT);
  expect(got.at(-1)!.title).toBe("Los Angeles L vs Golden State");
});
it("a live game's heading is the game, not the bet", () => {
  const c = liveCandidates(LAL.map((r) => { const t = [...r] as unknown as Tuple; t[10] = NOW - H; return t; }), NOW);
  expect(groupLive(c, new Map(c.map((x) => [x.ticker, 0.5])), NOW).games[0]!.title).toBe("Los Angeles L vs Golden State");
});
it("a tap opens that game's bets, and only its", () => {
  const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [...LAL, ...BOS, LATER, ...NOT] } as never);
  const next = nextGames(ix.rows, NOW);
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  render(<LiveBoard initial={{ games: [], at: NOW, next }} />);
  const links = [...screen.getByTestId("live-next").querySelectorAll("a")];
  expect(links.map((a) => a.querySelector("span")!.textContent)).toEqual(["Boston vs New York", "Los Angeles Lakers vs Golden State"]);
  links.forEach((a, i) => {
    const q = new URL(a.href).searchParams.get("q")!;
    const found = searchKalshi(ix, { q, tz: "America/New_York", page: 1, page_size: 20 }, NOW).rows.map((r) => r.ticker);
    expect(found.length).toBeGreaterThan(1);
    expect(found.every((t) => t.includes(next[i]!.key)), found.join()).toBe(true);
  });
});
