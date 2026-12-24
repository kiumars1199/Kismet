import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { SIGNUP_GETS, trialLede, trialPlan, trialWall, wallLine } from "@/components/auth/AuthPage";

describe("sign-up wall line follows ?next= (audit, Dec 12)", () => {
  it("names the page the visitor tapped", () => {
    expect(wallLine("/markets?ven=kalshi")).toBe("Sign up free to browse every market.");
    expect(wallLine("/combos")).toBe("Sign up free to build a parlay.");
    expect(wallLine("/m/kalshi%3AKXNFLGAME-26DEC00-X?side=0")).toMatch(/^Sign up free to see this bet/);   // Dec 23: a pasted Kalshi link opened a bare "Log in"
    expect(wallLine("/watchlist")).toMatch(/My list/);
    expect(wallLine("/marketsx")).toBeNull();
    expect(wallLine("/")).toBeNull();
  });
});

describe("sign-up after Start trial names the plan (Dec 23)", () => {
  it("reads the plan from the trial start the plan button sends", () => {
    expect(trialPlan("/pricing?start=pro_yearly")).toBe("Pro");
    expect(trialPlan("/pricing?start=pro_monthly")).toBe("Pro");
    expect(trialPlan("/pricing?start=premium_yearly")).toBe("Premium");
  });
  it("nothing else is a trial start", () => {
    for (const next of ["/pricing", "/", "/pricing?start=free_yearly", "/pricing?start=pro_weekly", "/pricing?start=pro_yearly&x=1", "/markets?start=pro_yearly"]) expect(trialPlan(next)).toBeNull();
  });
  it("the page says the plan, the trial's length, and never \"no card\" (checkout asks for one)", () => {
    expect(trialWall("Pro")).toBe("Create your account, then start your Pro trial.");
    expect(trialLede("Premium")).toContain("Premium trial");
    expect(trialLede("Pro")).toContain("7 days");
    expect(trialLede("Pro")).not.toMatch(/no card/i);
  });
});

describe("the line under \"Create your free account\" (Dec 24)", () => {
  it("says what each bet shows, in the front page's words, and names no feature a new visitor hasn't met", () => {
    expect(SIGNUP_GETS).toBe("Each with its chance to win and what $10 pays.");
    const src = readFileSync("components/auth/AuthPage.tsx", "utf8");
    expect(src).toContain("lede: `${FREE_BETS_LINE}, free, no card. ${SIGNUP_GETS}`");
    expect(src).not.toMatch(/lede: .*(Save views|My list)/);
  });
});
