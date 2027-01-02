// K2: "Why this bet?" for a Kalshi bet (the /m/kalshi:<ticker> page). Server component: every number is Kalshi's own quote, read on the server.
import { LinkPending } from "@/components/shell/LinkPending";
import Link from "next/link";
import { KALSHI_CREDIT_URL, kalshiAbout, kalshiPct, kalshiSideText, kalshiStakePays, kalshiThinLine, kalshiTitle } from "@/lib/kalshiHome";
import { kalshiDetailFigures, kalshiGapLine } from "@/lib/kalshiChance";
import { KALSHI_URL_RE } from "@/lib/betFigures";
import { gameTime, timeIsStart } from "@/lib/format";
import { sideLabel, STAKE } from "@/lib/card";
import { AddToCombo } from "@/components/combo/AddToCombo";
import { LogBetButton } from "@/components/journal/LogBetButton";
import { WatchStar } from "@/components/watch/WatchStar";
import { RiskNote } from "@/components/trade/RiskNote";
import { ShareLink } from "@/components/share/ShareLink";
import { WhileLeft } from "@/components/clock";
import { Breadcrumbs } from "@/components/shell/Breadcrumbs";
import type { Market } from "@/lib/types";

/** The whole bet page: the breadcrumb and the bet. The list draws the same thing from its own row the moment a bet is tapped (IceHome, LinkPending),
 *  so nothing moves when the page itself arrives with Kalshi's live price. */
export function KalshiBetView({ m, sideIndex, nowS, openS, zone }: { m: Market; sideIndex: 0 | 1; nowS: number; openS?: number; zone?: string }) {
  return (
    <div className="mx-auto w-full max-w-[720px]">
      <Breadcrumbs className="mb-3" items={[{ label: "Today", href: "/" }, { label: kalshiAbout(m.question, m.sides[0]?.outcome ?? "") }]} />
      <KalshiDetail m={m} sideIndex={sideIndex} nowS={nowS} openS={openS} zone={zone} />
    </div>
  );
}

