import { describe, expect, it } from "vitest";
import { buildStore, loadRaw } from "@/lib/data/store";
import { freeView, isFreeView } from "@/lib/data/gate";

describe("freeView keeps the store's lazy parts lazy (audit round 2, Dec 12)", () => {
  it("making the Free view builds no search index, slug map or event map; all still work through it", async () => {
    const store = buildStore(await loadRaw());
    let searched = 0, slugged = 0, evented = 0;
    const s0 = Object.getOwnPropertyDescriptor(store, "search")!.get!, b0 = Object.getOwnPropertyDescriptor(store, "bySlug")!.get!, e0 = Object.getOwnPropertyDescriptor(store, "byEvent")!.get!;
    Object.defineProperty(store, "search", { get() { searched++; return s0.call(store); } });
    Object.defineProperty(store, "bySlug", { get() { slugged++; return b0.call(store); } });
    Object.defineProperty(store, "byEvent", { get() { evented++; return e0.call(store); } });
    const v = freeView(store);
    expect(searched).toBe(0);
    expect(slugged).toBe(0);
    expect(evented).toBe(0);
    expect(isFreeView(v)).toBe(true);
    expect(v.meta).toBe(store.meta);
    expect(v.markets.length).toBe(store.markets.length);
    const slug = [...store.bySlug.keys()][0]!;
    expect(v.bySlug.get(slug)?.length).toBe(store.bySlug.get(slug)!.length);
    const [event, bets] = [...store.byEvent].find(([, ms]) => ms.length > 1)!;
    expect(v.byEvent.get(event)!.map((m) => m.id)).toEqual(bets.map((m) => m.id));
    expect(v.byEvent.get(event)).toBe(v.byEvent.get(event));
    expect(v.search.find("the")).toBeTruthy();
  });
});
