// Dec 26: a decided Kalshi bet has left Kismet's list, and its alert said only "Settled · Yes won" under the alert's own name: never which bet.
import { expect, it, vi } from "vitest";
import { runRules, type Deps } from "@/lib/alerts";
import type { AlertRule } from "@/lib/repo/types";
import type { Market } from "@/lib/types";

const NOW = new Date("2026-12-26T12:00:00Z"), ID = "kalshi:KXNBAGAME-26DEC25SACDEN-DEN";
const rule = (o: Partial<AlertRule>): AlertRule => ({ id: "r", enabled: true, kind: "settled", name: "A saved bet is decided", query: null, market_id: null, side_index: null, threshold: null, channels: [], cooldown_minutes: 60, quiet_hours: null, webhook_url: null, last_fired_at: null, created_at: "", ...o });
const saved = (side_index: 0 | 1, outcome: string) => ({ market_id: ID, side_index, snapshot: { question: "Sacramento at Denver", outcome, closes_at: NOW.getTime() / 1000 - 7_200 } });
const run = async (rules: AlertRule[], list: object[], winner: 0 | 1 | null, market: Market | null = null) => {
  const insert = vi.fn(async (e: object) => ({ id: "e", ...e }));
  await runRules(rules, { repo: { journal: { list: async () => [] }, watchlist: { list: async () => list }, alert_events: { insert }, alert_rules: { update: async () => null } }, kinds: ["settled"], now: NOW, timeZone: "UTC", memory: new Map(),
    fetchMarket: async () => market, fetchSettlement: async () => ({ resolved: true, winner_side_index: winner, closing_prices: [null, null] }) } as unknown as Deps);
  const { title, message } = (insert.mock.calls[0]![0] as { payload: { title: string; message: string } }).payload;
  return [title, message];
};

it("a saved bet is named, and the alert says whether the side that was saved won", async () => {
  expect(await run([rule({})], [saved(0, "Denver")], 0)).toEqual(["Denver to beat Sacramento", "Settled · this bet won"]);
  expect(await run([rule({})], [saved(0, "Denver")], 1)).toEqual(["Denver to beat Sacramento", "Settled · this bet lost"]);
});
it("no winner: still named", async () => {
  expect(await run([rule({})], [saved(0, "Denver")], null)).toEqual(["Denver to beat Sacramento", "Settled · no winner, so each side got part of the money"]);
});
it("not saved, but another alert is on it: that alert's name for the bet", async () => {
  const price = rule({ id: "p", kind: "market_price", name: "Denver to beat Sacramento", market_id: ID, side_index: 0, threshold: 0.5 });
  expect(await run([rule({}), price], [], 0)).toEqual(["Denver to beat Sacramento", "Settled · this bet won"]);
});
it("nothing known about the bet: as before", async () => {
  expect(await run([rule({ market_id: ID, name: "My alert" })], [], 0)).toEqual(["My alert", "Settled · Yes won"]);
});
// Dec 31: decided minutes ago, the bet is still on Kismet's list. The alert then read "NBA · Sacramento at Denver", "Settled · Not Denver won".
it("still listed: the bet by name, and whether theirs won", async () => {
  const listed = { id: ID, category: "sports", niche: "nba", tags: ["nba"], question: "Sacramento at Denver", sides: [{ side_index: 0, outcome: "Denver" }, { side_index: 1, outcome: "Not Denver" }] } as unknown as Market;
  expect(await run([rule({})], [saved(0, "Denver")], 1, listed)).toEqual(["NBA · Denver to beat Sacramento", "Settled · this bet lost"]);
  const price = rule({ id: "p", kind: "market_price", name: "Denver to beat Sacramento: price at 50% or lower", market_id: ID, side_index: 0, threshold: 0.5 });
  expect(await run([rule({}), price], [], 0, listed)).toEqual(["NBA · Denver to beat Sacramento", "Settled · this bet won"]);
  expect(await run([rule({ market_id: ID, name: "My alert" })], [], 1, listed)).toEqual(["NBA · Sacramento at Denver: Denver not to win", "Settled · this side won"]);
  expect(await run([rule({})], [saved(0, "Denver")], null, listed)).toEqual(["NBA · Denver to beat Sacramento", "Settled · no winner, so each side got part of the money"]);
});
