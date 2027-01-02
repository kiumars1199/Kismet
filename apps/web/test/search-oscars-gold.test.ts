// "academy awards", "gold price" and "crude oil" found nothing on bets that say Oscars, "Gold Up or Down" and "WTI Oil" (Dec 28).
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildSearch } from "@/lib/search/index";
import { parse } from "@/lib/search/parse";

const NOW = 1_800_000_000;
const TITLES = ["Oscars 2027: Best Actor", "Gold Up or Down - November 17", "Gold close on Friday", "WTI Oil above $70?", "Silver close above $60?", "US gas prices this month", "Best Drama at the Globes", "Bitcoin price today"];
const WANT: [string, number[]][] = [["academy awards", [0]], ["academy awards best actor", [0]], ["oscars", [0]], ["gold price", [1, 2]], ["gold prices", [1, 2]], ["gold", [1, 2]], ["crude oil", [3]], ["crude oil price", [3]], ["oil prices", [3]],
  ["silver price", [4]], ["gas prices", [5]]];
const main = buildSearch(TITLES.map((t, i) => ({ id: String(i), question: t, event: t, slug: `s-${i}`, sides: [{ outcome: "Yes" }, { outcome: "No" }], tags: [], niche: "", category: "culture", market_type: "yes/no", derived: {} })) as never, new Map());
const kalshi = indexFromFile({ meta: { fetched_at: NOW }, rows: TITLES.map((t, i) => [`KXTEST-${i}`, t, "", "culture", "KXTEST", 40, 42, 41, 9, NOW + 9e5, null]) } as never);

it("the main search", () => {
  for (const [q, want] of WANT) expect([...main.find(parse(q).text.join(" "))!.keys()].map(Number).sort(), q).toEqual(want);
});
it("Kalshi's \"Best Picture\", which says Oscars only in its ticker", () => {
  const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [["KXOSCARPIC-27-SIN", "Best Picture", "Sinners", "culture.awards", "KXOSCARPIC", 40, 42, 41, 9, NOW + 9e5, null]] } as never);
  for (const q of ["oscars", "academy awards"]) expect(searchKalshi(ix, { q, page: 1, page_size: 50 }, NOW).total, q).toBe(1);
});
it("Kalshi's full list", () => {
  for (const [q, want] of WANT) expect(searchKalshi(kalshi, { q, page: 1, page_size: 50 }, NOW).rows.map((r) => Number(r.ticker.split("-")[1])).sort(), q).toEqual(want);
});
