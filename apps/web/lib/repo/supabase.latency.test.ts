// T-wt2j: SupabaseRepo.profile.patch under network latency. A patch shows in the snapshot at once (every reader, the filter
// bar included, sees the new topics), patches reach the server in the order made, and a failed one rolls back to the
// last confirmed profile without losing the ones queued after it.
import { afterEach, describe, expect, it, vi } from "vitest";
import { SupabaseRepo } from "./supabase";
import { DEFAULT_PROFILE } from "./types";

/** A /api/data whose profile PATCH answers after a delay, so several can be in flight at once. */
function slowProfile(delays: number[]) {
  let profile: Record<string, unknown> = { ...DEFAULT_PROFILE };
  let n = 0;
  const fetcher = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === "GET") return new Response(JSON.stringify({ profile }), { status: 200 });
    const mine = n++;
    const body = JSON.parse(String(init?.body));
    await new Promise((r) => setTimeout(r, delays[mine] ?? 0));
    if (body.favorite_topics?.includes("boom")) return new Response(JSON.stringify({ error: "x" }), { status: 400 });
    profile = { ...profile, ...body };
    return new Response(JSON.stringify(profile), { status: 200 });
  });
  return { fetcher, server: () => profile };
}
const make = (api: ReturnType<typeof slowProfile>) => new SupabaseRepo("/api/data", api.fetcher as unknown as typeof fetch).load();

afterEach(() => vi.useRealTimers());

describe("SupabaseRepo profile.patch under latency", () => {
  it("the snapshot shows a patch at once, before the server answers", async () => {
    vi.useFakeTimers();
    const repo = await make(slowProfile([300]));
    const done = repo.profile.patch({ favorite_topics: ["sports.nba"] });
    expect(repo.profileSnapshot().favorite_topics).toEqual(["sports.nba"]);
    await vi.advanceTimersByTimeAsync(400);
    await done;
    expect(repo.profileSnapshot().favorite_topics).toEqual(["sports.nba"]);
  });

  it("patches reach the server in the order made, even when an earlier one is slower", async () => {
    vi.useFakeTimers();
    const api = slowProfile([300, 10, 10]);
    const repo = await make(api);
    const ps = [["a"], ["a", "b"], ["a", "b", "c"]].map((t) => repo.profile.patch({ favorite_topics: t }));
    await vi.advanceTimersByTimeAsync(1_000);
    await Promise.all(ps);
    expect(api.server().favorite_topics).toEqual(["a", "b", "c"]);
    expect(repo.profileSnapshot().favorite_topics).toEqual(["a", "b", "c"]);
  });

  it("a failed patch rolls the snapshot back to the confirmed profile, and later patches still apply", async () => {
    const repo = await make(slowProfile([]));
    await repo.profile.patch({ favorite_topics: ["a"] });
    await expect(repo.profile.patch({ favorite_topics: ["boom"] })).rejects.toThrow();
    expect(repo.profileSnapshot().favorite_topics).toEqual(["a"]);
    await repo.profile.patch({ favorite_topics: ["a", "b"] });
    expect(repo.profileSnapshot().favorite_topics).toEqual(["a", "b"]);
  });

  it("only flushProfile outlives the page: a queued topic save landing after it would undo the final list", async () => {
    const api = slowProfile([]);
    const repo = await make(api);
    await repo.profile.patch({ favorite_topics: ["a"] });
    expect(api.fetcher.mock.calls.at(-1)![1]!.keepalive).toBeUndefined();
  });

  it("flushProfile sends the given change once with keepalive", async () => {
    const api = slowProfile([]);
    const repo = await make(api);
    repo.flushProfile({ favorite_topics: ["a", "b"] });
    const call = api.fetcher.mock.calls.at(-1)!;
    expect(call[1]).toMatchObject({ method: "PATCH", keepalive: true });
    expect(JSON.parse(String(call[1]!.body))).toEqual({ favorite_topics: ["a", "b"] });
  });
});

/** A /api/data with one alert whose writes answer when told to. */
function heldRows() {
  const seen: { method: string; body: Record<string, unknown> | null; answer: (r: Response) => void; keepalive?: boolean }[] = [];
  const row = (id: string, o = {}) => ({ id, name: id, enabled: true, ...o });
  const fetcher = vi.fn((_url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === "GET") return Promise.resolve(new Response(JSON.stringify({ profile: DEFAULT_PROFILE, alert_rules: [row("a"), row("b"), row("c")] })));
    return new Promise<Response>((answer) => { seen.push({ method: init!.method!, body: init!.body ? JSON.parse(String(init!.body)) : null, answer, keepalive: init!.keepalive }); });
  });
  const ok = (o: object) => new Response(JSON.stringify(o), { status: 200 });
  const bad = () => new Response(JSON.stringify({ error: "x" }), { status: 500 });
  return { fetcher, seen, row, ok, bad };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("SupabaseRepo rows under latency (Dec 23)", () => {
  const start = async () => {
    const api = heldRows();
    const repo = await new SupabaseRepo("/api/data", api.fetcher as unknown as typeof fetch).load();
    const get = (id: string) => repo.snapshot("alert_rules").find((r) => r.id === id);
    return { api, repo, get, ids: () => repo.snapshot("alert_rules").map((r) => r.id) };
  };

  it("a switch shows its change at once, and a refused one comes back", async () => {
    const { api, repo, get } = await start();
    const p = repo.alert_rules.update("b", { enabled: false });
    expect(get("b")!.enabled).toBe(false);
    await tick();
    expect(api.seen[0]!.keepalive).toBe(true);
    api.seen[0]!.answer(api.bad());
    await expect(p).rejects.toThrow();
    expect(get("b")!.enabled).toBe(true);
  });

  it("two changes to one row go out in order, and an earlier answer doesn't undo the later one", async () => {
    const { api, repo, get } = await start();
    const p1 = repo.alert_rules.update("b", { enabled: false });
    const p2 = repo.alert_rules.update("b", { enabled: true, name: "new" });
    await tick();
    expect(api.seen).toHaveLength(1);   // the second waits for the first
    api.seen[0]!.answer(api.ok(api.row("b", { enabled: false })));
    await p1; await tick();
    expect(get("b")).toMatchObject({ enabled: true, name: "new" });
    api.seen[1]!.answer(api.bad());
    await expect(p2).rejects.toThrow();
    expect(get("b")).toMatchObject({ enabled: false, name: "b" });   // what the server last confirmed
  });

  it("a delete leaves the list at once, and a refused one comes back in its place", async () => {
    const { api, repo, ids } = await start();
    const p = repo.alert_rules.remove("b");
    expect(ids()).toEqual(["a", "c"]);
    await tick();
    api.seen[0]!.answer(api.bad());
    await expect(p).rejects.toThrow();
    expect(ids()).toEqual(["a", "b", "c"]);
    const again = repo.alert_rules.remove("b");
    await tick();
    api.seen[1]!.answer(new Response(null, { status: 204 }));
    await again;
    expect(ids()).toEqual(["a", "c"]);
  });
});
