// Dec 23: an open Kismet tab saved an alert first, the server's own run then skipped it as already said, and the phone and the email got nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AlertEvent } from "@/lib/repo/types";
import { fakeSupabase } from "./fakeSupabase";

const push = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => "sent"));
vi.mock("@/lib/alerts-push", () => ({ pushConfigured: () => true, sendPush: push }));
import { deliverSaved } from "@/lib/alerts-server";

const NOW = new Date("2026-12-23T15:00:00Z");
const event = (o: Partial<AlertEvent> = {}) => ({ id: "e1", rule_id: "r1", market_id: "m1", side_index: 0, payload: { title: "Bulls win", message: "Closes in 1 hour" },
  sent_channels: ["in_app", "push"], read_at: null, dedupe_key: "k1", fired_at: "2026-12-23T14:59:00Z", ...o }) as AlertEvent;
const setup = (o: { rule?: object; earlier?: number; paused?: string } = {}) => fakeSupabase({
  alert_rules: [{ id: "r1", user_id: "me", name: "Closing soon", enabled: true, kind: "closing_soon", channels: ["push"], webhook_url: null, ...o.rule }],
  alert_events: [{ ...event(), user_id: "me" }, ...Array.from({ length: o.earlier ?? 0 }, (_, i) => ({ id: `x${i}`, user_id: "me", fired_at: "2026-12-23T09:00:00Z" }))],
  profiles: [{ user_id: "me", timezone: "UTC", paused_until: o.paused }],
  push_subscriptions: [{ id: "phone", user_id: "me", endpoint: "https://web.push.apple.com/abc", keys: {} }, { id: "other", user_id: "you", endpoint: "https://web.push.apple.com/xyz", keys: {} }],
});
const send = (db: ReturnType<typeof setup>, uid = "me", tier: "free" | "pro" = "pro") =>
  deliverSaved(db as never, { fetchMarket: async () => null }, uid, tier, event(), NOW);

beforeEach(() => push.mockClear());
afterEach(() => vi.unstubAllEnvs());

describe("an alert saved by an open tab", () => {
  it("goes to that person's phone, once, and the alert records it", async () => {
    const db = setup();
    expect(await send(db)).toMatchObject({ pushes: 1, errors: 0 });
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0]).toEqual([{ endpoint: "https://web.push.apple.com/abc", keys: {} }, { title: "Bulls win", body: "Closes in 1 hour", url: "/m/m1?side=0" }]);
    expect(db.tables.alert_events![0]!.sent_channels).toEqual(["in_app", "push"]);
  });
  it("sends nothing on Free, for someone else's alert, for one switched off, or without the phone channel", async () => {
    await send(setup(), "me", "free");
    await send(setup(), "you");
    await send(setup({ rule: { enabled: false } }));
    await send(setup({ rule: { channels: [] } }));
    expect(push).not.toHaveBeenCalled();
  });
  it("sends nothing during a break, from a tab left open elsewhere (Dec 25)", async () => {
    await send(setup({ paused: "2026-12-24T15:00:00Z" }));
    expect(push).not.toHaveBeenCalled();
    await send(setup({ paused: "2026-12-23T14:00:00Z" }));
    expect(push).toHaveBeenCalledTimes(1);
  });
  it("keeps the 5 a day: the 5th is sent, the 6th is not", async () => {
    await send(setup({ earlier: 4 }));
    expect(push).toHaveBeenCalledTimes(1);
    await send(setup({ earlier: 5 }));
    expect(push).toHaveBeenCalledTimes(1);
  });
});
