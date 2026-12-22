// Real Polymarket bets whose titles read badly: "to win by 1 or more point", "lose by 0 or less", "to hit (HIGH) $186 Week of", "If I Don't to Leave".
import { expect, it } from "vitest";
import { plainTitle } from "@/lib/card";

const t = (question: string, outcomes: [string, string], more: object = {}) => {
  const m = { question, event: question, category: "sports", niche: "cfb", market_type: "", ...more } as unknown as Parameters<typeof plainTitle>[0];
  return outcomes.map((outcome, side_index) => plainTitle(m, { outcome, side_index } as Parameters<typeof plainTitle>[1]));
};
const yn: [string, string] = ["Yes", "No"];

it.each([
  ["Spread: Kent State (-0.5)", ["Kent State", "Miami (OH)"], {}, ["Kent State to win by 1 or more points", "Miami (OH) to win or tie"]],
  ["Spread: Arsenal FC (-0.5)", ["Arsenal FC", "Chelsea FC"], { niche: "soccer" }, ["Arsenal to win by 1 or more goals", "Chelsea to win or draw"]],
  ["Map 1 Total Rounds: Over/Under 21.5", ["Over", "Under"], { niche: "esports", event: "magic vs Heroic" }, ["magic vs Heroic: 22 or more rounds on map 1", "magic vs Heroic: 21 or fewer rounds on map 1"]],
  ["Will Tesla, Inc. (TSLA) hit (LOW) $375 Week of November 16 2026?", yn, {}, ["Tesla, Inc. (TSLA) to fall to $375 the week of Nov 16", "Tesla, Inc. (TSLA) not to fall to $375 the week of Nov 16"]],
  ["Will NVIDIA (NVDA) hit (HIGH) $186 Week of November 16 2026?", yn, {}, ["NVIDIA (NVDA) to reach $186 the week of Nov 16", "NVIDIA (NVDA) not to reach $186 the week of Nov 16"]],
  ["Will “If I Don't Leave I'm Gonna Stay” by Carly Pearce win Musical Event of the Year?", yn, {}, ["“If I Don't Leave I'm Gonna Stay” by Carly Pearce to win Musical Event of the Year", "“If I Don't Leave I'm Gonna Stay” by Carly Pearce not to win Musical Event of the Year"]],
  ["Will the Arizona Cardinals D/ST be the top scorer?", yn, {}, ["The Arizona Cardinals D/ST to be the top scorer", "The Arizona Cardinals D/ST not to be the top scorer"]],
] as [string, [string, string], object, string[]][])("%s", (q, o, more, want) => expect(t(q, o, more)).toEqual(want));
