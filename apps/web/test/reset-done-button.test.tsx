// @vitest-environment jsdom
// After a password reset (Dec 24): "Go to Today" is the only way on, and it was a 20 px tall text link. It is a full-height button now.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ResetForm } from "@/components/auth/ResetForm";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });

it("after saving: Go to Today is a button-sized link to the front page", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}"))));
  render(<ResetForm />);
  fireEvent.change(screen.getByLabelText("New password", { selector: "input" }), { target: { value: "a new long password 9" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save new password" })); });
  await waitFor(() => expect(screen.getByRole("heading", { name: "Password changed" })).toBeTruthy());
  const go = screen.getByRole("link", { name: "Go to Today" });
  expect(go.getAttribute("href")).toBe("/");
  expect(go.className).toContain("min-h-11");      // 44 px: the tap size used across the app
  expect(go.className).toContain("bg-accent");
});

it("a failed save keeps the form and says why", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("offline"))));
  render(<ResetForm />);
  fireEvent.change(screen.getByLabelText("New password", { selector: "input" }), { target: { value: "a new long password 9" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save new password" })); });
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Check your connection"));
  expect(screen.queryByRole("link", { name: "Go to Today" })).toBeNull();
});

// Jan 1: the form held a new password and no account, so a phone's password manager saved it with no name, or under another address.
it("the form names the account for a password manager, out of sight, and sends only the password", async () => {
  const fetchMock = vi.fn((_url: string, _init?: RequestInit) => Promise.resolve(new Response("{}")));
  vi.stubGlobal("fetch", fetchMock);
  const { container } = render(<ResetForm email="sam@example.com" />);
  const who = container.querySelector<HTMLInputElement>('input[autocomplete="username"]')!;
  expect(who.value).toBe("sam@example.com");
  expect(who.hidden).toBe(true);
  expect(who.readOnly).toBe(true);
  expect(who.compareDocumentPosition(container.querySelector('input[autocomplete="new-password"]')!) & Node.DOCUMENT_POSITION_FOLLOWING, "before the password, as managers read a form").toBeTruthy();
  expect(screen.queryAllByRole("textbox")).toHaveLength(0);   // nothing new to see or type in (a password box has no textbox role)
  fireEvent.change(screen.getByLabelText("New password", { selector: "input" }), { target: { value: "a new long password 9" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save new password" })); });
  expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({ password: "a new long password 9" });
});

it("no address known: no empty account field for a manager to fill with a guess", () => {
  const { container } = render(<ResetForm />);
  expect(container.querySelector('input[autocomplete="username"]')).toBeNull();
});

// Jan 1: the card replaced the form and the pressed button, and nothing took the focus, so a screen reader said nothing after "Save".
it("after saving: \"Password changed\" takes the focus the button had", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}"))));
  render(<ResetForm />);
  fireEvent.change(screen.getByLabelText("New password", { selector: "input" }), { target: { value: "a new long password 9" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save new password" })); });
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Password changed" })));
});
