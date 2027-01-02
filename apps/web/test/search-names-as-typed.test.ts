// Dec 26: "jamarr chase", "cj stroud", "saint louis" and (on All bets) "jokic" found nothing, because the titles say Ja'Marr, C.J., St. and Jokić.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { indexFromPmFile, searchUnpriced } from "@/lib/data/polymarket-index";
import { buildSearch } from "@/lib/search";
import { parse } from "@/lib/search/parse";
import { alsoTyped, asSearched, fold, joinInitials } from "@/lib/search/spelling";

const NOW = 1_800_000_000;
const TITLES = ["Ja'Marr Chase: 80+ receiving yards", "C.J. Stroud: 250+ passing yards", "AJ Brown: Anytime touchdown", "St. Louis Blues at Utah Mammoth", "Saint Mary's at Gonzaga", "Ohio St. at Michigan",
  "Nikola Jokić: 25+ points", "Atlético Madrid vs Real Betis", "Bodø/Glimt vs Molde", "De’Aaron Fox: 20+ points", "Houston at Boston", "St. John's at Marquette",
  "Highest temperature in NYC on Dec 27?", "Bitcoin price on Dec 27: $100,000 or above", "Ethereum price on Dec 27: $3,000 or above", "Travis Kelce: Anytime touchdown", "Will Solana reach 1k?", "LA Clippers at Denver", "PSG vs Lens", "Man City vs Everton", "Company worth $1,000,000 or more",
  "LeBron James: 25+ points", "Stephen Curry: 4+ threes", "Klay Thompson: 2+ three pointers", "Luka Doncic: 9+ assists", "Patrick Mahomes: 250+ passing yards", "Dallas at Buffalo: Over 47.5 points scored", "Buffalo wins by over 3.5 points", "Cincinnati vs Indianapolis: 1st Touchdown"];
const WANT: [string, string][] = [
  ["jamarr chase", "Ja'Marr"], ["ja'marr chase", "Ja'Marr"], ["ja’marr", "Ja'Marr"], ["Chase", "Ja'Marr"], ["cj stroud", "C.J."], ["c.j. stroud", "C.J."], ["C.J. Stroud", "C.J."], ["a.j. brown", "AJ Brown"], ["aj brown", "AJ Brown"],
  ["st louis", "St. Louis"], ["st. louis", "St. Louis"], ["saint louis", "St. Louis"], ["saint marys", "Saint Mary's"], ["st marys", "Saint Mary's"], ["st. mary's", "Saint Mary's"], ["st johns", "St. John's"], ["saint john's", "St. John's"],
  ["ohio st", "Ohio St."], ["ohio state", "Ohio St."], ["Ohio St.", "Ohio St."], ["jokic", "Jokić"], ["Jokić", "Jokić"], ["atletico madrid", "Atlético"], ["bodo", "Bodø"], ["deaaron fox", "De’Aaron"], ["de'aaron fox", "De’Aaron"],
  ["nyc temperature", "NYC"], ["new york weather", "NYC"], ["NYC", "NYC"], ["bitcoin 100k", "$100,000"], ["btc $100k", "$100,000"], ["bitcoin 100000", "$100,000"], ["bitcoin 100,000", "$100,000"], ["eth 3000", "$3,000"], ["ethereum 3k", "$3,000"],
  ["kelce td", "Kelce"], ["kelce touchdown", "Kelce"], ["solana 1000", "1k"], ["la clippers", "LA Clippers"], ["los angeles clippers", "LA Clippers"], ["psg", "PSG"], ["man city", "Man City"], ["man city everton", "Man City"], ["company 1m", "$1,000,000"],
  // Dec 26: a sportsbook's line for Kalshi's "25+", a slip's "o47.5", and stats written short
  ["lebron over 24.5", "LeBron"], ["lebron o24.5", "LeBron"], ["lebron under 24.5", "LeBron"], ["lebron u 24.5", "LeBron"], ["lebron over 25", "LeBron"], ["lebron pts", "LeBron"], ["lebron 25+", "LeBron"],
  ["curry 3s", "Curry"], ["curry 3pt", "Curry"], ["curry 3 pointers", "Curry"], ["curry over 3.5", "Curry"], ["klay 3s", "Klay"], ["klay threes", "Klay"], ["doncic ast", "Doncic"], ["mahomes pass yds", "Mahomes"], ["mahomes o249.5", "Mahomes"],
  ["buffalo o47.5", "Dallas at Buffalo"], ["buffalo u47.5", "Dallas at Buffalo"], ["dallas under 47.5", "Dallas at Buffalo"],
  ["first touchdown", "1st Touchdown"], ["first td", "1st Touchdown"], ["1st td", "1st Touchdown"],
];
const first = (q: string, found: string[], name: string) => expect(found.some((t) => t.includes(name)), `"${q}" found ${JSON.stringify(found)}`).toBe(true);

