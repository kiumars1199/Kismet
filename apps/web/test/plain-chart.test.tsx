// @vitest-environment jsdom
// Dec 31: a bet's page fetched and started a 370 KB chart library for one line. Its two charts are drawn by hand now.
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { nearest, PlainChart } from "@/components/market/PlainChart";
import { timeTicks } from "@/components/market/PriceHistory";

afterEach(cleanup);
const pts = [{ x: 0, y: 0.2 }, { x: 5, y: 0.5 }, { x: 10, y: 1 }];

it("draws the line, and a touch reads the nearest point and stays until the page is scrolled", () => {
  render(<PlainChart lines={[{ pts, stroke: "red" }]} from={0} to={10} ticks={[{ x: 0, label: "Start" }]} yTick={(y) => `${y * 100}%`} tip={(p) => [`${p.y * 100}%`]} />);
  expect(screen.getByTestId("chart-line").getAttribute("points")).toBe("0.00,80.00 50.00,50.00 100.00,0.00");
  const plot = screen.getByTestId("plot");
  vi.spyOn(plot, "getBoundingClientRect").mockReturnValue({ left: 100, width: 200 } as DOMRect);
  fireEvent.pointerDown(plot, { clientX: 210, pointerType: "touch" });
  expect(screen.getByTestId("chart-tip").textContent).toBe("50%");
  fireEvent.pointerLeave(plot, { pointerType: "touch" });
  expect(screen.queryByTestId("chart-tip")).not.toBeNull();
  fireEvent.pointerCancel(plot);
  expect(screen.queryByTestId("chart-tip")).toBeNull();
});
it("the nearest point", () => expect([-3, 2, 6, 40].map((x) => nearest(pts, x).x)).toEqual([0, 0, 5, 10]));
it("dates under the line: never the same one twice, hours when it is about a day", () => {
  const at = Date.UTC(2026, 11, 28, 12) / 1000;
  const labels = (days: number) => timeTicks(at, at + days * 86400).map((t) => t.label);
  expect(labels(9)).toHaveLength(4);
  for (const d of [0.5, 1, 2, 3, 9]) expect(new Set(labels(d)).size, `${d} days`).toBe(labels(d).length);
  expect(labels(1)[0]).toMatch(/AM|PM/);
});
it("no chart library on a bet's page", () => {
  for (const f of ["PriceHistory", "CurveChart", "PlainChart"]) expect(readFileSync(`components/market/${f}.tsx`, "utf8")).not.toMatch(/from "recharts/);
});
