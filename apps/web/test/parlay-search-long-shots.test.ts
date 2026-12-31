// Dec 30, Kalshi's own bets: "lamar jackson" on the Parlay page said "No open games match", and the bet was open at 1%. Nobody bought it, so Yes was the
// only side for sale, and a search with no chance typed left out a bet whose likelier side was under 40%.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
const row = (code: string, name: string, bid: number, ask: number) => [`KXNFLMVP-27-${code}`, "MVP Winner?", name, "sports.nfl", "KXNFLMVP", bid, ask, ask, 500, NOW + 40_000_000, NOW + 6_000_000];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [row("BPUR", "Brock Purdy", 65, 66), row("JGIB", "Jahmyr Gibbs", 2, 3), row("LJAC", "Lamar Jackson", 0, 1)] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store;
const found = (q: string) => searchParlayBets(base, q, buildKalshiHomeStore(ix, base)).map((b) => b.title);

it("a name typed finds that bet, whatever its chance", () => {
  expect(found("lamar jackson")).toEqual(["NFL MVP: Lamar Jackson to win"]);
  expect(found("nfl mvp")).toEqual(["NFL MVP: Brock Purdy to win", "NFL MVP: Jahmyr Gibbs to win", "NFL MVP: Lamar Jackson to win"]);
});
it("a chance typed still counts", () => {
  expect(found("mvp over 50%")).toEqual(["NFL MVP: Brock Purdy to win"]);
  expect(found("mvp under 2%")).toEqual(["NFL MVP: Lamar Jackson to win"]);
});
