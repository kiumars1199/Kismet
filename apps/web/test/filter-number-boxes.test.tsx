// Dec 27: the filter sheet's number boxes say what the list really filters on. "Price from 96.5" turned into 97 while the list used 96.5,
// and 150 stayed in the box with no filter on, because the filter only takes 0 to 100.
// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { FilterPanel } from "@/components/screener/FilterPanel";
import { FilterState } from "@/lib/filters/state";

beforeAll(() => { HTMLDialogElement.prototype.showModal = function () { this.open = true; }; });
afterEach(cleanup);

let state: FilterState;
function Sheet() {
  const [s, setS] = useState(FilterState.parse({ view: "markets" }));
  state = s;
  return <FilterPanel state={s} mode="markets" honest onChange={(p: Partial<FilterState>) => setS({ ...s, ...p })} onReset={() => {}} top={() => null} />;
}
beforeEach(() => { render(<Sheet />); fireEvent.click(screen.getByTestId("filters-button")); });
const box = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, v: string) => { fireEvent.change(box(label), { target: { value: v } }); fireEvent.blur(box(label)); };

it("keeps the tenth of a typed price", () => {
  type("Price from", "96.5");
  expect(state.price_min).toBe(0.965);
  expect(box("Price from").value).toBe("96.5");
});

it("a price past 100 or below 0 becomes the limit, in the box and in the filter", () => {
  type("to", "150");
  expect([state.price_max, box("to").value]).toEqual([1, "100"]);
  type("to", "250");   // the filter is at its limit already: the box still has to follow
  expect([state.price_max, box("to").value]).toEqual([1, "100"]);
  type("Price from", "-5");
  expect([state.price_min, box("Price from").value]).toEqual([0, "0"]);
});

it("an emptied box turns the filter off", () => {
  type("Price from", "60");
  type("Price from", "");
  expect(state.price_min).toBeUndefined();
});
