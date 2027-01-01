// Jan 1, Polymarket's bets: "ravens to cover" began with the Bengals, "btts arsenal" with "at least one team not to score", and "draw" with a tie's No.
import { expect, it } from "vitest";
import { sideTyped } from "@/lib/filters/sideTyped";
import { parse } from "@/lib/search/parse";
import type { StoreMarket } from "@/lib/types";

const bet = (question: string, names: [string, string], niche = "nfl", ok = true) =>
  ({ id: question, event_id: "e", event: "Ravens vs. Bengals", question, niche, market_type: /Spread/.test(question) ? "spreads" : "other", ok, sides: names.map((outcome, side_index) => ({ outcome, side_index, ask: 0.5 })) }) as unknown as StoreMarket;
const picks = (q: string, ...ms: StoreMarket[]) => {
  const f = sideTyped(q, parse(q).text.join(" "), ms, (s) => parse(s), (m) => (m as unknown as { ok: boolean }).ok);
  return ms.map((m) => { const s = f?.(m); return s ? s.outcome : s; });
};
const gives = bet("Spread: Ravens (-3.5)", ["Ravens", "Bengals"]), takes = bet("Spread: Bengals (-9.5)", ["Bengals", "Ravens"]), half = bet("1H Spread: Ravens (-3.5)", ["Ravens", "Bengals"]);
const other = bet("Spread: Chiefs (-3.5)", ["Chiefs", "Chargers"]), total = bet("Ravens vs. Bengals: O/U 50.5", ["Over", "Under"]);

it("a team to cover is that team's side of its game's spreads", () => {
  for (const q of ["ravens to cover", "ravens cover", "ravens cover the spread", "ravens spread", "will the ravens cover"]) expect(picks(q, gives, takes, half, other, total), q).toEqual(["Ravens", "Ravens", null, null, null]);
  for (const q of ["ravens won't cover", "ravens don't cover", "ravens not to cover"]) expect(picks(q, gives, takes), q).toEqual(["Bengals", "Bengals"]);
  expect(picks("ravens first half spread", half)).toEqual(["Ravens"]);
});
it("both teams named, or none: the list's own side", () => {
  expect(picks("ravens bengals spread", gives)).toEqual([undefined]);
  expect(picks("nfl spreads", gives)).toEqual([undefined]);
});
it("a magazine's cover is a word, not a spread", () => expect(parse("time magazine cover").marketTypes).toBeUndefined());
it("both teams to score is the Yes, unless a no was typed", () => {
  const btts = bet("Arsenal FC vs. Ipswich Town FC: Both Teams to Score", ["Yes", "No"], "soccer");
  for (const q of ["btts arsenal", "both teams to score", "arsenal btts"]) expect(picks(q, btts), q).toEqual(["Yes"]);
  expect(picks("btts no", btts)).toEqual(["No"]);
});
it("a draw is the tie; one hardly traded is not offered", () => {
  expect(picks("draw", bet("Exact Margin: Tie", ["Yes", "No"]), bet("Exact Margin: Tie", ["Yes", "No"], "cfb", false))).toEqual(["Yes", null]);
});
