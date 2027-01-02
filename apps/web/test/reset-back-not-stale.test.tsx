// @vitest-environment jsdom
// Jan 2: after "Password changed" → Go to Today → Back, the page showed the empty form again, and saving answered "Open the reset link
// from your email again." A form that comes back after the save asks the server for the page as it is now.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const { RESET_SAVED_KEY, ResetForm } = await import("@/components/auth/ResetForm");

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); refresh.mockClear(); });

it("saving marks this tab", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}"))));
  render(<ResetForm />);
  expect(refresh).not.toHaveBeenCalled();   // a first arrival asks nothing
  fireEvent.change(screen.getByLabelText("New password", { selector: "input" }), { target: { value: "a new long password 9" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save new password" })); });
  await waitFor(() => expect(screen.getByRole("heading", { name: "Password changed" })).toBeTruthy());
  expect(sessionStorage.getItem(RESET_SAVED_KEY)).toBe("1");
});

it("a save that was refused does not", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: "Too short." }), { status: 400 }))));
  render(<ResetForm />);
  fireEvent.change(screen.getByLabelText("New password", { selector: "input" }), { target: { value: "a new long password 9" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save new password" })); });
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Too short."));
  expect(sessionStorage.getItem(RESET_SAVED_KEY)).toBeNull();
});

it("the form brought back after a save asks the server once, and the mark is spent", async () => {
  sessionStorage.setItem(RESET_SAVED_KEY, "1");
  await act(async () => { render(<ResetForm />); });
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem(RESET_SAVED_KEY)).toBeNull();
  // the answer is in (this test's router answers at once) and the server kept the form, as for a new reset link: the form is usable
  await waitFor(() => expect(screen.getByRole("button", { name: "Save new password" })).toBeTruthy());
});
