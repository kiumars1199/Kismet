import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fetchEnds, WAIT_MS } from "@/lib/fetchEnds";
import { NO_CONNECTION, searchFailedText } from "@/components/check/CheckClient";

const hang = (_: string, init: RequestInit) => new Promise<Response>((_ok, no) => {
  if (init.signal!.aborted) no(init.signal!.reason);
  init.signal!.addEventListener("abort", () => no(init.signal!.reason));
});
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal("fetch", vi.fn(hang)); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const err = (p: Promise<unknown>) => p.then(() => null, (e: Error) => e);

it("no answer: it ends after 25 s, and reads as no connection", async () => {
  const e = err(fetchEnds("/api/check"));
  await vi.advanceTimersByTimeAsync(WAIT_MS);
  expect(searchFailedText(await e)).toBe(NO_CONNECTION);
});
it("left behind by the page itself: ends at once, as an abort", async () => {
  const ac = new AbortController();
  const e = err(fetchEnds("/api/check", { signal: ac.signal }));
  ac.abort();
  expect((await e)!.name).toBe("AbortError");
  expect((await err(fetchEnds("/api/check", { signal: ac.signal })))!.name).toBe("AbortError");
});
it("an answer comes back as fetch gives it, with what was sent", async () => {
  const ok = new Response("{}");
  vi.stubGlobal("fetch", vi.fn(async () => ok));
  expect(await fetchEnds("/x", { method: "POST", body: "1" })).toBe(ok);
  expect(vi.mocked(fetch).mock.calls[0]![1]).toMatchObject({ method: "POST", body: "1" });
});
