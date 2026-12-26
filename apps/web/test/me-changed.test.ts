// Dec 25: a page left open kept its old plan's locks after an upgrade on another device.
import { afterEach, expect, it, vi } from "vitest";
import { _resetMe, loadMe, meChanged } from "@/lib/me";

afterEach(() => { _resetMe(); vi.unstubAllGlobals(); });
const says = (v: object | null) => vi.stubGlobal("fetch", vi.fn(async () => (v ? new Response(JSON.stringify(v), { status: 200 }) : new Response("{}", { status: 500 }))));
const a = { user: { id: "a", email: "a@example.com" }, tier: "free" };

it.each([
  ["the same", a, false], ["a new plan", { ...a, tier: "pro" }, true], ["signed out", { user: null, tier: "free" }, true],
  ["another account", { ...a, user: { id: "b", email: "b@example.com" } }, true], ["no answer", null, false],
])("%s", async (_, now, changed) => {
  says(a); await loadMe();
  says(now);
  expect(await meChanged()).toBe(changed);
});

it("asks nothing before the page knows who this is", async () => {
  says(a);
  expect(await meChanged()).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});
