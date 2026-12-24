// Check a bet opened as a blank box (Dec 24). The one-tap searches under it: sports with open bets, most first, and only words the
// checker's own search answers with a bet.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { getStoreFor } = await import("@/lib/data/store");
const { MAX_EXAMPLES, exampleWords, sportsByOpenBets } = await import("@/lib/check/examples");
const { apply } = await import("@/lib/filters/apply");
const { FilterState } = await import("@/lib/filters/state");
const { TAXONOMY, topicsOf } = await import("@/lib/taxonomy");

describe("check examples", () => {
  it("sports by open bets: leagues only, most first, short labels", async () => {
    const store = await getStoreFor("free");
    const sports = sportsByOpenBets(store.markets);
    expect(sports.length).toBeGreaterThan(0);
    const n = (label: string) => store.markets.filter((m) => [...topicsOf(m)].some((id) => /^sports\.[^.]+$/.test(id) && TAXONOMY[id]?.label === label)).length;
    for (let i = 1; i < sports.length; i++) expect(n(sports[i - 1]!), `${sports[i - 1]} before ${sports[i]}`).toBeGreaterThanOrEqual(n(sports[i]!));
    expect(sports).not.toContain("Sports");
    for (const s of sports) expect(s.length).toBeLessThanOrEqual(18);
  });
  it("at most three words, and the search finds a bet for each", async () => {
    const store = await getStoreFor("free");
    const words = exampleWords(store);
    expect(words.length).toBeGreaterThan(0);
    expect(words.length).toBeLessThanOrEqual(MAX_EXAMPLES);
    expect(new Set(words).size).toBe(words.length);
    for (const q of words) expect(apply(store, FilterState.parse({ q, view: "markets", group_by_event: false, page_size: 1 })).rows.length, q).toBe(1);
  });
  it("nothing open: no words (the page shows no chips)", async () => {
    const store = await getStoreFor("free");
    expect(exampleWords({ ...store, markets: [] } as typeof store)).toEqual([]);
  });
});