it("the main search (Today, suggestions, Check a bet)", () => {
  const markets = TITLES.map((t, i) => ({ id: String(i), question: t, event: t, slug: `s-${i}`, sides: [{ outcome: "Yes" }, { outcome: "No" }], tags: [], niche: "", category: "sports", market_type: "props", derived: {} }));
  const ix = buildSearch(markets as never, new Map());
  for (const [q, name] of WANT) {
    const text = parse(q, { cities: [], now: NOW * 1000 }).text.join(" ");
    const found = [...ix.find(text)!.keys()].map((id) => TITLES[+id]!);
    first(q, found, name);
    expect(found.length, q).toBeLessThanOrEqual(3);
  }
  expect(ix.entities("jamarr", 3).map((e) => e.name)).toEqual(["Ja'Marr Chase"]);
});

it("All bets: Kalshi's rows, and Polymarket's unpriced ones", () => {
  const topic = (t: string) => (/temperature/.test(t) ? "weather" : "sports");
  const kalshi = indexFromFile({ meta: { fetched_at: NOW }, rows: TITLES.map((t, i) => [`KXTEST-${i}`, t, "", topic(t), "KXTEST", 40, 42, 41, 9, NOW + 9e5, null]) } as never);
  const poly = indexFromPmFile({ meta: { fetched_at: NOW }, rows: TITLES.map((t, i) => [String(i), t, t, `s-${i}`, topic(t), "", [], 9, NOW + 9e5]) } as never);
  for (const [q, name] of WANT) {
    first(q, searchKalshi(kalshi, { q, page: 1, page_size: 50 }, NOW).rows.map((r) => r.title), name);
    first(q, searchUnpriced(poly, new Set<string>(), { q, limit: 50 }, NOW).rows.map((r) => r.question), name);
  }
  // the topic counts from the start of its word: "port" (Portland, as it is typed) is not every bet in sports
  // ("eather" on Kalshi's list is weather with a letter missed since Dec 27: test/all-bets-typos.test.ts)
  for (const [q, n, k = n] of [["port", 0], ["eather", 0, 1], ["sports", TITLES.length - 1], ["weather", 1]] as [string, number, number?][]) {
    expect(searchKalshi(kalshi, { q, page: 1, page_size: 50 }, NOW).total, q).toBe(k);
    expect(searchUnpriced(poly, new Set<string>(), { q, limit: 50 }, NOW).total, q).toBe(n);
  }
});

it("adds words only where a name is written another way", () => {
  for (const t of ["Will the Chiefs win?", "Buffalo wins by over 3.5 points", "Boston vs Houston", "Will he visit La Paz?", "Under 47.5 points"]) expect(alsoTyped(t), t).toEqual([]);
  expect(alsoTyped("Bitcoin above $64,250")).toEqual(["btc", "64250"]);
  expect(alsoTyped("St. John's vs D.J. Moore")).toEqual(["johns", "dj", "saint"]);
  expect(fold("Đoković ŁÓDŹ straße")).toBe("dokovic lodz strasse");
  expect(joinInitials("p.j. washington 2.5 vs. t.j. watt")).toBe("pj washington 2.5 vs. tj watt");
});

it("Kalshi writes college teams as Ohio St.: State finds them, and a saint is not a State", () => {
  for (const t of ["Ohio St. at Michigan", "Michigan vs Ohio St.", "Jackson St. vs Louisiana Tech", "Will San Diego St. win?", "Miami (OH) at Kent St", "Iowa St.: 70 points"]) expect(alsoTyped(t), t).toEqual(["state"]);
  for (const t of ["Boston at St. Olaf", "Duke vs St. Bonaventure", "Will St. Olaf win?", "Mount St. Mary at Yale", "Ohio State at Michigan", "St. Louis at Utah", "Kansas at St. Peter", "Highest temperature in north St. Louis"]) expect(alsoTyped(t), t).not.toContain("state");
  expect(alsoTyped("St. John's at Michigan St.")).toEqual(["johns", "saint", "state"]);
});

it("a line also answers to the way a sportsbook writes it", () => {
  expect(alsoTyped("LeBron James: 25+ points")).toEqual(["over", "under", "24.5"]);
  expect(alsoTyped("Over 47.5 points scored")).toEqual(["under"]);
  expect(asSearched("chiefs o47.5")).toBe("chiefs over 47.5");
  expect(asSearched("u 2.5 goals")).toBe("under 2.5 goals");
  for (const q of ["o'neale 25", "england u21", "u2 concert", "mou 2.5", "to 5"]) expect(asSearched(q)).toBe(q);
});

