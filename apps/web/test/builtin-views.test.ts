// Dec 24: the built-in choices of an alert and a dashboard panel. They asked for the model's picks or a positive edge; with no pick in the scan
// (today's real state) "Most likely right now", the default for a new alert, could never match a bet.
import { describe, expect, it, vi } from "vitest";
import { runRules } from "@/lib/alerts";
import { rangePays } from "@/lib/betFigures";
import { buildStore, loadRaw } from "@/lib/data/store";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import { parse } from "@/lib/filters/url";
import { LocalRepo } from "@/lib/repo/local";
import type { AlertRule, Preset } from "@/lib/repo/types";
import { allViews, inBarOrder, onHomeVenue, viewById } from "@/lib/views";

const base = buildStore(await loadRaw());
const store = { ...base, meta: { ...base.meta, tiers: { best: 0, edge: base.meta.tiers?.edge ?? 0 } }, flags: base.flags.map((m) => ({ ...m, tier: "edge" as const })) };   // no pick, as live
const rows = (f: FilterState) => apply(store, { ...f, venue: "all", group_by_event: false, page_size: 50 }).rows;

describe("built-in views", () => {
  it("the old default matched nothing when the scan has no pick; the new one lists bets, most likely first", () => {
    expect(rows(parse("view=flags&vd=worth it,thin&wp=0.4&s=roi.desc"))).toHaveLength(0);
    const now = rows(viewById("builtin:best", [])!.state);
    expect(now.length).toBeGreaterThan(5);
    expect(now.every((r) => (rangePays(r.market, r.side) ?? 0) >= 1.1)).toBe(true);   // the payout as printed; never a 99% bet that pays 1.01x
    expect(rows(viewById("builtin:closing", [])!.state).every((r) => r.market.closes_at - base.meta.scanned_at <= 6 * 3600 + 60)).toBe(true);
    expect(rows(viewById("builtin:nfl-fav", [])!.state).length).toBeGreaterThan(0);
  });
  it("every one but All markets reads Today's list on Today's own site, and a retired one still opens", () => {
    for (const v of allViews([]).filter((x) => x.id !== "builtin:all")) expect(onHomeVenue(viewById(v.id, [])!.state), v.name).toMatchObject({ view: "flags", strict_tier: true, venue: "kalshi", pays_min: 1.1, sort: { key: "win_prob", dir: "desc" } });
    expect(onHomeVenue(viewById("builtin:all", [])!.state).venue).toBe("all");
    expect(allViews([]).some((v) => v.id === "builtin:capacity")).toBe(false);
    expect(viewById("builtin:capacity", [])).not.toBeNull();
    expect(new Set(allViews([]).map((v) => v.name)).size).toBe(allViews([]).length);
  });
  it("an alert saved with the old filters asks for the view as it is now; your own saved view is left as you saved it", async () => {
    const fetchMarkets = vi.fn(async () => ({ total: 0, page: 1, page_size: 50, pages: 1, rows: [], facets: {} as never, scanned_at: 0 }) as never);
    const rule = (query: object): AlertRule => ({ id: "r", name: "n", enabled: true, kind: "preset_match", query: query as never, market_id: null, side_index: null, threshold: 1, channels: [], webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null, created_at: "" });
    const deps = { repo: new LocalRepo(), timeZone: "UTC", memory: new Map(), fetchMarkets, fetchMarket: async () => null, fetchBook: async () => null };
    await runRules([rule({ view: "flags", verdicts: ["worth it", "thin"], win_prob_min: 0.4, _view: "builtin:best" })], deps);
    expect(fetchMarkets).toHaveBeenLastCalledWith(expect.objectContaining({ strict_tier: true, venue: "kalshi", sort: { key: "win_prob", dir: "desc" } }));
    expect((fetchMarkets.mock.lastCall as unknown as [FilterState])[0].verdicts).toBeUndefined();
    await runRules([rule({ view: "markets", win_prob_min: 0.7, _view: "my-own" })], deps);
    expect(fetchMarkets).toHaveBeenLastCalledWith(expect.objectContaining({ view: "markets", win_prob_min: 0.7, venue: "all" }));
  });
});

it("saved views are in the order of their own bar, however the browser holds them (Dec 30)", () => {
  const view = (id: string, position: number) => ({ id, name: id, emoji: null, query: {}, is_default: false, position }) as unknown as Preset;
  const held = [view("third", 2), view("first", 0), view("second", 1)];
  expect(inBarOrder(held).map((p) => p.id)).toEqual(["first", "second", "third"]);
  expect(allViews(held).slice(-3).map((v) => v.id)).toEqual(["first", "second", "third"]);
  expect(held[0]!.id).toBe("third");
});
