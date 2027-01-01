// @vitest-environment jsdom
// Dec 30: "super bowl" on Check a bet, a new alert, My list and My bets showed 4 of 18 teams, and nothing said there were more.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AddToList } from "@/components/watch/AddToList";
import { MAX_HITS } from "@/lib/check/kalshi-find";
import { FULL_LIST, moreHits } from "@/lib/check/moreHits";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }), usePathname: () => "/watchlist" }));
const LINE = "Not here? Add a name to your search, like a team or player.";
const answer = (n: number) => vi.stubGlobal("fetch", vi.fn(async () => Response.json({ markets: ["San Francisco", "Buffalo", "Seattle", "Detroit"].slice(0, n)
  .map((t) => ({ id: `kalshi:KXSB-27-${t.slice(0, 3)}`, question: `Pro Football Champion: ${t}`, side_index: 0, outcome: "Kalshi", pays: 3.2 })) })));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("the page's number is the search's own", () => expect(FULL_LIST).toBe(MAX_HITS));
it("a shorter list is whole", () => { expect(moreHits(4)).toBe(LINE); expect(moreHits(3)).toBeNull(); expect(moreHits(0)).toBeNull(); });

it("My list says how to find the others under a full list only", async () => {
  answer(4);
  render(<AddToList />);
  const box = screen.getByRole("searchbox", { name: "Search for a bet to save" });
  fireEvent.change(box, { target: { value: "super bowl" } });
  await screen.findByText(/Detroit/, undefined, { timeout: 3000 });
  expect(screen.getByText(LINE)).toBeTruthy();
  answer(1);
  fireEvent.change(box, { target: { value: "super bowl san francisco" } });
  await vi.waitFor(() => expect(screen.queryByText(/Detroit/)).toBeNull(), { timeout: 3000 });
  expect(screen.queryByText(LINE)).toBeNull();
});
