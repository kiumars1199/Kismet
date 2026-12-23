// UI v2 Alerts: at most 5 alerts a day per user, enforced on the server where alerts are sent; the five preset toggles are ordinary rules;
// the Monday summary fires once. No network: the market source is a mock.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MarketsResponse } from "@/lib/api";
import type { Market, Side } from "@/lib/types";
import { fakeSupabase } from "./fakeSupabase";
import { ALERTS_PER_DAY, PRESETS, addPhone, newTarget, presetOf, presetRow } from "@/lib/alerts-presets";
import { isoWeek } from "@/lib/alerts";

const sendEmail = vi.fn(async (_e: { subject: string; text: string }) => ({ sent: true }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<typeof import("@/lib/email")>()), sendEmail: (e: { subject: string; text: string }) => sendEmail(e) }));
vi.mock("@/lib/alerts-push", () => ({ pushConfigured: () => false, sendPush: async () => "sent" }));
const { runServerAlerts } = await import("@/lib/alerts-server");

const side = (i: 0 | 1): Side => ({
  side_index: i, outcome: i ? "No" : "Jaguars", ask: 0.72, mid: 0.715, fee: 0.01, win_prob: 0.79, win_prob_low: 0.76,
  edge: 0.06, edge_low: 0.03, roi_pct: 7.2, model_level: "nmt", model_neff: 800, model_events: 190,
});
const market = (id: string): Market => ({
  id, question: `Q ${id}`, event: "E", event_id: "ev1", slug: "s", url: "u", tokens: ["t0", "t1"], category: "sports", niche: "nfl",
  market_type: "moneyline", tags: [], hours_to_close: 30, closes_at: 1795370400, horizon_h: 24, volume: 1, liquidity: 1, spread: 0.01,
  validated: true, backtest: null, sides: [side(0), side(1)], best: side(0),
});
const ids = Array.from({ length: 9 }, (_, i) => `m${i}`);
const page = (): MarketsResponse => ({ total: 9, page: 1, page_size: 50, pages: 1, rows: ids.map((id) => ({ market: market(id), side: side(0) })) as never, facets: {} as never });
const src = { fetchMarkets: async () => page(), fetchMarket: async (id: string) => market(id), fetchBook: async () => null };
const MONDAY = new Date("2026-11-16T12:00:00Z");   // a Monday
const rule = (id: string, o: Record<string, unknown> = {}) => ({
  id, user_id: "u1", name: id, enabled: true, kind: "preset_match", query: { view: "flags" }, market_id: null, side_index: null,
  threshold: 10, channels: [], webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null, created_at: "", ...o,
});
const db = (rules: Record<string, unknown>[], events: Record<string, unknown>[] = [], journal: Record<string, unknown>[] = []) =>
  fakeSupabase({ alert_rules: rules, profiles: [{ user_id: "u1", timezone: "UTC", odds_format: "cents" }], subscriptions: [{ user_id: "u1", tier: "pro" }], alert_events: events, watchlist: [], journal, push_subscriptions: [] }, { u1: "t@example.test" });

beforeEach(() => vi.stubEnv("UNSUBSCRIBE_SECRET", "s"));

describe("daily cap", () => {
  it("is 5", () => expect(ALERTS_PER_DAY).toBe(5));
  it("one rule that matches 9 markets sends 5, not 9", async () => {
    const d = db([rule("a")]);
    await runServerAlerts(d as never, src, MONDAY);
    expect(d.tables.alert_events).toHaveLength(5);
  });
  it("counts what was already sent today, across rules", async () => {
    const today = MONDAY.toISOString();
    const earlier = Array.from({ length: 3 }, (_, i) => ({ id: `e${i}`, user_id: "u1", rule_id: "x", market_id: `z${i}`, dedupe_key: `k${i}`, fired_at: today, sent_channels: [] }));
    const d = db([rule("a"), rule("b")], earlier);
    await runServerAlerts(d as never, src, MONDAY);
    expect(d.tables.alert_events).toHaveLength(5);   // 3 already + 2 more, then it stops
  });
  it("a Monday that already used the cap still gets the weekly summary (once)", async () => {
    const today = MONDAY.toISOString();
    const full = Array.from({ length: 5 }, (_, i) => ({ id: `e${i}`, user_id: "u1", rule_id: "x", market_id: `z${i}`, dedupe_key: `k${i}`, fired_at: today, sent_channels: [] }));
    const d = db([rule("a"), rule("w", { kind: "weekly_results", query: {} })], full);
    await runServerAlerts(d as never, src, MONDAY);
    const rows = d.tables.alert_events as { rule_id: string }[];
    expect(rows.filter((r) => r.rule_id === "a")).toHaveLength(0);   // the cap still holds for everything else
    expect(rows.filter((r) => r.rule_id === "w")).toHaveLength(1);
    await runServerAlerts(d as never, src, MONDAY);
    expect((d.tables.alert_events as { rule_id: string }[]).filter((r) => r.rule_id === "w")).toHaveLength(1);
  });
  it("yesterday's alerts don't count", async () => {
    const old = Array.from({ length: 5 }, (_, i) => ({ id: `e${i}`, user_id: "u1", rule_id: "x", market_id: `z${i}`, dedupe_key: `k${i}`, fired_at: "2026-11-15T12:00:00.000Z", sent_channels: [] }));
    const d = db([rule("a")], old);
    await runServerAlerts(d as never, src, MONDAY);
    expect(d.tables.alert_events!.length).toBe(5 + 5);
  });
});

