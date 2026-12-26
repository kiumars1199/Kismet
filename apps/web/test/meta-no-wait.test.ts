// Dec 25: on a fresh server /api/meta waited for the 35 MB Polymarket index, for a count no page shows. It answers after a moment without it.
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.doUnmock("@/lib/data/store"); vi.resetModules(); });

it("/api/meta answers although the Polymarket index is still loading", async () => {
  vi.resetModules();
  vi.doMock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getPolymarketIndex: () => new Promise(() => {}) }));
  const { GET } = await import("@/app/api/meta/route");
  const t = Date.now();
  const b = await (await GET()).json();
  expect(Date.now() - t).toBeLessThan(4_000);
  expect(b.counts.markets).toBeGreaterThan(0);
  expect(b.counts.polymarket).toBe(b.counts.polymarket_priced);
  expect(b.meta.scanned_at).toBeGreaterThan(0);
});

// Dec 26: it was still unpacked beside the bets, on the same processor, while the visitor waited for them
it("the Polymarket index is started only once the bets are in", async () => {
  vi.resetModules();
  const order: string[] = [];
  vi.doMock("@/lib/data/store", async (orig) => {
    const real = await orig<typeof import("@/lib/data/store")>();
    return {
      ...real,
      getStoreFor: async (tier: Parameters<typeof real.getStoreFor>[0]) => { const s = await real.getStoreFor(tier); await new Promise((r) => setTimeout(r, 30)); order.push("bets"); return s; },
      getPolymarketIndex: async () => { order.push("polymarket"); return undefined; },
    };
  });
  const { GET } = await import("@/app/api/meta/route");
  expect((await GET()).status).toBe(200);
  expect(order.slice(0, 2)).toEqual(["bets", "polymarket"]);
});
