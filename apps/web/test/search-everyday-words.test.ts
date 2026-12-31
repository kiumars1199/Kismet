// Dec 31, on the real published list: an everyday word no bet has was taken for a team or a player a letter or two away.
import { expect, it } from "vitest";
import { buildSearch } from "@/lib/search/index";
import type { StoreMarket } from "@/lib/types";

const market = (id: string, question: string) => ({ id, slug: id, question, event: question, sides: [{ outcome: "Yes" }, { outcome: "No" }], tags: [], volume: 1, derived: {}, best: { win_prob: 0.5 } }) as unknown as StoreMarket;
const search = buildSearch([market("heat", "Heat to win"), market("blazers", "Portland Trail Blazers to win"), market("catch", "Zay Flowers: longest reception"), market("palestine", "Austria to recognize Palestine"),
  market("robot", "Tesla to sell a robot"), market("packers", "Packers to win")], new Map());
const found = (q: string) => [...(search.find(q) ?? new Map()).keys()];

it.each(["wheat", "trial", "recession", "valentine", "hackers"])("%s, with no bet on it, finds nothing", (q) => expect(found(q)).toEqual([]));
it("a plural and a slip still find the bet", () => {
  expect(found("robots")).toEqual(["robot"]);
  expect(found("pakcers")).toEqual(["packers"]);
  expect(found("receptoin")).toEqual(["catch"]);
  expect(found("trial blazers")).toEqual(["blazers"]);
});
it("the word itself is found when a bet has it", () => expect([...buildSearch([market("us", "US recession in 2026")], new Map()).find("recession")!.keys()]).toEqual(["us"]));
