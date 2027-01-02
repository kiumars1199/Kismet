// Polymarket splits one game over several events, each with its own id (Dec 28): "Colts to win" and a Colts touchdown went in one parlay, chances multiplied.
import { describe, expect, it } from "vitest";
import { combo, legProblem } from "@/lib/combos";

const NOW = 1_795_000_000;
const leg = (id: string, event_id: string, slug: string) => ({
  market_id: id, event_id, event: `Event ${event_id}`, question: "Q?", url: `https://polymarket.com/event/${slug}`, ask: 0.5, fee: 0, q: 0.5, q_low: 0.5,
});
const win = leg("a", "1", "nfl-ind-hou-2026-11-20");
const props = leg("b", "2", "nfl-ind-hou-2026-11-20-player-props");
const other = leg("c", "3", "nfl-kc-den-2026-11-20");
const again = leg("d", "4", "nfl-ind-hou-2026-11-27");

describe("one bet per game", () => {
  it("refuses a second bet from the game's other event, and still takes another game", () => {
    expect(legProblem(props, [win], NOW)).toMatch(/already has a bet from this event/);
    expect(legProblem(win, [props], NOW)).toMatch(/already has a bet from this event/);
    expect(legProblem(other, [win], NOW)).toBeNull();
    expect(legProblem(again, [win], NOW)).toBeNull();
  });
  it("an older saved parlay with both is told so", () => {
    expect(combo([win, props]).same_event).toEqual(["Event 1", "Event 2"]);
    expect(combo([win, other]).same_event).toEqual([]);
  });
  it("events without a game in their address go by their id", () => {
    const x = leg("e", "5", "fed-decision-in-december"), y = leg("f", "6", "fed-decision-in-december");
    expect(legProblem(x, [y], NOW)).toBeNull();
  });
});
