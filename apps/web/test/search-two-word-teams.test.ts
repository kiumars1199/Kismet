// Jan 2: "ohio state georgia" listed Ohio's and Sacramento State's games, "texas tech" found nothing in Check a bet, and "golden state" began with the Rockets' side.
import { expect, it } from "vitest";
import { severalAsked } from "@/lib/check/several";
import { withoutOdds } from "@/lib/check/typed-odds";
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
  expect(parts("lamar jackson")).toBeUndefined();   // Lamar and Jackson State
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
it("a week's or a game's number is not odds", () => {
  for (const q of ["nfl week 18", "week 18", "lakers game 7", "formula 1"]) expect(withoutOdds(q), q).toBeUndefined();
  expect(withoutOdds("lakers 60")).toBe("lakers");
  expect(withoutOdds("nfl week 18 +150")).toBe("nfl week 18");
});
it("the prices nearest the one typed, when no bet has it", () => {
  const rows = ["Bitcoin above $50,000 on January 4?", "Bitcoin between $90,000 and $92,000 on January 4?", "Will Bitcoin reach $95k in January?", "Bitcoin up or down?"].map((question, i) => ({ question, closes_at: i }));
  const got = (q: string) => nearestPrices(rows, priceAsked(q)!, (r) => r).map((r) => rows.indexOf(r));
  expect(got("bitcoin 100k")).toEqual([2, 1, 0]);
  expect(got("bitcoin above 100k")).toEqual([2, 0]);   // a range is not "above"
  const dips = [{ question: "Will Bitcoin dip to $99,000 in January?", closes_at: 0 }, { question: "Will Bitcoin reach $75,000 in January?", closes_at: 1 }];
  expect(nearestPrices(dips, priceAsked("bitcoin above 100k")!, (r) => r, true)).toEqual([dips[1]]);   // nor is a dip (Jan 2)
  expect(nearestPrices(dips, priceAsked("bitcoin 100k")!, (r) => r)).toEqual(dips);
});
