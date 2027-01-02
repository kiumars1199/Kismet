// Dec 27: "fed decision january" found nothing (the title says "Jan 2027"), and "gas prices" only titles that say "prices" (most say "gas price").
import { expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import type { Store } from "@/lib/data/store";
import { alsoTyped } from "@/lib/search/spelling";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
const row = (t: string, title: string, sub: string, niche: string) => [t, title, sub, niche, t.split("-")[0], 43, 45, 44, 500, NOW + 40 * 86_400, null];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXFEDDECISION-27JAN-H0", "Fed decision in Jan 2027?", "Fed maintains rate", "finance.fed"), row("KXFEDDECISION-27MAR-H0", "Fed decision in Mar 2027?", "Fed maintains rate", "finance.fed"),
  row("KXCPIYOY-27JAN-T3", "CPI year-over-year in Jan 2027?", "Above 3%", "finance.inflation"),
  row("KXAAAGASW-27JAN04-3", "US gas price this week?", "Above $3.00", "finance.commodities"), row("KXAAAGASWNJ-27JAN04-3", "New Jersey gas prices", "Above $3.00", "finance.commodities"),
] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store;
const ks = buildKalshiHomeStore(ix, base);
const series = (id: string) => id.replace(/^kalshi:KX/, "").replace(/^KX/, "").split("-").slice(0, 2).join("-");

it.each([
  ["fed decision january", ["FEDDECISION-27JAN"]], ["fed march", ["FEDDECISION-27MAR"]], ["fed jan", ["FEDDECISION-27JAN"]], ["cpi january", ["CPIYOY-27JAN"]],
  ["gas prices", ["AAAGASW-27JAN04", "AAAGASWNJ-27JAN04"]], ["gas price", ["AAAGASW-27JAN04", "AAAGASWNJ-27JAN04"]],
])("%s", (q, want) => {
  expect(kalshiWordHits(ks, q).map((h) => series(h.id)).sort()).toEqual(want);
  expect(searchKalshi(ix, { q, page: 1, page_size: 25 }, NOW).rows.map((r) => series(r.ticker)).sort()).toEqual(want);
});

it("only a month's short name: not a name or a word that begins with one", () => {
  expect(alsoTyped("Will the bill pass before Dec 31?")).toEqual(["december"]);
  for (const t of ["Janet Yellen", "Marlins", "Decision", "In May"]) expect(alsoTyped(t)).toEqual([]);
});
