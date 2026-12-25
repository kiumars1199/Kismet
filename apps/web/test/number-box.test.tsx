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
