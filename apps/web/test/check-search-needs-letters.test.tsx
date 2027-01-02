// @vitest-environment jsdom
// Check a bet's word search (Dec 24). The route counted characters, so "🏀🏀🏀" or "!!!" came back with the first four bets of the whole
// list. And a search over 120 characters was refused with "at least 2 letters" while the rows of the search before stayed on screen.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LONG_WORDS, MAX_WORDS, lettersIn, searchable } from "@/lib/check/words";
import { SHORT_WORDS } from "@/lib/check/copy";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/lib/me", () => ({ useMe: () => null }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));
import { CheckClient } from "@/components/check/CheckClient";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("what counts as something to search", () => {
  it("letters and digits in any alphabet; emoji, signs and spaces are none", () => {
    expect(lettersIn("lakers")).toBe(6);
    expect(lettersIn("🏀🏀🏀")).toBe(0);
    expect(lettersIn("!!! ... ???")).toBe(0);
    expect(lettersIn("🏀 a")).toBe(1);
    expect(lettersIn("東京")).toBe(2);
    expect(lettersIn("49ers")).toBe(5);
  });
  it.each(["lakers", "ny", "49", "東京", "🏀 lakers", "o/u"])("%s can be searched", (q) => expect(searchable(q)).toBe(true));
  it.each(["🏀🏀🏀", "!!!", "...", "??", "---", "a", "a!", "🏀 a", "  "])("%s cannot", (q) => expect(searchable(q)).toBe(false));
});

const calls: string[] = [];
const stub = (markets: unknown[]) => vi.stubGlobal("fetch", vi.fn((url: string) => { if (url !== "/api/check/examples") calls.push(url); return Promise.resolve(new Response(JSON.stringify(url === "/api/check/examples" ? { words: [] } : { markets }))); }));
async function check(words: string) {
  fireEvent.change(screen.getByLabelText("Bet link or words"), { target: { value: words } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check" })); });
}

describe("the Check a bet page", () => {
  it("emoji or signs only: says what to type, and asks the server nothing", async () => {
    calls.length = 0; stub([]);
    render(<CheckClient />);
    for (const q of ["🏀🏀🏀", "!!!", "..."]) { await check(q); expect(screen.getByText(SHORT_WORDS)).toBeTruthy(); }
    expect(calls).toEqual([]);
  });
  it("too long: says so in its own words, asks the server nothing, and the rows of the search before are gone", async () => {
    calls.length = 0; stub([{ id: "1", question: "Lakers vs. Celtics", side_index: 0, outcome: "Lakers", pays: 1.4 }]);
    render(<CheckClient />);
    await check("lakers");
    await waitFor(() => expect(screen.getByText("Lakers vs. Celtics")).toBeTruthy());
    expect(calls).toHaveLength(1);
    await check("lakers ".repeat(30));
    expect("lakers ".repeat(30).trim().length).toBeGreaterThan(MAX_WORDS);
    expect(screen.getByText(LONG_WORDS)).toBeTruthy();
    expect(screen.queryByText(SHORT_WORDS)).toBeNull();
    expect(screen.queryByText("Lakers vs. Celtics")).toBeNull();
    expect(calls).toHaveLength(1);
  });
  it("exactly the longest search still goes to the server", async () => {
    calls.length = 0; stub([]);
    render(<CheckClient />);
    await check("a".repeat(MAX_WORDS));
    await waitFor(() => expect(calls).toHaveLength(1));
  });
});
