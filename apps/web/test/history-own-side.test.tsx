// @vitest-environment jsdom
// Dec 29: the page of one side drew the other side's price in "Price over time".
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DrawerHistory } from "@/components/market/DrawerExtras";
import type { Market } from "@/lib/types";

vi.mock("@/lib/history/load", () => ({ loadHistory: async () => ({ points: [{ t: 1, p: 0.8 }, { t: 7200, p: 0.7 }], interval_s: 7200, venue: "Polymarket", source: "file", as_of: 7200 }) }));
vi.mock("next/dynamic", async () => { const { PriceHistory } = await import("@/components/market/PriceHistory"); return { default: () => PriceHistory }; });
afterEach(cleanup);

const sides = [{ side_index: 0, outcome: "Texans" }, { side_index: 1, outcome: "Colts" }];
const market = { id: "1", sides, best: sides[0] } as unknown as Market;
const label = async () => (await screen.findByTestId("history-chart")).getAttribute("aria-label");

it("draws the side the page is about", async () => {
  render(<DrawerHistory market={market} side={0} />);
  expect(await label()).toContain("the price of Texans from 80%");
  cleanup();
  render(<DrawerHistory market={market} side={1} />);
  expect(await label()).toContain("the price of Colts from 20%");
  expect(await label()).toContain("to 30%");
});
