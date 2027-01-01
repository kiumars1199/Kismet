// Dec 30: how people ask for a kind of bet. Each of these was looked for word by word in the bets' titles.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { describe as line, parse } from "@/lib/search/parse";
import type { KalshiIndexFile } from "@/lib/types";

const read = (q: string) => { const p = parse(q, { now: Date.UTC(2026, 11, 30, 16), tz: "America/New_York" }); return [line(p), p.text.join(" ")]; };

it.each([
  ["$10 to win 50", "Pays ~5x"], ["10 to win $100", "Pays ~10x"], ["turn 10 into 100", "Pays ~10x"], ["bet $1,000 to win $1,500", "Pays ~1.5x"], ["20 dollars to win 60 dollars", "Pays ~3x"],
  ["pays 2", "Pays ~2x"], ["pays 1.5", "Pays ~1.5x"], ["pays over 3", "Pays 3x+"], ["bets that pay double", "Pays ~2x"], ["pays triple", "Pays ~3x"], ["10 times my money", "Pays ~10x"], ["plus money", "Pays 2x+"],
  ["low risk", "Likely (80%+)"], ["least risky bets", "Likely (80%+)"], ["heavy favorites", "Likely (80%+)"], ["high win rate", "Likely (80%+)"],
  ["risky bets", "Long shots (under 40%)"], ["high risk", "Long shots (under 40%)"], ["huge payouts", "Biggest payout first"],
  ["closing today", "Closes today"], ["closes tonight", "Closes tonight"], ["ending tomorrow", "Closes tomorrow"], ["starts in 2 hours", "Closes in 2h"],
])("%s: %s", (q, label) => expect(read(q)).toEqual([label, ""]));

it("with a team, only the team is looked for", () => {
  expect(read("chiefs $10 to win 50")).toEqual(["Chiefs · Pays ~5x", "chiefs"]);
  expect(read("nba closing today")).toEqual(["NBA · Closes today", ""]);
});

it.each([
  ["texans to win", "texans"], ["chiefs by 2 to 1", "chiefs 2 1"], ["bitcoin 100000", "100000"], ["war ends in 2027", "war ends 2027"], ["ceasefire ends", "ceasefire ends"], ["closing price", "closing price"],
])("%s keeps its words", (q, words) => expect(read(q)[1]).toBe(words));
it("what was read before is read the same", () => {
  expect(read("5 to 1 odds")[0]).toBe("Pays ~6x");
  expect(read("pays 2x")[0]).toBe("Pays ~2x");
  expect(read("pays 2 to 1 odds")[0]).toBe("Pays ~3x");
  expect(read("closing soon")[0]).toBe("Closing soon first");
  expect(read("pays 2-3x")[0]).toBe("Pays 2–3x");
});
it("All bets lists the bets asked for", () => {
  const now = 1_800_000_000, row = (t: string, title: string, side: string, ask: number, start: number) => [t, title, side, "sports.nba", "KXNBAGAME", ask - 1, ask, null, 1000, start + 900_000, start];
  const rows = [row("KXNBAGAME-27JAN15LACSAS-SAS", "Clippers at Spurs", "Spurs", 90, now + 3600), row("KXNBAGAME-27JAN15LACSAS-LAC", "Clippers at Spurs", "Clippers", 19, now + 3600), row("KXNBAGAME-27JAN20BOSNYK-BOS", "Boston at New York", "Boston", 49, now + 5 * 86_400)];
  const list = indexFromFile({ meta: { fetched_at: now }, rows } as unknown as KalshiIndexFile), names = (q: string) => searchKalshi(list, { q, page: 1, page_size: 50 }, now).rows.map((r) => r.subtitle).sort();
  expect(names("low risk")).toEqual(["Spurs"]);
  expect(names("$10 to win 50")).toEqual(["Clippers"]);
  expect(names("pays 2")).toEqual(["Boston"]);
  expect(names("closing today")).toEqual(["Clippers", "Spurs"]);
});
