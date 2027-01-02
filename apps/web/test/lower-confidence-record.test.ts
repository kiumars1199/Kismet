import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
// Dec 24: it looked tappable, did nothing, and its hidden reason was untrue ("tracks single bets only": these are single bets).
it("a lower-confidence bet says why it has no live record, in plain sight", () => {
  const why = readFileSync("components/market/card/Why.tsx", "utf8");
  expect(why).toContain("Our record counts Best bets only.");
  expect(why).not.toContain("cursor-help");
});
