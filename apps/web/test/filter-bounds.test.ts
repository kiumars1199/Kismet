import { describe, expect, it } from "vitest";
import { parse } from "@/lib/filters/url";

describe("filter numbers out of range are dropped, not used (audit, Dec 12)", () => {
  it("negative payouts and chances above 100% are ignored", () => {
    const f = parse("x0=-5&x1=1.5&wp=-0.2&wp1=7&pg=0");
    expect(f.pays_min).toBeUndefined();
    expect(f.pays_max).toBe(1.5);
    expect(f.win_prob_min).toBeUndefined();
    expect(f.win_prob_max).toBeUndefined();
    expect(f.page).toBe(1);
  });
});
