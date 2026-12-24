// @vitest-environment jsdom
// Results: how Today's Kalshi games did (Dec 24). The file is the engine's own (pipeline/kalshi_record.py summary()).
import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { KalshiRecord } from "@/components/results/KalshiRecord";
import type { KalshiRecordFile } from "@/lib/types";

const file = JSON.parse(readFileSync("test/fixtures/kalshi_record.json", "utf8")) as KalshiRecordFile;
const none = { n: 0, won: null, said: null, ret: null };
const empty = (over: Partial<KalshiRecordFile["meta"]> = {}): KalshiRecordFile => ({ meta: { updated_at: 1798100000, since: 1798078891, waiting: 1, no_result: 0, ...over }, all: none, bands: file.bands.map((b) => ({ ...b, ...none })), recent: [] });
afterEach(cleanup);

describe("KalshiRecord", () => {
  it("shows what the price said beside what happened, the money after the fee, and that few games prove little", () => {
    render(<KalshiRecord file={file} />);
    expect(screen.getByTestId("kr-won").textContent).toBe(`${Math.round(file.all.won! * 100)}%`);
    expect(screen.getByTestId("kr-said").textContent).toBe(`${Math.round(file.all.said! * 100)}%`);
    expect(screen.getByTestId("kr-money").textContent).toMatch(/^Too few games to judge yet: .*Money: .*after Kalshi's fee\.$/);
    expect(screen.getAllByTestId("kr-game")).toHaveLength(12);
    expect(document.body.textContent).toContain("1 game never got a result from Kalshi and is not counted.");
    expect(file.bands.reduce((a, b) => a + b.n, 0)).toBe(file.all.n);   // every graded game is in one band
    expect(document.body.textContent).not.toMatch(/¢|\bpick|edge|NaN|null|undefined/i);
  });
  it("before the first result: when it started and how many games are written down, no numbers made up", () => {
    render(<KalshiRecord file={empty()} />);
    expect(screen.getByTestId("kr-waiting").textContent).toBe("We started on Dec 24, 2026. 1 game is written down. The first results show here once Kalshi settles them.");
    expect(screen.queryByTestId("kr-won")).toBeNull();
  });
  it("nothing written down yet: nothing shown (the page says the Kalshi bets aren't in the record)", () => {
    const { container } = render(<KalshiRecord file={empty({ since: null, waiting: 0 })} />);
    expect(container.innerHTML).toBe("");
  });
});
