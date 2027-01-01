// Dec 31: a won weather bet and a lost Netflix bet were listed under "Profit by sport".
import { expect, it } from "vitest";
import { splitTitle } from "@/lib/journal";
import type { JournalEntry } from "@/lib/repo/types";

const bet = (category: string, result: string | null) => ({ category, result }) as unknown as JournalEntry;

it("the profit table is named after a sport only when every settled bet is on one", () => {
  expect(splitTitle([bet("sports", "won"), bet("sports", "lost")])).toBe("Profit by sport");
  expect(splitTitle([bet("sports", "won"), bet("weather", "lost")])).toBe("Profit by kind of bet");
  expect(splitTitle([bet("sports", "won"), bet("weather", null)])).toBe("Profit by sport");   // still open: not in the table
});
