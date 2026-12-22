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
