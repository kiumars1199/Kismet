// @vitest-environment jsdom
// Checkout that opens by itself waits for the page to be loaded (Dec 28): sooner, the browser puts it in Pricing's place in its history, and Back leaves Kismet.
import { afterEach, describe, expect, it, vi } from "vitest";
import { pageLoaded } from "@/components/pricing/Plans";

const state = (v: DocumentReadyState) => Object.defineProperty(document, "readyState", { value: v, configurable: true });
afterEach(() => { vi.useRealTimers(); state("complete"); });

describe("pageLoaded", () => {
  it("goes on at once when the page is loaded", async () => { state("complete"); await expect(pageLoaded()).resolves.toBeUndefined(); });
  it("waits for the page, and not for ever", async () => {
    vi.useFakeTimers();
    state("interactive");
    let done = 0;
    void pageLoaded().then(() => done++);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(done).toBe(0);
    window.dispatchEvent(new Event("load"));
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(1);
    void pageLoaded(4_000).then(() => done++);   // a picture that never comes
    await vi.advanceTimersByTimeAsync(3_900);
    expect(done).toBe(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(2);
  });
});
