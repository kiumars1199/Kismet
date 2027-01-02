// Dec 26: Sign up, Log in and every signed-in page wait for the site settings (the banner, the Free delay, "sign-ups open"), and nothing
// limited that read. With a database that took the request and never answered, "Create account" got no answer at all. Now it ends after
// 3 s and goes on with the last settings it had (or the defaults), as it does for any other failed read.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ mode: "ok" as "ok" | "hang" | "error", rows: [] as { key: string; value: unknown }[], reads: 0, aborted: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/config", async (orig) => ({ ...(await orig<object>()), DEMO_MODE: false }));
vi.mock("@/lib/auth/server", () => ({
  adminEnabled: () => true,
  supabaseAdmin: () => ({ from: () => ({ select: () => ({ abortSignal: (signal: AbortSignal) => {
    h.reads++;
    if (h.mode === "ok") return Promise.resolve({ data: h.rows, error: null });
    if (h.mode === "error") return Promise.resolve({ data: null, error: { message: "boom" } });
    // never answers, until it is told to stop: then the database client reports the read as failed
    return new Promise((resolve) => signal.addEventListener("abort", () => { h.aborted++; resolve({ data: null, error: { message: "AbortError: This operation was aborted" } }); }));
  } }) }) }),
}));
const { getSettings, bustSettings, SETTINGS_WAIT_MS } = await import("@/lib/settings");
const { settingsNow } = await import("@/lib/settings-core");

beforeEach(() => { vi.useFakeTimers(); bustSettings(); Object.assign(h, { mode: "ok", rows: [], reads: 0, aborted: 0 }); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it("a database that never answers: the page waits 3 s at most, then goes on with what it had", async () => {
  h.mode = "hang";
  let got: unknown = null;
  void getSettings().then((s) => { got = s; });
  await vi.advanceTimersByTimeAsync(SETTINGS_WAIT_MS - 1);
  expect(got).toBeNull();
  await vi.advanceTimersByTimeAsync(1);
  expect(got).toEqual(settingsNow());
  expect(h.aborted).toBe(1);
  expect(SETTINGS_WAIT_MS).toBe(3_000);
});
it("it keeps the last good settings, not the defaults, when a later read hangs", async () => {
  h.rows = [{ key: "banner_on", value: true }, { key: "banner_text", value: "Back soon" }];
  const first = await getSettings();
  expect(first.banner_text).toBe("Back soon");
  bustSettings();
  h.mode = "hang";
  const p = getSettings();
  await vi.advanceTimersByTimeAsync(SETTINGS_WAIT_MS);
  expect((await p).banner_text).toBe("Back soon");
});
it("a read that answers: no waiting, no timer left behind, and one read serves the minute", async () => {
  h.rows = [{ key: "banner_on", value: true }, { key: "banner_text", value: "Hello" }];
  expect((await getSettings()).banner_text).toBe("Hello");
  expect(vi.getTimerCount()).toBe(0);
  await getSettings(); await getSettings();
  expect(h.reads).toBe(1);
  expect(h.aborted).toBe(0);
});
it("a read that fails at once: as before, the last value, at once", async () => {
  h.mode = "error";
  expect(await getSettings()).toEqual(settingsNow());
  expect(vi.getTimerCount()).toBe(0);
});