it("All bets: \"chiefs ml\" finds the game's winner bet", () => {
  const row = (k: string, sub: string, i: number) => [k, "Kansas City at Denver", sub, "sports.nfl", k.split("-")[0], 40, 42, 41, i, NOW + 9e5, null];
  const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [row("KXNFLGAME-26DEC27KCDEN-KC", "Kansas City", 1), row("KXNFLTOTAL-26DEC27KCDEN-48", "Over 47.5 points scored", 2)] } as never);
  for (const q of ["chiefs ml", "chiefs moneyline"]) expect(searchKalshi(ix, { q, page: 1, page_size: 5 }, NOW).rows.map((r) => r.ticker), q).toEqual(["KXNFLGAME-26DEC27KCDEN-KC"]);
});

it("All bets: a short word counts from the start of a word in a title, anywhere in a ticker", () => {
  const row = (k: string, title: string, sub: string, topic: string) => [k, title, sub, topic, k.split("-")[0], 40, 42, 41, 9, NOW + 9e5, null];
  const kalshi = indexFromFile({ meta: { fetched_at: NOW }, rows: [row("KXWC-30-ESP", "2030 World Cup Champion", "Spain", "sports.soccer"), row("KXAGI-27", "When will OpenAI achieve AGI?", "Before 2027", "tech"),
    row("KXLLM-30", "Best AI at the end of 2030?", "Google", "tech"), row("KXNFLTOTAL-26DEC27KCDEN-48", "Kansas City vs Denver: Total Points", "Over 47.5 points", "sports.nfl")] } as never);
  const find = (q: string) => searchKalshi(kalshi, { q, page: 1, page_size: 50 }, NOW).rows.map((r) => r.ticker.split("-")[0]);
  expect(find("ai")).toEqual(["KXLLM"]);
  expect(find("agi")).toEqual(["KXAGI"]);
  expect(find("spa")).toEqual(["KXWC"]);
  expect(find("kc")).toEqual(["KXNFLTOTAL"]);
  expect(find("nfl over 47.5")).toEqual(["KXNFLTOTAL"]);
  const poly = indexFromPmFile({ meta: { fetched_at: NOW }, rows: [["1", "Will Spain win?", "World Cup", "a", "sports", "", [], 9, NOW + 9e5], ["2", "Will AI win a Nobel?", "Science", "b", "tech", "", [], 9, NOW + 9e5]] } as never);
  expect(searchUnpriced(poly, new Set<string>(), { q: "ai", limit: 50 }, NOW).rows.map((r) => r.id)).toEqual(["2"]);
});

it("\"s&p\" is one word, not everything with an s and a p", () => {
  const titles = ["S&P 500 above 7,000 on Dec 28?", "S&P500 hourly", "Will the S&P hit an all time high?", "Texas A&M at Miami (FL)", "Best R&B Album", "Speaker: Ayanna Pressley", "Seahawks at Panthers", "Texas at Alabama: Manning", "Randy Moss at Brandon Park"];
  const markets = titles.map((t, i) => ({ id: String(i), question: t, event: t, slug: `s-${i}`, sides: [{ outcome: "Yes" }, { outcome: "No" }], tags: [], niche: "", category: "finance", market_type: "props", derived: {} }));
  const main = buildSearch(markets as never, new Map());
  const kalshi = indexFromFile({ meta: { fetched_at: NOW }, rows: titles.map((t, i) => [`KXTEST-${i}`, t, "", "finance", "KXTEST", 40, 42, 41, 9, NOW + 9e5, null]) } as never);
  const poly = indexFromPmFile({ meta: { fetched_at: NOW }, rows: titles.map((t, i) => [String(i), t, t, `s-${i}`, "finance", "", [], 9, NOW + 9e5]) } as never);
  for (const [q, want] of [
    ["s&p", [0, 1, 2]], ["S & P", [0, 1, 2]], ["s and p", [0, 1, 2]], ["s&p 500", [0, 1, 2]], ["S&P500", [0, 1, 2]], ["sp500", [0, 1, 2]], ["sp 500", [0, 1, 2]], ["spx", [0, 1, 2]], ["snp 500", [0, 1, 2]],
    ["texas a&m", [3]], ["texas a and m", [3]], ["texas am", [3]], ["tamu", [3]], ["r&b", [4]],
  ] as [string, number[]][]) {
    const text = parse(q, { cities: [], now: NOW * 1000 }).text.join(" "), names = want.map((i) => titles[i]!).sort();
    expect([...main.find(text)!.keys()].map((id) => titles[+id]!).sort(), `main: ${q}`).toEqual(names);
    expect(searchKalshi(kalshi, { q, page: 1, page_size: 50 }, NOW).rows.map((r) => r.title).sort(), `kalshi: ${q}`).toEqual(names);
    expect(searchUnpriced(poly, new Set<string>(), { q, limit: 50 }, NOW).rows.map((r) => r.question).sort(), `polymarket: ${q}`).toEqual(names);
  }
});
