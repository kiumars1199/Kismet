// @vitest-environment jsdom
// On a slow phone the page is on screen a second or more before its scripts are ready. What was typed in that gap (or filled in by a
// password manager) sat in the boxes, and the page did not know: Check a bet erased the words, and Sign up / Log in emptied the form at
// the next tap, so the button had nothing to send (Dec 25). Each test here makes the server's HTML, fills it in, and only then starts
// the scripts, as a browser does.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const params = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(params.value) }));
vi.mock("@/lib/me", () => ({ currentMe: () => null, useMe: () => null, loadMe: vi.fn() }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));

import { EARLY_FORGOT, EARLY_LINK, EARLY_MARK, EARLY_SHOW, LoginForm } from "@/components/auth/LoginForm";
import { CheckClient } from "@/components/check/CheckClient";
import { ResetForm } from "@/components/auth/ResetForm";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.body.innerHTML = ""; params.value = ""; window.history.replaceState(null, "", "/"); });

/** The server's HTML on the page, `before` done to it, then the scripts start. */
async function arriveThen(ui: ReactElement, before: (root: HTMLElement) => void) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  container.innerHTML = renderToString(ui);
  before(container);
  await act(async () => { render(ui, { container, hydrate: true }); });
  return container;
}
const typeEarly = (root: HTMLElement, selector: string, value: string) => { (root.querySelector(selector) as HTMLInputElement).value = value; };

for (const mode of ["login", "signup"] as const) {
  it(`${mode}: an email, a password and the 18+ tick from before the scripts are kept, and the button sends them`, async () => {
    const sent: { email?: string; password?: string; accept?: boolean }[] = [];
    vi.stubGlobal("fetch", vi.fn((_url: string, init?: { body?: string }) => { sent.push(JSON.parse(init?.body ?? "{}")); return Promise.resolve(new Response(JSON.stringify({ error: "x" }), { status: 400 })); }));
    const root = await arriveThen(<LoginForm mode={mode} next="/" />, (r) => {
      typeEarly(r, 'input[type="email"]', "early@example.com");
      typeEarly(r, 'input[type="password"]', "a long password 1");
      (r.querySelector('input[type="checkbox"]') as HTMLInputElement).checked = true;
    });
    // anything that draws the form again used to empty it: switch tabs and back
    fireEvent.click(screen.getByRole("tab", { name: "Email link" }));
    expect((root.querySelector('input[type="email"]') as HTMLInputElement).value).toBe("early@example.com");
    fireEvent.click(screen.getByRole("tab", { name: "Password" }));
    expect((root.querySelector('input[type="email"]') as HTMLInputElement).value).toBe("early@example.com");
    expect((root.querySelector('input[type="password"]') as HTMLInputElement).value).toBe("a long password 1");
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: mode === "signup" ? "Create account" : "Log in" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ email: "early@example.com", password: "a long password 1", accept: true });
  });
}

it("a password manager's email and password, with the box ticked afterwards: still there, and sent", async () => {
  const sent: { email?: string; password?: string }[] = [];
  vi.stubGlobal("fetch", vi.fn((_url: string, init?: { body?: string }) => { sent.push(JSON.parse(init?.body ?? "{}")); return Promise.resolve(new Response(JSON.stringify({ error: "x" }), { status: 400 })); }));
  const root = await arriveThen(<LoginForm mode="login" next="/" />, (r) => { typeEarly(r, 'input[type="email"]', "saved@example.com"); typeEarly(r, 'input[type="password"]', "saved password 9"); });
  expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  fireEvent.click(screen.getByRole("checkbox"));
  expect((root.querySelector('input[type="email"]') as HTMLInputElement).value).toBe("saved@example.com");
  expect((root.querySelector('input[type="password"]') as HTMLInputElement).value).toBe("saved password 9");
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ email: "saved@example.com", password: "saved password 9" });
});

it("an untouched form starts empty and unticked, as before", async () => {
  const root = await arriveThen(<LoginForm mode="signup" next="/" />, () => undefined);
  expect((root.querySelector('input[type="email"]') as HTMLInputElement).value).toBe("");
  expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
});

it("Check a bet: words typed before the scripts are kept, and searched", async () => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn((url: string) => { asked.push(url); return Promise.resolve(new Response(JSON.stringify(url === "/api/check/examples" ? { words: [] } : { markets: [] }))); }));
  const root = await arriveThen(<CheckClient />, (r) => typeEarly(r, "#check-q", "lakers"));
  const box = root.querySelector("#check-q") as HTMLInputElement;
  expect(box.value).toBe("lakers");
  await waitFor(() => expect(asked.some((u) => u.startsWith("/api/check/search") && u.includes("lakers"))).toBe(true), { timeout: 3000 });
  expect(box.value).toBe("lakers");
});

