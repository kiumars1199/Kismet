// @vitest-environment jsdom
// Check a bet (Dec 25): "nothing typed", "no connection" and "no bet at that link" were plain text. A screen reader heard nothing after a
// tap on Check that failed. They are announced now; typing again still clears them.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const params = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(params.value) }));
vi.mock("@/lib/me", () => ({ useMe: () => null }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));

import { CheckClient } from "@/components/check/CheckClient";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); params.value = ""; });

const examples = () => new Response(JSON.stringify({ words: [] }));
const said = () => screen.queryAllByRole("alert").map((n) => n.textContent ?? "").filter(Boolean);

it("Check with nothing typed: the reason is announced, and typing clears it", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(examples())));
  render(<CheckClient />);
  expect(said()).toEqual([]);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check" })); });
  expect(said()).toHaveLength(1);
  expect(screen.getByTestId("check-problem").getAttribute("role")).toBe("alert");
  fireEvent.change(screen.getByLabelText("Bet link or words"), { target: { value: "l" } });
  expect(screen.queryByTestId("check-problem")).toBeNull();
});

it("a search with no connection: the reason is announced", async () => {
  vi.stubGlobal("fetch", vi.fn((url: string) => (url === "/api/check/examples" ? Promise.resolve(examples()) : Promise.reject(new TypeError("offline")))));
  render(<CheckClient />);
  fireEvent.change(screen.getByLabelText("Bet link or words"), { target: { value: "lakers" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check" })); });
  await waitFor(() => expect(screen.getByTestId("check-problem").textContent).not.toBe(""));
  expect(screen.getByTestId("check-problem").getAttribute("role")).toBe("alert");
});

it("a link to a bet that is gone: that answer is announced too", async () => {
  params.value = "m=6640103&side=0";
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(url === "/api/check/examples" ? examples() : new Response(JSON.stringify({ error: "x" }), { status: 404 }))));
  render(<CheckClient />);
  await waitFor(() => expect(screen.getByTestId("check-missing").getAttribute("role")).toBe("alert"));
});
