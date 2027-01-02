// @vitest-environment jsdom
// Jan 2: after "Couldn't start checkout." under Pro, a tap on Premium left Pro's line where it was, beside Premium's "Opening checkout…".
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/pricing", useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));

import { PlanButton, forgetOpening, type PlanCtx } from "@/components/pricing/Plans";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); forgetOpening(); });

const free = { demo: false, auth: true, billing: true, signedIn: true, tier: "free" } as PlanCtx;

describe("an error under one plan when another plan is tried", () => {
  it("goes when the other plan's checkout starts, and only that plan shows what happens next", async () => {
    let n = 0;
    let letGo: () => void = () => {};
    const failed = { ok: false, status: 500, json: async () => ({}) };
    vi.stubGlobal("fetch", vi.fn((url: string) => !String(url).includes("/api/stripe/checkout") ? Promise.resolve({ ok: true, status: 200, json: async () => ({}) })   // anything else the page sends
      : ++n === 1 ? Promise.resolve(failed) : new Promise((r) => { letGo = () => r(failed); })));
    render(<><div data-testid="pro"><PlanButton id="pro" annual ctx={free} featured /></div><div data-testid="premium"><PlanButton id="premium" annual ctx={free} featured={false} /></div></>);
    const button = (id: string) => screen.getByTestId(id).querySelector("button")!;
    await act(async () => { fireEvent.click(button("pro")); });
    expect(screen.getByTestId("pro").querySelector('[role="alert"]')?.textContent).toContain("Couldn't start checkout");

    await act(async () => { fireEvent.click(button("premium")); });      // still on its way
    expect(screen.getByTestId("pro").querySelector('[role="alert"]')).toBeNull();

    await act(async () => { letGo(); });                                   // and it fails too: one line, under the plan just tried
    expect(screen.getByTestId("premium").querySelector('[role="alert"]')?.textContent).toContain("Couldn't start checkout");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
  it("a plan's own error stays through its own next try until that try answers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })));
    render(<PlanButton id="pro" annual ctx={free} featured />);
    await act(async () => { fireEvent.click(screen.getByRole("button")); });
    await act(async () => { fireEvent.click(screen.getByRole("button")); });
    expect(screen.getByRole("alert").textContent).toContain("Couldn't start checkout");
  });
});
