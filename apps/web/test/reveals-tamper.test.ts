// Audit fix (Dec 12): rows a Free user writes into drawer_reveals by hand never unlock more than the daily allowance.
import { describe, expect, it, vi } from "vitest";

let rows: { market_id: string }[] = [];
const inserted: unknown[] = [];
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined }) }));
vi.mock("@/lib/auth/server", () => ({
  COOKIE_OPTIONS: {},
  supabaseServer: async () => ({
    from: () => ({
      select: () => ({ eq: async () => ({ data: rows }) }),
      insert: async (r: unknown) => { inserted.push(r); return { error: null }; },
    }),
  }),
}));

describe("Free reveals", () => {
  const user = { id: "u1", email: "u@x.test" } as never;
  const req = new Request("http://test/");
  it("up to the allowance: a market already opened today re-opens, a new one is counted", async () => {
    const { reveal } = await import("@/lib/data/reveals");
    rows = [{ market_id: "a" }];
    expect(await reveal(req, "free", user, "a")).toEqual({ ok: true, left: 2 });
    expect((await reveal(req, "free", user, "b")).ok).toBe(true);
    rows = [{ market_id: "a" }, { market_id: "b" }, { market_id: "c" }];
    expect((await reveal(req, "free", user, "d")).ok).toBe(false);
    expect((await reveal(req, "free", user, "c")).ok).toBe(true);
  });
  it("more rows than the allowance today (written by hand): none of them unlocks anything", async () => {
    const { reveal } = await import("@/lib/data/reveals");
    rows = Array.from({ length: 500 }, (_, i) => ({ market_id: `m${i}` }));
    expect(await reveal(req, "free", user, "m7")).toEqual({ ok: false, left: 0 });
  });
});