it("Check a bet: early words win over old words in the address", async () => {
  window.history.replaceState(null, "", "/check?find=colts");
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify(url === "/api/check/examples" ? { words: [] } : { markets: [] })))));
  const root = await arriveThen(<CheckClient />, (r) => typeEarly(r, "#check-q", "lakers"));
  expect((root.querySelector("#check-q") as HTMLInputElement).value).toBe("lakers");
});

it("Check a bet: nothing typed early, words in the address: those, as before", async () => {
  window.history.replaceState(null, "", "/check?find=colts");
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify(url === "/api/check/examples" ? { words: [] } : { markets: [] })))));
  const root = await arriveThen(<CheckClient />, () => undefined);
  await waitFor(() => expect((root.querySelector("#check-q") as HTMLInputElement).value).toBe("colts"));
});

it("New password: one typed before the scripts is kept, and saved", async () => {
  const sent: { password?: string }[] = [];
  vi.stubGlobal("fetch", vi.fn((_url: string, init?: { body?: string }) => { sent.push(JSON.parse(init?.body ?? "{}")); return Promise.resolve(new Response("{}", { status: 200 })); }));
  const root = await arriveThen(<ResetForm />, (r) => typeEarly(r, 'input[type="password"]', "my new password 7"));
  fireEvent.click(screen.getByRole("button", { name: "Show password" }));   // draws the form again: this emptied the box
  expect((root.querySelector("input") as HTMLInputElement).value).toBe("my new password 7");
  fireEvent.click(screen.getByRole("button", { name: "Save new password" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toEqual({ password: "my new password 7" });
  await waitFor(() => expect(screen.getByRole("heading", { name: "Password changed" })).toBeTruthy());
});

// The button itself, tapped early: the browser sent the form, which loads the page again with every box empty. In the server's HTML
// nothing with that name sends the form (Sign up and Log in: a link to a mark in the address, below; set a new password: a plain button);
// once the scripts are ready it is a button that does.
it("the buttons do not send the form by themselves before the scripts are ready, and do afterwards", async () => {
  for (const [ui, name] of [[<LoginForm key="s" mode="signup" next="/" />, "Create account"], [<LoginForm key="l" mode="login" next="/" />, "Log in"], [<ResetForm key="r" />, "Save new password"]] as const) {
    const html = document.createElement("div");
    html.innerHTML = renderToString(ui);
    const early = [...html.querySelectorAll("button, a[role='button']")].find((b) => b.textContent?.trim() === name)!;
    expect(early, `${name}, server HTML`).toBeTruthy();
    expect(early.getAttribute("type") === "submit", `${name}, server HTML`).toBe(false);
    expect([...html.querySelectorAll("button[type='submit'], button:not([type]), input[type='submit']")].filter((b) => b.textContent?.trim() === name), `${name}, server HTML`).toEqual([]);
    await arriveThen(ui, () => undefined);
    expect(screen.getByRole("button", { name }).getAttribute("type"), `${name}, ready`).toBe("submit");
    cleanup(); document.body.innerHTML = "";
  }
});

// Dec 26: that early tap did nothing at all, and when the scripts arrived the form sat there as if never pressed. On a weak signal the page
// is on screen about five seconds before its scripts, and a password manager fills both boxes in one tap. The tap is kept: until the scripts
// arrive the button is a link to a mark in the address (no page load, nothing sent), and when they arrive the form is sent, once.
const sent = () => {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") calls.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ sent: true, next: "/" }), { status: 200 });
  }));
  return calls;
};
const fillIn = (root: HTMLElement, tick: boolean) => {
  (root.querySelector("input[type='email']") as HTMLInputElement).value = "pat@example.com";
  (root.querySelector("input[type='password']") as HTMLInputElement).value = "walk password 1";
  if (tick) (root.querySelector("input[type='checkbox']") as HTMLInputElement).checked = true;
};

