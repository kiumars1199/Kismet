import { describe, expect, it } from "vitest";
import { choiceHasBets, reserveHeading } from "./headingReserve";

const facets = { topics: { "sports.nba": 5, "sports.nfl": 3, "sports.golf": 0, "politics.elections": 1 }, categories: { crypto: 2, sports: 8, world: 0 } };

describe("choiceHasBets", () => {
  it("a sport chip with open bets", () => expect(choiceHasBets({ topics: ["sports.nba"] }, facets)).toBe(true));
  it("a category chip with open bets", () => expect(choiceHasBets({ categories: ["crypto"] as never }, facets)).toBe(true));
  it("a topic from More with nothing open, or not in the counts", () => {
    expect(choiceHasBets({ topics: ["sports.golf"] }, facets)).toBe(false);
    expect(choiceHasBets({ topics: ["sports.cricket"] }, facets)).toBe(false);
    expect(choiceHasBets({ categories: ["world"] as never }, facets)).toBe(false);
  });
  it("several topics: one with open bets is enough (the list is all of them together)", () => {
    expect(choiceHasBets({ topics: ["sports.golf", "sports.nfl"], favorites_only: true }, facets)).toBe(true);
    expect(choiceHasBets({ topics: ["sports.golf", "sports.cricket"], favorites_only: true }, facets)).toBe(false);
  });
  it("Your topics with none in the URL reads the saved ones; a category saved as a topic counts too", () => {
    expect(choiceHasBets({ favorites_only: true }, facets, ["sports.nfl"])).toBe(true);
    expect(choiceHasBets({ favorites_only: true }, facets, ["crypto"])).toBe(true);
    expect(choiceHasBets({ favorites_only: true }, facets, ["sports.golf"])).toBe(false);
    expect(choiceHasBets({ favorites_only: true }, facets, [])).toBe(false);
  });
  it("saved topics are not a choice unless Your topics is on", () => expect(choiceHasBets({}, facets, ["sports.nfl"])).toBe(false));
  it("no choice, or no counts yet: not known", () => {
    expect(choiceHasBets({}, facets)).toBe(false);
    expect(choiceHasBets({ topics: ["sports.nba"] }, undefined)).toBe(false);
  });
});

describe("reserveHeading", () => {
  it("the plain view reserves nothing", () => expect(reserveHeading({ needed: false, sure: false, held: true })).toBe(false));
  it("a sport with open bets reserves nothing: the tabs stay where they are on the tap", () => expect(reserveHeading({ needed: true, sure: true, held: false })).toBe(false));
  it("a choice that may end on the tall answer reserves its height", () => expect(reserveHeading({ needed: true, sure: false, held: false })).toBe(true));
  it("once held, the height stays until the view is plain again", () => expect(reserveHeading({ needed: true, sure: true, held: true })).toBe(true));
});
