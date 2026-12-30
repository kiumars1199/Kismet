// Dec 30: a side with no price on Kalshi (nobody selling) showed two dashes and no button and never said why, and "Why this bet?" said "price 100% plus the fee".
import { expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { kalshiBetMarket } from "@/lib/data/kalshi-home";
import { KalshiDetail } from "@/components/market/KalshiDetail";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1795111601, SAYS = "No price on Kalshi for this side right now.";
// Kalshi's real row on Dec 30: 99 bid, nobody selling a Yes
const row = ["KXBTCD-27JAN0117-T37499.99", "Bitcoin price on Jan 1, 2027 at 5pm EST?", "$37,500 or above", "crypto.bitcoin", "KXBTCD", 99, null, 99, 0, NOW + 86_400] as unknown as KalshiIndexFile["rows"][number];
const m = kalshiBetMarket(row, new Map(), NOW, undefined, true)!;
const page = (sideIndex: 0 | 1, openS = 600) => renderToStaticMarkup(createElement(KalshiDetail, { m, sideIndex, nowS: NOW, openS }));

it("a side with no price says so, on the page and under 'Why this bet?', and makes up no price", () => {
  const html = page(0);
  expect(html.split(SAYS)).toHaveLength(3);
  expect(html).not.toContain("100%");
  expect(html).not.toContain("venue-button");
});
it("the other side has a price, its reasons and its button", () => {
  const html = page(1);
  expect(html).not.toContain(SAYS);
  expect(html).toContain("kalshi-payout-basis");
  expect(html).toContain("venue-button");
});
it("a closed bet says closed, not 'right now'", () => {
  const html = page(0, -1);
  expect(html).toContain("This bet has closed.");
  expect(html).not.toContain(SAYS);
});
