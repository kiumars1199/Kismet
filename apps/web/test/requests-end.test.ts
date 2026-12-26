// Dec 24: a request that never answered kept its grey boxes for ever: no word, no "Try again". Now a second one goes out after 6 s, the first
// answer wins, and after 25 s the page is told.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AGAIN_MS, get, GIVE_UP_MS } from "@/lib/api-core";
import { RETRY_MS } from "@/lib/ask";

type Call = { url: string; signal: AbortSignal; answer: (body: unknown, status?: number) => void; fail: (e: Error) => void };
let calls: Call[];
beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit) => new Promise<Response>((ok, no) => {
    init.signal!.addEventListener("abort", () => no(init.signal!.reason));
    if (init.signal!.aborted) no(init.signal!.reason);
    calls.push({ url, signal: init.signal!, answer: (b, status = 200) => ok(new Response(JSON.stringify(b), { status })), fail: no });
  })));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const settled = (p: Promise<unknown>) => p.then((v) => ({ v }), (e) => ({ e: e as Error }));

describe("a request for data ends", () => {
  it("a quick answer: one request, and nothing is left running", async () => {
    const p = get("/api/markets/1");
    calls[0]!.answer({ a: 1 });
    expect(await p).toEqual({ a: 1 });
    expect(vi.getTimerCount()).toBe(0);
    expect(calls).toHaveLength(1);
  });
  it("stalled: a second request goes out, its answer is used and the first is dropped", async () => {
    const p = get("/api/markets/1");
    await vi.advanceTimersByTimeAsync(AGAIN_MS);
    expect(calls).toHaveLength(2);
    calls[1]!.answer({ a: 2 });
    expect(await p).toEqual({ a: 2 });
    expect(calls[0]!.signal.aborted).toBe(true);
    expect(calls[1]!.signal.aborted).toBe(false);
  });
  it("just slow: the first answer still counts after the second was sent", async () => {
    const p = get("/api/markets/1");
    await vi.advanceTimersByTimeAsync(AGAIN_MS + 500);
    calls[0]!.answer({ a: 1 });
    expect(await p).toEqual({ a: 1 });
    expect(calls[1]!.signal.aborted).toBe(true);
  });
  it("one of the two fails: the other may still answer", async () => {
    const p = get("/api/markets/1");
    await vi.advanceTimersByTimeAsync(AGAIN_MS);
    calls[0]!.fail(new TypeError("Load failed"));
    calls[1]!.answer({ a: 2 });
    expect(await p).toEqual({ a: 2 });
  });
  it("never answers: an error after 25 s, and nothing is left running", async () => {
    const r = settled(get("/api/markets/1"));
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS);
    expect(((await r) as { e: Error }).e.message).toBe("/api/markets/1: no answer");
    expect(calls.every((c) => c.signal.aborted)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("the answer starts and then stalls: also an error after 25 s", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => ({ ok: true, status: 200, headers: new Headers(), json: () => new Promise((_ok, no) => init.signal!.addEventListener("abort", () => no(init.signal!.reason))) })));
    const r = settled(get("/api/markets/1"));
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS);
    expect(((await r) as { e: Error }).e.message).toBe("/api/markets/1: no answer");
  });
  // Dec 25: an iPhone back from another app sends the first request down a connection that died meanwhile: it fails at once, the next one works
  it("fails at once while online: asked once more, and that answer counts", async () => {
    const r = settled(get("/api/markets/1"));
    calls[0]!.fail(new TypeError("Load failed"));
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(calls).toHaveLength(2);
    calls[1]!.answer({ ok: 1 });
    expect(await r).toEqual({ v: { ok: 1 } });
    expect(vi.getTimerCount()).toBe(0);
  });
  it("fails twice: an error, with no third request", async () => {
    const r = settled(get("/api/markets/1"));
    calls[0]!.fail(new TypeError("Load failed"));
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    calls[1]!.fail(new TypeError("Load failed again"));
    expect(((await r) as { e: Error }).e.message).toBe("Load failed again");
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS);
    expect(calls).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("the phone knows it is offline: an error at once, as before", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const r = settled(get("/api/markets/1"));
    calls[0]!.fail(new TypeError("Load failed"));
    expect(((await r) as { e: Error }).e.message).toBe("Load failed");
    expect(calls).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("left behind before the second one goes out: it ends too", async () => {
    const ac = new AbortController();
    const r = settled(get("/api/markets/1", { signal: ac.signal }));
    calls[0]!.fail(new TypeError("Load failed"));
    await vi.advanceTimersByTimeAsync(10);
    ac.abort();
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(((await r) as { e: Error }).e.name).toBe("AbortError");
  });
  it("left behind (another bet opened): both requests are dropped", async () => {
    const ac = new AbortController();
    const r = settled(get("/api/markets/1", { signal: ac.signal }));
    await vi.advanceTimersByTimeAsync(AGAIN_MS);
    ac.abort();
    expect(((await r) as { e: Error }).e.name).toBe("AbortError");
    expect(calls.every((c) => c.signal.aborted)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("the live price is never asked twice at once", async () => {
    void settled(get("/api/book?token=1"));
    await vi.advanceTimersByTimeAsync(AGAIN_MS * 2);
    expect(calls).toHaveLength(1);
  });
});