describe("fail closed", () => {
  it("a failed count of today's alerts sends nothing", async () => {
    const d = db([rule("a")]);
    // the head count of today's alerts fails; every other query works
    type Loose = { from: (t: string) => Record<string, (...a: unknown[]) => unknown> };
    const loose = d as unknown as Loose;
    const from = loose.from.bind(d);
    loose.from = (t: string) => {
      const q = from(t);
      if (t !== "alert_events") return q;
      const sel = q.select!;
      q.select = (...a: unknown[]) => (a[1] as { count?: string } | undefined)?.count
        ? { eq: () => ({ gte: () => Promise.resolve({ data: null, count: null, error: { message: "down" } }) }) }
        : sel(...a);
      return q;
    };
    await runServerAlerts(d as never, src, MONDAY);
    expect(d.tables.alert_events).toHaveLength(0);
  });
});

describe("price moves on saved bets", () => {
  const moveRule = (o: Record<string, unknown> = {}) => rule("p", { kind: "edge_change", threshold: 0, query: { _preset: "price_moves" }, ...o });
  const book = (roiAbove: boolean) => ({ ...src, fetchBook: async () => ({ book_ok: true, best_ask: 0.7, fee_at_ask: 0.01, net_edge: roiAbove ? 0.05 : -0.05 }) as never });
  it("a cold first look only records the state, it never fires", async () => {
    const d = db([moveRule()]);
    d.tables.watchlist!.push({ user_id: "u1", market_id: "m1" });
    await runServerAlerts(d as never, book(true), MONDAY);
    expect(d.tables.alert_events).toHaveLength(0);
    expect((d.tables.alert_rules![0]!.query as { _state: Record<string, boolean> })._state).toEqual({ m1: true });
  });
  it("warm (state stored on the rule): a crossing fires once, with the new state in the event", async () => {
    const d = db([moveRule({ query: { _preset: "price_moves", _state: { m1: true } } })]);
    d.tables.watchlist!.push({ user_id: "u1", market_id: "m1" });
    await runServerAlerts(d as never, book(false), MONDAY);
    expect(d.tables.alert_events).toHaveLength(1);
    expect((d.tables.alert_events![0]!.payload as { above: boolean }).above).toBe(false);
    await runServerAlerts(d as never, book(false), new Date(MONDAY.getTime() + 2 * 3_600_000));   // no change: nothing
    expect(d.tables.alert_events).toHaveLength(1);
  });
  it("warm from past events: the last event's state is the baseline", async () => {
    const past = [{ id: "e1", user_id: "u1", rule_id: "p", market_id: "m1", dedupe_key: "old", fired_at: "2026-11-10T00:00:00.000Z", sent_channels: [], payload: { above: false } }];
    const d = db([moveRule()], past);
    d.tables.watchlist!.push({ user_id: "u1", market_id: "m1" });
    await runServerAlerts(d as never, book(true), MONDAY);
    expect(d.tables.alert_events).toHaveLength(2);
  });
});

