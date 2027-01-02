// Dec 29: "+3 more in this event" on All bets counts the bets that match the list. Opened, it added every bet of the event at a price that fits.
import { expect, it, vi } from "vitest";

vi.mock("@/lib/auth/server", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/server")>()), authEnabled: () => false, getUser: async () => null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));
const { buildStore, loadRaw } = await import("@/lib/data/store");
const { eventBody, listedIn } = await import("@/lib/data/respond");
const { apply } = await import("@/lib/filters/apply");
const { FilterState } = await import("@/lib/filters/state");
const store = buildStore(await loadRaw());

it.each([
  ["as it opens", {}], ["any chance", { win_prob_min: 0 }], ["soonest first", { win_prob_min: 0, sort: { key: "closes", dir: "asc" } }], ["the No sides", { win_prob_min: 0, side: "no" }],
  ["a small spread", { win_prob_min: 0, spread_max: 0.02 }], ["one kind of bet", { win_prob_min: 0, market_types: ["totals"] }], ["a search", { win_prob_min: 0, q: "first" }], ["a payout", { pays_min: 2 }],
] as const)("%s: the bets it opens are the ones it counted, and start with the ones shown", (_, patch) => {
  const f = FilterState.parse(patch);
  const groups = apply(store, f).groups!.filter((g) => g.size > g.rows.length);
  for (const g of groups) {
    const listed = listedIn(store, eventBody(store, store.byEvent.get(g.event_id)!)!, f).map((x) => `${x.id}/${x.side_index}`);
    expect(listed.length, g.event).toBe(g.size);
    expect(listed.slice(0, g.rows.length), g.event).toEqual(g.rows.map((r) => `${r.market.id}/${r.side.side_index}`));
  }
  expect(groups.length).toBeGreaterThan(0);
});

it("a search that finds some of an event's bets opens only those", () => {
  const f = FilterState.parse({ win_prob_min: 0, q: "first" });
  const g = apply(store, f).groups!.find((x) => x.size > x.rows.length)!, body = eventBody(store, store.byEvent.get(g.event_id)!)!;
  expect([listedIn(store, body, f).length, body.markets.length]).toEqual([6, 17]);
});
