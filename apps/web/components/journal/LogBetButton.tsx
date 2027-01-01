"use client";
// F11: one tap "I placed this" adds the bet to /journal (My bets) with the side, price and stake prefilled.
// Used on the bet card and in the checker result. Props are stable:
//   <LogBetButton market={m} side={s} />   (side = a Side, or its index 0 | 1)
// Optional: `price` (0-1, what the user pays per share; default = the card's price), `stakeUsd` (default = the
// user's default stake from Settings), `className`. Never ranks or recommends: it only records what the user did.
import { LinkPending } from "@/components/shell/LinkPending";
import { numberChars, typedNumber } from "@/lib/check/price";
import Link from "next/link";
import { useRef, useState } from "react";
import { feePerShare } from "@/lib/calc";
import { cardVenue, fullTitle } from "@/lib/card";
import { useEntitlements } from "@/lib/entitlements";
import { betFeeRate, feeRate } from "@/lib/execution";
import { cash, price as fmtPrice } from "@/lib/format";
import { kalshiTitle } from "@/lib/kalshiHome";
import { KALSHI_ID_PREFIX, kalshiFee } from "@/lib/kalshiId";
import { getRepo, storeReady } from "@/lib/repo";
import { SignedOut } from "@/lib/repo/supabase";
import { usePicked, useProfile } from "@/lib/repo/hooks";
import type { Market, Side } from "@/lib/types";

/** What a journal row needs from a bet when the caller has no full Market (the /check result). */
export interface LogTarget { id: string; question: string; category: string | null; niche: string | null; side_index: 0 | 1; outcome: string | null; win_prob: number | null; fee_mult?: number }
interface Props { market?: Market; side?: Side | 0 | 1; target?: LogTarget; price?: number; stakeUsd?: number; className?: string }

/** The one Free upsell, shown once per list (not on every card). Renders nothing for paid plans and until the plan is known. */
export function LogUpsell() {
  const { can, known } = useEntitlements();
  // T-wt3l: Free (the server knows: <body data-tier>) gets this line once /api/me answers; it mounted ~80 px of height late, just above the locked card,
  // which moved the page when a restored scroll (Back) had that spot on screen. The hidden twin reserves the same height from the first paint.
  if (!known) return <p aria-hidden="true" data-testid="log-bet-upgrade-slot" className="invisible hidden text-center text-sm [[data-tier=free]_&]:block">Want to track the bets you place? <span className="inline-flex min-h-11 items-center">Track your bets with Pro</span></p>;
  if (can("journal")) return null;
  return <p data-testid="log-bet-upgrade" className="text-center text-sm text-muted">Want to track the bets you place? <Link href="/pricing" className="inline-flex min-h-11 min-w-11 items-center text-accent-hover hover:underline">Track your bets with Pro<LinkPending late /></Link></p>;
}

/** What My bets keeps of a Kalshi bet: the chance only when a sportsbook gave one (Kalshi's own price is not a prediction). */
export const kalshiLogTarget = (m: Market, s: Side): LogTarget =>
  ({ id: m.id, question: m.question, category: m.category, niche: m.niche, side_index: s.side_index, outcome: s.outcome, win_prob: s.fair?.prob ?? null, fee_mult: m.fee_mult });

/** A double tap's second half: within half a second and a finger's width of the tap that logged the bet. "See My bets" takes the button's place, so
 *  tapping "I placed this" twice left Today for My bets (Dec 31). `detail` is 0 for a click from the keyboard, which is never one, and a
 *  mouse counts its own double clicks there, so a quick click on "Undo" after another one still counts. */
export const secondTap = (first: { at: number; x: number; y: number } | null, e: { timeStamp: number; detail: number; clientX: number; clientY: number; nativeEvent: Event }): boolean =>
  !!first && e.detail > ((e.nativeEvent as Partial<PointerEvent>).pointerType === "mouse" ? 1 : 0) && e.timeStamp - first.at < 500 && Math.hypot(e.clientX - first.x, e.clientY - first.y) < 30;

/** One button per bet and side: where the page lets you switch sides, "Logged $10 at 45%" for the side you bet stayed up over the other one,
 *  and "Undo" and "Change amount" changed the first (Dec 28). A new side starts afresh; the first is still in My bets. */
