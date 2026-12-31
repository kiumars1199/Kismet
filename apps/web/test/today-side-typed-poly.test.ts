// Dec 31, on Polymarket's real list: Today showed "47 or fewer points" for "over 47.5", and players not to score for "anytime touchdown" (Kalshi's too).
import { expect, it } from "vitest";
import { sideTyped } from "@/lib/filters/sideTyped";
import { parse } from "@/lib/search/parse";
import type { StoreMarket } from "@/lib/types";

const market = (question: string, sides: string[] = ["Yes", "No"], id = "1") => ({ id, question, event_id: "e", sides: sides.map((outcome, side_index) => ({ outcome, side_index })) }) as unknown as StoreMarket;
const side = (q: string, m: StoreMarket) => sideTyped(q, parse(q).text.join(" "), [m], (s) => parse(s), () => true)?.(m)?.outcome;

const total = market("Memphis vs. Louisiana Tech: O/U 47.5", ["Over", "Under"]), above = market("Will the price of Bitcoin be above $54,000 on December 31?"), low = market("Will South Korea ETF (EWY) hit (LOW) $118 in December?");
it.each([
  ["memphis over 47.5", total, "Over"], ["memphis under 47.5", total, "Under"], ["memphis 47.5", total, undefined],
  ["bitcoin above 54000", above, "Yes"], ["bitcoin under 54000", above, "No"], ["ewy under 118", low, "Yes"],
  ["bitcoin above 52000", market("Will the price of Bitcoin be between $52,000 and $54,000 on December 31?"), undefined],
  ["lakers", total, undefined],
])("%s", (q, m, want) => expect(side(q, m)).toBe(want));

const kelce = market("Travis Kelce: Anytime Touchdown"), kalshi = market("Denver vs Kansas City: 1st Touchdown", ["Travis Kelce", "Not Travis Kelce"], "kalshi:KXNFLFIRSTTD-26DEC27KCDEN-KCTK87"), two = market("Drew Allar: Passing Touchdowns O/U 1.5", ["Over", "Under"]);
it("a touchdown typed is the player scoring it, unless a not was typed", () => {
  expect(side("kelce touchdown", kelce)).toBe("Yes");
  expect(side("anytime td", kelce)).toBe("Yes");
  expect(side("kelce no touchdown", kelce)).toBe("No");
  expect(side("first touchdown scorer", kalshi)).toBe("Travis Kelce");
  expect(side("allar passing touchdowns", two)).toBeUndefined();
  expect(side("allar over 1.5 touchdowns", two)).toBe("Over");
});

it("a draw typed is the draw; win or draw is not", () => {
  const draw = market("Will Arsenal FC vs. Brentford FC end in a draw?");
  expect(side("arsenal draw", draw)).toBe("Yes");
  for (const q of ["arsenal", "arsenal win or draw", "arsenal draw no bet"]) expect(side(q, draw), q).toBeUndefined();
});

// "ravens -3.5" listed "Bengals to win, or lose by 3 or fewer" on Polymarket's list, and first the 3rd quarter's.
it("a spread typed is that team at that line", () => {
  const line = (q: string, a: string, b: string, id: string) => ({ ...market(q, [a, b], id), niche: "nfl" }) as StoreMarket;
  const all = [line("Spread: Ravens (-3.5)", "Ravens", "Bengals", "r3"), line("Spread: Ravens (-7.5)", "Ravens", "Bengals", "r7"), line("Spread: Bengals (-3.5)", "Bengals", "Ravens", "b3"),
    line("3Q Spread: Ravens (-3.5)", "Ravens", "Bengals", "q3"), market("Derrick Henry: Rushing Yards O/U 39.5", ["Over", "Under"], "dh")];
  const listed = (q: string, from = all) => { const f = sideTyped(q, parse(q).text.join(" "), from, (s) => parse(s), () => true)!; return from.flatMap((m) => { const s = f(m); return s ? [`${m.id} ${s.outcome}`] : []; }); };
  expect(listed("ravens -3.5")).toEqual(["r3 Ravens"]);
  expect(listed("ravens -3")).toEqual(["r3 Ravens"]);
  expect(listed("baltimore -3.5")).toEqual(["r3 Ravens"]);
  expect(listed("ravens +3.5")).toEqual(["b3 Ravens"]);
  expect(listed("bengals +3.5")).toEqual(["r3 Bengals"]);
  expect(listed("ravens by 7")).toEqual(["r3 Ravens", "r7 Ravens"]);   // no -6.5 here: the lines the Ravens give, never the ones they take
  expect(listed("bengals +3.5", [all[2]!])).toEqual(["b3 Bengals"]);     // only the other kind of line: still the team typed
});

// Dec 31, Polymarket's list: "ravens moneyline" was the Bengals, "lakers lose" the Lakers to win, and "arsenal win" began with nine spreads.
it("a winner typed is that team's side, and only the bets on who wins", () => {
  const bet = (id: string, question: string, sides: [string, string], event = question, market_type = "moneyline", niche = "nfl") => ({ ...market(question, sides, id), event, market_type, niche }) as StoreMarket;
  const list = (from: StoreMarket[]) => (q: string) => { const f = sideTyped(q, parse(q).text.join(" "), from, (s) => parse(s), () => true); return from.flatMap((m) => { const s = f?.(m); return s ? [`${m.id} ${s.outcome}`] : []; }); };
  const nfl = list([bet("game", "Ravens vs. Bengals", ["Ravens", "Bengals"]), bet("1q", "Ravens vs. Bengals: 1Q Moneyline", ["Ravens", "Bengals"], "Ravens vs. Bengals"), bet("line", "Spread: Ravens (-3.5)", ["Ravens", "Bengals"], "Ravens vs. Bengals", "spreads")]);
  for (const q of ["ravens moneyline", "ravens win", "baltimore wins", "ravens beat bengals", "bengals lose", "ravens won't lose"]) expect(nfl(q), q).toEqual(["game Ravens"]);
  for (const q of ["ravens lose", "ravens won't win", "not ravens", "bengals ml"]) expect(nfl(q), q).toEqual(["game Bengals"]);
  const ev = "Arsenal FC vs. Brentford FC", soccer = list([bet("ars", "Will Arsenal FC win on 2027-01-05?", ["Yes", "No"], ev, "moneyline", "soccer"), bet("bre", "Will Brentford FC win on 2027-01-05?", ["Yes", "No"], ev, "moneyline", "soccer"),
    bet("draw", "Will Arsenal FC vs. Brentford FC end in a draw?", ["Yes", "No"], ev, "moneyline", "soccer")]);
  expect(soccer("arsenal win")).toEqual(["ars Yes"]);
  expect(soccer("arsenal lose")).toEqual(["bre Yes"]);
  expect(soccer("arsenal win or draw")).toEqual(["bre No"]);   // not the draw bet's No, which a Brentford win pays too
  expect(soccer("arsenal not to win")).toEqual(["ars No"]);
});
