// Jan 1, Polymarket's bets: "nyk", "lal" and other scoreboard names found nothing, and "ohio state" on Parlay began with Ohio against North Dakota State.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { fullTeams, phraseFirst } from "@/lib/check/phrase-first";
import { namedSides } from "@/lib/check/named-side";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";
import { parse } from "@/lib/search/parse";
import type { StoreMarket } from "@/lib/types";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets"), colts = file.markets.find((m: { question: string }) => m.question === "Colts vs. Texans");
const game = (id: string, a: string, b: string, niche: string, hours: number): StoreMarket => ({ ...colts, id, event_id: id, niche, question: `${a} vs. ${b}`, event: `${a} vs. ${b}`, tags: [], closes_at: file.meta.scanned_at + hours * 3600, hours_to_close: hours,
  sides: colts.sides.map((s: object, i: number) => ({ ...s, outcome: [a, b][i] })) });
const list = [game("o", "Ohio", "North Dakota State", "cfb", 20), game("os", "Ohio State", "Northwestern", "cfb", 40), game("nyk", "Knicks", "Suns", "nba", 30)].map((m) => ({ ...m, best: m.sides[1]! }));
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: { ...file, markets: list }, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);

it("a code is its team, on its own side", () => {
  expect(parse("nyk").text).toEqual(["new", "york", "knicks"]);
  expect(parse("lac").text).toEqual(["lac"]);   // the Clippers or the Chargers
  expect(searchParlayBets(store, "nyk", undefined, "polymarket")[0]!.title).toBe("Knicks to beat Suns");
  expect(namedSides([{ market: list[2]!, side: list[2]!.sides[1]! }], "nyk", "new york knicks")[0]!.side.outcome).toBe("Knicks");
});
it("the words together before the words apart", () => expect(searchParlayBets(store, "ohio state", undefined, "polymarket")[0]!.title).toMatch(/^Ohio State/));
it("a game holds its teams' full names", () => {
  expect(fullTeams(list[2]!)).toMatch(/new york knicks/i);
  expect(phraseFirst(["signing New York Knicks", "other"], "new york knicks", (x) => x)[0]).toMatch(/^signing/);
});
