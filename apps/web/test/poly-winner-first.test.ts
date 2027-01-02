// Jan 1: "real madrid" in Check a bet began with "Florentino Perez out as Real Madrid president", which Polymarket types as a winner too.
import { expect, it } from "vitest";
import { winnersFirst, winsGame } from "@/lib/check/named-side";
import { parse } from "@/lib/search/parse";
import type { Side, StoreMarket } from "@/lib/types";

const row = (question: string, event: string, market_type = "moneyline") => ({ market: { question, event, market_type, sides: [] } as unknown as StoreMarket, side: {} as Side });
const GAME = "Real Madrid CF vs. Getafe CF";
const out = row("Florentino Perez out as Real Madrid president?", "Real Madrid president"), corners = row("Getafe CF O/U 3.5 Corners", GAME, "totals"), draw = row(`Will ${GAME} end in a draw?`, GAME), win = row("Will Real Madrid CF win on 2027-01-03?", GAME);

it("who wins a game: not a draw, an election or a corner count", () => expect([out, corners, draw, win].map(winsGame)).toEqual([false, false, false, true]));
it("it comes before the rest, which keep their order", () => expect(winnersFirst([out, corners, draw, win], "real madrid", (s) => parse(s))).toEqual([win, out, corners, draw]));
