// @vitest-environment jsdom
// The sign-in ended while Pricing was open (signed out in another tab, or the session ran out). "Start trial" answered "Sign in to use
// this." and stayed where it was: a dead end on the button that takes payment (Dec 25).
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/pricing", useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));

import { LEAVING_MS, PlanButton, SIGN_IN_ENDED, forgetOpening, signInAgainHref, type PlanCtx } from "@/components/pricing/Plans";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); forgetOpening(); });   // the one-checkout lock lasts as long as the page: a new page per test

const free = { demo: false, auth: true, billing: true, signedIn: true, tier: "free" } as PlanCtx;
const answer = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok: status < 400, status, json: async () => body })));
const went = () => { const assign = vi.fn(); vi.stubGlobal("location", { ...window.location, assign }); return assign; };
const tap = async () => { await act(async () => { fireEvent.click(screen.getByRole("button")); }); };

describe("where it goes", () => {
  it("Log in, then back to Pricing with the plan chosen", () => {
    expect(signInAgainHref("pro_monthly")).toBe("/login?next=%2Fpricing%3Fstart%3Dpro_monthly");
    expect(signInAgainHref(null)).toBe("/login?next=%2Fpricing");
  });
});

describe("the plan button when the sign-in ended under it", () => {
  it("a tap goes to Log in and back to this plan, with no error left on the page", async () => {
    answer(401, { error: "Sign in to use this.", signin: "/login" });
    const assign = went();
    render(<PlanButton id="premium" annual ctx={free} featured={false} />);
    await tap();
    expect(assign).toHaveBeenCalledExactlyOnceWith("/login?next=%2Fpricing%3Fstart%3Dpremium_yearly");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Sign in to use this.")).toBeNull();
  });
  it("a paying user switching plans goes to Log in and back to Pricing", async () => {
    answer(401, { error: "Sign in to use this." });
    const assign = went();
    render(<PlanButton id="premium" annual={false} ctx={{ ...free, tier: "pro" } as PlanCtx} featured={false} />);
    await tap();
    expect(assign).toHaveBeenCalledExactlyOnceWith("/login?next=%2Fpricing");
  });
  it("checkout the page opened by itself (back from signing in) is not sent round again: it says what to do", async () => {
    answer(401, { error: "Sign in to use this." });
    const assign = went();
    await act(async () => { render(<PlanButton id="pro" annual={false} ctx={free} featured resume />); });
    await act(async () => {});
    expect(assign).not.toHaveBeenCalled();
    // …with the way to do it (Jan 1): "Log in again" was only words. Their own tap on it cannot go round in a circle.
    expect(screen.getByRole("alert").textContent).toBe(`${SIGN_IN_ENDED} Log in`);
    expect(screen.getByRole("link", { name: "Log in" }).getAttribute("href")).toBe("/login?next=%2Fpricing%3Fstart%3Dpro_monthly");
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(false);
  });
  it("any other refusal still shows its own words, and checkout still opens when all is well", async () => {
    answer(400, { error: "You already used your free trial." });
    let assign = went();
    render(<PlanButton id="pro" annual={false} ctx={free} featured />);
    await tap();
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("You already used your free trial.");
    cleanup(); vi.unstubAllGlobals();
    answer(200, { url: "https://checkout.stripe.com/c/pay/x" });
    assign = went();
    render(<PlanButton id="pro" annual={false} ctx={free} featured />);
    await tap();
    expect(assign).toHaveBeenCalledExactlyOnceWith("https://checkout.stripe.com/c/pay/x");
  });
});

