// The page of a Kalshi bet that is over (lib/data/kalshi-over.ts): what it was and how it ended. No price, no button to bet.
import Link from "next/link";
import { btnGhost, btnPrimary } from "@/components/kit/classes";
import type { OverBet } from "@/lib/data/kalshi-over";

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** `side`: the side the link was for; null when it names none. */
export function overWords(b: OverBet, side: 0 | 1 | null): string {
  if (b.result === "open") return "Kismet doesn't list this bet right now.";
  if (b.result === null) return "This bet has closed. Kalshi hasn't posted the final result yet.";
  if (b.result === "none") return `This bet ended with no winner.${b.yesPaid === undefined ? "" : ` Kalshi paid Yes ${pct(b.yesPaid)} of the full payout and No ${pct(1 - b.yesPaid)}.`}`;
  const how = side === null ? "is over" : (side === 0) === (b.result === "yes") ? "won" : "lost";
  return `This bet ${how}. The result was ${b.result === "yes" ? "Yes" : "No"}.`;
}

export function KalshiOver({ bet, side }: { bet: OverBet; side: 0 | 1 | null }) {
  return (
    <section data-testid="kalshi-over" data-market-id={`kalshi:${bet.ticker}`} className="mx-auto flex w-full max-w-[720px] flex-col items-start gap-4 rounded-[18px] border border-border bg-surface p-5">
      <h1 className="break-words text-xl font-bold leading-tight text-text">{bet.name}{side === 1 ? ": No" : ""}</h1>
      <p className="text-[15px] text-soft">{overWords(bet, side)}</p>
      <p className="text-xs text-muted">From Kalshi.</p>
      <div className="flex flex-wrap gap-2">
        <Link href="/" className={btnPrimary}>Go to Today</Link>
        <Link href="/bets" className={btnGhost}>My bets</Link>
      </div>
    </section>
  );
}
