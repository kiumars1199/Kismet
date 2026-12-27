// Dec 27: "+200" in All bets looked for 200 in the titles and led with "$200,000 or above", which pays about 50x.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";

const row = (t: string, title: string, sub: string, vol: number, ask: number, topic: string) => [t, title, sub, topic, t.split("-")[0], ask - 2, ask, ask, vol, 2e9, topic.startsWith("sports") ? 1.9e9 : null];
const ix = indexFromFile({ meta: { fetched_at: 1 }, rows: [
  row("KXNFLGAME-26DEC27INDHOU-IND", "Indianapolis vs Houston", "Indianapolis", 7000, 33, "sports.nfl"), row("KXNFLGAME-26DEC27INDHOU-HOU", "Indianapolis vs Houston", "Houston", 6000, 66, "sports.nfl"),
  row("KXBTC-26DEC31-200", "Bitcoin price", "$200,000 or above", 88888, 2, "crypto.bitcoin"), row("KXFED-27", "Fed decision", "No change", 500, 32, "finance.fed"),
] } as never);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 10 }, 1).rows.map((r) => r.subtitle);

it("odds alone are the bets that pay about that", () => {
  expect(find("+200")).toEqual(["Indianapolis", "No change"]);
  expect(find("-200")).toEqual(["Houston"]);
  expect(find("nfl +200")).toEqual(["Indianapolis"]);
});
it("a number with no sign, or beside a name, is still looked for in the titles", () => {
  expect(find("200")).toEqual(["$200,000 or above"]);
  expect(find("bitcoin 200")).toEqual(["$200,000 or above"]);
});
