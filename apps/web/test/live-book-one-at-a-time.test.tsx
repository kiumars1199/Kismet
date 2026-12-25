// @vitest-environment jsdom
// Dec 25: the bet page asks for its price every 5 s. A slow answer didn't hold the next one back: they piled up, and the oldest could win.
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const answers: ((v: unknown) => void)[] = [];
vi.mock("@/lib/api", async (real) => ({ ...(await real<object>()), fetchBook: vi.fn(() => new Promise((ok) => answers.push(ok))) }));
const { useLiveBook } = await import("@/components/market/MarketDetail");
const m = { tokens: ["t", "u"], category: "sports" } as never, s = { side_index: 0, win_prob: 0.6 } as never;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("asks again only once the last answer is in, then every 5 s", async () => {
  const { result } = renderHook(() => useLiveBook(m, s));
  await pass(16_000);
  expect(answers).toHaveLength(1);
  await act(async () => { answers[0]!({ best_ask: 0.5 }); });
  expect(result.current.book).toEqual({ best_ask: 0.5 });
  await pass(5_000);
  expect(answers).toHaveLength(2);
});
it("asks for nothing while More numbers is closed, and starts when it opens", async () => {
  answers.length = 0;
  const { rerender } = renderHook(({ on }) => useLiveBook(m, s, undefined, on), { initialProps: { on: false } });
  await pass(16_000);
  expect(answers).toHaveLength(0);
  rerender({ on: true });
  await pass(0);
  expect(answers).toHaveLength(1);
});
