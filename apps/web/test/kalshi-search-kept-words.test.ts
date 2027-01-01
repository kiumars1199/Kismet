// Jan 1: a search on All bets went through all 160,000 Kalshi bets for each way of reading it, up to ten times when it found little (0.7 s).
// The bets that have a word's letters are kept now, and read from the letters typed before it. The answers must stay the same.
import { expect, test } from "vitest";
import { indexFromFile, searchKalshi, type KalshiIndex } from "@/lib/data/kalshi-index";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_800_000_000, LATER = NOW + 86_400;
const row = (ticker: string, title: string, label: string, topic: string, volume: number): KalshiIndexFile["rows"][number] =>
  [ticker, title, label, topic, ticker.split("-")[0]!, 40, 42, 41, volume, LATER, topic.startsWith("sports") ? LATER - 3600 : null] as KalshiIndexFile["rows"][number];
const TEAMS = [["LAL", "Los Angeles L"], ["BOS", "Boston"], ["NYK", "New York"], ["GSW", "Golden State"], ["MIL", "Milwaukee"]] as const;
const ROWS = [
  ...TEAMS.flatMap(([a, x], i) => TEAMS.slice(i + 1).flatMap(([b, y], k) => [
    row(`KXNBAGAME-27JAN16${a}${b}-${a}`, `${x} vs ${y} Winner?`, x, "sports.nba", 900 - i * 10 - k), row(`KXNBAGAME-27JAN16${a}${b}-${b}`, `${x} vs ${y} Winner?`, y, "sports.nba", 890 - i * 10 - k),
    row(`KXNBASPREAD-27JAN16${a}${b}-${a}6`, `${x} at ${y}: Spread`, `${x} wins by over 6.5 points`, "sports.nba", 300 - i * 10 - k), row(`KXNBATOTAL-27JAN16${a}${b}-224`, `${x} at ${y}: Total Points`, "Over 224.5 points scored", "sports.nba", 200 - i * 10 - k),
  ])),
  ...["Spain", "Brazil", "Ukraine"].map((c, i) => row(`KXGOV-27-${c.slice(0, 3).toUpperCase()}`, `Will AI pass a law in ${c}?`, c, "politics.other", 50 - i)),
  row("KXMORTGAGE-27-A", "Mortgage Rate above 6%?", "Above 6.0%", "finance.other", 40), row("KXPOPE-27-X", "Who will be the next Pope?", "Pietro Parolin", "culture.other", 30),
];
const make = (): KalshiIndex => indexFromFile({ meta: { fetched_at: NOW }, rows: ROWS } as unknown as KalshiIndexFile);
const ask = (ix: KalshiIndex, q: string, topics?: string[]) => searchKalshi(ix, { q, topics, page: 1, page_size: 50, tz: "America/New_York", counts: true }, NOW);

test("the same answers with the words of other searches kept, in any order, as in a list nobody has searched yet", () => {
  const typed = ["c", "ce", "cel", "celt", "celtics", "celtics k", "celtics or knicks", "lakers -6.5", "lakers ml", "warriors vs lakers", "over 224.5", "ai", "mortgage rates", "next pope", "pop", "pope", "nba winner", "bostn", "zzz", "zzzz", "new york", "nyk", "points"];
  const ix = make();
  for (const q of [...typed, ...typed.toReversed()]) for (const topics of [undefined, ["sports.nba"]]) expect(ask(ix, q, topics), q).toEqual(ask(make(), q, topics));
  expect(ask(ix, "celtics").total).toBeGreaterThan(0);
});

test("one more letter, or the same search again, looks only at the bets that had the letters before it", () => {
  const ix = make(), words = ix.words;
  let looked = 0;
  ix.words = (i) => { looked++; return words(i); };
  ask(ix, "par");
  looked = 0;
  expect(ask(ix, "parol").total).toBe(1);
  expect(looked).toBeLessThan(ROWS.length / 2);
  looked = 0;
  ask(ix, "parol");
  expect(looked).toBeLessThan(ROWS.length / 2);
});

test("after a hundred other words a search finds the same", () => {
  const ix = make();
  for (let k = 0; k < 100; k++) ask(ix, `q${String.fromCharCode(97 + (k % 26))}${String.fromCharCode(97 + Math.floor(k / 26))}x`);
  expect(ask(ix, "celtics")).toEqual(ask(make(), "celtics"));
});
