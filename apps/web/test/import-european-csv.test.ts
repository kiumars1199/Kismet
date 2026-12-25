// Dec 25: Excel set to most European languages saves a CSV with semicolons and "0,62": every bet of such a file was skipped.
import { describe, expect, it } from "vitest";
import { fromCsv, toCsv } from "@/lib/journal";
import type { JournalEntry } from "@/lib/repo/types";

const bet = (o: Partial<JournalEntry> = {}): JournalEntry => ({
  id: "1", market_id: "6417673", side_index: 1, outcome: "Texans", question: "Colts at Texans; week 12, 2026", category: "sports", niche: "nfl", price: 0.62, shares: 16.13, fee: 0.02,
  placed_at: "2026-11-19T03:04:05.000Z", model_win_prob: 0.7, model_edge: 0.06, closing_price: null, result: "won", settled_at: "2026-11-20T04:00:00.000Z", pnl_usd: -5.5, tags: [], note: 'a "note"', ...o,
}) as JournalEntry;
/** The same file as such an Excel writes it. */
const resaved = (csv: string, sep: string) => csv.split("\n").map((line) => {
  const cells = line.match(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)!.map((c) => c.replace(/,$/, "")).slice(0, 17);
  return cells.map((c) => (/^'?-?\d+\.\d+$/.test(c) ? c.replace(".", ",") : c)).join(sep);
}).join("\r\n");

describe("importing a file saved again by a spreadsheet", () => {
  const plain = fromCsv(toCsv([bet(), bet({ price: 0.5, note: null })]));
  it("our own file reads as before", () => {
    expect(plain.rows).toHaveLength(2);
    expect(plain.rows[0]).toMatchObject({ price: 0.62, shares: 16.13, pnl_usd: -5.5, question: "Colts at Texans; week 12, 2026", settled_at: "2026-11-20T04:00:00.000Z" });
  });
  it.each([["semicolons", ";"], ["tabs", "\t"]])("%s and decimal commas give the same bets", (_n, sep) => {
    const file = resaved(toCsv([bet(), bet({ price: 0.5, note: null })]), sep);
    expect(file).toContain("0,62");
    expect(fromCsv(file)).toEqual(plain);
  });
  it("a settled date nobody can read is left out, one in another form is stored as a real date", () => {
    const at = (v: string) => fromCsv(toCsv([bet({ settled_at: v })])).rows[0]!.settled_at;
    expect(at("20.11.2026 04h")).toBeNull();
    expect(at("2026-11-20 04:00:00+00")).toBe("2026-11-20T04:00:00.000Z");
  });
  it("with commas between the columns, a number is never read with a decimal comma", () => {
    const csv = toCsv([bet()]).replace(",0.62,", ',"0,62",');
    expect(fromCsv(csv)).toMatchObject({ rows: [], skipped: 1 });
  });
});
