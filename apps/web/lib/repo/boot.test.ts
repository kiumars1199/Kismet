// @vitest-environment jsdom
// Dec 22: one failed /api/me or /api/data left a signed-in user with an empty My list for the whole visit.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { _resetMe } from "@/lib/me";
import { loadAccount } from "./boot";

const me = { user: { id: "u1", email: "a@example.com" }, tier: "free", auth: true, billing: true, demo: false };
const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
const down = () => new Response("{}", { status: 503 });
/** Answers per path in order; the last one repeats. */
const serve = (answers: Record<string, (() => Response)[]>) => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string) => { calls.push(u); const q = answers[u]!; return (q.length > 1 ? q.shift()! : q[0]!)(); }));
  return calls;
};
beforeEach(() => { vi.useFakeTimers(); _resetMe(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); _resetMe(); });
const run = async (live = () => true) => { const p = loadAccount(live); await vi.advanceTimersByTimeAsync(40_000); return p; };
const rows = { watchlist: [{ id: "w1" }], profile: {} };

it("the list still loads when /api/me fails first", async () => {
  serve({ "/api/me": [down, () => ok(me)], "/api/data": [() => ok(rows)] });
  expect((await run())?.repo?.snapshot("watchlist")).toHaveLength(1);
});
it("the list still loads when /api/data fails twice", async () => {
  const calls = serve({ "/api/me": [() => ok(me)], "/api/data": [down, down, () => ok(rows)] });
  expect((await run())?.repo?.snapshot("watchlist")).toHaveLength(1);
  expect(calls.filter((c) => c === "/api/data")).toHaveLength(3);
});
it("signed out: a guest, and the list is never asked for", async () => {
  const calls = serve({ "/api/me": [() => ok({ ...me, user: null })], "/api/data": [down] });
  expect(await run()).toMatchObject({ repo: null });
  expect(calls).toEqual(["/api/me"]);
});
it("gives up after the last try, and stops when the page is gone", async () => {
  const calls = serve({ "/api/me": [() => ok(me)], "/api/data": [down] });
  expect(await run()).toBeNull();
  expect(calls.filter((c) => c === "/api/data")).toHaveLength(6);
  _resetMe();
  const c2 = serve({ "/api/me": [() => ok(me)], "/api/data": [down] });
  expect(await run(() => false)).toBeNull();
  expect(c2).toEqual(["/api/me"]);
});

// Dec 26: with the database down every answer takes 7 s to come back as a failure. Six tries of that were 73 s of "Loading your bets…".
it("failures that take 7 s each: gives up after the try that passes 20 s, not after six of them", async () => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string) => { calls.push(u); await new Promise((r) => setTimeout(r, 7_000)); return down(); }));
  let done: number | null = null;
  const began = Date.now();
  const p = loadAccount(() => true).then((v) => { done = Date.now() - began; return v; });
  await vi.advanceTimersByTimeAsync(120_000);
  expect(await p).toBeNull();
  expect(calls.every((c) => c === "/api/me")).toBe(true);   // tries began at 0 s, 8 s and 17 s; a request is repeated while it waits (lib/ask.ts)
  expect(done).toBeGreaterThanOrEqual(20_000);
  expect(done).toBeLessThan(30_000);
});
it("failures that come back at once still get every try, 30 s in all, as before", async () => {
  const calls = serve({ "/api/me": [() => ok(me)], "/api/data": [down] });
  let done: number | null = null;
  const began = Date.now();
  const p = loadAccount(() => true).then((v) => { done = Date.now() - began; return v; });
  await vi.advanceTimersByTimeAsync(120_000);
  expect(await p).toBeNull();
  expect(calls.filter((c) => c === "/api/data")).toHaveLength(6);
  expect(done).toBe(30_000);
});
it("a slow failure, then an answer: still loads", async () => {
  let n = 0;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    if (u === "/api/me") return ok(me);
    if (n++ < 2) { await new Promise((r) => setTimeout(r, 7_000)); return down(); }
    return ok(rows);
  }));
  const p = loadAccount(() => true);
  await vi.advanceTimersByTimeAsync(120_000);
  expect((await p)?.repo?.snapshot("watchlist")).toHaveLength(1);
});
