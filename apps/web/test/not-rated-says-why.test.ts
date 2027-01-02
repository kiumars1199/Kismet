// Jan 2 (walk as a new member): "NOT RATED" stood beside "Our chance 78% · Price 70%" with only "our checks don't back this price":
// it read as a bargain we refused to rate. One plain sentence says why, and only when the tiles show that gap.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/check", useSearchParams: () => new URLSearchParams() }));
const { GAP_NOT_ENOUGH, gapNotEnough } = await import("@/components/check/CheckClient");

describe("why a bet with a gap is not rated", () => {
  it("our chance above the price on the tiles: the reason is said", () => {
    expect(gapNotEnough(0.78, 0.70, false, true)).toBe(GAP_NOT_ENOUGH);
    expect(gapNotEnough(0.705, 0.70, false, true)).toBe(GAP_NOT_ENOUGH);   // "71%" beside "70%"
  });
  it("not when the tiles print the same percent, or the chance is at or below the price", () => {
    expect(gapNotEnough(0.704, 0.696, false, true)).toBe("");   // "70%" and "70%"
    for (const [c, p] of [[0.7, 0.7], [0.66, 0.7], [null, 0.7], [0.7, null]] as const) expect(gapNotEnough(c, p, false, true)).toBe("");
  });
  it("not when the chance shown IS the price (no chance of ours on the page)", () => {
    expect(gapNotEnough(0.78, 0.70, true, true)).toBe("");
  });
  // review, Jan 2: the checks are run for the side that was asked; the other side of a rated bet may well pass them
  it("not for a side the person switched to", () => {
    expect(gapNotEnough(0.78, 0.70, false, false)).toBe("");
  });
  it("describes our checks: no advice, no promise", () => {
    expect(GAP_NOT_ENOUGH).not.toMatch(/should|good bet|value|profit|win more|guarantee/i);
    expect(GAP_NOT_ENOUGH.startsWith(" ")).toBe(true);   // it follows "…don't back this price."
  });
  it("is wired into the not-rated line", () => {
    expect(readFileSync("components/check/CheckClient.tsx", "utf8")).toContain("`${NOT_A_PICK}.${gapNotEnough(r.chance, r.price, !!data?.honest, side === data?.side)}");
  });
});
