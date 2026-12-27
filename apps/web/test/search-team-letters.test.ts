// Dec 27: "kc vs den", "gsw" and "lal ml" found nothing in Check a bet and the Parlay search, and "chiefs at broncos" led with a player's touchdown in All bets.
import { expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import type { Store } from "@/lib/data/store";
import { KALSHI_TEAMS, kalshiNicknames } from "@/lib/kalshiTeams";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
const row = (t: string, title: string, sub: string, ask: number, niche = "sports.nfl") => [t, title, sub, niche, t.split("-")[0], ask - 2, ask, ask - 1, 500, NOW + 90_000, NOW + 20_000];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXNFLGAME-26DEC27DENKC-DEN", "Denver vs Kansas City", "Denver", 42), row("KXNFLGAME-26DEC27DENKC-KC", "Denver vs Kansas City", "Kansas City", 60),
  row("KXNFLANYTD-26DEC27DENKC-X", "Denver vs Kansas City: Anytime Touchdown", "Travis Kelce", 40),
  row("KXNBAGAME-26DEC27GSWLAL-GSW", "Golden State vs Los Angeles L", "Golden State", 52, "sports.nba"), row("KXNBAGAME-26DEC27GSWLAL-LAL", "Golden State vs Los Angeles L", "Los Angeles L", 50, "sports.nba"),
] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {}, search: { slug: () => null, cities: [], find: () => new Map(), entities: () => [] } } as unknown as Store;
const ks = buildKalshiHomeStore(ix, base);
const end = (id: string) => id.split("-").at(-1)!;
const check = (q: string) => kalshiWordHits(ks, q).map((h) => `${end(h.id)}/${h.side_index}`);
const parlay = (q: string) => searchParlayBets(base, q, ks).map((b) => `${end(b.leg.market_id)}/${b.leg.side_index}`);
const all = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => end(r.ticker));

it("finds a game by its teams' letters", () => {
  for (const [q, teams] of [["kc vs den", ["DEN", "KC"]], ["kc", ["DEN", "KC"]], ["gsw", ["GSW", "LAL"]], ["GSW @ LAL", ["GSW", "LAL"]]] as const) {
    expect(check(q).slice(0, 2).sort(), q).toEqual(teams.map((t) => `${t}/0`));
    expect(parlay(q).slice(0, 2).sort(), q).toEqual(teams.map((t) => `${t}/0`));
    expect(all(q).slice(0, 2).sort(), q).toEqual([...teams]);
  }
});

it("puts the team named first", () => {
  for (const [q, first] of [["kc ml", "KC"], ["lal ml", "LAL"], ["lal over gsw", "LAL"]] as const) {
    expect(check(q)[0], q).toBe(`${first}/0`);
    expect(parlay(q)[0], q).toBe(`${first}/0`);
    expect(all(q)[0], q).toBe(first);
  }
});

it("reads 'chiefs at broncos' as the game", () => {
  expect(all("chiefs at broncos").slice(0, 2).sort()).toEqual(["DEN", "KC"]);
});

it("leaves out letters that are a word, and names every team as before", () => {
  expect(kalshiNicknames("KXNFLGAME-26DEC27NOWAS-NO")).toEqual(["saints", "commanders", "commies"]);
  expect(kalshiNicknames("KXNFLGAME-26DEC27KCJAC-KC")).toEqual(["chiefs", "kc", "jaguars", "jags", "jax"]);
  for (const [league, teams] of Object.entries(KALSHI_TEAMS)) for (const [code, names] of Object.entries(teams)) expect(kalshiNicknames(`KX${league}WINS-${code}-9`), code).toEqual(expect.arrayContaining(names.split(" ")));
});
