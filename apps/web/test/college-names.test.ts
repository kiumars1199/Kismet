// Dec 26, bowl season: "unc", "illini" and "jmu" found none of their games, because Kalshi writes the school's name.
import { expect, it } from "vitest";
import { collegeWords } from "@/lib/collegeTeams";
import { KALSHI_TEAMS } from "@/lib/kalshiTeams";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildSearch } from "@/lib/search";

const NOW = 1_800_000_000;
const G: [string, string, string, string][] = [
  ["KXNCAAFGAME-26DEC26ILLUNC-UNC", "Illinois vs North Carolina", "North Carolina", "sports.cfb"], ["KXNCAAFSPREAD-26DEC26JMUPITT-JMU3", "James Madison vs Pittsburgh: Spread", "James Madison wins by over 3.5 points", "sports.cfb"],
  ["KXNCAAMBGAME-26DEC28OSUMSU-OSU", "Ohio St. at Michigan St.", "Ohio St.", "sports.ncaab"], ["KXNCAAF-27-UGA", "College Football National Championship", "Georgia", "sports.cfb"],
  ["KXNFLGAME-26DEC27CARCHI-CAR", "Carolina vs Chicago", "Carolina", "sports.nfl"],
];
const rows = indexFromFile({ meta: { fetched_at: NOW }, rows: G.map(([t, title, label, topic], i) => [t, title, label, topic, t.split("-")[0], 40, 42, 41, 9 - i, NOW + 9e5, null]) } as never);
const words = buildSearch(G.map(([t, question, outcome]) => ({ id: `kalshi:${t}`, kalshi_ticker: t, question, event: question, category: "sports", niche: "", tags: [], derived: {}, sides: [{ outcome }, { outcome: `Not ${outcome}` }], best: { win_prob: 0.5 }, volume: 1 })) as never, new Map());

it("both searches find a school's bets by what fans call it, and nothing else", () => {
  for (const [q, want] of [["unc", 0], ["tar heels", 0], ["illini", 0], ["fighting illini", 0], ["jmu", 1], ["pitt", 1], ["jmu pitt", 1], ["pitt panthers", 1], ["buckeyes", 2], ["spartans", 2], ["osu", 2], ["dawgs", 3], ["bulldogs", 3], ["panthers", 4], ["bears", 4]] as const) {
    expect(searchKalshi(rows, { q, page: 1, page_size: 9 }, NOW).rows.map((r) => r.ticker), `All bets: ${q}`).toEqual([G[want]![0]]);
    expect([...(words.find(q)?.keys() ?? [])], `Check a bet: ${q}`).toEqual([`kalshi:${G[want]![0]}`]);
  }
});
it("a school is its whole name, and only in a college bet", () => {
  expect(collegeWords("KXNCAAFGAME-X", "Central Michigan vs Michigan St.")).toEqual(["msu", "spartans"]);
  expect(collegeWords("KXNCAAFGAME-X", "Miami (OH) at Virginia Tech: 1st Half")).toEqual(["redhawks", "vt", "hokies"]);
  expect(collegeWords("KXGOVERNOR-X", "Georgia vs Illinois")).toEqual([]);
});
it("no pro team's nickname goes to a college", () => {
  const pro = new Set(["NBA", "NFL", "NHL"].flatMap((l) => Object.values(KALSHI_TEAMS[l]!)).flatMap((x) => x.split(" ")));
  const all = ["Texas Tech", "Duke", "Miami", "Virginia", "Georgia Tech", "South Florida", "Pittsburgh", "Baylor", "Oregon", "Penn St.", "Florida", "Kentucky", "Houston", "Colorado", "Tulane", "North Texas"].flatMap((s) => collegeWords("KXNCAAFGAME-X", s));
  expect(all.filter((w) => pro.has(w))).toEqual([]);
});
