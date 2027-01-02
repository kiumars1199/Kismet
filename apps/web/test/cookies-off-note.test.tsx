// @vitest-environment jsdom
// Cookies turned off (Safari's "Block All Cookies"): signing in looked like it worked and the next page was signed out again, with no
// reason given (Dec 25). Sign up and Log in say so up front; the form stays usable.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/login", useSearchParams: () => new URLSearchParams() }));
const { LoginForm, COOKIES_OFF } = await import("@/components/auth/LoginForm");

const cookies = (on: boolean) => Object.defineProperty(window.navigator, "cookieEnabled", { configurable: true, get: () => on });
afterEach(() => { cleanup(); cookies(true); });

describe("Sign up and Log in with cookies turned off", () => {
  for (const mode of ["signup", "login"] as const) {
    it(`${mode}: says cookies are blocked and what to do, and keeps the form`, async () => {
      cookies(false);
      await act(async () => { render(<LoginForm mode={mode} next="/" />); });
      const note = screen.getByTestId("cookies-off");
      expect(note.textContent).toBe(COOKIES_OFF);
      expect(note.textContent).toContain("Turn cookies on for this site, then reload this page.");
      expect(screen.getByLabelText("Email")).toBeTruthy();
      expect(screen.getByRole("button", { name: mode === "signup" ? "Create account" : "Log in" })).toBeTruthy();
    });
    it(`${mode}: with cookies on there is no note`, async () => {
      cookies(true);
      await act(async () => { render(<LoginForm mode={mode} next="/" />); });
      expect(screen.queryByTestId("cookies-off")).toBeNull();
    });
  }
});
