"use client";
// F11: one tap "I placed this" adds the bet to /journal (My bets) with the side, price and stake prefilled.
// Used on the bet card and in the checker result. Props are stable:
//   <LogBetButton market={m} side={s} />   (side = a Side, or its index 0 | 1)
// Optional: `price` (0-1, what the user pays per share; default = the card's price), `stakeUsd` (default = the
// user's default stake from Settings), `className`. Never ranks or recommends: it only records what the user did.
import Link from "next/link";
import { useState } from "react";
import { feePerShare } from "@/lib/calc";
import { cardVenue } from "@/lib/card";
import { useEntitlements } from "@/lib/entitlements";
import { feeRate } from "@/lib/execution";
import { money, price as fmtPrice } from "@/lib/format";
import { KALSHI_ID_PREFIX, kalshiFee } from "@/lib/kalshiId";
import { getRepo, storeReady } from "@/lib/repo";
import { useProfile } from "@/lib/repo/hooks";
import type { Market, Side } from "@/lib/types";

/** What a journal row needs from a bet when the caller has no full Market (the /check result). */
export interface LogTarget { id: string; question: string; category: string | null; niche: string | null; side_index: 0 | 1; outcome: string | null; win_prob: number | null }
interface Props { market?: Market; side?: Side | 0 | 1; target?: LogTarget; price?: number; stakeUsd?: number; className?: string }

/** The one Free upsell, shown once per list (not on every card). Renders nothing for paid plans and until the plan is known. */
export function LogUpsell() {
  const { can, known } = useEntitlements();
  // T-wt3l: Free (the server knows: <body data-tier>) gets this line once /api/me answers; it mounted ~80 px of height late, just above the locked card,
  // which moved the page when a restored scroll (Back) had that spot on screen. The hidden twin reserves the same height from the first paint.
  if (!known) return <p aria-hidden="true" data-testid="log-bet-upgrade-slot" className="invisible hidden text-center text-sm [[data-tier=free]_&]:block">Want to track the bets you place? <span className="inline-flex min-h-11 items-center">Track your bets with Pro</span></p>;
  if (can("journal")) return null;
  return <p data-testid="log-bet-upgrade" className="text-center text-sm text-muted">Want to track the bets you place? <Link href="/pricing" className="inline-flex min-h-11 min-w-11 items-center text-accent-hover hover:underline">Track your bets with Pro</Link></p>;
}

/** What My bets keeps of a Kalshi bet: the chance only when a sportsbook gave one (Kalshi's own price is not a prediction). */
export const kalshiLogTarget = (m: Market, s: Side): LogTarget =>
  ({ id: m.id, question: m.question, category: m.category, niche: m.niche, side_index: s.side_index, outcome: s.outcome, win_prob: s.fair?.prob ?? null });

export function LogBetButton({ market, side = 0, target, price, stakeUsd, className = "" }: Props) {
  const { can, known } = useEntitlements();
  const profile = useProfile();
  const [saved, setSaved] = useState<{ id: string; stake: number; p: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const s = market ? (typeof side === "number" ? market.sides[side] ?? market.best : side) : null;
  const t: LogTarget | null = target ?? (market && s ? { id: market.id, question: market.question, category: market.category, niche: market.niche, side_index: s.side_index, outcome: s.outcome, win_prob: s.win_prob } : null);
  const cardAsk = market && s ? cardVenue(market, s).ask : undefined;
  const p = price ?? (typeof cardAsk === "number" ? cardAsk : s?.ask ?? 0);
  const stake = stakeUsd ?? profile.default_stake_usd;
  const base = `relative z-10 inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-3 text-sm font-medium text-soft hover:bg-raised hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`;

  // Reserve the button's height until the plan is known, so it mounting late moves nothing (CLS)
  // Free (the server knows: <body data-tier>) never gets the button, so it reserves nothing: no 52 px that drops once the plan is known
  if (!known) return <div aria-hidden="true" data-testid="log-bet-slot" className={`min-h-11 [[data-tier=free]_&]:hidden ${className}`} />;
  if (!can("journal") || !t) return null;
  if (saved) {
    return (
      <p data-testid="log-bet-done" role="status" className="relative z-10 flex min-h-11 items-center text-xs text-muted">
        Logged {money(saved.stake)} at {fmtPrice(saved.p)}.&nbsp;
        <Link href="/bets" onClick={(e) => e.stopPropagation()} className="inline-flex min-h-11 items-center text-accent-hover hover:underline">See My bets</Link>&nbsp;
        <button type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center underline underline-offset-2 hover:text-text"
          onClick={(e) => { e.stopPropagation(); void getRepo().journal.remove(saved.id); setSaved(null); }}>Undo</button>
      </p>
    );
  }
  const valid = p > 0 && p < 1 && stake > 0;
  const log = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!valid || busy) return;
    setBusy(true); setErr(false);
    const fee = t.id.startsWith(KALSHI_ID_PREFIX) ? kalshiFee(p) : feePerShare(p, feeRate(t.category));   // each venue charges its own fee
    try {
      await storeReady();   // tapped before the account loaded: the stake is then the user's own, not the $100 default
      const stake = stakeUsd ?? getRepo().profileSnapshot().default_stake_usd;
      const shares = stake / (p + fee);
      const row = await getRepo().journal.insert({
        market_id: t.id, side_index: t.side_index, outcome: t.outcome, question: t.question,
        category: t.category, niche: t.niche, price: p, shares, fee, placed_at: new Date().toISOString(),
        model_win_prob: t.win_prob, model_edge: t.win_prob == null ? null : t.win_prob - p - fee, closing_price: null,
        result: null, settled_at: null, pnl_usd: null, tags: [], note: null,
      });
      setSaved({ id: row.id, stake, p });
    } catch { setErr(true); } finally { setBusy(false); }
  };
  return (
    <>
      <button type="button" data-testid="log-bet" disabled={!valid || busy} onClick={log} className={base}
        aria-label={`I placed this: log ${money(stake)} on ${t.outcome ?? "this side"} at ${fmtPrice(p)} in My bets`}>
        I placed this
      </button>
      {err && <span role="alert" className="text-xs text-negative">Couldn&apos;t save. Try again.</span>}
    </>
  );
}
