"use client";
// Never a dead end on Today (Marc, Dec 8: "there should ALWAYS be results shown"). When the Kalshi list is empty for what was picked,
// show the nearest open games instead, loosening one thing at a time:
//   1. the same sport and date, any payout;
//   2. the same sport, any day (the next games in it);
//   3. any sport, the same date;
//   4. anything open.
// Same request as the list (/api/flags, Kalshi), so prices, payouts and the Free sample rules are the list's own.
import { useEffect, useState } from "react";
import { fetchFlags, type ApiRow } from "@/lib/api";
import type { FilterState } from "@/lib/filters/state";
import { useCameBack } from "@/lib/online";
import { IceRow } from "./IceHome";
import { NearestFailed } from "./NearestFailed";
import { useLiveKalshi } from "./useLiveKalshi";
import { queryFor } from "./useScreener";

type Step = { kind: "payout" | "later" | "sports" | "any"; state: FilterState };

const hasDate = (s: FilterState) => s.closes_within_h !== undefined || s.closes_after_h !== undefined || s.closes_from !== undefined || s.closes_to !== undefined;
const hasSport = (s: FilterState) => !!s.topics?.length || !!s.categories?.length || !!s.favorites_only;
const noDate = { closes_within_h: undefined, closes_after_h: undefined, closes_from: undefined, closes_to: undefined };
const noSport = { topics: undefined, categories: undefined, favorites_only: undefined };

/** The requests to try, in order (exported for tests). Steps that would repeat an earlier request are left out. */
export function nearestPlan(s: FilterState): Step[] {
  const base: FilterState = { ...s, watchlisted_only: undefined, pays_min: undefined, pays_max: undefined, page: 1, page_size: 5, venue: "kalshi", sort: { key: "closes", dir: "asc" } };
  const steps: Step[] = [];
  if (s.watchlisted_only) return [{ kind: "any", state: { ...base, ...noDate, ...noSport } }];   // no saved bet is open: the first step would call any other bet "Other payouts that fit"
  if (s.pays_min !== undefined || s.pays_max !== undefined) steps.push({ kind: "payout", state: base });
  if (hasDate(s) && hasSport(s)) steps.push({ kind: "later", state: { ...base, ...noDate } });
  if (hasSport(s)) steps.push({ kind: "sports", state: { ...base, ...noSport } });
  if (hasDate(s) || hasSport(s)) steps.push({ kind: "any", state: { ...base, ...noDate, ...noSport } });
  return steps;
}

const HEADING: Record<Step["kind"], string> = {
  payout: "Other payouts that fit",
  later: "Next games in this sport",
  sports: "Other sports",
  any: "Next open games",
};

export function KalshiNearest({ state }: { state: FilterState }) {
  const key = queryFor(state, "flags");
  const [res, setRes] = useState<{ key: string; kind: Step["kind"] | "failed" | null; rows: ApiRow[] } | null>(null);
  const [again, setAgain] = useState(0);
  // Dec 26: it was asked for once, so a page left open showed last night's prices and games that had started. Like the list: Kalshi's price in place,
  // and after a while away the bets are looked for again behind the ones on screen, which stay if that can't be had.
  useCameBack(() => setAgain((n) => n + 1));
  const { rows = [] } = useLiveKalshi(res?.key === key ? res.rows : undefined, undefined);
  useEffect(() => {
    let live = true;
    (async () => {
      for (const step of nearestPlan(state)) {
        const rows = (await fetchFlags(step.state, again ? { cache: "no-store" } : undefined)).rows ?? [];
        if (rows.length) return { kind: step.kind, rows };
      }
      return { kind: null, rows: [] };
    })().then((a) => { if (live) setRes({ key, ...a }); }, () => { if (live) setRes((had) => (had?.key === key && had.rows.length ? had : { key, kind: "failed", rows: [] })); });
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key is the state's query; refetch only when it changes
  }, [key, again]);
  if (!res || res.key !== key || !res.kind) return null;
  if (res.kind === "failed") return <NearestFailed onRetry={() => setAgain((n) => n + 1)} />;
  return (
    <section aria-labelledby="nearest-h" data-testid="kalshi-nearest" className="flex flex-col gap-2.5">
      <h2 id="nearest-h" className="px-1 pt-2 text-[17px] font-bold text-text">{HEADING[res.kind]}</h2>
      <p className="px-1 text-[14px] text-muted">Nothing fits everything you picked right now. These are the closest open bets.</p>
      <ul aria-label={HEADING[res.kind]} className="flex flex-col gap-2.5">
        {rows.map((r) => <li key={`${r.market.id}:${r.side.side_index}`} className="flex flex-col gap-1"><IceRow r={r} plain /></li>)}
      </ul>
    </section>
  );
}
