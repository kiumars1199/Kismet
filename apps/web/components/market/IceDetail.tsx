"use client";

// UI v2 bet detail (docs/design/ui-v2 A-Detail): the top of the drawer and /m/[id]. Chance and payout as the hero, the
// us-vs-price bar with its one sentence, Price today, Why, the "Picks rated like this" record, and "How to place it" (3 steps,
// with the highest price where the edge still holds). Every number comes from the data contract (lib/ice-home.ts, betQuote,
// the live ledger); the pro sections stay under "More numbers" in MarketDetail.
import Link from "next/link";
import { useEffect, useState } from "react";
import { bestPay, betQuote, edgeAbove0 } from "@/lib/betFigures";
import { Ago, useNow } from "@/components/clock";
import { primaryVenue } from "@/components/trade/VenueButton";
import { CHANCE_BASIS_LABEL, chanceLineText, chanceOf, shownChance, wholePct } from "@/lib/chance-line";
import { HowToBet } from "@/components/check/HowToBet";
import { kalshiPct } from "@/lib/kalshiHome";
import { useMeta } from "@/components/screener/useScreener";
import { venueLinks } from "@/lib/venues/guides";
import { loadHistory } from "@/lib/history/load";
import type { HistoryPoint } from "@/lib/history/points";
import type { Market, Side } from "@/lib/types";

const tight = "font-[family-name:var(--font-inter-tight),Inter,sans-serif]";
const ok = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);

/** The highest price (0–1) at which the edge still holds: our chance minus the venue's own fee per share (the US fee on a US
 *  bet), rounded down to a whole percent. */
export const maxPrice = (s: Pick<Side, "win_prob">, fee: number | null | undefined) => Math.floor((shownChance(s) - (ok(fee) ? fee : 0)) * 100) / 100;

/** "a 70%", "an 85%", "an 8%", "an 11%", "an 18%": the article a percentage is read with. */
export const aPct = (p: string) => {
  const n = parseInt(p.replace(/[^\d]/g, ""), 10);
  return `${n === 8 || n === 11 || n === 18 || (n >= 80 && n < 90) ? "an" : "a"} ${p}`;
};

/** The one sentence under the bar, in the mockup's words. */
export function gapSentence(s: Pick<Side, "win_prob" | "edge" | "ranges">, price: number | null): string {
  if (price === null) return "We can't price this bet right now.";
  const p = wholePct(price), w = wholePct(shownChance(s));
  return edgeAbove0(s)
    ? `The price treats this as ${aPct(p)} shot. We give it ${w}. That is the gap.`
    : `The price treats this as ${aPct(p)} shot. We give it ${w}. That is not enough to cover the fee, so we don't call it a bet.`;
}

/** The one sentence under the bar for a bet that isn't a pick: where the chance comes from, and that we don't rate it. */
export function nonPickSentence(c: { p: number; basis: "sharp" | "market" }, price: number | null): string {
  const w = wholePct(c.p);
  if (c.basis === "sharp") return `Sharp sportsbooks give this bet a ${w} chance${price === null ? "" : `; the market price is ${wholePct(price)}`}. We don't rate bets, so this is not a recommendation.`;
  return `The market price puts this at ${w} after fees. That is the price's own chance, not our estimate, and we don't rate bets.`;
}

