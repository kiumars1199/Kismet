// The search route (Dec 24): two characters with no letter or digit in them ("🏀🏀🏀", "!!!") used to pass and return the first bets of the
// whole list. They are refused like a one-letter search, which every caller already shows as "at least 2 letters" or as no results.
import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/check/search/route";
import { asksNothing } from "@/lib/check/asks-nothing";

const get = (q: string) => GET(new Request(`http://localhost/api/check/search?q=${encodeURIComponent(q)}`));

describe("GET /api/check/search", () => {
  it.each(["🏀🏀🏀", "!!!", "...", "??", "---", "a!", "🏀 a"])("%s: refused, no bets", async (q) => {
    const r = await get(q);
    expect(r.status).toBe(400);
    expect((await r.json()).markets).toBeUndefined();
  });
  it.each(["ny", "49", "o/u", "🏀 lakers"])("%s: searched", async (q) => {
    expect((await get(q)).status).toBe(200);
  });

  // only filler words: the search drops them ("will the texans win" finds the Texans), and with nothing left it listed the first bets of all
  it.each(["the", "will", "vs", "who will win", "the game", "bet on the"])("%s: answered, with no bets", async (q) => {
    const r = await get(q);
    expect(r.status).toBe(200);
    expect((await r.json()).markets).toEqual([]);
  });
});

describe("asksNothing", () => {
  it.each(["the", "will", "vs", "who will win", "a an the", "🏀🏀🏀", "!!!"])("%s: nothing to look for", (q) => expect(asksNothing(q)).toBe(true));
  it.each(["texans", "will the texans win", "who wins colts texans", "pays 2x", "tonight", "nba", "the weeknd"])("%s: something to look for", (q) => expect(asksNothing(q)).toBe(false));
});
