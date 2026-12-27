// @vitest-environment jsdom
// Sign-up (Dec 24): for an email that already has an account the server answers like any other and sends no new email, so that person
// waited on "Check your email" for nothing. The screen now says so, to everyone alike, with the way to log in.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }));
import { HAVE_ACCOUNT, HAVE_ACCOUNT_LINK, LoginForm } from "@/components/auth/LoginForm";

beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, confirm: true })))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("after Create account: the screen says the link signs an existing account in, and links to login with the destination kept", async () => {
  render(<LoginForm next="/pricing?start=pro_yearly" mode="signup" />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@example.com" } });
  fireEvent.change(screen.getByLabelText("Password", { selector: "input" }), { target: { value: "a long password 1" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  await screen.findByRole("heading", { name: "Check your email" });
  expect(screen.getByTestId("have-account").textContent).toContain(HAVE_ACCOUNT);
  const link = screen.getByRole("link", { name: HAVE_ACCOUNT_LINK });
  expect(link.getAttribute("href")).toBe("/login?next=%2Fpricing%3Fstart%3Dpro_yearly");
});

it("after asking for a sign-in link: no such line (that email is sent to an existing account too)", async () => {
  render(<LoginForm next="/" mode="login" />);
  fireEvent.click(screen.getByRole("tab", { name: "Email link" }));
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@example.com" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: /Email me/ }));
  await screen.findByRole("heading", { name: "Check your email" });
  expect(screen.queryByTestId("have-account")).toBeNull();
});

it("the words say nothing about this address", () => {
  expect(HAVE_ACCOUNT).toMatch(/^Already have an account with this email\? /);
});

// Dec 27: an existing account is now sent a sign-in link, so the line no longer says that no email is coming.
it("the line promises nothing untrue: an email does come, and it signs them in", () => {
  expect(HAVE_ACCOUNT).not.toMatch(/no (new )?email/i);
  expect(`${HAVE_ACCOUNT} ${HAVE_ACCOUNT_LINK}`).toBe("Already have an account with this email? The link we sent signs you in. Or log in with your password");
});

it("no destination to keep: the link is plain /login", async () => {
  render(<LoginForm next="/" mode="signup" />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@example.com" } });
  fireEvent.change(screen.getByLabelText("Password", { selector: "input" }), { target: { value: "a long password 1" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  await screen.findByRole("heading", { name: "Check your email" });
  expect(screen.getByRole("link", { name: HAVE_ACCOUNT_LINK }).getAttribute("href")).toBe("/login");
});
