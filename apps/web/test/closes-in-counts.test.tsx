// @vitest-environment jsdom
// Dec 29: "closes in 2h" stayed as first drawn: an hour later, on a page left open, it still said 2h. Only pages asked for again put it right.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ClosesIn, ClosesLine, useWhen } from "@/components/clock";

const T = Date.UTC(2026, 10, 20, 15, 0, 0);
beforeEach(() => { vi.useFakeTimers({ now: T }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const wait = (min: number) => act(async () => { await vi.advanceTimersByTimeAsync(min * 60_000); });

let drawn = 0;
function Card({ at }: { at: number }) { drawn++; return <b data-testid="card">{useWhen(at).closes}</b>; }

it("the time left counts down while the page stays open, to Closed", async () => {
  const at = T / 1000 + 90 * 60 + 30;
  render(<><i data-testid="line"><ClosesLine at={at} /></i><i data-testid="in"><ClosesIn at={at} /></i><Card at={at} /></>);
  expect(screen.getByTestId("line").textContent).toBe("closes in 1h 30m");
  await wait(31);
  expect(screen.getByTestId("line").textContent).toBe("closes in 59m");
  expect(screen.getByTestId("in").textContent).toBe("59m");
  expect(screen.getByTestId("card").textContent).toBe("closes in 59m");
  await wait(60);
  expect(screen.getByTestId("line").textContent).toBe("Closed");
  expect(screen.getByTestId("card").textContent).toBe("Closed");
});

it("a bet days away is not drawn again until its words change", async () => {
  render(<Card at={T / 1000 + 5 * 86_400 + 7_200} />);
  expect(screen.getByTestId("card").textContent).toBe("closes in 5 days");
  drawn = 0;
  await wait(60);
  expect(drawn).toBe(0);
  await wait(61);
  expect(screen.getByTestId("card").textContent).toBe("closes in 4 days");
  expect(drawn).toBeLessThanOrEqual(2);
});

it("a bet with no closing time stays as it is", async () => {
  render(<i data-testid="line"><ClosesIn at={null} /></i>);
  const before = screen.getByTestId("line").textContent;
  await wait(5);
  expect(screen.getByTestId("line").textContent).toBe(before);
});
