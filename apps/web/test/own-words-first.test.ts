// "gold" in Check a bet began with the Golden Eagles, "oil" with the Oilers (Jan 1).
import { describe, expect, it } from "vitest";
import { ownWordsFirst } from "@/lib/check/phrase-first";

const first = (rows: string[], q: string) => ownWordsFirst(rows, q, (r) => r);

describe("ownWordsFirst", () => {
  it("a title with the word itself goes before one where a longer word starts with it", () => {
    expect(first(["Golden Knights to beat Blues", "Gold (XAUUSD) to reach $4,200"], "gold")[0]).toContain("XAUUSD");
    expect(first(["Edmonton Oilers to beat Red Wings", "WTI Crude Oil (WTI) to reach $90"], "oil")[0]).toContain("Crude Oil");
  });
  it("a plural is the same word", () => {
    const rows = ["Chiefs to beat Chargers", "A new White House chief of staff"];
    expect(first(rows, "chief")).toEqual(rows);
  });
  it("no title with every word, or no word: the order stays", () => {
    const rows = ["Lakers to beat Celtics", "Ravens to beat Chiefs"];
    expect(first(rows, "rav")).toEqual(rows);
    expect(first(rows, "")).toEqual(rows);
  });
});
