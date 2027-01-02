// @vitest-environment jsdom
// A browser that refuses storage (Safari with "Block All Cookies", Chrome with site data blocked, some apps' built-in browsers) throws
// on the first touch of localStorage. The parlay store then came without its `persist` handle, and the tray that sits on every page
// called persist.rehydrate() on nothing: every page showed "Something went wrong on our side" (Dec 25).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Leg } from "@/lib/combos";

const refuse = () => Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new DOMException("The operation is insecure.", "SecurityError"); } });
const real = Object.getOwnPropertyDescriptor(window, "localStorage") ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window), "localStorage");
afterEach(() => { if (real) Object.defineProperty(window, "localStorage", real); vi.resetModules(); });

const leg = (id: string): Leg => ({ market_id: id, side_index: 0, question: `Bet ${id}`, outcome: "Yes", event_id: `event-${id}`, event: `Event ${id}`, url: "https://kalshi.com", ask: 0.6, fee: 0.01, q: 0.65, q_low: 0.6, closes_at: Math.floor(Date.now() / 1000) + 86_400, v: 2 });

describe("the parlay store when the browser refuses storage", () => {
  for (const [name, set] of [
    ["storage throws (Safari, Block All Cookies)", refuse],
    ["storage is missing (an app's browser with it turned off)", () => Object.defineProperty(window, "localStorage", { configurable: true, value: null })],
  ] as const) {
    it(`${name}: the store still has its persist handle, and restoring it does not throw`, async () => {
      set();
      const { useCombo } = await import("@/components/combo/useCombo");
      expect(useCombo.persist).toBeDefined();
      await expect(Promise.resolve(useCombo.persist.rehydrate())).resolves.not.toThrow();
      expect(useCombo.getState().legs).toEqual([]);
    });
  }
  it("a parlay can still be built: it lasts for the visit", async () => {
    refuse();
    const { useCombo } = await import("@/components/combo/useCombo");
    await useCombo.persist.rehydrate();
    expect(useCombo.getState().add(leg("a"))).toBeNull();
    expect(useCombo.getState().add(leg("b"))).toBeNull();
    expect(useCombo.getState().legs.map((l) => l.market_id)).toEqual(["a", "b"]);
    await useCombo.persist.rehydrate();   // read back from the stand-in, not lost
    expect(useCombo.getState().legs.map((l) => l.market_id)).toEqual(["a", "b"]);
  });
  it("with storage allowed nothing changed: the legs are in localStorage", async () => {
    window.localStorage.removeItem("me-combo-v1");
    const { useCombo, comboStorage } = await import("@/components/combo/useCombo");
    expect(comboStorage()).toBe(window.localStorage);
    await useCombo.persist.rehydrate();
    useCombo.getState().add(leg("kept"));
    expect(window.localStorage.getItem("me-combo-v1")).toContain("kept");
    window.localStorage.removeItem("me-combo-v1");
  });
});
