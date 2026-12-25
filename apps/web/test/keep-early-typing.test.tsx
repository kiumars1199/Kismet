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
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(params.value) }));
vi.mock("@/lib/me", () => ({ useMe: () => null, loadMe: vi.fn() }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));

import { LoginForm } from "@/components/auth/LoginForm";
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
