// Dec 26: a link to a Polymarket bet that is over (My bets, an alert, one a friend shared) opened "404 This page doesn't exist".
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PolymarketOver } from "@/components/market/KalshiOver";
import { NO_ANSWER } from "@/lib/data/kalshi-over";
import { _resetPolyOver, polyOver, type PolyOver } from "@/lib/data/poly-over";

const won = { question: "Chiefs vs. Bills", outcomes: '["Chiefs","Bills"]', closed: true, umaResolutionStatus: "resolved", outcomePrices: '["1","0"]' };
const gamma = (m: object, status = 200) => { const f = vi.fn(async (_u: string) => Response.json(m, { status })); vi.stubGlobal("fetch", f); return f; };
const yes = async () => true;
const words = async (m: object, side: 0 | 1 | null) => { gamma(m); _resetPolyOver(); return renderToStaticMarkup(<PolymarketOver bet={(await polyOver("123", yes)) as PolyOver} side={side} />).replace(/<[^>]+>/g, " ").replace(/ +/g, " "); };
beforeEach(() => { _resetPolyOver(); vi.stubEnv("DATA_CLOCK", ""); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("says what the bet was and whether the side of the link won", async () => {
  expect(await words(won, 0)).toContain("Chiefs vs. Bills: Chiefs This bet won. The result was Chiefs.");
  expect(await words(won, 1)).toContain("Chiefs vs. Bills: Bills This bet lost. The result was Chiefs.");
  expect(await words(won, null)).toContain("Chiefs vs. Bills This bet is over. The result was Chiefs.");
});
it("no winner, closed but not final, and one Polymarket still sells", async () => {
  expect(await words({ ...won, outcomePrices: '["0.5","0.5"]' }, 0)).toContain("no winner. Polymarket paid each side half of the full payout.");
  expect(await words({ ...won, umaResolutionStatus: "disputed" }, 0)).toContain("hasn&#x27;t posted the final result yet");
  expect(await words({ ...won, closed: false, outcomePrices: '["0.6","0.4"]' }, 0)).toContain("doesn&#x27;t list this bet right now");
});
it("asks once about a final bet, never over the limit, never about an id that is not Polymarket's", async () => {
  const f = gamma(won);
  await polyOver("123", yes); await polyOver("123", yes, Date.now() + 86_400_000);
  expect(f).toHaveBeenCalledTimes(1);
  expect(await polyOver("456", async () => false)).toBe(NO_ANSWER);
  for (const id of ["own-1", "combo-1", "../x", "kalshi-KX", "%2F", ""]) expect(await polyOver(id, yes)).toBeNull();
  expect(f).toHaveBeenCalledTimes(1);
});
it("no such bet: the usual page not found; busy or down: no answer (Jan 2)", async () => {
  gamma({ type: "not found error" }, 404); expect(await polyOver("123", yes)).toBeNull();
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); })); expect(await polyOver("123", yes)).toBe(NO_ANSWER);
  gamma({}, 429); expect(await polyOver("123", yes)).toBe(NO_ANSWER);
});
