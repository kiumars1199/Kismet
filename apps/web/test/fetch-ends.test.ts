// Dec 26: requests to the account service and the database had no time limit. One that never answered held the page for good.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WAIT_MS } from "@/lib/fetchEnds";
import { ACTION_WAIT_MS, AUTH_WAIT_MS, GIVE_UP_FOR_MS, SERVICE_WAIT_MS, _forget, fetchThatEnds } from "@/lib/auth/fetch-ends";

/** A server that answers only when told to stop, as fetch does: it rejects with the signal's reason. */
const never = () => { const f = vi.fn((_u: unknown, init?: RequestInit) => new Promise<Response>((_ok, fail) => {
  if (init?.signal?.aborted) return fail(init.signal.reason);
  init?.signal?.addEventListener("abort", () => fail(init.signal!.reason));
})); vi.stubGlobal("fetch", f); return f; };
const WHO = "https://x.supabase.co/auth/v1/user";
const me = (token: string) => ({ headers: { Authorization: `Bearer ${token}`, apikey: "anon" } });
beforeEach(() => { vi.useFakeTimers(); _forget(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
/** Runs it and reports how long it took to fail (fake time), and with what. */
const fails = async (p: Promise<Response>, upTo = 60_000) => {
  const t0 = Date.now(); let out: { ms: number; e: Error } | null = null;
  void p.catch((e) => { out = { ms: Date.now() - t0, e }; });
  for (let i = 0; i < upTo / 100 && !out; i++) await vi.advanceTimersByTimeAsync(100);
  return out as { ms: number; e: Error } | null;
};

it("the account service never answers: stopped after 5 s, as an abort", async () => {
  never();
  const r = await fails(fetchThatEnds()(WHO, me("a")));
  expect(r?.ms).toBe(AUTH_WAIT_MS);
  expect(r?.e.name).toBe("AbortError");   // not "TimeoutError": the database client would repeat that for 7 s more
  expect(AUTH_WAIT_MS).toBe(5_000);
});
it("the database never answers: stopped after 8 s, its own limit, as an abort", async () => {
  never();
  const r = await fails(fetchThatEnds()("https://x.supabase.co/rest/v1/subscriptions?select=*", me("a")));
  expect(r?.ms).toBe(SERVICE_WAIT_MS);
  expect(r?.e.name).toBe("AbortError");
  expect(SERVICE_WAIT_MS).toBe(8_000);
});
it("what a person asked for gets 20 s: it waits for the email to be sent, and a code works once", async () => {
  never();
  for (const p of ["signup", "otp", "recover", "verify", "token?grant_type=password", "token?grant_type=pkce"])
    expect((await fails(fetchThatEnds()(`https://x.supabase.co/auth/v1/${p}`, { method: "POST", ...me("anon") })))?.ms).toBe(ACTION_WAIT_MS);
  expect(ACTION_WAIT_MS).toBeLessThan(WAIT_MS);   // the page is still there to hear about it
});
it("after 'who is this?' went unanswered, that visitor's next asks fail at once for 10 s, without a request; then it asks again", async () => {
  const f = never();
  const ask = fetchThatEnds();
  expect((await fails(ask(WHO, me("a"))))?.ms).toBe(5_000);
  expect(f).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 3; i++) {
    const again = await fails(ask(WHO, me("a")));
    expect(again?.ms).toBe(0);
    expect(again?.e.name).toBe("AbortError");
  }
  expect(f).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(GIVE_UP_FOR_MS);
  expect((await fails(ask(WHO, me("a"))))?.ms).toBe(5_000);
  expect(f).toHaveBeenCalledTimes(2);
});
it("nobody else is turned away by it: another visitor is asked for, and so is everything that is not 'who is this?'", async () => {
  const f = never();
  const ask = fetchThatEnds();
  await fails(ask(WHO, me("a")));
  expect((await fails(ask(WHO, me("b"))))?.ms).toBe(5_000);                                             // another visitor
  expect((await fails(ask("https://x.supabase.co/auth/v1/token?grant_type=refresh_token", { method: "POST", ...me("a") })))?.ms).toBe(5_000);   // a new token
  expect((await fails(ask("https://x.supabase.co/rest/v1/profiles", me("a"))))?.ms).toBe(8_000);        // the database
  expect(f).toHaveBeenCalledTimes(4);
});
it("only a wait that ran out counts: a quick failure, or an answer, does not stop the next ask", async () => {
  const ask = fetchThatEnds();
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
  await expect(ask(WHO, me("a"))).rejects.toThrow("fetch failed");
  const ok = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", ok);
  expect((await ask(WHO, me("a"))).status).toBe(200);
  expect((await ask(WHO, me("a"))).status).toBe(200);
  expect(ok).toHaveBeenCalledTimes(2);
});
it("an answer in time is passed on untouched, with the caller's own options, and no timer is left behind", async () => {
  const f = vi.fn(async (_u: unknown, _init?: RequestInit) => new Response("ok", { status: 201 }));
  vi.stubGlobal("fetch", f);
  const res = await fetchThatEnds()("https://x/rest/v1/profiles", { method: "POST", headers: { apikey: "k" }, body: "{}" });
  expect(res.status).toBe(201);
  expect(await res.text()).toBe("ok");
  expect(f.mock.calls[0]![1]).toMatchObject({ method: "POST", headers: { apikey: "k" }, body: "{}" });
  expect(f.mock.calls[0]![1]!.signal).toBeInstanceOf(AbortSignal);
  expect(vi.getTimerCount()).toBe(0);
});
it("a failure is passed on as it is, and no timer is left behind", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
  await expect(fetchThatEnds()("https://x")).rejects.toThrow("fetch failed");
  expect(vi.getTimerCount()).toBe(0);
});
it("the caller's own stop still stops it, before the limit and with the caller's reason; and that is not 'unanswered'", async () => {
  const f = never();
  const ask = fetchThatEnds();
  const mine = new AbortController();
  const p = fails(ask(WHO, { ...me("a"), signal: mine.signal }));
  await vi.advanceTimersByTimeAsync(1_000);
  mine.abort(new Error("the visitor left"));
  expect((await p)?.e.message).toBe("the visitor left");
  expect(vi.getTimerCount()).toBe(0);
  void ask(WHO, me("a")).catch(() => {});
  expect(f).toHaveBeenCalledTimes(2);   // asked again: nothing was remembered
});
it("a request already stopped by the caller never waits", async () => {
  never();
  await expect(fetchThatEnds()("https://x", { signal: AbortSignal.abort(new Error("gone")) })).rejects.toThrow("gone");
});
it("reads the address and the token however the client passes them (a URL, a Request, a Headers)", async () => {
  const f = never();
  const ask = fetchThatEnds();
  await fails(ask(new URL(WHO), { headers: new Headers({ authorization: "Bearer a" }) }));
  expect((await fails(ask(WHO, me("a"))))?.ms).toBe(0);
  expect(f).toHaveBeenCalledTimes(1);
});