export function IceHero({ m, s, nonPick = false }: { m: Market; s: Side; nonPick?: boolean }) {
  const q = betQuote(m, s);
  // M2b: a bet that isn't a pick shows the chance it is listed with (sharp sportsbooks, else the market's own), one plain line, never our estimate
  const c = nonPick ? chanceOf(m, s) : null;
  const chance = c ? c.p : shownChance(s);
  const price = q.ask;
  return (
    <section aria-label="Chance and payout" data-testid="ice-hero" className="flex flex-col gap-4 rounded-[22px] border border-border bg-surface p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] text-muted">Chance to win</p>
          <p data-testid="hero-chance" className={`${tight} text-[clamp(30px,12.3vw,48px)] font-extrabold leading-none tracking-[-0.02em] text-accent`}>{wholePct(chance)}</p>
          {c && <p data-testid="chance-line" className="mt-1 text-[13px] font-semibold text-text">{chanceLineText(c)}</p>}
        </div>
        <div className="ml-auto text-right">
          <p className="text-[13px] text-muted">Payout</p>
          <p data-testid="hero-pays" className={`${tight} text-[clamp(30px,12.3vw,48px)] font-extrabold leading-none tracking-[-0.02em] text-text`}>{q.paysText ?? "—"}</p>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <div className="relative h-2.5 rounded-full bg-track" role="img" aria-label={`${c ? CHANCE_BASIS_LABEL[c.basis] : "Kismet"} ${wholePct(chance)}, price ${wholePct(price)}`}>
          <span className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${Math.round(chance * 100)}%` }} />
          {price !== null && <span className="absolute -inset-y-1 w-0.5 rounded bg-text" style={{ left: `${Math.round(price * 100)}%` }} />}
        </div>
        <div className="flex justify-between text-[13px]">
          <span className="font-semibold text-accent">{c ? "Chance" : "Kismet"} {wholePct(chance)}</span>
          <span className="text-muted">Price {wholePct(price)}{c?.basis === "market" && wholePct(price) !== wholePct(chance) ? " before fees" : ""}</span>
        </div>
      </div>
      <p data-testid="gap-sentence" className="text-[15px] leading-snug text-text">{c ? nonPickSentence(c, price) : gapSentence(s, price)}</p>
    </section>
  );
}

/** "Price today": a small line of this side's price over the last day (all of it when the history is shorter), from the
 *  market's own Polymarket history (GET /api/markets/<id>/history). The full chart is under "More numbers". */
export function PriceToday({ m, s, nonPick = false }: { m: Market; s: Side; nonPick?: boolean }) {
  const [pts, setPts] = useState<HistoryPoint[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    loadHistory(m.id).then((b) => { if (live) setPts(b.points ?? []); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [m.id, retry]);
  // the history is the best side's price; the other side of a two-way market is 1 − that
  const flip = s.side_index !== m.best.side_index;
  const all = (pts ?? []).map((p) => ({ t: p.t, p: flip ? 1 - p.p : p.p }));
  const day = all.length ? all.filter((p) => p.t >= all.at(-1)!.t - 86_400) : [];
  const line = day.length >= 2 ? day : all;
  const has = line.length >= 2;
  const a = has ? line[0]!.p : null, b = has ? line.at(-1)!.p : null;
  const move = a !== null && b !== null ? Math.round(b * 100) - Math.round(a * 100) : 0;
  const W = 340, H = 56;
  const t0 = has ? line[0]!.t : 0, t1 = has ? line.at(-1)!.t : 1;
  const lo = has ? Math.min(...line.map((p) => p.p)) : 0, hi = has ? Math.max(...line.map((p) => p.p)) : 1;
  const y = (p: number) => (hi - lo < 0.005 ? H / 2 : H - 4 - ((p - lo) / (hi - lo)) * (H - 8));
  const x = (t: number) => (t1 === t0 ? 0 : ((t - t0) / (t1 - t0)) * (W - 6));
  const d = has ? line.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.p).toFixed(1)}`).join(" ") : "";
  return (
    <section aria-labelledby="today-h" data-testid="price-today" className="flex min-h-[140px] flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <h2 id="today-h" className={`${tight} text-lg font-bold`}>Price today</h2>
        {has && <span data-testid="price-today-move" className="text-[13px] text-muted">{wholePct(a)} → {wholePct(b)}</span>}
      </div>
      {failed   // it said "No price history for this bet yet": nobody knew (Dec 25)
        ? <p role="alert" className="flex h-14 items-center gap-1.5 text-[13px] text-muted">Couldn&apos;t load the price history. <button type="button" onClick={() => { setPts(null); setRetry((n) => n + 1); }} className="min-h-11 font-semibold text-accent-hover underline">Try again</button></p>
        : pts === null
        ? <div aria-busy="true" className="h-14 animate-pulse rounded-[10px] bg-raised" />
        : has
          ? <svg viewBox={`0 0 ${W} ${H}`} className="h-14 w-full" role="img" aria-label={`Price of ${s.outcome}: ${wholePct(a)} to ${wholePct(b)}`}>
              <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              <circle cx={x(t1)} cy={y(b!)} r="3.5" fill="var(--accent)" />
            </svg>
          : <p className="flex h-14 items-center text-[13px] text-muted">No price history for this bet yet.</p>}
      <p className="text-[13px] text-muted">
        {/* a non-pick has no edge to shrink or grow: the move only (Gate 2) */}
        {!has ? "Prices from Polymarket." : move > 0 ? (nonPick ? "Price is rising." : "Price is rising. The gap to our chance shrinks if it keeps climbing.") : move < 0 ? (nonPick ? "Price is falling." : "Price is falling. The gap to our chance grows while it does, unless something changed.") : "Price is steady."}
      </p>
    </section>
  );
}

const TOO_FEW = "Too few settled picks yet to say how often they win";
/** "Picks rated like this won N of 100": from the live ledger only (every settled best bet), once there are enough settled bets to
 *  say; otherwise it says there aren't yet. Never a backtest figure, never a return. */
