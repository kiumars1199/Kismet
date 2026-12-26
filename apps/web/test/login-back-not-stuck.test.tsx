// @vitest-environment jsdom
// Back to Log in after logging in (Dec 26): a phone brings the page back exactly as it was left (its back-forward cache), so the button
// still said "One moment…", dimmed for good, over the email and password. The page now loads afresh then: the server sends a signed-in
// person on, and anyone else gets a clean form. Only after a log-in that worked, so nothing someone is typing is ever lost.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let user: { id: string } | null = null;   // what /api/me says about this browser
let before: { user: unknown } | null = null;   // what the app already believed when the form opened (a tap inside the app)
const askAgain = vi.fn(async (): Promise<{ user: unknown } | null> => ({ user: null }));
vi.mock("@/lib/me", () => ({ useMe: () => ({ user }), currentMe: () => before, loadMe: () => askAgain() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/login", useSearchParams: () => new URLSearchParams() }));
const { LoginForm } = await import("@/components/auth/LoginForm");

afterEach(() => { cleanup(); vi.unstubAllGlobals(); user = null; before = null; askAgain.mockClear(); });

const assign = vi.fn(), reload = vi.fn(), replace = vi.fn();
/** The server's answer to the log-in: `to` when it worked. */
const net = (answer: { ok: boolean; status: number; json: () => Promise<unknown> }) => {
  assign.mockClear(); reload.mockClear(); replace.mockClear();
  vi.stubGlobal("fetch", vi.fn(async () => ({ ...answer, body: { cancel: async () => undefined } })));
  vi.stubGlobal("location", { ...window.location, assign, reload, replace });
};
const logIn = async () => {
  await act(async () => { render(<LoginForm mode="login" next="/" />); });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@example.com" } });
  fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "a long password 1" } });
  await act(async () => { fireEvent.submit(screen.getByRole("button", { name: "Log in" }).closest("form")!); });
};
/** The phone's Back: the page comes back as it was (`kept`), or is loaded again (not kept: nothing of the old page is left to fix). */
const cameBack = (kept: boolean) => act(async () => { window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: kept })); });

describe("Back to Log in", () => {
  it("after a log-in that worked: the kept page loads afresh, instead of a dimmed “One moment…” for good", async () => {
    net({ ok: true, status: 200, json: async () => ({ to: "/" }) });
    await logIn();
    expect(assign).toHaveBeenCalledWith("/");
    expect((screen.getByRole("button", { name: "One moment…" }) as HTMLButtonElement).disabled).toBe(true);   // as the page was left
    await cameBack(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("a first showing of the page is not a return: no reload", async () => {
    net({ ok: true, status: 200, json: async () => ({ to: "/" }) });
    await logIn();
    await cameBack(false);
    expect(reload).not.toHaveBeenCalled();
  });
  it("nobody logged in (a wrong password, or still typing): the kept page stays as it is, with what was typed", async () => {
    net({ ok: false, status: 401, json: async () => ({ error: "Wrong email or password." }) });
    await logIn();
    expect(assign).not.toHaveBeenCalled();
    await cameBack(true);
    expect(reload).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("sam@example.com");
    expect((screen.getByRole("button", { name: "Log in" }) as HTMLButtonElement).disabled).toBe(false);
  });
  it("Sign up never leaves that way: its kept page is not reloaded", async () => {
    net({ ok: true, status: 200, json: async () => ({ ok: true, confirm: true }) });
    await act(async () => { render(<LoginForm mode="signup" next="/" />); });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@example.com" } });
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "a long password 1" } });
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => { fireEvent.submit(screen.getByRole("button", { name: "Create account" }).closest("form")!); });
    expect(screen.getByRole("heading", { name: "Check your email" })).toBeTruthy();
    await cameBack(true);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Check your email" })).toBeTruthy();
  });
});

// The other copy the browser can show on Back: the page as it was first sent, the Log in form, inside the signed-in app.
describe("already signed in, on a kept copy of the page", () => {
  const idle = { ok: true, status: 200, json: async () => ({}) };
  it("Log in sends them on to where they were going, and does not stay in the history", async () => {
    net(idle); user = { id: "u1" };
    await act(async () => { render(<LoginForm mode="login" next="/bets" />); });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/bets");
    expect(assign).not.toHaveBeenCalled();
  });
  it("Sign up does the same", async () => {
    net(idle); user = { id: "u1" };
    await act(async () => { render(<LoginForm mode="signup" next="/" />); });
    expect(replace).toHaveBeenCalledWith("/");
  });
  it("never opens a plan's payment page by itself: the plan picked before sign-up is dropped, as the server does", async () => {
    net(idle); user = { id: "u1" };
    await act(async () => { render(<LoginForm mode="signup" next="/pricing?start=pro_monthly" />); });
    expect(replace).toHaveBeenCalledWith("/pricing");
  });
  it("only ever to a page on this site", async () => {
    net(idle); user = { id: "u1" };
    await act(async () => { render(<LoginForm mode="login" next="//evil.example/x" />); });
    expect(replace).toHaveBeenCalledWith("/");
  });
  it("signed out: nothing moves, the form is there", async () => {
    net(idle);
    await act(async () => { render(<LoginForm mode="login" next="/bets" />); });
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Log in" })).toBeTruthy();
  });
  it("this form's own log-in is already on its way to where the server said: not sent a second time", async () => {
    net({ ok: true, status: 200, json: async () => ({ to: "/pricing?start=pro_monthly" }) });
    const view = render(<LoginForm mode="login" next="/pricing?start=pro_monthly" />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@example.com" } });
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "a long password 1" } });
    await act(async () => { fireEvent.submit(screen.getByRole("button", { name: "Log in" }).closest("form")!); });
    expect(assign).toHaveBeenCalledWith("/pricing?start=pro_monthly");
    user = { id: "u1" };   // the account becomes known a moment later, with this page still up
    await act(async () => { view.rerender(<LoginForm mode="login" next="/pricing?start=pro_monthly" />); });
    expect(replace).not.toHaveBeenCalled();
  });
  it("opened by a tap inside the app after the session ended elsewhere: asks again, and stays", async () => {
    net(idle); user = { id: "u1" }; before = { user };
    await act(async () => { render(<LoginForm mode="login" next="/account" />); });
    expect(askAgain).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Log in" })).toBeTruthy();
  });
  it("the same, no answer: stays, rather than act on the old belief", async () => {
    net(idle); user = { id: "u1" }; before = { user }; askAgain.mockResolvedValueOnce(null);
    await act(async () => { render(<LoginForm mode="login" next="/account" />); });
    expect(replace).not.toHaveBeenCalled();
  });
  it("the same, but still signed in: sent on", async () => {
    net(idle); user = { id: "u1" }; before = { user }; askAgain.mockResolvedValueOnce({ user });
    await act(async () => { render(<LoginForm mode="login" next="/account" />); });
    expect(replace).toHaveBeenCalledWith("/account");
  });
  it("“Check your email”, and the account becomes known as the link opens: stays out of its way", async () => {
    net({ ok: true, status: 200, json: async () => ({ ok: true, confirm: true }) });
    const view = render(<LoginForm mode="signup" next="/" />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@example.com" } });
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "a long password 1" } });
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => { fireEvent.submit(screen.getByRole("button", { name: "Create account" }).closest("form")!); });
    user = { id: "u1" };
    await act(async () => { view.rerender(<LoginForm mode="signup" next="/" />); });
    expect(replace).not.toHaveBeenCalled();
  });
});
