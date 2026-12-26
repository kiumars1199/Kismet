// Dec 26: a fresh server made the search words of all 164,000 Kalshi bets before it answered anyone. Now a search makes the ones it reads, and the
// rest are made ready afterwards, in slices.
import { expect, it, vi } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { whenAsked } from "@/lib/data/when-asked";
import type { KalshiIndexFile } from "@/lib/types";

it("makes each row's words once, when first asked for, and lets others run while it makes the rest", async () => {
  const of = vi.fn((n: number) => (n % 2 ? `n${n}` : ""));   // an empty answer is kept too
  const { at, ready } = whenAsked(Array.from({ length: 9000 }, (_, i) => i), of);
  expect(of).not.toHaveBeenCalled();
  expect([at(8001), at(8001), at(0), at(0)]).toEqual(["n8001", "n8001", "", ""]);
  expect(of).toHaveBeenCalledTimes(2);
  const done = ready();
  expect(of.mock.calls.length).toBeLessThan(9000);   // stopped after its first slice
  expect(at(8999)).toBe("n8999");
  await done;
  expect(of).toHaveBeenCalledTimes(9000);
});

it("a search finds the same before and after the words are ready", async () => {
  const row = (ticker: string, title: string, sub: string, topic: string, vol: number) => [ticker, title, sub, topic, ticker.split("-")[0], 40, 42, 41, vol, 2e9, null];
  const ix = indexFromFile({ meta: { fetched_at: 1 }, rows: [
    row("KXNFLGAME-26DEC27KCDEN-KC", "Kansas City at Denver", "Kansas City", "sports.nfl", 5), row("KXSPAIN-27", "Next Prime Minister of Spain?", "Yes", "politics", 9), row("KXAI-27", "Best AI model?", "Claude", "tech", 1),
  ] } as unknown as KalshiIndexFile);
  const found = () => ["chiefs", "kc", "ai", "spain", ""].map((q) => searchKalshi(ix, { q, page: 1, page_size: 10 }, 1).rows.map((r) => r.ticker));
  const before = found();
  expect(before).toEqual([["KXNFLGAME-26DEC27KCDEN-KC"], ["KXNFLGAME-26DEC27KCDEN-KC"], ["KXAI-27"], ["KXSPAIN-27"], ["KXSPAIN-27", "KXNFLGAME-26DEC27KCDEN-KC", "KXAI-27"]]);
  await ix.ready();
  expect(found()).toEqual(before);
});
