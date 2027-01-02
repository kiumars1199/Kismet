// @vitest-environment jsdom
// Jan 2: "Forgot password?" or Pricing's "Monthly" tapped while the code was starting: the mark it put in the address was wiped by Next, and the tap lost.
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { EarlyTaps } from "@/components/shell/EarlyTaps";

afterEach(() => { cleanup(); delete window.__early; window.history.replaceState(null, "", "/"); });
const start = (mark: string) => { window.__early = { tap: null, mark, typed: new Map(), stop: () => {} }; render(<EarlyTaps />); };

it("the mark of an early tap is put back when the address lost it, with the rest of the address as it is", () => {
  window.history.replaceState(null, "", "/login?next=%2Flive");
  start("#forgot");
  expect(window.location.pathname + window.location.search + window.location.hash).toBe("/login?next=%2Flive#forgot");
});
it("nothing is added for a tap on anything else, and a newer mark stays", () => {
  start("");
  expect(window.location.href).not.toContain("#");
  cleanup();
  window.history.replaceState(null, "", "/pricing#faq");
  start("#monthly");
  expect(window.location.hash).toBe("#faq");
});
