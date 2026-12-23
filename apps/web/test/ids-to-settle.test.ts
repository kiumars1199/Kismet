// Dec 23: with over 1,000 unfinished bets /api/settle refused the list on every visit, while My bets said "They'll update next visit".
import { expect, it } from "vitest";
import { idsToSettle } from "@/lib/journal";
import type { JournalEntry } from "@/lib/repo/types";

const bet = (id: string, day: number, o: Partial<JournalEntry> = {}) =>
  ({ id, market_id: id, result: null, closing_price: null, placed_at: new Date(Date.UTC(2020, 0, day)).toISOString(), ...o }) as JournalEntry;

it("asks about 200 at most: no result yet first, newest first, each market once, no id a market can't have", () => {
  const rows = [bet("graded", 5000, { result: "won" }), bet("x".repeat(300), 4000), ...Array.from({ length: 1500 }, (_, i) => bet(`m${i}`, i)), bet("m1499", 1499)];
  const ids = idsToSettle(rows);
  expect([ids.length, new Set(ids).size, ids[0], ids[199]]).toEqual([200, 200, "m1499", "m1300"]);
  expect(idsToSettle([rows[0]!, bet("open", 1)])).toEqual(["open", "graded"]);   // a graded bet still wants its closing price, after the open ones
});