export function LogBetButton(props: Props) {
  const { market, side = 0, target } = props;
  const of = target ? `${target.id}:${target.side_index}` : `${market?.id}:${typeof side === "number" ? side : side.side_index}`;
  return <OneBet key={of} {...props} />;
}

function OneBet({ market, side = 0, target, price, stakeUsd, className = "" }: Props) {
  const { can, known } = useEntitlements();
  const profile = useProfile();
  // "Logged" shows on the tap; `row` is the save itself, which "Change amount" and "Undo" wait for
  const [saved, setSaved] = useState<{ row: Promise<{ id: string }>; stake: number; p: number; cost: number } | null>(null);
  const [amount, setAmount] = useState<string | null>(null);   // the "Change amount" box: null = closed
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const tap = useRef<{ at: number; x: number; y: number } | null>(null);   // the tap that logged it
  const [undoing, setUndoing] = useState(false);   // Undo is on its way: the bet is still in the list for a moment
  const s = market ? (typeof side === "number" ? market.sides[side] ?? market.best : side) : null;
  const t: LogTarget | null = target ?? (market && s ? { id: market.id, question: market.question, category: market.category, niche: market.niche, side_index: s.side_index, outcome: s.outcome, win_prob: s.win_prob } : null);
  // what is already logged on this side, in dollars (null: nothing)
  const logged = usePicked("journal", (rows) => { const held = t ? rows.filter((r) => r.market_id === t.id && r.side_index === t.side_index && r.result === null) : []; return held.length ? held.reduce((a, r) => a + r.shares * (r.price + r.fee), 0) : null; });
  const cardAsk = market && s ? cardVenue(market, s).ask : undefined;
  const p = price ?? (typeof cardAsk === "number" ? cardAsk : s?.ask ?? 0);
  const stake = stakeUsd ?? profile.default_stake_usd;
  const base = `relative z-10 inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-3 text-sm font-medium text-soft hover:bg-raised hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`;

  // Reserve the button's height until the plan is known, so it mounting late moves nothing (CLS)
  // Free (the server knows: <body data-tier>) never gets the button, so it reserves nothing: no 52 px that drops once the plan is known
  if (!known) return <div aria-hidden="true" data-testid="log-bet-slot" className={`min-h-11 border border-transparent px-3 text-sm font-medium [[data-tier=free]_&]:hidden ${className}`}><span className="invisible">I placed this</span></div>;   // the words hold its width too
  if (!can("journal") || !t) return null;
  if (saved) {
    const act = "inline-flex min-h-11 min-w-11 items-center justify-center underline underline-offset-2 hover:text-text";
    const next = typedNumber(amount ?? "");
    const okAmount = !!amount?.trim() && next > 0 && next <= 1e6;
    // My bets keeps shares: the same price and fee, a new amount
    const change = (e: React.FormEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (!okAmount) return;
      const was = saved.stake;
      setErr(false); setAmount(null); setSaved({ ...saved, stake: next });
      saved.row.then((r) => getRepo().journal.update(r.id, { shares: next / saved.cost }))
        .catch((e: unknown) => { setErr(!(e instanceof SignedOut)); setSaved((s) => (s?.row === saved.row ? { ...s, stake: was } : s)); });
    };
    return (
      <div data-testid="log-bet-done" onClickCapture={(e) => { if (secondTap(tap.current, e)) { e.preventDefault(); e.stopPropagation(); } }} onClick={(e) => e.stopPropagation()} className="relative z-10 flex min-h-11 flex-wrap items-center gap-x-2 text-xs text-muted">
        <span role="status">Logged {cash(saved.stake)} at {fmtPrice(saved.p)}.</span>
        {amount === null ? (
          <>
            <button type="button" data-testid="log-bet-change" className={act} onClick={() => { setErr(false); setAmount(String(saved.stake)); }}>Change amount</button>
            <Link href="/bets" className="inline-flex min-h-11 items-center text-accent-hover hover:underline">See My bets<LinkPending late /></Link>
            <button type="button" className={act}
              onClick={() => { setUndoing(true); void saved.row.then((r) => getRepo().journal.remove(r.id), () => {}).finally(() => setUndoing(false)); setSaved(null); }}>Undo</button>
          </>
        ) : (
          <form onSubmit={change} className="flex w-full items-center gap-2 py-1">
            <span className="relative flex flex-1 items-center">
              <span aria-hidden="true" className="pointer-events-none absolute left-3 text-base text-muted">$</span>
              <input autoFocus type="text" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(numberChars(e.target.value))} onFocus={(e) => e.target.select()} aria-label="Amount you bet, in dollars"
                className="min-h-11 w-full min-w-0 rounded-xl border border-border bg-bg pl-7 pr-3 text-base tabular-nums text-text focus-visible:border-accent focus-visible:outline-none" />
            </span>
            <button type="submit" disabled={!okAmount} className="min-h-11 rounded-xl bg-accent px-4 text-sm font-bold text-on-accent disabled:opacity-50">Save</button>
            <button type="button" className={act} onClick={() => setAmount(null)}>Cancel</button>
          </form>
        )}
        {err && <span role="alert" className="text-negative">Couldn&apos;t save. Try again.</span>}
      </div>
    );
  }
  const valid = p > 0 && p < 1 && stake > 0;
  // Read aloud, the button names the bet as its card does. "log $10 on Not Tie" said Kalshi's own word and no game, the same on every soccer card (Dec 31).
  const name = t.id.startsWith(KALSHI_ID_PREFIX) ? kalshiTitle(t.question, t.outcome ?? "") : market && s ? fullTitle(market, s) : `${t.outcome ?? "this side"}: ${t.question}`;
  const log = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!valid || busy) return;
    tap.current = { at: e.timeStamp, x: e.clientX, y: e.clientY };
    setBusy(true); setErr(false);
    const fee = t.id.startsWith(KALSHI_ID_PREFIX) ? kalshiFee(p, t.fee_mult) : feePerShare(p, s ? betFeeRate(s, t.category) : feeRate(t.category));   // each venue charges its own fee
    try {
      await storeReady();   // tapped before the account loaded: the stake is then the user's own, not the $10 default
      const stake = stakeUsd ?? getRepo().profileSnapshot().default_stake_usd;
      const shares = stake / (p + fee);
      const row = getRepo().journal.insert({
        market_id: t.id, side_index: t.side_index, outcome: t.outcome, question: t.question,
        category: t.category, niche: t.niche, price: p, shares, fee, placed_at: new Date().toISOString(),
        model_win_prob: t.win_prob, model_edge: t.win_prob == null ? null : t.win_prob - p - fee, closing_price: null,
        result: null, settled_at: null, pnl_usd: null, tags: [], note: null,
      });
      setSaved({ row, stake, p, cost: p + fee });
      row.catch((e: unknown) => { setErr(!(e instanceof SignedOut));   // the site-wide line then offers Log in
        setSaved((s) => (s?.row === row ? null : s)); setAmount(null); });
    } catch { setErr(true); } finally { setBusy(false); }
  };
  // Logged on an earlier visit: the button was back as if it never had been, and a second tap put the bet in My bets twice (Dec 25)
  const total = undoing || busy ? null : logged;
  if (total !== null) {
    return (
      <div data-testid="log-bet-held" onClick={(e) => e.stopPropagation()} className={`relative z-10 flex min-h-11 flex-wrap items-center justify-center gap-x-4 text-sm text-muted ${className}`}>
        <Link href="/bets" className="inline-flex min-h-11 items-center text-accent-hover hover:underline">In My bets · {cash(Math.round(total * 100) / 100)}<LinkPending late /></Link>
        <button type="button" data-testid="log-bet-again" disabled={!valid} onClick={log} aria-label={`Add another ${cash(stake)} in My bets: ${name}`}
          className="inline-flex min-h-11 min-w-11 items-center justify-center underline underline-offset-2 hover:text-text">Add another</button>
        {err && <span role="alert" className="text-xs text-negative">Couldn&apos;t save. Try again.</span>}
      </div>
    );
  }
  return (
    <>
      <button type="button" data-testid="log-bet" disabled={!valid || busy} onClick={log} className={base}
        aria-label={`I placed this: ${name}, ${cash(stake)} at ${fmtPrice(p)}`}>
        I placed this
      </button>
      {err && <span role="alert" className="text-xs text-negative">Couldn&apos;t save. Try again.</span>}
    </>
  );
}
