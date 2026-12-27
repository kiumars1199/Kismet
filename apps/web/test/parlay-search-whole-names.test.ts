// Dec 27: "jon jones" led with Chris Jones's sacks, whose game was sooner: "jon" is also the start of "jones".
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
const row = (t: string, title: string, sub: string, topic: string, hours: number) => [t, title, sub, topic, t.split("-")[0], 48, 50, 49, 500, NOW + hours * 3600 + 9000, NOW + hours * 3600];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXNFLSACK-26DEC27DENKC-X", "Denver vs Kansas City: Sacks", "Chris Jones: 1+", "sports.nfl", 5),
  row("KXUFCFIGHT-26DEC28JONASP-JON", "Jones vs Aspinall", "Jon Jones", "sports.ufc", 40), row("KXUFCFIGHT-26DEC28JONASP-ASP", "Jones vs Aspinall", "Tom Aspinall", "sports.ufc", 40),
] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {}, search: { slug: () => null, cities: [], find: () => new Map(), entities: () => [] } } as unknown as Store;
const ks = buildKalshiHomeStore(ix, base);
const first = (q: string) => searchParlayBets(base, q, ks)[0]?.leg.market_id.split(":")[1];

it("puts the bets with the whole name first", () => {
  expect(first("jon jones")).toBe("KXUFCFIGHT-26DEC28JONASP-JON");
  expect(first("chris jones")).toBe("KXNFLSACK-26DEC27DENKC-X");
});

it("keeps the soonest first when the words fit as well", () => {
  expect(first("jones")).toBe("KXNFLSACK-26DEC27DENKC-X");
  expect(first("jon")).toBe("KXUFCFIGHT-26DEC28JONASP-JON");
});
