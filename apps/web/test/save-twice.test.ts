// Dec 24: a save lost on a phone's connection looked saved and nobody was told. It is sent again now, so the same save arriving twice must
// make one row, and answer with it.
import { afterEach, describe, expect, it, vi } from "vitest";
import { AGAIN_MS, fetchTwice, GIVE_UP_MS } from "@/lib/ask";
import { SupabaseRepo, unsaved } from "@/lib/repo/supabase";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.doUnmock("@/lib/auth/server"); vi.resetModules(); });
const star = { market_id: "m1", side_index: 0 as const, note: null, target_price: null, snapshot: null };
const ID = "6f0f3d3e-8a51-4f0e-9d3c-0b1d1c1e2f3a";

describe("the server", () => {
  async function insert(had: Record<string, unknown>[], body: object, count = 0) {
    vi.resetModules();
    vi.doMock("@/lib/auth/server", () => ({ COOKIE_OPTIONS: {}, authEnabled: () => true, adminEnabled: () => false, getTier: async () => "free", sameOrigin: () => true, supabaseServer: async () => null }));
    const { insertRow } = await import("@/lib/repo/server");
    const find = (eq: [string, unknown][]) => had.find((r) => eq.every(([k, v]) => r[k] === v)) ?? null;
    const from = () => ({
      select: (_: string, o?: object) => {
        if (o) return Promise.resolve({ count });
        const eq: [string, unknown][] = [];
        const q = { eq: (k: string, v: unknown) => { eq.push([k, v]); return q; }, maybeSingle: async () => ({ data: find(eq) }) };
        return q;
      },
      insert: (r: { id?: string }) => ({ select: () => ({ single: async () => (had.some((x) => x.id === r.id) ? { data: null, error: { code: "23505", message: "duplicate key" } } : { data: { ...r, user_id: "marc" }, error: null }) }) }),
    });
    return insertRow({ db: { from } as never, userId: "marc" }, "watchlist", body);
  }
  it("the same save again: the row it already has, not a refusal", async () => {
    const res = await insert([{ ...star, id: ID, user_id: "marc" }], { ...star, id: ID });
    expect([res.status, await res.json()]).toEqual([200, { ...star, id: ID }]);
  });
  it("also when that save used up the plan's last place", async () => {
    expect((await insert([{ ...star, id: ID, user_id: "marc" }], { ...star, id: ID }, 9_999)).status).toBe(200);
    expect((await insert([], { ...star, id: ID }, 9_999)).status).toBe(403);   // a new one is still refused
  });
  it("someone else's id is refused, and says nothing about their row", async () => {
    const res = await insert([{ ...star, note: "private", id: ID, user_id: "other" }], { ...star, id: ID });
    expect([res.status, await res.json()]).toEqual([409, { error: "unique_violation" }]);
  });
});

describe("the page", () => {
  async function open(answer: (n: number, init: RequestInit) => Promise<Response>) {
    vi.useFakeTimers();
    const sent: { method?: string; id?: string }[] = [];
    vi.stubGlobal("fetch", vi.fn((_: string, init: RequestInit) => {
      if (init.method === "GET") return Promise.resolve(Response.json({ profile: {} }));
      sent.push({ method: init.method, id: JSON.parse(String(init.body)).id });
      return Promise.race([answer(sent.length, init), new Promise<Response>((_ok, no) => init.signal!.addEventListener("abort", () => no(init.signal!.reason)))]);
    }));
    return { sent, repo: await new SupabaseRepo("/api/data", undefined, (u, i) => fetchTwice(String(u), i)).load() };
  }
  const never = () => new Promise<Response>(() => {});
  it("a lost save goes out again with the same id, and is there once", async () => {
    const { repo, sent } = await open((n, i) => (n === 1 ? never() : Promise.resolve(Response.json(JSON.parse(String(i.body))))));
    const p = repo.watchlist.insert(star);
    await vi.advanceTimersByTimeAsync(AGAIN_MS);
    const row = await p;
    expect(sent.map((s) => s.id)).toEqual([row.id, row.id]);
    expect(repo.snapshot("watchlist")).toEqual([row]);
  });
  it("no answer at all: it fails, so the page says it wasn't saved", async () => {
    const { repo } = await open(never);
    const e = repo.watchlist.insert(star).then(() => null, (x: Error) => x);
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS);
    expect(unsaved.has((await e)!)).toBe(true);
    expect(repo.snapshot("watchlist")).toEqual([]);
  });
  it("an alert event, whose id the database gives, goes once", async () => {
    const { repo, sent } = await open(never);
    void repo.alert_events.insert({ rule_id: null, market_id: "m1", side_index: 0, payload: null, dedupe_key: "k" } as never).catch(() => {});
    await vi.advanceTimersByTimeAsync(AGAIN_MS * 2);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.id).toBeUndefined();
  });
});
