// Dec 31, on the real published list: a well-known name with no bet open was taken for somebody else's a letter or two away.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import type { Store } from "@/lib/data/store";
import { buildSearch, typo } from "@/lib/search/index";
import type { KalshiIndexFile, StoreMarket } from "@/lib/types";

const market = (id: string, question: string) => ({ id, slug: id, question, event: question, sides: [{ outcome: "Yes" }, { outcome: "No" }], tags: [], volume: 1, derived: {}, best: { win_prob: 0.5 } }) as unknown as StoreMarket;
const search = buildSearch([market("huckabee", "Sarah Huckabee Sanders to announce a run"), market("thani", "Al Thani to attend a meeting"), market("hurst", "Ted Hurst to score"), market("mahomes", "Patrick Mahomes to score")], new Map());
const found = (q: string) => [...(search.find(q) ?? new Map()).keys()];

it.each(["salah", "ohtani", "hurts", "Salah"])("%s, with no bet on them, finds nothing", (q) => expect(found(q)).toEqual([]));

it("still puts a slip right, and finds the name when it is there", () => {
  expect(found("mahommes")).toEqual(["mahomes"]);
  expect(found("huckabe")).toEqual(["huckabee"]);
  expect(found("mahomes")).toEqual(["mahomes"]);
  expect(typo("salah")).toBe(0);
});

const NOW = 1_798_366_384;
const row = (t: string, title: string, sub: string, hours: number) => [t, title, sub, "sports.soccer", t.split("-")[0], 48, 50, 49, 500, NOW + hours * 3600 + 9000, NOW + hours * 3600];
it("Parlay: a team to win its league is that bet, not its next match", () => {
  const ks = buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: NOW }, rows: [
    row("KXEPLGAME-26DEC27ARSCHE-ARS", "Arsenal vs Chelsea", "Arsenal", 5), row("KXEPLGAME-26DEC27ARSCHE-CHE", "Arsenal vs Chelsea", "Chelsea", 5),
    row("KXPREMIERLEAGUE-27-ARS", "Premier League title", "Arsenal", 3000),
  ] } as unknown as KalshiIndexFile), { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {}, search: { slug: () => null, cities: [], find: () => new Map(), entities: () => [] } } as unknown as Store);
  const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {}, search: { slug: () => null, cities: [], find: () => new Map(), entities: () => [] } } as unknown as Store;
  expect(searchParlayBets(base, "arsenal to win the premier league", ks)[0]?.leg.market_id).toBe("kalshi:KXPREMIERLEAGUE-27-ARS");
});
