// The checker's word search (Dec 24). Signed out, Polymarket rows came first and four of them filled the list, so the Kalshi bet shown on
// the front page ("Colts at Texans") could not be found by "texans" or "colts". One place is now always kept for Kalshi's best match.
import { describe, expect, it } from "vitest";
import { MAX_HITS, mergeHits, type CheckHit } from "@/lib/check/kalshi-find";

const hit = (id: string): CheckHit => ({ id, question: id, side_index: 0, outcome: id.startsWith("kalshi:") ? "Kalshi" : "Yes · Polymarket", pays: 1.2 });
const poly = ["p1", "p2", "p3", "p4"].map(hit);
const kalshi = ["kalshi:A", "kalshi:B"].map(hit);
const ids = (h: CheckHit[]) => h.map((x) => x.id);

describe("check search: both sites in four rows", () => {
  it("signed out: Polymarket first, and Kalshi's best match is never pushed out", () => {
    expect(ids(mergeHits(kalshi, poly, "poly"))).toEqual(["p1", "p2", "p3", "kalshi:A"]);
  });
  it("signed out, few Polymarket rows: Kalshi fills the rest", () => {
    expect(ids(mergeHits(kalshi, poly.slice(0, 1), "poly"))).toEqual(["p1", "kalshi:A", "kalshi:B"]);
  });
  it("signed out, no Kalshi match: four Polymarket rows, as before", () => {
    expect(ids(mergeHits([], poly, "poly"))).toEqual(["p1", "p2", "p3", "p4"]);
  });
  it("signed in: Kalshi first, Polymarket fills the rest (unchanged)", () => {
    expect(ids(mergeHits(kalshi, poly, "kalshi"))).toEqual(["kalshi:A", "kalshi:B", "p1", "p2"]);
  });
  it("never more than four", () => {
    for (const lead of ["kalshi", "poly"] as const) expect(mergeHits([...kalshi, ...kalshi], poly, lead).length).toBe(MAX_HITS);
  });
});
