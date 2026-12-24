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

// "Check your email" (Dec 24): one button to the inbox when the address says where it is.
const signUpAs = async (email: string) => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 200 }))));
  render(<LoginForm mode="signup" next="/" />);
  fill();
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  await screen.findByRole("heading", { name: "Check your email" });
};

it("a Gmail sign-up shows Open Gmail: a new tab, no referrer, and the address is not in the link", async () => {
  await signUpAs("private.name@gmail.com");
  const a = screen.getByRole("link", { name: "Open Gmail" });
  expect(a.getAttribute("href")).toMatch(/^https:\/\/mail\.google\.com\/mail\//);
  expect(a.getAttribute("href")).not.toContain("private.name");
  expect(a.getAttribute("target")).toBe("_blank");
  expect(a.getAttribute("rel")).toBe("noopener noreferrer");
  // it is the next step: before the spam hint and before "Send it again"
  const order = (el: Element, other: Element) => !!(el.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING);
  expect(order(a, screen.getByTestId("email-hint"))).toBe(true);
  expect(order(a, screen.getByTestId("resend-email"))).toBe(true);
});

it("an address whose inbox we can't know shows no button, and the rest of the screen is as it was", async () => {
  await signUpAs("someone@mycompany.example");
  expect(screen.queryByTestId("open-inbox")).toBeNull();
  expect(screen.getByTestId("email-hint")).toBeTruthy();
  expect(screen.getByTestId("resend-email")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Use a different email" })).toBeTruthy();
});
