// @vitest-environment jsdom
// After sign-up the visitor waits for an email we can't see arrive. The card said where the link went and nothing about what to do when
// it doesn't show up (Dec 23): now it points at the spam folder and at the address, which is printed right above.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EMAIL_HINT, LoginForm } from "@/components/auth/LoginForm";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

for (const [mode, tab, button] of [["signup", "Password", "Create account"], ["login", "Email link", "Email me a sign-in link"]] as const) {
  it(`${mode} (${tab}): the "Check your email" card says what to do if it doesn't come`, async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ok: true, confirm: true }), { status: 200 }))));
    render(<LoginForm mode={mode} next="/" />);
    fireEvent.click(screen.getByRole("tab", { name: tab }));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@example.com" } });
    const pw = document.querySelector('input[type="password"]');
    if (pw) fireEvent.change(pw, { target: { value: "a long password" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: button }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Check your email" })).toBeTruthy());
    expect(screen.getByTestId("email-hint").textContent).toBe(EMAIL_HINT);
    expect(screen.getByText("new@example.com")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Use a different email" })).toBeTruthy();
  });
}
