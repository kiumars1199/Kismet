import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { clearComboCache, lookupCombo } from "./kalshiCombo";

const hb = vi.hoisted(() => ({ tier: "premium" as "free" | "pro" | "premium" }));
vi.mock("@/lib/auth/server", async (orig) => ({ ...(await orig<object>()), getMe: async () => ({ user: null, tier: hb.tier, beta: false }) }));

const BASE = "https://k.test/trade-api/v2";
type Route = unknown | Response;
function fake(routes: Record<string, Route>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const f = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const key = Object.keys(routes).find((k) => url.startsWith(`${BASE}${k}`));
    if (!key) return new Response("{}", { status: 404 });
    const v = routes[key];
    return v instanceof Response ? v.clone() : new Response(JSON.stringify(v));
  });
  return { f: f as unknown as typeof fetch, calls };
}
const legs = [{ ticker: "KXA-1", side: "yes" as const }, { ticker: "KXB-2", side: "no" as const }];
const COLL = "/multivariate_event_collections/KXMVE";
const base = (extra: Record<string, Route> = {}) => ({
  "/markets/KXA-1": { market: { event_ticker: "EVA" } },
  "/markets/KXB-2": { market: { event_ticker: "EVB" } },
  "/multivariate_event_collections?": { multivariate_contracts: [
    { collection_ticker: "OTHER", associated_events: [{ ticker: "EVA" }] },
    { collection_ticker: "KXMVE", size_min: 2, size_max: 5, associated_events: [{ ticker: "EVA", is_yes_only: false }, { ticker: "EVB", is_yes_only: false }] },
  ] },
  [COLL]: { market_ticker: "KXMVE-COMBO-1", event_ticker: "KXMVE-E", market: { yes_ask_dollars: "0.2735" } },
  ...extra,
});