export function RatedCard() {
  const meta = useMeta();
  const r = meta?.results;
  const enough = !!r && r.graded >= 50;
  const n = enough ? Math.round((r!.wins / r!.graded) * 100) : null;
  return (
    <Link href="/results" data-testid="rated-card" className="flex min-h-[64px] items-center gap-3 rounded-[18px] border border-border bg-surface p-4 hover:bg-raised">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none text-accent"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /></svg>
      <span className="flex min-w-0 flex-1 flex-col">
        {/* the longest line holds the card's height from the first paint, or everything below jumps when the record arrives (Dec 22) */}
        <span data-testid="rated-line" className="grid text-[15px] font-semibold text-text [&>*]:col-start-1 [&>*]:row-start-1 [&>*]:self-center">
          <span aria-hidden="true" className="invisible">{TOO_FEW}</span>
          {meta !== null && <span>{n !== null ? `Picks rated like this won ${n} of 100` : TOO_FEW}</span>}
        </span>
        <span className="text-[13px] text-muted">See our full track record</span>
      </span>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="flex-none text-faint"><path d="M9 6l6 6-6 6" /></svg>
    </Link>
  );
}

/** "How to place it": three plain steps; step 3 is the highest price where the edge holds (our chance minus the venue's fee). */
export function HowToPlace({ m, s, nonPick = false }: { m: Market; s: Side; nonPick?: boolean }) {
  const v = primaryVenue(m);
  const max = maxPrice(s, betQuote(m, s).fee);
  const holds = !nonPick && edgeAbove0(s) && max > 0;
  const steps = [
    v ? `Tap the button below to open it in ${v.name}.` : "This bet isn't on Polymarket US. Use the link under the button to see it on Polymarket.",
    `Choose ${s.outcome}.`,
    holds ? `Our chance stays above the price up to ${wholePct(max)}. Check the price before you place it: it can move.` : nonPick ? "Check the price on the site before you buy: it can move." : "At today's price our chance is not above the price. Check it on the site: it can move.",
  ];
  return (
    <section aria-labelledby="how-h" data-testid="how-to-place" className="flex flex-col gap-3">
      <h2 id="how-h" className={`${tight} text-lg font-bold`}>How to place it</h2>
      <ol className="flex flex-col gap-3">
        {steps.map((t, i) => (
          <li key={i} className="flex items-start gap-3 text-[15px] text-text">
            <span aria-hidden="true" className="flex size-7 flex-none items-center justify-center rounded-full bg-raised text-[13px] font-bold text-accent">{i + 1}</span>
            <span className="pt-0.5">{t}</span>
          </li>
        ))}
      </ol>
      <HowToBet links={venueLinks(m)} />{/* the longer guide: pick a venue, its steps and where they come from */}
    </section>
  );
}


/** M3: the same bet on both venues, each payout after that venue's own fee, the better one named. Shown only when the bet is matched on
 *  Kalshi (same game within 15 minutes, market type and line: engine/match/cross.py). The basis is one tap away. */
export function BestPriceBlock({ m, s }: { m: Market; s: Side }) {
  const nowS = Math.floor(useNow(60_000) / 1000);
  const bp = bestPay(m, s, nowS);
  if (bp.venues.length < 2 || !bp.kalshi) return null;
  const kalshiPaysMore = bp.best?.venue === "kalshi" && !!bp.kalshi.url;
  return (
    <section aria-labelledby="bestprice-h" data-testid="best-price" className="flex flex-col gap-2 rounded-[18px] border border-border bg-surface p-4">
      <h2 id="bestprice-h" className={`${tight} text-lg font-bold`}>Payout on each site</h2>
      {bp.line && <p data-testid="best-price-line" className="text-[15px] font-semibold text-accent-soft">{bp.line}</p>}
      <ul className="flex flex-col">
        {bp.venues.map((v) => (
          <li key={v.venue} data-venue={v.venue} className="flex items-center justify-between gap-3 border-t border-border py-2 text-[15px] first:border-t-0">
            <span className="text-text">{v.label}</span>
            <span className="tabular-nums font-semibold text-text">{v.paysText}<span className="ml-1 font-normal text-muted">after the fee</span></span>
          </li>
        ))}
      </ul>
      {kalshiPaysMore && (
        <div className="flex flex-col gap-1">
          <a data-testid="open-kalshi" href={bp.kalshi.url} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-input border border-border px-4 text-[15px] font-semibold text-text hover:bg-raised">Open on Kalshi</a>
          <p className="text-center text-xs text-muted">Bet only what you can afford to lose.</p>
        </div>
      )}
      <details data-testid="best-price-basis" className="text-[13px] text-muted">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-soft">Where these payouts come from</summary>
        <ul className="mt-1 flex flex-col gap-1">
          <li>Polymarket: its best price for this outcome, {wholePct(betQuote(m, s).ask)}, plus its fee.</li>
          <li>Kalshi: its price for the same game, market and line, {kalshiPct(bp.kalshi.ask)}, plus Kalshi&apos;s standard fee, worked out for a $100 bet (some Kalshi markets charge a different fee) · as of <Ago at={bp.kalshi.at} />.</li>
        </ul>
      </details>
    </section>
  );
}
