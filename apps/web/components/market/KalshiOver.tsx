// The page of a bet that is over (lib/data/kalshi-over.ts, poly-over.ts): what it was and how it ended. No price, no button to bet.
import { LinkPending } from "@/components/shell/LinkPending";
import Link from "next/link";
import { btnGhost, btnPrimary } from "@/components/kit/classes";
import { price } from "@/lib/format";
import type { OverBet } from "@/lib/data/kalshi-over";
import type { PolyOver } from "@/lib/data/poly-over";


/** `side`: the side the link was for; null when it names none (the page then names the Yes side). */
export function overWords(b: OverBet, side: 0 | 1 | null): string {
  if (b.result === "open") return "Kismet doesn't list this bet right now.";
  if (b.result === null) return "This bet has closed. Kalshi hasn't posted the final result yet.";
  if (b.result === "none") return `This bet ended with no winner.${b.yesPaid === undefined ? "" : ` Kalshi paid ${side === null ? "it" : "this side"} ${price(side === 1 ? 1 - b.yesPaid : b.yesPaid)} of the full payout.`}`;
  return `This bet ${((side ?? 0) === 0) === (b.result === "yes") ? "won" : "lost"}.`;   // the name above says what the bet was
}

/** A Polymarket bet, by its outcomes' own names ("Chiefs", "Yes"). */
export function polyOverWords(b: PolyOver, side: 0 | 1 | null): string {
  if (b.state === "open") return "Kismet doesn't list this bet right now.";
  if (b.state === "closed") return "This bet has closed. Polymarket hasn't posted the final result yet.";
  if (b.win === null) return "This bet ended with no winner. Polymarket paid each side half of the full payout.";
  return `This bet ${side === null ? "is over" : side === b.win ? "won" : "lost"}. The result was ${b.outcomes[b.win]}.`;
}

export const KalshiOver = ({ bet, side }: { bet: OverBet; side: 0 | 1 | null }) =>
  <Over testid="kalshi-over" id={`kalshi:${bet.ticker}`} title={bet.names[side ?? 0]} words={overWords(bet, side)} from="Kalshi" />;

export const PolymarketOver = ({ bet, side }: { bet: PolyOver; side: 0 | 1 | null }) =>
  <Over testid="polymarket-over" id={bet.id} title={`${bet.name}${side === null ? "" : `: ${bet.outcomes[side]}`}`} words={polyOverWords(bet, side)} from="Polymarket" />;

/** The bet isn't on our list and the site it is sold on didn't answer: not "this page doesn't exist". `href`: this page again. */
export function OverNoAnswer({ from, href }: { from: "Kalshi" | "Polymarket"; href: string }) {
  return (
    <section data-testid="over-no-answer" className="mx-auto flex w-full max-w-[720px] flex-col items-start gap-4 rounded-[18px] border border-border bg-surface p-5">
      <h1 className="text-xl font-bold leading-tight text-text">We can&apos;t check this bet right now</h1>
      <p className="text-[15px] text-soft">It&apos;s not on Kismet&apos;s list, so it may be over. {from} didn&apos;t answer when we asked. Try again in a minute.</p>
      <div className="flex flex-wrap gap-2">
        <a href={href} className={btnPrimary}>Try again</a>
        <Link href="/" className={btnGhost}>Go to Today<LinkPending late /></Link>
      </div>
    </section>
  );
}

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