describe("Kalshi combo check", () => {
  beforeEach(() => {
    clearComboCache();
    vi.stubEnv("KALSHI_API_KEY_ID", "test-key-id");
    vi.stubEnv("KALSHI_PRIVATE_KEY", generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" }) as string);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("finds the collection, creates or gets the combo market with a signed POST and reads the exact dollar ask", async () => {
    const { f, calls } = fake(base());
    expect(await lookupCombo({ legs }, f, BASE)).toEqual({ ok: true, ticker: "KXMVE-COMBO-1", ask: 0.2735, ask_cents: 27 });
    expect(calls.find((c) => c.url.includes("/multivariate_event_collections?"))!.url).toContain("associated_event_ticker=EVA");
    const post = calls.find((c) => c.init?.method === "POST")!;
    expect(post.url).toBe(`${BASE}${COLL}`);
    const h = post.init!.headers as Record<string, string>;
    expect(h["KALSHI-ACCESS-KEY"]).toBe("test-key-id");
    expect(h["KALSHI-ACCESS-TIMESTAMP"]).toMatch(/^\d+$/);
    expect(h["KALSHI-ACCESS-SIGNATURE"]).toBeTruthy();
    expect(JSON.parse(String(post.init?.body))).toEqual({
      selected_markets: [
        { market_ticker: "KXA-1", event_ticker: "EVA", side: "yes" },
        { market_ticker: "KXB-2", event_ticker: "EVB", side: "no" },
      ],
      with_market_payload: true,
    });
  });

  it("falls back to yes_ask cents, and to GET /markets/{combo} when the POST carries no market", async () => {
    const a = fake(base({ [COLL]: { market_ticker: "KXMVE-COMBO-1", market: { yes_ask: 23 } } }));
    expect(await lookupCombo({ legs }, a.f, BASE)).toMatchObject({ ok: true, ask: 0.23, ask_cents: 23 });
    clearComboCache();
    const b = fake(base({ [COLL]: { market_ticker: "KXMVE-COMBO-1" }, "/markets/KXMVE-COMBO-1": { market: { yes_ask_dollars: "0.3100" } } }));
    expect(await lookupCombo({ legs }, b.f, BASE)).toMatchObject({ ok: true, ask: 0.31 });
  });

  it("refuses a No leg on a yes-only event, and a collection whose size range excludes the leg count", async () => {
    const yesOnly = fake(base({ "/multivariate_event_collections?": { multivariate_contracts: [
      { collection_ticker: "KXMVE", associated_events: [{ ticker: "EVA", is_yes_only: true }, { ticker: "EVB", is_yes_only: true }] },
    ] } }));
    expect(await lookupCombo({ legs }, yesOnly.f, BASE)).toMatchObject({ ok: false, error: expect.stringContaining("Yes") });
    expect(yesOnly.calls.some((c) => c.init?.method === "POST")).toBe(false);
    const size = fake(base({ "/multivariate_event_collections?": { multivariate_contracts: [
      { collection_ticker: "KXMVE", size_min: 3, size_max: 5, associated_events: [{ ticker: "EVA" }, { ticker: "EVB" }] },
    ] } }));
    expect(await lookupCombo({ legs }, size.f, BASE)).toMatchObject({ ok: false, error: expect.stringContaining("number of bets") });
  });

  it("maps Kalshi's 400 codes and 429 to plain messages", async () => {
    for (const [code, text] of [["conflicting_leg_outcomes", "can't all win"], ["duplicated_legs", "twice"], ["invalid_market_combination", "mix of bets"]] as const) {
      clearComboCache();
      const { f } = fake(base({ [COLL]: new Response(JSON.stringify({ code }), { status: 400 }) }));
      expect(await lookupCombo({ legs }, f, BASE)).toMatchObject({ ok: false, error: expect.stringContaining(text) });
    }
    clearComboCache();
    const busy = fake(base({ [COLL]: new Response("{}", { status: 429 }) }));
    expect(await lookupCombo({ legs }, busy.f, BASE)).toEqual({ ok: false, error: "Kalshi is busy, try again in a minute." });
  });

  it("caches by sorted legs: a repeat (any order) makes no second request", async () => {
    const { f, calls } = fake(base());
    await lookupCombo({ legs }, f, BASE);
    const n = calls.length;
    expect(await lookupCombo({ legs: [...legs].reverse() }, f, BASE)).toMatchObject({ ok: true, ask: 0.2735 });
    expect(calls.length).toBe(n);
    expect(calls.filter((c) => c.init?.method === "POST")).toHaveLength(1);
  });

  it("a repeat after 10 seconds reads the same market's price now, without asking Kalshi for a new market", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { f } = fake(base());
      await lookupCombo({ legs }, f, BASE);
      vi.setSystemTime(Date.now() + 11_000);
      const later = fake({ "/markets/KXMVE-COMBO-1": { market: { yes_ask_dollars: "0.3010" } } });
      expect(await lookupCombo({ legs }, later.f, BASE)).toEqual({ ok: true, ticker: "KXMVE-COMBO-1", ask: 0.301, ask_cents: 30 });
      expect(later.calls).toHaveLength(1);
      vi.setSystemTime(Date.now() + 11_000);
      const nobody = fake({ "/markets/KXMVE-COMBO-1": { market: { yes_ask_dollars: "0.0000" } } });
      expect(await lookupCombo({ legs }, nobody.f, BASE)).toMatchObject({ ok: false, code: "no_ask" });
      vi.setSystemTime(Date.now() + 11_000);
      const busy = fake({ "/markets/KXMVE-COMBO-1": new Response("{}", { status: 429 }) });
      expect(await lookupCombo({ legs }, busy.f, BASE)).toMatchObject({ ok: false, error: expect.stringContaining("busy") });   // never the old price as if it were now's
      const gone = fake(base());   // Kalshi no longer has that market (404): found again from the start
      expect(await lookupCombo({ legs }, gone.f, BASE)).toMatchObject({ ok: true, ask: 0.2735 });
      expect(gone.calls.filter((c) => c.init?.method === "POST")).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });

  it("without a key it says so and never calls Kalshi", async () => {
    vi.stubEnv("KALSHI_PRIVATE_KEY", "");
    const { f, calls } = fake(base());
    expect(await lookupCombo({ legs }, f, BASE)).toEqual({ ok: false, error: "Kalshi's own parlay price isn't connected yet.", code: "no_key" });
    expect(calls).toHaveLength(0);
  });

  it("refuses same-event legs and reports a missing collection or network failure", async () => {
    const same = fake({ "/markets/": { market: { event_ticker: "EVA" } } });
    expect(await lookupCombo({ legs }, same.f, BASE)).toMatchObject({ ok: false, error: expect.stringContaining("on the same event") });
    const none = fake(base({ "/multivariate_event_collections?": { multivariate_contracts: [] } }));
    expect(await lookupCombo({ legs }, none.f, BASE)).toMatchObject({ ok: false, error: expect.stringContaining("no parlay") });
    const down = vi.fn(async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await lookupCombo({ legs }, down, BASE)).toMatchObject({ ok: false });
  });

  it("route: Premium (Combos) with KALSHI_DATA_PERMISSION=true only; origin-checked and validated", async () => {
    const { GET, POST } = await import("@/app/api/combos/kalshi/route");
    const req = () => new Request("http://localhost/api/combos/kalshi", { method: "POST", headers: { origin: "http://localhost" }, body: JSON.stringify({ legs }) });
    expect(await (await GET()).json()).toEqual({ enabled: false });   // flag off: off even for Premium
    expect((await POST(req())).status).toBe(404);
    hb.tier = "pro";
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    expect(await (await GET()).json()).toEqual({ enabled: false });   // no Combos on Pro
    expect((await POST(req())).status).toBe(404);
    hb.tier = "premium";
    expect(await (await GET()).json()).toEqual({ enabled: true });
    expect((await POST(new Request("http://localhost/api/combos/kalshi", { method: "POST", headers: { origin: "https://evil.test" }, body: "{}" }))).status).toBe(403);
    expect((await POST(new Request("http://localhost/api/combos/kalshi", { method: "POST", headers: { origin: "http://localhost" }, body: JSON.stringify({ legs: [legs[0]] }) }))).status).toBe(400);
  });
});
