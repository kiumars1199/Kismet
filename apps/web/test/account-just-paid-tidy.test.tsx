// @vitest-environment jsdom
// Account (independent read, Jan 1): the billing button went back to its name before Stripe's page showed; a Free account's delete dialog
// spoke of cancelling a subscription it does not have.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }), usePathname: () => "/account" }));
import { DeleteAccount, ManageBilling } from "@/components/auth/AccountActions";

const assign = vi.fn();
beforeEach(() => {
  // jsdom has no <dialog> methods
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  assign.mockClear();
  Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, assign, pathname: "/account", search: "", origin: "http://localhost", href: "http://localhost/account" } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const answer = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })));

it("Manage billing keeps saying Opening… once the browser is on its way to Stripe, and a second tap does nothing", async () => {
  answer(200, { url: "https://billing.stripe.com/p/session/test" });
  render(<ManageBilling onError={() => {}} />);
  const button = () => screen.getByTestId("manage-billing") as HTMLButtonElement;
  await act(async () => { fireEvent.click(button()); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(assign).toHaveBeenCalledTimes(1);
  expect(button().textContent).toBe("Opening…");
  expect(button().disabled).toBe(true);
  // Back from Stripe, the page returned as it was left: the button works again
  await act(async () => { const e = new Event("pageshow") as Event & { persisted?: boolean }; Object.defineProperty(e, "persisted", { value: true }); window.dispatchEvent(e); });
  expect(button().textContent).toBe("Manage billing or cancel");
  expect(button().disabled).toBe(false);
});

it("Manage billing is ready again when the page comes back into view without having been left (a sheet over a home-screen app)", async () => {
  answer(200, { url: "https://billing.stripe.com/p/session/test" });
  render(<ManageBilling onError={() => {}} />);
  const button = () => screen.getByTestId("manage-billing") as HTMLButtonElement;
  await act(async () => { fireEvent.click(button()); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(button().disabled).toBe(true);
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });   // jsdom: visibilityState is "visible"
  expect(button().disabled).toBe(false);
});

it("Manage billing: when Stripe's page can't be opened it says so and the button is ready again", async () => {
  answer(500, { error: "Billing is unavailable right now." });
  const onError = vi.fn();
  render(<ManageBilling onError={onError} />);
  await act(async () => { fireEvent.click(screen.getByTestId("manage-billing")); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(assign).not.toHaveBeenCalled();
  expect(onError).toHaveBeenLastCalledWith("Billing is unavailable right now.");
  expect((screen.getByTestId("manage-billing") as HTMLButtonElement).disabled).toBe(false);
});

it("Delete account: only an account with a subscription is told it will be cancelled", () => {
  render(<DeleteAccount email="free@example.com" subscribed={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Delete account…" }));
  expect(document.body.textContent).toContain("This permanently deletes your account: your saved views, My list, My bets,");
  expect(document.body.textContent).not.toMatch(/subscription/);
  cleanup();
  render(<DeleteAccount email="paid@example.com" subscribed />);
  fireEvent.click(screen.getByRole("button", { name: "Delete account…" }));
  expect(document.body.textContent).toContain("This cancels your subscription now (no further charges) and permanently deletes your saved views");
});
