import { describe, expect, it } from "vitest";
import { alsoTyped, asSearched } from "@/lib/search/spelling";

/** Jan 1: every betting app calls a bet on a whole season a "future". "nfl futures" listed the week's games on Today and nothing on All bets or in Check a bet. */
describe("futures", () => {
  it("finds the bets on a season", () => {
    for (const t of ["Pro Football Champion Buffalo", "NFL MVP Winner? Josh Allen", "AFC Championship Winner Buffalo", "2026-27 Stanley Cup® Final Winner Edmonton Oilers", "English Premier League Winner? Arsenal",
      "AP Coach of the Year Mike Vrabel", "Pro Football Playoff Qualifiers Buffalo", "Will the Bills win the 2027 Super Bowl?"]) expect(alsoTyped(t), t).toContain("futures");
  });
  it("not a game, a price or an award for a film", () => {
    for (const t of ["Buffalo vs Miami Buffalo", "ATP Championship: Sinner vs Alcaraz Winner? Sinner", "Will the Onion Futures Act be repealed?", "BTC price on Jan 1, 2027 at 5pm EST? $52,000 or above", "Oscar Winner: Best Picture Digger",
      "UEFA Champions League: Arsenal vs Inter"]) expect(alsoTyped(t), t).not.toContain("futures");
  });
  it("reads the futures of a price as that price", () => {
    expect(asSearched("gold futures")).toBe("gold");
    expect(asSearched("s&p futures")).toBe(asSearched("s&p"));
    expect(asSearched("stock market futures")).toBe("stock market");
    expect(asSearched("nfl futures")).toBe("nfl futures");
    expect(asSearched("golden knights futures")).toBe("golden knights futures");
  });
  it("finds the AFC and NFC championship by \"conference\"", () => {
    expect(alsoTyped("AFC Championship Winner Buffalo")).toContain("conference");
    expect(alsoTyped("Pro Football Champion Buffalo")).not.toContain("conference");
  });
});
