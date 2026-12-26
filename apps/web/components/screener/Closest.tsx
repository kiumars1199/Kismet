"use client";

// Never "no bets" when games exist (owner, Dec 1 2026): when no best bet matches, show the closest games instead.
//   1. the same filters over every game (All markets): fits what was asked;
//   2. nothing there and a payout range was picked: the nearest payouts on each side ("Nothing pays exactly 2–3x").
// Only when neither finds a game (nothing at all closes in that window for that sport) does the empty note stand alone.
import { useEffect, useState } from "react";
import type { ApiRow, MarketsResponse } from "@/lib/api";
import type { FilterState } from "@/lib/filters/state";
import { BetCard } from "@/components/market/BetCard";
import { get } from "@/lib/api-core";
import { useCameBack } from "@/lib/online";
import { NearestFailed } from "./NearestFailed";
import { queryFor } from "./useScreener";

const trim = (n: number) => String(Math.round(n * 10) / 10);
export function rangeWords(lo?: number, hi?: number): string {
  if (lo && hi) return `${trim(lo)}–${trim(hi)}x`;
  if (lo) return `${trim(lo)}x or more`;
  return hi ? `under ${trim(hi)}x` : "";
}

export type ClosestAnswer = { rows: ApiRow[]; kind: "fits" | "nearest" };

/** The fallback plan for a state: the requests to try, in order. Exported for tests. */
export function closestPlan(s: FilterState): { kind: ClosestAnswer["kind"]; states: FilterState[] }[] {
  const base: FilterState = { ...s, view: "markets", verdicts: undefined, tier: "all", group_by_event: false, page: 1, page_size: 5, sort: { key: "roi", dir: "desc" } };
  const plan: ReturnType<typeof closestPlan> = [{ kind: "fits", states: [base] }];
  const lo = s.pays_min, hi = s.pays_max;
  if (lo !== undefined || hi !== undefined) {
    const near: FilterState[] = [];
    if (lo !== undefined) near.push({ ...base, pays_min: undefined, pays_max: lo, page_size: 3, sort: { key: "pays", dir: "desc" } });   // just under the range
    if (hi !== undefined) near.push({ ...base, pays_min: hi, pays_max: undefined, page_size: 3, sort: { key: "pays", dir: "asc" } });    // just over it
    plan.push({ kind: "nearest", states: near });
  }
  return plan;
}

async function rowsFor(s: FilterState, init?: RequestInit): Promise<ApiRow[]> {
  return (await get<MarketsResponse>(`/api/markets${queryFor(s, "markets")}`, init)).rows ?? [];
}

export function Closest({ state }: { state: FilterState }) {
  const key = queryFor(state, "flags");
  const [res, setRes] = useState<{ key: string; answer: ClosestAnswer | null | "failed" } | null>(null);
  const [again, setAgain] = useState(0);
  useCameBack(() => setAgain((n) => n + 1));   // back after a while: looked for again behind the games on screen, which stay if that can't be had (Dec 26)
  useEffect(() => {
    let live = true;
    (async () => {
      for (const step of closestPlan(state)) {
        const rows = (await Promise.all(step.states.map((s) => rowsFor(s, again ? { cache: "no-store" } : undefined)))).flat();
        if (rows.length) return { rows, kind: step.kind };
      }
      return null;
    })().then((answer) => { if (live) setRes({ key, answer }); }).catch(() => { if (live) setRes((had) => (had?.key === key && had.answer && had.answer !== "failed" ? had : { key, answer: "failed" })); });
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key is the state's query; refetch only when it changes
  }, [key, again]);
  if (!res || res.key !== key) return null;
  if (res.answer === "failed") return <NearestFailed onRetry={() => setAgain((n) => n + 1)} />;
  if (!res.answer) return <p data-testid="closest-none" className="text-sm text-muted">No game fits these filters at all right now: nothing in that sport closes in that window. Try another date or sport.</p>;
  const { rows, kind } = res.answer;
  const range = rangeWords(state.pays_min, state.pays_max);
  return (
    <section aria-labelledby="closest-h" data-testid="closest" className="flex flex-col gap-3">
      <h2 id="closest-h" className="text-xl font-semibold">{kind === "nearest" ? `Closest to ${range}` : "Closest games for these filters"}</h2>
      <p className="max-w-[760px] text-sm text-muted">
        {kind === "nearest"
          ? `Nothing pays exactly ${range} right now. These are the nearest payouts that fit everything else you picked.`
          : "These are open games that fit what you picked. Each shows its chance and payout; we don't rate them."}
      </p>
      <ul className="flex flex-col gap-3 sm:grid sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
        {rows.map((r) => <li key={`${r.market.id}:${r.side.side_index}`} className="flex flex-col"><BetCard r={r} nonPick /></li>)}
      </ul>
    </section>
  );
}
