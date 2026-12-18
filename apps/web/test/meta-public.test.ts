import { afterEach, describe, expect, it, vi } from "vitest";

describe("/api/meta keeps the engine's error strings to itself (audit, Dec 12)", () => {
  afterEach(() => { vi.doUnmock("@/lib/data/respond"); vi.resetModules(); });
  it("odds_budget is only month, used, limit and key", async () => {
    vi.resetModules();
    const real = await vi.importActual<typeof import("@/lib/data/respond")>("@/lib/data/respond");
    vi.doMock("@/lib/data/respond", () => ({
      ...real,
      withStore: async (fn: (s: unknown) => Response) => {
        const { getStore } = await import("@/lib/data/store");
        const s = await getStore();
        return fn({ ...s, meta: { ...s.meta, odds_budget: { month: "2026-12", used: 12, limit: 230, key: true, last_error: "HTTP 500 at https://internal", fair: { error: "boom", leagues: { nfl: "x" } } } } });
      },
    }));
    const { GET } = await import("@/app/api/meta/route");
    const body = await (await GET()).json();
    expect(body.meta.odds_budget).toEqual({ month: "2026-12", used: 12, limit: 230, key: true });
    expect(JSON.stringify(body)).not.toMatch(/internal|boom/);
  });
});
