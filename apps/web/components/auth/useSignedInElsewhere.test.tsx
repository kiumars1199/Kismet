// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calmDestination, onSite, useSignedInElsewhere } from "./useSignedInElsewhere";

let user: unknown = null;
let status = 200;
let asked = 0;
let visible = true;
beforeEach(() => {
  user = null; status = 200; asked = 0; visible = true;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (visible ? "visible" : "hidden") });
  vi.stubGlobal("fetch", vi.fn(async () => { asked++; return new Response(JSON.stringify({ user }), { status }); }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const comeBack = async () => { await act(async () => { document.dispatchEvent(new Event("visibilitychange")); await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); }); };

describe("useSignedInElsewhere", () => {
  it("asks nothing until the person comes back to the tab", async () => {
    const go = vi.fn();
    renderHook(() => useSignedInElsewhere(true, "/", go));
    await new Promise((r) => setTimeout(r, 20));
    expect(asked).toBe(0);
    expect(go).not.toHaveBeenCalled();
  });
  it("back in the tab and still signed out: stays", async () => {
    const go = vi.fn();
    renderHook(() => useSignedInElsewhere(true, "/", go));
    await comeBack();
    expect(asked).toBe(1);
    expect(go).not.toHaveBeenCalled();
  });
  it("back in the tab and signed in: goes where they were going, once", async () => {
    const go = vi.fn();
    renderHook(() => useSignedInElsewhere(true, "/m/123?side=0", go));
    user = { id: "u1" };
    await comeBack();
    await comeBack();
    expect(go).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledWith("/m/123?side=0");
  });
  it("a hidden tab asks nothing", async () => {
    const go = vi.fn();
    renderHook(() => useSignedInElsewhere(true, "/", go));
    user = { id: "u1" }; visible = false;
    await comeBack();
    expect(asked).toBe(0);
  });
  it("not waiting for an email (the form itself): asks nothing", async () => {
    const go = vi.fn();
    renderHook(() => useSignedInElsewhere(false, "/", go));
    user = { id: "u1" };
    await comeBack();
    expect(asked).toBe(0);
    expect(go).not.toHaveBeenCalled();
  });
  it("a failed or refused check changes nothing", async () => {
    const go = vi.fn();
    renderHook(() => useSignedInElsewhere(true, "/", go));
    status = 500; user = { id: "u1" };
    await comeBack();
    expect(go).not.toHaveBeenCalled();
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
    await comeBack();
    expect(go).not.toHaveBeenCalled();
  });
  it("a check lost on the way ends, and the next return asks again", async () => {
    vi.useFakeTimers();
    try {
      const go = vi.fn();
      vi.stubGlobal("fetch", vi.fn((_: string, i: RequestInit) => new Promise((_ok, no) => i.signal!.addEventListener("abort", () => no(i.signal!.reason)))));
      renderHook(() => useSignedInElsewhere(true, "/", go));
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(8_000);
      vi.stubGlobal("fetch", vi.fn(async () => Response.json({ user: { id: "u1" } })));
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
      expect(go).toHaveBeenCalledWith("/");
    } finally { vi.useRealTimers(); }
  });
  it("after the screen is left, coming back asks nothing", async () => {
    const go = vi.fn();
    const h = renderHook(({ w }) => useSignedInElsewhere(w, "/", go), { initialProps: { w: true } });
    h.rerender({ w: false });
    user = { id: "u1" };
    await comeBack();
    expect(asked).toBe(0);
  });
  it.each([["/", "/"], ["/check?find=colts", "/check?find=colts"], ["//evil.example", "/"], ["/\\evil.example", "/"], ["https://evil.example", "/"], ["javascript:alert(1)", "/"], ["", "/"]])("only ever a path on this site: %s → %s", (next, to) => {
    expect(onSite(next)).toBe(to);
  });
});

// A plan picked before sign-up: /pricing?start=<plan> opens that plan's checkout by itself. The tab that opened the email link already
// did, and may still be on the payment page. This tab must not open a second one.
describe("the returning tab never starts a checkout", () => {
  it.each([
    ["/pricing?start=premium_monthly", "/pricing"],
    ["/pricing?start=pro_yearly", "/pricing"],
    ["/pricing?start=pro_yearly&ref=abc", "/pricing?ref=abc"],
    ["/pricing?ref=abc&start=pro_yearly", "/pricing?ref=abc"],
    ["/pricing?start=", "/pricing"],
    ["/pricing", "/pricing"],
    ["/pricing?ref=abc", "/pricing?ref=abc"],
    ["/", "/"],
    ["/check?find=colts", "/check?find=colts"],
    ["/m/123?side=0&start=1", "/m/123?side=0&start=1"],
    ["//evil.example/pricing?start=pro_yearly", "/"],
  ])("%s → %s", (next, to) => expect(calmDestination(next)).toBe(to));

  it("signed in on return with a plan link: goes to Pricing, with nothing to start", async () => {
    const go = vi.fn();
    renderHook(() => useSignedInElsewhere(true, "/pricing?start=premium_monthly", go));
    user = { id: "u1" };
    await comeBack();
    expect(go).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledWith("/pricing");
  });
});
