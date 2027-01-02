// Jan 2: "uga", "vols", "osu", "uva", "nova" and "jmu" found nothing of Polymarket's, which writes a school's name out.
import { expect, it } from "vitest";
import { typedSides } from "@/lib/check/named-side";
import { otherSchool, polySchoolWords } from "@/lib/collegeTeams";
import { parse } from "@/lib/search/parse";
import type { Side, StoreMarket } from "@/lib/types";

const words = (event: string, niche = "ncaab") => polySchoolWords({ niche, event });
it("the letters and short names of both schools of a college game", () => {
  expect(words("Georgia Bulldogs vs. Ohio State Buckeyes")).toEqual(expect.arrayContaining(["uga", "dawgs", "osu"]));
  expect(words("BYU vs. Georgia - Exact Margin", "cfb")).toContain("uga");
  expect(words("Georgetown Hoyas vs. St. John's Red Storm")).toContain("johnnies");
  expect(words("Miami (OH) RedHawks vs. Akron Zips")).not.toContain("um");
  expect(words("Syracuse Orange vs. Miami Hurricanes")).toEqual(expect.arrayContaining(["cuse", "um"]));
});
it("not for another school with the name in it, another league, or words that mean something else", () => {
  expect(words("Georgia State Panthers vs. Michigan Tech Huskies")).toEqual([]);
  expect(words("Tennessee vs. Florida", "nba")).toEqual([]);
  expect(words("Kentucky Wildcats vs. TCU Horned Frogs")).not.toContain("uk");
  expect(words("Kentucky Wildcats vs. TCU Horned Frogs")).not.toContain("texas");
});
it("the school typed by its letters is the one to win, as it is by its name", () => {
  const sides = ["Auburn Tigers", "Georgia Bulldogs"].map((outcome, i) => ({ side_index: i, outcome, ask: 0.5 })) as Side[];
  const market = { id: "g", niche: "ncaab", event: "Auburn Tigers vs. Georgia Bulldogs", question: "Auburn Tigers vs. Georgia Bulldogs", market_type: "moneyline", sides } as unknown as StoreMarket;
  for (const q of ["uga", "dawgs", "georgia"]) expect(typedSides([{ market, side: sides[0]! }], q, (s) => parse(s))[0]!.side.outcome, q).toBe("Georgia Bulldogs");
});
it("\"unc\" is North Carolina's, before the other schools with UNC in their name", () => {
  const other = otherSchool("unc")!;
  for (const event of ["Charleston Southern Buccaneers vs. UNC Asheville Bulldogs", "UNCG Spartans vs. Chattanooga Mocs"]) expect(other({ niche: "ncaab", event }), event).toBe(true);
  expect(other({ niche: "ncaab", event: "North Carolina State Wolfpack vs. North Carolina Tar Heels" })).toBe(false);
});
