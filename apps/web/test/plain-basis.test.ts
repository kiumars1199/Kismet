// Dec 24: what a number stands on, in words. It named the card's topic, not the history used: a basketball player's bet whose estimate stands
// on every sport said "NBA bets of every kind". And Check a bet's "Why this number?" read "Model: NBA · props · ~1 h · 308 eff. samples".
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { basisWords, beforeClose, plainBasis } from "@/components/market/labels";
import { buildCheck } from "@/lib/check/response";
import type { StoreMarket } from "@/lib/types";

const all = (JSON.parse(readFileSync("test/fixtures/markets.json", "utf8")) as { markets: StoreMarket[] }).markets;
const bet = (over: object) => ({ category: "sports", niche: "nba", market_type: "props", horizon_h: 1, ...over }) as never;

describe("basisWords names the history that was really used", () => {
  it.each([
    ["cat", {}, "sports bets of every kind"],
    ["niche", {}, "NBA bets"],
    ["nmt", {}, "NBA prop bets"],
    ["niche", { niche: "soccer", tags: ["sports", "soccer", "la-liga"] }, "soccer bets"],   // never "La Liga bets"
    ["nmt", { niche: "cfb", market_type: "spreads" }, "college football handicap bets"],
    ["cat", { category: "crypto", niche: "bitcoin" }, "crypto bets of every kind"],
    ["all", {}, "bets of every kind"],
  ])("%s %o", (level, over, words) => expect(basisWords(bet(over), { model_level: level })).toBe(words));

  it("every kind of history the engine has reads as words, not a code", () => {
    const nodes = (JSON.parse(readFileSync("../../output/model.json", "utf8")) as { nodes: { level: string; key: string }[] }).nodes;
    for (const niche of new Set(nodes.filter((n) => n.level === "niche").map((n) => n.key))) expect(basisWords(bet({ niche }), { model_level: "niche" })).not.toMatch(/\b(cfb|ncaab|nfl|nba|ufc|f1|xrp)\b/);
  });
});

describe("plainBasis", () => {
  it("has the events, the kind of bets, the timing and the sample", () => {
    expect(plainBasis(bet({}), { model_level: "cat", model_neff: 308.2, model_events: 2142 }))
      .toBe("Based on 2,142 past events in sports bets of every kind, priced about an hour before closing. Many overlap, so we count them as about 308 separate bets.");
  });
  it("the five timings", () => expect([1, 6, 24, 72, 168].map(beforeClose)).toEqual(["about an hour", "about 6 hours", "about a day", "about 3 days", "about a week"]));
  it("is what Check a bet answers, for every bet in the data", () => {
    for (const m of all) for (const s of buildCheck(m, m.sides[0]!.side_index, undefined, 10)!.sides) {
      expect(s.basis).toMatch(/^Based on [\d.,]+[KM]? past events in .+ separate bets\.$/);
      expect(s.basis).not.toMatch(/eff\.|Model:|level|undefined|NaN/);
    }
  });
});
