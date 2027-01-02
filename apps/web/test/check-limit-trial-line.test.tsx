// @vitest-environment jsdom
// The limit card on Check a bet (Dec 24): "Pro and Premium check as many bets as you like" and a "See plans" button, with no word that
// those plans start with 7 free days. The plan cards' own line now sits under the button, for those who can still have the trial.
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MeResponse } from "@/lib/me";
import { TRIAL_NOTE, TRIAL_NOTE_MEMBER, trialOffered } from "@/components/pricing/Plans";

let me: MeResponse | null = null;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams("m=1&side=0") }));
vi.mock("@/lib/me", () => ({ useMe: () => me }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));
import { CheckClient, LIMIT_TRIAL_NOTE, trialOpen } from "@/components/check/CheckClient";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); me = null; });

const base: MeResponse = { user: null, tier: "free", status: null, current_period_end: null, cancel_at_period_end: false, demo: false, auth: true, billing: true };
const account = { id: "u1", email: "a@example.com" };

describe("who the trial line is for", () => {
  // signed in, so not the visitor's "New here?" (Jan 2): the words a signed-in Free member reads under a plan card's Start trial
  it("the same words as under a plan card's Start trial, for someone signed in", () => { expect(LIMIT_TRIAL_NOTE).toBe(TRIAL_NOTE_MEMBER); expect(TRIAL_NOTE).toBe(`New here? ${TRIAL_NOTE_MEMBER}`); });
  it("a signed-out visitor, and a Free account that has not had a trial", () => {
    expect(trialOpen(base)).toBe(true);
    expect(trialOpen({ ...base, user: account })).toBe(true);
  });
  it("not an account that already had its trial, not while it is unknown who is asking, not without billing or in the demo", () => {
    expect(trialOpen({ ...base, user: account, trialed: true })).toBe(false);
    expect(trialOpen(null)).toBe(false);
    expect(trialOpen({ ...base, billing: false })).toBe(false);
    expect(trialOpen({ ...base, demo: true })).toBe(false);
  });
  it("agrees with the plan cards' own rule", () => {
    for (const signedIn of [false, true]) for (const trialed of [false, true]) {
      const m = { ...base, user: signedIn ? account : null, trialed };
      expect(trialOpen(m)).toBe(trialOffered({ signedIn, tier: "free", trialed, demo: false, billing: true } as Parameters<typeof trialOffered>[0]));
    }
  });
});

const limit = () => vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(url === "/api/check/examples" ? new Response(JSON.stringify({ words: [] })) : new Response(JSON.stringify({ error: "limit" }), { status: 429 }))));

describe("the limit card", () => {
  it("a visitor: signing up free is the way on, and the trial line names the paid plans", async () => {
    me = base; limit();
    await act(async () => { render(<CheckClient />); });
    await waitFor(() => expect(screen.getByTestId("check-upgrade")).toBeTruthy());
    expect(screen.getByTestId("check-upgrade").textContent).toContain("Today's free check on this connection has been used. Sign up free to get your own check every day.");
    expect(screen.getByRole("link", { name: "Sign up free" }).getAttribute("href")).toMatch(/^\/signup\?next=%2Fcheck/);
    expect(screen.getByTestId("check-trial").textContent).toBe("On Pro or Premium, your first 7 days are free. Cancel anytime.");
    expect(screen.getByRole("link", { name: "See plans" }).getAttribute("href")).toBe("/pricing");
  });
  it("a Free account that can still have the trial: the plans, and the line, without the visitor's 'New here?'", async () => {
    me = { ...base, user: account }; limit();
    await act(async () => { render(<CheckClient />); });
    await waitFor(() => expect(screen.getByTestId("check-upgrade")).toBeTruthy());
    expect(screen.getByTestId("check-upgrade").textContent).toContain("Free includes 1 bet check a day, and you've used it.");
    expect(screen.queryByRole("link", { name: "Sign up free" })).toBeNull();
    expect(screen.getByTestId("check-trial").textContent).toBe(LIMIT_TRIAL_NOTE);   // signed in: without "New here?" (Jan 2)
  });
  it("an account that had its trial: the line's room is there, empty", async () => {
    me = { ...base, user: account, trialed: true }; limit();
    await act(async () => { render(<CheckClient />); });
    await waitFor(() => expect(screen.getByTestId("check-upgrade")).toBeTruthy());
    expect(screen.getByTestId("check-trial").textContent).toBe("");
  });
  it("before it is known who is asking: empty, and the same element fills in after (nothing is added to the card)", async () => {
    me = null; limit();
    let view!: ReturnType<typeof render>;
    await act(async () => { view = render(<CheckClient />); });
    await waitFor(() => expect(screen.getByTestId("check-upgrade")).toBeTruthy());
    const line = screen.getByTestId("check-trial");
    expect(line.textContent).toBe("");
    me = base;
    await act(async () => { view.rerender(<CheckClient />); });
    expect(screen.getByTestId("check-trial")).toBe(line);
    expect(line.textContent).toBe("On Pro or Premium, your first 7 days are free. Cancel anytime.");
  });
});

// Review, Jan 1: "Sign up free" carried the address, which a pasted link that meets the limit does not change.
describe("where Sign up free comes back to", () => {
  it("the bet that was asked for, not the one in the address", async () => {
    const { limitNext } = await import("@/components/check/CheckClient");
    expect(limitNext({ m: "B", side: 1 }, "m=A&side=0")).toBe("/check?m=B&side=1");
    expect(limitNext({ m: "kalshi:X Y" }, "")).toBe("/check?m=kalshi%3AX%20Y&side=0");
    // only the address: a share's tail names nothing, and can push `next` past what email sign-up keeps (512)
    expect(limitNext({ link: "https://polymarket.com/event/a-b?tid=1" }, "m=A&side=0")).toBe("/check?find=https%3A%2F%2Fpolymarket.com%2Fevent%2Fa-b");
    const long = limitNext({ link: `https://polymarket.com/event/a-b?tid=${"x".repeat(470)}` }, "");
    expect(long).toBe("/check?find=https%3A%2F%2Fpolymarket.com%2Fevent%2Fa-b");
    expect(limitNext({ link: `https://polymarket.com/event/${"a-".repeat(240)}b` }, "").length, "an address too long to carry: the plain page, not a next that is dropped").toBeLessThanOrEqual(512);
    expect(limitNext(undefined, "m=A&side=0"), "a card the server drew: the address is the bet").toBe("/check?m=A&side=0");
    expect(limitNext(undefined, "")).toBe("/check");
  });
});
