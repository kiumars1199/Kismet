// Jan 2, Polymarket's bets: "chiefs over 24 points", "chiefs to score 24 points" and "how many points will the chiefs score" found nothing, with
// "Chiefs Team Total: O/U 23.5" open: its title never says "points".
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { marketsPage } from "@/lib/data/respond";
import { buildStore } from "@/lib/data/store";
import { FilterState } from "@/lib/filters/state";
import { plainLines } from "@/lib/search/typed";
import type { StoreMarket } from "@/lib/types";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets"), base = file.markets.find((m: { question: string }) => m.question === "Colts vs. Texans");
const bet = (id: string, question: string, sides: [string, string], type: string): StoreMarket => {
  const m = { ...base, id, event_id: "g", niche: "nfl", market_type: type, question, event: "Chiefs vs. Chargers", tags: [], closes_at: file.meta.scanned_at + 72000, hours_to_close: 20,
    sides: base.sides.map((s: object, i: number) => ({ ...s, outcome: sides[i] })) };
  return { ...m, best: m.sides[1] };
};
const ou: [string, string] = ["Over", "Under"];
const list = [...[20.5, 23.5, 26.5, 34.5].map((n) => bet(`c${n}`, `Chiefs Team Total: O/U ${n}`, ou, "totals")), ...[20.5, 24.5].map((n) => bet(`o${n}`, `Chargers Team Total: O/U ${n}`, ou, "totals")),
  bet("half10.5", "Chiefs 1H Team Total: O/U 10.5", ou, "totals"), bet("half24.5", "Chiefs 1H Team Total: O/U 24.5", ou, "totals"), ...[44.5, 46.5].map((n) => bet(`g${n}`, `Chiefs vs. Chargers: O/U ${n}`, ou, "totals"))];
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: { ...file, markets: list }, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);
const page = (q: string) => marketsPage(store, FilterState.parse({ q, view: "markets", group_by_event: false }));
const ids = (q: string) => page(q).rows.map((r) => `${r.market.id} ${r.side.outcome}`).sort();

it("a team's points, by number", () => {
  for (const q of ["chiefs to score 24 points", "chiefs will score 24 points"]) expect(ids(q), q).toEqual(["c23.5 Over"]);
  expect(ids("chiefs under 24 points")).toEqual(["c23.5 Under"]);
  expect(ids("chiefs 1st half over 10 points")).toEqual(["half10.5 Over"]);
});
it("no such number: that team's nearest two, never the other team's or a half's, and it says so", () => {
  expect(ids("chiefs over 24.5 points")).toEqual(["c23.5 Over", "c26.5 Over"]);
  expect(page("chiefs over 24.5 points").search?.relaxed).toMatch(/nearest numbers/);
});
it("more points than one team scores: the game's total", () => {
  expect(ids("chiefs over 45 points")).toEqual(["g44.5 Over", "g46.5 Over"]);
});
it("how many points will they score", () => {
  const got = ids("how many points will the chiefs score?");
  expect(got.length).toBeGreaterThan(3);
  expect(got.every((x) => /^(?:c|half)/.test(x)), got.join()).toBe(true);
});
it("the words around it", () => {
  expect(plainLines("how many points will jokic score")).toBe("jokic points");
  for (const q of ["first team to score", "both teams to score", "mahomes to score a touchdown"]) expect(plainLines(q), q).toBe(q);
});
