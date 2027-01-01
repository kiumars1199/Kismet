// @vitest-environment jsdom
// Sign-up (Dec 24): an address with a slip in it (gmial.com) was sent as typed, and the confirmation went nowhere. The form now asks once.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
import { LoginForm, TYPO_KEEP, TYPO_READ_MS } from "@/components/auth/LoginForm";
/** Long enough for the question to have been read: a press sooner than that is the tail of a double tap (below). */
const read = () => new Promise((r) => setTimeout(r, TYPO_READ_MS + 30));
import { EMAIL_NO_ENDING } from "@/lib/auth/email-typo";

let sent: { url: string; body: { email?: string } }[];
beforeEach(() => {
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { sent.push({ url, body: JSON.parse(String(init?.body ?? "{}")) }); return new Response(JSON.stringify({ ok: true })); }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function fill(email: string) {
  render(<LoginForm next="/" mode="signup" />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Password", { selector: "input" }), { target: { value: "a long password 1" } });
  fireEvent.click(screen.getByRole("checkbox"));
}
const press = () => fireEvent.click(screen.getByRole("button", { name: "Create account" }));

it("a slip in the address: nothing is sent, the fix is offered, and tapping it corrects the field", async () => {
  fill("sam@gmial.com");
  press();
  const fix = await screen.findByTestId("email-typo-fix");
  expect(fix.textContent).toBe("sam@gmail.com");
  expect(screen.getByTestId("email-typo").textContent).toContain(TYPO_KEEP);
  expect(sent).toEqual([]);
  fireEvent.click(fix);
  expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("sam@gmail.com");
  expect(screen.queryByTestId("email-typo")).toBeNull();
  press();
  await waitFor(() => expect(sent.length).toBe(1));
  expect(sent[0].body.email).toBe("sam@gmail.com");
});

it("the address really is unusual: pressing the button again sends it as typed, and it is not asked twice", async () => {
  fill("sam@gmial.com");
  press();
  await screen.findByTestId("email-typo");
  await read();
  press();
  await waitFor(() => expect(sent.length).toBe(1));
  expect(sent[0].url).toBe("/api/auth/password");
  expect(sent[0].body.email).toBe("sam@gmial.com");
});

it("an ordinary address is sent on the first press, with no question", async () => {
  fill("sam@gmail.com");
  press();
  await waitFor(() => expect(sent.length).toBe(1));
  expect(screen.queryByTestId("email-typo")).toBeNull();
});

it("typing in the field takes the question away", async () => {
  fill("sam@gmial.com");
  press();
  await screen.findByTestId("email-typo");
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@gmail.com" } });
  expect(screen.queryByTestId("email-typo")).toBeNull();
});

// Dec 27: an address with no ending. The server's one line ("Enter a valid email and password.") did not say which of the two to fix.
it("a big provider typed without its ending: .com is offered, and tapping it corrects the field", async () => {
  fill("sam@gmail");
  press();
  expect((await screen.findByTestId("email-typo-fix")).textContent).toBe("sam@gmail.com");
  expect(sent).toEqual([]);
  fireEvent.click(screen.getByTestId("email-typo-fix"));
  expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("sam@gmail.com");
});

it("any other address without an ending: the page says the email is missing its ending, and nothing is sent", async () => {
  fill("sam@mycompany");
  press();
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(EMAIL_NO_ENDING));
  expect(sent).toEqual([]);
  // fixed: it goes through
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@mycompany.com" } });
  press();
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]!.body.email).toBe("sam@mycompany.com");
});

it("the offered .com turned down: still not sent, and the page says why", async () => {
  fill("sam@gmail");
  press();
  await screen.findByTestId("email-typo-fix");
  await read();
  press();   // kept as typed
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(EMAIL_NO_ENDING));
  expect(sent).toEqual([]);
});

// Jan 1: the second tap of a double tap counted as "send what I typed", a fifth of a second after the question appeared
it("a double tap on the button does not send the mistyped address: the question stays, and a later press answers it", async () => {
  fill("sam@gmial.com");
  press(); press();
  await screen.findByTestId("email-typo-fix");
  press();
  await new Promise((r) => setTimeout(r, 60));
  expect(sent).toEqual([]);
  expect(screen.getByTestId("email-typo")).toBeTruthy();
  await read();
  press();
  await waitFor(() => expect(sent.length).toBe(1));
  expect(sent[0].body.email).toBe("sam@gmial.com");
});
