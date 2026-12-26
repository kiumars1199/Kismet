// @vitest-environment jsdom
// /pricing?start=<plan> opens that plan's checkout by itself. It stayed in the address, so Back from Stripe's payment page loaded the page
// again and opened another checkout: every Back threw the visitor forward again (Dec 25). It is now taken out when it is used.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
import { keptPeriod, usedStart } from "@/components/pricing/Plans";

const at = () => window.location.pathname + window.location.search + window.location.hash;
afterEach(() => { window.history.replaceState(null, "", "/"); sessionStorage.clear(); });

describe("usedStart", () => {
  it("takes the plan out of the address and keeps everything else", () => {
    window.history.replaceState({ keep: 1 }, "", "/pricing?start=pro_monthly");
    usedStart(false);
    expect(at()).toBe("/pricing");
    expect(window.history.state).toEqual({ keep: 1 });

    window.history.replaceState(null, "", "/pricing?ref=abc&start=premium_yearly#plans");
    usedStart(true);
    expect(at()).toBe("/pricing?ref=abc#plans");
  });
  it("keeps the period that was picked, so the page comes back on it", () => {
    window.history.replaceState(null, "", "/pricing?start=pro_monthly");
    usedStart(false);
    expect(keptPeriod()).toBe(false);
    usedStart(true);
    expect(keptPeriod()).toBe(true);
  });
  it("an address with no plan in it is left alone", () => {
    window.history.replaceState(null, "", "/pricing?ref=abc");
    const spy = vi.spyOn(window.history, "replaceState");
    usedStart(true);
    expect(spy).not.toHaveBeenCalled();
    expect(at()).toBe("/pricing?ref=abc");
    spy.mockRestore();
  });
});
