"use client";

// Compact row card (MobileHybrid artboard): topic · closes, question, then what happens on this one bet
// ("Pays 10x · wins about 1 in 7", docs/18 §6), the price line, and the return on the right, smaller.
// The question link covers the card (opens the drawer); star and alert sit above it.
import { fullTitle, plainTitle } from "@/lib/card";
import Link from "next/link";
import { memo } from "react";
import type { ApiRow } from "@/lib/api";
import { useWhen } from "./When";
import { winsPhrase, pct, priceAsOf, sideEdge } from "@/lib/format";
import { betFigures, NOT_A_PICK, RETURN_HELP_ONE } from "@/lib/betFigures";
import { chanceLineText, chanceOf, wholePct } from "@/lib/chance-line";
import { sideHasEdge } from "@/lib/data/edge";
import { RISK_NOTE } from "@/components/trade/RiskNote";
import { WatchStar } from "@/components/watch/WatchStar";
import { VenueIconLink } from "@/components/trade/TradeButton";
import { checkHref } from "@/lib/check/href";
import { drawerHref, useOpenDrawer } from "./drawer";
import { AlertLink, Notes } from "./bits";
import { PTS_HELP, VERDICT_TONE, plainBasis, returnTone, rowNotes, topicLabel } from "./labels";
import { LowerConfidence, TierNote } from "./TierNote";

/** Drawn again only when its own bet changes: All bets has a hundred of them, and opening a group or a filter drew them all (Dec 31). */
export const MarketCard = memo(function MarketCard({ r, pro = false, notes = true, inEvent = false }: { r: ApiRow; pro?: boolean; notes?: boolean; inEvent?: boolean }) {
  const { open } = useOpenDrawer();
  const { market: m, side: s } = r;
  // the bet itself, as Today names it: "Spread: FC Barcelona (-1.5)" headed a bet on Mallorca (Dec 24). inEvent: the page's heading names the game already
  const name = inEvent ? plainTitle(m, s) : fullTitle(m, s);
  const when = useWhen(m.closes_at);
  const edgeTier = m.tier === "edge";
  const f = betFigures(s, { market: m });   // T-289/QA-B: the same price, payout, return and $10 stake as BetCard and the drawer
  const ret = f.ret;
  const backed = f.verdict.text !== NOT_A_PICK;
  return (
    <div data-row data-market-id={m.id} data-tier={m.tier ?? undefined} className="relative flex flex-wrap gap-x-3 gap-y-1 rounded-inner border border-border bg-surface p-3.5 hover:border-soft/30 focus-within:border-soft/30">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span title={when.Closes} suppressHydrationWarning>{topicLabel(m)} · <span className="whitespace-nowrap" suppressHydrationWarning>{when.game}</span></span>
          {edgeTier && <LowerConfidence className="py-0" />}
        </div>
        <a
          href={drawerHref(m.id, s.side_index)}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey) return;
            e.preventDefault();
            open(m.id, s.side_index);
          }}
          title={m.question}
          className="-mb-3 -mt-2.5 block py-3 text-[15px] font-semibold leading-snug after:absolute after:inset-0 after:rounded-inner focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-accent focus-visible:after:outline-offset-2"
        >
          {name}
        </a>
        {/* no "·" separators: on a 390 px card they wrapped to the start or end of a line */}
        <p data-testid="one-bet" className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 text-sm" title={plainBasis(m, s)}>
          <span className="whitespace-nowrap" title={f.feeHelp}><span className="font-heading font-bold">Pays {f.pays}</span> <span className="text-soft">after the fee,</span></span>
          {/* Dec 31: a bet we don't rate said "wins about 3 in 10" from our old record, and 90% on its own page. It has one chance everywhere: chanceOf */}
          {sideHasEdge(m, s)
            ? <span className="whitespace-nowrap text-soft" title={`Won ${f.winPct} of the time in similar past bets`}>{winsPhrase(f.wins)}</span>
            : <span data-testid="card-chance" className="whitespace-nowrap text-soft" title={chanceLineText(chanceOf(m, s))}>{wholePct(chanceOf(m, s).p)} chance</span>}
        </p>
        <div className="mt-0.5 text-xs text-muted">
          Bet {s.outcome} at {pct(f.ask)}
          {/* Dec 24: a bet our checks don't back read "we don't rate this bet: our checks don't back this price (+4 pts)", and the plus said the
              opposite. The reason and the figures are one tap away, on the bet's page. */}
          <span data-testid="verdict" className={`block ${VERDICT_TONE[f.verdict.tone]}`}>{backed
            ? <>{f.verdict.text} <span className="whitespace-nowrap" title={PTS_HELP}>({f.pts})</span></>
            : "We don't rate this bet"}</span>
          {r.price_at && <span data-testid="price-as-of" className="block" title="Live Polymarket price read when this page loaded; the gap, Pays and payout use it.">{priceAsOf(r.price_at)}</span>}
          {f.payout !== null && (
            <span data-testid="payout" className="block" title={f.feeHelp}>
              <span className="whitespace-nowrap">Bet <span className="tabular-nums text-soft">{f.stakeText}</span> →</span>{" "}
              <span className="whitespace-nowrap">get <span className="font-semibold tabular-nums text-text">{f.payoutText}</span> back</span>{" "}
              <span className="whitespace-nowrap">if it wins</span>
            </span>
          )}
        </div>
        {notes && <Notes notes={rowNotes(m.execution)} className="mt-1" />}
        {edgeTier && <TierNote s={s} className="mt-1" />}
      </div>
      <div className="flex-none">
        {/* Gate 2: no estimated return on a bet our checks don't back (the verdict says "not a best bet") */}
        {backed ? (
          <div className="text-right">
            <div data-testid="bet-return" className={`font-heading text-lg leading-tight ${returnTone(ret.roi)}`} title={f.quote.math ?? RETURN_HELP_ONE}>{ret.text}</div>
            <div className="text-[11px] text-muted">estimated{pro && <> · gap {sideEdge(s)}</>}</div>
          </div>
        ) : <span />}
      </div>
      {/* the buttons share the last row with the risk note: beside the text they squeezed it into half the card on a phone (Dec 23) */}
      <div className="-mb-2 flex w-full items-center gap-2">
        <p data-testid="card-risk-note" className="min-w-0 text-[11px] leading-snug text-faint">{RISK_NOTE}</p>
        <div className="relative z-10 -mr-2 ml-auto flex flex-none">
          <Link href={checkHref(m.id, s.side_index)} data-testid="check-link" aria-label={`Check this bet: ${name}`}
            className="flex min-h-11 items-center px-2 text-xs font-semibold text-accent-hover hover:text-accent-soft">Check</Link>
          <WatchStar marketId={m.id} side={s.side_index} market={m} />
          <VenueIconLink m={m} />
          <AlertLink marketId={m.id} side={s.side_index} />
        </div>
      </div>
    </div>
  );
});
