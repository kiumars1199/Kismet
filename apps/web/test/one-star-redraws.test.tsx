// @vitest-environment jsdom
// Dec 31: a tap on one star, or on "I placed this", drew every star and button on the page again: up to 0.27 s on a slow phone, with a hundred bets.
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { LogBetButton } from "@/components/journal/LogBetButton";
import { WatchStar } from "@/components/watch/WatchStar";
import { useScreener } from "@/components/screener/useScreener";
import { getRepo } from "@/lib/repo";

let address = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(address), usePathname: () => "/markets", useRouter: () => ({ push() {}, replace() {} }) }));
vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));

afterEach(cleanup);
const ids = ["a", "b", "c", "d"];

it("saving one bet draws only its own star", async () => {
  const drawn: string[] = [];
  const page = render(<>{ids.map((id) => <Profiler key={id} id={id} onRender={(x) => { drawn.push(x); }}><WatchStar marketId={id} side={0} /></Profiler>)}</>);
  await act(async () => {});
  drawn.length = 0;
  await act(() => getRepo().watchlist.insert({ market_id: "b", side_index: 0, note: null, target_price: null, snapshot: null }));
  expect([...new Set(drawn)]).toEqual(["b"]);
  expect(page.getAllByRole("button").map((x) => x.getAttribute("aria-pressed"))).toEqual(["false", "true", "false", "false"]);
});
it("logging one bet draws only its own button", async () => {
  const drawn: string[] = [];
  const page = render(<>{ids.map((id) => <Profiler key={id} id={id} onRender={(x) => { drawn.push(x); }}>
    <LogBetButton target={{ id, question: "Q", category: "sports", niche: "nba", side_index: 0, outcome: "Lakers", win_prob: 0.5 }} price={0.5} /></Profiler>)}</>);
  await act(async () => {});
  drawn.length = 0;
  await act(() => getRepo().journal.insert({ market_id: "c", side_index: 0, question: "Q", outcome: "Lakers", price: 0.5, fee: 0, shares: 20, result: null } as never));
  expect([...new Set(drawn)]).toEqual(["c"]);
  expect(page.getByTestId("log-bet-held").textContent).toContain("In My bets · $10");
});
it("the list itself is drawn again only when it shows My list", async () => {
  const draws = async (at: string, id: string) => {
    address = at;
    let n = 0;
    const page = renderHook(() => { n++; return useScreener("markets").state; });
    await act(async () => {});
    const before = n;
    await act(() => getRepo().watchlist.insert({ market_id: id, side_index: 0, note: null, target_price: null, snapshot: null }));
    page.unmount();
    return n - before;
  };
  expect(await draws("", "x")).toBe(0);
  expect(await draws("wl=1", "y")).toBeGreaterThan(0);
});
