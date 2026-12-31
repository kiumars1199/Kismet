// @vitest-environment jsdom
// Dec 31: a signed-in page asks for the account itself, before its code is here; the code then reads that answer instead of asking again.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EARLY_ACCOUNT, EARLY_FRESH_MS, takeEarly } from "./earlyAccount";
import { _resetMe, loadMe } from "./me";
import { loadAccount } from "./repo/boot";

const me = { user: { id: "u1", email: "a@example.com" }, tier: "free", auth: true, billing: true, demo: false };
const rows = { watchlist: [{ id: "w1" }], profile: {} };
const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
let calls: string[];
const serve = (f: (u: string, n: number) => Promise<Response> | Response) => {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string) => { calls.push(u); return f(u, calls.filter((c) => c === u).length); }));
};
const page = () => { new Function(EARLY_ACCOUNT)(); };   // as the script in the page does
beforeEach(() => { vi.useFakeTimers(); _resetMe(); document.body.dataset.session = "in"; });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); _resetMe(); delete document.body.dataset.session; delete (window as unknown as Record<string, unknown>).__kismetEarly; });

it("each is asked for once, by the page, and the code uses those answers", async () => {
  serve((u) => ok(u === "/api/me" ? me : rows));
  page();
  await vi.advanceTimersByTimeAsync(2_000);
  const got = await loadAccount(() => true);
  expect(got?.repo?.snapshot("watchlist")).toHaveLength(1);
  expect(calls.sort()).toEqual(["/api/data", "/api/me"]);
});
it("an answer is used once: asking again asks the server", async () => {
  serve(() => ok(me));
  page();
  await loadMe();
  await loadMe(true);
  expect(calls.filter((c) => c === "/api/me")).toHaveLength(2);
  expect(await takeEarly("/api/me")).toBeNull();
});
it("lost on the way, or never answered: asked again as usual", async () => {
  serve((u, n) => { if (n === 1) { if (u === "/api/me") throw new TypeError("Load failed"); return new Promise<Response>(() => {}); } return ok(u === "/api/me" ? me : rows); });
  page();
  const p = loadAccount(() => true);
  await vi.advanceTimersByTimeAsync(10_000);
  expect((await p)?.repo?.snapshot("watchlist")).toHaveLength(1);
});
it("an old answer is not used", async () => {
  serve(() => ok(me));
  page();
  await vi.advanceTimersByTimeAsync(EARLY_FRESH_MS + 1);
  expect(await takeEarly("/api/me")).toBeNull();
});
