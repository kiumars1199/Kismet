// Audit fixes (Dec 12): API inputs that crashed or returned the wrong thing.
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildStore, loadRaw } from "@/lib/data/store";
import { biggerPayout } from "@/lib/check/bigger";
import { allRows } from "@/lib/topBets";

let tier = "premium";
vi.mock("@/lib/auth/server", () => ({
  getMe: async () => ({ user: { id: "u1", email: "u@x.test" }, tier, beta: false }),
  getUser: async () => ({ id: "u1", email: "u@x.test" }),
  authEnabled: () => false,
}));

describe("API audit fixes", () => {
  afterEach(() => { vi.unstubAllEnvs(); tier = "premium"; });

  it("a search with no letter or digit (an emoji, %) matches nothing instead of every market", async () => {
    const store = buildStore(await loadRaw());
    expect(store.search.find("💩")?.size).toBe(0);
    expect(store.search.find("%")?.size).toBe(0);
    expect(store.search.find("   ")).toBeNull();   // an empty search is still "no search"
  });

  it("the bigger-payout suggestion only offers bets from the allowed set (Free: its sample)", async () => {
    const store = buildStore(await loadRaw());
    const rows = allRows(store, { view: "flags", verdicts: ["worth it"] });
    const hit = rows.map((r) => ({ r, b: biggerPayout(store, r.market.id, r.side.side_index as 0 | 1) })).find((x) => x.b);
    expect(hit).toBeTruthy();
    const { r, b } = hit!;
    expect(biggerPayout(store, r.market.id, r.side.side_index as 0 | 1, new Set())).toBeNull();
    expect(biggerPayout(store, r.market.id, r.side.side_index as 0 | 1, new Set([b!.id]))?.id).toBe(b!.id);
  });

  it("an event slug holding a literal % is a 404, not a 500", async () => {
    vi.resetModules();
    vi.stubEnv("DATA_CLOCK", "scan");
    const { GET } = await import("@/app/api/events/by-slug/[slug]/route");
    const res = await GET(new Request("http://test/api/events/by-slug/100%25-sure"), { params: Promise.resolve({ slug: "100%-sure" }) } as never);
    expect(res.status).toBe(404);
  });
});

describe("an empty list is one page, never zero (audit, Dec 12)", () => {
  it("apply() on nothing says pages: 1", async () => {
    const { apply } = await import("@/lib/filters/apply");
    const { FilterState } = await import("@/lib/filters/state");
    const store = buildStore(await loadRaw());
    const r = apply(store, FilterState.parse({ q: "zzqxjv nothing matches this" }));
    expect(r.total).toBe(0);
    expect(r.pages).toBe(1);
  });
});
