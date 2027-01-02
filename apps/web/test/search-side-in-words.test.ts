// Dec 28: "bengals won't cover" offered the Bengals to cover, "colts upset" and "against the bengals" the Bengals to win: each the opposite of what was
// typed. "colts plus 7", "bengals minus 7", "curry less than 30" and "indy" found nothing.
import { describe, expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";
import { plainLines } from "@/lib/search/typed";

const NOW = Date.parse("2026-12-26T14:00:00Z") / 1000, T = "Cincinnati vs Indianapolis", S = "Arsenal vs Chelsea", L = "Golden State at Los Angeles L", G = "26DEC26CININD", A = "26DEC27ARSCFC", H = "26DEC26GSWLAL";
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (ticker: string, title: string, label: string, topic: string, ask: number) => [ticker, title, label, topic, ticker.split("-")[0], ask - 2, ask, ask, 50, NOW + 5 * 86_400, NOW + 8 * 3600];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row(`KXNFLGAME-${G}-CIN`, T, "Cincinnati", "sports.nfl", 80), row(`KXNFLGAME-${G}-IND`, T, "Indianapolis", "sports.nfl", 21),
  ...[3, 7].map((x) => row(`KXNFLSPREAD-${G}-CIN${x}`, `${T}: Spread`, `Cincinnati wins by over ${x}.5 points`, "sports.nfl", 70 - 3 * x)),
  row(`KXNFLSPREAD-${G}-IND3`, `${T}: Spread`, "Indianapolis wins by over 3.5 points", "sports.nfl", 15),
  row(`KXEPLGAME-${A}-ARS`, S, "Arsenal", "sports.soccer.premier-league", 55), row(`KXEPLGAME-${A}-CFC`, S, "Chelsea", "sports.soccer.premier-league", 22), row(`KXEPLGAME-${A}-TIE`, S, "Tie", "sports.soccer.premier-league", 25),
  row(`KXNBAPTS-${H}-SC30`, `${L}: Points`, "Stephen Curry: 30+", "sports.nba", 38),
] } as never);
const base = buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never);
const ks = buildKalshiHomeStore(ix, base);
const id = (ticker: string, side: number) => `${ticker.split("-").at(-1)}/${side}`;
const check = (q: string) => kalshiWordHits(ks, q).map((h) => id(h.id, h.side_index)), parlay = (q: string) => searchParlayBets(base, q, ks).map((b) => id(b.leg.market_id, b.leg.side_index));
const all = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => r.ticker.split("-").at(-1));

describe.each([["Check a bet", check], ["the parlay builder", parlay]] as const)("%s", (_, find) => {
  it.each([
    ["colts upset", "IND/0"], ["bet on colts", "IND/0"], ["take the colts", "IND/0"], ["colts yes", "IND/0"], ["indy ml", "IND/0"],
    ["colts plus 7", "CIN7/1"], ["colts to cover +7.5", "CIN7/1"], ["bengals minus 7", "CIN7/0"], ["curry less than 30", "SC30/1"], ["curry more than 29 points", "SC30/0"],
  ])("%s: %s first", (q, first) => expect(find(q)[0]).toBe(first));
  it.each([["against the bengals", "CIN/1"], ["bet against bengals", "CIN/1"], ["fade bengals", "CIN/1"], ["bengals no", "CIN/1"], ["against chelsea", "CFC/1"]])("%s: only No on that team", (q, only) => expect(find(q)).toEqual([only]));
  it("won't cover: No on that team's own spreads, and nothing on the other side", () => {
    for (const q of ["bengals won't cover", "bengals wont cover the spread", "bengals don’t cover", "bengals won't cover -7"]) expect(find(q).sort(), q).toEqual(["CIN3/1", "CIN7/1"]);
    expect(find("bengals cover")[0]).toMatch(/^CIN\d\/0$/);
  });
});

it("All bets leads with the same bet", () => {
  for (const [q, first] of [["colts upset", "IND"], ["bet on colts", "IND"], ["against the bengals", "CIN"], ["colts plus 7", "CIN7"], ["curry less than 30", "SC30"]] as const) expect(all(q)[0], q).toBe(first);
  expect(all("colts don't cover")).toEqual(["IND3"]);
});

it("only a line is rewritten", () => {
  for (const [q, is] of [["colts plus 7", "colts +7"], ["colts minus 110", "colts -110"], ["curry fewer than 30 points", "curry under 30 points"], ["bengals by more than 7", "bengals -7.5"]]) expect(plainLines(q!)).toBe(is);
  for (const q of ["closes in less than 2 hours", "pays more than 2x", "disney plus", "more than 25 bps", "chiefs plus lakers"]) expect(plainLines(q)).toBe(q);
  for (const q of ["colts plus 7", "curry less than 30"]) expect(plainLines(plainLines(q))).toBe(plainLines(q));
});
