import { describe, expect, it } from "vitest";
import { kalshiTitle } from "@/lib/kalshiHome";

describe("kalshiTitle", () => {
  it("names the winner in plain words", () => {
    expect(kalshiTitle("Juventus vs Udinese", "Juventus")).toBe("Juventus to beat Udinese");
    expect(kalshiTitle("Sacramento at Denver", "Denver")).toBe("Denver to beat Sacramento");
  });
  it("says a total as whole numbers, never 'Over 225.5'", () => {
    expect(kalshiTitle("Sacramento at Denver: Total Points", "Over 225.5 points")).toBe("Sacramento at Denver: 226 or more points");
    expect(kalshiTitle("Sacramento at Denver: Total Points", "Under 225.5 points")).toBe("Sacramento at Denver: 225 or fewer points");
    expect(kalshiTitle("Arsenal vs Chelsea: Total Goals", "Over 2.5")).toBe("Arsenal vs Chelsea: 3 or more goals");
    expect(kalshiTitle("Arsenal vs Chelsea: Total Goals", "Under 0.5 goals")).toBe("Arsenal vs Chelsea: no goals");
    expect(kalshiTitle("Arsenal vs Chelsea: Total Goals", "Over 2 goals")).toBe("Arsenal vs Chelsea: more than 2 goals");
  });
  it("keeps anything else as question: outcome", () => {
    expect(kalshiTitle("Will it rain in NYC?", "Yes")).toBe("Will it rain in NYC?: Yes");
  });
});
