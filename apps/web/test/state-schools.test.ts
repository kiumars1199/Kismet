// Jan 2: "penn state" began with Penn against Michigan St., "ohio state" gave Ohio against North Dakota St. and "texas state" TCU against Arizona St.:
// each word was in the title, of two teams. And "unc" began with UNC Asheville, not North Carolina.
import { expect, it } from "vitest";
import { missesSchool } from "@/lib/collegeTeams";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildSearch } from "@/lib/search";

const NOW = 1_800_000_000;
const G: [string, string, string][] = [
  ["KXNCAAMBGAME-27JAN05PENNMSU-PENN", "Penn vs Michigan St.", "Penn"], ["KXNCAAMBGAME-27JAN05PSUUK-PSU", "Penn St. vs Kentucky", "Penn St."],
  ["KXNCAAMBGAME-27JAN05OHIONDSU-OHIO", "Ohio vs North Dakota St.", "Ohio"], ["KXNCAAMBGAME-27JAN05TCUASU-TCU", "TCU vs Arizona St.", "TCU"],
  ["KXNCAAMBGAME-27JAN05NCSTMIA-NCST", "NC St. vs Miami (FL)", "NC St."], ["KXNCAAMBGAME-27JAN05SPAUNCA-UNCA", "Spartanburg Methodist vs UNC Asheville", "UNC Asheville"],
  ["KXNCAAMBGAME-27JAN05LOUUNC-UNC", "Louisville vs North Carolina", "North Carolina"], ["KXNCAAMBGAME-27JAN05TEXVT-TEX", "Texas vs Virginia Tech", "Texas"],
];
const all = indexFromFile({ meta: { fetched_at: NOW }, rows: G.map(([t, title, label], i) => [t, title, label, "sports.ncaab", t.split("-")[0], 40, 42, 41, 9 - i, NOW + 9e5, null]) } as never);
const words = buildSearch(G.map(([t, question, outcome]) => ({ id: `kalshi:${t}`, kalshi_ticker: t, question, event: question, category: "sports", niche: "ncaab", tags: [], derived: {}, sides: [{ outcome }, { outcome: `Not ${outcome}` }], best: { win_prob: 0.5 }, volume: 1 })) as never, new Map());
const at = (i: number) => G[i]![0];
const onAll = (q: string) => searchKalshi(all, { q, page: 1, page_size: 9 }, NOW).rows.map((r) => r.ticker);
const onToday = (q: string) => [...(words.find(q) ?? [])].sort((a, b) => b[1] - a[1]).map(([id]) => id.replace("kalshi:", ""));

it("a state school or a Tech is one team's name", () => {
  for (const [q, want] of [["penn state", [1]], ["penn st", [1]], ["penn state kentucky", [1]], ["ohio state", []], ["texas state", []], ["texas tech", []], ["virginia tech", [7]], ["michigan state", [0]],
    ["arizona state", [3]], ["north carolina state", [4]], ["nc state", [4]], ["north dakota st", [2]]] as const) {
    expect(onAll(q), `All bets: ${q}`).toEqual(want.map(at));
    expect(onToday(q), `Today: ${q}`).toEqual(want.map(at));
  }
});
it("the school typed comes before the ones that share its name", () => {
  for (const [q, want] of [["unc", 6], ["penn", 0]] as const) for (const list of [onAll(q), onToday(q)]) { expect(list).toHaveLength(2); expect(list[0]).toBe(at(want)); }
});
it("reads only what is a school's name", () => {
  for (const q of ["uconn vs st johns", "uconn st johns", "st marys", "penn", "tech stocks", "at state"]) expect(missesSchool(q), q).toBeUndefined();
  expect(missesSchool("louisiana state")!("LSU vs Texas")).toBe(false);
  expect(missesSchool("app state")!("Appalachian St. vs Troy")).toBe(false);
  expect(missesSchool("penn state")!("Penn State Nittany Lions vs. Ohio State Buckeyes")).toBe(false);
  expect(missesSchool("ohio st vs penn st")!("Ohio St. vs Penn")).toBe(true);
});
