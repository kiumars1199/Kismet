// Jan 1: "georgia" in Check a bet began with West Georgia's game while Georgia had a bowl to play, and "alabama" with Alabama State.
import { expect, it } from "vitest";
import { otherSchoolsLast } from "@/lib/collegeTeams";

const row = (event: string, niche = "ncaab") => ({ market: { niche, event } });
const order = (typed: string, ...rows: ReturnType<typeof row>[]) => otherSchoolsLast(rows, typed).map((r) => r.market.event);

it("the school typed leads the ones that only share its name", () => {
  expect(order("georgia", row("West Georgia Wolves vs. Lipscomb Bisons"), row("Georgia Southern Eagles vs. Troy Trojans"), row("BYU vs. Georgia: 1H Moneyline", "cfb"), row("Georgia Bulldogs vs. Auburn Tigers")))
    .toEqual(["BYU vs. Georgia: 1H Moneyline", "Georgia Bulldogs vs. Auburn Tigers", "West Georgia Wolves vs. Lipscomb Bisons", "Georgia Southern Eagles vs. Troy Trojans"]);
  expect(order("alabama", row("Alabama A&M Bulldogs vs. Grambling Tigers"), row("LSU Tigers vs. Alabama Crimson Tide"))[0]).toBe("LSU Tigers vs. Alabama Crimson Tide");
  expect(order("ohio state", row("Ohio State Buckeyes vs. Illinois Fighting Illini"))).toHaveLength(1);
});
it("other sports, other words and games found by a nickname keep their order", () => {
  const rows = [row("Commanders vs. Jaguars", "nfl"), row("Washington State Cougars vs. Gonzaga Bulldogs"), row("Washington Huskies vs. Oregon Ducks")];
  expect(order("washington", ...rows)).toEqual([rows[0]!, rows[2]!, rows[1]!].map((r) => r.market.event));
  expect(order("west georgia", row("West Georgia Wolves vs. A"), row("B vs. C"))).toEqual(["West Georgia Wolves vs. A", "B vs. C"]);
  expect(order("lakers", row("West Georgia Wolves vs. A"), row("B vs. C"))).toEqual(["West Georgia Wolves vs. A", "B vs. C"]);
});
