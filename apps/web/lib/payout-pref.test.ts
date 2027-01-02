import { describe, expect, it } from "vitest";
import { PROFILE_PATCH } from "@/lib/repo/schemas";
import { defaultPayoutRange, PAYOUT_PREFS } from "./payout-pref";

describe("payout preference", () => {
  it("Safer opens 1.1–1.5x, ~2x opens 1.5–3x, Big opens 3x+", () => {
    expect(defaultPayoutRange("safer")).toMatchObject({ id: "1.1-1.5", min: 1.1, max: 1.5 });
    expect(defaultPayoutRange("mid")).toMatchObject({ id: "1.5-3", min: 1.5, max: 3 });
    expect(defaultPayoutRange("big")).toEqual({ id: "3+", min: 3 });
  });
  it("no preference: the first range", () => {
    expect(defaultPayoutRange(null).id).toBe("1.1-1.5");
    expect(defaultPayoutRange(undefined).id).toBe("1.1-1.5");
  });
  it("is saved through the profile patch: the three values and null, nothing else", () => {
    for (const p of PAYOUT_PREFS) expect(PROFILE_PATCH.safeParse({ payout_pref: p.id }).success).toBe(true);
    expect(PROFILE_PATCH.safeParse({ payout_pref: null }).success).toBe(true);
    expect(PROFILE_PATCH.safeParse({ payout_pref: "huge" }).success).toBe(false);
  });
});
