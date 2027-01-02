// Dec 26: "world cup" and "world series" searched World politics for "cup" and "series"; "mcdavid goals" soccer for McDavid; "europa league"
// League of Legends for Europa. Each found nothing. A word that names a topic is part of a name when no bet on that topic fits the rest.
import { describe, expect, it } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import type { Store } from "@/lib/data/store";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import { parse } from "@/lib/search/parse";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = Date.now() / 1000, CLOSE = NOW + 20 * 86_400;
const row = (ticker: string, title: string, sub: string, topic: string) => [ticker, title, sub, topic, ticker.split("-")[0]!, 50, 52, 51, 100, CLOSE, null];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXMENWORLDCUP-30-BR", "2030 Men's World Cup Champion?", "Brazil", "sports.soccer"),
  row("KXMLB-27-LAD", "World Series", "Los Angeles D", "sports.mlb"),
  row("KXNHLGOALS-1-MCD", "Edmonton at Calgary: Goals", "Connor McDavid: 1+", "sports.nhl"),
  row("KXUEL-27-TOT", "Europa League", "Tottenham", "sports.soccer"),
  row("KXNBAMVP-27-SGA", "NBA MVP", "Shai Gilgeous-Alexander", "sports.nba"),
  row("KXEPLGOAL-1-SAL", "Liverpool at Arsenal: Goals", "Mohamed Salah: 1+", "sports.soccer"),
  row("KXLOLWORLDS-27-T1", "Worlds winner", "T1", "sports.esports.league-of-legends"),
  row("KXGREENLAND-27", "Will the US take Greenland?", "Before 2028", "geopolitics"),
  row("KXFED-27JAN", "Fed decision in January", "Cut 25 bps", "finance.fed"),
] } as unknown as KalshiIndexFile);
const ks = buildKalshiHomeStore(ix, { markets: [], meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store);
const name = (id: string) => id.replace(/^(?:kalshi:)?KX/, "").split("-")[0]!;
const page = (q: string) => apply(ks, FilterState.parse({ q, view: "markets", group_by_event: false, page_size: 20 }));
const main = (q: string) => page(q).rows.map((r) => name(r.market.id)).sort();
const all = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => name(r.ticker)).sort();

describe("a topic's word inside a name", () => {
  it("finds the bets of that name, in both searches", () => {
    for (const [q, want] of [
      ["world cup", ["MENWORLDCUP"]], ["world cup winner", ["MENWORLDCUP"]], ["World Series", ["MLB"]], ["dodgers world series", ["MLB"]], ["mcdavid goals", ["NHLGOALS"]], ["europa league", ["UEL"]],
      ["nba mvp", ["NBAMVP"]], ["nba mvp winner", ["NBAMVP"]],
    ] as [string, string[]][]) {
      expect(main(q), `main: ${q}`).toEqual(want);
      expect(all(q), `All bets: ${q}`).toEqual(want);
    }
  });
  it("still picks the topic when a bet on it fits", () => {
    expect(main("salah goals")).toEqual(["EPLGOAL"]);
    expect(main("league t1")).toEqual(["LOLWORLDS"]);
    expect(main("world")).toEqual(["GREENLAND"]);
    expect(main("fed january")).toEqual(["FED"]);
    expect(page("fed january").search?.chips.map((c) => c.kind)).toEqual(["topic", "text"]);
  });
  it("the chips say what was searched", () => {
    expect(page("mcdavid goals").search?.chips.map((c) => `${c.kind}: ${c.label}`)).toEqual(["text: Mcdavid Goals"]);
    expect(page("nba mvp winner").search?.chips.map((c) => c.kind)).toEqual(["topic", "text"]);
    expect(parse("world cup").chips.map((c) => c.label)).toEqual(["World Cup"]);
  });
  it("keeps saying nothing fits when nothing does", () => {
    for (const q of ["zzyzx goals", "mcdavid spread", "world zzyzx"]) expect(main(q), q).toEqual([]);
  });
});
