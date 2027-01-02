// Real Polymarket bets whose titles read badly: "to win by 1 or more point", "lose by 0 or less", "to hit (HIGH) $186 Week of", "If I Don't to Leave".
import { expect, it } from "vitest";
import { fullTitle, loggedTitle, plainTitle } from "@/lib/card";

const t = (question: string, outcomes: [string, string], more: object = {}) => {
  const m = { question, event: question, category: "sports", niche: "cfb", market_type: "", ...more } as unknown as Parameters<typeof plainTitle>[0];
  return outcomes.map((outcome, side_index) => plainTitle(m, { outcome, side_index } as Parameters<typeof plainTitle>[1]));
};
const yn: [string, string] = ["Yes", "No"];

it.each([
  ["Spread: Kent State (-0.5)", ["Kent State", "Miami (OH)"], {}, ["Kent State to win by 1 or more points", "Miami (OH) to win or tie"]],
  ["Spread: Arsenal FC (-0.5)", ["Arsenal FC", "Chelsea FC"], { niche: "soccer" }, ["Arsenal to win by 1 or more goals", "Chelsea to win or draw"]],
  ["C.J. Stroud: Passing Yards O/U 199.5", ["Over", "Under"], { niche: "nfl", event: "Colts vs. Texans - Player Props" }, ["C.J. Stroud: 200 or more passing yards", "C.J. Stroud: 199 or fewer passing yards"]],
  ["S&P 500 (SPY) closes above $775 on November 17?", yn, {}, ["S&P 500 (SPY) to close above $775 on Nov 17", "S&P 500 (SPY) to close at or below $775 on Nov 17"]],
  ["Ethereum above 1,860 on November 17, 2AM ET?", yn, {}, ["Ethereum above 1,860 on Nov 17, 2AM ET", "Ethereum at or below 1,860 on Nov 17, 2AM ET"]],
  ["Anthony Gould: Anytime Touchdown", yn, {}, ["Anthony Gould to score a touchdown", "Anthony Gould not to score a touchdown"]],
  ["Anthony Gould: Team First TD (Indianapolis Colts)", yn, {}, ["Anthony Gould to score the Indianapolis Colts' first touchdown", "Anthony Gould not to score the Indianapolis Colts' first touchdown"]],
  ["Emari Demercado: 2+ Touchdowns", yn, {}, ["Emari Demercado: 2 or more touchdowns", "Emari Demercado: 1 or fewer touchdowns"]],
  ["Rangers FC vs. Aberdeen FC: Draw at halftime?", yn, {}, ["Rangers vs Aberdeen: a draw at halftime", "Rangers vs Aberdeen: not a draw at halftime"]],
  ["SPY Opens Up or Down on November 17?", ["Up", "Down"], {}, ["SPY to open up (Nov 17)", "SPY to open down (Nov 17)"]],
  ["Walmart (WMT) Q3 US eCommerce sales growth 17% to 21%?", yn, {}, ["Walmart (WMT) Q3 US eCommerce sales growth 17% to 21%", "Walmart (WMT) Q3 US eCommerce sales growth not 17% to 21%"]],
  ["Rangers FC leading at halftime?", yn, {}, ["Rangers to lead at halftime", "Rangers not to lead at halftime"]],
  ["Fight to Go the Distance?", yn, {}, ["Fight to go the distance", "Fight not to go the distance"]],
  ["Bitcoin Up or Down on November 17?", ["Up", "Down"], {}, ["Bitcoin to go up (Nov 17)", "Bitcoin to go down (Nov 17)"]],
  ["Will the Bank of Korea hike by 25 bps at the November 2026 meeting?", yn, {}, ["The Bank of Korea to hike by 25 bps at the Nov 2026 meeting", "The Bank of Korea not to hike by 25 bps at the Nov 2026 meeting"]],
  ["Will it snow in Kansas City, MO by November 15?", yn, {}, ["Snow in Kansas City, MO by Nov 15", "No snow in Kansas City, MO by Nov 15"]],
  ["Will there be a red flag during the race?", yn, {}, ["A red flag during the race", "No red flag during the race"]],
  ["Map 1 Total Rounds: Over/Under 21.5", ["Over", "Under"], { niche: "esports", event: "magic vs Heroic" }, ["magic vs Heroic: 22 or more rounds on map 1", "magic vs Heroic: 21 or fewer rounds on map 1"]],
  ["Will Tesla, Inc. (TSLA) hit (LOW) $375 Week of November 16 2026?", yn, {}, ["Tesla, Inc. (TSLA) to fall to $375 the week of Nov 16", "Tesla, Inc. (TSLA) not to fall to $375 the week of Nov 16"]],
  ["Will NVIDIA (NVDA) hit (HIGH) $186 Week of November 16 2026?", yn, {}, ["NVIDIA (NVDA) to reach $186 the week of Nov 16", "NVIDIA (NVDA) not to reach $186 the week of Nov 16"]],
  ["Will “If I Don't Leave I'm Gonna Stay” by Carly Pearce win Musical Event of the Year?", yn, {}, ["“If I Don't Leave I'm Gonna Stay” by Carly Pearce to win Musical Event of the Year", "“If I Don't Leave I'm Gonna Stay” by Carly Pearce not to win Musical Event of the Year"]],
  ["Will the Arizona Cardinals D/ST be the top scorer?", yn, {}, ["The Arizona Cardinals D/ST to be the top scorer", "The Arizona Cardinals D/ST not to be the top scorer"]],
] as [string, [string, string], object, string[]][])("%s", (q, o, more, want) => expect(t(q, o, more)).toEqual(want));

it("a bet named away from its card keeps its game", () => {
  const m = { question: "Spread: Lakers (-12.5)", event: "Hornets vs. Lakers", category: "sports", niche: "nba", market_type: "" } as unknown as Parameters<typeof fullTitle>[0];
  expect(fullTitle(m, { outcome: "Hornets", side_index: 1 })).toBe("Hornets to win, or lose by 12 or less (vs Lakers)");
  expect(fullTitle({ ...m, question: "Hornets vs. Lakers: O/U 224.5" }, { outcome: "Under", side_index: 1 })).toBe("Hornets vs Lakers: 224 or fewer points");
  expect(fullTitle({ ...m, question: "Will it rain in NYC on November 17?", event: "NYC rain" }, { outcome: "No", side_index: 1 })).toBe("No rain in NYC on Nov 17");
});
it.each([
  ["Hornets vs. Lakers", "Lakers", "Lakers to beat Hornets"],
  ["Hornets vs. Lakers: O/U 224.5", "Over", "Hornets vs Lakers: 225 or more points"],
  ["Spread: Lakers (-12.5)", "Hornets", "Hornets to win, or lose by 12 or less"],
  ["Set 1 Winner: Daniil Glinka vs Nishesh Basavareddy", "Daniil Glinka", "Daniil Glinka to win set 1 (vs Nishesh Basavareddy)"],
  ["Counter-Strike: magic vs Heroic - Map 1 Winner", "Heroic", "Heroic to win map 1 (vs magic)"],
])("a logged bet: %s + %s", (q, o, want) => expect(loggedTitle(q, o, 1, "nba")).toBe(want));