describe("weekly results", () => {
  it("emails the week when the rule has email on", async () => {
    sendEmail.mockClear();
    const d = db([rule("w", { kind: "weekly_results", channels: ["email"], query: { _preset: "weekly" } })], [], [{ result: "won", user_id: "u1", settled_at: "2026-11-15T00:00:00.000Z" }]);
    await runServerAlerts(d as never, src, MONDAY);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0]![0].subject).toBe("Your week on Kismet");
    expect(sendEmail.mock.calls[0]![0].text).toContain("This week: 1–0");
    expect(d.tables.alert_events![0]!.sent_channels).toContain("email");
  });
  it("Monday: one summary of the user's own record, and a rerun adds none", async () => {
    const d = db([rule("w", { kind: "weekly_results", query: { _preset: "weekly" } })], [], [{ result: "won" }, { result: "won" }, { result: "lost" }, { result: null }].map((r) => ({ ...r, user_id: "u1", settled_at: "2026-11-14T12:00:00.000Z" }))
      .concat([{ result: "lost", user_id: "u1", settled_at: "2026-11-01T12:00:00.000Z" }]));   // an older week: not counted
    await runServerAlerts(d as never, src, MONDAY);
    await runServerAlerts(d as never, src, MONDAY);
    expect(d.tables.alert_events).toHaveLength(1);
    expect((d.tables.alert_events![0]!.payload as { message: string }).message).toBe("This week: 2–1 on the bets you logged.");
  });
  it("other days: nothing", async () => {
    const d = db([rule("w", { kind: "weekly_results", query: { _preset: "weekly" } })]);
    await runServerAlerts(d as never, src, new Date("2026-11-17T12:00:00Z"));
    expect(d.tables.alert_events).toHaveLength(0);
  });
  it("isoWeek: Monday in the user's own time zone", () => {
    expect(isoWeek(new Date("2026-11-16T03:00:00Z"), "America/New_York").dow).toBe(7);   // still Sunday night in New York
    expect(isoWeek(new Date("2026-11-16T12:00:00Z"), "America/New_York").dow).toBe(1);
  });
});

describe("the five toggles", () => {
  it("are five ordinary, distinct rules, marked by query._preset", () => {
    expect(PRESETS).toHaveLength(5);
    for (const p of PRESETS) {
      const row = presetRow(p, false);
      expect(presetOf(row)).toBe(p.id);
      expect(row.enabled).toBe(true);
      expect(row.market_id).toBeNull();
    }
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(5);
  });

  it("on a paid plan they go to email and the phone; without one, only the bell", () => {
    for (const p of PRESETS) {
      expect(presetRow(p, true).channels).toEqual(["email", "push"]);
      expect(presetRow(p, false).channels).toEqual([]);
    }
  });
  it("newTarget: a changed price starts over, the same price keeps resting", () => {
    expect(newTarget({ threshold: 0.4 }, 0.35)).toEqual({ last_fired_at: null });
    expect(newTarget({ threshold: 0.4 }, 0.4)).toBeNull();
  });
  it("addPhone: a switch from before gets the phone too, an unsubscribed email stays off, and a user's own rule is left alone", () => {
    const query = presetRow(PRESETS[0]!, true).query;
    expect(addPhone({ query, channels: ["email"] })).toEqual({ channels: ["email", "push"] });
    expect(addPhone({ query, channels: [] })).toEqual({ channels: ["push"] });
    expect(addPhone({ query, channels: ["push"] })).toBeNull();
    expect(addPhone({ query: null, channels: ["email"] })).toBeNull();
  });
});

it("250 people with alerts: looked up 100 at a time (one long address is refused, and then nobody gets an alert), and all are served", async () => {
  const uids = Array.from({ length: 250 }, (_, i) => `u${i}`);
  const d = fakeSupabase({ alert_rules: uids.map((u) => rule(`r-${u}`, { user_id: u, threshold: 1 })), profiles: uids.map((u) => ({ user_id: u, timezone: "UTC" })),
    subscriptions: uids.map((u) => ({ user_id: u, tier: "pro" })), alert_events: [], watchlist: [], journal: [] });
  const sizes: number[] = [];
  const from = (t: string) => {
    const q = d.from(t), real = q.in;
    q.in = (k: string, vs: unknown[]) => { sizes.push(vs.length); return real(k, vs); };
    return q;
  };
  const counts = await runServerAlerts({ ...d, from } as never, src, MONDAY);
  expect(Math.max(...sizes)).toBe(100);
  expect(counts).toMatchObject({ users: 250, events: 250, errors: 0 });
});
