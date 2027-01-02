// Dec 29: "bulls" in the search box offered the Bills, a letter off, above the Bulls' own game tonight on Kalshi.
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import type { indexFromKalshi } from "@/lib/data/kalshi-index";
import { buildSearch } from "@/lib/search/index";
import type { StoreMarket } from "@/lib/types";

const m = (id: string, event: string, a: string, b: string) => ({ id, question: event, event, sides: [{ outcome: a }, { outcome: b }], tags: [], niche: "nfl", category: "sports", market_type: "moneyline", derived: {} }) as unknown as StoreMarket;

const poly = buildSearch([m("1", "Bills vs. Dolphins", "Bills", "Dolphins")], new Map());
const names = (q: string, guess: boolean) => poly.entities(q, 3, guess).map((e) => e.name);

it("a name a letter off is offered only as a guess", () => {
  expect(names("bulls", true)).toEqual(["Bills"]);
  expect(names("bulls", false)).toEqual([]);
  expect(names("bills", false)).toEqual(["Bills"]);
  expect([poly.has("bulls"), poly.has("bills"), poly.has("bil"), poly.has("%")]).toEqual([false, true, true, false]);
});

const SCAN = 1795111601;
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const state = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows: state.rows, fetchedAt: SCAN }) }));
const { GET } = await import("@/app/api/suggest/route");
const { _resetKalshiHome } = await import("@/lib/data/kalshi-home");
const row = (ticker: string, title: string, label: string, ask: number): Tuple => [ticker, title, label, "sports.nba", ticker.split("-")[0], ask - 1, ask, ask, 1000, SCAN + 36000] as unknown as Tuple;
beforeEach(() => { vi.stubEnv("KALSHI_DATA_PERMISSION", "true"); _resetKalshiHome(); });
afterAll(() => { vi.unstubAllEnvs(); });
const offered = async (q: string) => ((await (await GET(new Request(`http://test/api/suggest?q=${q}`))).json()) as { entities: { name: string }[]; markets: { question: string }[] });

it("the search box: a team Kalshi has is not taken for another's slip, a real slip still is", async () => {
  state.rows = [];
  const slip = (await offered("celtiks")).entities.map((e) => e.name);
  expect(slip).toEqual(["Celtics"]);
  // Kalshi has a bet with that very word: nothing to guess
  state.rows = [row("KXNBAGAME-26DEC22AAABBB-AAA", "Celtiks vs Atlanta", "Celtiks", 60)];
  _resetKalshiHome();
  const b = await offered("celtiks");
  expect([b.entities, b.markets[0]?.question]).toEqual([[], "Celtiks to beat Atlanta"]);
});
