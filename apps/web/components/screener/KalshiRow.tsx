// K1: one Kalshi bet's row. No hooks and no "use client": the landing renders it on the server (no extra JS for the sample cards), and the
// screener (IceHome, a client module) wraps it with the live day label and quote age. The day label is components/screener/KalshiDay.tsx.
import Link from "next/link";
import type { ReactNode } from "react";
import type { ApiRow } from "@/lib/api";
import { sideLabel } from "@/lib/card";
import { KALSHI_CREDIT_URL, kalshiFeeLine, kalshiPaysText, kalshiPct } from "@/lib/kalshiHome";
import { RiskNote } from "@/components/trade/RiskNote";
import { VenueAvailability } from "@/components/venues/VenueAvailability";

const KALSHI_URL_RE = /^https:\/\/kalshi\.com\/markets\/[^\s]+$/;   // same as lib/betFigures.ts (kept local: this row is on the landing, which must stay light)
const tight = "font-[family-name:var(--font-inter-tight),Inter,sans-serif]";


/** K1: one Kalshi bet. The payout leads (after Kalshi's fee, 1 / (ask + fee)), one chance line says where the chance comes from, the basis is one tap away
 *  ("Where this comes from"), the button goes to Kalshi, and the row credits Kalshi. No drawer: Kalshi bets have no Polymarket detail page. */
/** `sport` and `chance` are worked out by the caller (sportLabel, kalshiChanceLine), so this module stays out of the screener's taxonomy code. */
/** `href`: the bet's own detail page (/m/kalshi:<ticker>?side=N, K2); the whole card opens it, the details and buttons stay on top. The landing passes none. */
export function KalshiRowView({ r, more = 0, sport, chance, day, old, href }: { r: ApiRow; more?: number; sport: string; chance: string; day: ReactNode; old: string | null; href?: string }) {
  const feeLine = kalshiFeeLine(r.side);
  const url = KALSHI_URL_RE.test(r.market.url) ? r.market.url : null;
  return (
    <article data-testid="bet-card" data-row data-honest="1" data-kalshi="1" data-market-id={r.market.id} data-venue="kalshi"
      className="relative flex flex-col gap-2 rounded-[18px] border border-border bg-surface px-4 py-3">
      <div className="flex items-center gap-3.5">
        <span className="flex w-[74px] flex-none flex-col items-start">
          <span data-slot="pays" className={`${tight} text-[30px] font-extrabold leading-none text-accent`}>{kalshiPaysText(r.side.ask)}</span>
          <span data-slot="caption" className="mt-1 text-xs text-faint">payout</span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <h3 data-slot="title" className={`${tight} line-clamp-2 text-base font-bold leading-tight text-text`}>{href ? <Link data-testid="kalshi-open" href={href} className="after:absolute after:inset-0 after:content-['']">{r.market.question}: {r.side.outcome}</Link> : <>{r.market.question}: {r.side.outcome}</>}</h3>
          <span data-slot="chance-line" className="text-[14px] font-semibold text-text">{chance}</span>
          <span data-slot="side" className="truncate text-[13px] text-muted">{`${sideLabel(r.side)} · ${sport} · `}{day}{more > 0 ? ` · +${more} more in this event` : ""}</span>
        </span>
      </div>
      <details data-testid="kalshi-basis" className="relative z-10 text-[13px] text-muted">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-soft">Where this comes from</summary>
        <ul className="mt-1 flex flex-col gap-1">
          <li data-testid="kalshi-payout-basis">Payout: after Kalshi&apos;s fee, the way Kalshi shows it (price {kalshiPct(r.side.ask)} plus the fee).</li>
          {feeLine && <li data-testid="kalshi-fee-line">{feeLine} Some Kalshi markets charge a different fee.</li>}
          {old && <li data-testid="kalshi-age">{old}</li>}
          <li>{r.side.fair ? `Chance: what sharp sportsbooks give the same bet (${r.side.fair.books} books), after taking out their margin.` : "Chance: Kalshi's own price for this bet. No sportsbook line was matched to it."}</li>
        </ul>
      </details>
      <div className="relative z-10 flex flex-col gap-1">
        <VenueAvailability venue="kalshi" />
        {url && (
          <a data-venue="kalshi" data-testid="venue-button" href={url} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            Bet on Kalshi
          </a>
        )}
        <RiskNote />
        <p data-kalshi-credit className="text-center text-xs text-faint">Prices from <a href={KALSHI_CREDIT_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Kalshi</a></p>
      </div>
    </article>
  );
}

