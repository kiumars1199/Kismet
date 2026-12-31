// Dec 31: "kansas city chiefs" on Parlay began with "Tyreek Hill to sign with the Kansas City Chiefs" (1%): the game is called "Chiefs vs. Chargers", so it was
// ranked as if only part of the name fitted.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets"), game = file.markets.find((m: { question: string }) => m.question === "Colts vs. Texans");
const signing = { ...game, id: "signing", event_id: "next-team", event: "Pro Football: Tyreek Hill Next Team", question: "Will Tyreek Hill sign with the Indianapolis Colts in 2026?", closes_at: file.meta.scanned_at + 86_400,
  url: "https://polymarket.com/event/next-team", sides: game.sides.map((s: object, i: number) => ({ ...s, outcome: ["Yes", "No"][i] })) };
signing.best = signing.sides[game.best.side_index];
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: { ...file, markets: [game, signing] }, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);

it.each(["colts", "indianapolis colts", "indy colts"])("%s: the game first, then the signing", (q) => {
  const t = searchParlayBets(store, q, undefined, "polymarket").map((b) => b.title);
  expect(t[0]).toMatch(/^(Colts|Texans) to beat/);
  expect(t.some((x) => /Tyreek Hill/.test(x))).toBe(true);
});
