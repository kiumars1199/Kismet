// @vitest-environment jsdom
// Sign-up at 440 px (Dec 23): "Forgot password?" sat under "Create account" for people who have no password yet, and a dropped request
// said "Couldn't sign you in". /login keeps both as they were.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LoginForm, RESET_SENT, SIGNUP_FAILED } from "./LoginForm";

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

it("a fault on our server is not blamed on the person's connection (Jan 2)", async () => {
  for (const [mode, button, said] of [["signup", "Create account", "Couldn't create your account. Something went wrong on our side. Try again in a moment."], ["login", "Log in", "Couldn't sign you in. Something went wrong on our side. Try again in a moment."]] as const) {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("<html>Bad gateway</html>", { status: 502 }))));
    const { unmount } = render(<LoginForm mode={mode} next="/" />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: button }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(said));
    unmount();
  }
});

it("an answer that is not a server fault (a 403 page in the way) keeps the words it had", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("<html>Forbidden</html>", { status: 403 }))));
  render(<LoginForm mode="signup" next="/" />);
  fill();
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(SIGNUP_FAILED));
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

// Forgot password (Dec 24): the reset link is an email too, so the same one tap to the inbox.
it("Forgot password? with a Gmail address shows Open Gmail under the note; a work address shows only the note", async () => {
  const { RESET_SENT } = await import("./LoginForm");
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 200 }))));
  render(<LoginForm mode="login" next="/" />);
  const emailBox = screen.getByLabelText("Email") as HTMLInputElement;
  emailBox.checkValidity = () => true;
  fireEvent.change(emailBox, { target: { value: "private.name@gmail.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
  await screen.findByText(RESET_SENT);
  const a = screen.getByRole("link", { name: "Open Gmail" });
  expect(a.getAttribute("href")).toMatch(/^https:\/\/mail\.google\.com\/mail\//);
  expect(a.getAttribute("href")).not.toContain("private.name");
  expect(a.getAttribute("target")).toBe("_blank");
  expect(a.getAttribute("rel")).toBe("noopener noreferrer");
  // the box is edited afterwards: the button is still the one for the address the link went to
  fireEvent.change(emailBox, { target: { value: "other@mycompany.example" } });
  expect(screen.getByRole("link", { name: "Open Gmail" })).toBeTruthy();
  cleanup();

  render(<LoginForm mode="login" next="/" />);
  const box2 = screen.getByLabelText("Email") as HTMLInputElement;
  box2.checkValidity = () => true;
  fireEvent.change(box2, { target: { value: "someone@mycompany.example" } });
  fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
  await screen.findByText(RESET_SENT);
  expect(screen.queryByTestId("open-inbox")).toBeNull();
});

it("Forgot password? with no email typed shows the hint and no inbox button", () => {
  render(<LoginForm mode="login" next="/" />);
  fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
  expect(screen.getByRole("status").textContent).toMatch(/Enter your email above/);
  expect(screen.queryByTestId("open-inbox")).toBeNull();
});

// The 18+ box (Dec 25): left unticked, the box was focused and marked invalid, but the reason was not tied to it or announced.
it("an unticked 18+ box: the reason is announced and belongs to the box; ticking it clears both", () => {
  render(<LoginForm mode="signup" next="/" />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@example.com" } });
  fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "a long password" } });
  const box = screen.getByRole("checkbox");
  expect(box.getAttribute("aria-describedby")).toBeNull();
  fireEvent.submit(box.closest("form") ?? document.querySelector("form")!);
  const why = screen.getByRole("alert");
  expect(why.textContent).toBe("Tick this box to continue.");
  expect(box.getAttribute("aria-invalid")).toBe("true");
  expect(box.getAttribute("aria-describedby")).toBe(why.id);
  expect(why.id).not.toBe("");
  fireEvent.click(box);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(box.getAttribute("aria-describedby")).toBeNull();
});

// Dec 29: "Log in" asked about gmial.com; "Forgot password?" said the link was sent.
it("Forgot password? asks about a slip in the address before it sends anything, once", async () => {
  const sent = vi.fn((..._: unknown[]) => Promise.resolve(new Response("{}", { status: 200 })));
  vi.stubGlobal("fetch", sent);
  const resets = () => sent.mock.calls.filter(([url]) => url === "/api/auth/reset").map(([, i]) => JSON.parse((i as RequestInit).body as string));
  render(<LoginForm mode="login" next="/" />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@gmial.com" } });
  const forgot = () => fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
  forgot();
  fireEvent.click(await screen.findByRole("button", { name: "sam@gmail.com" }));
  expect(resets()).toEqual([]);
  forgot();
  await screen.findByText(RESET_SENT);
  expect(resets()).toEqual([{ email: "sam@gmail.com" }]);
});
