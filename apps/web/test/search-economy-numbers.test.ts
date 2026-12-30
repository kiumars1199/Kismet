// Dec 26: a number about the economy is part of the bet. "fed cut 0.25%" read as a win chance of 0% and up and listed only "Not Cut";
// "fed 25 bps", "quarter point cut", "fed hold" and "will rates be cut" found nothing.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildStore } from "@/lib/data/store";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { parse } from "@/lib/search/parse";

const NOW = Date.parse("2026-12-26T14:00:00Z") / 1000;
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (ticker: string, title: string, label: string, topic: string) => [ticker, title, label, topic, ticker.split("-")[0], 30, 32, 31, 500, NOW + 35 * 86_400, null];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  ...[["H0", "Fed maintains rate"], ["C25", "Cut 25bps"], ["C26", "Cut >25bps"], ["H25", "Hike 25bps"]].map(([t, l]) => row(`KXFEDDECISION-27JAN-${t}`, "Fed decision in January?", l!, "finance.fed")),
  row("KXU3-27JAN-T4.5", "Unemployment rate in January?", "Above 4.5%", "finance.jobs"), row("KXU3-27JAN-T5", "Unemployment rate in January?", "Above 5.0%", "finance.jobs"),
  row("KXCPI-27JAN-T0.3", "CPI in January 2027?", "Above 0.3%", "finance.inflation"), row("KXAPR-27JAN-T40", "Trump approval rating on January 5?", "Above 40%", "politics"),
] } as never);
const ks = buildKalshiHomeStore(ix, buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));
const CUTS = ["C25", "C26"], id = (t: string) => t.split("-").at(-1)!;

it.each([
  ["fed cut 0.25%", CUTS], ["quarter point cut", CUTS], ["cut 25 bps", CUTS], ["25 basis points cut", CUTS], ["25 bps", ["C25", "C26", "H25"]],
  ["fed cut 50 bps", ["C26"]], ["fed cut half a point", ["C26"]], ["fed hike 0.25", ["H25"]],
  ["will rates be cut", CUTS], ["will rates go down?", CUTS], ["rates go up", ["H25"]],
  // Dec 30: the Fed's other names found nothing
  ...["fomc", "federal reserve", "the federal reserve", "fomc meeting", "federal reserve decision", "fomc january"].map((q): [string, string[]] => [q, ["C25", "C26", "H0", "H25"]]),
  ["fomc cut", CUTS], ["federal reserve rate cut", CUTS], ["fomc hold", ["H0"]], ["fomc hike 25 bps", ["H25"]],
  // Dec 30: how people ask for the inflation number; each found nothing
  ...["inflation rate", "inflation report", "annual inflation", "consumer prices", "consumer price index", "cpi report", "cpi", "inflation rate january", "cpi numbers january"].map((q): [string, string[]] => [q, ["T0.3"]]),
  ["cpi report above 0.3%", ["T0.3"]], ["inflation rate 0.3%", ["T0.3"]],
  ["unemployment above 4.5", ["T4.5"]], ["cpi over 0.3", ["T0.3"]], ["unemployment rate over 4.5", ["T4.5"]],
  ["fed hold", ["H0"]], ["will the fed hold rates?", ["H0"]], ["fed pause", ["H0"]], ["fed no change", ["H0"]],
  ["unemployment above 4.5%", ["T4.5"]], ["unemployment over 4.5%", ["T4.5"]], ["cpi 0.3%", ["T0.3"]], ["trump approval above 40%", ["T40"]],
])("'%s' finds that bet, on the side asked for", (q, want) => {
  const hits = kalshiWordHits(ks, q);
  expect(hits.map((h) => id(h.id)).sort()).toEqual(want);
  expect(hits.every((h) => h.side_index === 0)).toBe(true);
  expect(searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => id(r.ticker)).sort()).toEqual(want);
});

it("the Fed's other names read as its own", () => {
  for (const rest of [" rates", " rate january", " cut 0.25%", " chair", ""]) for (const name of ["fomc", "federal reserve", "Federal Reserve"]) {
    const { chips: _a, ...said } = parse(name + rest), { chips: _b, ...fed } = parse(`fed${rest}`);
    expect(said, name + rest).toEqual(fed);
  }
});

it("under a number is the other side of that bet", () => {
  expect(kalshiWordHits(ks, "unemployment under 4.5%").map((h) => [id(h.id), h.side_index])).toEqual([["T4.5", 1]]);
});

it("a win chance or a return is still one", () => {
  expect(parse("colts 60%").chance).toEqual([0.6, 1]);
  expect(parse("fed 70% chance").chance).toEqual([0.7, 1]);
  expect(parse("fed cut 80%").chance).toEqual([0.8, 1]);
  expect(parse("unemployment 5% return").roiMin).toBe(5);
  expect(parse("nfl 0.25").text).toEqual(["0.25"]);
});
