// @vitest-environment jsdom
// Dec 25: with the sign-in ended, Manage billing said "Sign in to use this." and stayed there.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ManageBilling } from "@/components/auth/AccountActions";
import { SIGNED_OUT_EVENT, saidSignedOut, wentToLogin } from "@/lib/signedOut";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const setup = (status: number, body: unknown) => {
  const assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, pathname: "/account", assign });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: status < 400, status, json: async () => body })));
  return assign;
};

it("Manage billing: Log in and back when the sign-in ended; every other answer as before", async () => {
  const said = vi.fn();
  let assign = setup(401, { error: "Sign in to use this." });
  render(<ManageBilling onError={said} />);
  await act(async () => { fireEvent.click(screen.getByRole("button")); });
  expect(assign).toHaveBeenCalledExactlyOnceWith("/login?next=%2Faccount&ended=1");
  expect(said).not.toHaveBeenCalledWith("Sign in to use this.");
  // on its way to Log in, the button stays "Opening…" (Jan 1), so each answer gets the page afresh
  expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
  cleanup(); render(<ManageBilling onError={said} />);
  assign = setup(502, { error: "Stripe didn't answer." });
  await act(async () => { fireEvent.click(screen.getByRole("button")); });
  expect(assign).not.toHaveBeenCalled();
  expect(said).toHaveBeenLastCalledWith("Stripe didn't answer.");
  expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(false);   // nowhere to go: ready for another try
  assign = setup(200, { url: "https://billing.stripe.com/x" });
  await act(async () => { fireEvent.click(screen.getByRole("button")); });
  expect(assign).toHaveBeenCalledExactlyOnceWith("https://billing.stripe.com/x");
});

it("only a 401 counts as signed out", () => {
  const heard = vi.fn(); window.addEventListener(SIGNED_OUT_EVENT, heard);
  for (const r of [null, undefined, { status: 200 }, { status: 403 }, { status: 500 }]) { expect(saidSignedOut(r)).toBe(false); expect(wentToLogin(r)).toBe(false); }
  expect(heard).not.toHaveBeenCalled();
  expect(saidSignedOut({ status: 401 })).toBe(true);
  expect(heard).toHaveBeenCalledTimes(1);
  window.removeEventListener(SIGNED_OUT_EVENT, heard);
});
