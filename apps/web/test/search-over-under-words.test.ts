// Jan 2: "o/u" on All bets led with the Super Bowl ("o" and "u" began a word in most titles), and "over under" with every number there is.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { parse } from "@/lib/search/parse";

const START = 1_900_000_000;
const row = (t: string, title: string, sub: string, topic: string, vol: number, start: number | null = START) => [t, title, sub, topic, t.split("-")[0], 40, 42, 41, vol, START + 9e5, start];
const ix = indexFromFile({ meta: { fetched_at: 1 }, rows: [
  row("KXSB-27-OUT", "Pro Football Champion", "Ohio United", "sports.nfl", 9000, null), row("KXCPIYOY-27JAN-T3.0", "CPI YoY over or under", "Over 3.0%", "finance.inflation", 8000, null),
  row("KXNBAGAME-30MAR17BOSUTA-BOS", "Boston vs Utah", "Boston", "sports.nba", 7000), row("KXNBASPREAD-30MAR17BOSUTA-BOS5", "Boston vs Utah: Spread", "Boston wins by over 4.5 points", "sports.nba", 6000),
  row("KXNBATOTAL-30MAR17BOSUTA-225", "Boston vs Utah: Total Points", "Over 224.5 points", "sports.nba", 100), row("KXNBATOTAL-30MAR17BOSUTA-221", "Boston vs Utah: Total Points", "Over 220.5 points", "sports.nba", 90),
] } as never);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 50 }, 1).rows.map((r) => r.ticker.split("-").pop());

it.each(["o/u", "over/under", "over under", "Over/Unders", "over-under", "nba o/u", "nba over under", "boston over and under", "boston o/u"])("%s: the totals, and nothing else", (q) => expect(find(q)).toEqual(["225", "221"]));
it("with a number it is that line", () => expect(find("over under 220.5")[0]).toBe("221"));
it("Today reads it as the same kind of bet", () => {
  for (const q of ["over under", "nba over/unders", "over and under"]) expect(parse(q).marketTypes, q).toEqual(["totals"]);
  expect(parse("lakers over 220").marketTypes).toBeUndefined();
  expect(parse("ou football").marketTypes).toBeUndefined();   // Oklahoma
});
