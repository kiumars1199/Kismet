// Kalshi names US teams by city, so "lakers" or "chiefs" found no Kalshi bet (Dec 24). Tickers and names below are Kalshi's own.
import { describe, expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { KALSHI_TEAMS, kalshiNicknames } from "@/lib/kalshiTeams";
import { buildSearch } from "@/lib/search/index";
import { parse } from "@/lib/search/parse";
import type { KalshiIndexFile, StoreMarket } from "@/lib/types";

const NOW = 1_798_000_000, CLOSE = NOW + 9e5;
const row = (ticker: string, title: string, sub: string, topic: string): KalshiIndexFile["rows"][number] =>
  [ticker, title, sub, topic, ticker.split("-")[0]!, 50, 52, 51, 100, CLOSE, null];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXNBAGAME-26DEC25DENGSW-GSW", "Denver vs Golden State", "Golden State", "sports.nba"),
  row("KXNBAGAME-26DEC25CHABKN-CHA", "Charlotte vs Brooklyn", "Charlotte", "sports.nba"),
  row("KXNBAGAME-26DEC26CHAMIA-CHA", "Charlotte vs Miami", "Charlotte", "sports.nba"),
  row("KXNBAGAME-26DEC26SASLAL-SAS", "San Antonio vs Los Angeles L", "San Antonio", "sports.nba"),
  row("KXEPLGAME-26DEC26TOTFUL-TOT", "Tottenham vs Fulham", "Tottenham", "sports.soccer.premier-league"),
] } as KalshiIndexFile);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 50 }, NOW).rows.map((r) => r.ticker.split("-")[1]);

describe("team nicknames on Kalshi", () => {
  it("both teams of a game, whatever the length of their codes, and the one team of a season bet", () => {
    expect(kalshiNicknames("KXNBAGAME-26DEC25DENGSW-DEN")).toEqual(["nuggets", "warriors"]);
    expect(kalshiNicknames("KXNFLSPREAD-26DEC27KCLV-KC3")).toEqual(["chiefs", "raiders"]);
    expect(kalshiNicknames("KXNFLGAME-26DEC27JACNE-NE")).toEqual(["jaguars", "jags", "patriots", "pats"]);
    expect(kalshiNicknames("KXMLBGAME-26APR011905NYYBOS-BOS")).toEqual(["yankees", "red", "sox"]);
    expect(kalshiNicknames("KXSB-27-KC")).toEqual(["super", "bowl", "chiefs"]);
  });
  it("same code, other league: the right team", () => {
    expect(kalshiNicknames("KXNFLGAME-26DEC27DENLAC-DEN")).toContain("broncos");
    expect(kalshiNicknames("KXNHLGAME-26DEC27TORDET-TOR")).toEqual(["maple", "leafs", "red", "wings"]);
  });
  it("adds nothing to other bets", () => {
    for (const t of ["KXWNBAGAME-26JUN01NYLLVA-NYL", "KXBTCD-26DEC2217-T95000.99", "KXNBAPTS-26DEC25DENGSW-DENNJOKIC15-30", "KXNBAGAME-26DEC25XXXYYY-XXX", "", null]) expect(kalshiNicknames(t), String(t)).toEqual([]);
  });
  it("the full Kalshi list finds them, and only them", () => {
    expect(find("warriors")).toEqual(["26DEC25DENGSW"]);
    expect(find("lakers")).toEqual(["26DEC26SASLAL"]);
    expect(find("nets")).toEqual(["26DEC25CHABKN"]);   // not Charlotte's Hornets
    expect(find("spurs").sort()).toEqual(["26DEC26SASLAL", "26DEC26TOTFUL"]);
    expect(find("golden state")).toEqual(["26DEC25DENGSW"]);
  });
  it("the main search (Today, Parlay, Check a bet) finds them too", () => {
    const m = (kalshi_ticker: string, event: string) => ({ id: kalshi_ticker, kalshi_ticker, event, question: `${event} Winner?`, category: "sports", market_type: "moneyline", niche: "nba", tags: [], derived: {},
      sides: [{ outcome: "Yes" }, { outcome: "No" }] }) as unknown as StoreMarket;
    const search = buildSearch([m("KXNBAGAME-26DEC25DENGSW-DEN", "Denver vs Golden State"), m("KXNBAGAME-26DEC26SASLAL-SAS", "San Antonio vs Los Angeles L")], new Map());
    const ids = (q: string) => [...search.find(parse(q).text.join(" "))!.keys()].map((id) => id.split("-")[1]);
    expect(ids("nuggets")).toEqual(["26DEC25DENGSW"]);
    expect(ids("la lakers")).toEqual(["26DEC26SASLAL"]);
    expect(ids("spurs")).toEqual(["26DEC26SASLAL"]);
  });
  it("the search box reads every nickname as a name (hurricanes stay weather)", () => {
    const misread = Object.values(KALSHI_TEAMS).flatMap((t) => Object.values(t)).filter((n) => parse(n).text.join(" ") !== n);
    expect(misread).toEqual(["hurricanes canes"]);
  });
});
