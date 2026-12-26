// Dec 25: the morning email read at most 1,000 people, looked each one up in turn, and ran once a day: past a few hundred the rest got nothing.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import type { DigestBet } from "@/lib/email/digest-templates";
import { runDigest, type DigestUser } from "@/lib/email/digest";
import { digestUsers } from "@/lib/email/digest-users";
import { sendEmail } from "@/lib/email";
import { fakeSupabase } from "./fakeSupabase";

const NOW = Date.parse("2026-12-26T12:17:00Z"), DAY = "2026-12-26";
const bet: DigestBet = { id: "m1", title: "Game 1", outcome: "Yes", ask: 0.6, fee: 0.02, win_prob: 0.7, side_index: 0, closes_at: NOW / 1000 + 9e4 } as DigestBet;
const id = (i: number) => `u${String(i).padStart(4, "0")}`;
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function people(n: number, had: string[] = []) {
  const ids = Array.from({ length: n }, (_, i) => id(i));
  const d = fakeSupabase({
    profiles: [...ids.map((user_id) => ({ user_id, digest_opt_in: true, favorite_topics: ["sports.nfl"], timezone: "Asia/Beirut" })), { user_id: "zz-off", digest_opt_in: false }],
    subscriptions: ids.map((user_id) => ({ user_id, tier: "pro", status: "active" })),
    digest_emails: [...had.map((user_id) => ({ user_id, day: DAY })), { user_id: id(1), day: "2026-12-25" }],
  }, Object.fromEntries(ids.filter((u) => u !== id(3)).map((u) => [u, `${u}@example.test`])));
  let open = 0, most = 0;
  const lookup = d.auth.admin.getUserById;
  d.auth.admin.getUserById = async (u: string) => { most = Math.max(most, ++open); await new Promise((r) => setTimeout(r)); open--; return lookup(u); };
  const from = d.from;
  d.from = ((t: string) => { const b = from(t) as ReturnType<typeof from> & { maybeSingle?: unknown }; b.maybeSingle = async () => ({ data: ((await b) as { data: unknown[] }).data[0] ?? null, error: null }); return b; }) as typeof from;
  return { d, most: () => most };
}

describe("who gets the morning email", () => {
  it("everyone who asked for it, past 1,000 too; not those who had today's, nor an account without an address", async () => {
    const { d, most } = people(1203, [id(0)]);
    const users = await digestUsers(d as never, NOW);
    expect(users.map((u) => u.user_id)).toEqual(Array.from({ length: 1203 }, (_, i) => id(i)).filter((u) => u !== id(0) && u !== id(3)));
    expect(users[0]).toMatchObject({ user_id: id(1), email: `${id(1)}@example.test`, topics: ["sports.nfl"], timezone: "Asia/Beirut", paused_until: null });   // yesterday's doesn't count
    expect(most()).toBe(10);
  });
});

describe("a run out of time", () => {
  const users: DigestUser[] = Array.from({ length: 5 }, (_, i) => ({ user_id: id(i), email: `${id(i)}@example.test`, topics: [], tier: "pro" }));
  it("starts no new email, claims nobody it can't send to, and the next run sends the rest", async () => {
    const claimed = new Set<string>(), sent: string[] = [];
    let t = 0;
    const deps = (list: DigestUser[]) => ({ users: async () => list, betsFor: async () => [bet], unsubscribe: () => "https://x.test/u",
      claim: async (u: string) => !claimed.has(u) && !!claimed.add(u), release: async (u: string) => { claimed.delete(u); },
      send: async (e: { to: string }) => { t += 20_000; sent.push(e.to); return { sent: true }; } });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await runDigest(deps(users), NOW, () => t)).toMatchObject({ users: 5, sent: 3, left: 2, failed: 0 });
    expect(claimed.size).toBe(3);
    expect(await runDigest(deps(users.filter((u) => !claimed.has(u.user_id))), NOW, () => t)).toMatchObject({ sent: 2, left: 0 });
    expect(new Set(sent).size).toBe(5);
    expect(sent).toHaveLength(5);
    warn.mockRestore();
  });
  it("tried again after no answer, it carries the same key, so nobody gets it twice", async () => {
    const keys: (string | undefined)[] = [];
    const deps = { users: async () => users.slice(0, 1), betsFor: async () => [bet], unsubscribe: () => "https://x.test/u", claim: async () => true, release: async () => {},
      send: async (e: { onceKey?: string }) => { keys.push(e.onceKey); if (keys.length === 1) throw new Error("timeout"); return { sent: true }; } };
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await runDigest(deps, NOW); await runDigest(deps, NOW + 15 * 60_000);
    expect(keys).toEqual([`digest/${id(0)}/${DAY}`, `digest/${id(0)}/${DAY}`]);
    err.mockRestore();
    vi.stubEnv("RESEND_API_KEY", "k"); vi.stubEnv("EMAIL_FROM", "x@example.test");
    const f = vi.fn(async (_u: string, _i: RequestInit) => Response.json({ id: "1" }));
    vi.stubGlobal("fetch", f);
    const mail = { to: "a@example.test", subject: "s", html: "h", text: "t" };
    await sendEmail({ ...mail, onceKey: "k1" }); await sendEmail(mail);
    expect((f.mock.calls[0]![1].headers as Record<string, string>)["Idempotency-Key"]).toBe("k1");
    expect(f.mock.calls[1]![1].headers).not.toHaveProperty("Idempotency-Key");
  });
  it("the schedule tries three times a morning", () => {
    const v = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: { path: string; schedule: string }[] };
    expect(v.crons.find((c) => c.path === "/api/digest/run")!.schedule).toBe("17,32,47 12 * * *");
  });
});
