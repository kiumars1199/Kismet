// Dec 25: My list asked for each saved bet in a request of its own, and the server answers 60 a minute: past 60 saved, the rest said "Couldn't load".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tier } from "@/lib/entitlements";
import type { MarketResponse, SomeMarkets } from "@/lib/api";
import type { Quotes } from "@/lib/reprice";

const h = vi.hoisted(() => ({ tier: "pro" as Tier }));
vi.mock("@/lib/auth/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/server")>()),
  getMe: async () => ({ user: null, tier: h.tier }), getTier: async () => h.tier, authEnabled: () => false, getUser: async () => null,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));

const { memoryLimiter, rowBudget, setLimiter, FREE_ROWS_PER_HOUR } = await import("@/lib/abuse");
const { getStore, getStoreFor } = await import("@/lib/data/store");
const { _setReprice } = await import("@/lib/data/respond");
const some = (await import("@/app/api/markets/some/route")).GET;
const one = (await import("@/app/api/markets/[id]/route")).GET;
const { fetchRow, SOME_MAX } = await import("@/lib/api");

const ask = (ids: string[]) => some(new Request(`http://x/api/markets/some?ids=${ids.map(encodeURIComponent).join(",")}`));
const single = async (id: string) => ((await (await one(new Request(`http://x/api/markets/${id}`), { params: Promise.resolve({ id }) })).json()) as MarketResponse).market;

beforeEach(() => { setLimiter(memoryLimiter()); h.tier = "pro"; });
afterEach(() => { _setReprice(null); vi.unstubAllGlobals(); });

describe("GET /api/markets/some", () => {
  it.each(["free", "pro", "premium"] as const)("%s: every row is exactly what the bet's own address gives, and an unknown one is null", async (tier) => {
    h.tier = tier;
    const s = await getStoreFor(tier), ids = [...s.flags.slice(0, 3), ...s.markets.slice(0, 5)].map((m) => m.id);
    const { markets } = (await (await ask([...ids, "nope", ids[0]!])).json()) as SomeMarkets;
    expect(Object.keys(markets).sort()).toEqual([...new Set([...ids, "nope"])].sort());
    expect(markets.nope).toBeNull();
    for (const id of ids) expect(markets[id]).toEqual(await single(id));
  });
  it("live prices for a paid plan in one call for all of them; none for Free", async () => {
    const calls: string[][] = [];
    _setReprice(async (tokens: string[]): Promise<Quotes> => { calls.push(tokens); return new Map(tokens.map((t) => [t, { at: 42, ask: 0.5, bid: 0.49 }])); });
    const ids = (await getStore()).markets.slice(0, 6).map((m) => m.id);
    const { markets } = (await (await ask(ids)).json()) as SomeMarkets;
    expect(calls).toHaveLength(1);
    expect(markets[ids[0]!]).toEqual(await single(ids[0]!));
    calls.length = 0; h.tier = "free";
    await ask(ids);
    expect(calls).toHaveLength(0);
  });
  it("counts as one request, but every row counts against Free's hourly rows", async () => {
    h.tier = "free";
    const ids = (await getStore()).markets.slice(0, 5).map((m) => m.id);
    await rowBudget(new Request("http://x/"), null, Array.from({ length: FREE_ROWS_PER_HOUR }, (_, i) => `fill-${i}`));
    expect((await ask(ids)).status).toBe(429);
  });
  it("no ids, or more than it answers for: 400", async () => {
    expect((await ask([])).status).toBe(400);
    expect((await ask(Array.from({ length: SOME_MAX + 1 }, (_, i) => `m${i}`))).status).toBe(400);
  });
});

describe("fetchRow", () => {
  const urls: string[] = [];
  const answer = (gone: string[] = [], status = 200) => vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    urls.push(String(u));
    const q = String(u).split("ids=")[1];
    if (status !== 200) return new Response("{}", { status });
    return Response.json(q ? { markets: Object.fromEntries(q.split(",").map(decodeURIComponent).map((id) => [id, gone.includes(id) ? null : { id }])) } : { market: { id: "one" } });
  }));
  beforeEach(() => { urls.length = 0; });
  it("70 bets at the same moment: two requests; the same bet twice is asked once", async () => {
    answer();
    const ids = Array.from({ length: 70 }, (_, i) => (i ? `m${i}` : "kalshi:KX-A"));
    const got = await Promise.all([...ids, "m1"].map(fetchRow));
    expect(got.map((m) => m.id)).toEqual([...ids, "m1"]);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toMatch(/^\/api\/markets\/some\?ids=kalshi%3AKX-A,m1,/);
  });
  it("one by itself asks its own address", async () => {
    answer();
    expect((await fetchRow("one")).id).toBe("one");
    expect(urls).toEqual(["/api/markets/one"]);
  });
  it("one not listed any more fails as its own address would; the others are fine", async () => {
    answer(["b"]);
    const [a, b] = await Promise.allSettled([fetchRow("a"), fetchRow("b")]);
    expect(a.status).toBe("fulfilled");
    expect((b as PromiseRejectedResult).reason.message).toMatch(/HTTP 404$/);
  });
  it("a failed request fails every bet in it, and is not taken for \"gone\"", async () => {
    answer([], 503);
    for (const r of await Promise.allSettled([fetchRow("a"), fetchRow("b")])) expect((r as PromiseRejectedResult).reason.message).toMatch(/HTTP 503$/);
  });
});
