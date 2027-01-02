// Jan 2: on a server still building Kalshi's list the search box answered without Kalshi, and the browser gave that answer again for 30 seconds.
import { afterAll, beforeEach, expect, it, vi } from "vitest";

const SCAN = 1795111601;
const state = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows: state.rows, fetchedAt: SCAN }) }));
const suggest = (await import("@/app/api/suggest/route")).GET, search = (await import("@/app/api/check/search/route")).GET;
const { _resetKalshiHome } = await import("@/lib/data/kalshi-home");
beforeEach(() => { vi.stubEnv("KALSHI_DATA_PERMISSION", "true"); _resetKalshiHome(); });
afterAll(() => { vi.unstubAllEnvs(); });
const kept = async (get: typeof suggest, path: string) => { const r = await get(new Request(`http://test${path}`)); expect(r.status).toBe(200); return r.headers.get("Cache-Control"); };

it("an answer made without Kalshi's list is not kept; one with it is, for 30 seconds", async () => {
  state.rows = [];
  expect(await kept(suggest, "/api/suggest?q=celtics")).toBe("private, no-store");
  expect(await kept(search, "/api/check/search?q=celtics&kalshi=1")).toBe("private, no-store");
  expect(await kept(search, "/api/check/search?q=celtics")).toBe("private, max-age=30");   // Kalshi not asked for
  state.rows = [["KXNBAGAME-26DEC22BOSATL-BOS", "Boston vs Atlanta", "Boston", "sports.nba", "KXNBAGAME", 59, 60, 60, 1000, SCAN + 36000]];
  _resetKalshiHome();
  expect(await kept(suggest, "/api/suggest?q=celtics")).toBe("private, max-age=30");
  expect(await kept(search, "/api/check/search?q=celtics&kalshi=1")).toBe("private, max-age=30");
});
