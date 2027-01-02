// @vitest-environment jsdom
// After paying, the button on the payment card goes back to the page Pricing was opened from (independent read, Jan 1).
import { afterEach, describe, expect, it } from "vitest";
import { PAID_RETURN_KEY, PAID_RETURN_MS, cameFrom, forgetPaidReturn, paidReturn, rememberPaidReturn } from "@/lib/pricing/paid-return";

const O = "https://kismetodds.com";
const e = (...paths: (string | null)[]) => paths.map((p, i) => ({ key: String(i), url: p === null ? null : p.startsWith("http") ? p : O + p }));
afterEach(() => { window.sessionStorage.clear(); delete (window as unknown as { navigation?: unknown }).navigation; });

describe("the page Pricing was opened from", () => {
  it("the bet they were checking, with its address whole", () => {
    expect(cameFrom(e("/", "/check?m=12&side=1", "/pricing"), 2, O)).toBe("/check?m=12&side=1");
  });
  it("through sign-up and back to Pricing: still the bet, not the sign-in pages", () => {
    expect(cameFrom(e("/check?m=12&side=1", "/pricing", "/signup", "/auth/callback", "/onboarding", "/pricing"), 5, O)).toBe("/check?m=12&side=1");
  });
  it("home or Account in between ends the search: a bet left before them is not where Pricing was opened from", () => {
    expect(cameFrom(e("/m/123", "/", "/account", "/pricing"), 3, O)).toBeNull();
    expect(cameFrom(e("/m/123", "/", "/pricing"), 2, O)).toBeNull();
  });
  it("home, Account, or Pricing opened directly: nothing (the plain button)", () => {
    expect(cameFrom(e("/", "/pricing"), 1, O)).toBeNull();
    expect(cameFrom(e("/account", "/pricing"), 1, O)).toBeNull();
    expect(cameFrom(e("/pricing"), 0, O)).toBeNull();
  });
  it("another site, or an entry the browser hides, ends the search", () => {
    expect(cameFrom(e("/check?m=1", "https://evil.test/x", "/pricing"), 2, O)).toBeNull();
    expect(cameFrom(e("/check?m=1", null, "/pricing"), 2, O)).toBeNull();
  });
  it("an address too long to keep is not kept", () => {
    expect(cameFrom(e(`/check?find=${"a".repeat(700)}`, "/pricing"), 1, O)).toBeNull();
  });
});

describe("kept for the tab, and read on the payment card", () => {
  const nav = (paths: string[]) => { (window as unknown as { navigation: unknown }).navigation = { entries: () => paths.map((p, i) => ({ key: String(i), url: window.location.origin + p })), currentEntry: { index: paths.length - 1 } }; };
  it("remembered as checkout opens, read afterwards, more than once", () => {
    nav(["/live", "/pricing"]);
    rememberPaidReturn(1_000);
    expect(paidReturn(2_000)).toBe("/live");
    expect(paidReturn(3_000)).toBe("/live");
  });
  it("back from Stripe's own Back link, or from sign-up with the plan chosen: the browser lists nothing earlier, and the page is kept", () => {
    nav(["/live", "/pricing"]); rememberPaidReturn(1_000);
    for (const q of ["?left=premium_monthly", "?start=pro_yearly"]) {
      window.history.replaceState(null, "", `/pricing${q}`);
      nav(["/pricing"]); rememberPaidReturn(2_000);
      expect(paidReturn(3_000), q).toBe("/live");
    }
    window.history.replaceState(null, "", "/");
  });
  it("forgotten once used", () => {
    nav(["/live", "/pricing"]); rememberPaidReturn(1_000);
    forgetPaidReturn();
    expect(paidReturn(2_000)).toBeNull();
  });
  it("Pricing opened directly clears an older one", () => {
    nav(["/live", "/pricing"]); rememberPaidReturn(1_000);
    nav(["/pricing"]); rememberPaidReturn(2_000);
    expect(paidReturn(3_000)).toBeNull();
  });
  it("a browser that lists no pages: nothing kept, nothing thrown", () => {
    rememberPaidReturn(1_000);
    expect(paidReturn(2_000)).toBeNull();
  });
  it("old, from the future, or tampered with: the plain button", () => {
    const put = (v: unknown) => window.sessionStorage.setItem(PAID_RETURN_KEY, JSON.stringify(v));
    put({ to: "/live", at: 1_000 }); expect(paidReturn(1_000 + PAID_RETURN_MS + 1)).toBeNull();
    put({ to: "/live", at: 5_000 }); expect(paidReturn(1_000)).toBeNull();
    for (const to of ["/.//evil.test", "/a/../../x", "//evil.test", "https://evil.test", "/\\evil.test", "javascript:alert(1)", "/pricing", "/", "/account", "/login", 7, null]) { put({ to, at: 1_000 }); expect(paidReturn(2_000), String(to)).toBeNull(); }
    window.sessionStorage.setItem(PAID_RETURN_KEY, "{not json"); expect(paidReturn(2_000)).toBeNull();
  });
});
