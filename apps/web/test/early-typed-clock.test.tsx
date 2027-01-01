// @vitest-environment jsdom
// Dec 31: what is typed before a box works is said again, by a clock of 20 looks a second. It ran on every page for as long as it was open.
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EarlyTaps } from "@/components/shell/EarlyTaps";

afterEach(() => { cleanup(); vi.useRealTimers(); delete window.__early; document.body.innerHTML = ""; });
const early = (el?: HTMLInputElement) => { window.__early = { tap: null, typed: new Map(el ? [[el, "50"]] : []), stop: () => {} }; };

it("nothing typed early: no clock runs", () => {
  vi.useFakeTimers();
  early();
  render(<EarlyTaps />);
  expect(vi.getTimerCount()).toBe(0);
});
it("said again once the box works, and the clock stops", () => {
  vi.useFakeTimers();
  const box = document.body.appendChild(Object.assign(document.createElement("input"), { type: "text", value: "50" })), heard = vi.fn();
  box.addEventListener("input", () => heard(box.value));
  early(box);
  render(<EarlyTaps />);
  vi.advanceTimersByTime(500);
  expect(heard).not.toHaveBeenCalled();
  (box as unknown as Record<string, unknown>)["__reactProps$x"] = {};
  vi.advanceTimersByTime(100);
  expect(heard.mock.calls).toEqual([["50"]]);
  expect(vi.getTimerCount()).toBe(0);
});
it("a box no code ever takes over is given up on", () => {
  vi.useFakeTimers();
  early(document.body.appendChild(document.createElement("input")));
  render(<EarlyTaps />);
  vi.advanceTimersByTime(31_000);
  expect(vi.getTimerCount()).toBe(0);
});
