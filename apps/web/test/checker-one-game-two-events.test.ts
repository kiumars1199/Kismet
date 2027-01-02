// Polymarket splits one game over several events, each with its own id (Dec 28): Check a parlay scored "Colts to win" and a Colts touchdown together.
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/markets.json";
import { checkCombo, NOT_SCORED_SAME_EVENT, sameEventAdvice, type ComboLeg } from "@/lib/check/combo";
import { parseStored } from "@/lib/check/comboLegs";
import { buildLeg } from "@/lib/check/response";
import type { StoreMarket } from "@/lib/types";

const m0 = (fixture as unknown as { markets: StoreMarket[] }).markets[0]!;
const market = (id: string, event_id: string, event: string, slug: string, category = "sports") => ({ ...m0, id, event_id, event, slug, category }) as StoreMarket;
const win = market("a", "1", "Colts vs. Texans", "nfl-ind-hou-2026-11-20");
const props = market("b", "2", "Colts vs. Texans - Player Props", "nfl-ind-hou-2026-11-20-anytime-touchdowns-jonathan-taylor");
const other = market("c", "3", "Chiefs vs. Broncos", "nfl-kc-den-2026-11-20");
const leg = (m: StoreMarket): ComboLeg => {
  const d = buildLeg(m, 0)!;
  return { key: `${m.id}:0`, marketId: m.id, side: 0, question: d.market.question, outcome: d.outcome, eventId: d.market.event_id, game: d.market.game, event: d.market.event,
    base: { ask: 0.5, fee: 0, winProb: 0.6, n: 500 } as ComboLeg["base"] };
};

describe("Check a parlay: one game over two events", () => {
  it("is flagged and not scored, and the game is named once, by its own name", () => {
    const r = checkCombo([leg(props), leg(win)]);
    expect(r.sameEvent).toEqual(["Colts vs. Texans"]);
    expect(r.numbers!.score).toBeNull();
    expect(r.scoreNote).toBe(NOT_SCORED_SAME_EVENT);
    expect(sameEventAdvice([leg(props), leg(win)])[0]).toMatch(/^Drop one of the two Colts vs\. Texans bets\./);
  });
  it("two games still score", () => {
    const r = checkCombo([leg(win), leg(other)]);
    expect(r.sameEvent).toEqual([]);
    expect(r.numbers!.score).not.toBeNull();
  });
  it("a bet that isn't on a dated game goes by its event, and a kept leg keeps its game", () => {
    expect(buildLeg(market("d", "4", "Fed", "fed-decision-2026-12-10", "economics"), 0)!.market.game).toBeUndefined();
    const kept = { key: "a:0", marketId: "a", side: 0, question: "Q", outcome: "Yes", eventId: "1", game: "g", event: "E", price: 0.5 };
    expect(parseStored(JSON.stringify([kept]))[0]!.game).toBe("g");
  });
});
