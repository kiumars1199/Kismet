// @vitest-environment jsdom
// Sign-up at 440 px (Dec 23): "Forgot password?" sat under "Create account" for people who have no password yet, and a dropped request
// said "Couldn't sign you in". /login keeps both as they were.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LoginForm, SIGNUP_FAILED } from "./LoginForm";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const fill = () => {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@example.com" } });
  fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "a long password" } });
  fireEvent.click(screen.getByRole("checkbox"));
};

it("/signup has no Forgot password?; /login has it", () => {
  render(<LoginForm mode="signup" next="/" />);
  expect(screen.queryByRole("button", { name: "Forgot password?" })).toBeNull();
  cleanup();
  render(<LoginForm mode="login" next="/" />);
  expect(screen.getByRole("button", { name: "Forgot password?" })).toBeTruthy();
});

it("a dropped request on /signup says the account wasn't created", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
  render(<LoginForm mode="signup" next="/" />);
  fill();
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(SIGNUP_FAILED));
});

it("a dropped request on /login still says it couldn't sign you in", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
  render(<LoginForm mode="login" next="/" />);
  fill();
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Couldn't sign you in. Check your connection and try again."));
});
