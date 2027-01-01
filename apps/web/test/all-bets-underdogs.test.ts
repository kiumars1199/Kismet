// Jan 1: "nfl underdogs" on All bets listed quarters and players' stats of Polymarket's: the teams to win, as Kalshi's list has them. On the fixture's games.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { marketsPage } from "@/lib/data/respond";
import { buildStore } from "@/lib/data/store";
import { FilterState } from "@/lib/filters/state";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets");
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: file, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);
const list = (q: string) => marketsPage(store, FilterState.parse({ q, view: "markets", group_by_event: false })).rows.map((r) => `${r.market.question} ${r.side.outcome} ${r.side.ask! <= 0.5}`);

it("the one game's underdog, and its favorite", () => {
  const [dog, ...a] = list("nfl underdogs"), [fav, ...b] = list("nfl favorites");
  expect([a, b]).toEqual([[], []]);
  expect(dog).toMatch(/^Colts vs\. Texans \w+ true$/);
  expect(fav).toMatch(/^Colts vs\. Texans \w+ false$/);
});
it("with a kind of bet named, that kind, as before", () => expect(list("nfl underdogs spread").every((x) => /Spread/.test(x))).toBe(true));
it("words no team fits list as before", () => expect(list("bitcoin favorites").length).toBe(marketsPage(store, FilterState.parse({ q: "bitcoin", side: "favorite", view: "markets", group_by_event: false })).rows.length));
