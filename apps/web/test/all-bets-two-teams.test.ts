// Dec 31: "ravens and chiefs" on All bets found nothing on Polymarket's bets. No one bet has both teams: who wins each one's games. On the fixture's games.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { marketsPage } from "@/lib/data/respond";
import { buildStore } from "@/lib/data/store";
import { FilterState } from "@/lib/filters/state";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets");
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: file, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);
const page = (q: string, more: object = {}) => marketsPage(store, FilterState.parse({ q, view: "markets", win_prob_min: 0, ...more }));
const events = (q: string, more?: object) => page(q, more).rows.map((r) => r.market.event);

it("each team's game, in the order typed, grouped or not", () => {
  for (const group_by_event of [true, false]) {
    expect(events("colts and norway", { group_by_event })).toEqual(["Colts vs. Texans", "Denmark vs. Norway"]);
    expect(events("norway or colts", { group_by_event })).toEqual(["Denmark vs. Norway", "Colts vs. Texans"]);
  }
  const p = page("colts and norway", { group_by_event: true });
  expect([p.total, p.pages, p.groups!.map((g) => g.start)]).toEqual([2, 1, [0, 1]]);
  expect(p.facets.topics["sports.nfl"]).toBe(1);
});
it("a name nobody knows: nothing, as before", () => expect(page("colts and nosuchteam").total).toBe(0));
it("a game two of them play is listed once", () => expect(events("colts, texans, norway")).toEqual(["Colts vs. Texans", "Denmark vs. Norway"]));
