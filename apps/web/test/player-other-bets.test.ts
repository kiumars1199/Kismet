// Jan 2: "jokic rebounds", with only his points open, and "derrick henry 100 yards", with nothing near 100, found nothing in Check a bet; All bets had the first
// of the two empty too. Now that player's (or team's) other bets, and All bets says so.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { onPlayer, withoutStat } from "@/lib/check/without-number";
import { marketsPage } from "@/lib/data/respond";
import { buildStore } from "@/lib/data/store";
import { FilterState } from "@/lib/filters/state";
import type { StoreMarket } from "@/lib/types";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets"), base = file.markets.find((m: { question: string }) => m.question === "Colts vs. Texans");
const bet = (id: string, niche: string, event: string, question: string, sides: [string, string], type: string): StoreMarket => {
  const m = { ...base, id, event_id: event, slug: id, niche, market_type: type, question, event, tags: [], closes_at: file.meta.scanned_at + 72000, hours_to_close: 20, sides: base.sides.map((s: object, i: number) => ({ ...s, outcome: sides[i] })) };
  return { ...m, best: m.sides[1] };
};
const list = [
  bet("jok", "nba", "Nuggets vs. Timberwolves", "Nikola Jokić: Points O/U 24.5", ["Yes", "No"], "props"), bet("sga", "nba", "Heat vs. Thunder", "Shai Gilgeous-Alexander: Points O/U 24.5", ["Yes", "No"], "props"),
  ...[39.5, 49.5].map((n) => bet(`hen${n}`, "nfl", "Ravens vs. Bengals", `Derrick Henry: Rushing Yards O/U ${n}`, ["Over", "Under"], "props")),
  bet("heat", "nba", "Heat vs. Thunder", "Heat vs. Thunder", ["Heat", "Thunder"], "moneyline"), bet("long", "politics", "Longest shutdown", "Will this be the longest shutdown ever?", ["Yes", "No"], "yes/no"),
];
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: { ...file, markets: list }, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));
vi.mock("@/lib/data/store", async (real) => ({ ...(await real<object>()), getStoreFor: async () => store }));
const all = (q: string) => marketsPage(store, FilterState.parse({ q, view: "markets", group_by_event: false }));
const ids = (q: string) => all(q).rows.map((r) => r.market.id).sort();

it("All bets: that player's or team's other bets, and it says so", () => {
  expect(ids("jokic rebounds")).toEqual(["jok"]);
  expect(all("jokic rebounds").search?.relaxed).toBe("No bet in this list matches “jokic rebounds” right now. Showing “jokic” instead.");
  expect(ids("jokic 10 assists")).toEqual(["jok"]);
  expect(ids("sga rebounds")).toEqual(["sga"]);
  expect(ids("heat sacks")).toContain("heat");
  expect(all("jokic points").search?.relaxed).toBeFalsy();
});
it("no player or team of that name: nothing, not any title with the word", () => {
  for (const q of ["longest touchdown", "lebron points", "last touchdown"]) expect(ids(q), q).toEqual([]);
});
it("Check a bet finds the same", async () => {
  const { GET } = await import("@/app/api/check/search/route");
  const ask = async (q: string) => ((await (await GET(new Request(`https://x.test/api/check/search?q=${encodeURIComponent(q)}&kalshi=1`))).json()) as { markets: { id: string }[] }).markets.map((m) => m.id).sort();
  expect(await ask("jokic rebounds")).toEqual(["jok"]);
  expect(await ask("derrick henry 100 yards")).toEqual(["hen39.5", "hen49.5"]);
  expect(await ask("longest touchdown")).toEqual([]);
});
it("the words let go", () => {
  for (const [q, name] of [["jokic rebounds", "jokic"], ["mahomes passing tds", "mahomes"], ["haaland to score", "haaland"], ["salah anytime scorer", "salah"], ["lebron triple double", "lebron"], ["liverpool clean sheet?", "liverpool"]] as const) expect(withoutStat(q), q).toBe(name);
  for (const q of ["jokic", "points", "chiefs chargers", "bitcoin 100k"]) expect(withoutStat(q), q).toBeUndefined();
  expect(onPlayer([{ market: { question: "Exact Score: Brentford 0 - 3 Arsenal" } }], "score")).toBe(false);
});
