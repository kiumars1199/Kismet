// Free first screen: onboarding lands on /?view=flags&t=<topics>&fav=1. Free's allowance is the top 3 of each payout range of the
// list the page shows (M2b), so a topic with bets always shows its own top 3: the old "topic has bets but none in the day's random
// sample" state can no longer happen. A topic with NO bets today still gets the first-screen fallback (that user's unfiltered
// allowance, marked free_fallback). Only fav=1 does this; nothing from positions, saves or history.
import { describe, expect, it } from "vitest";
import { FilterState } from "@/lib/filters/state";
import { getStoreFor } from "@/lib/data/store";
import { listBody } from "@/lib/data/respond";
import { TAXONOMY } from "@/lib/taxonomy";

const flags = (extra: Record<string, unknown>) => FilterState.parse({ view: "flags", ...extra });

describe("Free first screen fallback", () => {
  it("a topic with bets shows that topic's own top 3 per payout range, so there is nothing to fall back from", async () => {
    const store = await getStoreFor("free");
    const key = "u:test-0";
    const topics = Object.keys((await listBody(store, flags({}), "free", key))!.facets.topics);
    let checked = 0;
    for (const t of topics) {
      const plain = (await listBody(store, flags({ topics: [t] }), "free", key))!;
      if (plain.total === 0) continue;
      expect(plain.rows.length, t).toBeGreaterThan(0);
      expect(plain.rows.length, t).toBeLessThanOrEqual(9);
      const b = (await listBody(store, flags({ topics: [t], favorites_only: true }), "free", key))!;
      expect(b.rows.map((r) => r.market.id)).toEqual(plain.rows.map((r) => r.market.id));
      expect(b.free_fallback).toBeUndefined();
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("not when the sample already has bets in the topics", async () => {
    const store = await getStoreFor("free");
    const key = "u:test-0";
    const topics = Object.keys((await listBody(store, flags({}), "free", key))!.facets.topics);
    for (const t of topics) {
      const plain = (await listBody(store, flags({ topics: [t] }), "free", key))!;
      if (plain.rows.length === 0) continue;
      const b = (await listBody(store, flags({ topics: [t], favorites_only: true }), "free", key))!;
      expect(b.rows.map((r) => r.market.id)).toEqual(plain.rows.map((r) => r.market.id));
      expect(b.free_fallback).toBeUndefined();
      return;
    }
    throw new Error("fixture has no topic with a bet in the day's sample");
  });
});

// T-wt2b: a topic with NO best bets today (total 0) also gets the first-screen fallback, and the answer says which case it is.
describe("Free first screen fallback: a topic with no best bets today", () => {
  async function zeroTopic() {
    const store = await getStoreFor("free");
    const counts = (await listBody(store, flags({}), "free", "probe"))!.facets.topics;
    const t = Object.keys(TAXONOMY).find((id) => id.includes(".") && !counts[id] && !id.endsWith(".other"));
    if (!t) throw new Error("fixture has no topic without best bets");
    return { store, t };
  }
  it("fav=1 with a topic that has 0 best bets returns the user's own unfiltered sample, marked, with the topic's count 0", async () => {
    const { store, t } = await zeroTopic();
    const key = "u:test-zero";
    const raw = (await listBody(store, flags({ topics: [t] }), "free", key))!;
    expect(raw.total).toBe(0);
    const b = (await listBody(store, flags({ topics: [t], favorites_only: true }), "free", key))!;
    const plain = (await listBody(store, flags({}), "free", key))!;
    expect(b.free_fallback).toBe(true);
    expect(b.free_fallback_topic_total).toBe(0);
    expect(b.rows.map((r) => r.market.id)).toEqual(plain.rows.map((r) => r.market.id));
    expect(b.rows.length).toBeGreaterThan(0);
    expect(b.rows.length).toBeLessThanOrEqual(9);
    expect(b.total).toBe(plain.total);
  });
  it("a plain topic filter with 0 best bets still answers empty (no fallback)", async () => {
    const { store, t } = await zeroTopic();
    const b = (await listBody(store, flags({ topics: [t] }), "free", "u:test-zero"))!;
    expect(b.rows).toHaveLength(0);
    expect(b.free_fallback).toBeUndefined();
  });
});

