// Jan 2: "lakers win by 10 or more" on Today, with no such spread open, was read as "lakers win by 10" or "more": it listed Morez Johnson's points in
// Dallas against Houston, and nothing of the Lakers. "celtics not winning" began with "Utah not to win".
import { expect, it } from "vitest";
import { severalAsked } from "@/lib/check/several";
import { winnerAsked } from "@/lib/check/winner";
import { withoutNumber } from "@/lib/check/without-number";
import { parse } from "@/lib/search/parse";
import { plainLines } from "@/lib/search/typed";

it("the \"or\" of a number is not between two searches", () => {
  for (const q of ["lakers win by 10 or more", "chiefs 7 or more", "tatum 30 or more points", "bitcoin 90000 or above", "lakers 200 or fewer"]) expect(severalAsked(q), q).toBeUndefined();
  expect(severalAsked("celtics or knicks")).toMatchObject({ parts: ["celtics", "knicks"], any: true });
  expect(severalAsked("lakers by 10 or more and celtics")?.parts).toEqual(["lakers by 10 or more", "celtics"]);
});
it("a margin with \"points or more\" is the same as with \"or more\"", () => {
  for (const q of ["lakers win by 10 or more", "lakers win by 10 points or more", "lakers by 10 or more points", "lakers by 10+"]) { expect(plainLines(q), q).toBe("lakers -9.5"); expect(withoutNumber(q), q).toBe("lakers"); }
});
it("\"not winning\" is the team not to win", () => {
  const read = (s: string) => parse(s, {});
  expect(read("celtics aren't winning").text).toEqual(["celtics"]);
  for (const q of ["celtics not winning", "celtics aren't winning", "celtics not going to win"]) expect(winnerAsked(q, read), q).toEqual(winnerAsked("celtics not to win", read));
});
