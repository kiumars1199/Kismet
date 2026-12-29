// Dec 29, a week with games of all of these: "fighting irish", "gunners", "mvg", "hurricanes" and "darts" found nothing, or another sport's games
// ("red devils" the Red Wings and New Jersey, "darts" a football match to end in a draw). Every search, with titles as Kalshi writes them.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";

const NOW = Date.parse("2026-12-29T11:00:00Z") / 1000, TOMORROW = NOW + 86_400, tz = "America/New_York";
beforeAll(() => { vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] }); });
afterAll(() => { vi.useRealTimers(); });

const GAMES: [string, string, string, string][] = [
  ["KXNCAAFGAME-26DEC301900NDIOWA", "Notre Dame vs Iowa", "Notre Dame", "sports.cfb"], ["KXNCAAFGAME-26DEC301500PSUUK", "Penn St. vs Kentucky", "Penn St.", "sports.cfb"],
  ["KXNHLGAME-26DEC30DETNJ", "Detroit at New Jersey", "New Jersey", "sports.nhl"], ["KXNHLGAME-26DEC30CARPIT", "Carolina at Pittsburgh", "Carolina", "sports.nhl"],
  ["KXEPLGAME-26DEC30MUNSUN", "Manchester United vs Sunderland", "Manchester United", "sports.soccer.premier-league"],
  ["KXEPLGAME-26DEC30ARSFUL", "Arsenal vs Fulham", "Arsenal", "sports.soccer.premier-league"], ["KXEPLGAME-26DEC30EVEMCI", "Everton vs Manchester City", "Tie", "sports.soccer.premier-league"],
  ["KXEPLGAME-26DEC30TOTBRI", "Tottenham vs Brighton", "Brighton", "sports.soccer.premier-league"], ["KXEPLGAME-26DEC30NEWNFO", "Newcastle vs Nottingham Forest", "Newcastle", "sports.soccer.premier-league"],
  ["KXEPLGAME-26DEC30HULLEE", "Hull City vs Leeds United", "Leeds United", "sports.soccer.premier-league"], ["KXEPLGAME-26DEC30CRYBOU", "Crystal Palace vs Bournemouth", "Bournemouth", "sports.soccer.premier-league"],
  ["KXDARTSMATCH-26DEC30VANJOY", "Michael van Gerwen vs Ryan Joyce", "Michael van Gerwen", "sports.other"],
  ["KXTTELITEMATCH-26DEC30NOVKOL", "Novak vs Kolar", "Novak", "sports.other"], ["KXATPMATCH-26DEC30SINALC", "Sinner vs Alcaraz", "Sinner", "sports.tennis.atp"],
  ["KXRUGBYNRLMATCH-26DEC30BRIPEN", "Brisbane vs Penrith", "Brisbane", "sports.other"], ["KXHURCTOT-27", "Number of Atlantic hurricanes in 2027?", "Above 7", "weather.hurricanes"],
];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: GAMES.map(([event, title, label, topic], i) => [`${event}-X${i}`, title, label, topic, event.split("-")[0]!, 45, 47, 46, 100 - i, TOMORROW + 9e5, topic === "weather.hurricanes" ? null : TOMORROW]) } as never);
const ks = buildKalshiHomeStore(ix, buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));

describe("what fans call them finds their game first, and no other sport's", () => {
  it.each([
    ["fighting irish", "Notre Dame"], ["notre dame fighting irish", "Notre Dame"], ["nittany lions", "Penn St."], ["Penn State Nittany Lions", "Penn St."],
    ["red devils", "Manchester United"], ["devils", "New Jersey"], ["gunners", "Arsenal"], ["arsenal gunners", "Arsenal"], ["toffees", "Everton"],
    ["tottenham hotspur", "Tottenham"], ["brighton and hove albion", "Tottenham"], ["brighton & hove albion", "Tottenham"], ["newcastle united", "Newcastle"], ["newcastle utd", "Newcastle"],
    ["nottm forest", "Newcastle"], ["leeds utd", "Leeds"], ["leeds united", "Leeds"], ["hull city", "Hull"], ["hull city leeds utd", "Hull"], ["arsenal fc", "Arsenal"], ["manchester utd", "Manchester United"], ["manchester united fc", "Manchester United"],
    ["manchester city", "Manchester City"], ["afc bournemouth", "Bournemouth"], ["crystal palace fc", "Bournemouth"], ["tottenham hotspur vs brighton", "Tottenham"],
    ["mvg", "van Gerwen"], ["darts", "van Gerwen"], ["darts tomorrow", "van Gerwen"], ["pdc darts", "van Gerwen"], ["world darts championship", "van Gerwen"],
    ["table tennis", "Novak"], ["ping pong", "Novak"], ["rugby", "Brisbane"], ["hurricanes tomorrow", "Carolina"], ["hurricanes penguins", "Carolina"],
  ])("%s: %s", (q, name) => {
    const all = searchKalshi(ix, { q, page: 1, page_size: 50, tz }, NOW).rows.map((r) => `${r.title} ${r.subtitle}`);
    const check = kalshiWordHits(ks, q, { tz }).map((h) => h.question), parlay = searchParlayBets(ks, q, ks).map((b) => JSON.stringify(b));
    for (const found of [all, check, parlay]) {
      expect(found.length).toBeGreaterThan(0);
      for (const f of found) expect(f).toContain(name);
    }
  });

  it("hurricanes on its own is the team, and the storms are still there", () => {
    const all = searchKalshi(ix, { q: "hurricanes", page: 1, page_size: 50, tz }, NOW).rows.map((r) => r.title);
    expect([...all].sort()).toEqual(["Carolina at Pittsburgh", "Number of Atlantic hurricanes in 2027?"]);
    expect(kalshiWordHits(ks, "hurricanes", { tz }).map((h) => h.question).join()).toContain("Carolina");
    expect(kalshiWordHits(ks, "hurricane", { tz }).map((h) => h.question).join()).toContain("Atlantic hurricanes");
  });
});
