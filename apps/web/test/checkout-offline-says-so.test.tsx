// @vitest-environment jsdom
// Jan 2: with no connection, "Start trial" answered "Couldn't start checkout. Try again.", which reads as our fault and gives nothing to do.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/pricing", useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));

import { CHECKOUT_OFFLINE, PlanButton, forgetOpening, type PlanCtx } from "@/components/pricing/Plans";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); forgetOpening(); });

const free = { demo: false, auth: true, billing: true, signedIn: true, tier: "free" } as PlanCtx;
const noAnswer = () => vi.stubGlobal("fetch", vi.fn((url: string) => String(url).includes("/api/stripe/checkout") ? Promise.reject(new TypeError("Failed to fetch")) : Promise.resolve({ ok: true, status: 200, json: async () => ({}) })));
const tap = async () => { await act(async () => { fireEvent.click(screen.getByRole("button")); }); };

describe("Start trial with no connection", () => {
  it("says the phone is offline, and the line goes when the connection is back", async () => {
    noAnswer();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<PlanButton id="pro" annual ctx={free} featured />);
    await tap();
    expect(screen.getByRole("alert").textContent).toBe(CHECKOUT_OFFLINE);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(false);
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("no answer while online keeps the plain words, and those stay when 'online' fires", async () => {
    noAnswer();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    render(<PlanButton id="pro" annual ctx={free} featured />);
    await tap();
    expect(screen.getByRole("alert").textContent).toBe("Couldn't start checkout. Try again.");
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(screen.getByRole("alert").textContent).toBe("Couldn't start checkout. Try again.");
  });
  it("a refusal from the server keeps the server's own words even if the phone reports offline", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: "You already used your free trial." }) })));
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<PlanButton id="pro" annual ctx={free} featured />);
    await tap();
    expect(screen.getByRole("alert").textContent).toContain("You already used your free trial.");
  });
});
