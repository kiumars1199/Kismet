// Dec 30, NBA and NFL MVP bets open: "wemby", "sga" and "jsn" found nothing anywhere, though the players' bets were there. Titles as Kalshi writes them.
import { describe, expect, it } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";

const NOW = Math.floor(Date.now() / 1000), tz = "America/New_York";
const nba = ["Victor Wembanyama", "Shai Gilgeous-Alexander", "Giannis Antetokounmpo", "Anthony Edwards", "Anthony Davis", "Kevin Durant", "LeBron James", "Donovan Mitchell", "Tyrese Maxey"];
const nfl = ["Jaxon Smith-Njigba", "Christian McCaffrey", "Amon-Ra St. Brown", "A.J. Brown", "Josh Allen"];
const row = (series: string, title: string, topic: string) => (name: string, i: number) =>
  [`${series}-27-P${i}`, title, name, topic, series, 45, 47, 46, 100 - i, NOW + 40_000_000, NOW + 6_000_000];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  ...nba.map(row("KXNBAMVP", "Pro Basketball MVP Winner", "sports.nba")), ...nfl.map(row("KXNFLMVP", "MVP Winner?", "sports.nfl")),
] } as never);
const ks = buildKalshiHomeStore(ix, buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));

describe("a player's nickname finds that player, and nobody else", () => {
  it.each([
    ["wemby", "Victor Wembanyama"], ["Wemby MVP", "Victor Wembanyama"], ["victor wembanyama", "Victor Wembanyama"], ["wembanyama wemby", "Victor Wembanyama"],
    ["sga", "Shai Gilgeous-Alexander"], ["sga mvp", "Shai Gilgeous-Alexander"], ["greek freak", "Giannis Antetokounmpo"], ["the greek freak", "Giannis Antetokounmpo"],
    ["ant edwards", "Anthony Edwards"], ["kd", "Kevin Durant"], ["lbj mvp", "LeBron James"], ["spida", "Donovan Mitchell"],
    ["jsn", "Jaxon Smith-Njigba"], ["jsn mvp", "Jaxon Smith-Njigba"], ["cmc", "Christian McCaffrey"], ["arsb", "Amon-Ra St. Brown"],
  ])("%s: %s", (q, name) => {
    const all = searchKalshi(ix, { q, page: 1, page_size: 50, tz }, NOW).rows.map((r) => r.subtitle);
    expect(all).toEqual([name]);
    // the parlay search may offer both sides of a bet
    const check = kalshiWordHits(ks, q, { tz }).map((h) => h.question), parlay = searchParlayBets(ks, q, ks).map((b) => JSON.stringify(b));
    for (const found of [check, parlay]) { expect(found.length).toBeGreaterThan(0); for (const f of found) expect(f).toContain(name); }
  });
});
