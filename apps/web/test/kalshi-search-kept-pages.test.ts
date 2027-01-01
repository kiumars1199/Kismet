// Jan 1: on All bets every page of "Show more" went through all 160,000 Kalshi bets again (0.6 s for "big payout"). The bets found are kept for half a minute.
import { expect, test } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_800_000_000;
const rows = Array.from({ length: 120 }, (_, i) => [`KXNBAGAME-27JAN16A${i}-A`, `Team ${i} Winner?`, `Team ${i}`, i % 2 ? "sports.nba" : "sports.nhl", "KXNBAGAME", 40, 42, 41, 1000 - i, NOW + 9000, NOW + (i ? 5000 : 20)]);
const make = () => {
  const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as unknown as KalshiIndexFile), words = ix.words, n = { looked: 0 };
  ix.words = (i) => { n.looked++; return words(i); };
  return { ix, n };
};
const ask = (ix: ReturnType<typeof make>["ix"], page: number, now = NOW, more = {}) => searchKalshi(ix, { q: "team", page, page_size: 50, counts: true, ...more }, now);

test("the next page doesn't search again, and is the same as in a list nobody has searched yet", () => {
  const { ix, n } = make();
  const first = ask(ix, 1);
  n.looked = 0;
  const second = ask(ix, 2);
  expect(n.looked).toBe(0);
  expect(first).toEqual(ask(make().ix, 1));
  expect(second).toEqual(ask(make().ix, 2));
  expect(second.rows[0]!.ticker).not.toBe(first.rows[0]!.ticker);
});

test("another topic, filter or time is another search", () => {
  const { ix } = make();
  ask(ix, 1);
  for (const more of [{ topics: ["sports.nba"] }, { q: "team 7" }, { filter: { pays_min: 3 } }, { counts: false }]) expect(ask(ix, 1, NOW, more)).toEqual(ask(make().ix, 1, NOW, more));
});

test("a game that started is off the list half a minute later", () => {
  const { ix } = make();
  expect(ask(ix, 1).total).toBe(120);
  expect(ask(ix, 1, NOW + 31).total).toBe(119);
  expect(ask(ix, 1, NOW).total).toBe(120);   // a clock that goes back asks again
});
