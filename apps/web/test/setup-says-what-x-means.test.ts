// Jan 2 (comprehension test): setup step 2 offers "Safer ~1.3x · Middle ~2x · Big 3x+", and what an "x" is was explained a step later.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/onboarding", useSearchParams: () => new URLSearchParams() }));
const { PAYOUT_X_MEANS } = await import("@/components/onboarding/Onboarding");
const src = readFileSync("components/onboarding/Onboarding.tsx", "utf8");

describe("the payout choices say what an x is", () => {
  it("in one plain line with the arithmetic right, and no promise", () => {
    expect(PAYOUT_X_MEANS).toBe("“2x” means $10 comes back as $20 if it wins.");
    expect(PAYOUT_X_MEANS).toContain("if it wins");
  });
  it("in the words the next step uses for the same thing", () => {
    expect(src).toContain("“Pays 1.20x” means $10 comes back as $12 if it wins.");
  });
  it("under the choices, before the sentence that was already there", () => {
    expect(src).toContain("{PAYOUT_X_MEANS} Safer bets win more often and pay less. Your list opens on the one you pick.");
  });
});
