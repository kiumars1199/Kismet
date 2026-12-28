// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let path = "/";
vi.mock("next/navigation", () => ({ usePathname: () => path }));
import { OpenAtTop } from "./OpenAtTop";

const scrollTo = vi.fn();
const at = (y: number) => Object.defineProperty(window, "scrollY", { configurable: true, value: y });
beforeEach(() => { path = "/"; scrollTo.mockClear(); window.scrollTo = scrollTo as never; window.history.replaceState(null, "", "/"); });
afterEach(cleanup);
const go = (ui: { rerender: (n: React.ReactNode) => void }, to: string) => { path = to; ui.rerender(<OpenAtTop />); };

it("the first page of a visit is left where the browser put it", () => {
  at(40);
  render(<OpenAtTop />);
  expect(scrollTo).not.toHaveBeenCalled();
});

it("a new page reached by a tap, with the scroll a little down: opens at the top", () => {
  const ui = render(<OpenAtTop />);
  at(40);
  go(ui, "/pricing");
  expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: "instant" });
});

it("already at the top, or far down (the framework's own business): nothing", () => {
  const ui = render(<OpenAtTop />);
  at(0); go(ui, "/pricing");
  at(900); go(ui, "/about");
  expect(scrollTo).not.toHaveBeenCalled();
});

it("Back or Forward: the place you were is kept", () => {
  const ui = render(<OpenAtTop />);
  at(40);
  act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
  go(ui, "/pricing");
  expect(scrollTo).not.toHaveBeenCalled();
});

it("a link to a place on the page (#...): left alone", () => {
  const ui = render(<OpenAtTop />);
  at(40);
  window.history.replaceState(null, "", "/pricing#faq");
  go(ui, "/pricing");
  expect(scrollTo).not.toHaveBeenCalled();
});
