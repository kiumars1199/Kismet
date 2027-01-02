// Jan 2: a Kalshi link to a game being played answered "We couldn't find an open bet at that link. Try searching by words above." in Check a bet and the
// parlay checker, while the bet's own page on Kismet says the game has started.
import { expect, it } from "vitest";
import { parseLink } from "@/lib/check/parse-link";
import { linkStarted, STARTED, startedText } from "@/lib/check/started-link";

const NOW = 1_800_000_000;
const row = (ticker: string, start: number | null) => [ticker, "t", "s", "sports.nhl", ticker.split("-")[0], 40, 42, 41, 9, NOW + 9e5, start] as never;
const rows = [row("KXNHLGAME-26DEC29CARPIT-CAR", NOW - 60), row("KXNHLGAME-26DEC30SEAVAN-SEA", NOW + 60), row("KXHIGHNY-26DEC29-B45", null), row("KXPGATOUR-THMA27-SSCH", NOW - 60)];
const asks = (url: string) => linkStarted(rows, parseLink(url)!.parts, NOW);

it("knows the link of a game under way, the game's and one bet's", () => {
  expect(asks("https://kalshi.com/markets/kxnhlgame/nhl-game/kxnhlgame-26dec29carpit")).toBe(true);
  expect(asks("https://kalshi.com/markets/kxnhlgame/nhl-game/kxnhlgame-26dec29carpit-car")).toBe(true);
});
it("and no other: a later game, a game Kalshi has closed, the weather, a tournament, a whole series", () => {
  for (const end of ["kxnhlgame/nhl-game/kxnhlgame-26dec30seavan", "kxnhlgame/nhl-game/kxnhlgame-26dec28bosnyr", "kxhighny/new-york/kxhighny-26dec29", "kxpgatour/masters/kxpgatour-thma27", "kxnhlgame/nhl-game"])
    expect(asks(`https://kalshi.com/markets/${end}`), end).toBe(false);
});
it("the browser says so only when the server did", async () => {
  expect(await startedText(Response.json({ code: "started" }, { status: 404 }))).toBe(STARTED);
  expect(await startedText(Response.json({ code: "not_found" }, { status: 404 }))).toBeUndefined();
  expect(await startedText(new Response("", { status: 404 }))).toBeUndefined();
});
