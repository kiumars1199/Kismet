// @vitest-environment jsdom
// Check a bet shows results while you type (Dec 24), as the parlay checker beside it does: the rows waited for a tap on Check.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/lib/me", () => ({ useMe: () => null }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));
import { CheckClient, FIND, NO_MATCH_TEXT, TYPING_WAIT_MS } from "@/components/check/CheckClient";

const row = (id: string, question: string) => ({ id, question, side_index: 0, outcome: "Polymarket", pays: 1.4 });
let searches: string[] = [];
let answer: (q: string) => { status?: number; markets?: unknown[]; wait?: Promise<void> } = () => ({ markets: [] });
beforeEach(() => {
  vi.useFakeTimers();
  searches = [];
  answer = (q) => ({ markets: [row(q, `${q} to win`)] });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/check/examples") return new Response(JSON.stringify({ words: [] }));
    const q = new URL(url, "http://x").searchParams.get("q") ?? "";
    searches.push(q);
    const a = answer(q);
    if (a.wait) await a.wait;
    return new Response(JSON.stringify(a.status && a.status !== 200 ? { error: "no" } : { markets: a.markets ?? [] }), { status: a.status ?? 200 });
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const type = (v: string) => fireEvent.change(screen.getByLabelText("Bet link or words"), { target: { value: v } });
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const rows = () => screen.queryAllByRole("listitem").map((li) => li.textContent);

describe("Check a bet: results while typing", () => {
  it("words show their rows after a short pause, with no tap on Check", async () => {
    render(<CheckClient />);
    type("lakers");
    await wait(TYPING_WAIT_MS - 10);
    expect(searches).toEqual([]);
    await wait(20);
    expect(searches).toEqual(["lakers"]);
    expect(rows()).toEqual(["lakers to winPolymarket"]);
    expect(screen.queryByText("Looking it up…")).toBeNull();
    // nobody tapped anything: a screen reader is told the rows are there
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("1 bet found. Tap it to check it.");
    expect(status.querySelector(".sr-only")).toBeNull();   // and it is on screen too (Dec 28): it says the rows are what to tap
  });
  it("a word typed at speed asks once, for the whole word", async () => {
    render(<CheckClient />);
    for (const v of ["la", "lak", "lake", "laker", "lakers"]) { type(v); await wait(60); }
    await wait(TYPING_WAIT_MS);
    expect(searches).toEqual(["lakers"]);
  });
  it("an answer to older words never replaces the rows of newer ones", async () => {
    let letGo = () => {};
    answer = (q) => q === "lak" ? { markets: [row("old", "OLD ROW")], wait: new Promise<void>((r) => { letGo = r; }) } : { markets: [row("new", "Lakers to win")] };
    render(<CheckClient />);
    type("lak"); await wait(TYPING_WAIT_MS + 10);
    type("lakers"); await wait(TYPING_WAIT_MS + 10);
    expect(rows()).toEqual(["Lakers to winPolymarket"]);
    await act(async () => { letGo(); await vi.advanceTimersByTimeAsync(50); });
    expect(rows()).toEqual(["Lakers to winPolymarket"]);
  });
  it("typing then Check at once asks once, not twice", async () => {
    render(<CheckClient />);
    type("lakers");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check" })); });
    await wait(TYPING_WAIT_MS * 3);
    expect(searches).toEqual(["lakers"]);
    expect(rows()).toHaveLength(1);
  });
  it("nothing found while typing says nothing; Check says it", async () => {
    answer = () => ({ markets: [] });
    render(<CheckClient />);
    type("zzzz"); await wait(TYPING_WAIT_MS + 10);
    expect(screen.queryByText(/match/i)).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check" })); });
    await wait(10);
    expect(screen.getByText(/match/i)).toBeTruthy();
  });
  it("a refusal or no connection while typing says nothing and shows nothing", async () => {
    answer = () => ({ status: 429 });
    render(<CheckClient />);
    type("lakers"); await wait(TYPING_WAIT_MS + 10);
    expect(rows()).toEqual([]);
    expect(screen.queryByText(/too many|wait|connection/i)).toBeNull();
  });
  it("a link, one letter, signs only or a very long text is not searched while typing", async () => {
    render(<CheckClient />);
    for (const v of ["https://polymarket.com/event/nfl-ind-hou-2026-11-20", "kalshi.com/markets/kxnbagame", "https://example.com/x", "l", "🏀🏀🏀", "a".repeat(121)]) { type(v); await wait(TYPING_WAIT_MS + 10); }
    expect(searches).toEqual([]);
  });
  it("clearing the box, or cutting it to one letter, takes the rows away", async () => {
    render(<CheckClient />);
    type("lakers"); await wait(TYPING_WAIT_MS + 10);
    expect(rows()).toHaveLength(1);
    type("l"); await wait(10);
    expect(rows()).toEqual([]);
    type("lakers"); await wait(TYPING_WAIT_MS + 10);
    expect(rows()).toHaveLength(1);
    type(""); await wait(10);
    expect(rows()).toEqual([]);
  });
  it("Check, then more typing before the answer: the wait ends, Check works again, and the new words are searched", async () => {
    let letGo = () => {};
    answer = (q) => q === "lak" ? { markets: [row("old", "Lak to win")], wait: new Promise<void>((r) => { letGo = r; }) } : { markets: [row("new", "Lakers to win")] };
    render(<CheckClient />);
    type("lak");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check" })); });
    expect(screen.getByRole("status").textContent).toBe("Looking it up…");
    type("lakers"); await wait(TYPING_WAIT_MS + 50);
    expect(searches).toEqual(["lak"]);
    await act(async () => { letGo(); await vi.advanceTimersByTimeAsync(10); });
    await wait(TYPING_WAIT_MS + 50);
    expect(searches).toEqual(["lak", "lakers"]);
    expect(rows()).toEqual(["Lakers to winPolymarket"]);
    expect(screen.queryByText("Looking it up…")).toBeNull();
    expect((screen.getByRole("button", { name: "Check" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

// The searched words live in the address, so Back or a refresh brings the search back (a signed-out tap on a Kalshi row leaves for sign-up).
describe("Check a bet: the search is in the address", () => {
  const at = () => window.location.pathname + window.location.search;
  beforeEach(() => window.history.replaceState(null, "", "/check"));
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("words that found rows are written to the address; clearing the box takes them out", async () => {
    render(<CheckClient />);
    type("lakers"); await wait(TYPING_WAIT_MS + 10);
    expect(at()).toBe(`/check?${FIND}=lakers`);
    type("la lakers"); await wait(TYPING_WAIT_MS + 10);
    expect(at()).toBe(`/check?${FIND}=la+lakers`);
    type(""); await wait(10);
    expect(at()).toBe("/check");
  });
  it("words that found nothing are not kept", async () => {
    answer = () => ({ markets: [] });
    render(<CheckClient />);
    type("zzzz"); await wait(TYPING_WAIT_MS + 10);
    expect(at()).toBe("/check");
  });
  it("Check writes them too", async () => {
    render(<CheckClient />);
    type("lakers");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check" })); });
    await wait(10);
    expect(at()).toBe(`/check?${FIND}=lakers`);
  });
  it("opening the address fills the box and shows the rows, with one request", async () => {
    window.history.replaceState(null, "", `/check?${FIND}=lakers`);
    render(<CheckClient />);
    await wait(TYPING_WAIT_MS + 10);
    expect((screen.getByLabelText("Bet link or words") as HTMLInputElement).value).toBe("lakers");
    expect(rows()).toEqual(["lakers to winPolymarket"]);
    expect(searches).toEqual(["lakers"]);
  });
  it("an address with nothing searchable, or far too long, asks for nothing or is cut to the limit", async () => {
    window.history.replaceState(null, "", `/check?${FIND}=%F0%9F%8F%80`);
    render(<CheckClient />);
    await wait(TYPING_WAIT_MS + 10);
    expect(searches).toEqual([]);
    cleanup();
    window.history.replaceState(null, "", `/check?${FIND}=${"a".repeat(500)}`);
    render(<CheckClient />);
    await wait(TYPING_WAIT_MS + 10);
    expect(searches).toEqual(["a".repeat(120)]);
  });
  it("a page with a bet open keeps its own address", async () => {
    window.history.replaceState(null, "", "/check?m=123&side=0");
    render(<CheckClient />);
    type("lakers"); await wait(TYPING_WAIT_MS + 10);
    expect(at()).toBe("/check?m=123&side=0");
  });
  it("on another page the address is left alone", async () => {
    window.history.replaceState(null, "", "/somewhere");
    render(<CheckClient />);
    type("lakers"); await wait(TYPING_WAIT_MS + 10);
    expect(at()).toBe("/somewhere");
  });
});

// Dec 27: Check pressed before the code started opens /check?find=…; the page answered only as if the words were being typed.
describe("Check a bet: an address opened with something only Check answers", () => {
  beforeEach(() => window.history.replaceState(null, "", "/check"));
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("words that match nothing say so, with one request", async () => {
    answer = () => ({ markets: [] });
    window.history.replaceState(null, "", `/check?${FIND}=zzzz`);
    render(<CheckClient />);
    await wait(TYPING_WAIT_MS + 10);
    expect(screen.getByRole("alert").textContent).toBe(NO_MATCH_TEXT);
    expect(searches).toEqual(["zzzz"]);
  });
  it("one letter, or an emoji, says what to type; nothing is asked for", async () => {
    window.history.replaceState(null, "", `/check?${FIND}=a`);
    render(<CheckClient />);
    await wait(TYPING_WAIT_MS + 10);
    expect(screen.getByRole("alert").textContent).toMatch(/at least 2 letters/);
    expect(searches).toEqual([]);
  });
  it("another site's link gets the note about links, and is not cut short", async () => {
    const link = `https://espn.com/nba/${"x".repeat(200)}`;
    window.history.replaceState(null, "", `/check?${new URLSearchParams({ [FIND]: link })}`);
    render(<CheckClient />);
    await wait(TYPING_WAIT_MS + 10);
    expect(screen.getByRole("alert").textContent).toMatch(/Kalshi and Polymarket links/);
    expect((screen.getByLabelText("Bet link or words") as HTMLInputElement).value).toBe(link);
    expect(searches).toEqual([]);
  });
});
