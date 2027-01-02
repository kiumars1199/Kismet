"use client";
// Find a bet by team, city or topic: the search New alert and My list share (Dec 24; it lived in the alert form).
import { useEffect, useState } from "react";
import type { CheckSearchResponse } from "@/app/api/check/search/route";
import type { CheckHit } from "@/lib/check/kalshi-find";
import { moreHits } from "@/lib/check/moreHits";
import { fetchEnds } from "@/lib/fetchEnds";

/** null: nothing searched yet. */
export type Found = CheckHit[] | "failed" | null;
export const foundLine = (found: Found): string | null =>
  found === "failed" ? "Search is unavailable right now. Try again in a moment."
  : found?.length === 0 ? "No open bets match those words. Try fewer or different words." : null;

/** Under the rows, when the list is full. */
export const cutLine = (found: Found): string | null => (Array.isArray(found) ? moreHits(found.length) : null);

export function useBetSearch(q: string, kalshi: boolean): Found {
  const [found, setFound] = useState<Found>(null);
  useEffect(() => {
    if (q.trim().length < 2) { setFound(null); return; }
    let live = true;   // a slow answer to older words never replaces a newer one
    const t = setTimeout(() => fetchEnds(`/api/check/search?${new URLSearchParams({ q: q.trim(), ...(kalshi ? { kalshi: "1" } : {}) })}`)
      .then(async (r) => (r.ok ? ((await r.json()) as CheckSearchResponse).markets : "failed" as const)).catch(() => "failed" as const)
      .then((hits) => { if (live) setFound(hits); }), 250);
    return () => { live = false; clearTimeout(t); };
  }, [q, kalshi]);
  return found;
}
