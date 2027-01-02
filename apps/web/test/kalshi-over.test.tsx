// Dec 26: every link to a Kalshi bet that is over (My bets, My list, a "bet is decided" alert) opened "404 This page doesn't exist".
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { KalshiOver, OverNoAnswer } from "@/components/market/KalshiOver";
import { _setKalshiFetch } from "@/lib/data/kalshi-live";
import { NO_ANSWER, _resetOver, overBet, type OverBet } from "@/lib/data/kalshi-over";

const ID = "kalshi:KXNFLGAME-26DEC26CININD-CIN";
const won = { title: "Cincinnati wins", yes_sub_title: "Cincinnati", status: "finalized", result: "yes" };
/** `event`: Kalshi's title for the game; without it that question fails. */
const kalshi = (market: object | null, status = 200, event?: string, event_ticker = "KXNFLGAME-26DEC26CININD") => {
  const f = vi.fn(async (u: string) => (u.includes("/events/") ? Response.json(event ? { event: { event_ticker, title: event } } : {}, { status: event ? 200 : 404 })
    : Response.json(market ? { market: { event_ticker: "KXNFLGAME-26DEC26CININD", ...market } } : {}, { status })));
  vi.stubGlobal("fetch", f); return f;
};
const yes = async () => true;
const bet = async (id = ID, now?: number) => (await overBet(id, yes, now)) as OverBet;
const words = async (market: object, side: 0 | 1 | null, event?: string, eventTicker?: string) => { kalshi(market, 200, event, eventTicker); _resetOver(); return renderToStaticMarkup(<KalshiOver bet={await bet()} side={side} />).replace(/<[^>]+>/g, " ").replace(/ +/g, " "); };
beforeEach(() => { _resetOver(); _setKalshiFetch(fetch); });   // "on" in tests
afterEach(() => { _setKalshiFetch(null); vi.unstubAllGlobals(); });

it("says what the bet was and whether the side of the link won", async () => {
  expect(await words(won, 0)).toContain("Cincinnati wins This bet won.");
  expect(await words(won, 1)).toContain("Cincinnati wins: No This bet lost.");
  expect(await words(won, null)).toContain("Cincinnati wins This bet won.");
});
it("closed but not final, no winner, and one Kalshi still sells", async () => {
  expect(await words({ ...won, status: "determined" }, 0)).toContain("hasn&#x27;t posted the final result yet");
  expect(await words({ ...won, result: "scalar", settlement_value_dollars: "0.3300" }, 0)).toContain("no winner. Kalshi paid this side 33% of the full payout.");
  expect(await words({ ...won, result: "scalar", settlement_value_dollars: "0.9650" }, 1)).toContain("Kalshi paid this side 3.5% of the full payout.");   // was 97% and 4%
  expect(await words({ ...won, status: "active", result: "" }, 0)).toContain("doesn&#x27;t list this bet right now");
});
// Dec 31: "Cincinnati wins" and "Full Game: Over 203.5 points scored" didn't say which game, and gas prices came with Kalshi's ** marks
it("named as it was while it was open, with its game", async () => {
  expect(await words(won, 0, "Cincinnati vs Indianapolis")).toContain("Cincinnati to beat Indianapolis This bet won.");
  expect(await words(won, 1, "Cincinnati vs Indianapolis")).toContain("Cincinnati vs Indianapolis: Cincinnati not to win This bet lost.");
  expect(await words({ title: "Full Game: Over 43.5 points scored", yes_sub_title: "Over 43.5 points", status: "finalized", result: "no" }, 1, "Cincinnati vs Indianapolis: Total Points")).toContain("Cincinnati vs Indianapolis: 43 or fewer points This bet won.");
});
it("the game is asked for by the ticker Kalshi gives, not one read from the bet's", async () => {
  const f = kalshi({ title: "Tre Jones: 10+ points", yes_sub_title: "Tre Jones: 10+", status: "finalized", result: "yes", event_ticker: "KXNBAPTS-26DEC29CHIATL" }, 200, "Chicago vs Atlanta: Points", "KXNBAPTS-26DEC29CHIATL");
  const points = await bet("kalshi:KXNBAPTS-26DEC29CHIATL-CHITJONES30-10");
  expect(f.mock.calls.map((c) => c[0].split("/").slice(-2).join("/"))).toEqual(["markets/KXNBAPTS-26DEC29CHIATL-CHITJONES30-10", "events/KXNBAPTS-26DEC29CHIATL"]);
  expect(points.names).toEqual(["Chicago vs Atlanta: Tre Jones, 10 or more points", "Chicago vs Atlanta: Tre Jones, 9 or fewer points"]);
});
it("another event's title is never used; Kalshi's own title then, without its marks", async () => {
  const gas = { title: "Will average **gas prices** be above $3.14?", yes_sub_title: "Above $3.14", status: "finalized", result: "yes" };
  expect(await words(gas, 0, "Some other event", "KXOTHER-1")).toContain("Will average gas prices be above $3.14? This bet won.");
});
it("a player's bet keeps the player's name", async () => {
  expect(await words({ title: "Portland vs Washington: Threes", yes_sub_title: "Trey Murphy III: 1+", status: "finalized", result: "no" }, 0)).toContain("Portland vs Washington: Threes: Trey Murphy III: 1+");
});
it("Kalshi is asked once about a final bet, never over the limit, and never about something that is no ticker", async () => {
  const f = kalshi(won, 200, "Cincinnati vs Indianapolis");
  await overBet(ID, yes); await overBet(ID, yes, Date.now() + 86_400_000);
  expect(f).toHaveBeenCalledTimes(2);   // the bet and its game
  expect(await overBet("kalshi:KXOTHER-1", async () => false)).toBe(NO_ANSWER);
  expect(await overBet("kalshi:../x", yes)).toBeNull();
  expect(f).toHaveBeenCalledTimes(2);
});
it("a final bet whose game didn't come is asked about again, so its short name doesn't stay", async () => {
  kalshi(won); expect((await bet(ID, 0)).names[0]).toBe("Cincinnati wins");
  kalshi(won, 200, "Cincinnati vs Indianapolis");
  expect((await bet(ID, 61_000)).names[0]).toBe("Cincinnati to beat Indianapolis");
});
it("no such bet: the usual page not found", async () => {
  kalshi(null, 404); expect(await overBet(ID, yes)).toBeNull();
});
// Jan 2: one busy moment at Kalshi and a link in yesterday's email opened "404 This page doesn't exist"
it("Kalshi busy, down or too slow is no answer, not a missing bet, and is asked again next time", async () => {
  for (const status of [429, 500, 503]) { kalshi(null, status); expect(await overBet(ID, yes)).toBe(NO_ANSWER); }
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); })); expect(await overBet(ID, yes)).toBe(NO_ANSWER);
  kalshi(won); expect((await bet()).result).toBe("yes");
  const html = renderToStaticMarkup(<OverNoAnswer from="Kalshi" href="/m/kalshi%3AKX-1?side=1" />);
  expect(html).toContain("We can&#x27;t check this bet right now");
  expect(html).toContain('href="/m/kalshi%3AKX-1?side=1"');
});
