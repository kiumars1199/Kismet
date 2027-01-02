// @vitest-environment jsdom
// Dec 26: a signed-out page is the same stored page for everyone, so it never knows the time-zone cookie and sent the browser's zone to
// /api/tz again on every page a visitor opened. What was sent is remembered in this browser for a week.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { ClockProvider, forgetBrowserZone } from "@/components/clock";

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
let ok = true;
const post = vi.fn(async () => new Response(null, { status: ok ? 204 : 500 }));
const open = (saved: string | null = null) => { forgetBrowserZone(); return render(<ClockProvider zone={saved} saved={saved} now={Date.now()}><p>x</p></ClockProvider>); };
beforeEach(() => { ok = true; post.mockClear(); localStorage.clear(); vi.stubGlobal("fetch", post); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it("the first page sends the zone; the next pages do not", async () => {
  open();
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  expect(post.mock.calls[0]![0 as never]).toBe("/api/tz");
  await waitFor(() => expect(localStorage.getItem("tz-sent")).toContain(zone));
  cleanup();
  open();
  open();
  await new Promise((r) => setTimeout(r, 20));
  expect(post).toHaveBeenCalledTimes(1);
});
it("a send that failed is tried again on the next page", async () => {
  ok = false;
  open();
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  await new Promise((r) => setTimeout(r, 20));
  expect(localStorage.getItem("tz-sent")).toBeNull();
  cleanup();
  ok = true;
  open();
  await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
});
it("after a week it is sent again, so a cleared cookie comes back", async () => {
  localStorage.setItem("tz-sent", `${zone}|${Date.now() - 8 * 86_400_000}`);
  open();
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
});
it("a different zone (the phone travelled) is sent at once", async () => {
  localStorage.setItem("tz-sent", `Pacific/Kiritimati|${Date.now()}`);
  open();
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
});
it("a page that knows the cookie already holds this zone sends nothing, as before", async () => {
  open(zone);
  await new Promise((r) => setTimeout(r, 20));
  expect(post).not.toHaveBeenCalled();
});
it("storage off: sent on each page, as before, and nothing breaks", async () => {
  const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("off"); });
  const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("off"); });
  open();
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  cleanup();
  open();
  await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  get.mockRestore(); set.mockRestore();
});
it("a page that knows the cookie holds another zone always sends, whatever was remembered", async () => {
  localStorage.setItem("tz-sent", `${zone}|${Date.now()}`);
  open(zone === "Pacific/Kiritimati" ? "UTC" : "Pacific/Kiritimati");
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
});
