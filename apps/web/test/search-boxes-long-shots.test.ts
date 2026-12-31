// Dec 30, Kalshi's own bets: "lamar jackson" said "No open bets match those words" on My list, Alerts and My bets, and found nothing on Check a bet or in
// the header. His MVP bet was open at 1%; with nobody buying it, Yes is the only side for sale. All five boxes ask kalshiWordHits.
import { expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
const row = (code: string, name: string, bid: number, ask: number) => [`KXNFLMVP-27-${code}`, "MVP Winner?", name, "sports.nfl", "KXNFLMVP", bid, ask, ask, 500, NOW + 40_000_000, NOW + 6_000_000];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [row("BPUR", "Brock Purdy", 65, 66), row("JGIB", "Jahmyr Gibbs", 2, 3), row("LJAC", "Lamar Jackson", 0, 1)] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const ks = buildKalshiHomeStore(ix, { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store);
const found = (q: string) => kalshiWordHits(ks, q).map((h) => h.question);

it("a name typed finds that bet, whatever its chance", () => {
  expect(found("lamar jackson")).toEqual(["NFL MVP: Lamar Jackson to win"]);
  expect(found("nfl mvp")).toContain("NFL MVP: Lamar Jackson to win");
  expect(found("nfl mvp")[0]).toBe("NFL MVP: Brock Purdy to win");
});
it("a chance typed still counts", () => {
  expect(found("mvp over 50%")).toContain("NFL MVP: Brock Purdy to win");
  expect(found("mvp over 50%")).not.toContain("NFL MVP: Lamar Jackson to win");
});
