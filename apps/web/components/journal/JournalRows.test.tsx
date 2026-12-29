// @vitest-environment jsdom
// Audit, Dec 12: a My bets row prints the chance and payout the way the bet's own card does: a Kalshi price exactly as Kalshi quotes
// it (63.7%, not 64%), never "100%" / "0%" for a price strictly between, and what it brings back in dollars and cents ($208.30, not $208).
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { JournalEntry } from "@/lib/repo/types";
import { kalshiFee } from "@/lib/kalshiHome";

const row = (id: string, o: Partial<JournalEntry>): JournalEntry => ({
  id, market_id: `kalshi:KX-${id}`, side_index: 0, outcome: "Yes", question: "Q?", category: "sports", niche: "nba",
  price: 0.5, shares: 10, fee: 0, placed_at: "2026-11-16T03:30:00.000Z",
  model_win_prob: null, model_edge: null, closing_price: null, result: null, settled_at: null,
  pnl_usd: null, tags: [], note: null, ...o,
});
const rows = [
  row("a", { question: "Rockets at Jazz", outcome: "Houston", price: 0.637, fee: kalshiFee(0.637), shares: 15.31 }),
  row("b", { question: "Bitcoin above 120k", outcome: "Above 120000", price: 0.045, fee: kalshiFee(0.045), shares: 208.3 }),
  row("c", { market_id: "m9", question: "Will it rain?", outcome: "Yes", price: 0.6, fee: 0.01, shares: 10, model_win_prob: 0.997 }),
  row("d", { market_id: "m10", question: "Lakers to beat Celtics", outcome: null }),   // from a file that doesn't name the side
  row("e", { market_id: "m11", question: "Will it snow?", outcome: "Yes", price: 0.12, fee: 0, shares: 1254.17, result: "won", pnl_usd: 1103.67, settled_at: "2026-11-17T03:30:00.000Z" }),
  row("f", { market_id: "m12", question: "Will it hail?", outcome: "Yes", price: 0.5, fee: 0, shares: 20, result: "won" }),   // imported without its profit
  row("g", { market_id: "m13", question: "Will it be windy?", outcome: "Yes", price: 0.5, fee: 0, shares: 20, result: "lost" }),
];
vi.mock("@/lib/repo/hooks", () => ({ useStoreState: () => "ready", useCollection: () => rows, useProfile: () => ({ numbers_mode: "simple", odds_format: "percent" }) }));
vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const { JournalView } = await import("./JournalView");

describe("My bets rows: the card's numbers", () => {
  it("Kalshi tenths, never 100%, payout in cents", () => {
    render(<JournalView />);
    const text = [...document.querySelectorAll("[data-testid=my-bet]")].map((li) => li.textContent ?? "");
    const a = text.find((t) => t.includes("Houston"))!, b = text.find((t) => t.includes("120000"))!, c = text.find((t) => t.includes("rain"))!;
    expect(a).toContain("63.7% chance · pays 1.53x");
    expect(b).toContain("4.5% chance · pays 20.83x");
    expect(b).toContain("→ $208.30");
    expect(c).toContain(">99% chance");
    // the stake, what it brought back and the profit add up on every card, from $100 and $1,000 too
    expect(text.find((t) => t.includes("snow"))).toContain("$150.50 → $1,254.17+$1,103.67");
    // a file may leave the profit out (Dec 29): the card works it out, as the total above it does
    expect(text.find((t) => t.includes("hail"))).toContain("$10 → $20.00+$10.00");
    expect(text.find((t) => t.includes("windy"))).toContain("$10 → $20.00−$10.00");
    expect(text.find((t) => t.includes("Lakers"))).toMatch(/^Lakers to beat Celtics(?!:)/);
    expect(text.join(" ")).not.toContain("Side 1");
    expect(text.join(" ")).not.toMatch(/(^|[^\d.])(100|64|5)% chance/);
  }, 30_000);
});
