// @vitest-environment jsdom
// A sign-in that ended under an Account button (Dec 28): Log in says "You were signed out" (ended=1) and comes back to the page as it
// was, with what follows the "?".
import { afterEach, expect, it } from "vitest";
import { loginAfterEnd } from "@/lib/signedOut";

afterEach(() => window.history.replaceState(null, "", "/"));

it.each([
  ["/account", "/login?next=%2Faccount&ended=1"],
  ["/account?from=menu", "/login?next=%2Faccount%3Ffrom%3Dmenu&ended=1"],
  ["/settings?x=1#topics", "/login?next=%2Fsettings%3Fx%3D1&ended=1"],
])("from %s → %s", (at, want) => {
  window.history.replaceState(null, "", at);
  expect(loginAfterEnd()).toBe(want);
});
