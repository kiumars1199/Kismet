import { describe, expect, it } from "vitest";
import { wallLine } from "@/components/auth/AuthPage";

describe("sign-up wall line follows ?next= (audit, Dec 12)", () => {
  it("names the page the visitor tapped", () => {
    expect(wallLine("/markets?ven=kalshi")).toBe("Sign up free to browse every market.");
    expect(wallLine("/combos")).toBe("Sign up free to build a parlay.");
    expect(wallLine("/watchlist")).toMatch(/My list/);
    expect(wallLine("/marketsx")).toBeNull();
    expect(wallLine("/")).toBeNull();
  });
});
