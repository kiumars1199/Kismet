// Dec 27: in Check a bet "arsenal chelsea underdog" offered Arsenal, the favorite; "nfl underdogs" went on with players' yards; "long shots" and "+150"
// found nothing.
import { expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
const row = (t: string, title: string, sub: string, ask: number, niche = "sports.nfl", h = 0) => [t, title, sub, niche, t.split("-")[0], ask - 2, ask, ask - 1, 500, NOW + 90_000 + h * 3600, NOW + 20_000 + h * 3600];
const E = "26DEC27DENKC", g = "Denver vs Kansas City", S = "26DEC27ARSCHE", s = "Arsenal vs Chelsea";
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row(`KXNFLGAME-${E}-DEN`, g, "Denver", 42), row(`KXNFLGAME-${E}-KC`, g, "Kansas City", 60),
  row(`KXNFLTOTAL-${E}-47`, `${g}: Total Points`, "Over 46.5 points scored", 52),
  // more props than the 200 bets a search reads, in the game that closes first
  ...Array.from({ length: 230 }, (_, n) => row(`KXNFLPASSYDS-${E}-KCPMAHOMES15-${n + 100}`, `${g}: Passing Yards`, `Patrick Mahomes: ${n + 100}+`, 42)),
  row(`KXEPLGAME-${S}-ARS`, s, "Arsenal", 50, "sports.soccer", 5), row(`KXEPLGAME-${S}-CHE`, s, "Chelsea", 25, "sports.soccer", 5), row(`KXEPLGAME-${S}-TIE`, s, "Tie", 28, "sports.soccer", 5),
] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store;
const ks = buildKalshiHomeStore(ix, base);
const check = (q: string) => kalshiWordHits(ks, q).map((h) => `${h.id.split("-").at(-1)}/${h.side_index}`);

it("favorites and underdogs are teams to win and nothing else", () => {
  expect(check("arsenal chelsea underdog")).toEqual(["CHE/0"]);
  expect(check("underdogs").sort()).toEqual(["CHE/0", "DEN/0"]);
  expect(check("favorites").sort()).toEqual(["ARS/0", "KC/0"]);
});

it("long shots and sportsbook odds find the less likely side", () => {
  expect(check("arsenal long shots").sort()).toEqual(["CHE/0", "TIE/0"]);
  expect(check("nfl +130")[0]).toBe("DEN/0");
  expect(check("chiefs +150")).not.toContain("DEN/0");   // never the other team at the odds typed
});

it("a search without either is as it was", () => {
  expect(check("arsenal")[0]).toBe("ARS/0");
});
