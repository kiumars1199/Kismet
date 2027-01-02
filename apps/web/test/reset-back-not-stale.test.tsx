// @vitest-environment jsdom
// Jan 2: after "Password changed" → Go to Today → Back, the page showed the empty form again, and saving answered "Open the reset link
// from your email again." A form that comes back after the save asks the server for the page as it is now.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const { forgetResetSaved, ResetForm } = await import("@/components/auth/ResetForm");

afterEach(() => { cleanup(); vi.unstubAllGlobals(); forgetResetSaved(); refresh.mockClear(); });

const save = async (answer: Response) => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(answer)));
  render(<ResetForm />);
  fireEvent.change(screen.getByLabelText("New password", { selector: "input" }), { target: { value: "a new long password 9" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save new password" })); });
};

it("the form brought back after a save asks the server once; the one after that does not", async () => {
  await save(new Response("{}"));
  await waitFor(() => expect(screen.getByRole("heading", { name: "Password changed" })).toBeTruthy());
  expect(refresh).not.toHaveBeenCalled();   // a first arrival asks nothing, and the save itself does not either
  cleanup();                                 // on to Today…
  await act(async () => { render(<ResetForm />); });   // …and Back
  expect(refresh).toHaveBeenCalledTimes(1);
  // the answer is in (this test's router answers at once) and the server kept the form, as for a new reset link: the form is usable
  await waitFor(() => expect(screen.getByRole("button", { name: "Save new password" })).toBeTruthy());
  cleanup();
  await act(async () => { render(<ResetForm />); });
  expect(refresh).toHaveBeenCalledTimes(1);   // the mark was spent
});

it("a save that was refused leaves no mark", async () => {
  await save(new Response(JSON.stringify({ error: "Too short." }), { status: 400 }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Too short."));
  cleanup();
  await act(async () => { render(<ResetForm />); });
  expect(refresh).not.toHaveBeenCalled();
});

it("a page opened afresh (a new reset link) finds no mark: its form is never taken away", async () => {
  await save(new Response("{}"));
  cleanup();
  forgetResetSaved();   // what a fresh page load does
  await act(async () => { render(<ResetForm />); });
  expect(refresh).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Save new password" })).toBeTruthy();
});

// Jan 2: two taps in one instant sent the save twice; the second was refused (the link was spent) and could answer last
it("two taps in the same instant send one save", async () => {
  const fetched = vi.fn(() => Promise.resolve(new Response("{}")));
  vi.stubGlobal("fetch", fetched);
  render(<ResetForm />);
  fireEvent.change(screen.getByLabelText("New password", { selector: "input" }), { target: { value: "a new long password 9" } });
  const form = screen.getByRole("button", { name: "Save new password" }).closest("form")!;
  await act(async () => { fireEvent.submit(form); fireEvent.submit(form); });
  await waitFor(() => expect(screen.getByRole("heading", { name: "Password changed" })).toBeTruthy());
  expect(fetched).toHaveBeenCalledTimes(1);
});
