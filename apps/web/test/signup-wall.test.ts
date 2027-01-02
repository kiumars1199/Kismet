import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { INVITED_LINE, SIGNUP_GETS, trialLede, trialPlan, trialThen, trialWall, wallLine } from "@/components/auth/AuthPage";

describe("sign-up wall line follows ?next= (audit, Dec 12)", () => {
  it("names the page the visitor tapped", () => {
    expect(wallLine("/markets?ven=kalshi")).toBe("Sign up free to browse every bet.");
    expect(wallLine("/combos")).toBe("Sign up free to build a parlay.");
    expect(wallLine("/m/kalshi%3AKXNFLGAME-26DEC00-X?side=0")).toMatch(/^Sign up free to see this bet/);   // Dec 23: a pasted Kalshi link opened a bare "Log in"
    expect(wallLine("/watchlist")).toMatch(/My list/);
    expect(wallLine("/event/101234")).toBe("Sign up free to see these bets: each one's chance, its price and what it pays.");   // Jan 2
    expect(wallLine("/events")).toBeNull();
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
  it("and the price and period picked on Pricing, so monthly and yearly don't read the same (Jan 2)", () => {
    expect(trialThen("/pricing?start=pro_monthly")).toMatch(/^\$[\d.,]+ a month$/);
    expect(trialThen("/pricing?start=premium_yearly")).toMatch(/^\$[\d.,]+ a year$/);
    expect(trialThen("/pricing?start=pro_monthly")).not.toBe(trialThen("/pricing?start=pro_yearly"));
    for (const next of ["/pricing", "/pricing?start=free_yearly", "/pricing?start=pro_weekly"]) expect(trialThen(next)).toBeNull();
    expect(trialLede("Pro", "$11.99 a month")).toBe("Your account is free. Checkout for your Pro trial opens next: the first 7 days are free, then $11.99 a month, and you can cancel anytime.");
    expect(trialLede("Pro")).toBe("Your account is free. Checkout for your Pro trial opens next: the first 7 days are free, and you can cancel anytime.");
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

describe("a friend's invite link (Dec 24: it opened a bare sign-up form)", () => {
  it("the sign-up page says they were invited and what Kismet is, with no promise", () => {
    expect(INVITED_LINE).toBe("A friend invited you. Kismet shows today's bets most likely to win.");
    expect(INVITED_LINE).not.toMatch(/guarantee|will win|profit|free money/i);
    const page = readFileSync("components/auth/AuthPage.tsx", "utf8");
    expect(page).toContain('sp.invited === "1" ? INVITED_LINE : null');
  });
  it("a good code goes to /signup?invited=1; a bad one to plain /signup with no cookie", async () => {
    const { GET } = await import("@/app/invite/[code]/route");
    const good = await GET(new Request("https://kismetodds.com/invite/abcd2345"), { params: Promise.resolve({ code: "abcd2345" }) });
    expect(good.status).toBe(307);
    expect(good.headers.get("location")).toBe("https://kismetodds.com/signup?invited=1");
    expect(good.headers.get("set-cookie")).toMatch(/^me_invite=abcd2345/);
    const bad = await GET(new Request("https://kismetodds.com/invite/not-a-code!"), { params: Promise.resolve({ code: "not-a-code!" }) });
    expect(bad.headers.get("location")).toBe("https://kismetodds.com/signup");
    expect(bad.headers.get("set-cookie")).toBeNull();
  });
});
