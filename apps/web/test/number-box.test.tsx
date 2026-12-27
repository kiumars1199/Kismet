// @vitest-environment jsdom
// Dec 25: in Settings, $100 deleted and 25 typed saved $125: the last digit came straight back each time it was deleted.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { NumberInput } from "@/components/kit";

afterEach(cleanup);
const box = () => screen.getByLabelText("n") as HTMLInputElement;
const type = (v: string) => fireEvent.change(box(), { target: { value: v } });
let saved: number | null;
function Settings({ start = 100 }: { start?: number }) {   // as "How much you usually bet": an empty box is not saved
  const [v, set] = useState<number | null>(start);
  saved = v;
  return <><NumberInput required ariaLabel="n" value={v} onChange={(x) => { if (x !== null && x > 0) set(x); }} /><button onClick={() => set(7)}>seven</button></>;
}
function Wait() {   // as an alert's "wait this many minutes": empty means 60
  const [v, set] = useState(60);
  saved = v;
  return <NumberInput ariaLabel="n" value={v} onChange={(x) => set(Math.max(1, Math.round(x ?? 60)))} />;
}

it("a number can be deleted and a new one typed", () => {
  render(<Settings />);
  fireEvent.focus(box());
  for (const v of ["10", "1", ""]) { type(v); expect(box().value).toBe(v); }
  type("2"); type("25");
  fireEvent.blur(box());
  expect(box().value).toBe("25");
  expect(saved).toBe(25);
});

it("left empty, it goes back to the number it had, not to the last digit", () => {
  render(<Settings />);
  fireEvent.focus(box());
  for (const v of ["10", "1", ""]) type(v);
  fireEvent.blur(box());
  expect(box().value).toBe("100");
  expect(saved).toBe(100);
});

it("an owner with its own number for an empty box doesn't put it in the way", () => {
  render(<Wait />);
  fireEvent.focus(box());
  type("6"); type("");
  expect(box().value).toBe("");
  type("3"); type("30");
  expect(saved).toBe(30);
  type("");
  fireEvent.blur(box());
  expect(box().value).toBe("60");
});

it("a number put in from outside shows at once, even with the box in use", () => {
  render(<Settings />);
  fireEvent.focus(box());
  type("12");
  fireEvent.click(screen.getByText("seven"));
  expect(box().value).toBe("7");
});

it("a price filled in while the empty box is in use is selected, so typing replaces it", () => {
  render(<Settings start={null as never} />);
  const select = vi.spyOn(box(), "select");
  fireEvent.click(screen.getByText("seven"));
  expect(select).not.toHaveBeenCalled();   // nobody in the box: nothing is grabbed
  cleanup();
  render(<Settings start={null as never} />);
  const again = vi.spyOn(box(), "select");
  box().focus();
  fireEvent.click(screen.getByText("seven"));
  expect(box().value).toBe("7");
  expect(again).toHaveBeenCalledTimes(1);
});

// Dec 28: the browser's own number box dropped the comma, so $7,50 was saved as $750; an iPhone in English set to a country with a comma read nothing
it("a comma is a decimal point, a thousands comma is not, and the box keeps what was typed", () => {
  render(<Settings />);
  fireEvent.focus(box());
  expect(box().inputMode).toBe("decimal");
  for (const [text, n] of [["7,50", 7.5], ["1,000", 1000], ["1,250.50", 1250.5], ["$12", 12]] as const) { type(text); expect(saved, text).toBe(n); }
  type("7,5");
  expect(box().value).toBe("7,5");
  fireEvent.blur(box());
  expect(box().value).toBe("7.5");
});

it("letters and, where a number can't be below 0, a minus are not taken", () => {
  let got: number | null = 1;
  const { rerender } = render(<NumberInput ariaLabel="n" min={0} value={1} onChange={(v) => { got = v; }} />);
  type("-5e2");
  expect([box().value, got]).toEqual(["52", 52]);
  rerender(<NumberInput ariaLabel="n" value={1} onChange={(v) => { got = v; }} />);   // American odds: a keyboard's minus moves the switch
  type("-200");
  expect(got).toBe(-200);
});
