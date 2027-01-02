// @vitest-environment jsdom
// T-291 #11: after a filter change the hook hands back no rows until this URL's own answer arrives (the list shows
// its skeleton), and a failed fetch never relabels the previous filter's rows as the answer.
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MarketsResponse } from "@/lib/api";

let search = new URLSearchParams("");
vi.mock("next/navigation", () => ({ useSearchParams: () => search, usePathname: () => "/" }));
vi.mock("@/lib/softNav", () => ({ softNav: vi.fn() }));
vi.mock("@/lib/repo/hooks", () => ({ usePicked: (_: string, pick: (rows: unknown[]) => unknown) => pick([]), useProfile: () => ({ favorite_topics: [] }) }));
const pending: { resolve: (d: MarketsResponse) => void; reject: (e: Error) => void }[] = [];
const inHand = new Map<string, MarketsResponse>();
vi.mock("@/lib/api", () => ({
  flagsInHand: (q: string) => inHand.get(q),
  fetchFlags: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
  fetchMarkets: vi.fn(), fetchMeta: vi.fn(),
}));
const { useScreener } = await import("./useScreener");

const page = (id: string) => ({ rows: [{ market: { id }, side: { side_index: 0 } }], total: 1, page: 1, page_size: 50, pages: 1, facets: { tag: id } }) as unknown as MarketsResponse;
afterEach(() => { cleanup(); inHand.clear(); pending.length = 0; search = new URLSearchParams(""); });

describe("back after a while (Dec 25)", () => {
  const comeBack = () => act(async () => {
    const t0 = Date.now(), now = vi.spyOn(Date, "now"), seen = vi.spyOn(document, "visibilityState", "get");
    seen.mockReturnValue("hidden"); document.dispatchEvent(new Event("visibilitychange"));
    now.mockReturnValue(t0 + 20 * 60_000); seen.mockReturnValue("visible"); document.dispatchEvent(new Event("visibilitychange"));
    now.mockRestore(); seen.mockRestore();
  });
  it("asks again behind the list on screen, then shows the new one; a failure leaves the list as it was", async () => {
    const { result } = renderHook(() => useScreener("flags", page("night")));
    await comeBack();
    expect(pending).toHaveLength(1);
    expect(result.current.loading).toBe(false);
    expect(result.current.data?.rows[0]!.market.id).toBe("night");
    await act(async () => pending[0]!.resolve(page("morning")));
    expect(result.current.data?.rows[0]!.market.id).toBe("morning");
    await comeBack();
    await act(async () => pending[1]!.reject(new Error("boom")));
    expect(result.current.error).toBeUndefined();
    expect(result.current.data?.rows[0]!.market.id).toBe("morning");
  });
  it("an answer for a filter that has changed since is dropped", async () => {
    const { result, rerender } = renderHook(() => useScreener("flags", page("night")));
    await comeBack();
    search = new URLSearchParams("cat=sports");
    rerender();
    await waitFor(() => expect(pending).toHaveLength(2));
    await act(async () => pending[1]!.resolve(page("sports")));
    await act(async () => pending[0]!.resolve(page("late")));
    expect(result.current.data?.rows[0]!.market.id).toBe("sports");
  });
});

describe("useScreener while a filter loads", () => {
  it("returns no rows (loading) until the new answer, then the new rows", async () => {
    const { result, rerender } = renderHook(() => useScreener("flags", page("old")));
    expect(result.current.data?.rows[0]!.market.id).toBe("old");
    search = new URLSearchParams("cat=sports");
    rerender();
    expect(result.current.loading).toBe(true);
    expect(result.current.data).toBeUndefined();               // never the old list
    expect(result.current.facets).toEqual({ tag: "old" });     // pills keep their last counts
    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => pending[0]!.resolve(page("new")));
    expect(result.current.data?.rows[0]!.market.id).toBe("new");
  });

  it("a failed fetch shows the error, not the old rows", async () => {
    const { result, rerender } = renderHook(() => useScreener("flags", page("old")));
    search = new URLSearchParams("cat=crypto");
    rerender();
    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => pending[0]!.reject(new Error("boom")));
    expect(result.current.error).toBe("boom");
    expect(result.current.data).toBeUndefined();
  });
});

describe("useScreener with the list already here (Dec 23)", () => {
  it("shows it in the same render, never a loading step; a list that isn't here still loads", async () => {
    const seen: boolean[] = [];
    const { result, rerender } = renderHook(() => { const s = useScreener("flags", page("old")); seen.push(s.loading); return s; });
    search = new URLSearchParams("x0=1.5&x1=3");
    const { serialize, parse } = await import("@/lib/filters/url");
    const { BEST_BETS_VERDICTS } = await import("./useScreener");
    inHand.set(`?${serialize({ ...parse(search), view: "flags", verdicts: BEST_BETS_VERDICTS })}`, page("mid"));
    seen.length = 0;
    rerender();
    expect(result.current.data?.rows[0]!.market.id).toBe("mid");
    expect(seen).not.toContain(true);
    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => pending[0]!.resolve(page("mid")));
    expect(seen).not.toContain(true);
    expect(result.current.hasMore).toBe(false);
    search = new URLSearchParams("x0=3");
    rerender();
    expect(result.current.loading).toBe(true);
  });
});

