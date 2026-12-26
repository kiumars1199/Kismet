// Dec 26: "jamarr chase", "cj stroud", "saint louis" and (on All bets) "jokic" found nothing, because the titles say Ja'Marr, C.J., St. and Jokić.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { indexFromPmFile, searchUnpriced } from "@/lib/data/polymarket-index";
import { buildSearch } from "@/lib/search";
import { parse } from "@/lib/search/parse";
import { alsoTyped, fold, joinInitials } from "@/lib/search/spelling";

const NOW = 1_800_000_000;
const TITLES = ["Ja'Marr Chase: 80+ receiving yards", "C.J. Stroud: 250+ passing yards", "AJ Brown: Anytime touchdown", "St. Louis Blues at Utah Mammoth", "Saint Mary's at Gonzaga", "Ohio St. at Michigan",
  "Nikola Jokić: 25+ points", "Atlético Madrid vs Real Betis", "Bodø/Glimt vs Molde", "De’Aaron Fox: 20+ points", "Houston at Boston", "St. John's at Marquette",
  "Highest temperature in NYC on Dec 27?", "Bitcoin price on Dec 27: $100,000 or above", "Ethereum price on Dec 27: $3,000 or above", "Travis Kelce: Anytime touchdown", "Will Solana reach 1k?", "LA Clippers at Denver", "PSG vs Lens", "Man City vs Everton", "Company worth $1,000,000 or more"];
const WANT: [string, string][] = [
  ["jamarr chase", "Ja'Marr"], ["ja'marr chase", "Ja'Marr"], ["ja’marr", "Ja'Marr"], ["Chase", "Ja'Marr"], ["cj stroud", "C.J."], ["c.j. stroud", "C.J."], ["C.J. Stroud", "C.J."], ["a.j. brown", "AJ Brown"], ["aj brown", "AJ Brown"],
  ["st louis", "St. Louis"], ["st. louis", "St. Louis"], ["saint louis", "St. Louis"], ["saint marys", "Saint Mary's"], ["st marys", "Saint Mary's"], ["st. mary's", "Saint Mary's"], ["st johns", "St. John's"], ["saint john's", "St. John's"],
  ["ohio st", "Ohio St."], ["ohio state", "Ohio St."], ["Ohio St.", "Ohio St."], ["jokic", "Jokić"], ["Jokić", "Jokić"], ["atletico madrid", "Atlético"], ["bodo", "Bodø"], ["deaaron fox", "De’Aaron"], ["de'aaron fox", "De’Aaron"],
  ["nyc temperature", "NYC"], ["new york weather", "NYC"], ["NYC", "NYC"], ["bitcoin 100k", "$100,000"], ["btc $100k", "$100,000"], ["bitcoin 100000", "$100,000"], ["bitcoin 100,000", "$100,000"], ["eth 3000", "$3,000"], ["ethereum 3k", "$3,000"],
  ["kelce td", "Kelce"], ["kelce touchdown", "Kelce"], ["solana 1000", "1k"], ["la clippers", "LA Clippers"], ["los angeles clippers", "LA Clippers"], ["psg", "PSG"], ["man city", "Man City"], ["man city everton", "Man City"], ["company 1m", "$1,000,000"],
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
  for (const [q, n] of [["port", 0], ["eather", 0], ["sports", TITLES.length - 1], ["weather", 1]] as const) {
    expect(searchKalshi(kalshi, { q, page: 1, page_size: 50 }, NOW).total, q).toBe(n);
    expect(searchUnpriced(poly, new Set<string>(), { q, limit: 50 }, NOW).total, q).toBe(n);
  }
});

it("adds words only where a name is written another way", () => {
  for (const t of ["Will the Chiefs win?", "Over 2.5 goals", "Boston vs Houston", "Will he visit La Paz?", "Over 47.5 points"]) expect(alsoTyped(t), t).toEqual([]);
  expect(alsoTyped("Bitcoin above $64,250")).toEqual(["btc", "64250"]);
  expect(alsoTyped("St. John's vs D.J. Moore")).toEqual(["johns", "dj", "saint"]);
  expect(fold("Đoković ŁÓDŹ straße")).toBe("dokovic lodz strasse");
  expect(joinInitials("p.j. washington 2.5 vs. t.j. watt")).toBe("pj washington 2.5 vs. tj watt");
});

it("Kalshi writes college teams as Ohio St.: State finds them, and a saint is not a State", () => {
  for (const t of ["Ohio St. at Michigan", "Michigan vs Ohio St.", "Jackson St. vs Louisiana Tech", "Will San Diego St. win?", "Miami (OH) at Kent St", "Iowa St.: over 70.5 points"]) expect(alsoTyped(t), t).toEqual(["state"]);
  for (const t of ["Boston at St. Olaf", "Duke vs St. Bonaventure", "Will St. Olaf win?", "Mount St. Mary at Yale", "Ohio State at Michigan", "St. Louis at Utah", "Kansas at St. Peter", "Highest temperature in north St. Louis"]) expect(alsoTyped(t), t).not.toContain("state");
  expect(alsoTyped("St. John's at Michigan St.")).toEqual(["johns", "saint", "state"]);
});
