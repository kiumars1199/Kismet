// @vitest-environment jsdom
// Dec 27: Pricing ("See results") and How it works ("See how bets did live") send visitors to Results. With no Polymarket pick graded yet it
// opened on "No pick has settled yet, so there is nothing to compare", then a second empty section, and only then the record that has
// results: Today's Kalshi games. While that is so, the record with results comes first. Once picks are graded the old order is back.
import { readFileSync } from "node:fs";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { KalshiRecordFile } from "@/lib/types";

const games = JSON.parse(readFileSync("test/fixtures/kalshi_record.json", "utf8")) as KalshiRecordFile;
const noGames: KalshiRecordFile = { ...games, meta: { ...games.meta, waiting: 3 }, all: { n: 0, won: null, said: null, ret: null }, recent: [] };
const state: { games: KalshiRecordFile | null; bands: unknown } = { games, bands: null };
vi.mock("@/lib/data/top", () => ({ getResults: async () => ({ ledgerSummary: null }), getKalshiRecord: async () => state.games }));
vi.mock("@/lib/liveBands", () => ({ loadLiveBands: async () => state.bands }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>, useLinkStatus: () => ({ pending: false }) }));
import Page from "@/app/results/page";
afterEach(() => { cleanup(); state.games = games; state.bands = null; });

const graded = { all: { bets: 40, won: 0.6, predicted: 0.58 }, bands: [{ key: "2-5", bets: 40, won: 0.6, predicted: 0.58 }] };
const show = async () => render(await Page()).container;
/** Where each part starts in the page's text, in reading order. */
const order = (root: HTMLElement, ...ids: string[]) => ids.map((id) => {
  const el = root.querySelector(`[data-testid='${id}']`);
  return el ? Array.from(root.querySelectorAll("*")).indexOf(el) : -1;
});

describe("Results, no Polymarket pick graded yet", () => {
  it("the Kalshi games' record, which has results, comes before the empty picks sections", async () => {
    const root = await show();
    const [kalshi, head, caveat, bands] = order(root, "kalshi-record", "polymarket-picks-head", "picks-caveat", "bands");
    expect(kalshi).toBeGreaterThan(-1);
    expect(kalshi).toBeLessThan(head!);
    expect(head).toBeLessThan(caveat!);
    expect(caveat).toBeLessThan(bands!);
    expect(root.querySelectorAll("[data-testid='kalshi-record']")).toHaveLength(1);   // moved, not shown twice
  });
  it("the first thing under the title is a number, not 'nothing to compare'", async () => {
    const root = await show();
    const text = root.textContent!;
    expect(text.indexOf("Today's Kalshi games")).toBeLessThan(text.indexOf("No pick has settled yet"));
    expect(root.querySelector("[data-testid='kr-won']")!.textContent).toMatch(/^\d+%$/);
  });
  it("the picks keep their own heading and their line, so it is clear which record is which", async () => {
    const root = await show();
    const head = root.querySelector("[data-testid='polymarket-picks-head']")!;
    expect(head.querySelector("h2")!.textContent).toBe("Our Polymarket picks");
    expect(head.textContent).toContain("Each one graded when it closed. Nothing removed.");
    expect(root.querySelectorAll("h1")).toHaveLength(1);
    expect(root.querySelector("h1")!.textContent).toBe("Do our picks win?");
    expect(root.querySelector("[data-testid='see-every-pick']")).not.toBeNull();
  });
});

describe("Results, the old order stays where it fits", () => {
  it("picks are graded: the picks come first, the Kalshi games after, with no extra heading", async () => {
    state.bands = graded;
    const root = await show();
    const [won, bands, kalshi, head] = order(root, "picks-won", "bands", "kalshi-record", "polymarket-picks-head");
    expect(won).toBeGreaterThan(-1);
    expect(won).toBeLessThan(bands!);
    expect(bands).toBeLessThan(kalshi!);
    expect(head).toBe(-1);
    expect(root.textContent).toContain("Our Polymarket picks since launch, each graded when it closed. Nothing removed.");
  });
  it("neither record has a result yet: the picks' note first, then the Kalshi games' 'we started on' note", async () => {
    state.games = noGames;
    const root = await show();
    const [caveat, kalshi, head] = order(root, "picks-caveat", "kalshi-record", "polymarket-picks-head");
    expect(caveat).toBeGreaterThan(-1);
    expect(caveat).toBeLessThan(kalshi!);
    expect(head).toBe(-1);
  });
  it("no Kalshi record at all: the page as it was, saying the Kalshi bets are not in this record", async () => {
    state.games = null;
    const root = await show();
    expect(order(root, "kalshi-record", "polymarket-picks-head")).toEqual([-1, -1]);
    expect(root.querySelector("[data-testid='results-scope']")).not.toBeNull();
    expect(root.querySelector("[data-testid='picks-caveat']")).not.toBeNull();
  });
});
