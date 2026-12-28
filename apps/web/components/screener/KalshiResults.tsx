"use client";
// F3: Kalshi matches on /markets. Prices are Kalshi's own (credited); none of these is a Best bet. A market with no price says "No price yet".
// Dec 24: a row reads like Today's cards (the bet in words, its price, what it pays) and opens our own page for it. It named the game and the
// team on two lines, gave no payout, sent the tap to kalshi.com, and said a game "closes" days after it is played.
import Link from "next/link";
import { ClosesLine } from "@/components/clock";
import { KalshiLink, KalshiNum } from "@/components/kalshi/KalshiBoard";
import { useLiveKalshiRows } from "./useLiveKalshi";
import { LinkPending } from "@/components/shell/LinkPending";
import { kalshiWhen } from "@/lib/filters/kalshiList";
import type { KalshiPage, KalshiRow } from "@/lib/data/kalshi-index";
import { formatCount } from "@/lib/format";
import { KALSHI_ID_PREFIX, kalshiPays, kalshiPaysText, kalshiPct, kalshiTitle } from "@/lib/kalshiHome";

/** The bet in words: "San Antonio to beat Clippers" where the title names a game, else "Title: label". */
export const kalshiRowTitle = (r: Pick<KalshiRow, "title" | "subtitle">): string =>
  r.subtitle && r.subtitle !== r.title ? kalshiTitle(r.title, r.subtitle) : r.title;

function Row({ r }: { r: KalshiRow }) {
  const ask = r.ask_cents === null ? null : r.ask_cents / 100;
  const pays = kalshiPays(ask, r.fee_mult);
  const title = kalshiRowTitle(r);
  // a game's market closes days after the game: its start is the time that matters (as on Today's cards)
  const { at: when, start } = kalshiWhen(r);
  return (
    <li className="relative flex items-start justify-between gap-4 border-t border-border px-4 py-3 first:border-t-0 hover:bg-raised" data-testid="kalshi-row">
      <div className="min-w-0">
        {r.has_page
          ? <Link data-testid="kalshi-row-open" href={`/m/${encodeURIComponent(KALSHI_ID_PREFIX + r.ticker)}${pays ? "?side=0" : ""}`} prefetch={false}
              className="break-words font-medium text-text after:absolute after:inset-0 after:content-['']">{title}<LinkPending /></Link>
          : <KalshiLink href={r.url} className="font-medium text-text">{title}</KalshiLink>}
        <span className="mt-1 block text-xs text-muted">{when !== null && <><ClosesLine at={when} cap start={start} /> · </>}{formatCount(r.volume)} traded</span>
      </div>
      <span className="flex flex-none flex-col items-end gap-0.5">
        <KalshiNum>{r.price_cents === null ? <span className="text-muted" data-testid="kalshi-no-price">No price yet</span> : <span className="font-semibold">{kalshiPct(r.price_cents / 100)}</span>}</KalshiNum>
        {/* Dec 27: with nobody selling, the last trade stood there like a price you can get */}
        {ask === null && r.price_cents !== null && <span data-testid="kalshi-row-last" className="whitespace-nowrap text-xs text-muted">last price, none for sale</span>}
        {ask !== null && pays !== null && <span data-testid="kalshi-row-pays" className="whitespace-nowrap text-xs text-soft">pays <span className="font-semibold text-accent">{kalshiPaysText(ask, r.fee_mult)}</span></span>}
      </span>
    </li>
  );
}

/** `also`: the short "Also on Kalshi" strip under Polymarket results (top 5), else the full Kalshi list. `searched`: words were typed, and then the
 *  bets come by what the words meant (the team's next game, the nearest price), not by how much was traded, as the line went on saying (Dec 28). */
export function KalshiResults({ page, also = false, searched = false }: { page: KalshiPage; also?: boolean; searched?: boolean }) {
  const rows = useLiveKalshiRows(page.rows);
  if (also && page.total === 0) return null;
  return (
    // a wide screen: the price stays near the bet it belongs to (it was a screen away on a Mac)
    <section aria-labelledby="kalshi-res-h" className="flex w-full max-w-3xl flex-col gap-2" data-testid="kalshi-results">
      {/* alone, the page's own line already counts them */}
      <h2 id="kalshi-res-h" className={also ? "font-heading text-base font-semibold" : "sr-only"}>
        {also ? `Also on Kalshi (${formatCount(page.total)})` : "Kalshi bets"}
      </h2>
      <p className="text-xs text-muted">Kalshi&apos;s own prices, {searched ? "closest matches" : "most traded"} first. Tap a bet to see more about it.</p>
      <ul className="overflow-hidden rounded-card border border-border bg-surface">{rows.map((r) => <Row key={r.ticker} r={r} />)}</ul>
    </section>
  );
}
