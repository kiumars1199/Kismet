// @vitest-environment jsdom
// Dec 30: "super bowl" on the Parlay page listed 8 of the 18 teams, and nothing said there were more.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ParlaySearch } from "@/app/combos/ParlaySearch";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { SEARCH_PER_GAME, searchParlayBets } from "@/lib/data/parlaySearch";
import type { ParlayBet } from "@/lib/data/parlayBets";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384, champs = ["Buffalo", "Carolina", "Chicago", "Cincinnati", "Denver", "Detroit", "Jacksonville", "Kansas City", "Minnesota", "Seattle"];
const rows = champs.map((n, i) => [`KXSB-27-T${i}`, "Pro Football Champion", n, "sports.nfl", "KXSB", 4 + i, 5 + i, 5 + i, 500, NOW + 40_000_000, NOW + 4_000_000]);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store;
const ks = buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: NOW }, rows } as unknown as KalshiIndexFile), base);
afterEach(cleanup);
const show = (bets: ParlayBet[]) => render(<ParlaySearch isAdded={() => false} onToggle={() => {}} notice={null} search={{ text: "x", setText() {}, clear() {}, q: "x", on: true, res: { q: "x", bets }, retry() {} } as never} />);
const more = () => screen.queryByTestId("parlay-more")?.textContent ?? null;

it("says that only the first bets are listed", () => {
  const bets = searchParlayBets(base, "super bowl", ks);
  expect(bets).toHaveLength(SEARCH_PER_GAME);
  show(bets);
  expect(more()).toBe("These are the first 8. To find another, add its name to your search.");
});
it("a name added finds it, and nothing is said when every bet is listed", () => {
  const bets = searchParlayBets(base, "super bowl buffalo", ks);
  expect(bets.map((b) => b.title)).toEqual(["Pro Football Champion: Buffalo"]);
  show(bets);
  expect(more()).toBeNull();
});
it("a whole sport's list doesn't repeat it under every game", () => {
  const bets = searchParlayBets(base, "super bowl", ks);
  show([...bets, ...bets.map((b) => ({ ...b, game: "other", leg: { ...b.leg, market_id: `${b.leg.market_id}x` } }))]);
  expect(more()).toBeNull();
});
