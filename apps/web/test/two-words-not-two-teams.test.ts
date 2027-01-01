// Jan 1: "chiefs lakers" lists each team's game. "super bowl", "snow boston" and "afc champion" went the same way, one word at a time.
import { describe, expect, it } from "vitest";
import { teamPlays, winnersAsked } from "@/lib/check/named-side";
import { parse } from "@/lib/search/parse";
import type { StoreMarket } from "@/lib/types";

const read = (s: string) => parse(s, { cities: ["Boston"] });
const row = (niche: string, question: string, event: string, sides: string[], starts_at?: number) => ({ market: { id: question, niche, question, event, market_type: "moneyline", starts_at, sides: sides.map((outcome, side_index) => ({ outcome, side_index })) } as unknown as StoreMarket, side: {} as never });
const rows = [
  row("nfl", "Chiefs vs. Chargers", "Chiefs vs. Chargers", ["Chiefs", "Chargers"], 1),
  row("nhl", "Bruins vs. Blackhawks", "Bruins vs. Blackhawks", ["Bruins", "Blackhawks"], 1),
  row("soccer", "Will AFC Bournemouth win on 2027-01-02?", "AFC Bournemouth vs. Aston Villa FC", ["Yes", "No"], 1),
  row("esports", "JD Gaming vs AG Super Play", "JD Gaming vs AG Super Play", ["JD Gaming", "AG Super Play"], 1),
  row("weather", "Will it snow in Milwaukee?", "Where will it snow?", ["Yes", "No"]),
  row("cfb", "Will the Rose Bowl be played in Pasadena?", "Will the Rose Bowl be played in Pasadena?", ["Yes", "No"]),
];

describe("teamPlays", () => {
  it.each(["chiefs", "bruins", "bournemouth"])("%s is a team with a game", (w) => expect(teamPlays(rows, read(w))).toBe(true));
  it.each(["super", "bowl", "snow", "afc", "champion"])("%s is not", (w) => expect(teamPlays(rows, read(w))).toBe(false));
});
it("a Kalshi game names cities: its teams' nicknames count too (\"celtics bucks\" found nothing on Today)", () => {
  const k = row("nba", "Boston vs Utah", "Boston vs Utah", ["Boston", "Utah"], 1);
  k.market.market_type = "yes/no" as never;   // as lib/data/kalshi-home.ts makes them
  k.market.kalshi_ticker = "KXNBAGAME-27JAN01BOSUTA-BOS";
  expect(teamPlays([k], read("celtics"))).toBe(true);
  expect(teamPlays([k], read("knicks"))).toBe(false);
});
it("who wins is put first for a team or a sport, not for a payout, a side or an order", () => {
  for (const q of ["chiefs", "nfl", "georgia"]) expect(winnersAsked(read(q)), q).toBe(true);
  for (const q of ["big payout", "cheap nfl bets", "long shots", "favorites", "nfl props"]) expect(winnersAsked(read(q)), q).toBe(false);
});
it("\"who is playing tonight\" means games", () => {
  for (const q of ["who is playing tonight", "who's playing tonight", "who plays tomorrow"]) expect(read(q).topics, q).toEqual(["sports"]);
  expect(read("who's playing tonight").text).toEqual([]);
});
