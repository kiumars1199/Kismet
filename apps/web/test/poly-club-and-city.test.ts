// Jan 2, Polymarket's bets: "barca" in Check a bet began with "RCD Espanyol de Barcelona to beat Barcelona", All bets had who wins far down for a soccer club,
// "chicago" listed the weather and no team, "eagles niners" began with a spread, and "cowboys alternate spread" found nothing.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { phraseFirst } from "@/lib/check/phrase-first";
import { marketsPage } from "@/lib/data/respond";
import { buildStore } from "@/lib/data/store";
import { FilterState } from "@/lib/filters/state";
import { cityPlace, clubWins } from "@/lib/search/leads";
import { parse } from "@/lib/search/parse";
import { plainLines } from "@/lib/search/typed";
import type { StoreMarket } from "@/lib/types";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets"), base = file.markets.find((m: { question: string }) => m.question === "Colts vs. Texans");
const bet = (id: string, niche: string, event: string, question: string, sides: [string, string], type: string, more: object = {}): StoreMarket => {
  const m = { ...base, id, event_id: event, slug: id, niche, category: niche === "weather" ? "weather" : "sports", market_type: type, question, event, tags: [niche], closes_at: file.meta.scanned_at + 72000, hours_to_close: 20,
    sides: base.sides.map((s: object, i: number) => ({ ...s, outcome: sides[i] })), ...more };
  return { ...m, best: m.sides[1] };
};
const yes: [string, string] = ["Yes", "No"], game = "RCD Espanyol de Barcelona vs. FC Barcelona";
const list = [
  ...[1.5, 2.5, 3.5].map((n) => bet(`by${n}`, "soccer", game, `Spread: FC Barcelona (-${n})`, ["FC Barcelona", "RCD Espanyol de Barcelona"], "spreads")),
  bet("esp", "soccer", game, "Will RCD Espanyol de Barcelona win on 2027-01-02?", yes, "moneyline"), bet("bar", "soccer", game, "Will FC Barcelona win on 2027-01-02?", yes, "moneyline"),
  bet("draw", "soccer", game, `Will ${game} end in a draw?`, yes, "moneyline"),
  ...[40, 42, 44].map((n) => bet(`t${n}`, "weather", "Highest temperature in Chicago on December 31?", `Will the highest temperature in Chicago be between ${n}°F and ${n + 1}°F on December 31?`, yes, "yes/no")),
  bet("bears", "nfl", "Lions vs. Bears", "Lions vs. Bears", ["Lions", "Bears"], "moneyline"), bet("bearsby", "nfl", "Lions vs. Bears", "Spread: Bears (-3.5)", ["Bears", "Lions"], "spreads"),
];
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: { ...file, markets: list }, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);
const ids = (q: string) => marketsPage(store, FilterState.parse({ q, view: "markets", group_by_event: false })).rows.map((r) => `${r.market.id} ${r.side.outcome}`);

it("a soccer club alone: that club to win comes first, not another with its city's name", () => {
  for (const q of ["barca", "barcelona"]) expect(ids(q)[0], q).toBe("bar Yes");
  expect(ids("espanyol")[0]).toBe("esp Yes");
  expect(ids("barcelona spread").every((x) => x.startsWith("by"))).toBe(true);
});
it("a club's own name, and a longer one that holds it", () => {
  const m = (question: string) => ({ question, niche: "soccer", market_type: "moneyline" as const });
  expect(clubWins(m("Will FC Barcelona win on 2027-01-02?"), "barcelona")).toBe(2);
  expect(clubWins(m("Will RCD Espanyol de Barcelona win on 2027-01-02?"), "barcelona")).toBe(1);
  expect(clubWins(m("Will Liverpool FC win on 2027-01-02?"), "barcelona")).toBe(0);
  expect(clubWins(m("Will Barcelona win the league?"), "barcelona")).toBe(0);
});
it("a city with teams: their games first, the weather after; with the word weather, only that", () => {
  const got = ids("chicago").map((x) => x.split(" ")[0]!);
  expect(got.slice(0, 2)).toEqual(["bears", "bearsby"]);
  expect(got).toHaveLength(5);
  expect(ids("chicago weather").every((x) => x.startsWith("t"))).toBe(true);
  expect(parse("london", { cities: ["London"] }).topics).toEqual(["weather"]);
  expect([cityPlace(list[8]!), cityPlace(list[9]!), cityPlace(list[3]!)]).toEqual([0, 3, 1]);
});
it("two names stand together only inside one part of a title", () => {
  expect(phraseFirst(["Spread | vs Eagles | niners", "Eagles niners"], "eagles niners", (x) => x)[0]).toBe("Eagles niners");
});
it("an alternate line is a line", () => {
  expect(plainLines("cowboys alternate spread")).toBe("cowboys spread");
  expect(plainLines("cowboys alt total over 45.5")).toBe("cowboys total over 45.5");
  expect(plainLines("alt right rally")).toBe("alt right rally");
});
