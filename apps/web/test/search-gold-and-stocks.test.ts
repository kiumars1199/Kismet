// Jan 2: with no gold bet closing today, "gold price today" listed the Vegas Golden Knights' game and "oil price" the Edmonton Oilers'; "will gold go up", "s&p up today",
// "price of gold" and "stocks" found nothing with gold and S&P bets open.
import { describe, expect, it } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildStore } from "@/lib/data/store";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";

const NOW = Math.floor(Date.now() / 1000);
const row = (ticker: string, title: string, label: string, topic: string, closes: number, starts: number | null = null) => [ticker, title, label, topic, ticker.split("-")[0], 58, 60, 59, 500, NOW + closes, starts === null ? null : NOW + starts];
const rows = [
  row("KXGOLDD-27JAN06-T3506", "Gold price on Jan 6, 2027 at 5:00 PM EST?", "Above $3506", "finance.commodities", 4 * 86_400),
  row("KXWTI-27JAN06-T70", "WTI oil price on Jan 6, 2027?", "Above $70", "finance.commodities", 4 * 86_400),
  row("KXINX-27JAN06-T7000", "S&P 500 close on Jan 6, 2027?", "7,000 or above", "finance.daily-close", 4 * 86_400),
  row("KXTSLA-27JAN06-T400", "Tesla share price on Jan 6, 2027?", "Above $400", "finance.stocks", 4 * 86_400),
  row("KXNHLGAME-27JAN02VGKCHI-VGK", "Vegas Golden Knights vs Chicago", "Vegas Golden Knights", "sports.nhl", 15 * 86_400, 60), row("KXNHLGAME-27JAN02EDMBOS-EDM", "Edmonton Oilers vs Boston", "Edmonton Oilers", "sports.nhl", 15 * 86_400, 60),
  row("KXT20MATCH-27JAN03ACMFOR-ACM", "Acme vs Fortune", "Acme", "sports.cricket", 15 * 86_400, 86_400),
];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as never);
const ks = buildKalshiHomeStore(ix, buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));
const series = (ids: string[]) => [...new Set(ids.map((id) => id.replace(/^.*KX/, "").split("-")[0]!))].sort();
const finds = {
  "All bets": (q: string) => series(searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => r.ticker)),
  "Check a bet": (q: string) => series(kalshiWordHits(ks, q).map((h) => h.id)),
  Today: (q: string) => series(apply(ks, FilterState.parse({ q })).rows.map((r) => r.market.id)),
};

describe.each(Object.entries(finds))("%s", (_, find) => {
  it.each([
    ["price of gold", ["GOLDD"]], ["will gold go up", ["GOLDD"]], ["gold close", ["GOLDD"]], ["oil price", ["WTI"]], ["will the s&p go up", ["INX"]], ["s&p 500 down", ["INX"]],
    ["stocks", ["INX", "TSLA"]], ["stocks up", ["INX", "TSLA"]], ["stock market down", ["INX"]], ["tesla stock", ["TSLA"]], ["t20", ["T20MATCH"]],
  ])("'%s'", (q, want) => { expect(find(q)).toEqual(want); });
  it("'gold today' is never a hockey game", () => { for (const q of ["gold today", "gold price today", "oil tonight"]) expect(find(q).filter((x) => x === "NHLGAME"), q).toEqual([]); });
  it("the teams are still found", () => { expect(find("golden knights today")).toEqual(["NHLGAME"]); expect(find("oilers")).toEqual(["NHLGAME"]); });
});
