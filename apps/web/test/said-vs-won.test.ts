import { expect, it } from "vitest";
import { saidVsWon } from "@/lib/saidVsWon";

it("Results says how our chances compared with what happened, whichever way it falls", () => {
  expect(saidVsWon(0.85, 0.75)).toBe("Our chances were 10 points too high: the picks won less often than we said.");
  expect(saidVsWon(0.6, 0.66)).toBe("Our chances were 6 points too low: the picks won more often than we said.");
  expect(saidVsWon(0.704, 0.687)).toBe("Our chances have held up: the picks won about as often as we said.");
});
