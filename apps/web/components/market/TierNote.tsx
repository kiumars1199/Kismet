"use client";
// docs/18 §2: second-tier ("More bets with an edge") cards say so: a muted "Lower confidence" label, the sample
// behind the estimate (Gate 2: no tested-band record; backtest return claims are banned). The label is never dropped.
import { useEffect, useState } from "react";
import { backtestOnce, type BacktestResponse } from "@/lib/api";
import { formatCount, exactCount } from "@/lib/format";
import type { Side } from "@/lib/types";

export function useBacktest(): BacktestResponse | null {
  const [bt, setBt] = useState<BacktestResponse | null>(null);
  useEffect(() => {
    let live = true;
    backtestOnce().then((b) => live && setBt(b), () => {});
    return () => void (live = false);
  }, []);
  return bt;
}

const LOWER_CONFIDENCE_HELP =
  "The price beats how often similar bets won, but by less than our cautious estimate needs, or in a kind of market that hasn't been tested as much as Best bets.";

export function LowerConfidence({ className = "" }: { className?: string }) {
  return (
    <span title={LOWER_CONFIDENCE_HELP} className={`whitespace-nowrap rounded-full border border-border px-2 py-px text-xs text-muted ${className}`}>
      Lower confidence
    </span>
  );
}

/** Sample size only. Rendered for tier "edge" only. Gate 2: the tested payout band's record ("won 87% of the time, lost money in
 *  testing (−6.2%)") is gone: it was a backtest return claim, which is banned, as in "Why this bet?" (review round 2, Dec 2). */
export function TierNote({ s, className = "" }: { s: Pick<Side, "model_events">; className?: string }) {
  return (
    <p className={`text-xs leading-relaxed text-muted ${className}`}>
      <span title={`${exactCount(s.model_events)} past events behind this estimate`}>Based on {formatCount(s.model_events)} past events</span>
    </p>
  );
}
