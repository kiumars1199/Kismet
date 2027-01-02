// Dec 29, a Tuesday with three bowl games and no NFL: "football tonight" found nothing, as "football" was the NFL alone, and "football" on All bets listed
// only the champions, whose titles have the word.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { parse } from "@/lib/search/parse";

const NOW = Date.parse("2026-12-29T17:00:00Z") / 1000, H = 3600;
const row = (series: string, title: string, label: string, topic: string, hours: number | null, vol: number) =>
  [`${series}-X-${vol}`, title, label, topic, series, 40, 42, 41, vol, NOW + 30 * 24 * H, hours === null ? null : NOW + hours * H];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXNFLGAME", "Cincinnati vs Baltimore", "Baltimore", "sports.nfl", 56, 90), row("KXNCAAFGAME", "Clemson vs Oklahoma St.", "Clemson", "sports.cfb", 5, 80),
  row("KXNCAAF", "College Football National Championship Winner", "Texas", "sports.cfb", null, 70), row("KXSB", "Pro Football Champion", "Baltimore", "sports.nfl", null, 60),
  row("KXNBAGAME", "Dallas at Boston", "Boston", "sports.nba", 6, 50), row("KXNCAAMBGAME", "Duke at Kansas", "Duke", "sports.ncaab", 7, 40), row("KXNHLGAME", "Detroit at New Jersey", "Detroit", "sports.nhl", 7, 30),
] } as never);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 50, tz: "America/New_York" }, NOW).rows.map((r) => r.ticker.split("-")[0]!.slice(2));

it.each([
  ["football tonight", ["NCAAFGAME"]], ["football", ["NFLGAME", "NCAAFGAME", "NCAAF", "SB"]], ["college football", ["NCAAFGAME", "NCAAF"]], ["nfl", ["NFLGAME", "SB"]], ["nfl tonight", []],
  ["basketball tonight", ["NBAGAME", "NCAAMBGAME"]], ["basketball", ["NBAGAME", "NCAAMBGAME"]], ["nba tonight", ["NBAGAME"]], ["hockey", ["NHLGAME"]],
  ["nfl football", ["NFLGAME", "SB"]], ["football nfl", ["NFLGAME", "SB"]], ["pro football", ["SB"]] /* as Kalshi titles it */, ["ncaa football", ["NCAAFGAME", "NCAAF"]], ["nba basketball", ["NBAGAME"]], ["ncaa basketball tonight", ["NCAAMBGAME"]],
])("%s", (q, want) => { expect(find(q)).toEqual(want); });

it("is one chip, in the words typed", () => {
  const p = parse("football tonight");
  expect(p.topics).toEqual(["sports.nfl", "sports.cfb"]);
  expect(p.chips.map((c) => c.label)).toEqual(["Football", expect.any(String)]);
  expect(parse("thursday night football").topics).toEqual(["sports.nfl"]);
});
