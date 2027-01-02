// A line typed another way finds what the plain way finds (Dec 28): "colts -3½", "colts –3.5", "over 45,5", "colts o45.5", "colts texans prediction".
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { parse } from "@/lib/search/parse";
import { plainLines } from "@/lib/search/typed";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_000_000;
const row = (ticker: string, title: string, sub: string): KalshiIndexFile["rows"][number] => [ticker, title, sub, "sports.nfl", ticker.split("-")[0]!, 50, 52, 51, 100, NOW + 9e5, null];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXNFLGAME-26DEC27INDHOU-IND", "Indianapolis at Houston", "Indianapolis"),
  row("KXNFLSPREAD-26DEC27INDHOU-IND3", "Indianapolis at Houston: Spread", "Indianapolis wins by over 3.5 points"),
  row("KXNFLSPREAD-26DEC27INDHOU-IND7", "Indianapolis at Houston: Spread", "Indianapolis wins by over 7.5 points"),
  row("KXNFLTOTAL-26DEC27INDHOU-45", "Indianapolis at Houston: Total Points", "Over 45.5 points scored"),
  row("KXNFLTOTAL-26DEC27INDHOU-52", "Indianapolis at Houston: Total Points", "Over 52.5 points scored"),
] } as KalshiIndexFile);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 50 }, NOW).rows.map((r) => r.ticker);

it("the one way a line is read", () => {
  for (const [typed, plain] of [
    ["colts -3½", "colts -3.5"], ["colts - 3 ½", "colts - 3.5"], ["chiefs ½", "chiefs 0.5"], ["colts –3.5", "colts -3.5"], ["colts —7", "colts -7"],
    ["over 45,5", "over 45.5"], ["colts -3,5 today", "colts -3.5 today"], ["colts o45.5", "colts over 45.5"], ["U 220.5 lakers", "under 220.5 lakers"],
  ] as const) expect(plainLines(typed), typed).toBe(plain);
});
it("and what is left as typed", () => {
  for (const q of ["u20 world cup", "o2 arena", "bitcoin 100,000", "bitcoin 1,500", "2026–27 season", "colts – texans", "chiefs 3,56", "lakers", "10,5,3", ""]) expect(plainLines(q), q).toBe(q);
});
it("Kalshi's full list finds the same bets", () => {
  expect(find("colts -3.5")[0]).toBe("KXNFLSPREAD-26DEC27INDHOU-IND3");
  for (const q of ["colts -3½", "colts –3.5", "colts -3,5"]) expect(find(q), q).toEqual(find("colts -3.5"));
  expect(find("colts over 45.5")[0]).toBe("KXNFLTOTAL-26DEC27INDHOU-45");
  for (const q of ["colts o45.5", "colts over 45½", "colts over 45,5"]) expect(find(q), q).toEqual(find("colts over 45.5"));
  expect(find("colts texans prediction")).toEqual(find("colts texans"));
  expect(find("colts texans")).toHaveLength(5);
});
it("the other searches read it through the same parser", () => {
  const text = (q: string) => parse(q, { now: NOW * 1000 }).text;
  for (const [typed, plain] of [["colts -3½", "colts -3.5"], ["over 45,5", "over 45.5"], ["colts o45.5", "colts over 45.5"], ["colts predictions", "colts"]] as const) expect(text(typed), typed).toEqual(text(plain));
});
