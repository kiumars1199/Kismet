// Jan 2: what the servers share (lib/data/shared-page.ts) kept "there are no Kalshi bets" from one server that couldn't read Kalshi's list, so every
// server left Kalshi out of Today and Parlay, for a minute and, in a quiet hour, for the next visitor too.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SharedPage } from "@/lib/data/shared-page";
import type { FilterState } from "@/lib/filters/state";

/** Vercel's data cache: an answer is kept, an error is not. */
const kept = new Map<string, unknown>();
vi.mock("next/cache", () => ({ unstable_cache: (f: () => Promise<unknown>, key: string[]) => async () => {
  const k = key.join("|");
  if (!kept.has(k)) kept.set(k, await f());
  return structuredClone(kept.get(k));
} }));
const h = vi.hoisted(() => ({ rows: 0 }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => (h.rows ? { rows: Array(h.rows).fill([]) } : undefined) }));
const { sharedKalshiPage, sharedFlag } = await import("@/lib/data/shared-page");
const { kalshiHomeOn } = await import("@/lib/data/kalshi-home");

const q = { q: "celtics" } as FilterState, page = { scanned_at: 1, page: { rows: [], total: 7 } } as unknown as SharedPage;
beforeEach(() => { kept.clear(); h.rows = 0; vi.stubEnv("VERCEL", "1"); vi.stubEnv("SHARED_PAGE_CACHE", "1"); vi.stubEnv("KALSHI_DATA_PERMISSION", "true"); });
afterEach(() => vi.unstubAllEnvs());

it("a list: no Kalshi data is not kept, and is worked out once; the next server's page is kept", async () => {
  const none = vi.fn(async () => null);
  expect(await sharedKalshiPage(q, none)).toBeNull();
  expect(none).toHaveBeenCalledTimes(1);
  expect(await sharedKalshiPage(q, async () => page)).toEqual(page);
  expect(await sharedKalshiPage(q, none)).toEqual(page);   // the server without the list now has the page
  expect(none).toHaveBeenCalledTimes(1);
});
it("is there a Kalshi list: yes is shared, no is this server's own", async () => {
  const me = { user: { id: "u" }, tier: "pro" } as unknown as Parameters<typeof kalshiHomeOn>[0];
  expect(await kalshiHomeOn(me)).toBe(false);
  h.rows = 1;
  expect(await kalshiHomeOn(me)).toBe(true);
  h.rows = 0;
  expect(await kalshiHomeOn(me)).toBe(true);
});
it("anything else shared: an answer that throws is not kept", async () => {
  await expect(sharedFlag("x", async () => { throw new Error("no"); })).rejects.toThrow("no");
  expect(await sharedFlag("x", async () => 5)).toBe(5);
});
