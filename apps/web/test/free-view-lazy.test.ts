import { describe, expect, it } from "vitest";
import { buildStore, loadRaw } from "@/lib/data/store";
import { freeView, isFreeView } from "@/lib/data/gate";

describe("freeView keeps the store's lazy parts lazy (audit round 2, Dec 12)", () => {
  it("making the Free view builds neither the search index nor the slug map; both still work through it", async () => {
    const store = buildStore(await loadRaw());
    let searched = 0, slugged = 0;
    const s0 = Object.getOwnPropertyDescriptor(store, "search")!.get!, b0 = Object.getOwnPropertyDescriptor(store, "bySlug")!.get!;
    Object.defineProperty(store, "search", { get() { searched++; return s0.call(store); } });
    Object.defineProperty(store, "bySlug", { get() { slugged++; return b0.call(store); } });
    const v = freeView(store);
    expect(searched).toBe(0);
    expect(slugged).toBe(0);
    expect(isFreeView(v)).toBe(true);
    expect(v.meta).toBe(store.meta);
    expect(v.markets.length).toBe(store.markets.length);
    const slug = [...store.bySlug.keys()][0]!;
    expect(v.bySlug.get(slug)?.length).toBe(store.bySlug.get(slug)!.length);
    expect(v.search.find("the")).toBeTruthy();
  });
});