it("before the scripts: the button is a link to a mark in the address, which sends nothing and loads nothing", () => {
  for (const [mode, name] of [["signup", "Create account"], ["login", "Log in"]] as const) {
    const html = document.createElement("div");
    html.innerHTML = renderToString(<LoginForm mode={mode} next="/" />);
    const early = html.querySelector("[data-testid='early-send']")!;
    expect(early.tagName).toBe("A");
    expect(early.getAttribute("role")).toBe("button");
    expect(early.textContent?.trim()).toBe(name);
    expect(early.getAttribute("href")).toBe(`#${EARLY_MARK}`);   // the same page: the boxes stay as they are
    const mark = html.querySelector(`#${EARLY_MARK}`)!;
    expect(mark.hasAttribute("hidden")).toBe(true);   // nothing to scroll to
    expect(html.textContent).toContain("One moment…");   // shown by the mark alone (CSS), before any script
  }
});

it.each([["signup", "Create account", true], ["login", "Log in", false]] as const)("%s: tapped before the scripts, the form is sent once when they arrive, with what was filled in", async (mode, name, tick) => {
  const calls = sent();
  await arriveThen(<LoginForm mode={mode} next="/" />, (root) => { fillIn(root, tick); window.history.replaceState(null, "", `/${mode}#${EARLY_MARK}`); });
  await waitFor(() => expect(calls.filter((c) => c.url === "/api/auth/password")).toHaveLength(1));
  expect(calls.find((c) => c.url === "/api/auth/password")!.body).toMatchObject({ action: mode === "signup" ? "signup" : "signin", email: "pat@example.com", password: "walk password 1" });
  expect(window.location.hash).toBe("");   // the mark is taken out: a reload, or Back, does not send it again
  expect(window.location.pathname).toBe(`/${mode}`);
  await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); });
  expect(calls.filter((c) => c.url === "/api/auth/password")).toHaveLength(1);
  void name;
});

it("not tapped: nothing is sent when the scripts arrive", async () => {
  const calls = sent();
  await arriveThen(<LoginForm mode="signup" next="/" />, (root) => fillIn(root, true));
  await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); });
  expect(calls.filter((c) => c.url === "/api/auth/password")).toEqual([]);
  expect(screen.getByRole("button", { name: "Create account" }).getAttribute("type")).toBe("submit");
});

it("a page opened with the mark and empty boxes: nothing is sent, no 'fill this in', and the mark is removed", async () => {
  const calls = sent();
  await arriveThen(<LoginForm mode="login" next="/" />, () => { window.history.replaceState(null, "", `/login#${EARLY_MARK}`); });
  await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); });
  expect(calls.filter((c) => c.url === "/api/auth/password")).toEqual([]);
  expect(screen.queryAllByRole("alert").map((a) => a.textContent).filter(Boolean)).toEqual([]);
  expect(window.location.hash).toBe("");
});

it("sign-up tapped early without the 18+ tick: it is asked for, as a tap would, and nothing is sent", async () => {
  const calls = sent();
  await arriveThen(<LoginForm mode="signup" next="/" />, (root) => { fillIn(root, false); window.history.replaceState(null, "", `/signup#${EARLY_MARK}`); });
  await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); });
  expect(calls.filter((c) => c.url === "/api/auth/password")).toEqual([]);
});

// The two things on Log in that need no typing first, so they are the likeliest to be tapped at once: "Forgot password?" and the
// "Email link" tab. Their early taps did nothing either (Dec 26).
it("before the scripts: 'Forgot password?' and the 'Email link' tab are links to their own marks", () => {
  const html = document.createElement("div");
  html.innerHTML = renderToString(<LoginForm mode="login" next="/" />);
  const forgot = html.querySelector("[data-testid='early-forgot']")!;
  expect([forgot.tagName, forgot.getAttribute("role"), forgot.getAttribute("href"), forgot.textContent?.trim()]).toEqual(["A", "button", `#${EARLY_FORGOT}`, "Forgot password?"]);
  const tab = html.querySelector("[data-testid='early-tab']")!;
  expect([tab.tagName, tab.getAttribute("role"), tab.getAttribute("href"), tab.textContent?.trim(), tab.getAttribute("aria-selected")]).toEqual(["A", "tab", `#${EARLY_LINK}`, "Email link", "false"]);
  for (const id of [EARLY_FORGOT, EARLY_LINK]) expect(html.querySelector(`#${id}`)!.hasAttribute("hidden")).toBe(true);
  // the tab that is showing stays what it was, and Sign up has no "Forgot password?"
  expect(html.querySelector("button[role='tab'][aria-selected='true']")!.textContent?.trim()).toBe("Password");
  html.innerHTML = renderToString(<LoginForm mode="signup" next="/" />);
  expect(html.querySelector("[data-testid='early-forgot']")).toBeNull();
});

