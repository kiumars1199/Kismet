// @vitest-environment jsdom
// Contact (Jan 1): on a phone with no mail app, "Email us" did nothing. "Copy address" copies it and says so; when the browser refuses,
// it says how to copy it by hand.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { COPIED, CopyAddress, NOT_COPIED } from "@/components/legal/CopyAddress";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const tap = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy address" })); }); };

it("copies the address and says so", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  render(<CopyAddress email="help@example.com" />);
  expect(screen.getByRole("status").textContent).toBe("");
  await tap();
  expect(writeText).toHaveBeenCalledExactlyOnceWith("help@example.com");
  expect(screen.getByRole("status").textContent).toBe(COPIED);
});

it("a browser that refuses: says how to copy it by hand", async () => {
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: vi.fn(async () => { throw new Error("denied"); }) } });
  render(<CopyAddress email="help@example.com" />);
  await tap();
  expect(screen.getByRole("status").textContent).toBe(NOT_COPIED);
  cleanup();
  vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });   // an old browser, or a page not on https
  render(<CopyAddress email="help@example.com" />);
  await tap();
  expect(screen.getByRole("status").textContent).toBe(NOT_COPIED);
});
