// @vitest-environment jsdom
// Dec 27: a bet we don't rate (most links someone pastes) has no gap, win-chance tile or score to show. It showed the three tiles all the
// same, a dash in each: "Gap (points) —", "Chance to win —" right under "We say 91%", and a big "—" beside "Price score, out of 100". It
// read as broken. Only a rated bet gets those tiles; a bet we don't rate keeps the price and stake boxes and what the stake brings back.
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildCheck, type CheckResponse } from "@/lib/check/response";
import type { MeResponse } from "@/lib/me";
import type { StoreMarket } from "@/lib/types";

const me: MeResponse = { user: null, tier: "free", status: null, current_period_end: null, cancel_at_period_end: false, demo: false, auth: true, billing: true };
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams("m=1&side=0") }));
vi.mock("@/lib/me", () => ({ useMe: () => me }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));
import { CheckClient, GAP_NONE } from "@/components/check/CheckClient";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const all = (JSON.parse(readFileSync("test/fixtures/markets.json", "utf8")) as { markets: StoreMarket[] }).markets;
/** The server's answer for the first bet in the fixtures that has a price and a chance. `rated`: whether the server found it on today's Best
 *  bets (has_edge, the one switch the page goes by); the fixtures alone hold none that is, so it is set here as the server sets it. */
const answer = (rated: boolean): CheckResponse => {
  for (const m of all) for (const s of m.sides) {
    const c = buildCheck(m, s.side_index, undefined, 10);
    if (c && !c.result.error && c.result.payout !== null && c.result.score !== null && c.result.gap !== null && c.sides[c.side]?.base.buyable !== false) return { ...c, has_edge: rated };
  }
  throw new Error("no bet with a price and a chance in the fixtures");
};
const show = async (c: CheckResponse) => {
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify(
    url === "/api/check" ? c : url.startsWith("/api/check/examples") ? { words: [] } : url.startsWith("/api/check/bigger") ? { bigger: null } : {},
  )))));
  await act(async () => { render(<CheckClient />); });
  await waitFor(() => expect(screen.getByTestId("check-verdict")).toBeTruthy());
};
const there = (id: string) => screen.queryByTestId(id) !== null;

describe("a bet we don't rate", () => {
  it("has no gap, win-chance or score tile, and no dash standing in for one", async () => {
    await show(answer(false));
    expect(screen.getByTestId("check-verdict").textContent).toBe("NOT RATED");
    expect([there("chk-edge"), there("chk-win-chance"), there("chk-score"), there("chk-score-label"), there("chk-score-means"), there("chk-netedge"), there("chk-pick")]).toEqual(Array(7).fill(false));
    const calc = screen.getByRole("region", { name: "Change the numbers" });
    expect(calc.textContent).not.toContain("—");
    expect(calc.textContent).not.toMatch(/Price score|Chance to win|Gap/);
  });
  it("still shows our chance, the price and what it pays, and what the stake brings back", async () => {
    await show(answer(false));
    for (const id of ["chk-chance", "chk-market", "chk-mult"]) expect(screen.getByTestId(id).textContent, id).not.toBe("—");
    expect(screen.getByRole("region", { name: "Change the numbers" }).textContent).toMatch(/A \$10 bet brings back \$[\d,.]+ if it wins\. Any single bet can lose\./);
  });
  it("the price and stake boxes still work: a bigger stake brings back more", async () => {
    await show(answer(false));
    const back = () => Number(/brings back \$([\d,.]+)/.exec(screen.getByRole("region", { name: "Change the numbers" }).textContent!)![1]!.replace(/,/g, ""));
    const ten = back();
    fireEvent.change(screen.getByTestId("check-stake"), { target: { value: "50" } });
    expect(back()).toBeGreaterThan(ten * 4);
  });
  it("with nothing to bring back (the stake box emptied) there is no empty box left behind", async () => {
    await show(answer(false));
    fireEvent.change(screen.getByTestId("check-stake"), { target: { value: "" } });
    const calc = screen.getByRole("region", { name: "Change the numbers" });
    expect(calc.textContent).not.toContain("brings back");
    expect(calc.querySelector(".bg-surface-2")).toBeNull();
  });
});

// "Why this number?" held the score's formula for every bet. A bet we don't rate shows no score, so the formula explained a number that
// wasn't on the page. It is there only with the score; where the chance comes from is there for every bet.
describe("Why this number?", () => {
  it("a bet we don't rate: where the chance comes from, and no score formula", async () => {
    await show(answer(false));
    expect(screen.getByTestId("check-basis").textContent).toMatch(/\S/);
    expect(there("check-formula")).toBe(false);
  });
  it("a rated bet: both, the formula for the score that is on the page", async () => {
    await show(answer(true));
    expect(there("chk-score")).toBe(true);
    expect(screen.getByTestId("check-basis").textContent).toMatch(/\S/);
    expect(screen.getByTestId("check-formula").textContent).toContain("50 + 250");
  });
});

describe("a rated bet", () => {
  it("keeps all three, with numbers in them", async () => {
    await show(answer(true));
    expect(screen.getByTestId("check-verdict").textContent).not.toBe("NOT RATED");
    for (const id of ["chk-edge", "chk-win-chance", "chk-score"]) expect(screen.getByTestId(id).textContent, id).toMatch(/\d/);
    expect(there("chk-pick")).toBe(true);
  });
});

// Dec 27: "Passes our checks at the listed price." stayed on the card whatever was typed in the price box. With a higher price it stood
// right under "Overpriced … Our chance is 14 points below the price", and with the box emptied under "Price must be between 1% and 99%".
describe("\"Passes our checks at the listed price\"", () => {
  it("is there while the box holds the listed price, gone once another price is typed, and back when the listed price is typed again", async () => {
    const c = answer(true);
    await show(c);
    expect(there("chk-pick")).toBe(true);
    const box = screen.getByTestId("check-price") as HTMLInputElement;
    const listed = box.value;
    fireEvent.change(box, { target: { value: "99" } });
    expect(there("chk-pick")).toBe(false);
    fireEvent.change(box, { target: { value: "" } });
    expect(there("chk-pick")).toBe(false);
    fireEvent.change(box, { target: { value: listed } });
    expect(there("chk-pick")).toBe(true);
  });
  it("a different stake does not remove it: the price is still the listed one", async () => {
    await show(answer(true));
    fireEvent.change(screen.getByTestId("check-stake"), { target: { value: "25" } });
    expect(there("chk-pick")).toBe(true);
  });
});

// Dec 27: with the typed price within half a point of our chance the card read "Our chance is 0 points below the price".
describe("the verdict when our chance and the price round to the same point", () => {
  it("says they are less than a point apart, never \"0 points\"", async () => {
    const c = answer(true);
    await show(c);
    const ours = c.sides[c.side]!.base.winProb!;   // answer() only returns a bet that has a chance
    for (const typed of [(ours * 100 + 0.3).toFixed(1), (ours * 100 - 0.3).toFixed(1)]) {
      fireEvent.change(screen.getByTestId("check-price"), { target: { value: typed } });
      const card = screen.getByTestId("check-verdict-line").textContent ?? "";
      expect(card, typed).not.toMatch(/\b0 points?\b/);
      expect(card, typed).toContain(GAP_NONE);
    }
    // a real gap is still said in points
    fireEvent.change(screen.getByTestId("check-price"), { target: { value: String(Math.round(ours * 100) + (ours > 0.5 ? -20 : 20)) } });
    expect(screen.getByTestId("check-verdict-line").textContent).toMatch(/Our chance is \d+ points (above|below) the price\./);
  });
});
