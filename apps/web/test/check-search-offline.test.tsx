// @vitest-environment jsdom
// Check a bet (Dec 24): with the connection down, a word search said "Search is unavailable right now" while a pasted link said
// "Couldn't reach Kismet. Check your connection and try again." Both now say the second; a real server fault keeps its own words.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/lib/me", () => ({ useMe: () => null }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));

import { CheckClient, NO_CONNECTION, searchFailedText } from "@/components/check/CheckClient";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const stub = (search: () => Promise<Response>) => vi.stubGlobal("fetch", vi.fn((url: string) => (url === "/api/check/examples" ? Promise.resolve(new Response(JSON.stringify({ words: [] }))) : search())));
async function searchFor(words: string) {
  render(<CheckClient />);
  fireEvent.change(screen.getByLabelText("Bet link or words"), { target: { value: words } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check" })); });
}

it("no connection: the search says to check the connection, like a pasted link does", async () => {
  stub(() => Promise.reject(new TypeError("Failed to fetch")));
  await searchFor("lakers");
  await waitFor(() => expect(screen.getByText(NO_CONNECTION)).toBeTruthy());
  expect(screen.queryByText(/Search is unavailable/)).toBeNull();
});

it("the server answered with a fault: that is ours, and it says to try again", async () => {
  stub(() => Promise.resolve(new Response("oops", { status: 500 })));
  await searchFor("lakers");
  await waitFor(() => expect(screen.getByText("Search is unavailable right now. Try again in a moment.")).toBeTruthy());
});

it("the words", () => {
  expect(NO_CONNECTION).toBe("Couldn't reach Kismet. Check your connection and try again.");
  expect(searchFailedText(new TypeError("Load failed"))).toBe(NO_CONNECTION);   // Safari's wording for the same thing
  expect(searchFailedText(new Error("500"))).toMatch(/^Search is unavailable right now\./);
  expect(searchFailedText(new SyntaxError("bad json"))).toMatch(/^Search is unavailable/);
});
