// @vitest-environment jsdom
// "Check your email" had no way to get another email (Dec 24): the only button was "Use a different email", then typing the same address
// again. "Send it again" sends a sign-in link to the address shown. It waits a minute first, as the mail provider refuses sooner.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LoginForm, RESEND, RESEND_AFTER_MS, RESENT, RESEND_WAIT } from "@/components/auth/LoginForm";

let calls: { url: string; body: Record<string, unknown> }[] = [];
let answer: () => Response = () => new Response(JSON.stringify({ ok: true, confirm: true }), { status: 200 });
beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  answer = () => new Response(JSON.stringify({ ok: true, confirm: true }), { status: 200 });
  vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)) }); return Promise.resolve(answer()); }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

async function toCheckYourEmail(mode: "signup" | "login", tab: string, button: string) {
  render(<LoginForm mode={mode} next="/pricing" />);
  fireEvent.click(screen.getByRole("tab", { name: tab }));
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: " new@example.com " } });
  const pw = document.querySelector('input[type="password"]');
  if (pw) fireEvent.change(pw, { target: { value: "a long password" } });
  fireEvent.click(screen.getByRole("checkbox"));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: button })); await vi.advanceTimersByTimeAsync(0); });
  expect(screen.getByRole("heading", { name: "Check your email" })).toBeTruthy();
  return screen.getByTestId("resend-email") as HTMLButtonElement;
}

for (const [mode, tab, button] of [["signup", "Password", "Create account"], ["login", "Email link", "Email me a sign-in link"]] as const) {
  it(`${mode} (${tab}): Send it again waits a minute, then sends a sign-in link to the same address`, async () => {
    const again = await toCheckYourEmail(mode, tab, button);
    // Dec 27: while it is held it says when, so a greyed button that does nothing on a tap doesn't look broken
    expect(again.textContent).toBe(RESEND_WAIT);
    expect(again.disabled).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(RESEND_AFTER_MS - 1_000); });
    expect(again.disabled).toBe(true);
    expect(again.textContent).toBe(RESEND_WAIT);
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(again.disabled).toBe(false);
    expect(again.textContent).toBe(RESEND);
    const before = calls.length;
    await act(async () => { fireEvent.click(again); await vi.advanceTimersByTimeAsync(0); });
    expect(calls.length).toBe(before + 1);
    expect(calls.at(-1)).toEqual({ url: "/api/auth/magic-link", body: { email: "new@example.com", accept: true, next: "/pricing" } });
    expect(screen.getByTestId("resend-note").textContent).toBe(RESENT);
    expect(again.disabled).toBe(true);   // held for another minute
    expect(again.textContent).toBe(RESEND_WAIT);
    await act(async () => { await vi.advanceTimersByTimeAsync(RESEND_AFTER_MS); });
    expect(again.disabled).toBe(false);
    expect(again.textContent).toBe(RESEND);
  });
}

it("a refused resend shows the server's reason and can be tried again", async () => {
  const again = await toCheckYourEmail("login", "Email link", "Email me a sign-in link");
  await act(async () => { await vi.advanceTimersByTimeAsync(RESEND_AFTER_MS); });
  answer = () => new Response(JSON.stringify({ error: "Too many tries. Wait a minute and try again." }), { status: 429 });
  await act(async () => { fireEvent.click(again); await vi.advanceTimersByTimeAsync(0); });
  expect(screen.getByTestId("resend-note").textContent).toBe("Too many tries. Wait a minute and try again.");
  expect(again.disabled).toBe(false);
});

it("\"Use a different email\" goes back to the form and clears the note", async () => {
  const again = await toCheckYourEmail("login", "Email link", "Email me a sign-in link");
  await act(async () => { await vi.advanceTimersByTimeAsync(RESEND_AFTER_MS); });
  await act(async () => { fireEvent.click(again); await vi.advanceTimersByTimeAsync(0); });
  fireEvent.click(screen.getByRole("button", { name: "Use a different email" }));
  expect(screen.queryByTestId("resend-note")).toBeNull();
  expect(screen.getByLabelText("Email")).toBeTruthy();
});
