// Jan 2: a server that had just started and could not read Kalshi's list answered "not listed any more" for every Kalshi bet: My list called them
// Closed, and Alerts offered "Remove alerts on finished bets" for bets still open. It also waited two minutes before it read the list again.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SomeMarkets } from "@/lib/api";
import type { KalshiIndex } from "@/lib/data/kalshi-index";

const h = vi.hoisted(() => ({ unread: false }));
vi.mock("@/lib/auth/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/server")>()),
  getMe: async () => ({ user: null, tier: "pro" }), getTier: async () => "pro", authEnabled: () => false, getUser: async () => null,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/data/store", async (orig) => {
  const real = await orig<typeof import("@/lib/data/store")>();
  return { ...real, getKalshiIndex: (): Promise<KalshiIndex | undefined> => (h.unread ? Promise.resolve(undefined) : real.getKalshiIndex()) };
});

const { memoryLimiter, setLimiter } = await import("@/lib/abuse");
const { getStore } = await import("@/lib/data/store");
const some = (await import("@/app/api/markets/some/route")).GET;
const one = (await import("@/app/api/markets/[id]/route")).GET;
const { fetchRow } = await import("@/lib/api");

const OPEN = "kalshi:KXNFLGAME-26DEC00-X", OVER = "kalshi:KXNOPE-26DEC01-X";
const ask = async (ids: string[]) => ((await (await some(new Request(`http://x/api/markets/some?ids=${ids.map(encodeURIComponent).join(",")}`))).json()) as SomeMarkets).markets;
const status = async (id: string) => (await one(new Request(`http://x/api/markets/${id}`), { params: Promise.resolve({ id }) })).status;

beforeEach(() => { setLimiter(memoryLimiter()); vi.stubEnv("DATA_CLOCK", "scan"); vi.stubEnv("KALSHI_DATA_PERMISSION", "true"); h.unread = false; });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("a Kalshi bet while Kalshi's list could not be read", () => {
  it("is left out, or a 503: never 'not listed any more'. Polymarket's bets come as usual", async () => {
    const poly = (await getStore()).markets[0]!.id;
    h.unread = true;
    const got = await ask([OPEN, poly, "nope"]);
    expect(Object.keys(got).sort()).toEqual([poly, "nope"].sort());
    expect(got[poly]?.id).toBe(poly);
    expect(got.nope).toBeNull();
    expect(await status(OPEN)).toBe(503);
  });
  it("with the list read, one that is over is still null and a 404", async () => {
    const got = await ask([OPEN, OVER]);
    expect(got[OPEN]?.id).toBe(OPEN);
    expect(got[OVER]).toBeNull();
    expect(await status(OVER)).toBe(404);
  });
  it("with Kalshi's data switched off none is listed: a 404", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "false");
    h.unread = true;
    expect(await status(OPEN)).toBe(404);
  });
  it("the page reads a bet left out as a failed request, which offers a retry, not as a bet that is gone", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ markets: { a: { id: "a" }, c: null } }));
    const [a, b, c] = await Promise.allSettled([fetchRow("a"), fetchRow("b"), fetchRow("c")]);
    expect(a.status).toBe("fulfilled");
    expect((b as PromiseRejectedResult).reason.message).toMatch(/HTTP 503$/);
    expect((c as PromiseRejectedResult).reason.message).toMatch(/HTTP 404$/);
  });
});

it("a list that could not be read at all is asked for again after 5 seconds, not two minutes", async () => {
  vi.stubEnv("DATA_SOURCE", "supabase"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co"); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc");
  let up = false;
  const f = vi.fn(async (u: string) => (!up ? new Response("down", { status: 503 }) : String(u).endsWith("kalshi_index.json")
    ? Response.json({ meta: { fetched_at: 1000 }, rows: [["KX-1", "Game", "", "sports.nba", "KXNBA", 40, 42, 41, 100, 2_000_000_000, null]] }) : new Response("missing", { status: 400 })));
  vi.stubGlobal("fetch", f);
  vi.useFakeTimers({ toFake: ["Date"], now: 1_800_000_000_000 });
  try {
    vi.resetModules();
    const { getKalshiIndex } = await vi.importActual<typeof import("@/lib/data/store")>("@/lib/data/store");
    expect(await getKalshiIndex()).toBeUndefined();
    up = true;
    const n = f.mock.calls.length;
    expect(await getKalshiIndex()).toBeUndefined();   // not on every request while it is down
    expect(f.mock.calls.length).toBe(n);
    vi.setSystemTime(1_800_000_005_000);
    expect((await getKalshiIndex())?.rows.length).toBe(1);
  } finally { vi.useRealTimers(); }
});
