// @vitest-environment jsdom
// Dec 30: 0.5 or 99.5 typed as an alert's price vanished on leaving the box, with no word of why.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const items = [{ id: "w1", market_id: "gone-1", side_index: 0, note: null, target_price: null, created_at: "2026-12-26T00:00:00Z",
  snapshot: { question: "Rain in Oslo", outcome: "Yes", ask: 0.6, roi_pct: 0, saved_side: 0, closes_at: Date.now() / 1000 + 9e5 } }];
const insert = vi.fn(async (r: object) => r);
vi.mock("next/navigation", () => ({ usePathname: () => "/watchlist", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, refresh() {} }) }));
vi.mock("@/lib/repo", async (real) => ({ ...(await real<object>()), getRepo: () => ({ alert_rules: { list: async () => [], insert }, watchlist: { update: async () => null } }) }));
vi.mock("@/lib/repo/hooks", () => ({ useCollection: (c: string) => (c === "watchlist" ? items : []), usePicked: (c: string, pick: (rows: unknown[]) => unknown) => pick(c === "watchlist" ? items : []), useProfile: () => ({ favorite_topics: [], default_stake_usd: 10 }), useStoreState: () => "ready" }));
vi.mock("@/lib/entitlements", () => ({ useEntitlements: () => ({ can: () => true, canBeta: () => true, quota: () => 1000, known: true, tier: "pro" }) }));
vi.mock("@/lib/api", async (real) => ({ ...(await real<object>()), fetchRow: async () => { throw new Error("HTTP 503"); } }));
const { MyList } = await import("./MyList");

afterEach(cleanup);

it("a price an alert can't wait for stays in the box, says why, and is not saved", async () => {
  render(<MyList />);
  const box = screen.getByLabelText(/Alert me at/) as HTMLInputElement;
  for (const v of ["0.5", "99.5", "0"]) {
    fireEvent.change(box, { target: { value: v } });
    fireEvent.blur(box);
    expect(box.value).toBe(v);
    expect(screen.getByTestId("target-range").textContent).toBe("Not saved: enter a number from 1 to 99.");
  }
  expect(insert).not.toHaveBeenCalled();
  fireEvent.change(box, { target: { value: "55" } });
  expect(screen.queryByTestId("target-range")).toBeNull();
  fireEvent.blur(box);
  await vi.waitFor(() => expect(insert).toHaveBeenCalledWith(expect.objectContaining({ threshold: 0.55 })));
});
