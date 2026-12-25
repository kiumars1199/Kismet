// @vitest-environment jsdom
// Dec 25: when the price history didn't load, the bet page said "No price history for this bet yet". And the line and the chart each asked for it.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/m/1", useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));

import { PriceToday } from "@/components/market/IceDetail";
import { loadHistory } from "@/lib/history/load";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const side = { side_index: 0, outcome: "Yes" };
const show = (id: string) => render(<PriceToday m={{ id, best: side } as never} s={side as never} />);
const NONE = "No price history for this bet yet.";

it("a failed load says so, and Try again loads it", async () => {
  let down = true;
  vi.stubGlobal("fetch", vi.fn(async () => (down ? new Response("{}", { status: 503 }) : new Response(JSON.stringify({ points: [] })))));
  show("a");
  expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load the price history.");
  expect(screen.queryByText(NONE)).toBeNull();
  down = false;
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try again" })); });
  expect(await screen.findByText(NONE)).toBeTruthy();   // now it is known
});

it("asked for once by the line and the chart together", async () => {
  const f = vi.fn(async () => new Response(JSON.stringify({ points: [] })));
  vi.stubGlobal("fetch", f);
  await Promise.all([loadHistory("b"), loadHistory("b")]);
  expect(f).toHaveBeenCalledTimes(1);
});
