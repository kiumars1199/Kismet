// The page of a bet that is over (lib/data/kalshi-over.ts, poly-over.ts): what it was and how it ended. No price, no button to bet.
import { LinkPending } from "@/components/shell/LinkPending";
import Link from "next/link";
import { btnGhost, btnPrimary } from "@/components/kit/classes";
import { price } from "@/lib/format";
import type { OverBet } from "@/lib/data/kalshi-over";
import type { PolyOver } from "@/lib/data/poly-over";


/** `side`: the side the link was for; null when it names none. */
export function overWords(b: OverBet, side: 0 | 1 | null): string {
  if (b.result === "open") return "Kismet doesn't list this bet right now.";
  if (b.result === null) return "This bet has closed. Kalshi hasn't posted the final result yet.";
  if (b.result === "none") return `This bet ended with no winner.${b.yesPaid === undefined ? "" : ` Kalshi paid Yes ${price(b.yesPaid)} of the full payout and No ${price(1 - b.yesPaid)}.`}`;
  const how = side === null ? "is over" : (side === 0) === (b.result === "yes") ? "won" : "lost";
  return `This bet ${how}. The result was ${b.result === "yes" ? "Yes" : "No"}.`;
}

/** A Polymarket bet, by its outcomes' own names ("Chiefs", "Yes"). */
export function polyOverWords(b: PolyOver, side: 0 | 1 | null): string {
  if (b.state === "open") return "Kismet doesn't list this bet right now.";
  if (b.state === "closed") return "This bet has closed. Polymarket hasn't posted the final result yet.";
  if (b.win === null) return "This bet ended with no winner. Polymarket paid each side half of the full payout.";
  return `This bet ${side === null ? "is over" : side === b.win ? "won" : "lost"}. The result was ${b.outcomes[b.win]}.`;
}

export const KalshiOver = ({ bet, side }: { bet: OverBet; side: 0 | 1 | null }) =>
  <Over testid="kalshi-over" id={`kalshi:${bet.ticker}`} title={`${bet.name}${side === 1 ? ": No" : ""}`} words={overWords(bet, side)} from="Kalshi" />;

export const PolymarketOver = ({ bet, side }: { bet: PolyOver; side: 0 | 1 | null }) =>
  <Over testid="polymarket-over" id={bet.id} title={`${bet.name}${side === null ? "" : `: ${bet.outcomes[side]}`}`} words={polyOverWords(bet, side)} from="Polymarket" />;

function Over({ testid, id, title, words, from }: { testid: string; id: string; title: string; words: string; from: string }) {
  return (
    <section data-testid={testid} data-market-id={id} className="mx-auto flex w-full max-w-[720px] flex-col items-start gap-4 rounded-[18px] border border-border bg-surface p-5">
      <h1 className="break-words text-xl font-bold leading-tight text-text">{title}</h1>
      <p className="text-[15px] text-soft">{words}</p>
      <p className="text-xs text-muted">From {from}.</p>
      <div className="flex flex-wrap gap-2">
        <Link href="/" className={btnPrimary}>Go to Today<LinkPending late /></Link>
        <Link href="/bets" className={btnGhost}>My bets<LinkPending late /></Link>
      </div>
    </section>
  );
}