export function KalshiDetail({ m, sideIndex, nowS, openS, zone }: { m: Market; sideIndex: 0 | 1; nowS: number; openS?: number; zone?: string }) {
  const s = m.sides[sideIndex]!;
  const f = kalshiDetailFigures(m, s, nowS);
  const started = m.starts_at != null && m.starts_at <= nowS;   // in play: the page says so and has no bet button
  // Dec 24: a bet without a start time (weather, prices) kept its button and "pays" line after it closed
  // `openS`: seconds until it starts or closes, by the server's clock (the list's preview, a bet that is open, passes none)
  const over = started || (openS !== undefined && openS <= 0);
  const url = !over && f.priced && KALSHI_URL_RE.test(m.url) ? m.url : null;   // no price on this side: nothing to bet at
  const thin = f.priced && !over ? kalshiThinLine(s, STAKE) : null;
  const gap = f.priced && !over ? kalshiGapLine(m, s) : null;   // the price is the sellers' alone: not called a chance
  const chip = (i: 0 | 1) => `inline-flex min-h-11 max-w-max grow basis-0 items-center rounded-full border px-4 text-sm font-semibold ${i === sideIndex ? "border-accent bg-accent text-on-accent" : "border-border text-soft"}`;
  const quiet = "flex min-h-11 flex-1 items-center justify-center rounded-input text-[13px] font-medium text-accent-hover underline-offset-4 hover:underline";
  return (
    <article data-testid="kalshi-detail" data-market-id={m.id} data-venue="kalshi" className="flex flex-col gap-4 rounded-[18px] border border-border bg-surface p-5">
      <header className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
        <h1 data-slot="title" className="text-xl font-bold leading-tight text-text">{kalshiTitle(m.question, s.outcome)}</h1>
        <p className="text-sm text-muted">{kalshiSideText(m.question, s.outcome) === s.outcome ? `${sideLabel(s)} · ` : ""}{started || (over && timeIsStart(m)) ? "Started" : over ? "Closed" : timeIsStart(m) ? "Starts" : "Closes"} {gameTime(started ? m.starts_at! : m.closes_at, nowS * 1000, zone, true)}</p>
        </div>
        {!over && <span className="-mr-3 -mt-2 flex-none"><WatchStar key={s.side_index} marketId={m.id} side={s.side_index} market={m} /></span>}
      </header>
      {/* basis-0: side by side while their longest words fit, under each other with much larger letters (the iPhone's 200% pushed "72%" off the screen) */}
      <nav aria-label="Side" className="flex flex-wrap gap-2">
        {m.sides.map((x) => (
          <Link key={x.side_index} href={`/m/${encodeURIComponent(m.id)}?side=${x.side_index}`} replace scroll={false} aria-current={x.side_index === sideIndex ? "true" : undefined}
            className={chip(x.side_index as 0 | 1)}>{kalshiSideText(m.question, x.outcome)}</Link>
        ))}
      </nav>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="flex flex-col"><span data-slot="pays" className="text-[34px] font-extrabold leading-none text-accent">{f.pays}</span><span className="mt-1 text-xs text-faint">payout</span></div>
        <div className="flex grow basis-0 flex-col"><span data-slot="price" className="text-[34px] font-extrabold leading-none text-text">{f.price}</span><span data-slot="price-label" className="mt-1 text-xs text-faint">{f.priced && !f.sharp && !gap ? "chance (Kalshi price)" : "Kalshi price"}</span></div>
      </div>
      {/* the card that opened this page says "82% chance" and "$10 → $12.04": the same words and line here (Dec 23) */}
      {/* Dec 30: a side with no price showed two dashes and no button, and never said why */}
      {!f.priced && !over && <p data-testid="kalshi-no-price" className="rounded-xl border border-border px-3 py-2 text-sm text-text">{f.chance}</p>}
      {f.priced && !over && <p data-slot="stake" className="text-[15px] font-semibold tabular-nums text-text">${STAKE} → {kalshiStakePays(s.ask, STAKE, m.fee_mult)}</p>}
      {gap && <p data-testid="kalshi-gap" className="rounded-xl border border-border px-3 py-2 text-sm text-text">{gap}</p>}
      {thin && <p data-testid="kalshi-thin" className="text-sm text-soft">{thin}</p>}
      {started && <p data-testid="kalshi-started" className="rounded-xl border border-border px-3 py-2 text-sm text-text">This game has started. Kismet lists bets before the game only.</p>}
      {over && !started && <p data-testid="kalshi-closed" className="rounded-xl border border-border px-3 py-2 text-sm text-text">This bet has closed.</p>}
      {/* with no sportsbook chance the line would only repeat the "Kalshi price" figure above it (iPhone walkthrough, Dec 12) */}
      {s.fair && f.priced && <p data-slot="chance-line" className="text-[15px] font-semibold text-text">{f.chance}</p>}
      {f.fee && <p data-testid="kalshi-fee-line" className="text-sm text-muted">{f.fee}</p>}
      <details data-testid="kalshi-basis" className="text-[13px] text-muted">
        {/* The price's age stands in this row, which is always there. On a line of its own it pushed "Bet on Kalshi" down when someone came back to the
            page, and up again a second later when the new price was in: a tap in between hit something else (Jan 1) */}
        <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-x-3">
          <span className="text-soft">Why this bet?</span>
          {!over && f.age && <span data-testid="kalshi-age">{f.age}</span>}
        </summary>
        <ul className="mt-1 flex flex-col gap-1">
          {f.priced ? <>
          <li data-testid="kalshi-payout-basis">Price: Kalshi&apos;s own buy price for this side, read from Kalshi{s.xvenue?.at ? ` at ${gameTime(s.xvenue.at, nowS * 1000, zone, true)}` : ""}. {m.fee_mult === 0 ? <>Payout: that price, with no fee from Kalshi.</> : <>Payout: after Kalshi&apos;s fee, the way Kalshi shows it (price {kalshiPct(s.ask)} plus the fee).</>}</li>
          <li>{s.fair ? `Chance: what sharp sportsbooks give the same bet (${s.fair.books} ${s.fair.books === 1 ? "book" : "books"}), after taking out their margin.` : gap ? "Chance: not shown. Buyers and sellers on Kalshi are too far apart, and no sportsbook line was matched to it." : "Chance: Kalshi's own price for this bet. No sportsbook line was matched to it."}</li>
          </> : <li>{over ? "Kalshi has no price on this side any more." : f.chance}</li>}
          <li>Based on past results. A price can move before you place the bet; Kalshi shows the final one.</li>
        </ul>
      </details>
      <div className="flex flex-col gap-1">
        {/* a page left open past the start or close loses its button too, without a reload */}
        {url && (<WhileLeft s={openS}>
          <a data-venue="kalshi" data-testid="venue-button" href={url} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            Bet on Kalshi
          </a>
        </WhileLeft>)}
        <RiskNote />
        {url && <WhileLeft s={openS}><LogBetButton key={s.side_index} target={{ id: m.id, question: m.question, category: m.category, niche: m.niche, side_index: s.side_index, outcome: s.outcome, win_prob: s.fair?.prob ?? null, fee_mult: m.fee_mult }} price={s.ask} className="w-full" /></WhileLeft>}
        {/* Dec 24: the page of the main venue's bets had no way into a parlay and nothing to send a friend */}
        <div className="flex flex-wrap gap-x-3">
          {/* Dec 30: with the parlay builder it opened the checker, an empty parlay, instead of adding to the one being built */}
          {url && <WhileLeft s={openS}><AddToCombo m={m} s={s} className={quiet}
            otherwise={<Link href={`/check/combo?m=${encodeURIComponent(m.id)}&side=${s.side_index}`} data-testid="add-combo-checker" className={quiet}>Add to parlay<LinkPending late /></Link>} /></WhileLeft>}
          {url && <WhileLeft s={openS}><Link href={`/alerts?market=${encodeURIComponent(m.id)}&side=${s.side_index}`} data-testid="kalshi-alert" className={quiet}>Alert me<LinkPending late /></Link></WhileLeft>}
          <ShareLink path={`/m/${encodeURIComponent(m.id)}?side=${s.side_index}`} bet={kalshiTitle(m.question, s.outcome)} className={quiet} />
        </div>
        <span data-kalshi-credit className="text-center text-xs text-faint">Prices from <a href={KALSHI_CREDIT_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Kalshi</a></span>
      </div>
    </article>
  );
}
