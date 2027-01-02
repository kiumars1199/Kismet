// Jan 2: "ohio state georgia" listed Ohio's and Sacramento State's games, "texas tech" found nothing in Check a bet, and "golden state" began with the Rockets' side.
import { expect, it } from "vitest";
import { severalAsked } from "@/lib/check/several";
import { parse } from "@/lib/search/parse";

it("a two-word name stays whole when nothing stands between the teams", () => {
  const parts = (q: string) => severalAsked(q)?.parts;
  expect(parts("ohio state georgia")).toEqual(["ohio state", "georgia"]);
  expect(parts("georgia ohio state")).toEqual(["georgia", "ohio state"]);
  expect(parts("north carolina duke")).toEqual(["north carolina", "duke"]);
  expect(parts("north carolina state duke")).toEqual(["north carolina state", "duke"]);
  expect(parts("golden state lakers")).toEqual(["golden state", "lakers"]);
  expect(parts("chiefs cowboys")).toEqual(["chiefs", "cowboys"]);
  expect(parts("ohio state")).toBeUndefined();   // one team
});
it("a school's Tech is not the topic, and Golden State is the Warriors", () => {
  expect(parse("texas tech").topics).toBeUndefined();
  expect(parse("texas tech").text).toEqual(["texas", "tech"]);
  expect(parse("tech").topics).toBeDefined();
  expect(parse("golden state").text).toEqual(["warriors"]);
});
