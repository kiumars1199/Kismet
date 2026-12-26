import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComboQuote } from "@/lib/kalshiCombo";
import { lookupCombo } from "@/lib/kalshiCombo";
import { checkPairs, parlayPrices } from "@/lib/kalshiParlayCheck";

const m = (t: string, ev: string, volume: number, hours_to_close = 24, niche = "nfl") => ({ id: `kalshi:${t}`, event_id: ev, kalshi_ticker: t, niche, volume, hours_to_close });
const games = [m("KXNFLGAME-A-1", "A", 5), m("KXNFLGAME-A-2", "A", 9), m("KXNFLGAME-B-1", "B", 8), m("KXNBAGAME-C-1", "C", 7, 24, "nba"), m("KXNBAGAME-D-1", "D", 6, 24, "nba"), m("KXNFLGAME-E-1", "E", 99, 1), m("KXGOLD-1", "F", 99, 24, "gold")];
const say = (...answers: ComboQuote[]) => vi.fn(async () => answers.shift()!);

describe("does Kalshi price our parlays", () => {
  beforeEach(() => {
    vi.stubEnv("KALSHI_API_KEY_ID", "id");
    vi.stubEnv("KALSHI_PRIVATE_KEY", generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" }) as string);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("tries the busiest games, one bet per event, none about to start", () => {
    expect(checkPairs(games).map((p) => p.map((l) => l.ticker))).toEqual([["KXNFLGAME-A-2", "KXNFLGAME-B-1"], ["KXNBAGAME-C-1", "KXNBAGAME-D-1"]]);
  });
  it("on when Kalshi prices one or says nobody is selling; the second pair is tried when the first can't be combined", async () => {
    const look = say({ ok: false, error: "no combo" }, { ok: true, ticker: "T", ask: 0.2, ask_cents: 20 });
    expect((await parlayPrices(async () => games, look)).state).toBe("on");
    expect(look).toHaveBeenCalledTimes(2);
    expect((await parlayPrices(async () => games, say({ ok: false, error: "none", code: "no_ask" }))).state).toBe("on");
  });
  it("an estimate when Kalshi refuses the key or there is none (then nothing is loaded or asked); unknown otherwise", async () => {
    expect((await parlayPrices(async () => games, say({ ok: false, error: "x", code: "auth" }))).state).toBe("estimate");
    expect(await parlayPrices(async () => games, say({ ok: false, error: "busy" }, { ok: false, error: "busy" }))).toEqual({ state: "unknown", why: "busy" });
    vi.stubEnv("KALSHI_PRIVATE_KEY", "");
    const load = vi.fn();
    expect((await parlayPrices(load)).state).toBe("estimate");
    expect(load).not.toHaveBeenCalled();
  });
  it("a refused key is told apart from Kalshi being down", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const f = (status: number) => (async () => new Response("{}", { status })) as unknown as typeof fetch;
    const legs = [{ ticker: "KXA-1", side: "yes" as const }, { ticker: "KXB-2", side: "yes" as const }];
    expect(await lookupCombo({ legs }, f(401), "https://k.test")).toMatchObject({ ok: false, code: "auth" });
    expect(await lookupCombo({ legs }, f(500), "https://k.test")).not.toHaveProperty("code");
  });
});
