// Dec 26, bowl season: "bowl games" listed the cities that may host a Super Bowl, and "bowl games today" found nothing. No title says "bowl".
import { describe, expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { parse } from "@/lib/search/parse";

const NOW = Date.parse("2026-12-26T14:00:00Z") / 1000, TONIGHT = NOW + 6 * 3600;
const row = (ticker: string, title: string, label: string, topic: string, series: string, start: number | null) =>
  [ticker, title, label, topic, series, 40, 42, 41, 1000, NOW + 86_400, start];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXNCAAFGAME-26DEC26ILLUNC-UNC", "Illinois vs North Carolina", "North Carolina", "sports.cfb", "KXNCAAFGAME", TONIGHT),
  row("KXNCAAFGAME-26DEC26JMUPITT-JMU", "James Madison vs Pittsburgh", "James Madison", "sports.cfb", "KXNCAAFGAME", TONIGHT),
  row("KXSBHOST-31-NO", "Who will host the 2031 Pro Football Championship?", "New Orleans", "sports.nfl", "KXSBHOST", null),
] } as never);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 10 } as never, NOW).rows.map((r) => r.title).sort();

describe("bowl games", () => {
  it("are the college football games", () => {
    for (const q of ["bowl games", "bowl game", "Bowl Games", "college bowls", "college bowl games tonight", "bowl games today", "bowls", "bowl season"])
      expect(find(q), q).toEqual(["Illinois vs North Carolina", "James Madison vs Pittsburgh"]);
    expect(find("north carolina bowl game")).toEqual(["Illinois vs North Carolina"]);
  });
  it("one bowl by its name: Kalshi's games say only the teams (Dec 31)", () => {
    for (const q of ["rose bowl", "Rose Bowl game", "sugar bowl tonight", "cotton bowl", "pop-tarts bowl"]) expect(find(q), q).toEqual(["Illinois vs North Carolina", "James Madison vs Pittsburgh"]);
    expect(parse("rose bowl").chips.map((c) => c.label)).toEqual(["College football"]);   // what the list is, not that one game
    expect(find("illinois peach bowl")).toEqual(["Illinois vs North Carolina"]);
  });
  it("the Super Bowl stays the Super Bowl", () => {
    for (const q of ["super bowl", "superbowl", "super bowl game", "superbowl games"]) expect(find(q), q).toEqual(["Who will host the 2031 Pro Football Championship?"]);
    expect(parse("super bowl game").topics).toBeUndefined();
    expect(parse("pro bowl game").topics).toBeUndefined();
  });
});
