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
    expect(kalshiNicknames("KXNBAGAME-26DEC25DENGSW-DEN")).toEqual(["nuggets", "nugs", "warriors", "dubs", "gsw"]);
    expect(kalshiNicknames("KXNFLSPREAD-26DEC27KCLV-KC3")).toEqual(["chiefs", "kc", "raiders", "lv"]);
    expect(kalshiNicknames("KXNFLGAME-26DEC27JACNE-NE")).toEqual(["jaguars", "jags", "jax", "patriots", "pats"]);
    expect(kalshiNicknames("KXMLBGAME-26APR011905NYYBOS-BOS")).toEqual(["yankees", "yanks", "nyy", "red", "sox"]);
    expect(kalshiNicknames("KXSB-27-KC")).toEqual(["super", "bowl", "chiefs", "kc"]);
  });
  it("a player's bet, a half and a season's wins have their teams too", () => {
    expect(kalshiNicknames("KXNBAPTS-26DEC25DENGSW-DENNJOKIC15-30")).toEqual(["nuggets", "nugs", "warriors", "dubs", "gsw"]);
    expect(kalshiNicknames("KXNFL1HWINNER-26DEC27KCDEN-KC")).toEqual(["chiefs", "kc", "broncos"]);
    expect(kalshiNicknames("KXNFLWINS-27KC-11")).toEqual(["seasonwins", "chiefs", "kc"]);   // Kalshi's real ticker, checked Dec 27
    const props = indexFromFile({ meta: { fetched_at: NOW }, rows: [
      row("KXNFLPASSYDS-26DEC27KCDEN-KCPMAHOMES15-250", "Kansas City at Denver: Passing Yards", "Patrick Mahomes: 250+", "sports.nfl"),
      row("KXNFLPASSYDS-26DEC27BUFNE-BUFJALLEN17-250", "Buffalo at New England: Passing Yards", "Josh Allen: 250+", "sports.nfl"),
    ] } as KalshiIndexFile);
    for (const q of ["chiefs passing yards", "mahomes broncos"]) expect(searchKalshi(props, { q, page: 1, page_size: 50 }, NOW).rows.map((r) => r.subtitle), q).toEqual(["Patrick Mahomes: 250+"]);
  });
  it("same code, other league: the right team", () => {
    expect(kalshiNicknames("KXNFLGAME-26DEC27DENLAC-DEN")).toContain("broncos");
    expect(kalshiNicknames("KXNHLGAME-26DEC27TORDET-TOR")).toEqual(["maple", "leafs", "red", "wings"]);
  });
  it("adds nothing to other bets", () => {
    for (const t of ["KXWNBAGAME-26JUN01NYLLVA-NYL", "KXBTCD-26DEC2217-T95000.99", "KXNBAGAME-26DEC25XXXYYY-XXX", "", null]) expect(kalshiNicknames(t), String(t)).toEqual([]);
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
  it("a team's name alone still puts the game before its players' bets", () => {
    const m = (kalshi_ticker: string, question: string, yes: string, market_type: string) => ({ id: kalshi_ticker, kalshi_ticker, event: "Kansas City at Denver", question, category: "sports", market_type, niche: "nfl", tags: [], derived: {},
      sides: [{ outcome: yes }, { outcome: `Not ${yes}` }] }) as unknown as StoreMarket;
    const search = buildSearch([m("KXNFLPASSYDS-26DEC27KCDEN-KCPMAHOMES15-250", "Kansas City at Denver: Passing Yards", "Patrick Mahomes: 250+", "props"), m("KXNFLGAME-26DEC27KCDEN-KC", "Kansas City at Denver", "Kansas City", "moneyline")], new Map());
    const ids = (q: string) => [...search.find(parse(q).text.join(" "))!].sort((a, b) => b[1] - a[1]).map(([id]) => id.split("-")[0]);
    expect(ids("chiefs")).toEqual(["KXNFLGAME", "KXNFLPASSYDS"]);
    expect(ids("chiefs passing yards")).toEqual(["KXNFLPASSYDS"]);
  });
  it("the game comes first, then its spread, then halves and players (Kalshi's own titles, Dec 26)", () => {
    const m = (kalshi_ticker: string, question: string, yes: string) => ({ id: `kalshi:${kalshi_ticker}`, kalshi_ticker, event: question, question, category: "sports", market_type: "yes/no", niche: "nfl", tags: [], derived: {}, best: { win_prob: 0.6 },
      sides: [{ outcome: yes }, { outcome: `Not ${yes}` }] }) as unknown as StoreMarket;
    const G = "Cincinnati vs Indianapolis", T = "26DEC26CININD";
    const search = buildSearch([m(`KXNFLFIRSTTD-${T}-INDDST`, `${G}: 1st Touchdown`, "IND Colts D/ST"), m(`KXNFLFIRSTTD-${T}-CINAIOSIVAS80`, `${G}: 1st Touchdown`, "Andrei Iosivas"), m(`KXNFL1HSPREAD-${T}-IND7`, `${G}: 1st Half Spread`, "Indianapolis wins by over 6.5 points"),
      m(`KXNFLSPREAD-${T}-IND7`, `${G}: Spread`, "Indianapolis wins by over 6.5 points"), m(`KXNFLGAME-${T}-IND`, G, "Indianapolis"), m(`KXNFLGAME-${T}-CIN`, G, "Cincinnati")], new Map());
    const ids = (q: string) => [...search.find(parse(q).text.join(" "))!].sort((a, b) => b[1] - a[1]).map(([id]) => id.slice(9).split("-")[0]);
    for (const q of ["colts", "indianapolis", "bengals colts"]) expect(ids(q).slice(0, 3), q).toEqual(["NFLGAME", "NFLGAME", "NFLSPREAD"]);
    expect(ids("colts touchdown")[0]).toBe("NFLFIRSTTD");
  });
  it("a game's spreads and totals start at the line nearest to even, the named team's first", () => {
    const m = (kalshi_ticker: string, question: string, yes: string, win_prob: number) => ({ id: `kalshi:${kalshi_ticker}`, kalshi_ticker, event: question, question, category: "sports", market_type: "yes/no", niche: "nba", tags: [], derived: {}, best: { win_prob },
      sides: [{ outcome: yes }, { outcome: `Not ${yes}` }] }) as unknown as StoreMarket;
    const G = "Charlotte vs Atlanta", T = "26DEC27CHAATL";
    const search = buildSearch([m(`KXNBATOTAL-${T}-186`, `${G}: Total Points`, "Over 186.5 points", 0.96), m(`KXNBATOTAL-${T}-214`, `${G}: Total Points`, "Over 214.5 points", 0.52),
      m(`KXNBASPREAD-${T}-CHA2`, `${G}: Spread`, "Charlotte wins by over 1.5 points", 0.7), m(`KXNBASPREAD-${T}-ATL20`, `${G}: Spread`, "Atlanta wins by over 19.5 points", 0.88), m(`KXNBASPREAD-${T}-ATL6`, `${G}: Spread`, "Atlanta wins by over 5.5 points", 0.51),
      m(`KXNBAGAME-${T}-ATL`, G, "Atlanta", 0.67)], new Map());
    const ids = (q: string) => [...search.find(parse(q).text.join(" "))!].sort((a, b) => b[1] - a[1]).map(([id]) => id.split("-").pop());
    expect(ids("hawks")).toEqual(["ATL", "ATL6", "214", "CHA2", "ATL20", "186"]);
    expect(ids("charlotte")[1]).toBe("CHA2");
  });
  it("hurricanes is a word to look for, which finds Carolina's games and the storms (Dec 29: as the weather's topic it hid the games)", () => {
    expect(parse("carolina hurricanes")).toMatchObject({ text: ["carolina", "hurricanes"] });
    for (const q of ["carolina hurricanes", "hurricanes"]) expect(parse(q).topics, q).toBeUndefined();
  });
  it("lacrosse is the sport, not the weather in Los Angeles (LAX)", () => {
    expect(kalshiNicknames("KXHIGHLAX-26DEC29-B70")).toEqual([]);
    for (const t of ["KXNCAALAX-27", "KXNCAAMLAX-27", "KXLAXGAME-27", "KXPLL-27"]) expect(kalshiNicknames(t), t).toEqual(["lacrosse"]);
  });
  it("the search box reads every nickname as a name", () => {
    const misread = Object.values(KALSHI_TEAMS).flatMap((t) => Object.values(t)).filter((n) => parse(n).text.join(" ") !== n);
    expect(misread).toEqual([]);
  });
});
