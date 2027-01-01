// Dec 26: every refresh of the Kalshi list dropped its search index, and the next person to search waited while it was built again. It is made
// ready in the background, in slices, right after the new list is in place. Jan 1: on every server, and after a fresh server's first list too.
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); });
const setup = async () => {
  vi.resetModules();
  vi.stubEnv("DATA_CLOCK", "scan");
  vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
  const store = await (await import("@/lib/data/store")).getStore();
  const { getKalshiHomeStore } = await import("@/lib/data/kalshi-home");
  const index = await import("@/lib/search/index");
  /** The Kalshi list after a refresh: asked for with a new scan until the background build has replaced `old`. */
  const refreshed = async (old: object) => {
    const next = Object.create(store) as typeof store;   // the same scan as another object: what a reload hands over
    for (let i = 0; i < 500; i++) {
      const ks = (await getKalshiHomeStore(next))!;
      if (ks !== old) return ks;
      await new Promise((r) => setTimeout(r, 2));
    }
    throw new Error("never refreshed");
  };
  return { store, getKalshiHomeStore, index, refreshed };
};
const found = (m: Map<string, number> | null) => [...m!].sort(([a], [b]) => a.localeCompare(b));

it("prepared ahead, half prepared, or built by the search itself: the same results", async () => {
  const { store, index } = await setup();
  const { buildStore } = await import("@/lib/data/store");
  const again = () => buildStore({ markets: { meta: store.meta, markets: store.markets }, flags: { meta: store.meta, flags: store.flags }, model: store.model, backtest: store.backtest, ledgerSince: null } as never);
  const want = index.buildSearch(store.markets, store.bySlug);
  const ahead = again(), half = again();
  await ahead.prepareSearch();
  const rest = half.prepareSearch();                // stops after its first slice; the search below finishes the rest
  for (const q of ["texans", "barcelna", "will the", "zzyzx"]) for (const s of [half, ahead]) expect(found(s.search.find(q)), q).toEqual(found(want.find(q)));
  await rest;
});

it("the first list and every refresh get their search ready before anyone searches", async () => {
  const lists = vi.fn();   // the bets of every search index begun
  vi.doMock("@/lib/search/index", async (orig) => {
    const real = await orig<typeof import("@/lib/search/index")>();
    return { ...real, searchSteps: (...a: Parameters<typeof real.searchSteps>) => (lists(a[0]), real.searchSteps(...a)) };
  });
  const { store, getKalshiHomeStore, refreshed } = await setup();
  const first = (await getKalshiHomeStore(store))!;
  expect(lists).not.toHaveBeenCalled();             // the visitor who loaded the list has their answer first
  const begun = () => lists.mock.calls.map(([m]) => m);
  await vi.waitFor(() => expect(begun()).toEqual([first.markets]), { timeout: 5000 });
  await first.prepareSearch();
  const next = await refreshed(first);
  await vi.waitFor(() => expect(begun()).toEqual([first.markets, next.markets]));
  await next.prepareSearch();
  first.search.find("celtics");
  next.search.find("celtics");
  expect(lists).toHaveBeenCalledTimes(2);           // the searches found them ready
  vi.doUnmock("@/lib/search/index");
});

it("a first list that was replaced meanwhile is left alone", async () => {
  const { store, getKalshiHomeStore, refreshed } = await setup();
  const first = (await getKalshiHomeStore(store))!, ready = vi.spyOn(first, "prepareSearch");
  await refreshed(first);
  await new Promise((r) => setTimeout(r, 2300));
  expect(ready).not.toHaveBeenCalled();
});
