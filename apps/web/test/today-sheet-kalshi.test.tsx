// Dec 27: Today's filter sheet, on its Kalshi list: "Moneyline 0" over 8 games, and Repeats, 24h volume and liquidity, which no Kalshi bet carries.
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, it } from "vitest";
import { AppliedPills } from "@/components/screener/AppliedPills";
import { FilterPanel } from "@/components/screener/FilterPanel";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { buildStore } from "@/lib/data/store";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";

beforeAll(() => { HTMLDialogElement.prototype.showModal = function () { this.open = true; }; });
afterEach(cleanup);
const open = (props: object, s: object = {}) => {
  render(<FilterPanel state={FilterState.parse({ view: "flags", ...s })} mode="flags" honest onChange={() => {}} onReset={() => {}} top={() => null} {...props} />);
  fireEvent.click(screen.getByTestId("filters-button"));
};

it("the count beside a kind of bet is what choosing it finds", () => {
  const at = Math.floor(Date.now() / 1000);
  const store = buildStore({ markets: { meta: { scanned_at: at, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never);
  const row = (t: string, title: string, label: string) => [t, title, label, "sports.nfl", t.split("-")[0], 58, 60, 59, 100, at + 9e4, at + 8e4];
  const ks = buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: at }, rows: [
    row("KXNFLGAME-26DEC27COLHOU-HOU", "Colts at Texans", "Houston"), row("KXNFLSPREAD-26DEC27COLHOU-HOU3", "Colts at Texans", "Houston wins by over 3.5 points"),
  ] } as never), store);
  const list = (f: object) => apply(ks, FilterState.parse({ view: "flags", strict_tier: true, ...f }));
  const kinds = list({}).facets.market_types;
  expect(kinds).toMatchObject({ moneyline: 1, spreads: 1 });
  for (const k of ["moneyline", "spreads", "yes/no"] as const) expect(list({ market_types: [k] }).total, k).toBe(kinds[k]);
});
it("a Kalshi list leaves out what Kalshi's bets never carry, unless it is already on", () => {
  open({ kalshi: true });
  for (const t of ["Repeats", "Min 24h volume", "Min liquidity", "multi-outcome", "40% (default)"]) expect(screen.queryByText(t), t).toBeNull();
  expect(screen.getByText("Min contracts traded")).toBeTruthy();   // Kalshi counts contracts: "Min volume $" asked for dollars
  cleanup();
  open({ kalshi: true }, { liquidity_min: 1000 });
  expect(screen.getByText("Min liquidity")).toBeTruthy();
});
it("the Polymarket list keeps them", () => {
  open({});
  for (const t of ["Repeats", "Min 24h volume", "Min liquidity"]) expect(screen.getByText(t), t).toBeTruthy();
});
it("the pill above the list says contracts on Kalshi's list, dollars on Polymarket's", () => {
  const pill = (kalshi: boolean) => { render(<AppliedPills state={FilterState.parse({ view: "flags", volume_min: 5000 })} mode="flags" kalshi={kalshi} onChange={() => {}} onReset={() => {}} />); const t = screen.getAllByRole("listitem")[0]!.textContent; cleanup(); return t; };
  expect(pill(true)).toBe("At least 5,000 traded");
  expect(pill(false)).toContain("Volume ≥ $5,000");
});
