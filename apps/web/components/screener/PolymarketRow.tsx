"use client";

// Step 7 of the "extremely user friendly" overhaul: a Polymarket bet in the screener, in the same simple card as the Kalshi one
// (components/screener/KalshiRow.tsx). Same shape, same data-slots:
//   face:  plain title / "66% chance · pays 1.48x" / "$10 → $14.80" + [Bet on Polymarket US] / "Soccer · Sat · Polymarket · Why this bet?" / risk note
//   "Why this bet?" (collapsed): where the chance comes from, the payout and fee, how many past bets the estimate stands on, price age, your state.
// Every figure is the one the old row and the detail already print (betQuote / rowFigures): no new math. The summary holds no link
// (axe nested-interactive); the credit link sits beside it. The title opens the bet's detail (the drawer), as before.
import type { ReactNode } from "react";
import { Ago } from "@/components/clock";
import { VenueAvailability } from "@/components/venues/VenueAvailability";
import { primaryVenue, venueKeyOf } from "@/components/trade/VenueButton";
import { RISK_NOTE } from "@/components/trade/RiskNote";
import { drawerHref } from "@/components/market/drawer";
import { basisWords, pastBets } from "@/components/market/labels";
import { useBacktest } from "@/components/market/TierNote";
import type { ApiRow } from "@/lib/api";
import { betQuote } from "@/lib/betFigures";
import { INTL_ONLY, NOT_FOR_US, STAKE, cardVenue, dollars, intlNote, plainTitle, usOtherSide } from "@/lib/card";
import { chanceOf, shownChance, wholePct } from "@/lib/ice-home";
import { costPct, pct } from "@/lib/format";
import { funnel } from "@/lib/telemetry";
import { venueOf } from "@/lib/trade/venue";

export const POLYMARKET_CREDIT_URL = "https://polymarket.com";

/** The live record line, for a bet that is a validated pick only (it reads the shared backtest/ledger fetch). Counts only: a return figure is a claim. */
function PickRecord() {
  const bt = useBacktest();
  const n = bt?.proof?.settled ?? 0;
  return <li data-testid="poly-record">{!bt ? "Live record: loading…" : n > 0 ? `Live record: ${n >= 1000 ? "over a thousand" : n} settled picks so far. A past result is not a promise.` : "Live record: no settled picks yet."}</li>;
}

/** `sport` and `day` come from the caller (sportLabel, the live day label), as on the Kalshi row. `open` opens the bet's detail (the drawer).
 *  `pick`: the bet passes the one pick rule and the response validates picks, so the chance is our own estimate; else it is the sharp-sportsbook or market chance. */
