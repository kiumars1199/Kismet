// Dec 30, on Kalshi's real gold bets ("Above $3506"): "gold 3,506" was split at its comma, so Today found no bet at that price and listed all of them.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildSearch } from "@/lib/search/index";
import { parse } from "@/lib/search/parse";

const NOW = 1_800_000_000, GOLD = "Gold price on Dec 30, 2026 at 5:00 PM EST?", BTC = "Bitcoin price on Dec 31, 2026?";
const BETS = [[GOLD, "Above $3506"], [GOLD, "Above $3576"], [BTC, "$47,000 or above"], [BTC, "$52,000 or above"], ["Jobs numbers in Dec 2026?", "Above 100,000"]] as const;
const main = buildSearch(BETS.map(([t, l], i) => ({ id: String(i), question: t, event: t, slug: `s-${i}`, sides: [{ outcome: l }, { outcome: "No" }], tags: [], niche: "", category: "finance", market_type: "yes/no", derived: {} })) as never, new Map());
const kalshi = indexFromFile({ meta: { fetched_at: NOW }, rows: BETS.map(([t, l], i) => [`KXTEST-${i}`, t, l, "finance", "KXTEST", 40, 42, 41, 9, NOW + 9e5, null]) } as never);

it.each([["gold 3,506", 0], ["gold 3506", 0], ["gold $3,576", 1], ["bitcoin 47,000", 2], ["bitcoin 52000", 3], ["jobs 100,000", 4]] as const)("'%s' finds the bet at that number", (q, i) => {
  expect([...main.find(parse(q).text.join(" "))!.keys()]).toEqual([String(i)]);
  expect(searchKalshi(kalshi, { q, page: 1, page_size: 50 }, NOW).rows[0]!.ticker).toBe(`KXTEST-${i}`);
});
