// "nfl" in Check a bet began with a touchdown scorer, "college football" with four 1st-half bets (Jan 1): a sport alone leads with who wins.
import { describe, expect, it } from "vitest";
import { onlySport, winnersFirst } from "@/lib/check/named-side";
import { parse } from "@/lib/search/parse";
import type { StoreMarket } from "@/lib/types";

const read = (s: string) => parse(s, { cities: [] });
const row = (id: string, market_type: string, question: string) => ({ market: { id, market_type, question, event: "Giants vs. Cowboys", sides: [] } as unknown as StoreMarket, side: {} as never });
const rows = [row("td", "props", "Justice Hill: Anytime Touchdown"), row("win", "moneyline", "Giants vs. Cowboys")];
const order = (q: string) => winnersFirst(rows, q, read).map((r) => r.market.id);

describe("a sport and nothing else", () => {
  it.each(["nfl", "college football", "nba today", "games tonight"])("%s is one, and who wins leads", (q) => {
    expect(onlySport(read(q))).toBe(true);
    expect(order(q)).toEqual(["win", "td"]);
  });
  it.each(["bitcoin", "nfl first half", "chiefs"])("%s is not", (q) => expect(onlySport(read(q))).toBe(false));
  it("a kind of bet asked for keeps its order", () => expect(order("nfl props")).toEqual(["td", "win"]));
});
