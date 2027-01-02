// Jan 2 (walk as a new member): "NOT RATED" stood beside "Our chance 78% · Price 70%" with only "our checks don't back this price":
// it read as a bargain we refused to rate. One plain sentence says why, and only when the tiles show that gap.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/check", useSearchParams: () => new URLSearchParams() }));
const { GAP_NOT_ENOUGH, gapNotEnough } = await import("@/components/check/CheckClient");

describe("why a bet with a gap is not rated", () => {
  it("our chance above the price: the reason is said", () => {
    expect(gapNotEnough(0.08, false)).toBe(GAP_NOT_ENOUGH);
    expect(gapNotEnough(0.005, false)).toBe(GAP_NOT_ENOUGH);
  });
  it("not when the chance is at or below the price, or under half a point above it", () => {
    for (const gap of [0, 0.004, -0.03, null]) expect(gapNotEnough(gap, false)).toBe("");
  });
  it("not when the chance shown IS the price (no chance of ours on the page)", () => {
    expect(gapNotEnough(0.08, true)).toBe("");
  });
  it("describes our checks: no advice, no promise", () => {
    expect(GAP_NOT_ENOUGH).not.toMatch(/should|good bet|value|profit|win more|guarantee/i);
    expect(GAP_NOT_ENOUGH.startsWith(" ")).toBe(true);   // it follows "…don't back this price."
  });
  it("is wired into the not-rated line", () => {
    expect(readFileSync("components/check/CheckClient.tsx", "utf8")).toContain("`${NOT_A_PICK}.${gapNotEnough(r.gap, !!data?.honest)}");
  });
});
