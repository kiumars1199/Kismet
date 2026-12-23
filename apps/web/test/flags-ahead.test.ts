// Dec 23: the payout tabs' counts fetch each range's own first page, so a tap on a tab has its bets already (lib/api.ts fetchFlagsAhead).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const urls: string[] = [];
let status = 200;
beforeEach(() => {
  vi.resetModules();
  urls.length = 0; status = 200;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubGlobal("fetch", vi.fn(async (u: string) => { urls.push(String(u)); return Response.json(status === 200 ? { rows: [], total: urls.length } : { error: "down" }, { status }); }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const mid = { pays_min: 1.5, pays_max: 3 };

describe("lists fetched ahead", () => {
  it("answer the same question without a second request, for a minute", async () => {
    const { fetchFlags, fetchFlagsAhead } = await import("@/lib/api");
    const first = await fetchFlagsAhead(mid);
    expect(await fetchFlags(mid)).toBe(first);
    expect(await fetchFlagsAhead(mid)).toBe(first);
    expect(urls).toHaveLength(1);
    await fetchFlags({ ...mid, page: 2 });      // another question
    await fetchFlags({ pays_min: 3 });
    expect(urls).toHaveLength(3);
    vi.setSystemTime(Date.now() + 61_000);
    expect(await fetchFlags(mid)).not.toBe(first);
    expect(urls).toHaveLength(4);
  });
  it("a retry asks again, and a failure is not kept", async () => {
    const { fetchFlags, fetchFlagsAhead } = await import("@/lib/api");
    await fetchFlagsAhead(mid);
    await fetchFlags(mid, { cache: "no-store" });
    expect(urls).toHaveLength(2);
    status = 500;
    await expect(fetchFlagsAhead({ pays_min: 3 })).rejects.toThrow();
    status = 200;
    await fetchFlags({ pays_min: 3 });
    expect(urls.length).toBeGreaterThanOrEqual(4);
  });
});
