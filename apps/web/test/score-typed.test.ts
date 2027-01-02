// Jan 2: "arsenal 2-0" listed two other Arsenal bets and then "not 2-0", "exact score" began with exact margins, and "chiefs by a touchdown" with who
// scores the first one.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { withoutOdds } from "@/lib/check/typed-odds";
import { marketsPage } from "@/lib/data/respond";
import { buildStore } from "@/lib/data/store";
import { FilterState } from "@/lib/filters/state";
import { plainLines } from "@/lib/search/typed";
import type { StoreMarket } from "@/lib/types";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets"), base = file.markets.find((m: { question: string }) => m.question === "Colts vs. Texans");
const bet = (id: string, question: string, type: string, event: string): StoreMarket => {
  const m = { ...base, id, event_id: id, slug: id, niche: "epl", market_type: type, question, event, tags: [], closes_at: file.meta.scanned_at + 72000, hours_to_close: 20,
    sides: base.sides.map((s: object, i: number) => ({ ...s, outcome: ["Yes", "No"][i] })) };
  return { ...m, best: m.sides[1] };
};
const score = (id: string, home: string, a: number, b: number, away: string) => bet(id, `Exact Score: ${home} ${a} - ${b} ${away}?`, "props", `${home} vs. ${away}`);
const list = [
  score("a20", "Arsenal FC", 2, 0, "Ipswich Town FC"), score("a02", "Arsenal FC", 0, 2, "Ipswich Town FC"), score("a21", "Arsenal FC", 2, 1, "Ipswich Town FC"), score("a12", "Arsenal FC", 1, 2, "Ipswich Town FC"),
  score("s13", "Sunderland AFC", 1, 3, "Liverpool FC"), score("s31", "Sunderland AFC", 3, 1, "Liverpool FC"),
  bet("win", "Will Arsenal FC win on 2027-01-05?", "moneyline", "Arsenal FC vs. Brentford FC"), bet("margin", "Exact Margin: Tie", "props", "BYU vs. Georgia"),
];
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: { ...file, markets: list }, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);
const ids = (q: string) => marketsPage(store, FilterState.parse({ q, view: "markets", group_by_event: false })).rows.map((r) => `${r.market.id} ${r.side.outcome}`);

it("a score is that bet's Yes, the team named first with the first number", () => {
  for (const q of ["arsenal 2-0", "arsenal 2 - 0", "arsenal beat ipswich 2-0", "ipswich 0-2 arsenal", "arsenal win 2–0"]) expect(ids(q), q).toEqual(["a20 Yes"]);
  expect(ids("arsenal 0-2")).toEqual(["a02 Yes"]);
  expect(ids("arsenal lose 2-1")).toEqual(["a12 Yes"]);
  expect(ids("liverpool 3-1")).toEqual(["s13 Yes"]);
});
it("\"exact score\" and \"correct score\" are those bets, not exact margins", () => {
  for (const q of ["exact score", "correct score"]) { expect(ids(q).length, q).toBe(6); expect(ids(q).join(), q).not.toContain("margin"); }
  expect(ids("correct score arsenal").length).toBe(4);
});
it("a margin in touchdowns or a field goal is that many points", () => {
  for (const [q, line] of [["chiefs by a touchdown", "chiefs -6.5"], ["chiefs win by a td", "chiefs -6.5"], ["chiefs by two touchdowns", "chiefs -13.5"], ["chiefs by 2 tds", "chiefs -13.5"], ["chiefs to win by a field goal", "chiefs -2.5"]] as const) expect(plainLines(q), q).toBe(line);
  for (const q of ["kelce touchdown", "first touchdown by a tight end", "chiefs lose by a touchdown"]) expect(plainLines(q), q).toBe(q);
});
it("a score no bet has leaves no dash behind in the words searched instead", () => { expect(withoutOdds("chiefs 10-7")).toBe("chiefs"); });
