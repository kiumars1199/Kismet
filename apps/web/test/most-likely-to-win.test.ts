// Jan 2: "most likely to win" listed coaches to be fired, and "thursday night football" with no such game said it showed "every match" over NFL bets.
import { expect, it } from "vitest";
import { parse, relax, relaxedNote } from "@/lib/search/parse";

it("most likely to win: the favorites, also in a league or on a day", () => {
  for (const q of ["most likely to win", "who is most likely to win?", "most likely winners", "nba most likely to win", "most likely to win tonight"]) {
    expect(parse(q), q).toMatchObject({ side: "favorite", text: [] });
  }
  expect(parse("nba most likely to win").topics).toEqual(["sports.nba"]);
});
it("before a prize only the asking is dropped", () => {
  const p = parse("who is most likely to win the super bowl");
  expect(p.side).toBeUndefined();
  expect(p.text.join(" ")).toMatch(/super bowl/);
  expect(p.text.join(" ")).not.toMatch(/likely/);
});
it("the notice names the NFL when only the day was dropped", () => {
  const now = Date.UTC(2027, 0, 2, 12);
  for (const [q, all] of [["thursday night football", "NFL, Thursday"], ["nfl thursday night football", "NFL, Thursday"]] as const) {
    const p = parse(q, { now });
    expect(relaxedNote(p, relax(p, "time")!), q).toBe(`No bets match all of ${all} right now. Showing NFL instead, best first.`);
  }
});