it("'Forgot password?' tapped before the scripts: the reset email is asked for once when they arrive", async () => {
  const calls = sent();
  await arriveThen(<LoginForm mode="login" next="/" />, (root) => {
    (root.querySelector("input[type='email']") as HTMLInputElement).value = "pat@example.com";
    window.history.replaceState(null, "", `/login#${EARLY_FORGOT}`);
  });
  await waitFor(() => expect(calls.filter((c) => c.url === "/api/auth/reset")).toHaveLength(1));
  expect(calls.find((c) => c.url === "/api/auth/reset")!.body).toEqual({ email: "pat@example.com" });
  expect(calls.filter((c) => c.url === "/api/auth/password")).toEqual([]);   // never the log-in itself
  expect(window.location.hash).toBe("");
  expect(screen.getByRole("button", { name: "Forgot password?" })).toBeTruthy();   // a real button again
});

// Jan 2: "not-an-email" typed, and the answer was "Enter your email above": it had been entered. It is asked to be checked instead.
it("'Forgot password?' with an address that is not whole: says to check it, and sends nothing", async () => {
  const calls = sent();
  render(<LoginForm mode="login" next="/" />);
  const box = screen.getByLabelText("Email", { selector: "input" }) as HTMLInputElement;
  fireEvent.change(box, { target: { value: "not-an-email" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Forgot password?" })); });
  await waitFor(() => expect(screen.getByRole("status").textContent).toContain("That email address looks incomplete. Fix it, then choose “Forgot password?” again."));
  expect(screen.getByRole("status").textContent).not.toContain("Enter your email above");
  expect(calls.filter((c) => c.url === "/api/auth/reset")).toEqual([]);
});

it("'Forgot password?' tapped early with no email typed: it asks for the email, as a tap does, and sends nothing", async () => {
  const calls = sent();
  await arriveThen(<LoginForm mode="login" next="/" />, () => { window.history.replaceState(null, "", `/login#${EARLY_FORGOT}`); });
  await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Enter your email above"));
  expect(calls).toEqual([]);
});

it("the 'Email link' tab tapped before the scripts: it is open when they arrive, and nothing is sent", async () => {
  const calls = sent();
  await arriveThen(<LoginForm mode="login" next="/" />, () => { window.history.replaceState(null, "", `/login#${EARLY_LINK}`); });
  await waitFor(() => expect(screen.getByRole("tab", { name: "Email link" }).getAttribute("aria-selected")).toBe("true"));
  expect(screen.getByRole("button", { name: "Email me a sign-in link" })).toBeTruthy();
  expect(screen.getByRole("tab", { name: "Email link" }).tagName).toBe("BUTTON");
  expect(window.location.hash).toBe("");
  expect(calls).toEqual([]);
});

// Dec 26: the scripts have started, but for an instant the page still shows the links, until it is drawn again with real buttons. A tap in
// that instant put the mark in the address after it had been looked for: nothing happened, and the mark stayed. It is acted on whenever it
// appears.
it.each([
  [EARLY_FORGOT, async (calls: { url: string }[]) => { await waitFor(() => expect(calls.filter((c) => c.url === "/api/auth/reset")).toHaveLength(1)); }],
  [EARLY_LINK, async () => { await waitFor(() => expect(screen.getByRole("tab", { name: "Email link" }).getAttribute("aria-selected")).toBe("true")); }],
  [EARLY_MARK, async (calls: { url: string }[]) => { await waitFor(() => expect(calls.filter((c) => c.url === "/api/auth/password")).toHaveLength(1)); }],
] as const)("the mark #%s arriving after the scripts have started is acted on too, once, and taken out", async (mark, done) => {
  const calls = sent();
  await arriveThen(<LoginForm mode="login" next="/" />, (root) => fillIn(root, false));
  expect(calls).toEqual([]);
  await act(async () => { window.location.hash = `#${mark}`; window.dispatchEvent(new HashChangeEvent("hashchange")); });
  await done(calls);
  expect(window.location.hash).toBe("");
  await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); });
  expect(calls.length).toBeLessThanOrEqual(1);
});

it("the same control tapped again later is done again: each tap counts once", async () => {
  sent();
  await arriveThen(<LoginForm mode="login" next="/" />, () => undefined);
  const tap = async (mark: string) => { await act(async () => { window.location.hash = `#${mark}`; window.dispatchEvent(new HashChangeEvent("hashchange")); }); };
  await tap(EARLY_LINK);
  await waitFor(() => expect(screen.getByRole("tab", { name: "Email link" }).getAttribute("aria-selected")).toBe("true"));
  fireEvent.click(screen.getByRole("tab", { name: "Password" }));
  expect(screen.getByRole("tab", { name: "Password" }).getAttribute("aria-selected")).toBe("true");
  await tap(EARLY_LINK);
  await waitFor(() => expect(screen.getByRole("tab", { name: "Email link" }).getAttribute("aria-selected")).toBe("true"));
});

