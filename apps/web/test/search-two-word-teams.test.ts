// Jan 2: "ohio state georgia" listed Ohio's and Sacramento State's games, "texas tech" found nothing in Check a bet, and "golden state" began with the Rockets' side.
import { expect, it } from "vitest";
import { severalAsked } from "@/lib/check/several";
import { nearestPrices, priceAsked } from "@/lib/check/typed-price";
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
  expect(parts("toronto maple leafs senators")).toEqual(["toronto maple leafs", "senators"]);
  expect(parts("pittsburgh penguins ottawa senators")).toEqual(["pittsburgh penguins", "ottawa senators"]);
  expect(parts("real madrid getafe")).toEqual(["real madrid", "getafe"]);
  expect(parts("kansas city chiefs buffalo bills")).toEqual(["chiefs", "bills"]);   // five words: too many to read
  expect(parts("boston red sox yankees")).toEqual(["red sox", "yankees"]);
});
it("a school's Tech is not the topic, and Golden State is the Warriors", () => {
  expect(parse("texas tech").topics).toBeUndefined();
  expect(parse("texas tech").text).toEqual(["texas", "tech"]);
  expect(parse("tech").topics).toBeDefined();
  expect(parse("golden state").text).toEqual(["warriors"]);
});
it("the prices nearest the one typed, when no bet has it", () => {
  const rows = ["Bitcoin above $50,000 on January 4?", "Bitcoin between $90,000 and $92,000 on January 4?", "Will Bitcoin reach $95k in January?", "Bitcoin up or down?"].map((question, i) => ({ question, closes_at: i }));
  const got = (q: string) => nearestPrices(rows, priceAsked(q)!, (r) => r).map((r) => rows.indexOf(r));
  expect(got("bitcoin 100k")).toEqual([2, 1, 0]);
  expect(got("bitcoin above 100k")).toEqual([2, 0]);   // a range is not "above"
});
