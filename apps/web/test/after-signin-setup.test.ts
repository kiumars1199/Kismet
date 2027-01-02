// Setup as the place to go back to (Jan 1): a signed-out visit to /onboarding is walled to sign-up with next=/onboarding, and a new account
// was then sent to /onboarding?next=/onboarding: setup ended by opening setup, stuck on "Opening your list…", then at step 1 again.
import { describe, expect, it } from "vitest";
import { afterSignIn, toSetup } from "@/lib/auth/after-signin";

describe("afterSignIn", () => {
  it("a new account asked back to setup goes through setup once, then to the list", () => {
    expect(afterSignIn("/onboarding", false)).toBe("/onboarding?next=%2F");
    expect(afterSignIn("/onboarding?next=%2Fpricing", false)).toBe("/onboarding?next=%2F");
    expect(afterSignIn("/onboarding#step-2", false)).toBe("/onboarding?next=%2F");
  });
  it("everything else is as before", () => {
    expect(afterSignIn("/check?m=1&side=0", false)).toBe("/onboarding?next=%2Fcheck%3Fm%3D1%26side%3D0");
    expect(afterSignIn("/pricing?start=pro_yearly", false)).toBe("/pricing?start=pro_yearly");
    expect(afterSignIn("/onboarding", true)).toBe("/onboarding");   // someone set up already who asks for it gets it
    expect(afterSignIn("/account", true)).toBe("/account");
  });
  it("toSetup is the page itself, not a path that starts the same", () => {
    expect(toSetup("/onboarding")).toBe(true);
    expect(toSetup("/onboarding?next=%2F")).toBe(true);
    expect(toSetup("/onboarding/x")).toBe(true);
    expect(toSetup("/onboardingx")).toBe(false);
    expect(toSetup("/")).toBe(false);
  });
});