// Jan 1: two more ways checkout opened when it should not have
describe("checkout that must not open", () => {
  it("back from signing in on an account that has had its trial: no checkout by itself, the plan leaves the address, the button names the plan", async () => {
    answer(200, { url: "https://checkout.stripe.com/c/pay/x" });
    const assign = went();
    history.replaceState(null, "", "/pricing?start=pro_monthly");
    await act(async () => { render(<PlanButton id="pro" annual={false} ctx={{ ...free, trialed: true } as PlanCtx} featured resume />); });
    await act(async () => {});
    expect(fetch).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
    expect(window.location.search).not.toContain("start=");
    expect(screen.getByRole("button").textContent).toBe("Get Pro");
    // and it says why nothing opened (the sign-up page had promised that checkout opens next)
    expect(screen.getByRole("status").textContent).toBe("This account has already had its free trial, so checkout didn't open by itself. Pro starts as a paid plan today.");
    await tap();   // their own tap still opens it
    expect(fetch).toHaveBeenCalledTimes(1);
    history.replaceState(null, "", "/");
  });
  it("an ordinary visit to Pricing by someone who has had their trial says nothing extra", async () => {
    history.replaceState(null, "", "/pricing");
    await act(async () => { render(<PlanButton id="pro" annual={false} ctx={{ ...free, trialed: true } as PlanCtx} featured />); });
    expect(screen.queryByRole("status")).toBeNull();
    history.replaceState(null, "", "/");
  });
  it("a new account coming back to its chosen plan gets checkout, and no such line", async () => {
    answer(200, { url: "https://checkout.stripe.com/c/pay/x" });
    went();
    history.replaceState(null, "", "/pricing?start=pro_monthly");
    await act(async () => { render(<PlanButton id="pro" annual={false} ctx={free} featured resume />); });
    await act(async () => {});
    expect(screen.queryByRole("status")).toBeNull();
    history.replaceState(null, "", "/");
  });
  it("the answer comes after they left for another page: they are not thrown to the payment page from there", async () => {
    let done: (v: unknown) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise((r) => { done = r; })));
    history.replaceState(null, "", "/pricing");
    const assign = vi.fn();
    const loc = { pathname: "/pricing", assign, href: "http://localhost/pricing", search: "", hash: "" };
    vi.stubGlobal("location", loc);
    render(<PlanButton id="pro" annual={false} ctx={free} featured />);
    await tap();
    loc.pathname = "/";
    await act(async () => { done({ ok: true, status: 200, json: async () => ({ url: "https://checkout.stripe.com/c/pay/x" }) }); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(assign).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    history.replaceState(null, "", "/");
  });
  it("nor to Log in, when that late answer is 'your sign-in ended'", async () => {
    let done: (v: unknown) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise((r) => { done = r; })));
    const assign = vi.fn();
    const loc = { pathname: "/pricing", assign, href: "http://localhost/pricing", search: "", hash: "" };
    vi.stubGlobal("location", loc);
    render(<PlanButton id="pro" annual={false} ctx={free} featured />);
    await tap();
    loc.pathname = "/";
    await act(async () => { done({ ok: false, status: 401, json: async () => ({ error: "Sign in to use this." }) }); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(assign).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

// Jan 1: a paying member who logged in through "Start trial" kept ?start= in the address; if the plan later ended, a reload opened checkout unasked.
describe("the plan in the address, for a member who already has a plan", () => {
  it("is taken out, and nothing opens", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ url: "https://stripe.test/pay" }) }));
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState(null, "", "/pricing?start=premium_yearly&x=1");
    await act(async () => { render(<PlanButton id="premium" annual ctx={{ ...free, tier: "pro" } as PlanCtx} featured={false} resume />); });
    expect(window.location.pathname + window.location.search).toBe("/pricing?x=1");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button").textContent).toBe("Switch to Premium");
    window.history.replaceState(null, "", "/");
  });
  it("signed out, it stays for the sign-up that follows", async () => {
    window.history.replaceState(null, "", "/pricing?start=premium_yearly");
    await act(async () => { render(<PlanButton id="premium" annual ctx={{ ...free, signedIn: false } as PlanCtx} featured={false} resume />); });
    expect(window.location.search).toBe("?start=premium_yearly");
    window.history.replaceState(null, "", "/");
  });
});

// Jan 1: added to a phone's home screen, Stripe opens in a sheet over the app. Closing it brings the page back with no "pageshow":
// "Opening checkout…" stayed, and every plan button with it, until a reload.
describe("the button after the browser was sent to Stripe", () => {
  const opened = async () => {
    answer(200, { url: "https://checkout.stripe.com/c/pay/x" });
    went();
    render(<><PlanButton id="pro" annual={false} ctx={free} featured /><PlanButton id="premium" annual={false} ctx={free} featured={false} /></>);
    await act(async () => { fireEvent.click(screen.getAllByRole("button")[0]!); });
    const [pro, premium] = screen.getAllByRole("button") as HTMLButtonElement[];
    expect(pro!.textContent).toBe("Opening checkout…");
    expect(pro!.disabled && premium!.disabled).toBe(true);
    return [pro!, premium!] as const;
  };
  it("comes back, with the other plan's, when the page is seen again", async () => {
    const [pro, premium] = await opened();
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });   // jsdom: always "visible"
    expect(pro.textContent).toBe("Start trial");
    expect(pro.disabled || premium.disabled).toBe(false);
  });
  it("a page that went out of view does not bring them back; an earlier checkout's 10 seconds do not free a later one", async () => {
    vi.useFakeTimers();
    try {
      const [pro, premium] = await opened();
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
      expect(pro.disabled && premium.disabled).toBe(true);
      delete (document as unknown as { visibilityState?: string }).visibilityState;
      // back from Stripe the way a phone does it (the page as it was left), then the other plan, whose request is still out at second 10
      await act(async () => { window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })); });
      expect(pro.disabled || premium.disabled).toBe(false);
      vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
      await act(async () => { fireEvent.click(premium); });
      await act(async () => { vi.advanceTimersByTime(LEAVING_MS + 500); });
      expect(premium.textContent).toBe("Opening checkout…");
      expect(pro.disabled && premium.disabled).toBe(true);
    } finally { vi.useRealTimers(); }
  });
  it("and after 10 seconds whatever happened, not before", async () => {
    vi.useFakeTimers();
    try {
      const [pro, premium] = await opened();
      await act(async () => { vi.advanceTimersByTime(LEAVING_MS - 100); });
      expect(pro.disabled && premium.disabled).toBe(true);
      await act(async () => { vi.advanceTimersByTime(200); });
      expect(pro.disabled || premium.disabled).toBe(false);
    } finally { vi.useRealTimers(); }
  });
});
