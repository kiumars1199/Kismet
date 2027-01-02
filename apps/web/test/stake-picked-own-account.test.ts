// @vitest-environment jsdom
// Jan 1: that $100 was picked is kept in the browser. A second new account on the same phone must not get it as its own choice.
import { expect, it, vi } from "vitest";

let id = "a";
vi.mock("@/lib/me", () => ({ currentMe: () => ({ user: { id } }) }));
const { rememberStakePicked, stakeAtDone, stakeWasPicked } = await import("@/lib/onboarding/stake");
const fresh = { onboarded_at: null, default_stake_usd: 100 };

it("a picked $100 counts for the account that picked it, not for the next one on the same phone", () => {
  rememberStakePicked(true);
  expect(stakeWasPicked()).toBe(true);
  expect(stakeAtDone(fresh, false)).toEqual({});
  id = "b";
  expect(stakeWasPicked()).toBe(false);
  expect(stakeAtDone(fresh, false)).toEqual({ default_stake_usd: 10 });
});
