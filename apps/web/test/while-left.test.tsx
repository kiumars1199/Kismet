// @vitest-environment jsdom
// A page left open past a bet's close loses its Bet button by itself (Dec 24).
import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WhileLeft } from "@/components/clock";

afterEach(() => vi.useRealTimers());

it("shows its children until the seconds are up; without a count, always", () => {
  vi.useFakeTimers();
  render(<><WhileLeft s={60}><b>button</b></WhileLeft><WhileLeft s={undefined}><b>always</b></WhileLeft></>);
  act(() => { vi.advanceTimersByTime(59_000); });
  expect(screen.queryByText("button")).not.toBeNull();
  act(() => { vi.advanceTimersByTime(2_000); });
  expect(screen.queryByText("button")).toBeNull();
  expect(screen.queryByText("always")).not.toBeNull();
});
