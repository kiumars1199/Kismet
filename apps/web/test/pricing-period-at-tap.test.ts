// Jan 2: the plan button sent the period it was last drawn with, which on a slow phone could be behind the period just chosen.
import { afterEach, describe, expect, it, vi } from "vitest";
import { EARLY_MONTHLY, yearlyNow } from "@/components/pricing/Plans";

afterEach(() => vi.unstubAllGlobals());

describe("the period a checkout started now is for", () => {
  it("nothing chosen yet: what the button was drawn with", () => {
    vi.stubGlobal("window", { location: { hash: "" } });
    expect(yearlyNow(true)).toBe(true);
    expect(yearlyNow(false)).toBe(false);
  });
  it("\"Monthly\" tapped before the code started, still waiting in the address: monthly, whatever the button was drawn with", () => {
    vi.stubGlobal("window", { location: { hash: `#${EARLY_MONTHLY}` } });
    expect(yearlyNow(true)).toBe(false);
  });
  it("another mark in the address changes nothing", () => {
    vi.stubGlobal("window", { location: { hash: "#faq" } });
    expect(yearlyNow(true)).toBe(true);
  });
});