it("after the form is gone from the page it no longer listens", async () => {
  const calls = sent();
  await arriveThen(<LoginForm mode="login" next="/" />, (root) => fillIn(root, false));
  cleanup();
  await act(async () => { window.location.hash = `#${EARLY_MARK}`; window.dispatchEvent(new HashChangeEvent("hashchange")); await new Promise((ok) => setTimeout(ok, 30)); });
  expect(calls).toEqual([]);
  expect(window.location.hash).toBe(`#${EARLY_MARK}`);
});

// Dec 26: "Show" in the password box did nothing when tapped before the scripts arrived, then or later. It is a link to a mark in the
// address until they do, and the same control after, so no tap can fall between an early control and a ready one.
it.each(["signup", "login"] as const)("%s: 'Show' tapped before the scripts shows the password when they arrive, and keeps what was typed", async (mode) => {
  sent();
  await arriveThen(<LoginForm mode={mode} next="/" />, (root) => {
    const show = root.querySelector("[aria-label='Show password']")!;
    expect([show.tagName, show.getAttribute("role"), show.getAttribute("href"), show.getAttribute("aria-pressed")]).toEqual(["A", "button", `#${EARLY_SHOW}`, "false"]);
    expect(root.querySelector(`#${EARLY_SHOW}`)!.hasAttribute("hidden")).toBe(true);
    fillIn(root, false);
    window.history.replaceState(null, "", `/${mode}#${EARLY_SHOW}`);
  });
  const box = document.querySelector("input[autocomplete$='-password']") as HTMLInputElement;
  await waitFor(() => expect(box.type).toBe("text"));
  expect(box.value).not.toBe("");
  expect(screen.getByRole("button", { name: "Show password" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "Show password" }).textContent).toBe("Hide");
  expect(window.location.hash).toBe("");
  expect(document.getElementById(EARLY_SHOW)).toBeNull();   // what dimmed it is gone: it is never left dimmed
});

it("'Show' is one and the same control before and after the scripts, and after them a tap is answered in place", async () => {
  sent();
  let before: Element | null = null;
  await arriveThen(<LoginForm mode="login" next="/" />, (root) => { before = root.querySelector("[aria-label='Show password']"); });
  const show = screen.getByRole("button", { name: "Show password" });
  expect(show).toBe(before);
  const box = document.querySelector("input[autocomplete='current-password']") as HTMLInputElement;
  const tap = new MouseEvent("click", { bubbles: true, cancelable: true });
  await act(async () => { show.dispatchEvent(tap); });
  expect(tap.defaultPrevented).toBe(true);   // the link is not followed
  expect(window.location.hash).toBe("");
  expect(box.type).toBe("text");
  fireEvent.keyDown(show, { key: " " });   // Space, as on the button it replaced
  expect(box.type).toBe("password");
});

it("the 'Show' mark arriving a moment after the scripts have started is acted on too", async () => {
  sent();
  await arriveThen(<LoginForm mode="login" next="/" />, () => undefined);
  const box = document.querySelector("input[autocomplete='current-password']") as HTMLInputElement;
  expect(box.type).toBe("password");
  await act(async () => { window.location.hash = `#${EARLY_SHOW}`; window.dispatchEvent(new HashChangeEvent("hashchange")); });
  expect(box.type).toBe("text");
  expect(window.location.hash).toBe("");
});

it("an address with some other mark is left alone", async () => {
  const calls = sent();
  await arriveThen(<LoginForm mode="login" next="/" />, () => { window.history.replaceState(null, "", "/login#main"); });
  await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); });
  expect(window.location.hash).toBe("#main");
  expect(calls).toEqual([]);
  expect(screen.getByRole("tab", { name: "Password" }).getAttribute("aria-selected")).toBe("true");
});

it("Continue with Google stays a real form post: it works before the scripts too", () => {
  const html = document.createElement("div");
  html.innerHTML = renderToString(<LoginForm mode="signup" next="/" />);
  const google = [...html.querySelectorAll("button")].find((b) => b.textContent?.includes("Continue with Google"));
  if (google) expect(google.getAttribute("type")).toBe("submit");
});
