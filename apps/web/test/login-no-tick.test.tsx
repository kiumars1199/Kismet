// @vitest-environment jsdom
// Logging in with a password stopped on "Tick this box to continue." every time, though the account accepted the 18+ and Terms box when
// it was made and that is stored with it (Dec 25). Password log-in no longer asks again. Everything that can make a NEW account still
// does: Sign up, Google, the email link. And when the server says this account never accepted, the tick is needed here too.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/login", useSearchParams: () => new URLSearchParams() }));
const { LoginForm } = await import("@/components/auth/LoginForm");

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

type Sent = { url: string; body: Record<string, unknown> };
const net = () => {
  const sent: Sent[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST" && /\/api\/auth\//.test(url)) sent.push({ url, body: JSON.parse(String(init.body)) });
    return { ok: true, status: 200, json: async () => ({}), body: { cancel: async () => undefined } };
  }));
  vi.stubGlobal("location", { ...window.location, assign: vi.fn() });
  return sent;
};
const fill = (password = true) => {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@example.com" } });
  if (password) fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "a long password 1" } });
};
const submit = async (name: string) => { await act(async () => { fireEvent.submit(screen.getByRole("button", { name }).closest("form")!); }); };
const box = () => screen.getByRole("checkbox") as HTMLInputElement;
const tickLine = () => screen.queryByText("Tick this box to continue.");

describe("Log in with a password", () => {
  it("goes through without the tick, and says the box was not ticked", async () => {
    const sent = net();
    await act(async () => { render(<LoginForm mode="login" next="/" />); });
    fill();
    await submit("Log in");
    expect(tickLine()).toBeNull();
    expect(sent).toEqual([{ url: "/api/auth/password", body: { action: "signin", email: "sam@example.com", password: "a long password 1", accept: false, next: "/" } }]);
    expect(box().required).toBe(false);
  });
  it("a ticked box is still sent as ticked", async () => {
    const sent = net();
    await act(async () => { render(<LoginForm mode="login" next="/" />); });
    fill();
    fireEvent.click(box());
    await submit("Log in");
    expect(sent[0]!.body.accept).toBe(true);
  });
  it("sent back by the server (this account never accepted): the tick is needed", async () => {
    const sent = net();
    await act(async () => { render(<LoginForm mode="login" next="/" termsAsked error="Tick the box to confirm you're 18 or older and agree to the Terms." />); });
    fill();
    await submit("Log in");
    expect(tickLine()).not.toBeNull();
    expect(sent).toEqual([]);
    expect(box().required).toBe(true);
    fireEvent.click(box());
    await submit("Log in");
    expect(sent[0]!.body.accept).toBe(true);
  });
});

describe("what can make a new account still needs the tick", () => {
  it("Sign up with a password", async () => {
    const sent = net();
    await act(async () => { render(<LoginForm mode="signup" next="/" />); });
    fill();
    await submit("Create account");
    expect(tickLine()).not.toBeNull();
    expect(sent).toEqual([]);
    expect(box().required).toBe(true);
  });
  for (const mode of ["login", "signup"] as const) {
    it(`the email link on ${mode}`, async () => {
      const sent = net();
      await act(async () => { render(<LoginForm mode={mode} next="/" />); });
      fireEvent.click(screen.getByRole("tab", { name: "Email link" }));
      fill(false);
      await submit("Email me a sign-in link");
      expect(tickLine()).not.toBeNull();
      expect(sent).toEqual([]);
      expect(box().required).toBe(true);
    });
  }
});
