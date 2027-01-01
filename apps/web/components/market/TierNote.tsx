"use client";
// docs/18 §2: second-tier ("More bets with an edge") cards say so: a muted "Lower confidence" label, the sample
// behind the estimate (Gate 2: no tested-band record; backtest return claims are banned). The label is never dropped.
import { useEffect, useState } from "react";
import { backtestOnce, type BacktestResponse } from "@/lib/api";
import { Tip } from "./Tip";
import { formatCount, exactCount } from "@/lib/format";
import type { Side } from "@/lib/types";

export function useBacktest(): BacktestResponse | null { return useBacktestLoad().bt; }
/** With whether it failed, and a way to ask again, for a line that says "Loading…" (it said so for good after a dropped connection, Dec 30). */
export function useBacktestLoad(): { bt: BacktestResponse | null; failed: boolean; again: () => void } {
  const [bt, setBt] = useState<BacktestResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    backtestOnce().then((b) => live && setBt(b), () => live && setFailed(true));
    return () => void (live = false);
  }, [n]);
  return { bt, failed: failed && !bt, again: () => { setFailed(false); setN((x) => x + 1); } };
}

const LOWER_CONFIDENCE_HELP =
  "The price beats how often similar bets won, but by less than our cautious estimate needs, or in a kind of market that hasn't been tested as much as Best bets.";

const PILL = "whitespace-nowrap rounded-full border border-border px-2 py-px text-xs text-muted";
export function LowerConfidence({ className = "" }: { className?: string }) {
  return <span title={LOWER_CONFIDENCE_HELP} className={`${PILL} ${className}`}>Lower confidence</span>;
}
/** The same label on a bet's own page, where a tap says what it means (a list's row opens the bet instead). */
export function LowerConfidenceTip() {
  return <Tip text={LOWER_CONFIDENCE_HELP} className="-my-3 inline-flex min-h-11 items-center"><span className={`${PILL} underline decoration-dotted underline-offset-2`}>Lower confidence</span></Tip>;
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
