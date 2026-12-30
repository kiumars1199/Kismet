// Dec 30: "super bowl" in the header's search offered the topic "College football" first, for its "bowl games".
import { expect, it } from "vitest";
import { topicsTyped } from "@/lib/data/suggest";

it("the Super Bowl is no college football, half typed too", () => {
  for (const q of ["super bowl", "Super Bow", "49ers super bowl", "pro bowl"]) expect(topicsTyped(q), q).toEqual([]);
});
it("a topic's own words still offer it", () => {
  for (const q of ["bowl", "bowl games", "alabama bowl"]) expect(topicsTyped(q), q).toEqual(q === "bowl games" ? topicsTyped("games") : ["sports.cfb"]);
  expect(topicsTyped("we")).toContain("weather");
  expect(topicsTyped("w")).toEqual([]);
});
