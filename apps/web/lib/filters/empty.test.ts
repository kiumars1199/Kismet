import { describe, expect, it } from "vitest";
import { emptyList, hasFilters } from "./empty";
import { defaultState } from "./state";

const s = (o: object = {}) => ({ ...defaultState(), ...o });
describe("an empty All bets page always offers a button that changes something", () => {
  it("words only: long shots first, then clearing the search", () => {
    expect(emptyList(s({ q: "lakers" })).way).toBe("show_long_shots");
    expect(emptyList(s({ q: "lakers", win_prob_min: 0 })).way).toBe("clear_search");
  });
  it("no long shot matches either: it does not send you to a second empty page (Dec 31)", () => {
    expect(emptyList(s({ q: "zzqx" }), 0)).toMatchObject({ way: "clear_search", label: "Clear search", line: "Nothing open matches “zzqx”. Try fewer words, or a team, a city or a topic." });
    expect(emptyList(s({ q: "lakers" }), 3).way).toBe("show_long_shots");
  });
  it("words and a filter: clear the filters", () => {
    expect(emptyList(s({ q: "lakers", topics: ["sports.nba"] })).way).toBe("clear_filters");
    expect(emptyList(s({ q: "lakers", win_prob_min: 0.8 })).way).toBe("clear_filters");
  });
  it("filters only: start over", () => expect(emptyList(s({ topics: ["sports.nba"] })).way).toBe("reset"));
  it("a page or an order hides nothing", () => expect(hasFilters(s({ q: "x", page: 2, sort: { key: "closes", dir: "asc" } }))).toBe(false));
});
