// Jan 2: the state picker promised "Bets then show whether you can place them there (on Kalshi bets…)", and every Kalshi bet then said
// "Check Kalshi for <state>": no Kalshi state is verified. The promise is held to the config here.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AVAILABILITY } from "@/lib/venues/availability";
import { STATE_PROMISE, availabilityLine } from "@/lib/venues/availability-text";

const statuses = (venue: "kalshi" | "polymarket_us" | "polymarket_intl") => new Set(Object.values(AVAILABILITY.venues[venue].entries).map((e) => e.status));

describe("what the state picker promises", () => {
  it("is what the bets then say", () => {
    // Kalshi: no state is marked either way, so its line can only send the person to Kalshi. The day one is verified, rewrite STATE_PROMISE.
    expect([...statuses("kalshi")], "a Kalshi state is verified now: rewrite STATE_PROMISE in lib/venues/availability-text.ts").toEqual(["unverified"]);
    expect(availabilityLine("kalshi", "Texas", "unverified")).toBe("Check Kalshi for Texas");
    expect(STATE_PROMISE).toContain("check with Kalshi");
    // Polymarket: every state has an answer, so "whether you can place them there" is true of it
    for (const v of ["polymarket_us", "polymarket_intl"] as const) expect(statuses(v).has("unverified"), v).toBe(false);
    expect(STATE_PROMISE).toContain("Polymarket bets then show whether you can place them there");
  });
  it("the picker shows it, and no longer promises an answer on Kalshi bets", () => {
    const src = readFileSync("components/venues/StatePicker.tsx", "utf8");
    expect(src).toContain("{STATE_PROMISE}");
    expect(src).not.toContain("on Kalshi bets, under");
  });
});
