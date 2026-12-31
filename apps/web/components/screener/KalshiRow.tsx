// K1 / simple card (owner, Dec 7): THE bet card. One shape everywhere a Kalshi bet is listed (landing, /about, the home lists).
// No hooks and no "use client": the landing renders it on the server (no extra JS for the sample cards), and the screener (IceHome, a client
// module) wraps it with the live day label and quote age. The day label is components/screener/KalshiDay.tsx.
//   face:  plain title / "66% chance · pays 1.48x" / "$10 → $14.80" + [Bet on Kalshi] / "Soccer · Sat · Kalshi · Why this bet?" / risk note
//   "Why this bet?" (collapsed): where the chance comes from, the payout and Kalshi fee, the quote's age, your state, "+N more in this event".
import Link from "next/link";
import type { ReactNode } from "react";
import type { ApiRow } from "@/lib/api";
import { KALSHI_CREDIT_URL, kalshiChancePct, kalshiFeeLine, kalshiPaysText, kalshiPct, kalshiStakePays, kalshiTitle } from "@/lib/kalshiHome";
import { RISK_NOTE } from "@/components/trade/RiskNote";
import { VenueAvailability } from "@/components/venues/VenueAvailability";
import { WhileOpen } from "@/components/clock";

const KALSHI_URL_RE = /^https:\/\/kalshi\.com\/markets\/[^\s]+$/;   // same as lib/betFigures.ts (kept local: this row is on the landing, which must stay light)
const STAKE = 10;

/** `sport` is worked out by the caller (sportLabel), so this module stays out of the screener's taxonomy code.
 *  `href`: the bet's own detail page (/m/kalshi:<ticker>?side=N, K2); the title opens it, the details and button stay on top. The landing passes none. */
/** `action` and `star`: what the signed-in list adds under the card ("I placed this") and beside the title (save to My list); the landing passes
 *  neither, so their code stays off that page. */
/** `pending`: shown inside the title link while the bet page loads (LinkPending; the landing passes none). */
/** `hideWhenClosed`: the button goes once the card's own clock passes the close (the landing, a cached page that can outlive a bet). Live lists
 *  leave it off: the server lists only open bets, on the data's own clock.
 *  `over`: the game started (or the bet closed) while the card was on screen: no button, as on the bet's own page. */
export function KalshiRowView({ r, more = 0, sport, day, old, href, hideWhenClosed = false, over = false, action, star, pending }: { r: ApiRow; more?: number; sport: string; day: ReactNode; old: string | null; href?: string; hideWhenClosed?: boolean; over?: boolean; pending?: ReactNode; action?: ReactNode; star?: ReactNode }) {
  const { market: m, side: s } = r;
  const feeLine = kalshiFeeLine(s);
  const url = KALSHI_URL_RE.test(m.url) ? m.url : null;
  const title = kalshiTitle(m.question, s.outcome);
  return (
    <article data-testid="bet-card" data-row data-honest="1" data-kalshi="1" data-market-id={m.id} data-venue="kalshi"
      className="relative flex w-full min-w-0 flex-col gap-1.5 rounded-[18px] border border-border bg-surface px-4 pb-2 pt-3.5">
      <div className="flex items-start justify-between gap-2">
      <h3 data-slot="title" className="line-clamp-5 min-w-0 break-words text-[17px] font-semibold leading-snug text-text">
        {href ? <Link data-testid="kalshi-open" href={href} title={`${m.question}: ${s.outcome}`} className="after:absolute after:inset-0 after:rounded-[18px] after:content-['']">{title}{pending}</Link> : title}
      </h3>
      {star && <span className="relative z-10 -mr-3 -mt-2.5 flex-none">{star}</span>}
      </div>
      {/* Dec 24: both lines beside the button (they were a row each). The button never drops below them (at 390 px that made the card taller):
          on a small phone the words wrap instead. Only with much larger letters (the iPhone's 200%), where it covered the payout, does it go under them:
          basis-0 with no min-w-0 means the words ask for no more than their longest word. Only the button is above the title's link, so a tap on the figures still opens the bet. */}
      <div data-slot="chance-row" className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
      <div className="flex grow basis-0 flex-col gap-0.5">
      <p data-slot="chance-line" className="text-[15px] text-soft">
        <span className="font-semibold text-text"><span data-slot="chance">{kalshiChancePct(s)}</span> chance</span> · <span className="whitespace-nowrap">pays <span data-slot="pays" className="font-bold text-accent">{kalshiPaysText(s.ask, m.fee_mult)}</span></span>
      </p>
        <span data-slot="stake" className="text-[15px] font-semibold tabular-nums text-text">${STAKE} → {kalshiStakePays(s.ask, STAKE, m.fee_mult)}</span>
      </div>
        {url && !over && (<WhileOpen at={hideWhenClosed ? m.closes_at : null}>
          <a data-venue="kalshi" data-testid="venue-button" href={url} target="_blank" rel="noopener noreferrer"
            className="relative z-10 inline-flex min-h-11 flex-none items-center justify-center whitespace-nowrap rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            Bet on Kalshi
          </a>
        </WhileOpen>)}
      </div>
      {/* One line: "sport · day", Kalshi credit, then "Why this bet?". The link stays outside <summary> (no link inside a
          toggle, axe nested-interactive); opening the details wraps it onto its own full-width line. No dot between the items: a wrapped line never ends in a dangling one. */}
      <div data-slot="side" className="relative z-10 flex flex-wrap items-center gap-x-3 text-xs text-muted">
        <span>{sport} · {day}</span>
        <span data-kalshi-credit><a href={KALSHI_CREDIT_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 min-w-11 items-center justify-center underline underline-offset-2">Kalshi</a></span>
      <details data-testid="kalshi-basis" className="text-[13px] text-muted [&[open]]:basis-full">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-xs font-medium text-accent [&::-webkit-details-marker]:hidden">
          Why this bet?
        </summary>
        <ul className="mb-1 flex flex-col gap-1.5 pb-1">
          <li>{s.fair ? `Chance: what sharp sportsbooks give the same bet (${s.fair.books} ${s.fair.books === 1 ? "book" : "books"}), after taking out their margin.` : `Chance: Kalshi's own price for this bet (${kalshiPct(s.ask)}). No sportsbook line was matched to it.`}</li>
          <li data-testid="kalshi-payout-basis">{m.fee_mult === 0 ? <>Payout: Kalshi&apos;s price ({kalshiPct(s.ask)}), with no fee.</> : <>Payout: after Kalshi&apos;s fee, the way Kalshi shows it (price {kalshiPct(s.ask)} plus the fee).</>}</li>
          {feeLine && <li data-testid="kalshi-fee-line">{feeLine}</li>}
          {old && <li data-testid="kalshi-age">{old}</li>}
          {more > 0 && <li>+{more} more in this event</li>}
          <li><VenueAvailability venue="kalshi" className="!text-left" /></li>
          <li>Prices from Kalshi.</li>
        </ul>
      </details>
      </div>
      {/* one line for the note and "I placed this" (Dec 24): the button's own full-width row made two cards fill a phone's screen.
          The two are 10 px too wide for an iPhone's card (Dec 30), so there the note takes two lines beside the button instead of the button a row of its own. */}
      <div className={`flex flex-wrap items-center justify-between gap-x-3 ${action ? "-mt-1.5 pb-1.5" : "-mt-1 pb-1"}`}>
        <p data-testid="risk-note" className="min-w-0 grow basis-[7.5rem] text-balance text-xs text-muted">{RISK_NOTE}</p>
        {action}
      </div>
    </article>
  );
}
