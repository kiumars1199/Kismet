// Dec 26: "A bet is decided" asked about saved bets and bets with another alert, but never about the ones logged with "I placed this".
import { expect, it, vi } from "vitest";
import { placedIds, runRules, type Deps } from "@/lib/alerts";
import type { AlertRule, JournalEntry } from "@/lib/repo/types";
import type { Market } from "@/lib/types";

const NOW = new Date("2026-12-26T12:00:00Z"), ID = "kalshi:KXNBAGAME-26DEC25SACDEN-DEN";
const rule = (o: Partial<AlertRule> = {}): AlertRule => ({ id: "r", enabled: true, kind: "settled", name: "A bet is decided", query: null, market_id: null, side_index: null, threshold: null, channels: [], cooldown_minutes: 60, quiet_hours: null, webhook_url: null, last_fired_at: null, created_at: "", ...o });
const bet = (o: Partial<JournalEntry> = {}) => ({ id: "j", market_id: ID, side_index: 0, question: "Sacramento at Denver", outcome: "Denver", result: null, settled_at: null, ...o }) as JournalEntry;
const run = async (journal: JournalEntry[], { winner = 0 as 0 | 1 | null, r = rule(), told = [] as string[], market = null as Market | null } = {}) => {
  const insert = vi.fn(async (e: object) => ({ id: "e", ...e })), asked: string[] = [];
  await runRules([r], { repo: { journal: { list: async () => journal }, watchlist: { list: async () => [] }, alert_events: { insert }, alert_rules: { update: async () => null } }, now: NOW, timeZone: "UTC", memory: new Map(), told: new Set(told),
    fetchMarket: async () => market, fetchSettlement: async (id: string) => { asked.push(id); return { resolved: true, winner_side_index: winner, closing_prices: [null, null] }; } } as unknown as Deps);
  return { said: insert.mock.calls.map(([e]) => { const p = (e as { payload: { title: string; message: string } }).payload; return [p.title, p.message]; }), asked };
};

it("a placed bet that is decided is told, by name, won or lost", async () => {
  expect((await run([bet()])).said).toEqual([["Denver to beat Sacramento", "Settled · your bet won"]]);
  expect((await run([bet()], { winner: 1 })).said).toEqual([["Denver to beat Sacramento", "Settled · your bet lost"]]);
  const listed = { niche: "nba", question: "x", sides: [{ outcome: "a" }, { outcome: "b" }] } as unknown as Market;
  expect((await run([bet()], { market: listed })).said).toEqual([["Denver to beat Sacramento", "Settled · your bet won"]]);
});
it("a Kalshi parlay by its own name; a bet typed in by hand is never asked about", async () => {
  const { said, asked } = await run([bet({ market_id: "kalshi-KXMVE-1", question: "Parlay · 2 bets: A + B", outcome: "All win" }), bet({ market_id: "own-1" }), bet({ market_id: "combo-1" })]);
  expect(said).toEqual([["Parlay · 2 bets: A + B", "Settled · your bet won"]]);
  expect(asked).toEqual(["kalshi-KXMVE-1"]);
});
it("told once; one My bets settled earlier today is still told, one from last week is not", async () => {
  expect((await run([bet()], { told: [`r|${ID}`] })).said).toEqual([]);
  expect((await run([bet({ result: "won", settled_at: "2026-12-26T09:00:00Z" })])).said).toHaveLength(1);
  expect((await run([bet({ result: "won", settled_at: "2026-12-19T09:00:00Z" })])).said).toEqual([]);
});
it("an alert on one bet says nothing about the others", async () => {
  expect((await run([bet()], { r: rule({ market_id: "kalshi:KXOTHER-1", name: "Other" }) })).asked).toEqual(["kalshi:KXOTHER-1"]);
});
it("both sides placed: says which side won, and of which bet", async () => {
  const both = [bet(), bet({ side_index: 1, outcome: "Not Denver" })];
  expect((await run(both)).said).toEqual([["Denver to beat Sacramento", "Settled · this side won"]]);
  expect((await run(both, { winner: 1 })).said).toEqual([["Sacramento at Denver: Denver not to win", "Settled · this side won"]]);
});
it("many open bets: ten a run, and every one gets its turn", () => {
  const rows = Array.from({ length: 35 }, (_, i) => bet({ market_id: `kalshi:KX-${i}` })), seen = new Set<string>();
  for (let i = 0; i < 35; i++) { const ids = placedIds(rows, new Date(NOW.getTime() + i * 600_000)); expect(ids).toHaveLength(10); ids.forEach((x) => seen.add(x)); }
  expect(seen.size).toBe(35);
});
