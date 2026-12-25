"use client";
import { useEffect, useState } from "react";
import { fetchMarket } from "@/lib/api";
import type { AlertRule } from "@/lib/repo/types";

/** Asked for on one visit at most: the server answers 60 a minute. */
export const MOST_ASKED = 30;
const AGAIN_MS = 5 * 60_000;
const known = new Map<string, { over: boolean; at: number }>();
export const forgetOverBets = () => known.clear();   // for tests

/** Every kind but "a bet is decided", which is still to come once a game has started. */
export const watchesBet = (r: Pick<AlertRule, "kind" | "market_id">) => !!r.market_id && r.kind !== "settled";

/** Which of these alerts' bets are over: started, closed, or no longer listed (404). An alert on one can't go off, but it stood in the list, switched
 *  on, for good (Dec 25). A failed request says nothing: only an answer marks a bet over. */
export function useOverBets(rules: AlertRule[], on: boolean): Set<string> {
  const ids = [...new Set(rules.filter(watchesBet).map((r) => r.market_id!))].sort().join(",");
  const [, drawn] = useState(0);
  useEffect(() => {
    if (!on || !ids) return;
    const ac = new AbortController();
    const ask = ids.split(",").filter((id) => { const k = known.get(id); return !k || Date.now() - k.at > AGAIN_MS; }).slice(0, MOST_ASKED);
    const tell = (id: string, over: boolean) => { known.set(id, { over, at: Date.now() }); if (!ac.signal.aborted) drawn((n) => n + 1); };
    for (const id of ask)
      void fetchMarket(id, { signal: ac.signal }).then(
        ({ market: m }) => tell(id, m.closes_at * 1000 <= Date.now()),
        (e: unknown) => { if (e instanceof Error && /HTTP 404$/.test(e.message)) tell(id, true); },
      );
    return () => ac.abort();
  }, [ids, on]);
  return new Set(ids.split(",").filter((id) => known.get(id)?.over));
}