describe("useScreener Show more (QA-A #71)", () => {
  const pageN = (n: number, pages: number, rows = 1) => ({ ...page(`p${n}`), rows: Array.from({ length: rows }, (_, i) => ({ market: { id: `p${n}-${i}` }, side: { side_index: 0 } })), page: n, pages, page_size: 2, total: 99 }) as unknown as MarketsResponse;

  it("asks for each next page by count, even when live prices left a page short, and stops at the last one", async () => {
    const { result } = renderHook(() => useScreener("flags", pageN(1, 3, 1)));   // page 1 of 3 came back with 1 of 2 rows
    expect(result.current.hasMore).toBe(true);
    let done: Promise<void>;
    act(() => { done = result.current.loadMore(); });
    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => { pending[0]!.resolve(pageN(2, 3, 1)); await done; });
    expect(result.current.more.map((r) => r.market.id)).toEqual(["p2-0"]);
    expect(result.current.hasMore).toBe(true);
    act(() => { done = result.current.loadMore(); });
    await waitFor(() => expect(pending).toHaveLength(2));
    await act(async () => { pending[1]!.resolve(pageN(3, 3, 2)); await done; });
    expect(result.current.hasMore).toBe(false);   // no button left to click, so no dead click past the last page
    await act(async () => { await result.current.loadMore(); });
    expect(pending).toHaveLength(2);
  });

  it("Back to the same address has the pages added; a tab or link to it takes the server's list (Jan 2)", async () => {
    const first = pageN(1, 2, 1);
    const { result, unmount } = renderHook(() => useScreener("flags", first));
    let done: Promise<void>;
    act(() => { done = result.current.loadMore(); });
    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => { pending[0]!.resolve(pageN(2, 2, 1)); await done; });
    unmount();   // a bet was opened
    window.dispatchEvent(new PopStateEvent("popstate"));
    const back = renderHook(() => useScreener("flags", first));
    expect(back.result.current.more.map((r) => r.market.id)).toEqual(["p2-0"]);
    expect(back.result.current.hasMore).toBe(false);
    expect(pending).toHaveLength(1);   // nothing asked again
    back.unmount();
    document.body.click();
    const tab = renderHook(() => useScreener("flags", page("fresh")));
    expect(tab.result.current.data?.rows[0]!.market.id).toBe("fresh");
    expect(tab.result.current.more).toEqual([]);
  });

  it("the server skipped a page that live prices emptied: Show more goes on after the page it did send, so no bet comes twice (Dec 25)", async () => {
    const { result } = renderHook(() => useScreener("flags", pageN(1, 4, 2)));
    let done: Promise<void>;
    act(() => { done = result.current.loadMore(); });
    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => { pending[0]!.resolve(pageN(3, 4, 2)); await done; });   // asked for 2, got 3
    act(() => { done = result.current.loadMore(); });
    await waitFor(() => expect(pending).toHaveLength(2));
    await act(async () => { pending[1]!.resolve(pageN(4, 4, 2)); await done; });
    expect(result.current.more.map((r) => r.market.id)).toEqual(["p3-0", "p3-1", "p4-0", "p4-1"]);
    expect(result.current.hasMore).toBe(false);
  });
});

// Dec 28: a search or a filter doesn't ask the server for the page again, so Back from a bet draws it with the first list it ever had
describe("Back to a page whose search or filter changed after it loaded", () => {
  it("shows that search's list again, never the one the page first loaded with", async () => {
    const server = page("everything");
    const a = renderHook(() => useScreener("flags", server));
    expect(a.result.current.data?.rows[0]!.market.id).toBe("everything");
    search = new URLSearchParams("q=eth");
    a.rerender();
    await act(async () => pending[0]!.resolve(page("eth")));
    a.unmount();   // a bet's page, then Back: the same page object, the new address
    const b = renderHook(() => useScreener("flags", server));
    expect(b.result.current.loading).toBe(false);   // at once, so the place on the page holds
    expect(b.result.current.data?.rows[0]!.market.id).toBe("eth");
    expect(pending).toHaveLength(1);
    b.unmount();
    search = new URLSearchParams("");   // Back once more, to the address the server's list was for
    const c = renderHook(() => useScreener("flags", server));
    expect(c.result.current.data?.rows[0]!.market.id).toBe("everything");
  });
  it("asks for the list when it is not in hand, and shows no other one meanwhile", async () => {
    const server = page("everything");
    renderHook(() => useScreener("flags", server)).unmount();
    search = new URLSearchParams("q=other");
    const { result } = renderHook(() => useScreener("flags", server));
    expect(result.current.loading).toBe(true);
    expect(result.current.data).toBeUndefined();
    await act(async () => pending[0]!.resolve(page("other")));
    expect(result.current.data?.rows[0]!.market.id).toBe("other");
  });
});
