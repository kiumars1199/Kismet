// @vitest-environment jsdom
// The invite page, signed out: it asked for the invite link, was refused (401), and asked again every 30 seconds for as long as the tab
// stayed open (Dec 25). Once the answer is "signed out" it stops. Signed in, it still refreshes the count.
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useInvite } from "@/components/share/InvitePanel";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const flush = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(0); }); };

it("signed out: asks once, then never again", async () => {
  const f = vi.fn(() => Promise.resolve(new Response("{}", { status: 401 })));
  vi.stubGlobal("fetch", f);
  const { result } = renderHook(() => useInvite());
  await flush();
  expect(f).toHaveBeenCalledTimes(1);
  expect(result.current.off).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60_000); });
  document.dispatchEvent(new Event("visibilitychange"));
  await flush();
  expect(f).toHaveBeenCalledTimes(1);
});

it("signed in: still refreshes every 30 seconds", async () => {
  const f = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ code: "abcd2345", url: "https://x/invite/abcd2345", verified: 1, target: 5, rewarded: false, comp_until: null }), { status: 200 })));
  vi.stubGlobal("fetch", f);
  const { result } = renderHook(() => useInvite());
  await flush();
  expect(result.current.info?.verified).toBe(1);
  expect(result.current.off).toBe(false);
  await act(async () => { await vi.advanceTimersByTimeAsync(61_000); });
  expect(f.mock.calls.length).toBe(3);
});

it("a failed request (not a refusal) keeps trying", async () => {
  const f = vi.fn(() => Promise.resolve(new Response("{}", { status: 500 })));
  vi.stubGlobal("fetch", f);
  const { result } = renderHook(() => useInvite());
  await flush();
  expect(result.current.error).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(31_000); });
  expect(f.mock.calls.length).toBe(2);
});

// Dec 25: an answer whose body is never read stays open in the browser. Signed out on /invite the refusal was held for as long as the page
// lived, and the next pages opened in that tab could wait behind it.
const answer = (status: number, body: unknown) => {
  const cancel = vi.fn(async () => undefined), json = vi.fn(async () => body);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: status < 400, status, json, body: { cancel } })));
  return { cancel, json };
};

it.each([401, 404, 503, 500])("a refused answer (%i) is let go, not left open", async (status) => {
  const { cancel, json } = answer(status, { error: "Sign in to use this." });
  renderHook(() => useInvite());
  await flush();
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(json).not.toHaveBeenCalled();
});

it("a good answer is read, not thrown away", async () => {
  const { cancel, json } = answer(200, { code: "abcd2345", url: "https://x/invite/abcd2345", verified: 0, target: 5, rewarded: false, comp_until: null });
  const { result } = renderHook(() => useInvite());
  await flush();
  expect(json).toHaveBeenCalledTimes(1);
  expect(cancel).not.toHaveBeenCalled();
  expect(result.current.info?.code).toBe("abcd2345");
});
