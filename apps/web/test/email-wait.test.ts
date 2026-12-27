// @vitest-environment jsdom
// "Check your email" kept across a reload of the tab (lib/auth/email-wait.ts): when it is brought back and when it is forgotten.
import { beforeEach, describe, expect, it } from "vitest";
import { EMAIL_WAIT_KEY, EMAIL_WAIT_MS, firstFormSincePageLoad, forgetFormSeen, recallEmailWait, rememberEmailWait } from "@/lib/auth/email-wait";

const T0 = 1_800_000_000_000;
const wait = { state: "confirm", email: "sam@example.com", mode: "signup" } as const;
beforeEach(() => window.sessionStorage.clear());

describe("the wait for an email, remembered by the tab", () => {
  it("comes back on a reload and on Back/Forward, with the address and which screen", () => {
    for (const kind of ["reload", "back_forward"]) {
      rememberEmailWait(wait, T0);
      expect(recallEmailWait("signup", kind, T0 + 60_000)).toEqual(wait);
    }
  });
  it("a fresh visit gets the form, and forgets the wait (logged out and opened Log in again)", () => {
    for (const kind of ["navigate", "prerender", ""]) {
      rememberEmailWait(wait, T0);
      expect(recallEmailWait("signup", kind, T0 + 1_000)).toBeNull();
      expect(window.sessionStorage.getItem(EMAIL_WAIT_KEY)).toBeNull();
    }
  });
  it("only for as long as the link works, and only on the form it was sent from", () => {
    rememberEmailWait(wait, T0);
    expect(recallEmailWait("signup", "reload", T0 + EMAIL_WAIT_MS - 1)).toEqual(wait);
    expect(recallEmailWait("signup", "reload", T0 + EMAIL_WAIT_MS)).toBeNull();
    rememberEmailWait(wait, T0);
    expect(recallEmailWait("login", "reload", T0 + 1_000)).toBeNull();
    rememberEmailWait(wait, T0);
    expect(recallEmailWait("signup", "reload", T0 - 5_000)).toBeNull();   // a clock that went backwards
  });
  // Dec 27: a tap on Pricing and then Back swaps pages inside the site: no page load, so the browser still reports how the page first
  // loaded ("navigate"), and the wait was thrown away. `inSite` is that case.
  it("comes back when the form is returned to inside the site, whatever the first page load was", () => {
    for (const kind of ["navigate", "", "reload"]) {
      rememberEmailWait(wait, T0);
      expect(recallEmailWait("signup", kind, T0 + 60_000, true), kind).toEqual(wait);
    }
    rememberEmailWait(wait, T0);
    expect(recallEmailWait("signup", "navigate", T0 + EMAIL_WAIT_MS, true)).toBeNull();   // still only while the link works
  });
  it("the other form does not show it, and leaves it for the form it belongs to (Log in tapped, then Back to Sign up)", () => {
    rememberEmailWait(wait, T0);
    expect(recallEmailWait("login", "navigate", T0 + 1_000, true)).toBeNull();
    expect(recallEmailWait("signup", "navigate", T0 + 2_000, true)).toEqual(wait);
  });
  it("the first form after a page load is the page load's; later ones are inside the site", () => {
    forgetFormSeen();
    expect([firstFormSincePageLoad(), firstFormSincePageLoad(), firstFormSincePageLoad()]).toEqual([true, false, false]);
    forgetFormSeen();
    expect(firstFormSincePageLoad()).toBe(true);
  });
  it("never holds a password, and null forgets", () => {
    rememberEmailWait({ ...wait, password: "hunter2hunter2" } as never, T0);
    expect(recallEmailWait("signup", "reload", T0 + 1)).toEqual(wait);
    rememberEmailWait(null);
    expect(window.sessionStorage.getItem(EMAIL_WAIT_KEY)).toBeNull();
  });
  it("anything else in the slot is ignored and cleared", () => {
    for (const junk of ["", "x", "null", "{}", JSON.stringify({ state: "idle", email: "a@b.co", mode: "signup", at: T0 }), JSON.stringify({ state: "sent", email: "nope", mode: "signup", at: T0 }), JSON.stringify({ state: "sent", email: `${"a".repeat(400)}@b.co`, mode: "signup", at: T0 })]) {
      window.sessionStorage.setItem(EMAIL_WAIT_KEY, junk);
      expect(recallEmailWait("signup", "reload", T0 + 1), junk).toBeNull();
    }
  });
});
