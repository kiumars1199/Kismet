// @vitest-environment jsdom
// After a password reset (Dec 24): "Go to Today" is the only way on, and it was a 20 px tall text link. It is a full-height button now.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ResetForm } from "@/components/auth/ResetForm";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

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
