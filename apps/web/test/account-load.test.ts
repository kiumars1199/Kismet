// Dec 26: every visit downloaded every alert ever sent, and a delete was answered as done whatever the database said.
import { describe, expect, it } from "vitest";
import { ALERTS_LOADED, deleteRow, readAll } from "@/lib/repo/server";
import { fakeSupabase } from "./fakeSupabase";

const db = (n: number) => {
  const d = fakeSupabase({
    alert_events: Array.from({ length: n }, (_, i) => ({ id: i + 1, user_id: "u1", market_id: `m${i}`, fired_at: new Date(Date.UTC(2026, 0, 1) + i * 3_600_000).toISOString() })),
    journal: Array.from({ length: 1200 }, (_, i) => ({ id: `j${i}`, user_id: "u1", placed_at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString() })),
  });
  const from = d.from;
  d.from = ((t: string) => { const b = from(t) as ReturnType<typeof from> & { maybeSingle?: unknown }; b.maybeSingle = async () => ({ data: null, error: null }); return b; }) as typeof from;
  return d;
};
const ctx = (d: unknown) => ({ db: d as never, userId: "u1" });
type All = Record<string, { id: string; market_id: string }[]>;

describe("what a visit loads", () => {
  it("the newest alerts, oldest first; every bet in My bets", async () => {
    const all = (await readAll(ctx(db(1300)))) as unknown as All;
    expect(all.alert_events).toHaveLength(ALERTS_LOADED);
    expect([all.alert_events![0]!.id, all.alert_events!.at(-1)!.id]).toEqual([String(1300 - ALERTS_LOADED + 1), "1300"]);
    expect(all.journal).toHaveLength(1200);
  });
  it("few alerts: all of them; the account export: always all of them", async () => {
    expect(((await readAll(ctx(db(12)))) as unknown as All).alert_events).toHaveLength(12);
    expect(((await readAll(ctx(db(1300)), { allAlerts: true })) as unknown as All).alert_events).toHaveLength(1300);
  });
  it("alerts that could not be read are an error, never \"no alerts\"", async () => {
    const d = db(3), from = d.from;
    d.from = ((t: string) => (t === "alert_events" ? { select: () => ({ order: () => ({ order: () => ({ range: async () => ({ data: null, error: { message: "down" } }) }) }) }) } : from(t))) as never;
    await expect(readAll(ctx(d))).rejects.toThrow("alert_events read: down");
  });
});

describe("removing something", () => {
  const removing = (error: unknown) => ctx({ from: () => ({ delete: () => ({ eq: async () => ({ error }) }) }) });
  it("the database refused: says so, so the page puts it back", async () => {
    expect((await deleteRow(removing({ message: "timeout" }), "journal", "j1")).status).toBe(400);
  });
  it("done: 204", async () => {
    expect((await deleteRow(removing(null), "journal", "j1")).status).toBe(204);
  });
});