export function PolymarketRowView({ r, more = 0, sport, day, pick = false, venueLine = null, onOpen }: {
  r: ApiRow; more?: number; sport: string; day: ReactNode; pick?: boolean; venueLine?: string | null; onOpen?: (id: string, side: 0 | 1) => void;
}) {
  const { market: m, side: s } = r;
  const v = cardVenue(m, s);
  const q = betQuote(m, s);
  const c = chanceOf(m, s);
  const chance = pick ? shownChance(s) : c.p;
  const btn = primaryVenue(m);
  const intl = venueOf(m);
  const title = plainTitle(m, s);
  const back = q.pays !== null ? dollars(q.pays * STAKE) : null;
  const href = drawerHref(m.id, s.side_index);
  return (
    <article data-testid="bet-card" data-row data-honest={pick ? undefined : "1"} data-polymarket="1" data-market-id={m.id} data-venue={v.kind} data-tier={m.tier ?? undefined}
      data-chance-basis={pick ? "estimate" : c.basis}
      className="relative flex w-full min-w-0 flex-col gap-1.5 rounded-[18px] border border-border bg-surface px-4 pb-2 pt-3.5">
      <h3 data-slot="title" className="line-clamp-2 break-words text-[17px] font-semibold leading-snug text-text">
        <a href={href} title={m.question}
          onClick={onOpen ? (e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); onOpen(m.id, s.side_index); } : undefined}
          className="after:absolute after:inset-0 after:rounded-[18px] after:content-['']">{title}</a>
      </h3>
      <p data-slot="chance-line" className="text-[15px] text-soft">
        <span className="font-semibold text-text"><span data-slot="chance">{wholePct(chance)}</span> chance</span>
        {q.paysText && <> · pays <span data-slot="pays" className="font-bold text-accent">{q.paysText}</span></>}
      </p>
      {venueLine && <p data-slot="venue-line" data-testid="venue-line" className="text-[13px] font-medium text-accent-soft">{venueLine}</p>}{/* a bet matched on Kalshi: which venue pays more (M3), as on the old row */}
      <div className="relative z-10 mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        {back
          ? <span data-slot="stake" className="text-[15px] font-semibold tabular-nums text-text">${STAKE} → {back}</span>
          : <span data-slot="stake" className="text-[15px] text-muted">No Polymarket US price right now</span>}
        {btn
          ? (
            <a data-venue={btn.key} data-testid="venue-button" href={btn.href} target="_blank" rel="noopener noreferrer"
              onClick={(e) => { e.stopPropagation(); funnel("first_bet_click"); }}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              Bet on {btn.name}
            </a>
          )
          : v.kind === "intl-only" && <span data-testid="intl-only" className="text-xs text-muted">{INTL_ONLY}</span>}
      </div>
      <div data-slot="side" className="relative z-10 flex flex-wrap items-center gap-x-3 text-xs text-muted">
        <span>{sport} · {day}</span>
        <span data-polymarket-credit><a href={POLYMARKET_CREDIT_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 min-w-11 items-center justify-center underline underline-offset-2">Polymarket</a></span>
        <details data-testid="polymarket-basis" className="text-[13px] text-muted [&[open]]:basis-full">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-xs font-medium text-accent [&::-webkit-details-marker]:hidden">
            Why this bet?
          </summary>
          <ul className="mb-1 flex flex-col gap-1.5 pb-1">
            <li data-testid="poly-chance-basis">
              {pick ? `Chance: our own estimate, from how often similar past bets won (${pastBets(s.model_neff)} in ${basisWords(m, s)}).`
                : c.basis === "sharp" ? "Chance: what sharp sportsbooks give the same bet, after taking out their margin."
                : "Chance: the market's own price for this bet, after fees. No sportsbook line was matched to it."}
            </li>
            {q.paysText === null
              ? <li data-testid="poly-payout-basis">No Polymarket US price right now.</li>
              : <li data-testid="poly-payout-basis">Payout: after Polymarket&apos;s fee (price {pct(q.ask)} plus a {costPct(q.fee, q.ask)} fee), at today&apos;s price.</li>}
            {pick && <PickRecord />}
            {r.price_at !== undefined && <li data-testid="poly-age">Price read <Ago at={r.price_at} />.</li>}
            {more > 0 && <li>+{more} more in this game</li>}
            {usOtherSide(m, s) && <li>{intlNote(m, s)}</li>}
            {v.kind === "intl-only" && !btn && (
              <li data-testid="why-intl">
                {INTL_ONLY}. <span className="font-medium text-warning">{NOT_FOR_US}.</span>{" "}
                <a href={intl.href} target="_blank" rel="noopener noreferrer" data-venue="polymarket-intl" className="inline-flex min-h-11 items-center underline underline-offset-4">Open on international Polymarket</a>
              </li>
            )}
            {btn && <li><VenueAvailability venue={venueKeyOf(btn.key)} className="!text-left" /></li>}
            <li>Prices from Polymarket.</li>
          </ul>
        </details>
      </div>
      <p data-testid="risk-note" className="-mt-1 pb-1 text-xs text-muted">{RISK_NOTE}</p>
    </article>
  );
}
