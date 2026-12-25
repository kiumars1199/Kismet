// Dec 25: one row the server refuses (a note over 2,000 characters, a chance of 140) stopped an import, and trying again stopped at the same row.
import { expect, it } from "vitest";
import { fromCsv } from "@/lib/journal";
import { ROW } from "@/lib/repo/schemas";

const HEAD = "market_id,side_index,outcome,question,category,niche,price,shares,fee,placed_at,model_win_prob,model_edge,closing_price,result,settled_at,pnl_usd,note";
const row = (o: Record<string, string> = {}) => {
  const base: Record<string, string> = { market_id: "123", side_index: "0", outcome: "Yes", question: "Texans to beat Colts", category: "sports", niche: "nfl", price: "0.6", shares: "10", fee: "0.01", placed_at: "2026-12-01T10:00:00Z", model_win_prob: "0.7", model_edge: "0.09", closing_price: "0.62", result: "won", settled_at: "2026-12-02T10:00:00Z", pnl_usd: "3.9", note: "hi" };
  return HEAD.split(",").map((k) => (o[k] ?? base[k])!).join(",");
};
const read = (...rows: string[]) => fromCsv([HEAD, ...rows].join("\n"), []);

it("an ordinary row is read whole", () => {
  expect(read(row()).rows[0]).toMatchObject({ question: "Texans to beat Colts", fee: 0.01, model_win_prob: 0.7, model_edge: 0.09, closing_price: 0.62, pnl_usd: 3.9, note: "hi" });
});

it("every row it hands over is one the server takes", () => {
  const long = "x".repeat(5000);
  const odd: Record<string, string>[] = [{ note: long }, { question: long }, { outcome: long }, { category: long }, { niche: long }, { model_win_prob: "140" }, { closing_price: "-1" }, { fee: "-3" }, { fee: "9999999" }, { pnl_usd: "1e12" }, { model_edge: "-1e12" }];
  const { rows, skipped } = read(row(), ...odd.map((o) => row(o)));
  expect(rows).toHaveLength(odd.length + 1);
  expect(skipped).toBe(0);
  for (const r of rows) expect(ROW.journal.safeParse(r).error?.issues ?? []).toEqual([]);
});

it("a bet of an impossible size, or with no real id, is skipped and counted", () => {
  const { rows, skipped } = read(row({ shares: "1e10" }), row({ market_id: "9".repeat(101) }), row());
  expect([rows.length, skipped]).toEqual([1, 2]);
});
