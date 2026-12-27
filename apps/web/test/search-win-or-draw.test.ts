// Dec 27: "chelsea or draw" and "arsenal double chance" found nothing in any search. Kalshi sells that bet as No on the other team's win.
import { expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
const row = (t: string, title: string, sub: string, ask: number, niche = "sports.nfl", h = 0) => [t, title, sub, niche, t.split("-")[0], ask - 2, ask, ask - 1, 500, NOW + 90_000 + h * 3600, NOW + 20_000 + h * 3600];
const E = "26DEC27DENKC", g = "Denver vs Kansas City", S = "26DEC27ARSCHE", s = "Arsenal vs Chelsea";
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row(`KXNFLGAME-${E}-DEN`, g, "Denver", 42), row(`KXNFLGAME-${E}-KC`, g, "Kansas City", 60),
  row(`KXNFLTOTAL-${E}-47`, `${g}: Total Points`, "Over 46.5 points scored", 52),
  row(`KXEPLGAME-${S}-ARS`, s, "Arsenal", 50, "sports.soccer", 5), row(`KXEPLGAME-${S}-CHE`, s, "Chelsea", 25, "sports.soccer", 5), row(`KXEPLGAME-${S}-TIE`, s, "Tie", 28, "sports.soccer", 5),
] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store;
const ks = buildKalshiHomeStore(ix, base);
const check = (q: string) => kalshiWordHits(ks, q).map((h) => `${h.id.split("-").at(-1)}/${h.side_index}`);


it.each([["chelsea or draw", "ARS"], ["chelsea to win or tie?", "ARS"], ["arsenal double chance", "CHE"], ["arsenal not to lose", "CHE"], ["arsenal won't lose to chelsea", "CHE"], ["chiefs wont lose", "DEN"]])("%s: only No on %s", (q, other) => {
  expect(check(q)).toEqual([`${other}/1`]);
  expect(searchParlayBets(base, q, ks).map((b) => `${b.leg.market_id.split("-").at(-1)}/${b.leg.side_index}`)).toEqual([`${other}/1`]);
  expect(searchKalshi(ix, { q, page: 1, page_size: 25 }, NOW).rows[0]!.ticker).toMatch(new RegExp(`-${other}$`));
});

it("the draw itself, and a team to lose, are as they were", () => {
  expect(check("arsenal draw")).toEqual(["TIE/0"]);
  expect(check("chiefs lose")).toEqual(["DEN/0"]);
});
