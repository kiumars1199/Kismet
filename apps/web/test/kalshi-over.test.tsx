// Dec 26: every link to a Kalshi bet that is over (My bets, My list, a "bet is decided" alert) opened "404 This page doesn't exist".
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { KalshiOver } from "@/components/market/KalshiOver";
import { _setKalshiFetch } from "@/lib/data/kalshi-live";
import { _resetOver, overBet } from "@/lib/data/kalshi-over";

const ID = "kalshi:KXNFLGAME-26DEC26CININD-CIN";
const won = { title: "Cincinnati wins", yes_sub_title: "Cincinnati", status: "finalized", result: "yes" };
const kalshi = (market: object | null, status = 200) => { const f = vi.fn(async (_u: string) => Response.json(market ? { market } : {}, { status })); vi.stubGlobal("fetch", f); return f; };
const yes = async () => true;
const words = async (market: object, side: 0 | 1 | null) => { kalshi(market); _resetOver(); return renderToStaticMarkup(<KalshiOver bet={(await overBet(ID, yes))!} side={side} />).replace(/<[^>]+>/g, " ").replace(/ +/g, " "); };
beforeEach(() => { _resetOver(); _setKalshiFetch(fetch); });   // "on" in tests
afterEach(() => { _setKalshiFetch(null); vi.unstubAllGlobals(); });

it("says what the bet was and whether the side of the link won", async () => {
  expect(await words(won, 0)).toContain("Cincinnati wins This bet won. The result was Yes.");
  expect(await words(won, 1)).toContain("Cincinnati wins: No This bet lost. The result was Yes.");
  expect(await words(won, null)).toContain("This bet is over. The result was Yes.");
});
it("closed but not final, no winner, and one Kalshi still sells", async () => {
  expect(await words({ ...won, status: "determined" }, 0)).toContain("hasn&#x27;t posted the final result yet");
  expect(await words({ ...won, result: "scalar", settlement_value_dollars: "0.3300" }, 0)).toContain("no winner. Kalshi paid Yes 33% of the full payout and No 67%.");
  expect(await words({ ...won, result: "scalar", settlement_value_dollars: "0.9650" }, 0)).toContain("Kalshi paid Yes 96.5% of the full payout and No 3.5%.");   // was 97% and 4%
  expect(await words({ ...won, status: "active", result: "" }, 0)).toContain("doesn&#x27;t list this bet right now");
});
it("a player's bet keeps the player's name", async () => {
  expect(await words({ title: "Portland vs Washington: Threes", yes_sub_title: "Trey Murphy III: 1+", status: "finalized", result: "no" }, 0)).toContain("Portland vs Washington: Threes: Trey Murphy III: 1+");
});
it("Kalshi is asked once about a final bet, never over the limit, and never about something that is no ticker", async () => {
  const f = kalshi(won);
  await overBet(ID, yes); await overBet(ID, yes, Date.now() + 86_400_000);
  expect(f).toHaveBeenCalledTimes(1);
  expect(await overBet("kalshi:KXOTHER-1", async () => false)).toBeNull();
  expect(await overBet("kalshi:../x", yes)).toBeNull();
  expect(f).toHaveBeenCalledTimes(1);
});
it("no such bet, or no answer: the usual page not found", async () => {
  kalshi(null, 404); expect(await overBet(ID, yes)).toBeNull();
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); })); expect(await overBet(ID, yes)).toBeNull();
});
